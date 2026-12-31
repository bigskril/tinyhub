// What still has to be shipped, and where parcels are. No browser or network calls, so it is testable.
// Statuses come from sold pages and marketplace emails, or from you. The carrier’s own page is read only when you open it or press Check tracking.
import { buildIndex, matchRow, orderRef } from './match.js';
import { whichItems } from './mail-sync.js';
import { receiptNo } from './core.js';
import { marketFromUrl } from './markets.js';

const DAY = 86400000;
export const STEPS = [['label', 'Label ready'], ['shipped', 'Shipped'], ['transit', 'On its way'], ['delivered', 'Delivered']];
const rank = (st) => STEPS.findIndex(([k]) => k === st);
const SHIPPED = rank('shipped'), DELIVERED = rank('delivered');

export const CARRIERS = {
  usps: ['USPS', 'https://tools.usps.com/go/TrackConfirmAction?tLabels=', ['tlabels', 'qtc_tlabels1', 'origtracknum']],
  ups: ['UPS', 'https://www.ups.com/track?tracknum=', ['tracknum', 'tracknums', 'inquirynumber1']],
  fedex: ['FedEx', 'https://www.fedex.com/fedextrack/?trknbr=', ['trknbr', 'tracknumbers']],
  dhl: ['DHL', 'https://www.dhl.com/us-en/home/tracking.html?tracking-id=', ['tracking-id', 'awb']],
};
const cleanNo = (no) => String(no || '').toUpperCase().replace(/[\s-]/g, '');
const real = (no) => /^[A-Z0-9]{8,40}$/.test(no) && /\d{4}/.test(no);
export function carrierOf(no) {
  const n = cleanNo(no);
  if (/^1Z[A-Z0-9]{16}$/.test(n)) return 'ups';
  if (/^9[1-5]\d{18,20}$/.test(n) || /^[A-Z]{2}\d{9}US$/.test(n)) return 'usps';
  if (/^(\d{12}|\d{15}|96\d{20})$/.test(n)) return 'fedex';
  return /^(\d{10}|JD\d{16,18})$/.test(n) ? 'dhl' : '';
}
/** Whose tracking page this is, and for which number. */
export function trackPage(url) {
  let u; try { u = new URL(url); } catch { return null; }
  for (const [carrier, [, page, keys]] of Object.entries(CARRIERS)) {
    if (u.hostname !== new URL(page).hostname) continue;
    const last = cleanNo(u.pathname.match(/\/tracking\/([\w-]+)\/?$/)?.[1]); // USPS moves the number into the address
    if (real(last)) return { carrier, no: last };
    for (const [k, v] of u.searchParams) if (keys.includes(k.toLowerCase()) && real(cleanNo(v))) return { carrier, no: cleanNo(v) };
  }
  return null;
}
// The newest news comes right after the number. Further down are help texts and options that also say "Delivered".
const END = /^(?:see all tracking|what do|text (?:&|and) e-?mail|track another|need more help|faqs?\b|get more out|usps tracking plus|product information|shipment (?:facts|details)|help\b)/i, NEAR = 14;
const ONLY_LABEL = /\blabel\b.{0,30}\b(?:created|prepared|printed|generated)\b|\b(?:created|prepared|printed) (?:a |the )?(?:shipping )?label\b|\bpre-?shipment\b|\bawaiting\b|\bexpect(?:ing)? your (?:item|package|parcel)\b|\bnot (?:yet )?(?:been )?(?:received|in (?:the )?(?:system|possession))\b|\binformation (?:sent|received)\b/i;
const NOT_YET = /\b(?:not|to|will|could|unable|attempt\w*|estimated?|expected|scheduled|if|when|once|until|be)\b.{0,40}\bdeliver(?:ed|y)?\b|\bdelivered (?:by|before)\b/i;
const MOVING = /\bout for delivery\b|\bin[ -]transit\b|\bon (?:its|the) way\b|\bmoving through network\b|\bwe have your package\b|\barrived at\b|\bdeparted\b|\baccepted at\b|\bin possession of (?:the )?item\b|\bpicked up by (?:the )?(?:carrier|usps|ups|fedex|dhl)\b/i;
const ARRIVED = /^delivered\b|\b(?:was|has been) delivered\b/i, WHEN = /\b\d{1,2}:\d{2}\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}\b|\b\d{1,2}\/\d{1,2}\b/i;
/** What a carrier's page says about one parcel. Delivered needs the day or time it arrived; without that it says nothing. */
export function carrierSays(text, no) {
  const lines = String(text || '').split('\n').map((l) => l.trim()).filter(Boolean), at = lines.findIndex((l) => cleanNo(l).includes(cleanNo(no)));
  if (at < 0) return '';
  const news = lines.slice(at + 1, at + 1 + NEAR), end = news.findIndex((l) => END.test(l)), near = end < 0 ? news : news.slice(0, end);
  for (const [n, l] of near.entries()) {
    if (ONLY_LABEL.test(l)) return 'label';
    if (NOT_YET.test(l) && !/\b(?:was|has been) delivered\b/i.test(l)) { if (/\bout for delivery\b/i.test(l)) return 'transit'; continue; }
    if (ARRIVED.test(l)) return WHEN.test(near.slice(n, n + 3).join(' ')) && !near.some((x) => ONLY_LABEL.test(x)) ? 'delivered' : '';
    if (MOVING.test(l)) return 'transit';
  }
  return '';
}
export const trackUrl = (ship) => (ship?.no && CARRIERS[ship.carrier] ? CARRIERS[ship.carrier][1] + encodeURIComponent(ship.no) : null);

// Only numbers that can't be anything else, or that sit in a carrier's own link.
export function findTracking(texts, hrefs = []) {
  for (const h of hrefs) {
    let u; try { u = new URL(h); } catch { continue; }
    const carrier = Object.keys(CARRIERS).find((c) => u.hostname === `${c}.com` || u.hostname.endsWith(`.${c}.com`));
    if (carrier) for (const [k, v] of u.searchParams) if (CARRIERS[carrier][2].includes(k.toLowerCase()) && real(cleanNo(v))) return { no: cleanNo(v), carrier };
  }
  for (const t of texts) {
    const m = t.match(/\b1Z[A-Z0-9]{16}\b/i) || t.match(/\b9[1-5](?:[ -]?\d){18,20}\b/);
    if (m) return { no: cleanNo(m[0]), carrier: carrierOf(m[0]) };
  }
  return null;
}

// ---------- The lists ----------

const ships = (s, x) => !!x.mp && x.kind === 'sale' && ['open', 'done'].includes(x.state) && x.foundAt >= s.shipFrom;
const step = (x) => rank(x.ship?.st);
export const toShip = (s) => s.sales.filter((x) => ships(s, x) && step(x) < SHIPPED).sort((a, b) => (a.ship?.by || Infinity) - (b.ship?.by || Infinity) || a.foundAt - b.foundAt);
/** Parcels on their way, and those that arrived in the last week. */
export const onTheWay = (s, now = Date.now()) => s.sales.filter((x) => ships(s, x) && step(x) >= SHIPPED && now - x.ship.at < (step(x) === DELIVERED ? 7 : 45) * DAY)
  .sort((a, b) => step(a) - step(b) || b.ship.at - a.ship.at);

const DEPOP_ORDER = 'https://www.depop.com/sellinghub/sold-items/';
/** The page of one order, which is where a site shows its tracking number. */
export function orderPage(x) {
  const url = x.mp !== 'depop' || x.orderUrl?.startsWith(DEPOP_ORDER) ? x.orderUrl : /^\d{6,}$/.test(x.orderNo || '') ? `${DEPOP_ORDER}${x.orderNo}/` : null;
  return url && marketFromUrl(url) === x.mp ? url : null;
}
const POSH_ORDER = /(?:\/|%2F)order(?:\/|%2F)sales(?:\/|%2F)([0-9a-f]{24})(?![0-9a-f])/i;
/** Poshmark makes a QR code only when you ask on the order's page. This opens it there. */
export const askQr = (x) => { const id = x.mp === 'poshmark' && orderPage(x)?.match(POSH_ORDER)?.[1]; return id ? `https://poshmark.com/order/sales/${id}?pageName=ORDER_DETAILS&pageType=new&order_id=${id}&content_type=request_qr_code_shipping_label` : null; };
/** Orders to ship from shops that email the label, whose email hasn't been found yet. */
export const noLabel = (s) => toShip(s).filter((x) => ['ebay', 'poshmark', 'depop'].includes(x.mp) && !x.ship?.mail);
/** Orders without a tracking number, those already sent first. */
export const untracked = (s, now = Date.now()) => [...onTheWay(s, now).filter((x) => step(x) < DELIVERED), ...toShip(s)].filter((x) => !x.ship?.no);
// Version 0.64.0 (Dec 30, 2026) could take a help text for "Delivered". Those are looked at once more, and only the carrier's own word keeps them.
const doubtful = (x) => step(x) === DELIVERED && !x.ship.sure && x.ship.at >= 1798679000000 && x.ship.at < 1798679000000 + 2 * DAY;
/** Parcels with a number that haven't surely arrived, for a look at the carrier's page. */
export const undelivered = (s, now = Date.now()) => [...onTheWay(s, now).filter(doubtful), ...toShip(s), ...onTheWay(s, now).filter((x) => step(x) < DELIVERED)].filter((x) => trackUrl(x.ship));
/** The one tracking number on an order's page. Two different ones could belong to someone else's order, so neither counts. */
export function trackingOn(page) {
  const found = new Map((page.rows || []).map((r) => findTracking(r.texts, r.hrefs)).filter(Boolean).map((t) => [t.no, t]));
  return found.size === 1 ? [...found.values()][0] : null;
}
export function addTracking(s, saleId, track, now = Date.now()) {
  const x = s.sales.find((y) => y.id === saleId);
  return x ? learn(x, { st: 'label', track }, now) : 0;
}
/** News from the carrier's own page. st '' means the page showed the parcel without clear news. */
export function applyCarrier(s, no, st, now = Date.now()) {
  let n = 0;
  for (const x of s.sales.filter((y) => y.ship?.no === no && ships(s, y))) {
    if (doubtful(x) && st !== 'delivered') { Object.assign(x.ship, { st: st || 'label', at: now }); n++; } else if (st) n += learn(x, { st }, now);
    if (st === 'delivered') x.ship.sure = true;
  }
  return n;
}

// ---------- Changes ----------

/** Your own change. st '' puts the sale back under To ship. */
export function setShip(s, saleId, { st, no, carrier }, now = Date.now()) {
  const x = s.sales.find((y) => y.id === saleId);
  if (!x) throw new Error('That sale no longer exists.');
  const ship = { ...x.ship };
  if (no !== undefined) {
    const n = cleanNo(no);
    if (n && !real(n)) throw new Error('That doesn’t look like a tracking number.');
    const by = CARRIERS[carrier] ? carrier : carrierOf(n);
    if (n && !by) throw new Error('Pick the carrier for this number.');
    ship.no = n; ship.carrier = n ? by : '';
    if (n && !ship.st) Object.assign(ship, { st: 'label', at: now });
  }
  if (st !== undefined) Object.assign(ship, { st: rank(st) < 0 ? (ship.no ? 'label' : '') : st, at: now });
  x.ship = ship;
}

// News only ever moves a parcel forward, so an old page or email can't undo what is known.
function learn(x, { st, by, track, qr, mail }, at) {
  const ship = { ...x.ship };
  if (rank(st) > rank(ship.st)) Object.assign(ship, { st, at });
  if (by && !ship.by) ship.by = by;
  if (track && !ship.no) Object.assign(ship, track);
  if (qr) ship.qr = qr;
  if (mail) ship.mail = mail; // only which email has the label. The label itself holds an address, so it is never saved
  if (rank(ship.st) === DELIVERED) { delete ship.qr; delete ship.mail; } // it leads to a label with an address, so it isn't kept longer than needed
  if (JSON.stringify(ship) === JSON.stringify(x.ship || {})) return 0;
  x.ship = ship;
  return 1;
}

// ---------- Sold pages ----------

// Has to open the line, so a "Mark as shipped" button or "Not shipped" never counts.
const LINE = /^(?:status:?\s*)?(?:(?:item|order|package|parcel)\s+)?(?:has |was |is )?(?:been )?(shipped|delivered|in transit|on (?:its|the) way|out for delivery)\b(?!\s+(?:by|before|to|within)\b)/i;
const meaning = (w) => ({ shipped: 'shipped', delivered: 'delivered' }[w.toLowerCase()] || 'transit');
export function statusIn(texts) {
  const all = texts.filter((t) => t.length <= 60).map((t) => LINE.exec(t.trim())?.[1]).filter(Boolean).map(meaning);
  return all.sort((a, b) => rank(b) - rank(a))[0] || '';
}

/** Reads shipping news from a sold page that was checked anyway. */
export function applyPage(s, mp, page, now = Date.now()) {
  const mine = s.sales.filter((x) => x.mp === mp && ships(s, x) && step(x) < DELIVERED);
  if (!mine.length) return 0;
  const ids = new Set(mine.map((x) => x.itemId)), index = buildIndex(s.items.filter((i) => ids.has(i.id)));
  let n = 0;
  for (const row of page.rows || []) {
    const st = statusIn(row.texts), track = findTracking(row.texts, row.hrefs);
    const order = orderRef(mp, row), receipt = receiptNo(row.texts.join('\n'));
    let hits = mine.filter((x) => (order && (x.key.startsWith(`${mp}|${order.id}|`) || (order.url && x.orderUrl === order.url))) || (receipt && x.orderNo === receipt));
    if (!hits.length) { const g = matchRow(index, mp, row); if (g.length === 1 && g[0].sure) hits = mine.filter((x) => x.itemId === g[0].items[0].id); if (hits.length > 1) hits = []; }
    for (const x of hits) { if (order?.url && !orderPage(x)) x.orderUrl = order.url; if (st || track) n += learn(x, { st, track }, now); }
  }
  return n;
}

// ---------- Emails ----------

const ABOUT = /\bship(?:ped|ping|ment)?\b|\bdelivered\b|\btracking\b|\bin transit\b|\bon (?:its|the) way\b/i;
const ADVERT = /\bfree\b|\boffers?\b|\bdeals?\b|\bgift\b|%/i;
const LATER = /\bnot\b|n['’]t\b|\buntil\b|\bonce\b|\bwhen\b|\btime to\b|\bcancel/i;
/** Is this email about a parcel? Uses only the subject. */
export const worthReading = (mail) => !!mail.mp && ABOUT.test(mail.subject) && !ADVERT.test(mail.subject);
function subjectSays(subject) {
  if (LATER.test(subject)) return /\btime to ship\b/i.test(subject) ? 'label' : '';
  if (/\bdelivered\b/i.test(subject)) return 'delivered';
  if (/\bin transit\b|\bon (?:its|the) way\b|\bout for delivery\b/i.test(subject)) return 'transit';
  return /\bshipped\b/i.test(subject) ? 'shipped' : /\blabel\b/i.test(subject) ? 'label' : '';
}
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** "Drop it off before Mon, Jan 4" as the end of that day. */
export function shipBy(text, at) {
  const m = /\b(?:ship|drop)\b[^.!?]{0,60}?\b(?:before|by)\s+(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})\b/i.exec(text);
  if (!m) return null;
  const day = (y) => new Date(y, MONTHS.indexOf(m[1].toLowerCase()), Number(m[2]), 23, 59).getTime(), y = new Date(at).getFullYear();
  return day(y) < at - DAY ? day(y + 1) : day(y);
}

/** Runs after the sales in these emails are booked. Unclear emails change nothing. */
export function applyMails(s, mails) {
  let n = 0;
  for (const mail of [...mails].sort((a, b) => a.at - b.at)) {
    const order = mail.mp === 'poshmark' && mail.hrefs.join('\n').match(POSH_ORDER)?.[1]; // its sale email already has the order's page
    if (!mail.trusted || !(worthReading(mail) || order)) continue;
    const near = s.sales.filter((x) => x.mp === mail.mp && ships(s, x) && step(x) < DELIVERED && mail.at > x.foundAt - 3600000 && mail.at - x.foundAt < 45 * DAY);
    if (!near.length) continue;
    const track = findTracking(mail.texts, mail.hrefs);
    let hits = track ? near.filter((x) => x.ship?.no === track.no) : [];
    if (!hits.length) {
      const ids = new Set(near.map((x) => x.itemId)), g = whichItems(buildIndex(s.items.filter((i) => ids.has(i.id))), mail);
      if (g.length === 1 && g[0].sure) hits = near.filter((x) => x.itemId === g[0].items[0].id);
    }
    if (hits.length === 1) n += learn(hits[0], { st: subjectSays(mail.subject), by: shipBy(mail.texts.join(' '), mail.at), track, qr: mail.qr, mail: mail.label && mail.id }, mail.at);
    if (hits.length === 1 && order && !orderPage(hits[0])) { hits[0].orderUrl = `https://poshmark.com/order/sales/${order}`; n++; }
  }
  return n;
}
