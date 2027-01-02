// Listing details, pricing, scheduling, automation settings and money. No browser calls, so it is testable.
import * as core from './core.js';
import { MARKETS, MARKET_IDS } from './markets.js';
import { cleanSku, normalize } from './match.js';
import { cleanLook } from './look.js';
import { cleanAll, cleanSites, siteGaps } from './forms.js';

export const CONDITIONS = ['New with tags', 'New without tags', 'Like new', 'Good', 'Fair', 'Poor'];
export const EXPENSE_TYPES = ['Inventory', 'Shipping supplies', 'Postage', 'Travel', 'Software', 'Fees', 'Other'];

const DAY = 86400000;
const uid = () => crypto.randomUUID();
const money = (v) => { const n = Number(v); return v === '' || v == null || !Number.isFinite(n) || n < 0 ? null : Math.round(n * 100) / 100; };
const text = (v, max) => String(v ?? '').trim().slice(0, max);
const clamp = (v, lo, hi, dflt) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt; };

const blank = () => ({
  description: '', price: null, cost: null, brand: '', size: '', color: '', condition: 'Good', category: '',
  weightOz: null, labels: [], notes: '', photos: [], prices: {}, ebayCategory: '', aspects: {}, sites: {},
});

// Each automation starts off. Caps are per day; runs stop at the cap.
const RULES = {
  poshmark: { accept: { on: false, by: 'price', percent: 75, profit: 50, amount: null, cap: 10 }, share: { on: false, cap: 200 }, follow: { on: false, cap: 50 }, offer: { on: false, cap: 25, percent: 10 }, relist: { on: false, cap: 5, days: 60 } },
  mercari: { offer: { on: false, cap: 25, percent: 10 }, relist: { on: false, cap: 5, days: 60 } },
  depop: { accept: { on: false, by: 'price', percent: 75, profit: 50, amount: null, cap: 10 }, offer: { on: false, cap: 25, percent: 10 }, relist: { on: false, cap: 5, days: 60 } },
  ebay: { accept: { on: false, by: 'price', percent: 75, profit: 50, amount: null, cap: 10 }, offer: { on: false, cap: 25, percent: 10 }, relist: { on: false, cap: 5, days: 90 } },
};

const picture = (v) => (/^data:image\/jpeg;base64,[\w+/=]+$/.test(v) && v.length <= 60000 ? v : '');
export function upgrade(saved) {
  const s = core.upgrade(saved);
  if (!saved) s.settings.markets.vinted.on = false; // opening your sold page yourself still works
  s.jobs ||= []; s.asks ||= []; s.expenses ||= []; s.log ||= []; s.usage ||= {}; s.nifty ||= {}; s.mail ||= {}; s.goals ||= []; s.reviews ||= []; s.subs ||= []; s.notSubs ||= []; s.finds ||= []; s.lists ||= []; s.looks ||= []; s.shipped ||= []; s.offers ||= []; s.accepted ||= {};
  s.shipFrom ||= Date.now() - 5 * DAY; // sales from before To ship existed have long been sent
  const p = s.settings;
  p.pricing ||= {};
  for (const mp of MARKET_IDS) p.pricing[mp] = { percent: 0, end99: false, ...p.pricing[mp] };
  p.autoDelist = Object.fromEntries(MARKET_IDS.map((mp) => [mp, !!p.autoDelist?.[mp]]));
  p.browserOk = !!p.browserOk; // you accepted the account risk of browser automation
  p.press = p.press ?? p.browserOk; // press the List button on sites without an official connection
  p.paused = !!p.paused;
  if (p.markets.vinted.soldUrl === 'https://www.vinted.com/my_orders/sold') p.markets.vinted.soldUrl = MARKETS.vinted.soldUrl; // Vinted took that page down
  p.look = cleanLook(saved ? p.look : { mode: 'flow2' }); // new people start in Flow State, everyone else keeps their look
  p.me = { name: '', shop: '', helper: '', photo: '', banner: '', store: '', ...p.me };
  if (p.writing?.photos === 8 && !p.writing.all) p.writing.photos = 10; // 8 was the old start, and a tag is often the last photo
  p.writing = { length: 'medium', tone: 'plain', photos: 10, tags: false, always: '', ...p.writing, all: true };
  p.listing = { condition: '', weightOz: null, skuPrefix: '', label: '', footer: '', sites: [], ...p.listing };
  p.rules ||= {};
  for (const [mp, rules] of Object.entries(RULES)) {
    p.rules[mp] = Object.fromEntries(Object.entries(rules).map(([k, v]) => [k, { ...v, ...p.rules[mp]?.[k] }]));
  }
  for (const x of s.sales) {
    if (x.why?.includes('Listora')) { x.why = x.why.replace('Listora', 'Flow State'); x.title = x.title.replace('Listora', 'Flow State'); }
    // Earlier versions kept page text that could include the buyer's address. Only the receipt number is needed.
    if (x.pageText && !x.mail && !x.candidates?.length) { x.orderNo ||= core.receiptNo(x.pageText); delete x.pageText; }
    if (x.mp === 'ebay') delete x.pageText; // nothing that could name an eBay buyer is kept
  }
  for (const i of s.items) { i.d ={ ...blank(), ...i.d }; i.listedAt ||= {}; i.ended ||= {}; }
  return s;
}

/** How many items have a listing step waiting on the person. */
export const itemsWaiting = (s) => new Set(s.jobs.filter((j) => ['needs you', 'failed'].includes(j.status)).map((j) => j.itemId)).size;
export const findItem = (s, id) => s.items.find((i) => i.id === id);

// ---------- Items ----------

function cleanDetails(d, before) {
  const out = { ...before };
  const has = (k) => k in d;
  if (has('description')) out.description = text(d.description, 5000);
  for (const k of ['brand', 'size', 'color', 'category', 'ebayCategory']) if (has(k)) out[k] = text(d[k], 120);
  if (has('notes')) out.notes = text(d.notes, 2000);
  if (has('condition') && CONDITIONS.includes(d.condition)) out.condition = d.condition;
  for (const k of ['price', 'cost', 'weightOz']) if (has(k)) out[k] = money(d[k]);
  if (has('labels')) out.labels = [...new Set([].concat(d.labels).map((l) => text(l, 40)).filter(Boolean))];
  if (has('photos')) out.photos = [].concat(d.photos).filter((p) => typeof p === 'string');
  if (has('prices')) out.prices = Object.fromEntries(MARKET_IDS.map((m) => [m, money(d.prices?.[m])]).filter(([, v]) => v != null));
  if (has('aspects')) {
    out.aspects = Object.fromEntries(Object.entries(d.aspects || {}).map(([k, v]) => [text(k, 65), text(v, 65)]).filter(([k, v]) => k && v));
  }
  if (has('all')) out.all = cleanAll(d.all);
  if (has('sites')) out.sites = cleanSites(d.sites, out);
  return out;
}

// Saves an item. Fields you leave out keep their current value.
export function saveItem(s, data, now = Date.now()) {
  const old = data.id && findItem(s, data.id);
  if (data.id && !old) throw new Error('That item no longer exists.');
  const base = old
    ? { title: old.title, sku: old.sku, qty: old.qty, markets: old.markets, links: Object.fromEntries(Object.entries(old.links).map(([k, v]) => [k, v.url])) }
    : { markets: [], links: {} };
  const before = new Set(old?.markets || []);
  core.saveItem(s, { ...base, ...data }, now);
  const item = old || s.items.at(-1);
  item.d = cleanDetails(data.d || {}, item.d || blank());
  item.listedAt ||= {}; item.ended ||= {};
  for (const mp of item.markets) if (!before.has(mp)) item.listedAt[mp] ||= now;
  return item.id;
}

// Adds many new items at once. Either every row is fine and all go in, or none do.
export function addItems(s, list, now = Date.now()) {
  list.forEach((x, n) => { if (!text(x.title, 1)) throw new Error(`Item ${n + 1} needs a title.`); });
  return list.map((x) => saveItem(s, { title: text(x.title, 140), sku: x.sku, qty: x.qty, d: x.d }, now));
}

// Past sales stay, with the cost noted on them, so your finances don't change. Returns the photos no item uses any more.
export function deleteItems(s, ids) {
  const gone = new Set(ids), out = s.items.filter((i) => gone.has(i.id));
  s.items = s.items.filter((i) => !gone.has(i.id));
  for (const i of out) {
    if (i.nifty) s.nifty.skip = [...new Set([...(s.nifty.skip || []), i.nifty.id])]; // so a sync doesn't bring it back
    if (i.d.cost != null) for (const x of s.sales) if (x.itemId === i.id) x.cost = i.d.cost;
  }
  s.sales = s.sales.filter((x) => !(x.state === 'review' && x.candidates?.length && x.candidates.every((id) => gone.has(id))));
  for (const x of s.sales) if (x.state === 'review' && x.candidates) x.candidates = x.candidates.filter((id) => !gone.has(id));
  s.jobs = s.jobs.filter((j) => !gone.has(j.itemId));
  const used = new Set(s.items.flatMap((i) => i.d.photos));
  return { n: out.length, photos: [...new Set(out.flatMap((i) => i.d.photos))].filter((p) => !used.has(p)) };
}

export function duplicateItem(s, id) {
  const i = findItem(s, id);
  if (!i) throw new Error('That item no longer exists.');
  return saveItem(s, { title: i.title, sku: '', qty: 1, d: structuredClone(i.d) });
}

export function markListed(s, id, mp, link, now = Date.now()) {
  const i = findItem(s, id);
  if (!i) return;
  if (!i.markets.includes(mp)) i.markets = MARKET_IDS.filter((m) => m === mp || i.markets.includes(m));
  i.firstAt = Math.min(i.firstAt ?? now, ...Object.values(i.listedAt), now); // relisting is not a new listing
  i.listedAt[mp] = now;
  delete i.ended[mp];
  if (link) i.links[mp] = link; else delete i.links[mp];
}

// The listing is gone from a marketplace: update the item and any sale checklist waiting on it.
export function markDelisted(s, id, mp, now = Date.now()) {
  const i = findItem(s, id);
  if (!i) return;
  i.markets = i.markets.filter((m) => m !== mp);
  delete i.links[mp];
  i.ended[mp] = now;
  // Nothing is left for a queued removal to do. One with its own link is for an older copy of the listing.
  for (const j of s.jobs) if (j.type === 'delist' && j.itemId === id && j.mp === mp && !j.linkId && ['waiting', 'needs you', 'failed'].includes(j.status)) Object.assign(j, { status: 'done', error: '', endedAt: now });
  for (const sale of s.sales) if (sale.itemId === id && sale.remaining?.includes(mp)) core.toggleRemoved(s, sale.id, mp, true);
}

export function listingStatus(i, mp) {
  if (i.status === 'sold' && i.soldOn === mp) return 'sold';
  if (i.markets.includes(mp)) return 'listed';
  return i.ended?.[mp] ? 'delisted' : 'none';
}

export function bulkEdit(s, ids, change) {
  let n = 0;
  for (const id of ids) {
    const i = findItem(s, id);
    if (!i) continue;
    if (change.addLabel) i.d.labels = [...new Set([...i.d.labels, text(change.addLabel, 40)])];
    if (change.removeLabel) i.d.labels = i.d.labels.filter((l) => l !== change.removeLabel);
    if (change.pricePercent != null && i.d.price != null) {
      const pct = clamp(change.pricePercent, -90, 500, 0);
      i.d.price = Math.max(1, Math.round(i.d.price * (100 + pct)) / 100);
    }
    if (change.fillCost != null && i.d.cost == null) i.d.cost = money(change.fillCost); // never replaces a cost you have
    n++;
  }
  return n;
}

// Same SKU, or the same title, on more than one active item.
export function duplicates(s) {
  const groups = new Map();
  for (const i of s.items) {
    if (i.status !== 'active') continue;
    for (const key of [i.sku && `sku:${cleanSku(i.sku)}`, `title:${normalize(i.title)}`]) {
      if (key) groups.set(key, [...(groups.get(key) || []), i.id]);
    }
  }
  const seen = new Set();
  return [...groups.values()].filter((g) => {
    const k = [...g].sort().join();
    return g.length > 1 && !seen.has(k) && seen.add(k);
  });
}

// Joins two records of one physical item, keeping the first and filling its gaps from the second.
export function mergeItems(s, keepId, dropId) {
  const a = findItem(s, keepId), b = findItem(s, dropId);
  if (!a || !b || a === b) throw new Error('Pick two different items.');
  a.markets = MARKET_IDS.filter((m) => a.markets.includes(m) || b.markets.includes(m));
  a.links = { ...b.links, ...a.links };
  a.listedAt = { ...b.listedAt, ...a.listedAt };
  for (const [k, v] of Object.entries(b.d)) {
    const cur = a.d[k];
    if (cur == null || cur === '' || (Array.isArray(cur) && !cur.length)) a.d[k] = v;
  }
  for (const sale of s.sales) if (sale.itemId === dropId) sale.itemId = keepId;
  s.items = s.items.filter((i) => i !== b);
}

// ---------- Listing preferences ----------

export const LENGTHS = { short: 'Short', medium: 'Medium', long: 'Detailed' };
export const TONES = { plain: 'Plain facts', friendly: 'Friendly', polished: 'Polished shop' };

// The next free SKUs after the highest one with this start, written the same way: B-0435 is followed by B-0436.
export function nextSkus(s, prefix, n, taken = []) {
  if (!prefix) return Array(n).fill('');
  let top = 0, width = 1;
  for (const sku of [...s.items.map((i) => i.sku), ...taken]) {
    if (!sku?.toLowerCase().startsWith(prefix.toLowerCase())) continue;
    const m = sku.slice(prefix.length).match(/^\d{1,9}$/);
    if (m && Number(m[0]) >= top) { top = Number(m[0]); width = m[0].length; }
  }
  return Array.from({ length: n }, (_, i) => prefix + String(top + i + 1).padStart(width, '0'));
}

// ---------- Prices ----------

export function priceFor(s, item, mp) {
  if (item.d.prices[mp] != null) return item.d.prices[mp];
  if (item.d.price == null) return null;
  const r = s.settings.pricing[mp];
  let p = item.d.price * (1 + r.percent / 100);
  if (r.end99) p = Math.max(1, Math.round(p)) - 0.01;
  return Math.max(1, Math.round(p * 100) / 100);
}

export function missing(s, item, mp) {
  const out = [];
  if (!item.d.photos.length) out.push('a photo');
  if (priceFor(s, item, mp) == null) out.push('a price');
  if (!item.d.description) out.push('a description');
  const max = MARKETS[mp].titleMax;
  if (max && item.title.length > max) out.push(`a title of ${max} characters or fewer`);
  if (mp === 'ebay' && !item.d.ebayCategory) out.push('an eBay category');
  return out;
}

/** Everything still needed before this can go up without you. */
export const gaps = (s, item, mp) => [...missing(s, item, mp), ...siteGaps(item.d, mp)];

// ---------- Jobs ----------

export function addJob(s, type, mp, itemId, runAt = Date.now(), extra = {}) {
  const same = s.jobs.find((j) => j.type === type && j.mp === mp && j.itemId === itemId && ['waiting', 'running'].includes(j.status));
  if (same) return same;
  const job = { id: uid(), type, mp, itemId, runAt, status: 'waiting', tries: 0, ...extra };
  s.jobs.push(job);
  const old = s.jobs.filter((j) => ['done', 'cancelled'].includes(j.status));
  if (old.length > 300) { const drop = new Set(old.slice(0, old.length - 300)); s.jobs = s.jobs.filter((j) => !drop.has(j)); }
  return job;
}

// skip: marketplaces that are busy with another job.
export const nextJob = (s, now = Date.now(), type = '', skip = new Set()) =>
  s.jobs.filter((j) => j.status === 'waiting' && j.runAt <= now && (!type || j.type === type) && !skip.has(j.mp))
    // Removing sold items always comes first. Skipped ones go last.
    .sort((a, b) => (b.type === 'delist') - (a.type === 'delist') || (a.later || 0) - (b.later || 0) || a.runAt - b.runAt)[0];
/** Removals must go on, and eBay's own connection has no page to close. */
export const canSkip = (j) => j.type !== 'delist' && j.mp !== 'ebay';
/** Skipped while it ran: once more after the others, and the second time it waits for you. */
export function skipJob(s, id, now = Date.now()) {
  const j = s.jobs.find((x) => x.id === id);
  if (j) Object.assign(j, j.again ? { status: 'needs you', again: false, error: 'Skipped twice. Press Try again when you are ready.', endedAt: now } : { status: 'waiting', again: true, later: now });
}

export function endJob(s, id, error, { retry = false, needsYou = false } = {}, now = Date.now()) {
  const j = s.jobs.find((x) => x.id === id);
  if (!j) return;
  j.tries++;
  j.endedAt = now;
  j.error = error || '';
  if (!error) j.status = 'done';
  else if (retry && j.tries < 3) { j.status = 'waiting'; j.runAt = now + j.tries * 10 * 60000; }
  else j.status = needsYou ? 'needs you' : 'failed';
}

// ---------- Listing from a phone ----------
// A phone can't open the marketplaces, so it leaves a request here. One computer claims it, lists the item, and writes back how it went.

export const askOpen = (a) => !a.stop && ['asked', 'waiting', 'running'].includes(a.status);
/** Returns how many were added. One that is already on its way is not asked for twice. */
export function askList(s, ids, markets, runAt = Date.now(), now = Date.now()) {
  let n = 0;
  s.asks = s.asks.filter((a) => now - a.at < 7 * 86400000 || askOpen(a));
  for (const id of ids) for (const mp of markets) {
    const item = findItem(s, id), same = (a) => a.itemId === id && a.mp === mp;
    if (!item || item.status === 'sold' || item.markets.includes(mp) || s.asks.some((a) => same(a) && askOpen(a))) continue;
    s.asks = s.asks.filter((a) => !same(a));
    s.asks.push({ id: uid(), itemId: id, mp, runAt, at: now, status: 'asked' }); n++;
  }
  return n;
}
/** On the computer: what became of the jobs made from requests. Returns how many changed. */
export function followAsks(s) {
  let n = 0;
  for (const a of s.asks) {
    const j = s.jobs.find((x) => x.ask === a.id);
    if (j && a.stop && ['waiting', 'needs you', 'failed'].includes(j.status)) { j.status = 'cancelled'; n++; }
    if (j && (a.status !== j.status || (a.error || '') !== (j.error || ''))) { Object.assign(a, { status: j.status, error: j.error || '' }); n++; }
  }
  return n;
}
/** On the computer that claimed them. A step that stopped before is taken up again, so one already pressed is looked for first. */
export function startAsks(s, ids) {
  for (const a of s.asks) if (ids.includes(a.id) && a.status === 'asked' && !a.stop) {
    const old = s.jobs.find((j) => j.type === 'list' && j.mp === a.mp && j.itemId === a.itemId && ['needs you', 'failed'].includes(j.status)), j = old || addJob(s, 'list', a.mp, a.itemId, a.runAt);
    j.ask = a.id;
    if (j.status !== 'running') Object.assign(j, { status: 'waiting', tries: 0, error: '', runAt: a.runAt, press: true });
    a.status = 'waiting';
  }
}

// Can this run without you? eBay uses its API; browser automation needs your opt-in; the rest never does.
export function canAutomate(s, mp) {
  const mode = MARKETS[mp].mode;
  return mode === 'api' || (mode === 'browser' && s.settings.browserOk);
}

// After a sale is booked, queue removal from the other marketplaces you switched on.
export const NIFTY_HEAD_START = 2 * 60000;
export function queueDelists(s, sales, now = Date.now()) {
  let n = 0;
  for (const sale of sales) {
    if (sale.kind !== 'sale' || sale.state !== 'open') continue;
    // Nifty removes its own listings first. Two apps removing one listing at once trip over each other.
    const known = sale.why === 'Nifty' || core.NIFTY_MARKETS.includes(sale.mp); // it can't know about a Vinted or Facebook sale
    const runAt = known && findItem(s, sale.itemId)?.nifty && core.niftyFresh(s, now) ? now + NIFTY_HEAD_START : now;
    for (const mp of sale.remaining) {
      if (!s.settings.autoDelist[mp] || !canAutomate(s, mp)) continue;
      addJob(s, 'delist', mp, sale.itemId, runAt, { saleId: sale.id });
      n++;
    }
  }
  return n;
}

// Old listings to refresh: longest-listed first.
export function relistDue(s, mp, now = Date.now()) {
  const r = s.settings.rules[mp]?.relist;
  if (!r?.on) return [];
  return s.items
    .filter((i) => i.status === 'active' && i.markets.includes(mp) && i.links[mp] && now - (i.listedAt[mp] || i.addedAt) >= r.days * DAY && !missing(s, i, mp).length)
    .sort((a, b) => (a.listedAt[mp] || a.addedAt) - (b.listedAt[mp] || b.addedAt));
}

const dayKey = (now) => new Date(now).toLocaleDateString('en-CA');
export function allowance(s, mp, rule, now = Date.now()) {
  const u = s.usage[`${mp}.${rule}`];
  const used = u?.day === dayKey(now) ? u.n : 0;
  return Math.max(0, s.settings.rules[mp][rule].cap - used);
}
/** Is a buyer's offer good enough for your rule? price and cost may be unknown (null). Profit is before fees. */
export function takesOffer(rule, { offer, price, cost }) {
  if (!(offer > 0) || (cost != null && offer < cost)) return false; // never at a loss
  const atLeast = (n) => n > 0 && Math.round(offer * 100) >= Math.round(n * 100);
  if (rule.by === 'price') return atLeast(price * rule.percent / 100);
  if (rule.by === 'profit' && cost > 0) return atLeast(cost * (1 + rule.profit / 100));
  return atLeast(rule.amount); // also for profit when Flow State doesn't know what you paid
}
export function spend(s, mp, rule, n, now = Date.now()) {
  const key = `${mp}.${rule}`, day = dayKey(now);
  s.usage[key] = { day, n: (s.usage[key]?.day === day ? s.usage[key].n : 0) + n };
}

export function log(s, mp, message, bad = false, now = Date.now()) {
  s.log.unshift({ at: now, mp, message, bad });
  s.log.length = Math.min(s.log.length, 500);
}

export function saveSettings(s, next) {
  core.saveSettings(s, next);
  const p = s.settings;
  if ('browserOk' in next) p.browserOk = !!next.browserOk;
  if ('press' in next) p.press = !!next.press;
  if ('paused' in next) p.paused = !!next.paused;
  if (next.look) p.look = cleanLook({ ...p.look, ...next.look });
  if (next.me) { const m = { ...p.me, ...next.me }; p.me = { name: text(m.name, 60), shop: text(m.shop, 60), helper: text(m.helper, 30), photo: picture(m.photo), banner: picture(m.banner), store: p.me.store }; }
  if (next.writing) { const w = next.writing; p.writing = { length: LENGTHS[w.length] ? w.length : 'medium', tone: TONES[w.tone] ? w.tone : 'plain', photos: Math.round(clamp(w.photos, 1, 10, 10)), all: true, tags: !!w.tags, always: text(w.always, 600) }; }
  if (next.listing) { const l = next.listing; p.listing = { condition: CONDITIONS.includes(l.condition) ? l.condition : '', weightOz: money(l.weightOz), skuPrefix: text(l.skuPrefix, 20), label: text(l.label, 40), footer: text(l.footer, 1000), sites: MARKET_IDS.filter((m) => l.sites?.includes(m)) }; }
  for (const mp of MARKET_IDS) {
    if (next.autoDelist && mp in next.autoDelist) p.autoDelist[mp] = !!next.autoDelist[mp];
    const pr = next.pricing?.[mp];
    if (pr) p.pricing[mp] = { percent: clamp(pr.percent, -90, 500, 0), end99: !!pr.end99 };
    for (const [k, v] of Object.entries(next.rules?.[mp] || {})) {
      const r = p.rules[mp]?.[k];
      if (!r) continue;
      if ('on' in v) r.on = !!v.on;
      if ('cap' in v) r.cap = Math.round(clamp(v.cap, 1, 1000, r.cap));
      if ('percent' in r && 'percent' in v) r.percent = Math.round(clamp(v.percent, 5, k === 'accept' ? 100 : 80, r.percent));
      if ('by' in r && ['price', 'profit', 'amount'].includes(v.by)) r.by = v.by;
      if ('profit' in r && 'profit' in v) r.profit = Math.round(clamp(v.profit, 0, 1000, r.profit));
      if ('amount' in r && 'amount' in v) r.amount = money(v.amount) || null;
      if ('days' in r && 'days' in v) r.days = Math.round(clamp(v.days, 7, 365, r.days));
    }
  }
}

// ---------- Money ----------

export function saveSaleMoney(s, saleId, m) {
  const sale = s.sales.find((x) => x.id === saleId);
  if (!sale) return;
  for (const k of ['price', 'fee', 'shipping']) if (k in m) sale[k] = money(m[k]);
  delete sale.rough;
}
/** A sold item you never had in your inventory: added as sold, with what you paid, so its profit counts. */
export function addSold(s, saleId, cost, now = Date.now()) {
  const sale = s.sales.find((x) => x.id === saleId);
  if (!sale || sale.state !== 'review' || !sale.named) return;
  core.confirmSale(s, saleId, saveItem(s, { title: sale.title, qty: 1, markets: [sale.mp], d: { price: sale.price, cost, size: sale.size } }, now), sale.foundAt);
}

export function addExpense(s, e) {
  const amount = money(e.amount);
  if (!amount) throw new Error('Enter an amount.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date || '')) throw new Error('Pick a date.');
  const made = { id: uid(), date: e.date, type: EXPENSE_TYPES.includes(e.type) ? e.type : 'Other', amount, note: text(e.note, 200) }, supply = text(e.supply, 60), shop = text(e.shop, 60);
  if (shop) made.shop = shop;
  if (supply) Object.assign(made, { supply, qty: Math.max(1, Math.round(Number(e.qty)) || 1) });
  s.expenses.push(made);
  return made;
}
export const deleteExpense = (s, id) => { s.expenses = s.expenses.filter((e) => e.id !== id); };

const round = (n) => Math.round(n * 100) / 100;

/** The shop itself showed this sale: on its sold page, or in an email Gmail says it really sent. Only these earn a Tiny Token. */
export const isConfirmed = (x) => !!(x.confirmed || x.orderUrl || (x.mail && x.why === 'sale email'));
export const isBooked = (x) => x.kind === 'sale' && ['open', 'done'].includes(x.state);

// The start of each day, week or month in a period, ending with the current one. The last entry is now, or the end of the last day picked.
export const PERIODS = { 1: ['Today', 1, 1], 7: ['Last 7 days', 7, 1], 30: ['Last 30 days', 30, 1], 91: ['Last 13 weeks', 13, 7], 365: ['Last 12 months', 12, 0] };
/** Dates you pick get a point per day up to 45 days, per week up to half a year, then per month (0). */
export const periodSize = (period, edges) => PERIODS[period]?.[2] ?? ((d) => (d <= 45 ? 1 : d <= 184 ? 7 : 0))(Math.round((edges.at(-1) - edges[0]) / DAY));
export function periodEdges(period, now = Date.now(), dates) {
  if (period === 'dates') {
    const [from, end] = daysSpan(period, dates, now), size = periodSize(period, [from, end]), list = [];
    for (const d = new Date(from); d < end; size ? d.setDate(d.getDate() + size) : d.setMonth(d.getMonth() + 1, 1)) list.push(d.getTime());
    return [...list, end];
  }
  const [, count, size] = PERIODS[period], edges = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now); d.setHours(0, 0, 0, 0);
    if (size) d.setDate(d.getDate() - i * size - (size - 1)); else d.setMonth(d.getMonth() - i, 1);
    edges.push(d.getTime());
  }
  return [...edges, now + 1];
}
export function revenueByEdge(s, edges) {
  const out = edges.slice(1).map(() => 0);
  for (const x of s.sales) {
    if (!isBooked(x) || x.price == null || x.foundAt < edges[0] || x.foundAt >= edges.at(-1)) continue;
    const i = edges.findLastIndex((e) => e <= x.foundAt);
    out[i] = round(out[i] + x.price);
  }
  return out;
}
// The same length of time just before, or null when your records don't reach back that far.
export function reportBefore(s, from, to) {
  const start = from - (to - from);
  return s.sales.some((x) => isBooked(x) && x.foundAt <= start) ? report(s, start, from) : null;
}

/** The start and end of what was picked: '1' is today, 'dates' runs from the first date through the last, other numbers count back in days, 0 is all time. */
export function daysSpan(pick, [a, b] = [], now = Date.now()) {
  const day = (t, add = 0) => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + add); return d.getTime(); };
  if (pick === '1' || (pick === 'dates' && !a && !b)) return [day(now), day(now, 1)];
  if (pick === 'dates') { const [x, y] = [a || b, b || a].sort(); return [day(`${x}T12:00`), day(`${y}T12:00`, 1)]; }
  return [Number(pick) ? now - pick * DAY : 0, now + DAY];
}

// Profit and loss between two times. Sales with no price are counted separately, never guessed.
export function report(s, from, to) {
  const booked = s.sales.filter((x) => isBooked(x) && x.foundAt >= from && x.foundAt < to);
  const r = { sales: booked.length, unpriced: 0, uncosted: 0, revenue: 0, fees: 0, shipping: 0, cost: 0, expenses: 0, byMarket: {}, byMonth: {}, byExpense: {} };
  for (const x of booked) {
    const b = r.byMarket[x.mp || 'other'] ||= { sales: 0, revenue: 0 };
    b.sales++;
    if (x.price == null) { r.unpriced++; continue; }
    const cost = findItem(s, x.itemId)?.d.cost ?? x.cost;
    if (cost == null) r.uncosted++;
    r.revenue += x.price; r.fees += x.fee || 0; r.shipping += x.shipping || 0; r.cost += cost || 0;
    b.revenue = round(b.revenue + x.price);
    const month = new Date(x.foundAt).toLocaleDateString('en-CA').slice(0, 7);
    const m = r.byMonth[month] ||= { revenue: 0, profit: 0 };
    m.revenue = round(m.revenue + x.price);
    m.profit = round(m.profit + x.price - (x.fee || 0) - (x.shipping || 0) - (cost || 0));
  }
  for (const e of s.expenses) {
    const at = new Date(`${e.date}T12:00:00`).getTime();
    if (at < from || at >= to) continue;
    r.expenses += e.amount;
    r.byExpense[e.type] = round((r.byExpense[e.type] || 0) + e.amount);
  }
  for (const k of ['revenue', 'fees', 'shipping', 'cost', 'expenses']) r[k] = round(r[k]);
  r.profit = round(r.revenue - r.fees - r.shipping - r.cost - r.expenses);
  const priced = r.sales - r.unpriced;
  r.average = priced ? round(r.revenue / priced) : 0;
  const active = s.items.filter((i) => i.status === 'active' && i.markets.length).length;
  r.sellThrough = r.sales + active ? Math.round((r.sales / (r.sales + active)) * 100) : 0;
  return r;
}

// Revenue and what was left of it, per stretch of time. Expenses are taken off, so these add up to the report's net profit.
export function moneyOverTime(s, from, to, now = Math.min(Date.now(), to)) {
  const days = Math.round((now - from) / DAY), edges = [];
  if (days <= 120) for (let at = from, size = days <= 14 ? 1 : days <= 31 ? 5 : 10; at < now; at += size * DAY) edges.push(at);
  else {
    const first = Math.min(now, ...s.sales.filter((x) => isBooked(x) && x.foundAt >= from).map((x) => x.foundAt), ...s.expenses.map((e) => new Date(`${e.date}T12:00:00`).getTime()).filter((t) => t >= from));
    const d = new Date(first), step = now - first > 730 * DAY ? 12 : 1;
    d.setHours(0, 0, 0, 0); d.setMonth(step === 12 ? 0 : d.getMonth(), 1);
    for (; d.getTime() <= now; d.setMonth(d.getMonth() + step)) edges.push(Math.max(d.getTime(), from));
  }
  return edges.map((at, n) => { const end = edges[n + 1] ?? to, r = report(s, at, end); return { from: at, to: Math.min(end - 1, now), revenue: r.revenue, profit: r.profit }; });
}

// ---------- Goals ----------

export const GOALS = { profit: ['Profit', 'Dollars earned'], sales: ['Sales', 'Items sold'], listings: ['Listings', 'New listings'], sellThrough: ['Sell-through rate', '% of inventory sold'] };
export const GOAL_SPANS = { week: 'Week', month: 'Month', quarter: 'Quarter', year: 'Year' };

export function saveGoal(s, g) {
  const target = g.kind === 'profit' ? money(g.target) : Math.round(Number(g.target));
  if (!Object.hasOwn(GOALS, g.kind) || !Object.hasOwn(GOAL_SPANS, g.every)) throw new Error('Choose what to track and how often.');
  if (!(target > 0)) throw new Error('Enter a target above zero.');
  if (g.kind === 'sellThrough' && target > 100) throw new Error('A sell-through rate can’t be over 100%.');
  if (s.goals.some((x) => x.id !== g.id && x.kind === g.kind && x.every === g.every)) throw new Error('You already have that goal. Edit it instead.');
  const old = s.goals.find((x) => x.id === g.id), next = { kind: g.kind, every: g.every, target };
  if (old) Object.assign(old, next); else s.goals.push({ id: uid(), ...next });
}
export const deleteGoal = (s, id) => { s.goals = s.goals.filter((g) => g.id !== id); };

// The current week (from Sunday), month, quarter or year.
export function goalSpan(every, now = Date.now()) {
  const a = new Date(now); a.setHours(0, 0, 0, 0);
  if (every === 'week') a.setDate(a.getDate() - a.getDay()); else a.setMonth(every === 'year' ? 0 : every === 'quarter' ? Math.floor(a.getMonth() / 3) * 3 : a.getMonth(), 1);
  const b = new Date(a);
  if (every === 'week') b.setDate(b.getDate() + 7); else b.setMonth(b.getMonth() + { month: 1, quarter: 3, year: 12 }[every]);
  return [a.getTime(), b.getTime()];
}
export function goalProgress(s, g, now = Date.now()) {
  const [from, to] = goalSpan(g.every, now), r = report(s, from, now + 1);
  const firstListed = (i) => Math.min(i.firstAt ?? Infinity, ...Object.values(i.listedAt));
  const value = g.kind === 'listings' ? s.items.filter((i) => { const at = firstListed(i); return at >= from && at <= now; }).length : r[g.kind];
  return { value, from, to, share: Math.min(1, Math.max(0, value / g.target)), left: Math.max(0, round(g.target - value)), days: Math.max(1, Math.ceil((to - now) / DAY)), unpriced: g.kind === 'profit' ? r.unpriced : 0 };
}
// ---------- What sells ----------

const PRICES = [[0, 10], [10, 20], [20, 30], [30, 50], [50, 100], [100, Infinity]];
export function soldPatterns(s, from, to) {
  const sold = s.sales.filter((x) => isBooked(x) && x.foundAt >= from && x.foundAt < to), days = Array(7).fill(0), brands = {}, waits = [];
  const prices = PRICES.map(([a, b]) => ({ label: b === Infinity ? `$${a}+` : `$${a} to $${b}`, n: sold.filter((x) => x.price != null && x.price >= a && x.price < b).length }));
  for (const x of sold) {
    days[new Date(x.foundAt).getDay()]++;
    const i = findItem(s, x.itemId);
    if (!i) continue;
    if (i.d.brand) { const b = brands[i.d.brand.toLowerCase()] ||= { name: i.d.brand, sales: 0, revenue: 0 }; b.sales++; b.revenue = round(b.revenue + (x.price || 0)); }
    const since = Math.min(...Object.values(i.listedAt), i.firstAt ?? Infinity);
    if (x.foundAt - since > 0) waits.push((x.foundAt - since) / DAY);
  }
  waits.sort((a, b) => a - b);
  return { days, prices, brands: Object.values(brands).sort((a, b) => b.sales - a.sales || b.revenue - a.revenue).slice(0, 8), wait: waits.length >= 3 ? Math.round(waits[Math.floor(waits.length / 2)]) : null };
}