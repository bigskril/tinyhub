// Can a shop's sold page be read without opening it? Measures that against sales TinyHub already knows. Books nothing.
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
  return { sold: sold.filter(has).length, soldOf: sold.length, live: live.filter(has).length, liveOf: live.length };
}
/** What one answer from a shop is worth. */
export function judge(state, mp, { url, status, raw }, target) {
  const page = { url, textLength: raw.length, hasPassword: /type=["']password["']/i.test(raw), robotCheck: [403, 429].includes(status) || /verify (that )?you('| a)?re (a )?human|unusual traffic|press (&amp;|&|and) hold/i.test(raw.slice(0, 20000)) };
  return { at: shape(url), status, size: raw.length, state: classify(page, target)[0], ...mentions(state, mp, raw) };
}
/** Addresses the open page asked its own shop for, that could hold the sold list. */
export const worthAsking = (mp, urls) => [...new Map(urls.filter((u) => marketFromUrl(u) === mp && !listingId(mp, u) && !/log-?out|sign-?out|analytic|track|event|beacon|metric|telemetry|\blogs?\b|\.(js|css|png|jpe?g|webp|svg|woff2?)\b/i.test(u)).map((u) => [shape(u), u])).values()].slice(0, 25);
export const reportLine = (r) => `${r.at}\n    answer ${r.status}, ${Math.round(r.size / 1000)} KB, ${r.state}. Past sales found: ${r.sold} of ${r.soldOf}. Still for sale found: ${r.live} of ${r.liveOf}`;
