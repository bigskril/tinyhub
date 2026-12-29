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
/** Your own server gets a token made from the key; the key itself can't be worked back from it. The shared server knows you by your account's code. */
export async function keysFor(url, key, aiCode = '') {
  const token = url && aiCode.startsWith(`${url}#`) ? aiCode.slice(url.length + 1) : [...await hash(`tinyhub-token|${key}`)].map((b) => b.toString(16).padStart(2, '0')).join('');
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
  const { syncUrl, syncKey, aiCode = '' } = (await chrome.storage.local.get('secrets')).secrets || {};
  if (!syncUrl || !syncKey) return null;
  if (last.url !== syncUrl || last.key !== syncKey || last.aiCode !== aiCode) last = { url: syncUrl, key: syncKey, aiCode, made: keysFor(syncUrl, syncKey, aiCode) };
  return last.made;
}

// ---------- Connecting another device with a short code ----------

const LETTERS = 'ABCDEFGHJKMNPQRSTVWXYZ23456789'; // none that look alike
export const cleanPair = (text) => text.toUpperCase().replace(/^.*#CONNECT=/, '').replace(/[^A-Z0-9]/g, '');
// Slow on purpose: the code is short, and both the name it is stored under and its lock come from it.
async function pairKeys(code) {
  if (code.length !== 8 || [...code].some((c) => !LETTERS.includes(c))) throw new Error('A code has 8 letters and numbers, like K7QM-4XPD.');
  const raw = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes('tinyhub-pair'), iterations: 600000 }, await crypto.subtle.importKey('raw', bytes(code), 'PBKDF2', false, ['deriveBits']), 512));
  return { id: [...raw.subarray(0, 32)].map((b) => b.toString(16).padStart(2, '0')).join(''), aes: await crypto.subtle.importKey('raw', raw.subarray(32), 'AES-GCM', false, ['encrypt', 'decrypt']) };
}
/** One request to the server that holds people's accounts. */
export async function account(server, method, path, token, body) {
  let res; try { res = await fetch(server + path, { method, cache: 'no-store', headers: { ...(token && { authorization: `Bearer ${token}` }), 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) }); } catch { throw new SyncError('Could not reach Flow State’s server. Check your connection and try again.', { offline: true }); }
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new SyncError(out.error?.message === 'Not found.' ? 'Flow State’s server needs its newest file before this works. Tell whoever shared Flow State with you.' : out.error?.message || 'Flow State’s server had a problem. Try again later.', { status: res.status });
  return out;
}
export async function leavePair(server, token, what) {
  const code = Array.from({ length: 8 }, () => { let n; do n = crypto.getRandomValues(new Uint8Array(1))[0]; while (n >= 240); return LETTERS[n % 30]; }).join(''), k = await pairKeys(code);
  await account(server, 'POST', '/pair', token, { id: k.id, data: await sealText(k, JSON.stringify(what), 'pair') });
  return code;
}
export async function takePair(server, text) {
  const k = await pairKeys(cleanPair(text));
  return JSON.parse(await openText(k, (await account(server, 'POST', '/pair/take', '', { id: k.id })).data, 'pair'));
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
  const { error: said = '' } = await res.json().catch(() => ({})), error = said?.message || said;
  throw new SyncError(res.status < 500 && said?.message ? said.message : error === 'full' ? 'Your sync space is full. Everything is still on this device.'
    : res.status === 401 ? 'The sync server doesn’t accept this code. Copy the server file again, or the sync code from your other device.'
    : error === 'no database' ? 'The sync server has no database yet. Add the DB binding in Cloudflare.'
    : `The sync server reported a problem (${error || res.status}).`, { status: res.status, offline: res.status >= 500 && res.status !== 501 });
}
export async function readRows(cfg, since) {
  const r = await (await call(cfg, 'GET', `/rows?since=${since}`)).json().catch(() => null);
  if (!Array.isArray(r?.rows)) throw new SyncError('That address isn’t a Flow State sync server.', { status: 404 });
  return r;
}
export const saveRows = async (cfg, rows) => (await (await call(cfg, 'POST', '/rows', JSON.stringify(rows))).json()).saved;

// Someone with their own sync server: their account's space holds its address and key, sealed, so a sign-in on a new device finds it.
const HOME = 'home/main'; // not a kind of record, so syncing passes over it
async function homeRow(cfg) {
  for (let since = 0; ;) {
    const { rows, more } = await readRows(cfg, since), row = rows.find((r) => r.id === HOME);
    if (row || !more) return row;
    since = rows.at(-1).rev;
  }
}
/** { url, key }, or undefined when everything is in the account's own space. */
export async function findHome(cfg) { const row = await homeRow(cfg); return row && JSON.parse(await openText(cfg, row.data, HOME)); }
export async function keepHome(cfg, { url, key }) {
  const row = await homeRow(cfg), text = JSON.stringify({ url, key });
  if (row && await openText(cfg, row.data, HOME) === text) return;
  await saveRows(cfg, [{ id: HOME, base: row?.rev || 0, data: await sealText(cfg, text, HOME) }]);
}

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
