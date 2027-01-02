// Brings what Nifty says into your saved items. No browser or network calls, so it is testable.
// Nifty wins only when something changed there since the last look, so edits you make in Flow State are kept.
import * as core from './core.js';
import * as cat from './catalog.js';
import { marketFromName, listingId, listingUrl } from './markets.js';
import { cleanSku, normalize } from './match.js';
import { SITES, siteFromNifty, cleanSites } from './forms.js';

export const FULL_EVERY = 8 * 3600000; // three times a day
const CONDITION = { NEW: 'New with tags', NEW_WITH_TAGS: 'New with tags', NEW_WITHOUT_TAGS: 'New without tags', LIKE_NEW: 'Like new', EXCELLENT: 'Like new', GOOD: 'Good', FAIR: 'Fair', POOR: 'Poor' };
const GONE = ['DELISTED', 'DRAFTED', 'SOLD'];

// One listing per marketplace: a live one counts before a sold one, and both before the rest.
function byMarket(row) {
  const rank = (l) => ['LISTED', 'SOLD'].indexOf(l.status) + 1 || 9, out = {};
  for (const l of row.listings || []) {
    const mp = marketFromName(l.marketplace);
    if (mp && (!out[mp] || rank(l) < rank(out[mp]))) out[mp] = l;
  }
  return out;
}

// A short summary of an item. When it changes, there is something new to save or read.
const rowSig = (row) => JSON.stringify([row.title, row.status, ...Object.entries(byMarket(row)).map(([mp, l]) => [mp, l.id, l.status, l.price, l.listedAt])]);
export function changedRows(s, rows) {
  const seen = new Map(s.items.filter((i) => i.nifty).map((i) => [i.nifty.id, i.nifty]));
  return rows.filter((r) => { const n = seen.get(r.id); return !s.nifty.skip?.includes(r.id) && n?.sig !== rowSig(r) || (!!n && (n.cogs ?? null) !== (r.cogs ?? null)); });
}

// Joining the wrong two items could take down a live listing, so a SKU alone counts only when it is
// distinctive, used once on both sides, and the Nifty item hasn't sold. Otherwise the title must match too.
function finder(s, rows) {
  const ids = new Map(s.items.filter((i) => i.nifty).map((i) => [i.nifty.id, i])), uses = {};
  const skuOf = (row) => cleanSku(row.skus?.[0]);
  for (const r of rows) uses[skuOf(r)] = (uses[skuOf(r)] || 0) + 1;
  return (row) => {
    if (ids.has(row.id)) return ids.get(row.id);
    const sku = skuOf(row), title = normalize(row.title);
    const same = s.items.filter((i) => (sku ? cleanSku(i.sku) === sku : !i.sku && normalize(i.title) === title));
    const exact = same.find((i) => !i.nifty && normalize(i.title) === title);
    if (exact) return exact;
    const distinctive = /[A-Z]/.test(sku) && /\d/.test(sku) && sku.length >= 5;
    return distinctive && same.length === 1 && !same[0].nifty && uses[sku] === 1 && row.status !== 'SOLD' ? same[0] : undefined;
  };
}

/** Applies items as Nifty lists them. Returns { added, updated, created } where created are new sales. */
export function applyRows(s, rows, now = Date.now()) {
  const find = finder(s, rows), out = { added: 0, updated: 0, created: [] };
  for (const row of rows) {
    if (!row?.id || !row.title || s.nifty.skip?.includes(row.id)) continue;
    let item = find(row);
    const before = item && JSON.stringify({ ...item, nifty: 0 });
    if (!item) {
      item = cat.findItem(s, cat.saveItem(s, { title: row.title, sku: row.skus?.[0] || '' }, now));
      item.addedAt = Date.parse(row.createdAt) || now;
      out.added++;
    }
    const was = item.nifty || {}, on = byMarket(row), sku = row.skus?.[0] || '';
    if (row.title !== was.title) item.title = row.title;
    if (sku && sku !== was.sku) item.sku = sku;
    if (row.condition !== was.condition && CONDITION[row.condition]) item.d.condition = CONDITION[row.condition];

    // A cost you typed here stays, until the cost changes in Nifty.
    const cogs = row.cogs ?? null;
    if (cogs != null && cogs !== was.cogs && (was.cogs != null || item.d.cost == null)) item.d.cost = cogs;

    // Sold in Nifty before and live again now: the order fell through or you relisted it.
    if (item.status === 'sold' && was.status === 'SOLD' && row.status === 'LISTED') {
      core.relistItem(s, item.id);
      // Its old sale must not take the live listings down.
      for (const x of s.sales) if (x.itemId === item.id && x.state === 'open') x.state = 'done';
      for (const j of s.jobs) if (j.itemId === item.id && j.saleId && ['waiting', 'needs you', 'failed'].includes(j.status)) j.status = 'cancelled';
    }
    if (item.status === 'active' && row.maxListingQuantity > 0) item.qty = row.maxListingQuantity;

    const st = {}, prices = {};
    for (const [mp, l] of Object.entries(on)) {
      st[mp] = l.status;
      if (l.price != null) { prices[mp] = l.price; if (was.prices?.[mp] !== l.price) item.d.prices[mp] = l.price; }
      const listedAt = Date.parse(l.listedAt);
      if (l.status === 'LISTED' && listedAt) item.listedAt[mp] = listedAt;
      if (was.st?.[mp] === l.status) continue;
      if (l.status === 'LISTED' && item.status === 'active' && !item.markets.includes(mp)) cat.markListed(s, item.id, mp, item.links[mp], listedAt || now);
      else if (GONE.includes(l.status) && l.status !== 'SOLD' && item.markets.includes(mp)) cat.markDelisted(s, item.id, mp, now);
    }
    const base = Object.values(prices).length ? Math.min(...Object.values(prices)) : null;
    if (base != null && base !== was.base) item.d.price = base;

    const sold = Object.keys(st).filter((mp) => st[mp] === 'SOLD');
    if (row.status === 'SOLD') out.created.push(...bookSold(s, item, row, sold, was, now));

    item.nifty = { ...was, id: row.id, status: row.status, title: row.title, sku, condition: row.condition, cogs, st, prices, base, sig: rowSig(row) };
    if (before && before !== JSON.stringify({ ...item, nifty: 0 })) out.updated++;
  }
  return out;
}

function bookSold(s, item, row, sold, was, now) {
  const at = Math.min(now, Date.parse(row.soldAt) || now);
  const make = (mp) => {
    const sale = { id: crypto.randomUUID(), key: `${mp}|nifty|${row.id}|${row.soldAt || ''}`, mp, foundAt: at, why: 'Nifty', orderUrl: null, title: item.title, sku: item.sku, removed: [], remaining: [] };
    core.book(item, sale, at);
    s.sales.unshift(sale);
    return sale;
  };
  if (item.status === 'active') {
    const mp = sold[0] || null, left = item.markets.filter((m) => m !== mp);
    // Sold before you connected, with nothing left to remove: just history.
    if (at < (s.nifty.since || 0) && !left.length) { Object.assign(item, { status: 'sold', qty: 0, soldOn: mp, soldAt: at }); return []; }
    item.qty = 1;
    const asked = s.sales.find((x) => x.state === 'review' && x.mp === mp && x.candidates?.length === 1 && x.candidates[0] === item.id);
    if (asked) { core.confirmSale(s, asked.id, item.id, at); return [asked]; }
    return [make(mp)];
  }
  // Already sold, and now a second marketplace says sold too.
  return sold.filter((mp) => was.st && was.st[mp] !== 'SOLD' && item.soldOn && item.soldOn !== mp && !s.sales.some((x) => x.itemId === item.id && x.mp === mp)).map(make);
}

// Items whose links and description still need reading. Sold ones only matter while something is left to remove.
export const needDetails = (s) => s.items.filter((i) => i.nifty && (i.nifty.got !== i.nifty.sig || (i.status === 'active' && !i.nifty.full))
  && (i.status === 'active' ? true : s.sales.some((x) => x.itemId === i.id && x.state === 'open' && x.remaining?.length)));

export function applyDetails(s, item, full, sig) {
  const i = cat.findItem(s, item);
  if (!i?.nifty || !full) return;
  for (const l of full.listings || []) {
    const mp = marketFromName(l.marketplace), id = String(l.externalId || '').toLowerCase();
    const url = mp && id && listingUrl(mp, id);
    if (url && l.status === 'LISTED' && i.markets.includes(mp) && listingId(mp, url) === id) i.links[mp] = { id, url };
  }
  const attr = (n) => full.attributes?.find((a) => a.attributeName === n)?.members?.map((m) => m.name).filter(Boolean).join(', ');
  const next = { description: full.description, brand: attr('Brand'), size: attr('Size'), color: attr('Color'), category: full.category && [...(full.category.namePath || []), full.category.name].join(' > ') };
  const old = i.nifty.d || {};
  for (const [k, v] of Object.entries(next)) if (v && v !== old[k] && (!i.d[k] || old[k])) i.d[k] = String(v).slice(0, k === 'description' ? 5000 : 120);
  // What you already filled in for a marketplace stays.
  const sites = structuredClone(i.d.sites || {});
  for (const l of full.listings || []) {
    const mp = marketFromName(l.marketplace);
    if (!SITES[mp]) continue;
    const got = siteFromNifty(mp, l), s = sites[mp] ||= { f: {} };
    if (!s.f.Category && got.cat) s.cat = got.cat;
    s.f = { ...got.f, ...s.f };
    const w = l.attributes?.find((a) => a.attributeName === 'Package weight')?.inputs;
    if (w && i.d.weightOz == null) { const oz = w.reduce((n, x) => n + (Number(x.value) || 0) * (x.unit === 'lb' ? 16 : 1), 0); if (oz > 0) i.d.weightOz = oz; }
  }
  i.d.sites = cleanSites(sites, i.d);
  Object.assign(i.nifty, { d: next, got: sig, full: 1 });
}

// ---------- Photos ----------

// Items for sale get every photo. Sold ones only need the first, to recognise them by.
export const photoKind = (i) => (i.status !== 'active' ? 'cover' : i.markets.length ? 'all' : 'draft');
const untouched = (i) => i.d.photos.join() === (i.nifty.put || []).join(); // your own choice of photos is never replaced
/** Items whose photos still need copying, those for sale first. One that failed waits for the next full sync. */
export const needPhotos = (s) => s.items
  .filter((i) => i.nifty && untouched(i) && (i.nifty.photoAt || 0) <= (s.nifty.fullAt || 0) && (photoKind(i) === 'all' ? i.nifty.pics !== 'all' : !i.nifty.pics))
  .sort((a, b) => ['all', 'draft', 'cover'].indexOf(photoKind(a)) - ['all', 'draft', 'cover'].indexOf(photoKind(b)));
export function applyPhotos(s, { item, kind, ids, whole }, now = Date.now()) {
  const i = cat.findItem(s, item);
  if (!i?.nifty) return;
  Object.assign(i.nifty, { photoAt: now, photoBad: !whole });
  if (!untouched(i) || ids.length < i.d.photos.length || !ids.length) return;
  i.d.photos = ids;
  i.nifty.put = [...ids];
  if (whole) i.nifty.pics = kind;
}

const DAY = 86400000;

// A sold page that showed no title still gave a receipt number, and Nifty's order with that number names the item.
export const needNames = (s, now = Date.now()) => s.sales.some((x) => core.isBlank(x) && x.orderNo && now - x.foundAt < 7 * DAY);
/** Returns the sales that were named, so removals can be queued for them. */
export function nameSales(s, orders) {
  const named = [];
  for (const x of s.sales.filter((y) => core.isBlank(y) && y.orderNo)) {
    const o = orders.find((y) => String(y.externalMarketplaceOrderId) === x.orderNo && marketFromName(y.marketplace) === x.mp);
    if (o?.lineItems?.length !== 1) continue; // several items in one order: you choose
    const [l] = o.lineItems, title = normalize(l.title), sku = cleanSku(l.sku);
    // SKUs get reused, so the title must agree too. Nifty's order title carries on into the description.
    const fits = s.items.filter((i) => (!sku || cleanSku(i.sku) === sku) && [i.title, i.nifty?.title].some((t) => t && title.startsWith(normalize(t))));
    const here = fits.filter((i) => i.status === 'active' || i.soldOn === x.mp), item = here.length === 1 ? here[0] : fits.length === 1 ? fits[0] : null;
    if (!item) continue;
    x.foundAt = Date.parse(o.soldAt) || x.foundAt;
    named.push(core.confirmSale(s, x.id, item.id, x.foundAt));
  }
  return named.filter(Boolean);
}

const sameSale = (x, o, l) => marketFromName(o.marketplace) === x.mp && Math.abs(Date.parse(o.soldAt) - x.foundAt) <= DAY && (x.sku ? cleanSku(l.sku) === cleanSku(x.sku) : normalize(l.title).startsWith(normalize(x.title)));
/** Nifty knows Depop's order numbers, which lead to the order's own page. */
export function linkOrders(s, orders) {
  for (const x of s.sales) {
    if (x.mp !== 'depop' || x.kind !== 'sale' || x.orderNo) continue;
    const fits = orders.filter((o) => (o.lineItems || []).some((l) => sameSale(x, o, l)));
    if (fits.length === 1) x.orderNo = String(fits[0].externalMarketplaceOrderId || '');
  }
}

// Fills in what a sale brought in, once Nifty has the order.
const fromNifty = (s, x) => x.why === 'Nifty' || !!cat.findItem(s, x.itemId)?.nifty;
export const needMoney = (s, now = Date.now()) => s.sales.some((x) => fromNifty(s, x) && x.kind === 'sale' && (x.price == null || x.rough) && now - x.foundAt < 3 * DAY);
export function applyOrders(s, orders) {
  const used = new Set();
  let n = 0;
  for (const x of s.sales) {
    if ((x.price != null && !x.rough) || !x.mp || !fromNifty(s, x)) continue;
    for (const o of orders) for (const l of o.lineItems || []) {
      if (used.has(l.id) || (x.price != null && !x.rough) || !sameSale(x, o, l)) continue;
      const sum = (...keys) => Math.round(keys.reduce((t, k) => t + (Number(l[k]) || 0), 0) * 100) / 100;
      if (!(Number(l.salePrice) > 0)) continue;
      used.add(l.id); n++;
      cat.saveSaleMoney(s, x.id, { price: l.salePrice, fee: sum('sellerPlatformFee', 'sellerTransactionFee', 'sellerPromotedFee'), shipping: sum('sellerShippingFee', 'shippingExpenses') });
    }
  }
  return n;
}
