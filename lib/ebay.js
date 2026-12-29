// eBay through its official seller APIs, using your own developer keys.
import { getPhoto } from './photos.js';
import { priceFor } from './catalog.js';

const API = 'https://api.ebay.com';
const MEDIA = 'https://apim.ebay.com/commerce/media/v1_beta';
const INV = '/sell/inventory/v1';
const SCOPES = ['', '/sell.inventory', '/sell.account.readonly', '/sell.fulfillment.readonly'].map((s) => `https://api.ebay.com/oauth/api_scope${s}`).join(' ');
const US = 'EBAY_US';

export class EbayError extends Error {
  constructor(message, { retry = false, status = 0 } = {}) { super(message); this.retry = retry; this.status = status; }
}

// Keys stay in this browser profile and are never included in backups.
export const secrets = {
  get: async () => (await chrome.storage.local.get('secrets')).secrets || {},
  set: async (patch) => { const now = await secrets.get(); await chrome.storage.local.set({ secrets: { ...now, ...patch } }); },
};

export const connected = async () => !!(await secrets.get()).ebayRefresh;

async function tokenRequest(s, params) {
  const res = await fetch(`${API}/identity/v1/oauth2/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: `Basic ${btoa(`${s.ebayId}:${s.ebaySecret}`)}` },
    body: new URLSearchParams(params),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new EbayError(res.status >= 500 ? 'eBay sign-in is unavailable right now.'
      : `eBay sign-in failed: ${body.error_description || body.error || res.status}. Connect eBay again in Settings.`, { retry: res.status >= 500, status: res.status });
  }
  return body;
}

export async function connect() {
  const s = await secrets.get();
  if (!s.ebayId || !s.ebaySecret || !s.ebayRuName) throw new Error('Save your eBay App ID, Cert ID and RuName first.');
  const state = crypto.randomUUID();
  const url = `https://auth.ebay.com/oauth2/authorize?${new URLSearchParams({ client_id: s.ebayId, redirect_uri: s.ebayRuName, response_type: 'code', scope: SCOPES, state })}`;
  const back = new URL(await chrome.identity.launchWebAuthFlow({ url, interactive: true }));
  if (back.searchParams.get('state') !== state) throw new Error('The eBay sign-in did not match this request. Try again.');
  const code = back.searchParams.get('code');
  if (!code) throw new Error('eBay did not grant access.');
  const t = await tokenRequest(s, { grant_type: 'authorization_code', code, redirect_uri: s.ebayRuName });
  await secrets.set({ ebayRefresh: t.refresh_token, ebayAccess: t.access_token, ebayUntil: Date.now() + t.expires_in * 1000 });
}

export const disconnect = () => secrets.set({ ebayRefresh: '', ebayAccess: '', ebayUntil: 0 });

async function token() {
  const s = await secrets.get();
  if (!s.ebayRefresh) throw new EbayError('Connect eBay in Settings first.');
  if (s.ebayAccess && s.ebayUntil > Date.now() + 60000) return s.ebayAccess;
  const t = await tokenRequest(s, { grant_type: 'refresh_token', refresh_token: s.ebayRefresh, scope: SCOPES });
  await secrets.set({ ebayAccess: t.access_token, ebayUntil: Date.now() + t.expires_in * 1000 });
  return t.access_token;
}

async function call(method, url, body, headers = {}) {
  const form = body instanceof FormData;
  let res;
  try {
    res = await fetch(url.startsWith('http') ? url : API + url, {
      method,
      headers: {
        authorization: `Bearer ${await token()}`, accept: 'application/json', 'accept-language': 'en-US',
        ...(body && !form ? { 'content-type': 'application/json', 'content-language': 'en-US' } : {}), ...headers,
      },
      body: body && (form ? body : JSON.stringify(body)),
    });
  } catch (e) {
    if (e instanceof EbayError) throw e;
    throw new EbayError('Could not reach eBay.', { retry: true });
  }
  const text = await res.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { /* An error page, handled by the status below. */ }
  if (!res.ok) {
    const e = data.errors?.[0];
    throw new EbayError(`eBay said: ${e?.longMessage || e?.message || `error ${res.status}`}`, { retry: res.status >= 500 || res.status === 429, status: res.status });
  }
  return { data, res };
}

// ---------- Set-up help ----------

export async function account() {
  const get = async (kind, key) => (await call('GET', `/sell/account/v1/${kind}?marketplace_id=${US}`)).data[key] || [];
  const [ship, pay, ret, loc] = await Promise.all([
    get('fulfillment_policy', 'fulfillmentPolicies'), get('payment_policy', 'paymentPolicies'), get('return_policy', 'returnPolicies'),
    call('GET', `${INV}/location?limit=100`).then((r) => r.data.locations || []),
  ]);
  return {
    ship: ship.map((p) => ({ id: p.fulfillmentPolicyId, name: p.name })),
    pay: pay.map((p) => ({ id: p.paymentPolicyId, name: p.name })),
    ret: ret.map((p) => ({ id: p.returnPolicyId, name: p.name })),
    loc: loc.map((l) => ({ id: l.merchantLocationKey, name: l.name || l.merchantLocationKey })),
  };
}

export async function addLocation(postalCode) {
  if (!/^\d{5}$/.test(postalCode)) throw new Error('Enter a 5-digit ZIP code.');
  await call('POST', `${INV}/location/rackhand-home`, {
    location: { address: { postalCode, country: 'US' } }, name: 'Home', merchantLocationStatus: 'ENABLED', locationTypes: ['WAREHOUSE'],
  });
}

export async function suggestCategories(q) {
  const { data } = await call('GET', `/commerce/taxonomy/v1/category_tree/0/get_category_suggestions?q=${encodeURIComponent(q)}`);
  return (data.categorySuggestions || []).slice(0, 8).map((c) => ({
    id: c.category.categoryId,
    name: [...(c.categoryTreeNodeAncestors || [])].reverse().map((a) => a.categoryName).concat(c.category.categoryName).join(' > '),
  }));
}

export async function requiredAspects(categoryId) {
  const { data } = await call('GET', `/commerce/taxonomy/v1/category_tree/0/get_item_aspects_for_category?category_id=${encodeURIComponent(categoryId)}`);
  return (data.aspects || []).filter((a) => a.aspectConstraint?.aspectRequired)
    .map((a) => ({ name: a.localizedAspectName, values: (a.aspectValues || []).slice(0, 200).map((v) => v.localizedValue) }));
}

// ---------- Listings ----------

const CONDITION = {
  'New with tags': 'NEW', 'New without tags': 'NEW_OTHER', 'Like new': 'PRE_OWNED_EXCELLENT',
  Good: 'USED_EXCELLENT', Fair: 'PRE_OWNED_FAIR', Poor: 'PRE_OWNED_FAIR',
};

export const ebaySku = (item) => `${(item.sku || 'RH').replace(/[^\w-]/g, '').slice(0, 35) || 'RH'}-${item.id.slice(0, 8)}`;
const escapeHtml = (t) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

export function buildListing(state, item, imageUrls) {
  const cfg = state.settings.ebay || {};
  if (!cfg.ship || !cfg.pay || !cfg.ret || !cfg.loc) throw new EbayError('Choose your eBay shipping, payment, return and location defaults in Settings.');
  const aspects = { Brand: item.d.brand || 'Unbranded', ...(item.d.size && { Size: item.d.size }), ...(item.d.color && { Color: item.d.color }), ...item.d.aspects };
  const html = escapeHtml(item.d.description).replace(/\r?\n/g, '<br>');
  return {
    product: {
      availability: { shipToLocationAvailability: { quantity: item.qty } },
      condition: CONDITION[item.d.condition],
      product: { title: item.title, description: html, imageUrls, aspects: Object.fromEntries(Object.entries(aspects).map(([k, v]) => [k, [v]])) },
      ...(item.d.weightOz ? { packageWeightAndSize: { weight: { value: item.d.weightOz, unit: 'OUNCE' } } } : {}),
    },
    offer: {
      sku: ebaySku(item), marketplaceId: US, format: 'FIXED_PRICE', listingDuration: 'GTC', availableQuantity: item.qty,
      categoryId: item.d.ebayCategory, listingDescription: html, merchantLocationKey: cfg.loc,
      listingPolicies: { fulfillmentPolicyId: cfg.ship, paymentPolicyId: cfg.pay, returnPolicyId: cfg.ret },
      pricingSummary: { price: { currency: 'USD', value: priceFor(state, item, 'ebay').toFixed(2) } },
    },
  };
}

async function upload(photoId) {
  const blob = await getPhoto(photoId);
  if (!blob) throw new EbayError('One of this item’s photos is missing.');
  const form = new FormData();
  form.append('image', blob, 'photo.jpg');
  const { data, res } = await call('POST', `${MEDIA}/image/create_image_from_file`, form);
  if (data.imageUrl) return data.imageUrl;
  const where = res.headers.get('location');
  if (!where?.startsWith(MEDIA)) throw new EbayError('eBay did not return the uploaded photo.');
  return (await call('GET', where)).data.imageUrl;
}

async function findOffer(sku) {
  try { return (await call('GET', `${INV}/offer?sku=${encodeURIComponent(sku)}&marketplace_id=${US}`)).data.offers?.[0]; }
  catch (e) { if (e.status === 404) return null; throw e; }
}

// Creates or updates the listing. Safe to repeat: it reuses the same SKU and offer.
export async function publish(state, item) {
  buildListing(state, item, []); // check the settings before uploading anything
  const urls = [];
  for (const id of item.d.photos.slice(0, 24)) urls.push(await upload(id));
  const { product, offer } = buildListing(state, item, urls);
  await call('PUT', `${INV}/inventory_item/${encodeURIComponent(offer.sku)}`, product);
  let existing = await findOffer(offer.sku);
  if (existing) await call('PUT', `${INV}/offer/${existing.offerId}`, offer);
  else existing = (await call('POST', `${INV}/offer`, offer)).data;
  if (existing.status === 'PUBLISHED' && existing.listing?.listingId) return existing.listing.listingId;
  return (await call('POST', `${INV}/offer/${existing.offerId}/publish`)).data.listingId;
}

const tag = (xml, name) => xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`))?.[1] || '';
const unescapeXml = (t) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&amp;/g, '&');

async function trading(name, inner) {
  let res;
  const access = await token();
  try {
    res = await fetch(`${API}/ws/api.dll`, {
      method: 'POST',
      headers: { 'content-type': 'text/xml', 'x-ebay-api-call-name': name, 'x-ebay-api-siteid': '0', 'x-ebay-api-compatibility-level': '1451', 'x-ebay-api-iaf-token': access },
      body: `<?xml version="1.0" encoding="utf-8"?><${name}Request xmlns="urn:ebay:apis:eBLBaseComponents">${inner}</${name}Request>`,
    });
  } catch { throw new EbayError('Could not reach eBay.', { retry: true }); }
  const xml = await res.text();
  if (!res.ok || /<Ack>Failure<\/Ack>/.test(xml)) {
    const code = tag(xml, 'ErrorCode');
    if (name === 'EndFixedPriceItem' && code === '1047') return xml; // already ended
    throw new EbayError(`eBay said: ${unescapeXml(tag(xml, 'LongMessage')) || `error ${res.status}`}`, { retry: res.status >= 500, status: res.status });
  }
  return xml;
}

export async function end(item) {
  const offer = await findOffer(ebaySku(item));
  if (offer?.status === 'PUBLISHED') { await call('POST', `${INV}/offer/${offer.offerId}/withdraw`); return; }
  const id = item.links.ebay?.id;
  if (!id) { if (offer) return; throw new EbayError('There is no eBay link saved for this item. Import your eBay listings first.'); }
  // Listings made outside Flow State. eBay retires this call on June 30, 2027.
  await trading('EndFixedPriceItem', `<ItemID>${id.replace(/\D/g, '')}</ItemID><EndingReason>NotAvailable</EndingReason>`);
}

export function parseActive(xml) {
  return [...tag(xml, 'ActiveList').matchAll(/<Item>([\s\S]*?)<\/Item>/g)].map(([, x]) => ({
    id: tag(x, 'ItemID'), title: unescapeXml(tag(x, 'Title')), sku: unescapeXml(tag(x, 'SKU')),
    price: Number(tag(x, 'CurrentPrice')) || null, qty: Number(tag(x, 'QuantityAvailable') || tag(x, 'Quantity')) || 1,
  })).filter((i) => i.id && i.title);
}

export async function activeListings() {
  const all = [];
  for (let page = 1; page <= 50; page++) {
    const xml = await trading('GetMyeBaySelling', `<ActiveList><Include>true</Include><Pagination><EntriesPerPage>200</EntriesPerPage><PageNumber>${page}</PageNumber></Pagination></ActiveList><DetailLevel>ReturnAll</DetailLevel>`);
    all.push(...parseActive(xml));
    if (page >= Number(tag(tag(xml, 'ActiveList'), 'TotalNumberOfPages') || 1)) break;
  }
  return all;
}

// ---------- Orders and offers ----------

export async function orders(sinceMs) {
  const all = [];
  for (let offset = 0; offset < 2000; offset += 200) {
    const filter = encodeURIComponent(`creationdate:[${new Date(sinceMs).toISOString()}..]`);
    const { data } = await call('GET', `/sell/fulfillment/v1/order?limit=200&offset=${offset}&filter=${filter}`);
    all.push(...(data.orders || []));
    if (!data.next) break;
  }
  return all;
}

// Presents orders in the same shape as a page read, so one matcher handles every marketplace.
export function orderRows(list) {
  const rows = [];
  for (const o of list) {
    const cancelled = /CANCELED/.test(o.cancelStatus?.cancelState || '');
    const total = (o.lineItems || []).reduce((n, l) => n + Number(l.lineItemCost?.value || 0), 0);
    for (const l of o.lineItems || []) {
      const qty = l.quantity || 1, cost = Number(l.lineItemCost?.value || 0);
      const share = total ? cost / total : 0;
      for (let u = 1; u <= qty; u++) {
        rows.push({
          texts: [l.title || '', l.sku ? `SKU: ${l.sku}` : '', o.orderFulfillmentStatus === 'FULFILLED' ? 'Shipped' : ''].filter(Boolean),
          hrefs: [`https://www.ebay.com/itm/${l.legacyItemId}`, `https://www.ebay.com/mesh/ord/details?orderid=${o.orderId}${u > 1 ? `-u${u}` : ''}`],
          context: cancelled ? 'Cancelled' : '',
          money: { price: Math.round((cost / qty) * 100) / 100, fee: Math.round((Number(o.totalMarketplaceFee?.value || 0) * share / qty) * 100) / 100 },
        });
      }
    }
  }
  return rows;
}

/** Offers from buyers that wait for your answer. */
export function parseOffers(xml) {
  return [...xml.matchAll(/<ItemBestOffers>([\s\S]*?)<\/ItemBestOffers>/g)].flatMap(([, x]) => {
    if (tag(x, 'Role') === 'Buyer') return []; // offers you made on someone else's listing
    const item = tag(x, 'Item'), listing = { itemId: tag(item, 'ItemID'), title: unescapeXml(tag(item, 'Title')), price: Number(tag(item, 'BuyItNowPrice')) || null };
    return [...x.matchAll(/<BestOffer>([\s\S]*?)<\/BestOffer>/g)].map(([, o]) => o.replace(/<Buyer>[\s\S]*?<\/Buyer>/g, ''))
      .filter((o) => /^(Pending|Active)$/.test(tag(o, 'Status')) && /^Buyer/.test(tag(o, 'BestOfferCodeType')) && /<Price currencyID="USD">/.test(o))
      .map((o) => ({ ...listing, id: tag(o, 'BestOfferID'), offer: Number(tag(o, 'Price')), qty: Number(tag(o, 'Quantity')) || 1 }));
  }).filter((o) => o.itemId && o.id);
}
// shortcut: reads the first 200 waiting offers, add pages if anyone ever has more.
export const waitingOffers = async () => parseOffers(await trading('GetBestOffers', '<BestOfferStatus>Active</BestOfferStatus><DetailLevel>ReturnAll</DetailLevel><Pagination><EntriesPerPage>200</EntriesPerPage><PageNumber>1</PageNumber></Pagination>'));
export async function acceptOffer(o) {
  const xml = await trading('RespondToBestOffer', `<ItemID>${o.itemId}</ItemID><BestOfferID>${o.id}</BestOfferID><Action>Accept</Action>`);
  if (tag(xml, 'CallStatus') === 'Failure') throw new EbayError('eBay did not accept it.');
}

export async function eligibleForOffers() {
  const { data } = await call('GET', '/sell/negotiation/v1/find_eligible_items?limit=200', null, { 'x-ebay-c-marketplace-id': US });
  return (data.eligibleItems || []).map((i) => i.listingId);
}

export const sendOffer = (listingId, percent) => call('POST', '/sell/negotiation/v1/send_offer_to_interested_buyers', {
  allowCounterOffer: false, offeredItems: [{ listingId, quantity: 1, discountPercentage: String(percent) }],
}, { 'x-ebay-c-marketplace-id': US });
