// TinyHub AI server: a Cloudflare Worker that lets people who join or are invited use AI on your account, without ever seeing your keys.
// Don't copy this file by hand. TinyHub > Settings > Developer copies it with your own token filled in.
// Bindings: DB (a D1 database), and the secrets CLAUDE_KEY and OPENAI_KEY (one is enough). GOOGLE_ID and GOOGLE_SECRET add Sign in with Google.
// Prompts pass straight through. Only each person's name, their code's fingerprint and last 4 characters, when they joined and how many prompts they sent are kept.
const TOKEN = '__TOKEN__';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, x-api-key, anthropic-version, anthropic-beta, anthropic-dangerous-direct-browser-access', 'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE', 'access-control-max-age': '86400' };
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });
const no = (message, status) => reply({ error: { type: 'tinyhub', message } }, status);
const hash = async (text) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');

// Only what TinyHub itself sends gets through, so a code can't be used for longer or dearer prompts. Keep in step with lib/ai.js.
const MOST_TOKENS = 32000, MOST_SEARCHES = 10, MOST_BYTES = 40e6;
const AIS = {
  '/v1/messages': { url: 'https://api.anthropic.com/v1/messages', key: 'CLAUDE_KEY', models: ['claude-haiku-5-5', 'claude-sonnet-5-6'], fields: ['model', 'max_tokens', 'fallbacks', 'system', 'messages', 'output_config', 'stream', 'tools', 'container'], headers: (key) => ({ 'x-api-key': key, 'anthropic-version': '2026-10-21', 'anthropic-beta': 'server-side-fallback-2026-07-01' }) },
  '/v1/responses': { url: 'https://api.openai.com/v1/responses', key: 'OPENAI_KEY', models: ['gpt-6.3-astra'], fields: ['model', 'max_output_tokens', 'store', 'instructions', 'reasoning', 'input', 'text', 'stream', 'tools', 'max_tool_calls', 'include'], headers: (key) => ({ authorization: `Bearer ${key}` }) },
};
function allowed(ai, text) {
  let b; try { b = JSON.parse(text); } catch { return false; }
  const upTo = (n, most) => Number.isInteger(n) && n > 0 && n <= most;
  return !!b && Object.keys(b).every((k) => ai.fields.includes(k)) && ai.models.includes(b.model) && upTo(b.max_tokens ?? b.max_output_tokens, MOST_TOKENS)
    && (b.fallbacks ?? 'default') === 'default' && (b.tools ?? []).length <= 1 && (b.tools ?? []).every((t) => /^web_search/.test(t.type) && upTo(t.max_uses ?? b.max_tool_calls, MOST_SEARCHES));
}

let ready;
const LIMITS = { open: 0, each: 20, total: 500 }; // may people join by themselves, credits a month for each new person, and for everyone together
const JOINS = { address: 3, day: 100 }; // new accounts a day, from one internet address and in total
const setUp = (db) => (ready ||= db.batch([
  'CREATE TABLE IF NOT EXISTS people (id TEXT PRIMARY KEY, name TEXT NOT NULL, most INTEGER NOT NULL, month TEXT NOT NULL, used INTEGER NOT NULL)', // the first version's table
  'CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, name TEXT NOT NULL, most INTEGER NOT NULL, month TEXT NOT NULL, used INTEGER NOT NULL, stopped INTEGER NOT NULL DEFAULT 0, tail TEXT NOT NULL DEFAULT \'\', day TEXT NOT NULL DEFAULT \'\', origin TEXT NOT NULL DEFAULT \'\')',
  'INSERT OR IGNORE INTO accounts (id, name, most, month, used) SELECT id, name, most, month, used FROM people',
  'DELETE FROM people', // moved, so someone you remove doesn't come back
  'CREATE TABLE IF NOT EXISTS limits (id INTEGER PRIMARY KEY, open INTEGER NOT NULL, each INTEGER NOT NULL, total INTEGER NOT NULL)',
  `INSERT OR IGNORE INTO limits (id, open, each, total) VALUES (1, ${LIMITS.open}, ${LIMITS.each}, ${LIMITS.total})`,
].map((q) => db.prepare(q))).catch((e) => { ready = null; throw e; }));
// Each of these checks and saves in one step, so requests at the same moment can't slip past a limit.
// One request to an AI is one credit.
const COUNT = `UPDATE accounts SET used = CASE WHEN month = ?2 THEN used + 1 ELSE 1 END, month = ?2
  WHERE id = ?1 AND stopped = 0 AND (CASE WHEN month = ?2 THEN used ELSE 0 END) < most AND (SELECT COALESCE(SUM(used), 0) FROM accounts WHERE month = ?2) < (SELECT total FROM limits) RETURNING name`;
const JOIN = `INSERT INTO accounts (id, name, most, month, used, tail, day, origin) SELECT ?1, ?2, limits.each, ?3, 0, ?4, ?5, ?6 FROM limits
  WHERE open = 1 AND (SELECT COUNT(*) FROM accounts WHERE origin = ?6) < ${JOINS.address} AND (SELECT COUNT(*) FROM accounts WHERE day = ?5 AND origin <> '') < ${JOINS.day} RETURNING id`;

const newCode = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 43);
const cleanName = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
const prompts = (n) => Number.isInteger(n) && n >= 0 && n <= 100000;

async function join(request, env, month, day) {
  const name = cleanName((await request.json().catch(() => ({})))?.name), code = newCode();
  if (!name) return no('Enter your name first.', 400);
  // The address is mixed with the day and your token, so it can't be read back or followed to another day.
  const origin = await hash(`${TOKEN}|${day}|${request.headers.get('cf-connecting-ip') || ''}`);
  if (await env.DB.prepare(JOIN).bind(await hash(code), name, month, code.slice(-4), day, origin).first()) return reply({ code });
  const { open } = await env.DB.prepare('SELECT open FROM limits').first();
  return open ? no('Too many new accounts today. Try again tomorrow.', 429) : no('New accounts are closed right now, so AI isn’t on yet.', 403);
}

async function owner(request, env, path, month, day) {
  if (request.headers.get('authorization') !== `Bearer ${TOKEN}`) return no('This server belongs to another copy of TinyHub. Copy the server file into Cloudflare again.', 401);
  const { method } = request, id = path.slice(8), body = ['POST', 'PUT', 'PATCH'].includes(method) ? await request.json() : {};
  if (path === '/limits' && method === 'PUT') {
    if (!prompts(body.each) || !prompts(body.total)) return no('Enter whole numbers from 0 to 100,000.', 400);
    await env.DB.prepare('UPDATE limits SET open = ?1, each = ?2, total = ?3').bind(body.open ? 1 : 0, body.each, body.total).run(); return reply({ ok: true });
  }
  if (path === '/people' && method === 'POST') {
    const name = cleanName(body.name), code = newCode();
    if (!name || !prompts(body.most)) return no('Enter a name and a number of credits.', 400);
    await env.DB.prepare('INSERT INTO accounts (id, name, most, month, used, tail, day) VALUES (?1, ?2, ?3, ?4, 0, ?5, ?6)').bind(await hash(code), name, body.most, month, code.slice(-4), day).run();
    return reply({ code });
  }
  if (id && method === 'PATCH') {
    if (!prompts(body.most)) return no('Enter a whole number from 0 to 100,000.', 400);
    await env.DB.prepare('UPDATE accounts SET most = ?2, stopped = ?3 WHERE id = ?1').bind(id, body.most, body.stopped ? 1 : 0).run(); return reply({ ok: true });
  }
  if (id && method === 'DELETE') { await env.DB.prepare('DELETE FROM accounts WHERE id = ?1').bind(id).run(); return reply({ ok: true }); }
  if (path !== '/people' || method !== 'GET') return no('Not found.', 404);
  const { results } = await env.DB.prepare('SELECT id, name, most, month, used, stopped, tail, day FROM accounts ORDER BY day DESC, name').all();
  return reply({ people: results.map(({ month: m, ...p }) => ({ ...p, used: m === month ? p.used : 0 })), limits: await env.DB.prepare('SELECT open, each, total FROM limits').first(), claude: !!env.CLAUDE_KEY, openai: !!env.OPENAI_KEY, google: !!(env.GOOGLE_ID && env.GOOGLE_SECRET) });
}

// ---------- Sign in with Google ----------
// Google sends people back here, because every copy of TinyHub has its own address and Google only accepts ones it knows.
// This server adds the secret to the exchange. Sign-ins pass through and are never kept, and emails never come here.
function googleBack(url) {
  const id = /^[\w-]+\.([a-p]{32})$/.exec(url.searchParams.get('state') || '')?.[1]; // only ever to a browser extension
  return id ? Response.redirect(`https://${id}.chromiumapp.org/gmail?${url.searchParams}`, 302) : no('This Google sign-in didn’t come from TinyHub.', 400);
}
async function googleToken(request, env, origin) {
  const b = await request.json(), pick = b.grant_type === 'authorization_code' ? { code: b.code, code_verifier: b.code_verifier, redirect_uri: `${origin}/google/back` } : { refresh_token: b.refresh_token };
  if (!['authorization_code', 'refresh_token'].includes(b.grant_type) || Object.values(pick).some((v) => typeof v !== 'string')) return no('Google sign-in is missing something. Try again.', 400);
  const res = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ client_id: env.GOOGLE_ID, client_secret: env.GOOGLE_SECRET, grant_type: b.grant_type, ...pick }) });
  return reply(await res.json().catch(() => ({})), res.status);
}

async function answer(request, env) {
  const url = new URL(request.url), { pathname } = url, google = !!(env.GOOGLE_ID && env.GOOGLE_SECRET), day = new Date().toISOString().slice(0, 10), month = day.slice(0, 7), ai = Object.hasOwn(AIS, pathname) && AIS[pathname];
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (pathname === '/') return reply({ tinyhub: 'ai', working: true });
  if (pathname === '/google/back') return googleBack(url);
  if (!env.DB) return no('The AI server has no database yet. Add the DB binding in Cloudflare.', 501);
  await setUp(env.DB);
  if (pathname === '/join' && request.method === 'POST') return join(request, env, month, day);
  if (/^\/(people(\/|$)|limits$)/.test(pathname)) return owner(request, env, pathname, month, day);
  if (!['/me', '/google', '/google/token'].includes(pathname) && (!ai || request.method !== 'POST')) return no('Not found.', 404);

  const id = await hash(request.headers.get('x-api-key') || (request.headers.get('authorization') || '').slice(7));
  const who = await env.DB.prepare('SELECT stopped, most, month, used FROM accounts WHERE id = ?1').bind(id).first();
  if (!who || who.stopped) return no('This account is turned off. Ask whoever shared TinyHub with you.', 401);
  if (pathname.startsWith('/google')) {
    if (!google) return no('Google sign-in isn’t set up on the server yet.', 501);
    return pathname === '/google' ? reply({ id: env.GOOGLE_ID }) : googleToken(request, env, url.origin);
  }
  if (!ai) { // how many credits are left: your own, or what everyone together has left if that is less
    const { total, all } = await env.DB.prepare('SELECT total, (SELECT COALESCE(SUM(used), 0) FROM accounts WHERE month = ?1) AS "all" FROM limits').bind(month).first();
    return reply({ most: who.most, left: Math.max(0, Math.min(who.most - (who.month === month ? who.used : 0), total - all)) });
  }
  if (!env[ai.key]) return no('This AI isn’t set up on the shared server. Pick the other one in Settings > AI.', 501);
  const body = await request.text();
  if (body.length > MOST_BYTES || !allowed(ai, body)) return no('The shared AI server doesn’t allow this request. Both copies of TinyHub may need an update.', 400);
  if (!await env.DB.prepare(COUNT).bind(id, month).first()) return no(`${who.month === month && who.used >= who.most || !who.most ? 'You’ve used all your AI credits' : 'Everyone together has used up the shared AI credits'} for this month. They start again on the 1st.`, 403);

  const res = await fetch(ai.url, { method: 'POST', headers: { 'content-type': 'application/json', ...ai.headers(env[ai.key]) }, body });
  if (res.ok) return new Response(res.body, { headers: { ...CORS, 'content-type': res.headers.get('content-type') || 'application/json' } });
  const why = await res.text();
  if (res.status === 401 || /credit.balance|insufficient_quota|spend_limit|usage_limit/i.test(why)) return no('The shared AI account needs attention: its key or its credit. Tell whoever gave you the code.', 502);
  return new Response(why, { status: res.status, headers: { ...CORS, 'content-type': 'application/json' } });
}

export default {
  fetch: (request, env) => answer(request, env).catch((e) => no(`The AI server had a problem: ${e.message || e}`, 500)),
};
