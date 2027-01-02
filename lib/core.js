// All changes to your data happen here. No browser calls, so it can be tested directly.

import { MARKETS, MARKET_IDS, WATCHABLE, isPage, listingId, listingUrl } from './markets.js';
import { buildIndex, matchRow, orderRef, looksSold, looksCancelled, normalize, cleanSku } from './match.js';

export function newState() {
  return {
    version: 1,
    items: [],
    sales: [],
    checks: {},
    settings: {
      auto: false,
      interval: 30,
      markets: Object.fromEntries(WATCHABLE.map((id) => [id, {
        on: id !== 'facebook', soldUrl: MARKETS[id].soldUrl, listUrl: MARKETS[id].listUrl,
      }])),
    },
  };
}

// Adds anything missing after an update, without touching saved values.
export function upgrade(saved) {
  const fresh = newState();
  if (!saved) return fresh;
  const s = { ...fresh, ...saved, settings: { ...fresh.settings, ...saved.settings } };
  s.settings.markets = Object.fromEntries(WATCHABLE.map((id) =>
    [id, { ...fresh.settings.markets[id], ...saved.settings?.markets?.[id] }]));
  return s;
}

const uid = () => crypto.randomUUID();
const find = (state, id) => state.items.find((i) => i.id === id);
const cleanMarkets = (list) => MARKET_IDS.filter((m) => (list || []).includes(m));

// ---------- Items ----------

export function importItems(state, incoming, now = Date.now()) {
  const result = { added: 0, updated: 0 };
  for (const raw of incoming) {
    const sku = cleanSku(raw.sku), norm = normalize(raw.title);
    const same = state.items.filter((i) => (sku ? cleanSku(i.sku) === sku : !i.sku && normalize(i.title) === norm));
    const existing = same.length > 1 ? same.find((i) => normalize(i.title) === norm) : same[0];
    if (existing) {
      existing.title = raw.title;
      existing.markets = cleanMarkets([...existing.markets, ...(raw.markets || [])]);
      existing.links = { ...existing.links, ...raw.links };
      // Never bring a sold item back to life from an older file.
      if (raw.status === 'sold' && existing.status === 'active') {
        Object.assign(existing, { status: 'sold', qty: 0, soldOn: raw.soldOn || null, soldAt: now });
      } else if (raw.qty != null && existing.status === 'active') existing.qty = Math.max(1, raw.qty);
      result.updated++;
    } else {
      const sold = raw.status === 'sold';
      state.items.push({
        id: uid(), sku: String(raw.sku || '').trim(), title: raw.title, markets: cleanMarkets(raw.markets),
        links: raw.links || {}, qty: sold ? 0 : Math.max(1, raw.qty ?? 1),
        status: sold ? 'sold' : 'active', soldOn: sold ? raw.soldOn || null : null, soldAt: null, addedAt: now,
      });
      result.added++;
    }
  }
  return result;
}

export function saveItem(state, data, now = Date.now()) {
  const title = String(data.title || '').trim();
  if (!title) throw new Error('Enter a title.');
  const markets = cleanMarkets(data.markets);
  const links = {};
  for (const mp of markets) {
    const url = String(data.links?.[mp] || '').trim();
    if (!url) continue;
    const id = listingId(mp, url);
    if (!id) throw new Error(`That ${MARKETS[mp].name} link doesn't look like a listing page.`);
    links[mp] = { id, url: listingUrl(mp, id) };
  }
  const fields = { title, sku: String(data.sku || '').trim(), markets, links, qty: Math.max(1, parseInt(data.qty, 10) || 1) };
  const item = data.id && find(state, data.id);
  if (item) {
    if (item.status === 'sold') delete fields.qty;
    Object.assign(item, fields);
  } else state.items.push({ id: uid(), ...fields, status: 'active', soldOn: null, soldAt: null, addedAt: now });
}


export function relistItem(state, id) {
  const item = find(state, id);
  if (item) Object.assign(item, { status: 'active', qty: 1, soldOn: null, soldAt: null });
}

// ---------- Sales ----------

// Books the sale against the item and works out where else it needs removing.
export function book(item, sale, now) {
  sale.itemId = item.id;
  if (item.status === 'sold') {
    sale.kind = 'double';
    sale.firstSoldOn = item.soldOn;
    sale.remaining = [];
    sale.state = 'open';
    return;
  }
  item.qty = Math.max(0, item.qty - 1);
  sale.left = item.qty;
  if (item.qty === 0) {
    Object.assign(item, { status: 'sold', soldOn: sale.mp, soldAt: now });
    sale.remaining = item.markets.filter((m) => m !== sale.mp);
  } else sale.remaining = [];
  sale.removed = [];
  sale.kind = 'sale';
  sale.state = sale.remaining.length ? 'open' : 'done';
}

export function markSold(state, id, mp, now = Date.now()) {
  const item = find(state, id);
  if (!item || item.status === 'sold') return null;
  const sale = { id: uid(), key: `manual|${uid()}`, mp: mp || null, foundAt: now, why: 'marked by you', orderUrl: null, title: item.title, sku: item.sku };
  book(item, sale, now);
  state.sales.unshift(sale);
  return sale;
}

export function confirmSale(state, saleId, itemId, now = Date.now()) {
  const sale = state.sales.find((s) => s.id === saleId);
  const item = find(state, itemId);
  if (!sale || !item || sale.state !== 'review') return null;
  // Already booked as sold here, for example through Nifty: the same sale seen twice, not a second one.
  if (item.status === 'sold' && item.soldOn === sale.mp) {
    const known = state.sales.find((x) => x !== sale && x.itemId === item.id && x.mp === sale.mp && x.kind === 'sale' && x.state !== 'dismissed');
    if (known) {
      known.orderUrl ||= sale.orderUrl;
      if (sale.confirmed) known.confirmed = true;
      if (known.price == null && sale.price != null) Object.assign(known, { price: sale.price, fee: sale.fee, rough: sale.rough });
      if (known.mail) known.paired = true;
      sale.state = 'dismissed';
      return known;
    }
    Object.assign(sale, { itemId: item.id, title: item.title, sku: item.sku, kind: 'sale', state: 'done', remaining: [], removed: [] });
    return sale;
  }
  Object.assign(sale, { title: item.title, sku: item.sku });
  book(item, sale, now);
  return sale;
}

// Depop's sold page shows a receipt number but no title. Nifty's order for the same sale carries that number.
export const receiptNo = (text) => /\breceipt\D{0,12}(\d{6,})/i.exec(text || '')?.[1] || '';
export const isBlank = (x) => x.state === 'review' && !x.mail && !x.candidates?.length;

export function toggleRemoved(state, saleId, mp, on) {
  const sale = state.sales.find((s) => s.id === saleId);
  if (!sale) return;
  sale.removed = on ? [...new Set([...sale.removed, mp])] : sale.removed.filter((m) => m !== mp);
  sale.state = sale.remaining.every((m) => sale.removed.includes(m)) ? 'done' : 'open';
}

export function finishSale(state, saleId) {
  const sale = state.sales.find((s) => s.id === saleId);
  if (sale) sale.state = 'done';
}

// "Not a sale": undo the booking and remember the order so it isn't raised again.
export function dismissSale(state, saleId) {
  const sale = state.sales.find((s) => s.id === saleId);
  if (!sale || sale.state === 'dismissed') return;
  const item = find(state, sale.itemId);
  if (item && sale.kind === 'sale') {
    item.qty += 1;
    Object.assign(item, { status: 'active', soldOn: null, soldAt: null });
  }
  sale.state = 'dismissed';
}

// ---------- Reading pages ----------

export function classify(page, target) {
  if (page.robotCheck) return ['blocked', 'The site asked for a human check. Automatic checks are paused here until you open the page yourself.'];
  if (page.hasPassword || /\/(login|signin|sign-in|sign_in|auth|checkpoint|register|signup)\b|\/\/(login|signin|auth)\./i.test(page.url)) {
    return ['signin', 'You need to sign in to this site in this browser.'];
  }
  if (target && !isPage(page.url, target)) return ['moved', 'The site sent us to a different page. The sold page address may have changed.'];
  if (page.textLength < 200) return ['empty', 'The page was blank or did not finish loading.'];
  return ['ok', ''];
}

// Fills in listing links when a page shows exactly one item beside exactly one listing.
export function learnLinks(state, mp, rows, index = buildIndex(state.items)) {
  let learned = 0;
  for (const row of rows) {
    const ids = [...new Set(row.hrefs.map((h) => listingId(mp, h)).filter(Boolean))];
    if (ids.length !== 1) continue;
    const groups = matchRow(index, mp, row);
    if (groups.length !== 1 || !groups[0].sure || groups[0].why === 'listing link') continue;
    const item = groups[0].items[0];
    if (item.links[mp]?.id === ids[0]) continue;
    item.links[mp] = { id: ids[0], url: listingUrl(mp, ids[0]) };
    if (!item.markets.includes(mp)) item.markets = cleanMarkets([...item.markets, mp]);
    learned++;
  }
  return learned;
}

// What a check saw, in counts and link shapes only: no names, titles or messages.
export function describePage(mp, page) {
  const shapes = {};
  let prices = 0, listings = 0, longest = 0;
  for (const row of page.rows || []) {
    if (/\$\s?\d/.test(row.context || '')) {
      prices++;
      longest = Math.max(longest, ...row.texts.map((t) => t.length)); // tells us whether titles are shown, without showing them
    }
    if (row.hrefs.some((h) => listingId(mp, h))) listings++;
    for (const h of row.hrefs) {
      let u;
      try { u = new URL(h); } catch { continue; }
      if (!MARKETS[mp].hosts.some((x) => u.hostname === x || u.hostname.endsWith('.' + x))) continue;
      const parts = u.pathname.split('/').filter(Boolean);
      // A single word is often somebody's username, so it is never shown.
      const shape = parts.length < 2 ? '/(one word)' : '/' + parts.map((p, i) => (i === 0 && /^[a-z-]{2,20}$/.test(p) ? p : '*')).join('/');
      shapes[shape] = (shapes[shape] || 0) + 1;
    }
  }
  let landed = '';
  try { const u = new URL(page.url); landed = u.hostname + u.pathname; } catch { /* No address to show. */ }
  return {
    landed, textLength: page.textLength || 0, rows: page.rows?.length || 0, prices, listings, longest,
    links: Object.entries(shapes).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([s, n]) => `${s} x${n}`),
  };
}

// A recent sale known only from an email, not yet tied to an order on the sold page.
const unpaired = (state, mp, now, ids) => state.sales.find((x) => x.mail && !x.paired && x.mp === mp && x.kind === 'sale' && Math.abs(now - x.foundAt) < 3 * 86400000 && (!ids || ids.includes(x.itemId)));

export const NIFTY_MARKETS = ['ebay', 'poshmark', 'mercari', 'depop'];
// Is Nifty connected and answering right now?
export const niftyFresh = (state, now = Date.now()) => !!state.nifty?.on && now - (state.nifty.okAt || 0) < 15 * 60000;

// Some sold pages show a photo and price but no title. A new order there still raises an alert, and you pick the item.
// The first check only takes note of what is already on the page. So does a sudden pile, which means old orders came into view.
const PILE = 10;
function noteUnknownOrders(state, mp, orders, now) {
  state.seenOrders ||= {};
  const first = !state.seenOrders[mp];
  const seen = new Set(state.seenOrders[mp]);
  const priced = [...orders].filter(([, o]) => o.priced);
  const missed = priced.filter(([, o]) => !o.matched);
  const fresh = missed.filter(([id, o]) => !seen.has(id) && !looksCancelled(o.context));
  // An email may have named this sale already. Each email accounts for one order.
  if (!first) for (let i = fresh.length - 1; i >= 0; i--) {
    const mailed = unpaired(state, mp, now);
    if (mailed) { mailed.paired = true; fresh.splice(i, 1); }
  }
  // Nifty names the item within a minute or so, so an unnamed alert from the page would only repeat it.
  const past = first || fresh.length > PILE || (niftyFresh(state, now) && NIFTY_MARKETS.includes(mp));
  const created = past ? [] : fresh.map(([id, o]) => ({
    id: uid(), key: `${mp}|${id}|unknown`, mp, foundAt: now, orderUrl: o.url, confirmed: true, removed: [], remaining: [], sku: '',
    title: 'An item Flow State could not identify', state: 'review', kind: 'review', candidates: [], why: 'the page did not show a title Flow State knows',
    orderNo: receiptNo(o.texts.join(' \n ')), // the rest of the text can hold the buyer's name and address, so it isn't kept
  }));
  state.sales.unshift(...created);
  for (const [id] of priced) seen.add(id);
  state.seenOrders[mp] = [...seen].slice(-3000);
  return { created, total: priced.length, unmatched: missed.length, skipped: past ? fresh.length : 0 };
}

/** Applies one read of a sold page. Returns { status, detail, recognized, created }. */
export function applySoldPage(state, mp, page, now = Date.now()) {
  const target = state.settings.markets[mp]?.soldUrl;
  const [status, problem] = classify(page, target);
  const prev = state.checks[mp] || {};
  const seen = describePage(mp, page);
  if (status !== 'ok') {
    state.checks[mp] = { ...prev, at: now, status, detail: problem, seen };
    return { status, detail: problem, recognized: 0, created: [] };
  }

  const index = buildIndex(state.items);
  const known = new Map(state.sales.map((s) => [s.key, s]));
  const recognized = new Set();
  const created = [];
  const orders = new Map();

  for (const row of page.rows) {
    if (MARKETS[mp].needsSoldLabel && !looksSold(row.context)) continue;
    const order = orderRef(mp, row);
    const groups = matchRow(index, mp, row);
    if (order) {
      const o = orders.get(order.id) || { url: order.url, texts: [], context: '' };
      o.matched ||= groups.length > 0;
      o.priced ||= !!row.money || /\$\s?\d/.test(row.context);
      o.texts.push(...row.texts);
      o.context += `\n${row.context}`;
      orders.set(order.id, o);
    }
    for (const g of groups) {
      g.items.forEach((i) => recognized.add(i.id));
      const key = [mp, order?.id || 'no-order', ...g.items.map((i) => i.id).sort()].join('|');
      if (known.has(key)) continue;

      const mailed = g.sure && unpaired(state, mp, now, g.items.map((i) => i.id));
      if (mailed) { Object.assign(mailed, { paired: true, confirmed: true, key, orderUrl: mailed.orderUrl || order?.url || null }); known.set(key, mailed); continue; }

      const active = g.items.filter((i) => i.status === 'active');
      const base = { id: uid(), key, mp, foundAt: now, orderUrl: order?.url || null, confirmed: true, why: g.why, removed: [], remaining: [] };

      if (!active.length) {
        const item = g.items[0];
        // Already sold here, or we never knew where: nothing new. Sold elsewhere: sold twice.
        const elsewhere = g.sure && item.soldOn && item.soldOn !== mp && !looksCancelled(row.context);
        const here = state.sales.filter((s) => s.itemId === item.id && s.mp === mp), earlierHere = here.length > 0;
        // Known from Nifty or marked by you, and now the shop shows it too. One row on the page confirms one sale.
        if (earlierHere && g.sure && !looksCancelled(row.context) && !here.some((s) => s.confirmed)) here[0].confirmed = true;
        if (!elsewhere || earlierHere) continue;
        const sale = { ...base, title: item.title, sku: item.sku };
        book(item, sale, now);
        state.sales.unshift(sale); known.set(key, sale); created.push(sale);
        continue;
      }

      const cancelled = looksCancelled(row.context);
      const sale = { ...base, title: active[0].title, sku: active[0].sku };
      if (g.sure && !cancelled) book(active[0], sale, now);
      else {
        const pageText = row.texts.reduce((a, b) => (b.length > a.length ? b : a), '');
        Object.assign(sale, {
          state: 'review', kind: 'review', candidates: active.map((i) => i.id), pageText: mp === 'ebay' ? '' : pageText.slice(0, 160), // eBay text can name the buyer, so none is kept
          why: cancelled ? 'order looks cancelled or refunded' : g.why,
        });
      }
      state.sales.unshift(sale); known.set(key, sale); created.push(sale);
    }
  }

  const unknown = noteUnknownOrders(state, mp, orders, now);
  created.push(...unknown.created);
  seen.orders = unknown.total;
  seen.unmatched = unknown.unmatched;

  learnLinks(state, mp, page.rows, index);
  const n = recognized.size;
  const detail = [
    n ? `Recognized ${n} of your item${n === 1 ? '' : 's'} on the page.` : !unknown.total && 'The page opened, but no sales were found on it.',
    unknown.unmatched > 0 && `${unknown.unmatched} of ${unknown.total} sales don't match an item in Flow State.`,
    unknown.skipped > 0 && `${unknown.skipped} older ones were noted as past sales. New ones will alert you.`,
  ].filter(Boolean).join(' ');
  state.checks[mp] = { at: now, okAt: now, status: n ? 'ok' : 'none', detail, seen, everRecognized: prev.everRecognized || n > 0 };
  // Keep the history from growing forever; unresolved and dismissed entries stay.
  const done = state.sales.filter((s) => s.state === 'done');
  if (done.length > 1000) { const drop = new Set(done.slice(1000)); state.sales = state.sales.filter((s) => !drop.has(s)); }
  return { status: state.checks[mp].status, detail, recognized: n, created };
}

export const openCount = (state) => state.sales.filter((s) => s.state === 'open' || s.state === 'review').length;

export function saveSettings(state, next) {
  const s = state.settings;
  if ('auto' in next) s.auto = !!next.auto;
  if ('interval' in next) s.interval = Math.min(720, Math.max(5, parseInt(next.interval, 10) || 30));
  for (const [mp, v] of Object.entries(next.markets || {})) {
    if (!s.markets[mp]) continue;
    for (const field of ['soldUrl', 'listUrl']) {
      if (!(field in v)) continue;
      const url = String(v[field]).trim() || MARKETS[mp][field];
      const ok = /^https:\/\//.test(url) && MARKETS[mp].hosts.some((h) => {
        try { const host = new URL(url).hostname; return host === h || host.endsWith('.' + h); } catch { return false; }
      });
      if (!ok) throw new Error(`The ${MARKETS[mp].name} address must start with https:// and be on ${MARKETS[mp].hosts[0]}.`);
      s.markets[mp][field] = url;
    }
    if ('on' in v) s.markets[mp].on = !!v.on;
  }
}
