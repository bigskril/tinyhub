// Flow State AI server: a Cloudflare Worker that lets people who join or are invited use AI on your account, without ever seeing your keys.
// Cloudflare updates it from GitHub by itself (wrangler.toml).
// Bindings: DB (a D1 database), and the secrets TOKEN (Developer > People > Copy server token), CLAUDE_KEY and OPENAI_KEY (one is enough). GOOGLE_ID and GOOGLE_SECRET add Sign in with Google.
// EMAIL (wrangler.toml) and the secret OWNER_EMAIL let the Developer password ask for a code by email.
// GITHUB_KEY lets Put to live move the test version to tinyhub.us.
// For phone and PC sync: photos need a third binding, PHOTOS (an R2 bucket used for nothing else).
// The timer in wrangler.toml runs online sale checks for people who turned them on. For those, a Nifty sign-in that can only read is kept here, locked with TOKEN.
// Shop sign-ins that people connect for sale checks are kept the same way: locked with TOKEN, and deleted when turned off.
// Prompts pass straight through. Kept are each person's name, email, shop name, profile picture and banner, when they joined and how many prompts they sent. Passwords arrive already scrambled and are scrambled again.
// Tiny Tokens keep the random number of each sale and the day, never what sold or for how much.
// Synced items and photos arrive encrypted. The key is kept here too, so that they appear when someone signs in on a new device: whoever runs this server could unlock them.
import { SENDERS, kindOf } from './lib/sale-words.js';
const isOwner = (request, env) => !!env.TOKEN && request.headers.get('authorization') === `Bearer ${env.TOKEN}`; // a missing token lets nobody in

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, x-api-key, anthropic-version, anthropic-beta, anthropic-dangerous-direct-browser-access', 'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE', 'access-control-max-age': '86400' };
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });
const no = (message, status) => reply({ error: { type: 'tinyhub', message } }, status);
const hash = async (text) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');

// Only what Flow State itself sends gets through, so a code can't be used for longer or dearer prompts. Keep in step with lib/ai.js.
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
  // shortcut: sync keys sit beside the data they lock. Keep them in a separate store if Flow State grows beyond people you know.
  'CREATE TABLE IF NOT EXISTS sync_keys (account TEXT PRIMARY KEY, key TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS watches (account TEXT PRIMARY KEY, secret TEXT NOT NULL, seen TEXT, checked INTEGER NOT NULL, ok INTEGER NOT NULL, status TEXT NOT NULL)', // online sale checks
  'CREATE TABLE IF NOT EXISTS phones (id TEXT PRIMARY KEY, account TEXT NOT NULL, endpoint TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL)', // where alerts go
  'CREATE TABLE IF NOT EXISTS inboxes (id TEXT PRIMARY KEY, account TEXT NOT NULL UNIQUE, code TEXT NOT NULL, at INTEGER NOT NULL)', // the private address sale emails are forwarded to
  'CREATE TABLE IF NOT EXISTS shops (account TEXT NOT NULL, mp TEXT NOT NULL, secret TEXT NOT NULL, checked INTEGER NOT NULL, ok INTEGER NOT NULL, status TEXT NOT NULL, PRIMARY KEY (account, mp))', // shop sign-ins people connected, locked
  'CREATE TABLE IF NOT EXISTS kept (id TEXT PRIMARY KEY, value TEXT NOT NULL)', // this server's own key for alerts
  'CREATE TABLE IF NOT EXISTS tokens (account TEXT NOT NULL, id TEXT NOT NULL, n INTEGER NOT NULL, at TEXT NOT NULL, PRIMARY KEY (account, id))', // Tiny Tokens: 1 for each sale, less than 0 when traded for AI credits
  'CREATE TABLE IF NOT EXISTS tries (id TEXT PRIMARY KEY, n INTEGER NOT NULL, until INTEGER NOT NULL)',
  `INSERT OR IGNORE INTO limits (id, open, each, total) VALUES (1, ${LIMITS.open}, ${LIMITS.each}, ${LIMITS.total})`,
].map((q) => db.prepare(q))).catch((e) => { ready = null; throw e; }));
// The one account you marked as admin: no credit limit, and it can't be stopped or removed. What it uses doesn't count toward everyone's limit.
const ADMIN = "COALESCE((SELECT value FROM kept WHERE id = 'admin'), '')";
const CREDIT_PRICE = 2; // a Tiny Token is worth 1 cent, so a credit costs 2 cents
const BOUGHT = `(SELECT COALESCE(-SUM(n), 0) / ${CREDIT_PRICE} FROM tokens WHERE account = accounts.id AND n < 0 AND at >= ?2)`; // credits traded for this month (?2)
// Each of these checks and saves in one step, so requests at the same moment can't slip past a limit.
// One request to an AI is one credit.
const COUNT = `UPDATE accounts SET used = CASE WHEN month = ?2 THEN used + 1 ELSE 1 END, month = ?2
  WHERE id = ?1 AND stopped = 0 AND (id = ${ADMIN} OR ((CASE WHEN month = ?2 THEN used ELSE 0 END) < most + ${BOUGHT} AND (SELECT COALESCE(SUM(used), 0) FROM accounts WHERE month = ?2 AND id <> ${ADMIN}) < (SELECT total FROM limits))) RETURNING name`;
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
    return me && me.id !== known.account ? no('That Google account already has its own Flow State account. Sign out here first.', 409) : enter(env, known.account);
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
      return open ? no('Too many new accounts today. Try again tomorrow.', 429) : no('New accounts are closed right now. Ask whoever shared Flow State with you.', 403);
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
const OFF = 'This account is turned off. Ask whoever shared Flow State with you.';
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
  try { await env.EMAIL.send({ to: env.OWNER_EMAIL, from: { email: 'code@tinyhub.us', name: 'Flow State' }, subject: `${fresh} is your Flow State code`, text: `Your Flow State Developer code is ${fresh}. It works once, for 10 minutes.\n\nIf you didn’t ask for it, someone knows your Developer password. Change it.` }); }
  catch (e) { return no(`Cloudflare couldn’t send the email (${e.code || 'unknown reason'}). Check the steps in the README.`, 502); }
  return reply({ ok: true });
}

async function owner(request, env, path, month, day) {
  if (!isOwner(request, env)) return no('This server belongs to another copy of Flow State. Use Copy server token, then save it in Cloudflare as the secret TOKEN.', 401);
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
  if (method === 'POST' && id.endsWith('/admin')) {
    const to = id.slice(0, -6);
    if (!await env.DB.prepare('UPDATE accounts SET stopped = 0 WHERE id = ?1 RETURNING id').bind(to).first()) return no('That account is no longer there.', 404);
    await env.DB.prepare("INSERT OR REPLACE INTO kept (id, value) VALUES ('admin', ?1)").bind(to).run(); return reply({ ok: true });
  }
  if (id && ['PATCH', 'DELETE'].includes(method) && await env.DB.prepare(`SELECT id FROM accounts WHERE id = ?1 AND id = ${ADMIN}`).bind(id).first()) return no('This is the admin account. It has no limit and can’t be stopped or removed.', 409);
  if (id && method === 'PATCH') {
    if (!prompts(body.most)) return no('Enter a whole number from 0 to 100,000.', 400);
    await env.DB.prepare('UPDATE accounts SET most = ?2, stopped = ?3 WHERE id = ?1').bind(id, body.most, body.stopped ? 1 : 0).run(); return reply({ ok: true });
  }
  if (id && method === 'DELETE') { await wipe(env, id); await stopWatch(env, id); await env.DB.batch(['DELETE FROM phones WHERE account = ?1', 'DELETE FROM inboxes WHERE account = ?1', 'DELETE FROM shops WHERE account = ?1', 'DELETE FROM tokens WHERE account = ?1', 'DELETE FROM profiles WHERE id = ?1', 'DELETE FROM logins WHERE account = ?1', 'DELETE FROM sessions WHERE account = ?1', 'DELETE FROM sync_keys WHERE account = ?1'].map((q) => env.DB.prepare(q).bind(id))); await env.DB.prepare('DELETE FROM accounts WHERE id = ?1').bind(id).run(); return reply({ ok: true }); }
  if (path !== '/people' || method !== 'GET') return no('Not found.', 404);
  const { results } = await env.DB.prepare(`SELECT accounts.id, name, most, month, used, stopped, tail, day, shop, photo, banner, accounts.id = ${ADMIN} AS admin, (SELECT MIN(email) FROM logins WHERE account = accounts.id) AS email, EXISTS (SELECT 1 FROM logins WHERE account = accounts.id AND id LIKE 'e:%') AS password FROM accounts LEFT JOIN profiles ON profiles.id = accounts.id ORDER BY admin DESC, day DESC, name`).all();
  return reply({ people: results.map(({ month: m, ...p }) => ({ ...p, used: m === month ? p.used : 0 })), limits: await env.DB.prepare('SELECT open, each, total FROM limits').first(), claude: !!env.CLAUDE_KEY, openai: !!env.OPENAI_KEY, google: !!(env.GOOGLE_ID && env.GOOGLE_SECRET) });
}

// ---------- Tiny Tokens ----------

// shortcut: sales arrive encrypted, so the server takes the app's word that one is real, with no limit on tokens. Only everyone's shared credit limit holds AI use back. Check sales here before tokens pay for a plan.
const EARN = `INSERT OR IGNORE INTO tokens (account, id, n, at) SELECT ?1, value, 1, ?3 FROM json_each(?2) WHERE true`;
const SPEND = `INSERT INTO tokens (account, id, n, at) SELECT ?1, ?2, -${CREDIT_PRICE}, ?3 WHERE (SELECT COALESCE(SUM(n), 0) FROM tokens WHERE account = ?1) >= ${CREDIT_PRICE}
  AND (SELECT COALESCE(SUM(used), 0) FROM accounts WHERE month = ?4 AND id <> ${ADMIN}) < (SELECT total FROM limits) RETURNING n`;
/** Notes sales it hasn't seen, trades tokens for one AI credit if asked, and says how many tokens are left. */
async function tokens(request, env, id) {
  const { sales = [], spend } = await request.json().catch(() => null) || {}, day = new Date().toISOString().slice(0, 10);
  if (!Array.isArray(sales) || sales.length > 5000 || !sales.every((x) => typeof x === 'string' && x && x.length <= 80)) return no('Those sales could not be read.', 400);
  if (sales.length) await env.DB.prepare(EARN).bind(id, JSON.stringify(sales.map((x) => `sale|${x}`)), day).run();
  if (spend && !await env.DB.prepare(SPEND).bind(id, `credit|${newCode()}`, day, day.slice(0, 7)).first()) return no(`A credit costs ${CREDIT_PRICE} Tiny Tokens, and there must be shared AI credits left this month. No tokens were used.`, 409);
  const { n } = await env.DB.prepare('SELECT COALESCE(SUM(n), 0) AS n FROM tokens WHERE account = ?1').bind(id).first();
  return reply({ tokens: n, price: CREDIT_PRICE });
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
// Google sends people back here, because every copy of Flow State has its own address and Google only accepts ones it knows.
// This server adds the secret to the exchange. Sign-ins pass through and are never kept, and no email is read here.
const WEB_APP = 'https://tinyhub.us/'; // where the web version lives
function googleBack(url) {
  const id = /^[\w-]+\.([a-p]{32}|web|test)$/.exec(url.searchParams.get('state') || '')?.[1]; // only ever to a browser extension or the web version
  if (id === 'test') return Response.redirect(`https://${TEST_HOST}/t/phone.html#google&${url.searchParams}`, 302);
  if (id === 'web') return Response.redirect(`${WEB_APP}#google&${url.searchParams}`, 302);
  return id ? Response.redirect(`https://${id}.chromiumapp.org/gmail?${url.searchParams}`, 302) : no('This Google sign-in didn’t come from Flow State.', 400);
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

/** Passes on one Depop shipping label, because a web page may not read files from another site. Only Depop's own addresses, only a PDF, and nothing is kept or noted. */
const LABEL_MOST = 5e6;
async function passLabel(request) {
  let at = (await request.json().catch(() => null))?.url;
  for (let hop = 0; hop < 4; hop++) {
    let u; try { u = new URL(at); } catch { break; }
    if (u.protocol !== 'https:' || u.port || u.username || !(u.hostname === 'depop.com' || u.hostname.endsWith('.depop.com'))) break;
    const res = await fetch(u.href, { redirect: 'manual' });
    if (res.status >= 300 && res.status < 400) { at = new URL(res.headers.get('location') || '', u).href; continue; }
    if (!res.ok || Number(res.headers.get('content-length')) > LABEL_MOST) break;
    const pdf = new Uint8Array(await res.arrayBuffer());
    if (pdf.length > LABEL_MOST || String.fromCharCode(...pdf.slice(0, 5)) !== '%PDF-') break;
    return new Response(pdf, { headers: { ...CORS, 'content-type': 'application/pdf', 'cache-control': 'no-store' } });
  }
  return no('That label could not be fetched.', 404);
}

/** tinyhub.us opens the app. www and http go to the one secure address, and browsers remember to use it. */
async function website(url, env) {
  if (url.origin !== 'https://tinyhub.us') return Response.redirect('https://tinyhub.us/', 301);
  const page = await env.ASSETS.fetch('https://tinyhub.us/phone.html');
  return new Response(page.body, { status: page.status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'strict-transport-security': 'max-age=31536000' } });
}

// ---------- The test version ----------

const REPO = 'bigskril/tinyhub', TEST_HOST = 'test.tinyhub.us';
const KINDS = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', png: 'image/png', svg: 'image/svg+xml', jpg: 'image/jpeg' };
/** test.tinyhub.us shows the branch named test, and only that one. It uses the live server, so changes to this file only count once they are live. */
async function testSite(path, env) {
  const [, file, kind] = /^\/t\/((?:[\w-]+\/)*[\w-]+\.(\w+))$/.exec(path) || [];
  if (!Object.hasOwn(KINDS, kind || '')) return Response.redirect(`https://${TEST_HOST}/t/phone.html`, 302);
  const res = await fetch(`https://raw.githubusercontent.com/${REPO}/test/${file}`, { headers: env.GITHUB_KEY ? { authorization: `Bearer ${env.GITHUB_KEY}` } : {}, cf: { cacheTtlByStatus: { '200-299': 60, '300-599': 0 } } });
  return new Response(res.body, { status: res.status, headers: { 'content-type': res.ok ? KINDS[kind] : 'text/plain', 'cache-control': 'no-cache', 'x-robots-tag': 'noindex' } });
}
/** Takes one change out of the test version and keeps everything after it. GitHub merges in a copy of the change that has it reversed, and refuses when later work builds on it. */
async function undoChange(ask, change, title) {
  const send = (path, body) => ask(path, { method: 'POST', body: JSON.stringify(body) }), read = async (res) => { if (!res.ok) throw res.status; return res.json(); };
  try {
    const before = await read(await ask(`git/commits/${change.parents[0].sha}`)), manifest = await read(await ask(`contents/manifest.json?ref=${change.sha}`)); // the version number never goes back
    const tree = await read(await send('git/trees', { base_tree: before.tree.sha, tree: [{ path: 'manifest.json', mode: '100644', type: 'blob', sha: manifest.sha }] }));
    const back = await read(await send('git/commits', { message: `Undo: ${title}\n\nUndoes ${change.sha}`, tree: tree.sha, parents: [change.sha] }));
    await read(await send('merges', { base: 'test', head: back.sha, commit_message: `Undo: ${title}` }));
    return reply({ ok: true });
  } catch (status) {
    if (status === 409) return no('Later changes build on this one, so it can’t be undone by itself. Nothing was changed. Ask Claude to undo it.', 409);
    return no([401, 403, 404].includes(status) ? 'The GitHub key may only read. It needs Contents: Read and write for the tinyhub repository.' : 'GitHub didn’t undo it. Try again in a minute.', 502);
  }
}
/** What the test version has that the live one doesn't, and putting exactly that live. Cloudflare then updates tinyhub.us by itself. */
async function goLive(request, env) {
  if (!env.GITHUB_KEY) return no('Put to live isn’t set up yet. In Cloudflare, add the secret GITHUB_KEY. The README has the steps.', 501);
  const ask = (path, o) => fetch(`https://api.github.com/repos/${REPO}/${path}`, { ...o, headers: { authorization: `Bearer ${env.GITHUB_KEY}`, accept: 'application/vnd.github+json', 'user-agent': 'TinyHub' } });
  const res = await ask('compare/main...test');
  if (!res.ok) return no(res.status === 401 ? 'GitHub no longer accepts the key. Make a new one and save it in Cloudflare as GITHUB_KEY.' : `GitHub answered ${res.status}. Try again in a minute.`, 502);
  const { commits } = await res.json(), sha = commits.at(-1)?.sha || '';
  if (!['GET', 'POST'].includes(request.method)) return no('Not found.', 404);
  const { sha: seen, undo } = request.method === 'POST' ? await request.json().catch(() => ({})) : {};
  if (request.method === 'GET' || undo) {
    const past = await ask('commits?sha=test&per_page=30');
    if (!past.ok) return no(`GitHub answered ${past.status}. Try again in a minute.`, 502);
    const all = (await past.json()).filter((c) => c.parents.length === 1), waiting = new Set(commits.map((c) => c.sha));
    const list = all.map((c) => ({ sha: c.sha, title: c.commit.message.split('\n')[0], live: !waiting.has(c.sha), undone: all.some((x) => x.commit.message.includes(`Undoes ${c.sha}`)) }));
    if (!undo) return reply({ ok: true, sha, changes: list });
    const i = list.findIndex((c) => c.sha === undo && !c.undone);
    return i < 0 ? no('That change was already undone, or is too old to undo here.', 409) : undoChange(ask, all[i], list[i].title);
  }
  if (!sha || seen !== sha) return no('The test version changed since you looked. Press Put to live again.', 409);
  const done = await ask('git/refs/heads/main', { method: 'PATCH', body: JSON.stringify({ sha, force: false }) }); // never overwrites something only the live version has
  if (done.ok) return reply({ ok: true });
  return no([401, 403, 404].includes(done.status) ? 'The GitHub key may only read. It needs Contents: Read and write for the tinyhub repository.' : 'The live version has a change the test version doesn’t, so nothing was changed.', 502);
}

// ---------- Online sale checks: Nifty's newest sales every 2 minutes, and an alert on the person's phones ----------
// Only for people who turn it on. The server has a Nifty sign-in of its own, because renewing one replaces it and would cut off the PC. It can only read.

const NIFTY = 'https://api.nifty.ai/api/mcp', NIFTY_AUTH = 'https://api.nifty.ai/api/auth/oauth2';
const MOST_PHONES = 5, AT_ONCE = 5; // 5 people with 5 phones stay under the 50 requests a free Worker may make per run
// shortcut: 5 people every 2 minutes, others wait their turn. Move to the paid plan and raise AT_ONCE if more than about 10 people use it.
const PUSH_SITES = /^(fcm\.googleapis\.com|[\w.-]+\.push\.services\.mozilla\.com|[\w.-]+\.notify\.windows\.com|[\w.-]+\.push\.apple\.com)$/;
const to64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
const from64 = (t) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const utf = (t) => new TextEncoder().encode(t), join = (...parts) => new Uint8Array(parts.flatMap((p) => [...new Uint8Array(p)]));

// Sign-ins are locked with TOKEN, so the database alone gives nobody access to Nifty.
const lockKey = async (env) => crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', utf(`watch|${env.TOKEN}`)), 'AES-GCM', false, ['encrypt', 'decrypt']);
async function lock(env, value) { const iv = crypto.getRandomValues(new Uint8Array(12)); return to64(join(iv, await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await lockKey(env), utf(JSON.stringify(value))))); }
async function unlock(env, text) { const b = from64(text); return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, await lockKey(env), b.slice(12)))); }

const refused = () => Object.assign(new Error('Nifty needs you to connect again.'), { signin: true });
const askNifty = (url, headers, body) => fetch(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(20000) });
async function renew(env, w, keys) {
  const res = await askNifty(`${NIFTY_AUTH}/token`, { 'content-type': 'application/x-www-form-urlencoded' }, new URLSearchParams({ grant_type: 'refresh_token', refresh_token: keys.refresh, client_id: keys.client, resource: NIFTY }));
  const t = await res.json().catch(() => ({}));
  if (res.status === 401 || ['invalid_grant', 'invalid_client'].includes(t.error)) throw refused();
  if (!res.ok || !t.access_token) throw new Error('Nifty could not renew the connection.');
  const now = { ...keys, access: t.access_token, until: Date.now() + (t.expires_in || 3600) * 1000, refresh: t.refresh_token || keys.refresh }, secret = await lock(env, now);
  await env.DB.prepare('UPDATE watches SET secret = ?2 WHERE account = ?1 AND secret = ?3').bind(w.account, secret, w.secret).run(); // at once: the old key no longer works
  w.secret = secret;
  return now;
}
async function newestSold(access) {
  const head = { authorization: `Bearer ${access}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
  const rpc = async (id, method, params) => {
    const res = await askNifty(NIFTY, head, JSON.stringify({ jsonrpc: '2.0', id, method, params })), text = await res.text();
    if (!res.ok) throw Object.assign(new Error(`Nifty returned an error (${res.status}).`), { expired: res.status === 401 });
    if (!id) return null;
    const session = res.headers.get('mcp-session-id'); if (session) head['mcp-session-id'] = session;
    // Replies come as plain JSON or as an event stream.
    for (const part of /^\s*[{[]/.test(text) ? [text] : text.split(/\r?\n\r?\n/).map((e) => e.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('\n'))) { try { const m = [].concat(JSON.parse(part)).find((x) => x.id === id); if (m?.result) return m.result; } catch { /* Not a message. */ } }
    throw new Error('Nifty sent a reply that could not be read.');
  };
  head['mcp-protocol-version'] = (await rpc(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'TinyHub', version: '1' } })).protocolVersion;
  await rpc(undefined, 'notifications/initialized');
  const r = await rpc(2, 'tools/call', { name: 'search_inventory', arguments: { filterType: 'sold', sort: 'sale_detected_at', sortOrder: 'desc', limit: 10, page: 0 } });
  const { results } = r.structuredContent || JSON.parse((r.content || []).find((c) => c.type === 'text' && /^\s*{/.test(c.text))?.text || '{}');
  if (r.isError || !Array.isArray(results)) throw new Error('Nifty’s sold list looks different than expected.');
  return results;
}

const saleKey = (row) => `${row.id}|${row.soldAt || ''}`;
/** Sales newer than any seen before. The list is newest first, so an old one that moves back into it is not new. */
function newSales(rows, seen) { const n = rows.findIndex((r) => seen.includes(saleKey(r))); return n < 0 ? rows : rows.slice(0, n); }
function saleText(rows) {
  const on = (row, status) => [...new Set((row.listings || []).filter((l) => l.status === status).map((l) => l.marketplace))].join(', '), [first] = rows;
  if (rows.length > 1) return { title: `${rows.length} new sales`, body: rows.map((r) => String(r.title || 'Item').slice(0, 60)).join('\n') };
  return { title: `Sold${on(first, 'SOLD') && ` on ${on(first, 'SOLD')}`}`, body: `${String(first.title || 'Item').slice(0, 120)}${on(first, 'LISTED') && `\nStill up on ${on(first, 'LISTED')}`}` };
}

/** One look for one person. The first only remembers what has already sold. */
async function checkSales(env, w) {
  const set = (sql, ...v) => env.DB.prepare(`UPDATE watches SET ${sql} WHERE account = ?1`).bind(w.account, ...v).run();
  try {
    let keys; try { keys = await unlock(env, w.secret); } catch { throw refused(); }
    if (!(keys.until > Date.now() + 60000)) keys = await renew(env, w, keys);
    let rows; try { rows = await newestSold(keys.access); } catch (e) { if (!e.expired) throw e; rows = await newestSold((await renew(env, w, keys)).access); }
    const found = w.seen === null ? [] : newSales(rows, JSON.parse(w.seen));
    if (found.length) await alertPhones(env, w.account, saleText(found));
    await set('seen = ?2, ok = ?3', JSON.stringify(rows.map(saleKey)), Date.now());
  } catch (e) {
    if (!e.signin) { console.log(e.message); return; } // may pass by itself
    await set("status = 'signin'");
    await alertPhones(env, w.account, { title: 'Nifty needs you', body: 'Online sale checks have stopped. On your PC, open Settings > Online sale checks and connect Nifty again.' });
  }
}
async function checkAll(env) {
  await setUp(env.DB);
  // Taking a turn and saving that is one step, so two runs never renew the same sign-in.
  const { results } = await env.DB.prepare("UPDATE watches SET checked = ?1 WHERE account IN (SELECT watches.account FROM watches JOIN accounts ON accounts.id = watches.account WHERE stopped = 0 AND status = '' AND checked < ?1 - 60000 ORDER BY checked LIMIT ?2) RETURNING account, secret, seen").bind(Date.now(), AT_ONCE).all();
  const shops = await env.DB.prepare("UPDATE shops SET checked = ?1 WHERE (account, mp) IN (SELECT shops.account, mp FROM shops JOIN accounts ON accounts.id = shops.account WHERE stopped = 0 AND status = '' AND checked < ?1 - ?3 ORDER BY checked LIMIT ?2) RETURNING account, mp, secret").bind(Date.now(), SHOPS_AT_ONCE, SHOP_GAP - 30000).all();
  await Promise.all([...results.map((w) => checkSales(env, w)), ...shops.results.map((w) => checkShop(env, w))]);
}

// ---------- Shop sign-ins: the sold list, read with a sign-in the person chose to connect ----------
// It only ever asks for the one address, with no disguise. If the shop refuses, checking stops and the person is told.

const SHOP_IDS = { poshmark: ['poshmark.com', /[0-9a-f]{24}/g], mercari: ['mercari.com', /m\d{8,}/g] }, SHOP_GAP = 5 * 60000;
// shortcut: 2 shops a run, so about 5 connections get a look every 5 minutes. Raise it on the paid plan.
const SHOPS_AT_ONCE = 2;
/** Which listed items show up among the sold ones. A place that shows no known sale, or too many at once, proves nothing. */
async function askShop(mp, k) {
  const res = await fetch(k.url, { redirect: 'manual', headers: { cookie: k.cookies, accept: 'application/json, text/html' }, signal: AbortSignal.timeout(20000) }); // a redirect could carry the sign-in elsewhere
  if (res.status >= 500) throw new Error(`${mp} returned an error (${res.status}).`);
  if (res.status === 401 || (res.status >= 300 && res.status < 400)) return { bad: 'signin' };
  if (!res.ok) return { bad: 'blocked' };
  const here = new Set((await res.text()).match(SHOP_IDS[mp][1]) || []), sales = Object.keys(k.live).filter((id) => here.has(id) && !k.told.includes(id));
  return !k.sold.some((id) => here.has(id)) || sales.length > 3 ? { bad: 'changed' } : { sales };
}
async function checkShop(env, w) {
  const set = (sql, ...v) => env.DB.prepare(`UPDATE shops SET ${sql} WHERE account = ?1 AND mp = ?2`).bind(w.account, w.mp, ...v).run();
  try {
    let k; try { k = await unlock(env, w.secret); } catch { k = null; }
    const r = k ? await askShop(w.mp, k) : { bad: 'signin' };
    if (r.bad) { await set('status = ?3', r.bad); await alertPhones(env, w.account, { title: `${SHOPS[w.mp]} needs you`, body: 'Its online checks have stopped. Open Sales in Flow State on your PC and connect it again.' }); return; }
    if (r.sales.length) {
      // Saved first, and only if nothing changed meanwhile, so one sale alerts once.
      const saved = await env.DB.prepare('UPDATE shops SET secret = ?3 WHERE account = ?1 AND mp = ?2 AND secret = ?4 RETURNING mp').bind(w.account, w.mp, await lock(env, { ...k, told: [...k.told, ...r.sales].slice(-200) }), w.secret).first();
      if (saved) await alertPhones(env, w.account, { title: `Sold on ${SHOPS[w.mp]}`, body: r.sales.map((id) => k.live[id]).join('\n') });
    }
    await set('ok = ?3', Date.now());
  } catch (e) { console.log(e.message); } // may pass by itself
}
async function shopRoutes(env, id, method, body) {
  const [host] = SHOP_IDS[Object.hasOwn(SHOP_IDS, body.mp) ? body.mp : ''] || [], old = host && await env.DB.prepare('SELECT secret, status FROM shops WHERE account = ?1 AND mp = ?2').bind(id, body.mp).first();
  if (!host || !['PUT', 'DELETE'].includes(method)) return no('Not found.', 404);
  if (method === 'DELETE') { await env.DB.prepare('DELETE FROM shops WHERE account = ?1 AND mp = ?2').bind(id, body.mp).run(); return reply({ ok: true }); }
  if (body.here === true) { await env.DB.prepare("UPDATE shops SET ok = ?3, checked = ?3 WHERE account = ?1 AND mp = ?2 AND status = ''").bind(id, body.mp, Date.now()).run(); return reply({ ok: true }); } // the person's own browser is looking, so the shop gets one visitor, not two
  const list = (v, most) => Array.isArray(v) && v.length <= most && v.every((x) => typeof x === 'string' && x.length < 60), live = body.live;
  if (!env.TOKEN || !live || typeof live !== 'object' || !list(Object.keys(live), 3000) || !Object.values(live).every((t) => typeof t === 'string' && t.length <= 80) || !list(body.sold, 200)) return no('That could not be read.', 400);
  let k = null; if (old) try { k = await unlock(env, old.secret); } catch { /* Connected again below. */ }
  if (!body.cookies) {
    if (!k) return no('Connect this shop again.', 400);
    const fresh = body.sold.filter((x) => k.live[x] && !k.told.includes(x)); // sales the browser found first
    const saved = await env.DB.prepare('UPDATE shops SET secret = ?3 WHERE account = ?1 AND mp = ?2 AND secret = ?4 RETURNING mp').bind(id, body.mp, await lock(env, { ...k, live, sold: body.sold, told: [...k.told, ...fresh].slice(-200) }), old.secret).first();
    if (saved && fresh.length) await alertPhones(env, id, { title: `Sold on ${SHOPS[body.mp]}`, body: fresh.map((x) => k.live[x]).join('\n') });
    return saved ? reply({ ok: true }) : no('Try again in a moment.', 409); // a check just saved something, which must not be undone
  }
  let url; try { url = new URL(body.url); } catch { /* Refused below. */ }
  if (url?.protocol !== 'https:' || url.port || !(url.hostname === host || url.hostname.endsWith(`.${host}`)) || typeof body.cookies !== 'string' || body.cookies.length > 16000 || /[\r\n]/.test(body.cookies)) return no('That could not be read.', 400);
  const now = { url: url.href, cookies: body.cookies, live, sold: body.sold, told: k?.told || [] }, r = await askShop(body.mp, now).catch(() => ({ bad: 'blocked' }));
  if (r.bad || r.sales.length) return no({ signin: `${SHOPS[body.mp]} didn’t accept your sign-in from the server. Nothing was saved.`, blocked: `${SHOPS[body.mp]} refused the Flow State server. Nothing was saved. It is still checked from this browser while your PC is on.` }[r.bad] || 'The server got a different page than this browser does. Nothing was saved.', 400);
  await env.DB.prepare("INSERT INTO shops (account, mp, secret, checked, ok, status) VALUES (?1, ?2, ?3, ?4, ?4, '') ON CONFLICT (account, mp) DO UPDATE SET secret = excluded.secret, checked = excluded.checked, ok = excluded.ok, status = ''").bind(id, body.mp, await lock(env, now), Date.now()).run();
  return reply({ ok: true });
}

// ---------- Sale emails, forwarded by the person's own Gmail filter ----------
// The address is a secret, and that is the only proof: an email can send its owner an alert and nothing else. Nothing is booked, removed or kept from it.

/** Subjects arrive coded when they hold more than plain letters (RFC 2047). */
const plain = (t) => String(t || '').replace(/(\?=)\s+(?==\?)/g, '$1').replace(/=\?([^?*]+)[^?]*\?([bq])\?([^?]*)\?=/gi, (all, set, how, x) => {
  try { return new TextDecoder(set).decode(Uint8Array.from(/b/i.test(how) ? atob(x) : x.replace(/_/g, ' ').replace(/=([\da-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))), (c) => c.charCodeAt(0))); } catch { return all; }
}).replace(/\s+/g, ' ').trim();
const SHOPS = { ebay: 'eBay', poshmark: 'Poshmark', mercari: 'Mercari', depop: 'Depop', vinted: 'Vinted', facebook: 'Facebook' };
/** The alert for an email, or null when it isn't about a sale. Only the sender and subject are read. */
function mailSale(from, coded) {
  const host = from.match(/@([\w.-]+)>?\s*$/)?.[1].toLowerCase() || '', mp = Object.keys(SENDERS).find((k) => SENDERS[k].some((d) => host === d || host.endsWith(`.${d}`))), subject = plain(coded);
  const title = subject.match(/^(.+?) just sold to /i)?.[1] || subject.match(/\bmade the sale for (.+)$/i)?.[1] || '';
  return mp && kindOf({ subject, snippet: '' }, title ? [title] : []) === 'sale' ? { title: `Sold on ${SHOPS[mp]}`, body: (title || subject).slice(0, 160) } : null;
}
async function gotMail(message, env) {
  await setUp(env.DB);
  const id = message.to.split('@')[0].toLowerCase(), box = await env.DB.prepare('SELECT inboxes.id, account FROM inboxes JOIN accounts ON accounts.id = inboxes.account WHERE inboxes.id = ?1 AND stopped = 0').bind(id).first();
  if (!box) return message.setReject('No such address.');
  const from = message.headers.get('from') || '', subject = message.headers.get('subject') || '';
  if (/\bforwarding-noreply@google\.com>?\s*$/i.test(from)) { // Gmail asks for this code before it forwards anything
    const code = plain(subject).match(/#(\d{6,12})\b/)?.[1] || (await new Response(message.raw).text()).match(/confirmation code:?\s*(\d{6,12})\b/i)?.[1];
    if (code) await env.DB.prepare('UPDATE inboxes SET code = ?2 WHERE id = ?1').bind(id, code).run();
    return;
  }
  const sale = mailSale(from, subject);
  if (!sale) return;
  await env.DB.prepare("UPDATE inboxes SET code = '', at = ?2 WHERE id = ?1").bind(id, Date.now()).run();
  await alertPhones(env, box.account, sale);
}

// ---------- Phone alerts (Web Push) ----------

const P256 = { name: 'ECDSA', namedCurve: 'P-256' };
/** The key that proves alerts come from this server. Made once, by itself. */
async function pushKey(env) {
  const get = () => env.DB.prepare("SELECT value FROM kept WHERE id = 'push'").first();
  let row = await get();
  if (!row) { const { privateKey } = await crypto.subtle.generateKey(P256, true, ['sign', 'verify']); await env.DB.prepare("INSERT OR IGNORE INTO kept (id, value) VALUES ('push', ?1)").bind(JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey))).run(); row = await get(); }
  const { kty, crv, x, y, d } = JSON.parse(row.value);
  return { open: to64(join([4], from64(x), from64(y))), key: await crypto.subtle.importKey('jwk', { kty, crv, x, y, d }, P256, false, ['sign']) };
}
/** Locks an alert so only that phone can read it (RFC 8291). */
async function sealPush(text, { p256dh, auth }, pair, salt) {
  const phone = from64(p256dh), mine = await crypto.subtle.exportKey('raw', pair.publicKey);
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', phone, { name: 'ECDH', namedCurve: 'P-256' }, false, []) }, pair.privateKey, 256);
  const derive = async (salted, from, info, size) => crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: salted, info }, await crypto.subtle.importKey('raw', from, 'HKDF', false, ['deriveBits']), size * 8);
  const base = await derive(from64(auth), shared, join(utf('WebPush: info\0'), phone, mine), 32);
  const key = await crypto.subtle.importKey('raw', await derive(salt, base, utf('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']), iv = await derive(salt, base, utf('Content-Encoding: nonce\0'), 12);
  return join(salt, [0, 0, 16, 0, 65], mine, await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, join(utf(text), [2])));
}
/** Returns how many phones the alert was handed to. */
async function alertPhones(env, account, what) {
  const { results } = await env.DB.prepare('SELECT id, endpoint, p256dh, auth FROM phones WHERE account = ?1').bind(account).all();
  if (!results.length) return 0;
  const { open, key } = await pushKey(env), part = (o) => to64(utf(JSON.stringify(o)));
  const sent = await Promise.all(results.map(async (p) => {
    try {
      const claim = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(p.endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: 'https://tinyhub.us' })}`;
      const proof = to64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf(claim)));
      const body = await sealPush(JSON.stringify(what), p, await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']), crypto.getRandomValues(new Uint8Array(16)));
      const res = await fetch(p.endpoint, { method: 'POST', redirect: 'manual', headers: { authorization: `vapid t=${claim}.${proof}, k=${open}`, 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '86400', urgency: 'high' }, body, signal: AbortSignal.timeout(20000) });
      if ([404, 410].includes(res.status)) await env.DB.prepare('DELETE FROM phones WHERE id = ?1').bind(p.id).run(); // that phone turned alerts off
      return res.ok;
    } catch (e) { console.log(e.message); return false; }
  }));
  return sent.filter(Boolean).length;
}

async function stopWatch(env, id) {
  const old = await env.DB.prepare('DELETE FROM watches WHERE account = ?1 RETURNING secret').bind(id).first();
  if (old) try { const k = await unlock(env, old.secret); await askNifty(`${NIFTY_AUTH}/revoke`, { 'content-type': 'application/x-www-form-urlencoded' }, new URLSearchParams({ token: k.refresh, token_type_hint: 'refresh_token', client_id: k.client })); } catch { /* Gone from here either way. */ }
}
async function watchRoutes(request, env, path, id) {
  const { method } = request, body = method === 'GET' ? {} : await request.json().catch(() => null) || {}, text = (v, most) => typeof v === 'string' && v.length > 0 && v.length <= most;
  if (path === '/watch' && method === 'GET') {
    const w = await env.DB.prepare('SELECT status, ok FROM watches WHERE account = ?1').bind(id).first(), { results } = await env.DB.prepare('SELECT endpoint FROM phones WHERE account = ?1').bind(id).all();
    return reply({ on: !!w, status: w?.status || '', ok: w?.ok || 0, phones: results.map((p) => p.endpoint), key: (await pushKey(env)).open, mail: await env.DB.prepare('SELECT id, code, at FROM inboxes WHERE account = ?1').bind(id).first(), shops: (await env.DB.prepare('SELECT mp, status, ok FROM shops WHERE account = ?1').bind(id).all()).results });
  }
  if (path === '/watch' && method === 'PUT') {
    if (!env.TOKEN || !text(body.client, 500) || !text(body.refresh, 4000)) return no('Nifty did not allow a lasting connection. Try again.', 400);
    await stopWatch(env, id);
    const w = { account: id, secret: await lock(env, { client: body.client, refresh: body.refresh }), seen: null };
    await env.DB.prepare("INSERT INTO watches (account, secret, checked, status, ok) VALUES (?1, ?2, ?3, '', 0)").bind(id, w.secret, Date.now()).run();
    await checkSales(env, w);
    return reply({ ok: true });
  }
  if (path === '/watch' && method === 'DELETE') { await stopWatch(env, id); return reply({ ok: true }); }
  if (path === '/watch/shop') return shopRoutes(env, id, method, body);
  if (path === '/watch/mail') {
    if (!['POST', 'DELETE'].includes(method)) return no('Not found.', 404);
    await env.DB.prepare('DELETE FROM inboxes WHERE account = ?1').bind(id).run();
    if (method === 'POST') await env.DB.prepare("INSERT INTO inboxes (id, account, code, at) VALUES (?1, ?2, '', 0)").bind(`sales-${crypto.randomUUID().replace(/-/g, '')}`, id).run();
    return reply({ ok: true });
  }
  if (path === '/watch/phone' && method === 'DELETE') { await env.DB.prepare('DELETE FROM phones WHERE account = ?1 AND endpoint = ?2').bind(id, String(body.endpoint)).run(); return reply({ ok: true }); }
  if (path !== '/watch/phone' || method !== 'POST') return no('Not found.', 404);
  let site; try { site = new URL(body.endpoint); } catch { /* Refused below. */ }
  if (!text(body.endpoint, 1000) || site?.protocol !== 'https:' || !PUSH_SITES.test(site.hostname) || !/^[\w-]{87}$/.test(body.p256dh) || !/^[\w-]{22}$/.test(body.auth)) return no('This browser’s alerts can’t be used. Try Chrome on your phone.', 400);
  const saved = await env.DB.prepare('INSERT INTO phones (id, account, endpoint, p256dh, auth) SELECT ?1, ?2, ?3, ?4, ?5 WHERE (SELECT COUNT(*) FROM phones WHERE account = ?2 AND id <> ?1) < ?6 ON CONFLICT (id) DO UPDATE SET account = excluded.account, p256dh = excluded.p256dh, auth = excluded.auth RETURNING id').bind(await hash(body.endpoint), id, body.endpoint, body.p256dh, body.auth, MOST_PHONES).first();
  if (!saved) return no(`Alerts are already on for ${MOST_PHONES} devices. Turn one off first.`, 400);
  return reply({ sent: await alertPhones(env, id, { title: 'Alerts are on', body: 'Flow State will tell you here when something sells.' }) > 0 });
}

const LINKS = { '/download': `https://github.com/${REPO}/archive/refs/heads/main.zip`, '/help': `https://github.com/${REPO}/issues` }; // so people see tinyhub.us
async function answer(request, env) {
  const url = new URL(request.url), { pathname } = url, google = !!(env.GOOGLE_ID && env.GOOGLE_SECRET), day = new Date().toISOString().slice(0, 10), month = day.slice(0, 7), ai = Object.hasOwn(AIS, pathname) && AIS[pathname];
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (url.hostname === TEST_HOST) return testSite(pathname, env);
  if (pathname === '/' && /^(www\.)?tinyhub\.us$/.test(url.hostname)) return website(url, env);
  if (pathname === '/') return reply({ tinyhub: 'ai', working: true });
  if (Object.hasOwn(LINKS, pathname)) return Response.redirect(LINKS[pathname], 302);
  if (pathname === '/google/back') return googleBack(url);
  if (!env.DB) return no('The AI server has no database yet. Add the DB binding in Cloudflare.', 501);
  await setUp(env.DB);
  if (/^\/(people(\/|$)|limits$|owner\/(code|check)$)/.test(pathname)) return owner(request, env, pathname, month, day);
  if (pathname === '/live' && isOwner(request, env)) return goLive(request, env);
  if (pathname === '/reset' && request.method === 'POST') return useReset(request, env);
  if (pathname === '/pair/take' && request.method === 'POST') return takePair(request, env);
  if (pathname === '/pair' && request.method === 'POST' && isOwner(request, env)) return leavePair(request, env); // your own devices
  const signing = ['/login', '/login/new', '/login/google'].includes(pathname), synced = /^\/(rows$|photos$|photo\/)/.test(pathname), watching = /^\/watch(\/(phone|mail|shop))?$/.test(pathname);
  if (pathname === '/login' && request.method === 'GET') return reply({ google: google ? env.GOOGLE_ID : '' });
  if (signing && request.method !== 'POST') return no('Not found.', 404);
  const mine = { '/pair': 'POST', '/sync': 'POST', '/profile': 'PUT', '/key': 'POST', '/password': 'PUT', '/tokens': 'POST', '/label': 'POST' }[pathname] === request.method;
  if (signing && !request.headers.get('authorization')) return login(request, env, url, month, day, null);
  if (!mine && !signing && !synced && !watching && !['/me', '/google', '/google/token', '/live'].includes(pathname) && (!ai || request.method !== 'POST')) return no('Not found.', 404);

  const code = await hash(request.headers.get('x-api-key') || (request.headers.get('authorization') || '').slice(7));
  // A code is one signed-in device's, or one you made by hand for an account.
  const who = await env.DB.prepare(`SELECT id, stopped, most + ${BOUGHT} AS most, month, used, id = ${ADMIN} AS admin FROM accounts WHERE id = ?1 OR id = (SELECT account FROM sessions WHERE id = ?1)`).bind(code, month).first();
  if (!who) return no('This device is signed out, or its account was removed. Sign in again in My Account.', 401);
  if (who.stopped) return no(OFF, 401);
  const { id } = who;
  if (pathname === '/live') return who.admin ? goLive(request, env) : no('Only the admin can put a version live.', 403);
  if (signing) return login(request, env, url, month, day, who);
  if (synced) return space(request, env, url, id);
  if (watching) return watchRoutes(request, env, pathname, id);
  if (mine) return { '/pair': leavePair, '/sync': openSpace, '/profile': profile, '/key': syncKey, '/password': newPass, '/tokens': tokens, '/label': passLabel }[pathname](request, env, id, code);
  if (pathname.startsWith('/google')) {
    if (!google) return no('Google sign-in isn’t set up on the server yet.', 501);
    return pathname === '/google' ? reply({ id: env.GOOGLE_ID }) : googleToken(request, env, url.origin);
  }
  if (!ai) { // how many credits are left: your own, or what everyone together has left if that is less
    const { total, all } = await env.DB.prepare(`SELECT total, (SELECT COALESCE(SUM(used), 0) FROM accounts WHERE month = ?1 AND id <> ${ADMIN}) AS "all" FROM limits`).bind(month).first();
    const { results: ways } = await env.DB.prepare('SELECT id, email FROM logins WHERE account = ?1').bind(id).all();
    return reply({ email: ways[0]?.email || '', password: ways.find((w) => w.id.startsWith('e:'))?.email || '', admin: !!who.admin, used: who.month === month ? who.used : 0, most: who.most, left: Math.max(0, Math.min(who.most - (who.month === month ? who.used : 0), total - all)) });
  }
  if (!env[ai.key]) return no('This AI isn’t set up on the shared server. Pick the other one in Settings > AI.', 501);
  const body = await request.text();
  if (body.length > MOST_BYTES || !allowed(ai, body)) return no('The shared AI server doesn’t allow this request. Both copies of Flow State may need an update.', 400);
  if (!await env.DB.prepare(COUNT).bind(id, month).first()) return no(`${who.month === month && who.used >= who.most || !who.most ? 'You’ve used all your AI credits' : 'Everyone together has used up the shared AI credits'} for this month. They start again on the 1st.`, 403);

  const res = await fetch(ai.url, { method: 'POST', headers: { 'content-type': 'application/json', ...ai.headers(env[ai.key]) }, body });
  if (res.ok) return new Response(res.body, { headers: { ...CORS, 'content-type': res.headers.get('content-type') || 'application/json' } });
  const why = await res.text();
  if (res.status === 401 || /credit.balance|insufficient_quota|spend_limit|usage_limit/i.test(why)) return no('The shared AI account needs attention: its key or its credit. Tell whoever gave you the code.', 502);
  return new Response(why, { status: res.status, headers: { ...CORS, 'content-type': 'application/json' } });
}

export default {
  fetch: (request, env) => answer(request, env).catch((e) => no(`The AI server had a problem: ${e.message || e}`, 500)),
  scheduled: (event, env) => checkAll(env),
  email: (message, env) => gotMail(message, env),
};
