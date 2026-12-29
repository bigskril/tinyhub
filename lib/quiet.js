// Reading a shop's sold list without opening it. A place only counts once it shows sales Flow State already knows, and nothing still for sale.
import { classify } from './core.js';
import { listingId, marketFromUrl } from './markets.js';
import { normalize } from './match.js';
import { decode } from './mail-sync.js';

const RECENT = 60 * 86400000;
/** An address without ids, names or values, so a report is safe to share. */
export function shape(url) {
  const u = new URL(url);
  return u.host + u.pathname.split('/').map((p, n, all) => (/\d{4,}|^[0-9a-f-]{16,}$/i.test(p) || /^(users?|closet|members?|shops?)$/i.test(all[n - 1] || '') ? '#' : p.slice(0, 40))).join('/') + (u.search ? `?${[...new Set(u.searchParams.keys())].slice(0, 8).join('&')}` : '');
}
/** How many past sales, and how many items still for sale, this text mentions. A sold list should have the first and not the second. */
export function mentions(state, mp, raw, now = Date.now()) {
  const text = ` ${normalize(decode(raw.replace(/\\u([\da-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))))} `;
  const sold = state.items.filter((i) => i.status === 'sold' && i.soldOn === mp && now - (i.soldAt || 0) < RECENT), live = state.items.filter((i) => i.status === 'active' && i.markets.includes(mp));
  const has = (i) => { const t = normalize(i.title), id = i.links[mp]?.id; return (t.length > 8 && text.includes(` ${t} `)) || (!!id && raw.includes(id)); };
  const byId = (list) => list.filter((i) => i.links[mp]?.id && raw.includes(i.links[mp].id)).length;
  return { soldIds: byId(sold), liveIds: byId(live), sold: sold.filter(has).length, soldOf: sold.length, live: live.filter(has).length, liveOf: live.length };
}
/** What one answer from a shop is worth. */
export function judge(state, mp, { url, status, raw }, target) {
  const page = { url, textLength: raw.length, hasPassword: /type=["']password["']/i.test(raw), robotCheck: [403, 429].includes(status) || /verify (that )?you('| a)?re (a )?human|unusual traffic|press (&amp;|&|and) hold/i.test(raw.slice(0, 20000)) };
  return { at: shape(url), status, size: raw.length, state: classify(page, target)[0], ...mentions(state, mp, raw) };
}
export const proven = (r) => !!r && r.state === 'ok' && r.soldIds > 0 && r.liveIds === 0;
// shortcut: items with more than one in stock are left to Nifty and emails, until sold lists are read order by order
export const idsOf = (state, mp, now = Date.now()) => ({
  sold: state.items.filter((i) => i.status === 'sold' && i.soldOn === mp && i.links[mp]?.id && now - (i.soldAt || 0) < RECENT).sort((a, b) => b.soldAt - a.soldAt).map((i) => i.links[mp].id),
  live: state.items.filter((i) => i.status === 'active' && i.qty < 2 && i.markets.includes(mp) && i.links[mp]?.id).map((i) => i.links[mp].id),
});
const OFTEN = 3 * 60000, SELDOM = 15 * 60000;
/** Where sale emails are proven to arrive, they do the fast part and the shop is visited less. A sale seen once is checked again soon. */
export const mailWorks = (state, mp, now = Date.now()) => !!state.mail?.on && state.mail.status === 'ok' && state.sales.some((x) => x.mp === mp && x.mail && now - x.foundAt < 30 * 86400000);
export const waitFor = (state, mp, w, now = Date.now()) => (!w.seen?.length && mailWorks(state, mp, now) ? SELDOM : OFTEN);
const MOST_AT_ONCE = 3; // more than this in one look means the page changed, not that much sold
/** One look at a proven place. `seen` are listings that showed up last time: a sale has to show up twice. */
export function look(state, mp, r, raw, seen = [], now = Date.now()) {
  if (r.state !== 'ok') return { bad: r.state };
  const { sold, live } = idsOf(state, mp, now), here = live.filter((id) => raw.includes(id));
  if (here.length > MOST_AT_ONCE || (sold.length && !sold.some((id) => raw.includes(id)))) return { bad: 'changed' };
  return { seen: here, sales: here.filter((id) => seen.includes(id)) };
}

/** Addresses the open page asked its own shop for, that could hold the sold list. */
export const worthAsking = (mp, urls) => [...new Map(urls.filter((u) => marketFromUrl(u) === mp && !listingId(mp, u) && !/log-?out|sign-?out|analytic|track|event|beacon|metric|telemetry|\blogs?\b|\.(js|css|png|jpe?g|webp|svg|woff2?)\b/i.test(u)).map((u) => [shape(u), u])).values()].slice(0, 25);
export const reportLine = (r) => `${r.at}\n    answer ${r.status}, ${Math.round(r.size / 1000)} KB, ${r.state}. Past sales found: ${r.sold} of ${r.soldOf}. Still for sale found: ${r.live} of ${r.liveOf}`;
