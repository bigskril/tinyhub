// Talks to your own sync server. Data is encrypted here before it leaves and decrypted after it arrives.
const bytes = (t) => new TextEncoder().encode(t);
const hash = async (t) => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes(t)));
function toB64(u) { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); }
const fromB64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));

export class SyncError extends Error {
  constructor(message, { offline = false, status = 0 } = {}) { super(message); this.offline = offline; this.status = status; }
}

// ---------- The code your devices share ----------

export const newKey = () => toB64(crypto.getRandomValues(new Uint8Array(32))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
/** The server gets a token made from the key. The key itself can't be worked back from it. */
export async function keysFor(url, key) {
  const token = [...await hash(`tinyhub-token|${key}`)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return { url, token, aes: await crypto.subtle.importKey('raw', await hash(`tinyhub-data|${key}`), 'AES-GCM', false, ['encrypt', 'decrypt']) };
}
export function cleanUrl(text) {
  let u; try { u = new URL(/^https?:/i.test(text.trim()) ? text.trim() : `https://${text.trim()}`); } catch { /* Reported below. */ }
  if (u?.protocol !== 'https:' || !u.hostname.includes('.')) throw new Error('Enter the server address, like https://tinyhub-sync.your-name.workers.dev.');
  return u.origin;
}
export const makeCode = (url, key) => `${url}#${key}`;
export function readCode(text) {
  const [url, key = ''] = text.trim().split('#');
  if (!/^[\w-]{43}$/.test(key)) throw new Error('That isn’t a full sync code. Copy it again on your other device.');
  return { url: cleanUrl(url), key };
}

let last = {};
export async function config() {
  const { syncUrl, syncKey } = (await chrome.storage.local.get('secrets')).secrets || {};
  if (!syncUrl || !syncKey) return null;
  if (last.url !== syncUrl || last.key !== syncKey) last = { url: syncUrl, key: syncKey, made: keysFor(syncUrl, syncKey) };
  return last.made;
}

// ---------- Encryption ----------

// The name is sealed in too, so one stored row can't be passed off as another.
export async function seal(cfg, data, name) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: bytes(name) }, cfg.aes, data));
  const out = new Uint8Array(12 + body.length); out.set(iv); out.set(body, 12);
  return out;
}
export async function open(cfg, data, name) {
  try { return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.subarray(0, 12), additionalData: bytes(name) }, cfg.aes, data.subarray(12))); }
  catch { throw new SyncError('The synced data could not be unlocked with this sync code.', { status: 401 }); }
}
export const sealText = async (cfg, text, name) => toB64(await seal(cfg, bytes(text), name));
export const openText = async (cfg, text, name) => new TextDecoder().decode(await open(cfg, fromB64(text), name));

// ---------- Requests ----------

async function call(cfg, method, path, body) {
  let res;
  try { res = await fetch(cfg.url + path, { method, body, cache: 'no-store', headers: { authorization: `Bearer ${cfg.token}` }, signal: AbortSignal.timeout(60000) }); }
  catch { throw new SyncError('Could not reach the sync server.', { offline: true }); }
  if (res.ok) return res;
  const { error = '' } = await res.json().catch(() => ({}));
  throw new SyncError(res.status === 401 ? 'The sync server doesn’t accept this code. Copy the server file again, or the sync code from your other device.'
    : error === 'no database' ? 'The sync server has no database yet. Add the DB binding in Cloudflare.'
    : `The sync server reported a problem (${error || res.status}).`, { status: res.status, offline: res.status >= 500 && res.status !== 501 });
}
export async function readRows(cfg, since) {
  const r = await (await call(cfg, 'GET', `/rows?since=${since}`)).json().catch(() => null);
  if (!Array.isArray(r?.rows)) throw new SyncError('That address isn’t a TinyHub sync server.', { status: 404 });
  return r;
}
export const saveRows = async (cfg, rows) => (await (await call(cfg, 'POST', '/rows', JSON.stringify(rows))).json()).saved;

export async function photoList(cfg) {
  const ids = [];
  for (let cursor = ''; cursor != null;) { const r = await (await call(cfg, 'GET', `/photos?cursor=${encodeURIComponent(cursor)}`)).json(); ids.push(...r.ids); cursor = r.cursor; }
  return ids;
}
const photoPath = (id) => `/photo/${encodeURIComponent(id)}`;
export const sendPhoto = async (cfg, id, blob) => { await call(cfg, 'PUT', photoPath(id), await seal(cfg, new Uint8Array(await blob.arrayBuffer()), photoPath(id))); };
export const removePhoto = (cfg, id) => call(cfg, 'DELETE', photoPath(id));

/** A photo another device added. Undefined when sync is off, the photo isn't there, or there is no connection. */
const missed = new Map();
export async function fetchPhoto(id) {
  const cfg = await config();
  if (!cfg || Date.now() - (missed.get(id) || 0) < 60000) return undefined;
  try {
    const data = await open(cfg, new Uint8Array(await (await call(cfg, 'GET', photoPath(id))).arrayBuffer()), photoPath(id));
    return new Blob([data], { type: data[0] === 0x89 ? 'image/png' : 'image/jpeg' });
  } catch { missed.set(id, Date.now()); return undefined; }
}
