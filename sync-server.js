// Flow State sync server: a Cloudflare Worker that keeps your data so your phone and PC can share it.
// Don't copy this file by hand. Flow State > Settings > Phone and PC sync copies it with your own token filled in.
// Everything arrives encrypted by your devices. The key never comes here, so nothing stored can be read here.
// Bindings: DB (a D1 database) and, for photos, PHOTOS (an R2 bucket).
const TOKEN = '__TOKEN__';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, PUT, POST, DELETE', 'access-control-max-age': '86400' };
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });

const TABLE = ['CREATE TABLE IF NOT EXISTS rows (id TEXT PRIMARY KEY, rev INTEGER NOT NULL, base INTEGER NOT NULL, data TEXT)', 'CREATE INDEX IF NOT EXISTS by_rev ON rows (rev)'];
const READ = 'SELECT id, rev, data FROM rows WHERE rev > ?1 ORDER BY rev LIMIT 200';
const TOP = 'SELECT COALESCE(MAX(rev), 0) AS top FROM rows';
// A row is saved only if nobody changed it since the sender last saw it. Rows that come back were saved.
const SAVE = `INSERT INTO rows (id, rev, base, data)
  SELECT value ->> 'id', (SELECT COALESCE(MAX(rev), 0) FROM rows) + key + 1, value ->> 'base', value ->> 'data' FROM json_each(?1) WHERE true
  ON CONFLICT (id) DO UPDATE SET rev = excluded.rev, base = excluded.base, data = excluded.data WHERE rows.rev = excluded.base
  RETURNING id, rev`;

let ready;
const table = (db) => (ready ||= db.batch(TABLE.map((q) => db.prepare(q))).catch((e) => { ready = null; throw e; }));

async function answer(request, env) {
  const { pathname, searchParams } = new URL(request.url), { method } = request;
  if (method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (pathname === '/') return reply({ tinyhub: 'sync', working: true });
  if (request.headers.get('authorization') !== `Bearer ${TOKEN}`) return reply({ error: 'token' }, 401);

  if (pathname === '/rows') {
    if (!env.DB) return reply({ error: 'no database' }, 501);
    await table(env.DB);
    if (method === 'POST') return reply({ saved: (await env.DB.prepare(SAVE).bind(await request.text()).all()).results });
    const [rows, top] = await env.DB.batch([env.DB.prepare(READ).bind(Number(searchParams.get('since')) || 0), env.DB.prepare(TOP)]);
    return reply({ rows: rows.results, top: top.results[0].top, more: rows.results.length === 200 });
  }
  if (!env.PHOTOS) return reply({ error: 'no photo storage' }, 501);
  if (pathname === '/photos') {
    const page = await env.PHOTOS.list({ cursor: searchParams.get('cursor') || undefined });
    return reply({ ids: page.objects.map((o) => o.key), cursor: page.truncated ? page.cursor : null });
  }
  const id = pathname.startsWith('/photo/') && decodeURIComponent(pathname.slice(7));
  if (!id || id.length > 200) return reply({ error: 'not found' }, 404);
  if (method === 'PUT') {
    if (Number(request.headers.get('content-length')) > 15e6) return reply({ error: 'too big' }, 413);
    await env.PHOTOS.put(id, await request.arrayBuffer());
    return reply({ ok: true });
  }
  if (method === 'DELETE') { await env.PHOTOS.delete(id); return reply({ ok: true }); }
  const photo = await env.PHOTOS.get(id);
  return photo ? new Response(photo.body, { headers: CORS }) : reply({ error: 'not found' }, 404);
}

export default {
  fetch: (request, env) => answer(request, env).catch((e) => reply({ error: String(e.message || e) }, 500)),
};
