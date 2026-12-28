// Everything marketplace-specific lives here, so a site change is a one-file fix.
// mode: 'api' = official connection, 'browser' = opt-in browser automation, 'assist' = you start and finish each step.

export const MARKETS = {
  ebay: {
    name: 'eBay', mode: 'api', hosts: ['ebay.com'], titleMax: 80,
    soldUrl: 'https://www.ebay.com/sh/ord',
    listUrl: 'https://www.ebay.com/sh/lst/active',
    newUrl: 'https://www.ebay.com/sl/sell',
    listing: /\/itm\/(?:[^/?#]+\/)?(\d{9,})/i,
    toUrl: (id) => `https://www.ebay.com/itm/${id}`,
  },
  poshmark: {
    name: 'Poshmark', mode: 'browser', hosts: ['poshmark.com'], titleMax: 80,
    soldUrl: 'https://poshmark.com/seller-hub/sales',
    listUrl: 'https://poshmark.com/closet',
    newUrl: 'https://poshmark.com/create-listing',
    editUrl: (id) => `https://poshmark.com/edit-listing/${id}`,
    listing: /\/(?:listing|edit-listing)\/(?:[^/?#]*-)?([0-9a-f]{24})/i,
    toUrl: (id) => `https://poshmark.com/listing/${id}`,
  },
  mercari: {
    name: 'Mercari', mode: 'browser', hosts: ['mercari.com'], titleMax: 80,
    soldUrl: 'https://www.mercari.com/mypage/listings/in_progress/',
    listUrl: 'https://www.mercari.com/mypage/listings/active/',
    newUrl: 'https://www.mercari.com/sell/',
    editUrl: (id) => `https://www.mercari.com/sell/edit/${id}/`,
    listing: /\/(?:item|edit)\/(m\d{6,})/i,
    toUrl: (id) => `https://www.mercari.com/us/item/${id}/`,
  },
  depop: {
    name: 'Depop', mode: 'browser', hosts: ['depop.com'], titleMax: 0, // no title field: the description leads
    soldUrl: 'https://www.depop.com/sellinghub/sold-items/',
    listUrl: 'https://www.depop.com/sellinghub/selling/active/',
    newUrl: 'https://www.depop.com/products/create/',
    editUrl: (id) => `https://www.depop.com/products/edit/${id}/`,
    listing: /\/products\/(?:edit\/)?(?!create\b)([a-z0-9_.-]{6,})/i,
    toUrl: (id) => `https://www.depop.com/products/${id}/`,
  },
  vinted: {
    name: 'Vinted', mode: 'assist', hosts: ['vinted.com'], titleMax: 100,
    soldUrl: 'https://www.vinted.com/my_orders?type=sold',
    signIn: 'https://www.vinted.com/member/login/select_type?ref_url=%2F', home: 'https://www.vinted.com/', // its other pages open the sign-up form instead
    listUrl: 'https://www.vinted.com/member/items',
    newUrl: 'https://www.vinted.com/items/new',
    editUrl: (id) => `https://www.vinted.com/items/${id}/edit`,
    listing: /\/items\/(\d{5,})/i,
    toUrl: (id) => `https://www.vinted.com/items/${id}`,
  },
  facebook: {
    name: 'Facebook Marketplace', mode: 'assist', hosts: ['facebook.com'], titleMax: 100,
    soldUrl: 'https://www.facebook.com/marketplace/you/selling',
    listUrl: 'https://www.facebook.com/marketplace/you/selling',
    newUrl: 'https://www.facebook.com/marketplace/create/item',
    listing: /\/marketplace\/item\/(\d{6,})/i,
    toUrl: (id) => `https://www.facebook.com/marketplace/item/${id}/`,
    needsSoldLabel: true, // this page mixes active and sold listings
  },
};

export const MARKET_IDS = Object.keys(MARKETS);
export const WATCHABLE = MARKET_IDS;

const ALIASES = { fb: 'facebook', 'facebook marketplace': 'facebook', posh: 'poshmark', merc: 'mercari' };

export function marketFromName(name) {
  const key = String(name || '').trim().toLowerCase();
  return Object.hasOwn(MARKETS, key) ? key : ALIASES[key] || null;
}

function parse(url) {
  try { return new URL(url); } catch { return null; }
}

export function marketFromUrl(url) {
  const u = parse(url);
  if (!u || u.protocol !== 'https:') return null;
  return MARKET_IDS.find((id) =>
    MARKETS[id].hosts.some((h) => u.hostname === h || u.hostname.endsWith('.' + h))) || null;
}

export function listingId(mp, url) {
  const m = MARKETS[mp] && String(url).match(MARKETS[mp].listing);
  return m ? m[1].toLowerCase() : null;
}

export const listingUrl = (mp, id) => (MARKETS[mp] && id ? MARKETS[mp].toUrl(id) : null);

const cleanPath = (p) => p.replace(/\/+$/, '').toLowerCase();

// True when `url` is the page we meant to open (or a sub-page of it).
export function isPage(url, target) {
  const a = parse(url), b = parse(target);
  if (!a || !b) return false;
  const host = (h) => h.replace(/^www\./, '');
  if (host(a.hostname) !== host(b.hostname)) return false;
  const pa = cleanPath(a.pathname), pb = cleanPath(b.pathname);
  return pa === pb || pa.startsWith(pb + '/');
}
