// Reads your inventory through Nifty's official connection (docs.nifty.ai, "Connect via MCP"). Only the background worker uses this.
import { secrets } from './ebay.js';

const SERVER = 'https://api.nifty.ai/api/mcp';
const AUTH = 'https://api.nifty.ai/api/auth/oauth2';
const SCOPE = 'mcp:read offline_access';
// Flow State never changes anything in Nifty, so nothing else can be called.
const READS = new Set(['search_inventory', 'get_inventory_item', 'search_orders', 'get_item_images', 'search_categories', 'get_category_attributes']);

export class NiftyError extends Error {
  constructor(message, { signin = false } = {}) { super(message); this.signin = signin; }
}

export const connected = async () => !!(await secrets.get()).niftyRefresh;

async function post(url, headers, body) {
  try { return await fetch(url, { method: 'POST', headers, body, credentials: 'omit', signal: AbortSignal.timeout(45000) }); }
  catch { throw new NiftyError('Could not reach Nifty.'); }
}

// ---------- Signing in ----------

const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = () => b64(crypto.getRandomValues(new Uint8Array(32)));

async function register(redirect) {
  const res = await post(`${AUTH}/register`, { 'content-type': 'application/json' }, JSON.stringify({
    client_name: 'TinyHub', redirect_uris: [redirect], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none', scope: SCOPE,
  }));
  const r = await res.json().catch(() => ({}));
  if (!r.client_id) throw new NiftyError(`Nifty would not set up the connection: ${r.error_description || r.message || r.error || res.status}`);
  return r.client_id;
}

async function grant(params) {
  const res = await post(`${AUTH}/token`, { 'content-type': 'application/x-www-form-urlencoded' }, new URLSearchParams({ ...params, resource: SERVER }));
  const t = await res.json().catch(() => ({}));
  if (!res.ok || !t.access_token) {
    // Only a clear refusal means signing in again. Anything else may pass by itself.
    const refused = res.status === 401 || ['invalid_grant', 'invalid_client'].includes(t.error);
    throw new NiftyError(refused ? 'Nifty needs you to connect again in Settings.' : `Nifty sign-in failed: ${t.error_description || t.message || t.error || res.status}`, { signin: refused });
  }
  return t;
}
async function tokens(params) {
  const t = await grant(params);
  await secrets.set({ niftyAccess: t.access_token, niftyUntil: Date.now() + (t.expires_in || 3600) * 1000, ...(t.refresh_token && { niftyRefresh: t.refresh_token }) });
  return t;
}

/** One sign-in at Nifty. Nothing is saved here: the PC and the server each need their own, because renewing one replaces it. */
export async function signIn() {
  const redirect = chrome.identity.getRedirectURL('nifty');
  const client = await register(redirect), state = random(), verifier = random();
  const challenge = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const url = `${AUTH}/authorize?${new URLSearchParams({ response_type: 'code', client_id: client, redirect_uri: redirect, scope: SCOPE, state, code_challenge: challenge, code_challenge_method: 'S256', resource: SERVER })}`;
  const back = new URL(await chrome.identity.launchWebAuthFlow({ url, interactive: true }));
  if (back.searchParams.get('state') !== state) throw new Error('The Nifty sign-in did not match this request. Try again.');
  const code = back.searchParams.get('code');
  if (!code) throw new Error(`Nifty did not grant access. ${back.searchParams.get('error_description') || ''}`.trim());
  const t = await grant({ grant_type: 'authorization_code', code, redirect_uri: redirect, client_id: client, code_verifier: verifier });
  if (!t.refresh_token) throw new Error('Nifty did not allow a lasting connection. Try connecting again.');
  return { client, ...t };
}
export async function connect() {
  const t = await signIn();
  await secrets.set({ niftyClient: t.client, niftyRefresh: t.refresh_token, niftyAccess: t.access_token, niftyUntil: Date.now() + (t.expires_in || 3600) * 1000 });
  session = null;
}

export async function disconnect() {
  const s = await secrets.get();
  if (s.niftyRefresh) await post(`${AUTH}/revoke`, { 'content-type': 'application/x-www-form-urlencoded' }, new URLSearchParams({ token: s.niftyRefresh, token_type_hint: 'refresh_token', client_id: s.niftyClient || '' })).catch(() => {});
  await secrets.set({ niftyRefresh: '', niftyAccess: '', niftyUntil: 0, niftyClient: '' });
  session = null;
}

// One renewal at a time: each renewal replaces the last key, so two at once would cut the connection.
let renewing = null;
async function access(old) {
  const s = await secrets.get();
  if (!s.niftyRefresh) throw new NiftyError('Connect Nifty in Settings first.', { signin: true });
  if (s.niftyAccess && s.niftyAccess !== old && s.niftyUntil > Date.now() + 60000) return s.niftyAccess;
  renewing ||= tokens({ grant_type: 'refresh_token', refresh_token: s.niftyRefresh, client_id: s.niftyClient }).finally(() => { renewing = null; });
  return (await renewing).access_token;
}

// ---------- Asking ----------

let session = null, count = 0;

// Replies come as plain JSON or as an event stream.
export function readReply(text, id) {
  const parts = /^\s*[{[]/.test(text) ? [text] : text.split(/\r?\n\r?\n/).map((e) => e.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('\n')).filter(Boolean);
  for (const p of parts) { try { const m = [].concat(JSON.parse(p)).find((x) => x.id === id); if (m) return m; } catch { /* Not a message. */ } }
  return null;
}

async function rpc(method, params, { notify = false, fresh = false } = {}) {
  const id = notify ? undefined : ++count;
  const go = async (key) => post(SERVER, {
    authorization: `Bearer ${key}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream',
    ...(session?.id && !fresh && { 'mcp-session-id': session.id }), ...(session?.version && !fresh && { 'mcp-protocol-version': session.version }),
  }, JSON.stringify({ jsonrpc: '2.0', id, method, params }));
  let key = await access(), res = await go(key);
  if (res.status === 401) { key = await access(key); res = await go(key); }
  if (res.status === 401) throw new NiftyError('Nifty needs you to connect again in Settings.', { signin: true });
  if (res.status === 403) throw new NiftyError('Nifty refused access. Check that your Nifty plan includes the assistant connection.');
  if (res.status === 429) throw new NiftyError('Nifty asked Flow State to slow down.');
  if (res.status === 404 && session?.id && !fresh) { session = null; throw new NiftyError('Nifty ended the session.'); }
  if (!res.ok) throw new NiftyError(`Nifty returned an error (${res.status}).`);
  if (notify) return null;
  const reply = readReply(await res.text(), id);
  if (!reply) throw new NiftyError('Nifty sent a reply Flow State could not read.');
  if (reply.error) throw new NiftyError(`Nifty said: ${reply.error.message}`);
  return { result: reply.result, sessionId: res.headers.get('mcp-session-id') };
}

let opening = null;
const open = () => (opening ||= (async () => {
  const { result, sessionId } = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'TinyHub', version: '1' } }, { fresh: true });
  session = { id: sessionId, version: result.protocolVersion };
  await rpc('notifications/initialized', undefined, { notify: true });
})().finally(() => { opening = null; }));

export async function ask(name, args) {
  if (!READS.has(name)) throw new Error('Flow State only reads from Nifty.');
  for (let again = false; ; again = true) {
    if (!session) await open();
    try {
      const { result } = await rpc('tools/call', { name, arguments: args });
      const text = (result.content || []).filter((c) => c.type === 'text').map((c) => c.text);
      if (result.isError) throw new NiftyError(`Nifty said: ${text.join(' ').slice(0, 200)}`);
      if (result.structuredContent) return result.structuredContent;
      for (const t of text) { try { return JSON.parse(t); } catch { /* A note beside the data. */ } }
      throw new NiftyError('Nifty sent a reply Flow State could not read.');
    } catch (e) { if (session || again) throw e; } // the session ended: open a new one, once
  }
}

// Everything in Nifty, 25 at a time. Items can shift between pages, so they are kept by id.
export async function allItems() {
  const items = new Map();
  let total = 0;
  for (let page = 0; page < 400; page++) {
    const r = await ask('search_inventory', { filterType: 'all', sort: 'created_at', sortOrder: 'asc', limit: 25, page });
    if (!Array.isArray(r.results)) throw new NiftyError('Nifty’s item list looks different than expected.');
    total = r.total ?? 0;
    for (const i of r.results) items.set(i.id, i);
    if (!r.results.length || (page + 1) * 25 >= total) break;
  }
  return { rows: [...items.values()], complete: items.size >= total };
}

export const SOLD_PAGE = 10;
export async function latestSold(page = 0) {
  const r = await ask('search_inventory', { filterType: 'sold', sort: 'sale_detected_at', sortOrder: 'desc', limit: SOLD_PAGE, page });
  if (!Array.isArray(r.results)) throw new NiftyError('Nifty’s sold list looks different than expected.');
  return r.results;
}
export const details = async (id) => (await ask('get_inventory_item', { inventoryItemId: id, includeListingAttributes: true })).item;
// Each marketplace's own category names, and what it asks for in one of them.
const NAMES = { poshmark: 'Poshmark', mercari: 'Mercari', depop: 'Depop', facebook: 'Facebook' };
export async function categories(mp, query) {
  if (!NAMES[mp]) return [];
  return ((await ask('search_categories', { marketplace: NAMES[mp], query })).categories || []).map((c) => ({ id: c.id, path: [...(c.namePath || []), c.name].join(' > ') }));
}
export async function categoryFields(mp, categoryId) {
  if (!NAMES[mp] || !categoryId) return {};
  const { attributes = [] } = await ask('get_category_attributes', { marketplace: NAMES[mp], categoryId });
  return Object.fromEntries(attributes.map((a) => [a.name, { need: !!a.required && !a.availableWhen, options: [...new Set((a.members || []).map((m) => m.name?.replace(/^I'll/, 'I’ll')).filter(Boolean))] }]));
}
// Where Nifty keeps photos: its own storage, or the marketplace the item is on. The manifest allows the same sites.
const PHOTO_SITES = /^(i\.ebayimg\.com|media-photos\.depop\.com|di2ponv0v5otw\.cloudfront\.net|[\w-]+\.mercdn\.net|[\w.-]+\.vinted\.net|autoposher\.s3\.us-east-2\.amazonaws\.com)$/;
export async function photoLinks(id, max) {
  const out = [];
  for (let total = 1; out.length < Math.min(total, max);) {
    const r = await ask('get_item_images', { inventoryItemId: id, linksOnly: true, maxImages: Math.min(4, max - out.length), offset: out.length });
    if (!Array.isArray(r.images)) throw new NiftyError('Nifty’s photo list looks different than expected.');
    if (!r.images.length) break;
    total = r.totalPictures ?? out.length + r.images.length;
    out.push(...r.images);
  }
  return out;
}
export async function getImage(url) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !PHOTO_SITES.test(u.hostname)) throw new NiftyError(`Photos on ${u.hostname} can’t be copied yet.`);
  let res;
  try { res = await fetch(u, { credentials: 'omit', signal: AbortSignal.timeout(45000) }); }
  catch { throw new NiftyError(`The browser could not open photos on ${u.hostname}.`); }
  if (!res.ok) throw new NiftyError(`${u.hostname} refused a photo (${res.status}).`);
  return res.blob();
}
export const latestOrders = async () => (await ask('search_orders', { limit: 50, sort: 'sold_at', sortOrder: 'desc' })).orders || [];
