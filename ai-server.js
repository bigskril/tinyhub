// TinyHub AI server: a Cloudflare Worker that lets people who join or are invited use AI on your account, without ever seeing your keys.
// Cloudflare updates it from GitHub by itself (wrangler.toml).
// Bindings: DB (a D1 database), and the secrets TOKEN (Developer > People > Copy server token), CLAUDE_KEY and OPENAI_KEY (one is enough). GOOGLE_ID and GOOGLE_SECRET add Sign in with Google.
// EMAIL (wrangler.toml) and the secret OWNER_EMAIL let the Developer password ask for a code by email.
// For phone and PC sync: photos need a third binding, PHOTOS (an R2 bucket used for nothing else).
// Prompts pass straight through. Kept are each person's name, email, shop name, profile picture and banner, when they joined and how many prompts they sent. Passwords arrive already scrambled and are scrambled again.
// Synced items and photos arrive encrypted. The key is kept here too, so that they appear when someone signs in on a new device: whoever runs this server could unlock them.
const isOwner = (request, env) => !!env.TOKEN && request.headers.get('authorization') === `Bearer ${env.TOKEN}`; // a missing token lets nobody in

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
  'CREATE TABLE IF NOT EXISTS profiles (id TEXT PRIMARY KEY, shop TEXT NOT NULL, photo TEXT NOT NULL, banner TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS spaces (id TEXT PRIMARY KEY, account TEXT NOT NULL UNIQUE, bytes INTEGER NOT NULL DEFAULT 0)', // one per account: where its devices sync, and how big its photos are
  'CREATE TABLE IF NOT EXISTS shared (space TEXT NOT NULL, id TEXT NOT NULL, rev INTEGER NOT NULL, base INTEGER NOT NULL, data TEXT, PRIMARY KEY (space, id))',
  'CREATE INDEX IF NOT EXISTS shared_rev ON shared (space, rev)',
  'CREATE TABLE IF NOT EXISTS pairs (id TEXT PRIMARY KEY, data TEXT NOT NULL, until INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS logins (id TEXT PRIMARY KEY, account TEXT NOT NULL, email TEXT NOT NULL, salt TEXT NOT NULL, pass TEXT NOT NULL)', // id: g:Google's number for the person, or e:email
  'CREATE INDEX IF NOT EXISTS logins_email ON logins (email)',
  'CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, account TEXT NOT NULL)', // one per signed-in device
  // shortcut: sync keys sit beside the data they lock. Keep them in a separate store if TinyHub grows beyond people you know.
  'CREATE TABLE IF NOT EXISTS sync_keys (account TEXT PRIMARY KEY, key TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS tries (id TEXT PRIMARY KEY, n INTEGER NOT NULL, until INTEGER NOT NULL)',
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

// ---------- Signing in ----------

const QUARTER = 900000; // 15 minutes
async function mayTry(env, what, most) {
  const { n } = await env.DB.prepare('INSERT INTO tries (id, n, until) VALUES (?1, 1, ?2) ON CONFLICT (id) DO UPDATE SET n = n + 1 RETURNING n').bind(await hash(`${what}|${Math.floor(Date.now() / QUARTER)}`), Date.now() + QUARTER).first();
  return n <= most;
}
const locked = (salt, pass) => hash(`${salt}|${pass}`); // pass is already the slow fingerprint made on the person's device
const cleanEmail = (v) => { const t = String(v ?? '').trim().toLowerCase(); return t.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t) ? t : ''; };
const isPass = (v) => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);

/** /login signs in, /login/new makes an account, /login/google does either. me: the account this device already has, which then gets this way to sign in. */
async function login(request, env, url, month, day, me) {
  const b = await request.json().catch(() => null) || {}, google = url.pathname === '/login/google', making = url.pathname === '/login/new';
  // The address is mixed with the day and your token, so it can't be read back or followed to another day.
  const origin = await hash(`${env.TOKEN}|${day}|${request.headers.get('cf-connecting-ip') || ''}`);
  let email = cleanEmail(b.email), id = `e:${email}`, name = cleanName(b.name);
  await env.DB.prepare('DELETE FROM tries WHERE until < ?1').bind(Date.now()).run();
  if (!await mayTry(env, `from|${origin}`, 30) || (!google && !await mayTry(env, `to|${email}`, 15))) return no('Too many tries. Wait 15 minutes, then try again.', 429);
  if (google) {
    const who = await googlePerson(b, env, url.origin);
    if (!who) return no('Google sign-in didn’t work. Try again.', 400);
    email = who.email; id = `g:${who.sub}`; name = cleanName(who.name) || cleanName(email.split('@')[0]);
  } else if (!email || !isPass(b.pass)) return no('Enter your email and password.', 400);
  const known = await env.DB.prepare('SELECT account, salt, pass FROM logins WHERE id = ?1').bind(id).first();
  if (!google && !making) return known && await locked(known.salt, b.pass) === known.pass ? enter(env, known.account) : no('That email and password don’t match.', 401);
  if (known) {
    if (making) return no('There is already an account with this email. Sign in instead.', 409);
    return me && me.id !== known.account ? no('That Google account already has its own TinyHub account. Sign out here first.', 409) : enter(env, known.account);
  }
  // Nobody has proved an email with a password is theirs, so Google never opens an account just because the email is the same.
  const other = await env.DB.prepare('SELECT id, account FROM logins WHERE email = ?1 AND account <> ?2').bind(email, me?.id || '').first();
  if (other) return no(`There is already an account with this email. ${other.id.startsWith('g:') ? 'Use Continue with Google.' : 'Sign in with its password.'}`, 409);
  if (!name) return no('Enter your name first.', 400);
  let account = me?.id;
  if (!account) {
    account = await hash(newCode());
    if (!await env.DB.prepare(JOIN).bind(account, name, month, '', day, origin).first()) {
      const { open } = await env.DB.prepare('SELECT open FROM limits').first();
      return open ? no('Too many new accounts today. Try again tomorrow.', 429) : no('New accounts are closed right now. Ask whoever shared TinyHub with you.', 403);
    }
  }
  const salt = newCode();
  if (!await env.DB.prepare('INSERT INTO logins (id, account, email, salt, pass) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (id) DO NOTHING RETURNING id').bind(id, account, email, salt, google ? '' : await locked(salt, b.pass)).first()) {
    if (!me) await env.DB.prepare('DELETE FROM accounts WHERE id = ?1').bind(account).run(); // someone was a moment earlier
    return no('There is already an account with this email. Sign in instead.', 409);
  }
  return enter(env, account);
}
async function enter(env, account) {
  const who = await env.DB.prepare('SELECT name, stopped, shop, photo, banner FROM accounts LEFT JOIN profiles ON profiles.id = accounts.id WHERE accounts.id = ?1').bind(account).first();
  if (!who || who.stopped) return no(OFF, 401);
  const code = newCode();
  await env.DB.prepare('INSERT INTO sessions (id, account) VALUES (?1, ?2)').bind(await hash(code), account).run();
  return reply({ code, name: who.name, shop: who.shop || '', photo: who.photo || '', banner: who.banner || '' });
}
const OFF = 'This account is turned off. Ask whoever shared TinyHub with you.';
/** A new password signs out every other device. */
async function newPass(request, env, account, session) {
  const { pass } = await request.json().catch(() => ({}));
  return isPass(pass) ? setPass(env, account, pass, session) : no('Enter a new password.', 400);
}
async function setPass(env, account, pass, session) {
  const salt = newCode();
  if (!await env.DB.prepare("UPDATE logins SET salt = ?2, pass = ?3 WHERE account = ?1 AND id LIKE 'e:%' RETURNING id").bind(account, salt, await locked(salt, pass)).first()) return no('This account signs in with Google, so it has no password.', 400);
  await env.DB.prepare('DELETE FROM sessions WHERE account = ?1 AND id <> ?2').bind(account, session).run();
  return reply({ ok: true });
}
/** The owner makes a link for someone who forgot their password. It works once, for a day, and a newer one replaces it. */
async function resetLink(env, account) {
  if (!await env.DB.prepare("SELECT id FROM logins WHERE account = ?1 AND id LIKE 'e:%'").bind(account).first()) return no('This account has no password to reset.', 400);
  const code = newCode(), data = `reset|${account}`;
  await env.DB.prepare('DELETE FROM pairs WHERE data = ?1').bind(data).run();
  await env.DB.prepare('INSERT INTO pairs (id, data, until) VALUES (?1, ?2, ?3)').bind(await hash(`reset|${code}`), data, Date.now() + 86400000).run();
  return reply({ code });
}
/** Without a password it only says whose link it is. With one, the link is used up. */
async function useReset(request, env) {
  const { code, pass } = await request.json().catch(() => null) || {}, id = await hash(`reset|${code}`), now = Date.now();
  if (pass !== undefined && !isPass(pass)) return no('Enter a new password.', 400);
  const found = await env.DB.prepare(pass ? 'DELETE FROM pairs WHERE id = ?1 AND until > ?2 RETURNING data' : 'SELECT data FROM pairs WHERE id = ?1 AND until > ?2').bind(id, now).first();
  const account = found?.data.slice(6), who = account && await env.DB.prepare("SELECT email FROM logins WHERE account = ?1 AND id LIKE 'e:%'").bind(account).first();
  if (!who) return no('This link was already used or is too old. Ask for a new one.', 404);
  return pass ? setPass(env, account, pass, '') : reply(who);
}
/** The first device decides the key. Every other one gets that same key. */
async function syncKey(request, env, account) {
  const { key } = await request.json().catch(() => ({}));
  if (typeof key !== 'string' || !/^[\w-]{43}$/.test(key)) return no('Sync could not start. Try again.', 400);
  await env.DB.prepare('INSERT OR IGNORE INTO sync_keys (account, key) VALUES (?1, ?2)').bind(account, key).run();
  return reply(await env.DB.prepare('SELECT key FROM sync_keys WHERE account = ?1').bind(account).first());
}

/** The second step of the Developer password: a code emailed to the owner, and to nobody else. */
async function ownerCode(env, path, code) {
  if (!env.EMAIL || !env.OWNER_EMAIL) return no('Email codes aren’t set up in Cloudflare yet. The README has the steps.', 501);
  const id = (c) => hash(`owner|${env.TOKEN}|${c}`);
  if (path === '/owner/check') {
    if (!await mayTry(env, 'owner check', 10)) return no('Too many tries. Wait 15 minutes.', 429);
    return await env.DB.prepare('DELETE FROM pairs WHERE id = ?1 AND until > ?2 RETURNING data').bind(await id(code), Date.now()).first() ? reply({ ok: true }) : no('That code isn’t right, or it has run out.', 400);
  }
  if (!await mayTry(env, 'owner code', 5)) return no('Too many codes sent. Wait 15 minutes.', 429);
  const fresh = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
  await env.DB.prepare('DELETE FROM pairs WHERE data = ?1').bind('owner').run(); // only the newest code works
  await env.DB.prepare('INSERT INTO pairs (id, data, until) VALUES (?1, ?2, ?3)').bind(await id(fresh), 'owner', Date.now() + 600000).run();
  try { await env.EMAIL.send({ to: env.OWNER_EMAIL, from: { email: 'code@tinyhub.us', name: 'TinyHub' }, subject: `${fresh} is your TinyHub code`, text: `Your TinyHub Developer code is ${fresh}. It works once, for 10 minutes.\n\nIf you didn’t ask for it, someone knows your Developer password. Change it.` }); }
  catch (e) { return no(`Cloudflare couldn’t send the email (${e.code || 'unknown reason'}). Check the steps in the README.`, 502); }
  return reply({ ok: true });
}

async function owner(request, env, path, month, day) {
  if (!isOwner(request, env)) return no('This server belongs to another copy of TinyHub. Use Copy server token, then save it in Cloudflare as the secret TOKEN.', 401);
  const { method } = request, id = path.slice(8), body = ['POST', 'PUT', 'PATCH'].includes(method) ? await request.json() : {};
  if (path.startsWith('/owner/')) return method === 'POST' ? ownerCode(env, path, body.code) : no('Not found.', 404);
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
  if (method === 'POST' && id.endsWith('/reset')) return resetLink(env, id.slice(0, -6));
  if (id && method === 'PATCH') {
    if (!prompts(body.most)) return no('Enter a whole number from 0 to 100,000.', 400);
    await env.DB.prepare('UPDATE accounts SET most = ?2, stopped = ?3 WHERE id = ?1').bind(id, body.most, body.stopped ? 1 : 0).run(); return reply({ ok: true });
  }
  if (id && method === 'DELETE') { await wipe(env, id); await env.DB.batch(['DELETE FROM profiles WHERE id = ?1', 'DELETE FROM logins WHERE account = ?1', 'DELETE FROM sessions WHERE account = ?1', 'DELETE FROM sync_keys WHERE account = ?1'].map((q) => env.DB.prepare(q).bind(id))); await env.DB.prepare('DELETE FROM accounts WHERE id = ?1').bind(id).run(); return reply({ ok: true }); }
  if (path !== '/people' || method !== 'GET') return no('Not found.', 404);
  const { results } = await env.DB.prepare("SELECT accounts.id, name, most, month, used, stopped, tail, day, shop, photo, banner, (SELECT MIN(email) FROM logins WHERE account = accounts.id) AS email, EXISTS (SELECT 1 FROM logins WHERE account = accounts.id AND id LIKE 'e:%') AS password FROM accounts LEFT JOIN profiles ON profiles.id = accounts.id ORDER BY day DESC, name").all();
  return reply({ people: results.map(({ month: m, ...p }) => ({ ...p, used: m === month ? p.used : 0 })), limits: await env.DB.prepare('SELECT open, each, total FROM limits').first(), claude: !!env.CLAUDE_KEY, openai: !!env.OPENAI_KEY, google: !!(env.GOOGLE_ID && env.GOOGLE_SECRET) });
}

// ---------- Profiles ----------

const PICTURE = /^(data:image\/jpeg;base64,[\w+\/=]+)?$/;
// shortcut: the People list sends every picture at once, about 5 MB for 100 people. Load them one by one if it gets slow.
async function profile(request, env, id) {
  const { name, shop, photo = '', banner = '' } = await request.json().catch(() => ({}));
  if (!cleanName(name)) return no('Enter your name first.', 400);
  if (![photo, banner].every((x) => typeof x === 'string' && x.length <= 60000 && PICTURE.test(x))) return no('That picture can’t be used.', 400);
  await env.DB.prepare('UPDATE accounts SET name = ?2 WHERE id = ?1').bind(id, cleanName(name)).run();
  await env.DB.prepare('INSERT INTO profiles (id, shop, photo, banner) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (id) DO UPDATE SET shop = excluded.shop, photo = excluded.photo, banner = excluded.banner').bind(id, cleanName(shop), photo, banner).run();
  return reply({ ok: true });
}

// ---------- Phone and PC sync, one space per account ----------
// The same requests as sync-server.js, kept apart per person.

const MOST_ROWS = 30e6, MOST_PHOTOS = 1e9; // bytes for each person. Cloudflare's free plan has room for about 10 people who use all of it
const SAVE = `INSERT INTO shared (space, id, rev, base, data)
  SELECT ?2, value ->> 'id', (SELECT COALESCE(MAX(rev), 0) FROM shared WHERE space = ?2) + key + 1, value ->> 'base', value ->> 'data' FROM json_each(?1) WHERE true
  ON CONFLICT (space, id) DO UPDATE SET rev = excluded.rev, base = excluded.base, data = excluded.data WHERE shared.rev = excluded.base
  RETURNING id, rev`;

async function wipe(env, account) {
  const old = await env.DB.prepare('SELECT id FROM spaces WHERE account = ?1').bind(account).first();
  if (!old) return;
  await env.DB.prepare('DELETE FROM shared WHERE space = ?1').bind(old.id).run();
  for (let more = !!env.PHOTOS; more;) { const page = await env.PHOTOS.list({ prefix: `${old.id}/` }); if (page.objects.length) await env.PHOTOS.delete(page.objects.map((o) => o.key)); more = page.truncated; }
  await env.DB.prepare('DELETE FROM spaces WHERE id = ?1').bind(old.id).run();
}
/** Gives an account its space. The token comes from its key. A new key starts an empty one. */
async function openSpace(request, env, account) {
  const { token } = await request.json().catch(() => ({}));
  if (!/^[0-9a-f]{64}$/.test(token)) return no('Sync could not start. Try again.', 400);
  const id = await hash(token), old = await env.DB.prepare('SELECT id FROM spaces WHERE account = ?1').bind(account).first();
  if (old?.id !== id) { await wipe(env, account); await env.DB.prepare('INSERT INTO spaces (id, account) VALUES (?1, ?2)').bind(id, account).run(); }
  return reply({ ok: true });
}
async function space(request, env, { pathname, searchParams }, account) {
  const { method } = request, me = (await env.DB.prepare('SELECT id FROM spaces WHERE account = ?1').bind(account).first())?.id;
  if (!me) return no('Sync isn’t on for this account yet.', 409);
  if (pathname === '/rows') {
    if (method === 'POST') {
      const text = await request.text(), { size } = await env.DB.prepare('SELECT COALESCE(SUM(LENGTH(data)), 0) AS size FROM shared WHERE space = ?1').bind(me).first();
      if (size + text.length > MOST_ROWS) return reply({ error: 'full' }, 413);
      return reply({ saved: (await env.DB.prepare(SAVE).bind(text, me).all()).results });
    }
    const rows = (await env.DB.prepare('SELECT id, rev, data FROM shared WHERE space = ?1 AND rev > ?2 ORDER BY rev LIMIT 200').bind(me, Number(searchParams.get('since')) || 0).all()).results;
    const { top } = await env.DB.prepare('SELECT COALESCE(MAX(rev), 0) AS top FROM shared WHERE space = ?1').bind(me).first();
    return reply({ rows, top, more: rows.length === 200 });
  }
  if (!env.PHOTOS) return reply({ error: 'no photo storage' }, 501);
  if (pathname === '/photos') {
    const page = await env.PHOTOS.list({ prefix: `${me}/`, cursor: searchParams.get('cursor') || undefined });
    return reply({ ids: page.objects.map((o) => o.key.slice(me.length + 1)), cursor: page.truncated ? page.cursor : null });
  }
  const id = decodeURIComponent(pathname.slice(7)), key = `${me}/${id}`;
  if (!id || id.length > 200) return reply({ error: 'not found' }, 404);
  if (method === 'GET') { const photo = await env.PHOTOS.get(key); return photo ? new Response(photo.body, { headers: CORS }) : reply({ error: 'not found' }, 404); }
  if (method !== 'PUT' && method !== 'DELETE') return reply({ error: 'not found' }, 404);
  if (Number(request.headers.get('content-length')) > 15e6) return reply({ error: 'too big' }, 413);
  const data = method === 'PUT' ? await request.arrayBuffer() : null, change = (data?.byteLength || 0) - ((await env.PHOTOS.head(key))?.size || 0);
  if (!await env.DB.prepare('UPDATE spaces SET bytes = MAX(0, bytes + ?2) WHERE id = ?1 AND (?2 <= 0 OR bytes + ?2 <= ?3) RETURNING id').bind(me, change, MOST_PHOTOS).first()) return reply({ error: 'full' }, 413);
  if (data) await env.PHOTOS.put(key, data); else await env.PHOTOS.delete(key);
  return reply({ ok: true });
}

// ---------- Connecting another device ----------
// One device leaves its connection here, locked with a short code it shows you. It can be picked up once, within 10 minutes.
async function leavePair(request, env) {
  const { id, data } = await request.json().catch(() => ({}));
  if (!/^[0-9a-f]{64}$/.test(id) || typeof data !== 'string' || data.length > 2000) return no('That could not be shared. Try again.', 400);
  await env.DB.prepare('DELETE FROM pairs WHERE until < ?1').bind(Date.now()).run();
  await env.DB.prepare('INSERT INTO pairs (id, data, until) VALUES (?1, ?2, ?3)').bind(id, data, Date.now() + 600000).run();
  return reply({ ok: true });
}
async function takePair(request, env) {
  const { id } = await request.json().catch(() => ({}));
  const found = typeof id === 'string' && await env.DB.prepare('DELETE FROM pairs WHERE id = ?1 AND until > ?2 RETURNING data').bind(id, Date.now()).first();
  return found ? reply({ data: found.data }) : no('That code has been used, has run out, or has a typo. Make a new one on your other device.', 404);
}

// ---------- Sign in with Google ----------
// Google sends people back here, because every copy of TinyHub has its own address and Google only accepts ones it knows.
// This server adds the secret to the exchange. Sign-ins pass through and are never kept, and emails never come here.
const WEB_APP = 'https://tinyhub.us/'; // where the web version lives
function googleBack(url) {
  const id = /^[\w-]+\.([a-p]{32}|web)$/.exec(url.searchParams.get('state') || '')?.[1]; // only ever to a browser extension or the web version
  if (id === 'web') return Response.redirect(`${WEB_APP}#google&${url.searchParams}`, 302);
  return id ? Response.redirect(`https://${id}.chromiumapp.org/gmail?${url.searchParams}`, 302) : no('This Google sign-in didn’t come from TinyHub.', 400);
}
async function googleToken(request, env, origin) {
  const b = await request.json(), pick = b.grant_type === 'authorization_code' ? { code: b.code, code_verifier: b.code_verifier, redirect_uri: `${origin}/google/back` } : { refresh_token: b.refresh_token };
  if (!['authorization_code', 'refresh_token'].includes(b.grant_type) || Object.values(pick).some((v) => typeof v !== 'string')) return no('Google sign-in is missing something. Try again.', 400);
  const res = await askGoogle(env, { grant_type: b.grant_type, ...pick });
  return reply(await res.json().catch(() => ({})), res.status);
}
const askGoogle = (env, params) => fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ client_id: env.GOOGLE_ID, client_secret: env.GOOGLE_SECRET, ...params }) });
/** Who just signed in. The answer comes straight from Google over https, so its signature needs no separate check. */
async function googlePerson({ code, code_verifier }, env, origin) {
  if (!env.GOOGLE_ID || !env.GOOGLE_SECRET || typeof code !== 'string' || typeof code_verifier !== 'string') return null;
  const { id_token = '' } = await (await askGoogle(env, { grant_type: 'authorization_code', code, code_verifier, redirect_uri: `${origin}/google/back` })).json().catch(() => ({}));
  let p; try { p = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)))); } catch { return null; }
  const email = cleanEmail(p.email);
  return p.aud === env.GOOGLE_ID && /^(https:\/\/)?accounts\.google\.com$/.test(p.iss) && p.exp * 1000 > Date.now() && p.sub && p.email_verified && email ? { sub: String(p.sub), email, name: p.name } : null;
}

/** tinyhub.us opens the app. www and http go to the one secure address, and browsers remember to use it. */
async function website(url, env) {
  if (url.origin !== 'https://tinyhub.us') return Response.redirect('https://tinyhub.us/', 301);
  const page = await env.ASSETS.fetch('https://tinyhub.us/phone.html');
  return new Response(page.body, { status: page.status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'strict-transport-security': 'max-age=31536000' } });
}
async function answer(request, env) {
  const url = new URL(request.url), { pathname } = url, google = !!(env.GOOGLE_ID && env.GOOGLE_SECRET), day = new Date().toISOString().slice(0, 10), month = day.slice(0, 7), ai = Object.hasOwn(AIS, pathname) && AIS[pathname];
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (pathname === '/' && /^(www\.)?tinyhub\.us$/.test(url.hostname)) return website(url, env);
  if (pathname === '/') return reply({ tinyhub: 'ai', working: true });
  if (pathname === '/google/back') return googleBack(url);
  if (!env.DB) return no('The AI server has no database yet. Add the DB binding in Cloudflare.', 501);
  await setUp(env.DB);
  if (/^\/(people(\/|$)|limits$|owner\/(code|check)$)/.test(pathname)) return owner(request, env, pathname, month, day);
  if (pathname === '/reset' && request.method === 'POST') return useReset(request, env);
  if (pathname === '/pair/take' && request.method === 'POST') return takePair(request, env);
  if (pathname === '/pair' && request.method === 'POST' && isOwner(request, env)) return leavePair(request, env); // your own devices
  const signing = ['/login', '/login/new', '/login/google'].includes(pathname), synced = /^\/(rows$|photos$|photo\/)/.test(pathname);
  if (pathname === '/login' && request.method === 'GET') return reply({ google: google ? env.GOOGLE_ID : '' });
  if (signing && request.method !== 'POST') return no('Not found.', 404);
  const mine = { '/pair': 'POST', '/sync': 'POST', '/profile': 'PUT', '/key': 'POST', '/password': 'PUT' }[pathname] === request.method;
  if (signing && !request.headers.get('authorization')) return login(request, env, url, month, day, null);
  if (!mine && !signing && !synced && !['/me', '/google', '/google/token'].includes(pathname) && (!ai || request.method !== 'POST')) return no('Not found.', 404);

  const code = await hash(request.headers.get('x-api-key') || (request.headers.get('authorization') || '').slice(7));
  // A code is one signed-in device's, or one you made by hand for an account.
  const who = await env.DB.prepare('SELECT id, stopped, most, month, used FROM accounts WHERE id = ?1 OR id = (SELECT account FROM sessions WHERE id = ?1)').bind(code).first();
  if (!who) return no('This device is signed out, or its account was removed. Sign in again in My Account.', 401);
  if (who.stopped) return no(OFF, 401);
  const { id } = who;
  if (signing) return login(request, env, url, month, day, who);
  if (synced) return space(request, env, url, id);
  if (mine) return { '/pair': leavePair, '/sync': openSpace, '/profile': profile, '/key': syncKey, '/password': newPass }[pathname](request, env, id, code);
  if (pathname.startsWith('/google')) {
    if (!google) return no('Google sign-in isn’t set up on the server yet.', 501);
    return pathname === '/google' ? reply({ id: env.GOOGLE_ID }) : googleToken(request, env, url.origin);
  }
  if (!ai) { // how many credits are left: your own, or what everyone together has left if that is less
    const { total, all } = await env.DB.prepare('SELECT total, (SELECT COALESCE(SUM(used), 0) FROM accounts WHERE month = ?1) AS "all" FROM limits').bind(month).first();
    const { results: ways } = await env.DB.prepare('SELECT id, email FROM logins WHERE account = ?1').bind(id).all();
    return reply({ email: ways[0]?.email || '', password: ways.find((w) => w.id.startsWith('e:'))?.email || '', most: who.most, left: Math.max(0, Math.min(who.most - (who.month === month ? who.used : 0), total - all)) });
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
