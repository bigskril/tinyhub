// TinyHub AI server: a Cloudflare Worker that lets people you invite use AI on your account, without ever seeing your keys.
// Don't copy this file by hand. TinyHub > Settings > Developer copies it with your own token filled in.
// Bindings: DB (a D1 database), and the secrets CLAUDE_KEY and OPENAI_KEY (one is enough).
// Prompts pass straight through. Only each person's name, their code's fingerprint and how many prompts they sent are kept.
const TOKEN = '__TOKEN__';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, x-api-key, anthropic-version, anthropic-beta, anthropic-dangerous-direct-browser-access', 'access-control-allow-methods': 'GET, POST, DELETE', 'access-control-max-age': '86400' };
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
const table = (db) => (ready ||= db.prepare('CREATE TABLE IF NOT EXISTS people (id TEXT PRIMARY KEY, name TEXT NOT NULL, most INTEGER NOT NULL, month TEXT NOT NULL, used INTEGER NOT NULL)').run().catch((e) => { ready = null; throw e; }));
// Counts and checks in one step, so prompts sent at the same moment can't slip past the limit.
const COUNT = 'UPDATE people SET used = CASE WHEN month = ?2 THEN used + 1 ELSE 1 END, month = ?2 WHERE id = ?1 AND (month <> ?2 OR used < most) RETURNING name';

async function people(request, env, id, month) {
  if (request.headers.get('authorization') !== `Bearer ${TOKEN}`) return no('This server belongs to another copy of TinyHub. Copy the server file into Cloudflare again.', 401);
  if (request.method === 'POST') {
    const { name, most } = await request.json(), code = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 43);
    if (!String(name || '').trim() || !(most >= 1 && most <= 100000)) return no('Enter a name and a number of prompts.', 400);
    await env.DB.prepare('INSERT INTO people (id, name, most, month, used) VALUES (?1, ?2, ?3, ?4, 0)').bind(await hash(code), String(name).trim().slice(0, 60), Math.round(most), month).run();
    return reply({ code });
  }
  if (request.method === 'DELETE') { await env.DB.prepare('DELETE FROM people WHERE id = ?1').bind(id).run(); return reply({ ok: true }); }
  const { results } = await env.DB.prepare('SELECT id, name, most, month, used FROM people ORDER BY name').all();
  return reply({ people: results.map(({ month: m, ...p }) => ({ ...p, used: m === month ? p.used : 0 })), claude: !!env.CLAUDE_KEY, openai: !!env.OPENAI_KEY });
}

async function answer(request, env) {
  const { pathname } = new URL(request.url), month = new Date().toISOString().slice(0, 7), ai = Object.hasOwn(AIS, pathname) && AIS[pathname];
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (pathname === '/') return reply({ tinyhub: 'ai', working: true });
  if (!env.DB) return no('The AI server has no database yet. Add the DB binding in Cloudflare.', 501);
  await table(env.DB);
  if (/^\/people(\/|$)/.test(pathname)) return people(request, env, pathname.slice(8), month);
  if (!ai || request.method !== 'POST') return no('Not found.', 404);

  const id = await hash(request.headers.get('x-api-key') || (request.headers.get('authorization') || '').slice(7));
  if (!await env.DB.prepare('SELECT id FROM people WHERE id = ?1').bind(id).first()) return no('That AI code no longer works. Ask whoever gave it to you for a new one.', 401);
  if (!env[ai.key]) return no('This AI isn’t set up on the shared server. Pick the other one in Settings > AI.', 501);
  const body = await request.text();
  if (body.length > MOST_BYTES || !allowed(ai, body)) return no('The shared AI server doesn’t allow this request. Both copies of TinyHub may need an update.', 400);
  if (!await env.DB.prepare(COUNT).bind(id, month).first()) return no('You’ve used all your AI prompts for this month. They start again on the 1st.', 403);

  const res = await fetch(ai.url, { method: 'POST', headers: { 'content-type': 'application/json', ...ai.headers(env[ai.key]) }, body });
  if (res.ok) return new Response(res.body, { headers: { ...CORS, 'content-type': res.headers.get('content-type') || 'application/json' } });
  const why = await res.text();
  if (res.status === 401 || /credit.balance|insufficient_quota|spend_limit|usage_limit/i.test(why)) return no('The shared AI account needs attention: its key or its credit. Tell whoever gave you the code.', 502);
  return new Response(why, { status: res.status, headers: { ...CORS, 'content-type': 'application/json' } });
}

export default {
  fetch: (request, env) => answer(request, env).catch((e) => no(`The AI server had a problem: ${e.message || e}`, 500)),
};
