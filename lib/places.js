// Where sales were shipped, read from sale emails. Only the city and state are ever kept, never a name or street.
// No browser or network calls, so it is testable.
import { buildIndex } from './match.js';
import { whichItems } from './mail-sync.js';
import { isBooked } from './catalog.js';

const MIN = 60000, DAY = 86400000;
const round = (n) => Math.round(n * 100) / 100;

// Each state's name, and its column and row on the map.
export const STATES = {
  AK: ['Alaska', 1, 1], ME: ['Maine', 11, 1], VT: ['Vermont', 10, 2], NH: ['New Hampshire', 11, 2],
  WA: ['Washington', 1, 3], ID: ['Idaho', 2, 3], MT: ['Montana', 3, 3], ND: ['North Dakota', 4, 3], MN: ['Minnesota', 5, 3], IL: ['Illinois', 6, 3], WI: ['Wisconsin', 7, 3], MI: ['Michigan', 8, 3], NY: ['New York', 9, 3], RI: ['Rhode Island', 10, 3], MA: ['Massachusetts', 11, 3],
  OR: ['Oregon', 1, 4], NV: ['Nevada', 2, 4], WY: ['Wyoming', 3, 4], SD: ['South Dakota', 4, 4], IA: ['Iowa', 5, 4], IN: ['Indiana', 6, 4], OH: ['Ohio', 7, 4], PA: ['Pennsylvania', 8, 4], NJ: ['New Jersey', 9, 4], CT: ['Connecticut', 10, 4],
  CA: ['California', 1, 5], UT: ['Utah', 2, 5], CO: ['Colorado', 3, 5], NE: ['Nebraska', 4, 5], MO: ['Missouri', 5, 5], KY: ['Kentucky', 6, 5], WV: ['West Virginia', 7, 5], VA: ['Virginia', 8, 5], MD: ['Maryland', 9, 5], DE: ['Delaware', 10, 5],
  AZ: ['Arizona', 2, 6], NM: ['New Mexico', 3, 6], KS: ['Kansas', 4, 6], AR: ['Arkansas', 5, 6], TN: ['Tennessee', 6, 6], NC: ['North Carolina', 7, 6], SC: ['South Carolina', 8, 6], DC: ['Washington DC', 9, 6],
  OK: ['Oklahoma', 4, 7], LA: ['Louisiana', 5, 7], MS: ['Mississippi', 6, 7], AL: ['Alabama', 7, 7], GA: ['Georgia', 8, 7],
  HI: ['Hawaii', 1, 8], TX: ['Texas', 4, 8], FL: ['Florida', 9, 8], PR: ['Puerto Rico', 11, 8],
};

// ---------- Reading an email ----------

const HEAD = /^(?:ship(?:ping)? to|your buyer['’]s shipping details|shipping address|deliver to)\s*:?$/i;
const tidyCity = (t) => { const c = t.replace(/[,\s]+$/, '').slice(0, 60); return c === c.toUpperCase() || c === c.toLowerCase() ? c.toLowerCase().replace(/(^|[\s.'-])\p{L}/gu, (x) => x.toUpperCase()) : c; };
// Some buyers spell the state out: "Ohio 43004". Only before a ZIP code, since New York and Washington are cities too.
const FULL = new RegExp(`\\b(${Object.entries(STATES).filter(([st]) => st !== 'DC').map(([, [name]]) => name).join('|')})(?=\\s+\\d{5}(?:-\\d{4})?$)`, 'i');
const CODE = Object.fromEntries(Object.entries(STATES).map(([st, [name]]) => [name.toLowerCase(), st]));
const isCity = (t) => !!t && /^\p{L}[\p{L}\s.'’-]*,?$/u.test(t);

/** The city and state under "Ship to", or null. */
export function placeIn(texts) {
  for (let i = 0; i < texts.length; i++) {
    if (!HEAD.test(texts[i])) continue;
    // The line straight after is the buyer's name, so it is never read as a place.
    for (let n = i + 2; n < Math.min(texts.length, i + 10); n++) {
      const m = /^(?:(.+?),?\s+)?([A-Z]{2})(?:\s+\d{5}(?:-\d{4})?)?$/.exec(texts[n].replace(FULL, (name) => CODE[name.toLowerCase()]));
      if (!m || !STATES[m[2]]) continue;
      const city = m[1] || (n > i + 2 ? texts[n - 1] : '');
      return { city: isCity(city) ? tidyCity(city) : '', st: m[2] };
    }
  }
  return null;
}

// ---------- Matching to sales ----------

function saleFor(s, { mp, at }, mail) {
  const near = s.sales.filter((x) => x.mp === mp && isBooked(x) && !x.to && Math.abs(x.foundAt - at) < 2 * DAY);
  if (mail && near.length) {
    const ids = new Set(near.map((x) => x.itemId)), groups = whichItems(buildIndex(s.items.filter((i) => ids.has(i.id))), mail).filter((g) => g.items.length === 1);
    const hits = near.filter((x) => groups.some((g) => g.items[0].id === x.itemId));
    if (hits.length === 1) return hits;
    // Several items in one email are one order only when they sold together.
    if (hits.length && hits.every((x) => Math.abs(x.foundAt - at) < 10 * MIN)) return hits;
  }
  // The email comes seconds after the sale, so a single sale at that moment is the one.
  const now = near.filter((x) => Math.abs(x.foundAt - at) < 10 * MIN);
  return now.length === 1 ? now : [];
}

/** Notes on each sale where it went. An email that comes before its sale is known waits, without the buyer's details. */
export function applyPlaces(s, mails) {
  let n = 0;
  const put = (place, mail) => { const hits = saleFor(s, place, mail); for (const x of hits) { x.to = { city: place.city, st: place.st }; n++; } return hits.length > 0; };
  const waiting = (s.mail.places || []).filter((p) => !put(p));
  for (const mail of mails) {
    const to = mail.trusted && placeIn(mail.texts);
    if (!to || waiting.some((p) => p.id === mail.id)) continue;
    const place = { id: mail.id, mp: mail.mp, at: mail.at, ...to };
    if (!put(place, mail)) waiting.push(place);
  }
  s.mail.places = waiting.sort((a, b) => a.at - b.at).slice(-100);
  return n;
}

/** Marketplaces whose sale emails say where the item goes. */
export const TELLS = ['ebay', 'depop'];
/** The oldest sale an email could still place, or null. */
export const oldestUnknown = (s) => { const at = s.sales.filter((x) => isBooked(x) && !x.to && TELLS.includes(x.mp)).map((x) => x.foundAt); return at.length ? Math.min(...at) : null; };

// ---------- Adding up ----------

/** Replaces what you typed in yourself: rows of { id: state, sales, revenue }. An empty row takes that state out. */
export function saveShipped(s, rows) {
  const next = [];
  for (const { id, sales, revenue } of rows) {
    if (!STATES[id] || (!Number(sales) && !Number(revenue))) continue;
    const n = Number(sales), usd = Number(revenue || 0);
    if (!Number.isInteger(n) || n < 1 || n > 1e6) throw new Error(`Enter how many items you shipped to ${STATES[id][0]}, as a whole number.`);
    if (!(usd >= 0 && usd <= 1e9)) throw new Error(`Check the amount for ${STATES[id][0]}.`);
    next.push({ id, sales: n, revenue: round(usd) });
  }
  s.shipped = next;
}

/** Sales and money for each state and city between two times, best first. What you typed in has no dates, so it only counts from the very start. */
export function byPlace(s, from, to) {
  const sold = s.sales.filter((x) => x.mp && isBooked(x) && x.foundAt >= from && x.foundAt < to), states = new Map();
  const add = (o, x) => { o.sales++; o.revenue = round(o.revenue + (x.price || 0)); };
  const state = (st) => { if (!states.has(st)) states.set(st, { st, name: STATES[st][0], sales: 0, revenue: 0, cities: new Map() }); return states.get(st); };
  let known = 0;
  for (const x of sold) {
    if (!STATES[x.to?.st]) continue;
    known++;
    const p = state(x.to.st), key = (x.to.city || '').toLowerCase();
    if (!p.cities.has(key)) p.cities.set(key, { name: x.to.city || 'City not given', sales: 0, revenue: 0 });
    add(p, x); add(p.cities.get(key), x);
  }
  if (!from) for (const { id, sales, revenue } of s.shipped) {
    const p = state(id); p.sales += sales; p.revenue = round(p.revenue + revenue);
    p.cities.set('\ntyped', { name: 'Typed in', sales, revenue });
  }
  const best = (a, b) => b.revenue - a.revenue || b.sales - a.sales || a.name.localeCompare(b.name);
  const list = [...states.values()].map((p) => ({ ...p, cities: [...p.cities.values()].sort(best) })).sort(best);
  return { states: list, known, total: sold.length, typed: s.shipped.reduce((n, x) => n + x.sales, 0) };
}
