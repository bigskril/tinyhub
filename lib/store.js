// Building an inventory from what a store already has for sale. No browser or network calls, so it is testable.
import { listingId, listingUrl } from './markets.js';
import { normalize } from './match.js';
import { saveItem } from './catalog.js';

export const STORES = ['ebay', 'poshmark', 'depop', 'vinted'];

/** Listings read from a store, without repeats and without those already linked to an item. */
export function freshListings(s, mp, list) {
  const known = new Set(s.items.map((i) => i.links[mp]?.id).filter(Boolean)), seen = new Set(), fresh = [];
  for (const l of list) {
    const id = listingId(mp, l.url), title = String(l.title || '').replace(/\s+/g, ' ').trim().slice(0, 140);
    if (!id || !title || seen.has(id)) continue;
    seen.add(id);
    if (!known.has(id)) fresh.push({ ...l, id, title, url: listingUrl(mp, id) });
  }
  return { fresh, known: seen.size - fresh.length };
}

/** Adds them. An item you already have under the same title only gets the link, if there is just one like it. */
export function addListings(s, mp, list, now = Date.now()) {
  const out = { added: 0, matched: 0, photos: [] }, { fresh } = freshListings(s, mp, list), mine = [...s.items];
  for (const l of fresh) {
    const same = mine.filter((i) => i.status === 'active' && !i.links[mp] && normalize(i.title) === normalize(l.title));
    const old = same.length === 1 && fresh.filter((x) => normalize(x.title) === normalize(l.title)).length === 1 ? same[0] : null;
    let id;
    if (old) {
      id = old.id; out.matched++;
      saveItem(s, { id, markets: [...new Set([...old.markets, mp])], links: { ...Object.fromEntries(Object.entries(old.links).map(([k, v]) => [k, v.url])), [mp]: l.url } }, now);
    } else {
      id = saveItem(s, { title: l.title, sku: l.sku, qty: l.qty, markets: [mp], links: { [mp]: l.url }, d: { price: l.price ?? null, ...(l.size && { size: l.size }), ...(l.brand && { brand: l.brand }) } }, now); out.added++;
    }
    if (l.img && !s.items.find((i) => i.id === id).d.photos.length) out.photos.push({ id, img: l.img });
  }
  s.settings.me.store = mp;
  return out;
}

/** The larger copy of a listing picture, where a site keeps one. */
export const largePhoto = (url) => url.replace(/(ebayimg\.com\/.*\/)s-l\d+\./, '$1s-l1600.').replace(/(cloudfront\.net\/posts\/.*\/)[sm]_/, '$1l_');
