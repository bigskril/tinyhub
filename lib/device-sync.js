// Keeps your phone and PC the same. Each device remembers what it last shared, so edits made on both sides can be combined.
import * as cloud from './cloud.js';
import * as cat from './catalog.js';
import { listPhotos } from './finder.js';

const KINDS = ['items', 'sales', 'expenses', 'goals', 'reviews', 'subs', 'lists', 'looks', 'shipped', 'asks'];
const PREFS = 'prefs/main'; // jobs, connections, sale checks and automations stay on each device
const NEWEST_FIRST = { sales: 'foundAt', looks: 'at' };

// ---------- Combining edits ----------

const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const tidy = (v) => (Array.isArray(v) ? v.map(tidy) : plain(v) ? Object.fromEntries(Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => [k, tidy(v[k])])) : v);
const text = (v) => JSON.stringify(tidy(v));
const same = (a, b) => text(a) === text(b);
const keyOf = (x) => (plain(x) ? x.id ?? x.brand : x);
const keyed = (list) => { const k = list.map(keyOf); return k.every((x) => x != null) && new Set(k).size === k.length; };

/** base: what both sides last agreed on. A field changed on one side keeps that change. Changed on both, this device wins. */
export function merge(base, mine, theirs) {
  if (same(mine, theirs) || same(theirs, base)) return mine;
  if (same(mine, base)) return theirs;
  if (plain(mine) && plain(theirs)) {
    const b = plain(base) ? base : {}, out = {};
    for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) { const v = merge(b[k], mine[k], theirs[k]); if (v !== undefined) out[k] = v; }
    return out;
  }
  if (Array.isArray(mine) && Array.isArray(theirs)) {
    const b = Array.isArray(base) ? base : [];
    if (![b, mine, theirs].every(keyed)) return mine;
    const [bm, mm, tm] = [b, mine, theirs].map((l) => new Map(l.map((x) => [keyOf(x), x])));
    const out = [];
    for (const [k, x] of tm) { if (mm.has(k)) out.push(merge(bm.get(k), mm.get(k), x)); else if (!bm.has(k) || !same(x, bm.get(k))) out.push(x); }
    for (const [k, x] of mm) if (!tm.has(k) && (!bm.has(k) || !same(x, bm.get(k)))) out.push(x);
    return out;
  }
  return mine;
}

// ---------- Records ----------

const prefsOf = (s) => ({ pricing: s.settings.pricing, writing: s.settings.writing, listing: s.settings.listing, me: s.settings.me, shipFrom: s.shipFrom });
// Email and page text stays on the device that read it.
export const records = (s) => new Map([...KINDS.flatMap((k) => s[k].map((x) => [`${k}/${x.id}`, x.pageText ? { ...x, pageText: undefined } : x])), [PREFS, prefsOf(s)]]);
const kindOf = (id) => id.slice(0, id.indexOf('/'));
const known = (id) => id === PREFS || KINDS.includes(kindOf(id));
export const photosOf = (s) => new Set([...s.items.flatMap((i) => i.d.photos), ...listPhotos(s)]);

/** Which version to keep. have: what this device last shared, if anything. */
function decide(have, mine, theirs, over) {
  if (!have) { // never shared from here: a phone, or a device just connected, takes over what is there. A PC keeps its own
    if (!mine) return theirs;
    if (!theirs) return over ? null : mine;
    return over || (theirs.status === 'sold' && mine.status !== 'sold') ? theirs : mine;
  }
  const base = have.j ? JSON.parse(have.j) : undefined;
  // Deleted on one side: gone, unless the other side changed it in the meantime.
  if (!theirs) return !mine || same(mine, base) ? null : mine;
  if (!mine) return base && same(theirs, base) ? null : theirs;
  return merge(base, mine, theirs);
}

/** Works incoming rows into your data. Changes s and base. Returns the photos nothing uses any more. */
export function take(s, base, rows, { phone = false, over = phone, now = Date.now() } = {}) {
  const before = photosOf(s), local = records(s), gone = [], arrived = new Set(), opened = [];
  for (const { id, rev, value } of rows) {
    const have = base[id];
    if (!known(id) || have?.rev >= rev) continue;
    const mine = local.get(id), kind = kindOf(id), next = kind === 'asks' && mine?.pc && value?.pc && mine.pc !== value.pc ? value : decide(have, mine, value, over || phone); // two computers claimed one request: the first to reach the server has it
    base[id] = { rev, j: value ? text(value) : null };
    if (id === PREFS) { if (next && next !== mine) { const { shipFrom, ...p } = next; Object.assign(s.settings, p); s.shipFrom = shipFrom; } continue; }
    if (!next) { if (mine) gone.push(id); continue; }
    if (kind === 'sales' && next.state === 'open' && (!mine || mine.state === 'review')) opened.push(id);
    // shortcut: a sale marked on the phone while offline and also found by the PC shows twice. Match them here if that happens in practice.
    if (!mine) { s[kind].push(next); arrived.add(kind); } else if (next !== mine) {
      const at = s[kind].findIndex((x) => x.id === mine.id), { pageText } = s[kind][at];
      s[kind][at] = pageText ? { ...next, pageText } : next;
    }
  }
  for (const k of KINDS) {
    const ids = new Set(gone.filter((id) => kindOf(id) === k).map((id) => id.slice(k.length + 1)));
    if (!ids.size) continue;
    if (k === 'items') cat.deleteItems(s, [...ids]); else s[k] = s[k].filter((x) => !ids.has(x.id));
  }
  for (const [k, at] of Object.entries(NEWEST_FIRST)) if (arrived.has(k)) s[k].sort((a, b) => (b[at] || 0) - (a[at] || 0));
  if (!phone) catchUp(s, opened, now);
  const after = photosOf(s);
  return [...before].filter((p) => !after.has(p));
}

// The PC does the marketplace work, so its queue has to follow what you did on the phone.
function catchUp(s, opened, now) {
  const sales = new Map(s.sales.map((x) => [x.id, x]));
  for (const j of s.jobs) {
    if (j.type !== 'delist' || !['waiting', 'needs you', 'failed'].includes(j.status)) continue;
    if (sales.get(j.saleId)?.state === 'dismissed') j.status = 'cancelled';
    else if (!j.linkId && !cat.findItem(s, j.itemId)?.markets.includes(j.mp)) Object.assign(j, { status: 'done', error: '', endedAt: now });
  }
  cat.queueDelists(s, opened.map((id) => sales.get(id.slice(6))).filter((x) => x && now - x.foundAt < 7 * 86400000), now);
}

/** What this device has to tell the server. */
export function outgoing(s, base) {
  const local = records(s), out = [];
  for (const [id, x] of local) { const j = text(x), have = base[id]; if (have?.j !== j) out.push({ id, base: have?.rev || 0, j }); }
  for (const [id, have] of Object.entries(base)) if (have.j !== null && !local.has(id)) out.push({ id, base: have.rev, j: null });
  return out;
}

/** A device that lost its data must not empty the others. */
export function tooMany(out, base) {
  const items = (id) => id.startsWith('items/'), n = out.filter((r) => r.j === null && items(r.id)).length;
  const all = Object.entries(base).filter(([id, b]) => items(id) && b.j !== null).length;
  return n > 10 && n > all * 0.3 ? n : 0;
}

// ---------- One sync ----------

/** store: get(key), set({}), remove(key). photos: ids(), get(id), drop(ids). change(fn) edits the saved data, load() reads it. */
export function deviceSync({ store, load, change, photos, phone = false, budget = 50000 }) {
  let noPhotos = 0;

  async function rows(cfg) {
    let base = await store.get('syncBase') || {}, since = await store.get('syncKinds') === KINDS.length && await store.get('syncSince') || 0; // a version that knows more kinds reads again what it passed over
    const save = () => store.set({ syncBase: base, syncSince: since, syncKinds: KINDS.length }), over = !!await store.get('syncTake');
    for (let round = 0; round < 8; round++) {
      const news = [], from = since;
      for (let more = true; more;) {
        const r = await cloud.readRows(cfg, since);
        if (r.top < Object.values(base).reduce((n, b) => Math.max(n, b.rev), since)) { base = {}; since = 0; news.length = 0; await store.remove('syncPhotos'); continue; } // the server was emptied: share everything again
        for (const x of r.rows) {
          since = Math.max(since, x.rev);
          if (known(x.id) && !(base[x.id]?.rev >= x.rev)) news.push({ id: x.id, rev: x.rev, value: x.data == null ? null : JSON.parse(await cloud.openText(cfg, x.data, x.id)) });
        }
        more = r.more;
      }
      let out, unused = [];
      if (news.length) out = await change((s) => { unused = take(s, base, news, { phone, over }); return outgoing(s, base); });
      else out = outgoing(await load(), base);
      if (since !== from) await save();
      if (unused.length) await photos.drop(unused);
      if (!out.length) return;
      const n = tooMany(out, base);
      if (n && !await store.get('syncAllow')) throw Object.assign(new cloud.SyncError(`${n} items are missing on this device. Sync is waiting for you to say whether to delete them everywhere.`), { ask: true });
      await store.remove('syncAllow');

      let refused = 0;
      while (out.length) {
        const part = [];
        for (let size = 0; out.length && part.length < 100 && size < 600000;) { const r = out.shift(); part.push({ ...r, data: r.j === null ? null : await cloud.sealText(cfg, r.j, r.id) }); size += part.at(-1).data?.length || 0; }
        const saved = new Map((await cloud.saveRows(cfg, part.map(({ id, base: b, data }) => ({ id, base: b, data })))).map((r) => [r.id, r.rev]));
        for (const r of part) if (saved.has(r.id)) base[r.id] = { rev: saved.get(r.id), j: r.j }; else refused++;
        await save();
      }
      if (!refused) return; // otherwise the other device was first: read its version, combine, and try again
    }
  }

  // Requests to list from a phone. A claim is shared first and acted on once the server has it, so two computers never list one item twice.
  async function takeAsks(cfg) {
    const free = (s) => s.asks.filter((a) => a.status === 'asked' && !a.stop && !a.pc && cat.findItem(s, a.itemId));
    let me = await store.get('pcId'), s = await load();
    if (!s.asks.some((a) => a.status === 'asked')) return 0;
    if (!me) await store.set({ pcId: me = crypto.randomUUID() });
    if (free(s).length) { await change((now) => { for (const a of free(now)) a.pc = me; }); await rows(cfg); s = await load(); }
    const base = await store.get('syncBase') || {}, ready = [];
    for (const a of s.asks) {
      if (a.status !== 'asked' || a.stop || a.pc !== me || JSON.parse(base[`asks/${a.id}`]?.j || '{}').pc !== me) continue;
      const got = await Promise.all((cat.findItem(s, a.itemId)?.d.photos || []).map((id) => Promise.resolve(photos.get(id)).catch(() => null)));
      if (got.every(Boolean)) ready.push(a.id); // photos can still be on their way from the phone: the next sync looks again
    }
    if (ready.length) { await change((now) => cat.startAsks(now, ready)); await rows(cfg); }
    return ready.length;
  }

  /** Sends photos for up to `budget` ms. Returns how many are left. The PC also collects the other devices’ photos; a phone gets each one when it is shown. */
  async function pictures(cfg) {
    if (Date.now() - noPhotos < 600000) return -1;
    const used = photosOf(await load()), here = new Set(await photos.ids()), end = Date.now() + budget;
    const old = await store.get('syncPhotos') || {};
    let sent = { ...old }; // id: 1 once your data has used it, so an unused one can be removed
    let todo = [...used].filter((id) => !(id in sent) && here.has(id));
    try {
      if (todo.length) {
        const there = await cloud.photoList(cfg);
        sent = Object.fromEntries(there.map((id) => [id, sent[id] || 0]));
        todo = todo.filter((id) => !(id in sent));
        await Promise.all([0, 1, 2].map(async () => {
          while (todo.length && Date.now() < end) { const id = todo.shift(), blob = await photos.get(id); if (blob) await cloud.sendPhoto(cfg, id, blob); sent[id] = 1; }
        }));
      }
      for (const id of Object.keys(sent)) if (used.has(id)) sent[id] = 1; else if (sent[id] && Date.now() < end) { await cloud.removePhoto(cfg, id); delete sent[id]; }
      if (!phone) {
        const lacking = [...used].filter((id) => !here.has(id)).sort(() => Math.random() - 0.5); // a photo that is nowhere can't hold up the rest
        for (let misses = 0; lacking.length && misses < 3 && Date.now() < end;) if (!await photos.get(lacking.pop())) misses++;
      }
    } catch (e) { if (e.status !== 501) throw e; noPhotos = Date.now(); return -1; } finally { if (!same(sent, old)) await store.set({ syncPhotos: sent }); }
    return todo.length;
  }

  let line = Promise.resolve();
  const inLine = (fn) => { const run = line.then(fn); line = run.catch(() => {}); return run; };
  const forget = () => store.remove(['syncBase', 'syncSince', 'syncAllow', 'syncPhotos', 'syncInfo', 'syncTake', 'syncHome']);

  /** Never throws: the result is kept for Settings. */
  const run = (cfg) => inLine(async () => {
    const old = await store.get('syncInfo') || {};
    let info;
    let asks = 0;
    try { if (!phone && cat.followAsks(await load())) await change(cat.followAsks); await rows(cfg); if (!phone) asks = await takeAsks(cfg); await store.remove('syncTake'); const left = await pictures(cfg); info = { at: Date.now(), left: Math.max(0, left), noPhotos: left < 0 }; }
    catch (e) { info = { ...old, error: e.message, offline: !!e.offline, ask: !!e.ask }; }
    await store.set({ syncInfo: info });
    return { ...info, asks };
  });
  return { run, inLine, forget };
}
