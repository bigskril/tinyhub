// Subscriptions: when they renew, what they cost, and finding them in bank statement lines. No browser calls, so it is testable.
import { EXPENSE_TYPES, addExpense } from './catalog.js';
import { SPENDING, joinStatements } from './statements.js';

export const EVERY = { week: 'Weekly', month: 'Monthly', quarter: 'Every 3 months', year: 'Yearly' };
const A_YEAR = { week: 365 / 7, month: 12, quarter: 4, year: 1 };
const DAY = 86400000;
export const REMIND = [10, 5]; // days before a renewal

// Days are kept as YYYY-MM-DD, so a clock change can never move a renewal.
export const today = (now = Date.now()) => new Date(now).toLocaleDateString('en-CA');
const utc = (d) => Date.parse(`${d}T00:00:00Z`);
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
export const daysTo = (from, to) => Math.round((utc(to) - utc(from)) / DAY);

// The nth renewal after the first date. A plan that renews on the 31st renews on the last day of shorter months.
function nth({ date, every }, n) {
  if (every === 'week') return iso(utc(date) + n * 7 * DAY);
  const [y, m, d] = date.split('-').map(Number), at = m - 1 + n * { month: 1, quarter: 3, year: 12 }[every];
  return iso(Date.UTC(y, at, Math.min(d, new Date(Date.UTC(y, at + 1, 0)).getUTCDate())));
}
export function renewals(sub, from, to) {
  const out = [], step = 365 / A_YEAR[sub.every];
  for (let n = Math.max(0, Math.floor(daysTo(sub.date, from) / step) - 1); ; n++) {
    const d = nth(sub, n);
    if (d > to) return out;
    if (d >= from) out.push(d);
  }
}
export const nextRenewal = (sub, day = today()) => renewals(sub, day, iso(Math.max(utc(day), utc(sub.date)) + 400 * DAY))[0];

const cents = (n) => Math.round(n * 100) / 100;
export const aYear = (sub) => cents(sub.amount * A_YEAR[sub.every]);
const live = (s) => s.subs.filter((x) => x.on);
export function subTotals(s) {
  const add = (business) => cents(live(s).filter((x) => x.business === business).reduce((n, x) => n + aYear(x) / 12, 0));
  return { business: add(true), personal: add(false), all: cents(live(s).reduce((n, x) => n + aYear(x) / 12, 0)) };
}
// Everything that renews between two days, in order.
export const renewing = (s, from, to) => live(s).flatMap((sub) => renewals(sub, from, to).map((date) => ({ sub, date }))).sort((a, b) => a.date.localeCompare(b.date) || a.sub.name.localeCompare(b.sub.name));

// ---------- Saving ----------

const text = (v, max) => String(v ?? '').trim().slice(0, max);
const plain = (v) => String(v || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

const PICTURE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
export function saveSub(s, x, now = Date.now()) {
  const old = x.id && s.subs.find((y) => y.id === x.id), amount = cents(Number(x.amount)), url = text(x.url, 500);
  if (x.id && !old) throw new Error('That subscription no longer exists.');
  if (!text(x.name, 80)) throw new Error('Enter a name.');
  if (!(amount > 0)) throw new Error('Enter an amount.');
  if (!Object.hasOwn(EVERY, x.every)) throw new Error('Choose how often it renews.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(x.date || '') || Number.isNaN(utc(x.date)) || iso(utc(x.date)) !== x.date) throw new Error('Pick a renewal date.');
  if (url && !/^https?:\/\/[^\s.]+\.\S+$/i.test(url)) throw new Error('The link should start with https://');
  const next = { name: text(x.name, 80), amount, every: x.every, date: x.date, business: !!x.business, type: EXPENSE_TYPES.includes(x.type) ? x.type : 'Software', count: !!x.business && !!x.count, url, note: text(x.note, 300), logo: x.logo === undefined ? old?.logo || '' : PICTURE.test(x.logo) && x.logo.length < 60000 ? x.logo : '', key: text(x.key ?? old?.key, 80) };
  if (old) {
    // Turning this on later starts from now. It never goes back and adds old payments.
    if (next.count && !old.count) old.booked = today(now);
    return Object.assign(old, next).id;
  }
  const sub = { id: crypto.randomUUID(), on: true, ...next, booked: today(now) };
  // A first payment due today still counts.
  if (next.date === today(now)) sub.booked = iso(utc(sub.booked) - DAY);
  s.subs.push(sub);
  return sub.id;
}
export function endSub(s, id, on, now = Date.now()) {
  const x = s.subs.find((y) => y.id === id);
  if (!x) throw new Error('That subscription no longer exists.');
  if (on && !x.on) x.booked = today(now); // payments while it was off are not added
  x.on = !!on;
}
export const deleteSub = (s, id) => { s.subs = s.subs.filter((x) => x.id !== id); };

// Adds each payment that came due to your expenses, once. Skips one you already typed in yourself.
export function bookRenewals(s, now = Date.now()) {
  const day = today(now); let n = 0;
  for (const x of live(s)) {
    if (!x.count || !(x.booked < day)) continue;
    for (const date of renewals(x, iso(utc(x.booked) + DAY), day)) {
      const typed = s.expenses.some((e) => !e.sub && Math.abs(e.amount - x.amount) < 0.01 && Math.abs(daysTo(e.date, date)) <= 3 && plain(e.note).includes(plain(x.name)));
      if (typed) continue;
      addExpense(s, { date, type: x.type, amount: x.amount, note: x.name });
      s.expenses.at(-1).sub = x.id; n++;
    }
    x.booked = day;
  }
  return n;
}

// ---------- Reminders ----------

// What renews within 10 days. Each one shows at 10 days and again at 5, until you say you've seen it.
export function reminders(s, now = Date.now()) {
  const day = today(now);
  return live(s).filter((x) => x.every !== 'week').map((sub) => { const date = nextRenewal(sub, day), left = daysTo(day, date), stage = REMIND.findLast((n) => left <= n); return { sub, date, left, stage, mark: `${date}|${stage}` }; })
    .filter((r) => r.stage && r.sub.seen !== r.mark).sort((a, b) => a.left - b.left);
}
export function seenReminders(s, ids, now = Date.now()) { for (const r of reminders(s, now)) if (ids.includes(r.sub.id)) r.sub.seen = r.mark; }
// Reminders that haven't been shown as a Windows notification yet.
export function untold(s, now = Date.now()) {
  const list = reminders(s, now).filter((r) => r.sub.told !== r.mark);
  for (const r of list) r.sub.told = r.mark;
  return list;
}
export const inDays = (n) => (n <= 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`);

// ---------- Finding them in bank statements ----------

const NOISE = /^(the|and|pos|ach|web|www|com|net|inc|llc|ltd|corp|purchase|purchases|debit|credit|card|visa|mastercard|recurring|payment|payments|pmt|autopay|online|checkcard|withdrawal|preauthorized|authorized|transaction|bill|usa|ppd|ccd|des|indn|help|http|https)$/;
export const merchant = (t) => String(t).toLowerCase().replace(/[^\p{L}]+/gu, ' ').trim().split(' ').filter((w) => w.length > 2 && !NOISE.test(w)).slice(0, 3).join(' ');
const KNOWN = /\b(subscr\w*|membership|nifty|vendoo|list ?perfectly|crosslist|photoroom|canva|adobe|google (one|storage)|icloud|apple com( |$)|spotify|netflix|hulu|disney ?plus|youtube|amazon prime|dropbox|microsoft|quickbooks|shopify|openai|chatgpt|anthropic|claude|capcut|patreon|audible|stamps)\b/;
const GAPS = { week: [6, 8], month: [26, 35], quarter: [84, 99], year: [350, 380] };

// Every saved line once, even when two checks covered the same statement.
export const savedLines = (s) => joinStatements(s.reviews, Infinity).lines;

// Money that leaves again and again: the same shop, about the same amount, evenly spaced.
export function findRecurring(s, lines = savedLines(s)) {
  const end = lines.reduce((m, l) => (l.d > m ? l.d : m), ''), shops = new Map(), found = [];
  for (const l of lines) {
    if (l.a >= 0 || ['Transfer', 'Inventory'].includes(l.g)) continue;
    const key = merchant(l.t);
    if (key) shops.set(key, [...(shops.get(key) || []), l]);
  }
  for (const [shop, all] of shops) {
    const groups = [];
    for (const l of [...all].sort((a, b) => a.a - b.a)) { const g = groups.at(-1); if (g && Math.abs(l.a - g[0].a) <= Math.max(1, Math.abs(g[0].a) * 0.12)) g.push(l); else groups.push([l]); }
    for (const g of groups) {
      const days = [...new Set(g.map((l) => l.d))].sort(), gaps = days.slice(1).map((d, n) => daysTo(days[n], d));
      // One missing month still counts as monthly.
      const fits = (k) => gaps.length > 0 && gaps.filter((x) => (x >= GAPS[k][0] && x <= GAPS[k][1]) || (x >= GAPS[k][0] * 2 && x <= GAPS[k][1] * 2)).length / gaps.length >= 0.7 && gaps.some((x) => x <= GAPS[k][1]);
      let every = Object.keys(GAPS).find((k) => fits(k) && (k !== 'week' || days.length >= 4));
      const once = !every && KNOWN.test(g[0].t.toLowerCase().replace(/[^a-z]+/g, ' '));
      if (once) every = 'month';
      if (!every || daysTo(days.at(-1), end) > GAPS[every][1] * 1.5) continue; // it stopped
      const last = g.reduce((a, b) => (b.d >= a.d ? b : a)), key = groups.length > 1 ? `${shop} ${Math.round(-last.a)}` : shop;
      found.push({ key, shop, name: shop.replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase()), said: last.t, amount: -last.a, every, date: last.d, n: days.length, once, type: SPENDING.includes(last.g) ? last.g : 'Software' });
    }
  }
  const have = (f) => s.notSubs.includes(f.key) || s.subs.some((x) => x.key === f.key || (Math.abs(x.amount - f.amount) <= Math.max(1, f.amount * 0.12) && plain(x.name).length > 2 && (plain(f.said).includes(plain(x.name)) || plain(x.name).includes(plain(f.shop)))));
  return found.filter((f) => !have(f)).sort((a, b) => a.once - b.once || b.amount * A_YEAR[b.every] - a.amount * A_YEAR[a.every]);
}

// Your answers: business, personal, or not a subscription. Anything you left open is asked again next time.
export function answerFound(s, list, now = Date.now()) {
  let n = 0;
  for (const x of list) {
    if (x.answer === 'no') { if (!s.notSubs.includes(x.key)) s.notSubs.push(x.key); } else if (['business', 'personal'].includes(x.answer)) { saveSub(s, { ...x, id: undefined, business: x.answer === 'business' }, now); n++; }
  }
  return n;
}
