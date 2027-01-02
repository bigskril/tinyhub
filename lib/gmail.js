// Reads marketplace emails through your own Google connection. It can only read: the permission has no way to send or delete.
import { secrets } from './ebay.js';
import { SENDERS, parseMail } from './mail-sync.js';

const API = 'https://gmail.googleapis.com/gmail/v1/users/me/messages';
const TOKEN = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';

export class GmailError extends Error {
  constructor(message, { signin = false } = {}) { super(message); this.signin = signin; }
}

export const redirect = () => chrome.identity.getRedirectURL('gmail');
export const connected = async () => !!(await secrets.get()).gmailRefresh;

async function ask(url, options) {
  try { return await fetch(url, { ...options, credentials: 'omit', signal: AbortSignal.timeout(30000) }); }
  catch { throw new GmailError('Could not reach Gmail.'); }
}

// Without Google keys of your own, the server of whoever runs this Flow State holds them. It never sees your email.
const sharedBy = (s) => { if (s.gmailId || !s.aiCode) return null; const [url, code] = s.aiCode.split('#'); return { url, headers: { authorization: `Bearer ${code}`, 'content-type': 'application/json' } }; };
export const canSignIn = (s) => !!sharedBy(s);

async function tokens(params) {
  const s = await secrets.get(), via = sharedBy(s);
  const res = via ? await ask(`${via.url}/google/token`, { method: 'POST', headers: via.headers, body: JSON.stringify(params) }) : await ask(TOKEN, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: s.gmailId, client_secret: s.gmailSecret, ...params }) });
  const t = await res.json().catch(() => ({}));
  if (!res.ok || !t.access_token) {
    if (t.error?.type === 'tinyhub') throw new GmailError(t.error.message, { signin: res.status === 401 });
    if (t.error === 'invalid_client') throw new GmailError('Google did not accept the Client ID or Client secret. Check them in Settings.', { signin: true });
    if (t.error === 'invalid_grant') throw new GmailError('Gmail needs you to connect again in Settings. If this happens every week, publish your Google app (see the README).', { signin: true });
    throw new GmailError(`Google sign-in failed: ${t.error_description || t.error || res.status}`);
  }
  await secrets.set({ gmailAccess: t.access_token, gmailUntil: Date.now() + (t.expires_in || 3600) * 1000, ...(t.refresh_token && { gmailRefresh: t.refresh_token }) });
  return t;
}

async function toGoogle(id, to, scope, state, more) {
  const b64 = (u) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, ''), verifier = b64(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  return { verifier, url: `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: id, redirect_uri: to, response_type: 'code', scope, state, code_challenge: challenge, code_challenge_method: 'S256', ...more })}` };
}
function answerOf(params, state) {
  if (params.get('state') !== state) throw new Error('The Google sign-in did not match this request. Try again.');
  if (!params.get('code')) throw new Error('Google did not grant access.');
  return params.get('code');
}
const webId = () => (location.hostname === 'test.tinyhub.us' ? 'test' : 'web'); // where the server sends you back to
const extensionId = () => new URL(redirect()).hostname.split('.')[0];

/** Proves who you are for your Flow State account. Asks for your name and email only, nothing in Gmail. The web version leaves for Google's page and comes back to webAnswer. */
export async function whoAmI(server) {
  const { google } = await (await ask(`${server}/login`)).json().catch(() => ({}));
  if (!google) throw new Error('Google sign-in isn’t set up yet. Use an email and password.');
  const state = `${crypto.randomUUID()}.${globalThis.WEB ? webId() : extensionId()}`, { url, verifier } = await toGoogle(google, `${server}/google/back`, 'openid email profile', state, { prompt: 'select_account' });
  if (globalThis.WEB) { sessionStorage.setItem('google', JSON.stringify({ state, verifier })); location.assign(url); return null; }
  return { code: answerOf(new URL(await chrome.identity.launchWebAuthFlow({ url, interactive: true })).searchParams, state), code_verifier: verifier };
}
export function webAnswer(params) {
  const { state, verifier, gmail } = JSON.parse(sessionStorage.getItem('google') || '{}'); sessionStorage.removeItem('google');
  if (!state) throw new Error('The Google sign-in did not match this request. Try again.');
  return { code: answerOf(params, state), code_verifier: verifier, ...(gmail && { gmail }) };
}

/** The web version leaves for Google's page like whoAmI, and is called again with the answer. page: where to go afterwards. */
export async function connect({ google, page } = {}) {
  const s = await secrets.get(), via = sharedBy(s); let id = s.gmailId;
  if (via) { const r = await (await ask(`${via.url}/google`, { headers: via.headers })).json().catch(() => ({})); if (!r.id) throw new Error(r.error?.message || 'Google sign-in isn’t available right now.'); id = r.id; } else if (!id || !s.gmailSecret) throw new Error('Save your Google Client ID and Client secret first.');
  // The server passes the answer on to the extension named in state. The verifier never leaves here until the exchange, so nobody else can use that answer.
  if (globalThis.WEB && !via) throw new Error('Sign in to your Flow State account in My Account first.');
  const state = `${crypto.randomUUID()}${via ? `.${globalThis.WEB ? webId() : extensionId()}` : ''}`, to = via ? `${via.url}/google/back` : redirect();
  let answer = google;
  if (!answer) {
    const { url, verifier } = await toGoogle(id, to, SCOPE, state, { access_type: 'offline', prompt: 'consent' });
    if (globalThis.WEB) { sessionStorage.setItem('google', JSON.stringify({ state, verifier, gmail: page })); location.assign(url); return true; }
    answer = { code: answerOf(new URL(await chrome.identity.launchWebAuthFlow({ url, interactive: true })).searchParams, state), code_verifier: verifier };
  }
  const t = await tokens({ grant_type: 'authorization_code', code: answer.code, code_verifier: answer.code_verifier, redirect_uri: to });
  if (t.scope && !t.scope.split(' ').includes(SCOPE)) throw new Error('Google did not include permission to read email. Connect again and tick that box.');
  if (!t.refresh_token) throw new Error('Google did not allow a lasting connection. Try connecting again.');
}

export async function disconnect() {
  const s = await secrets.get();
  if (s.gmailRefresh && !globalThis.WEB) await ask('https://oauth2.googleapis.com/revoke', { method: 'POST', body: new URLSearchParams({ token: s.gmailRefresh }) }).catch(() => {}); // Google would cut off the PC too, so the web version only forgets its own
  await secrets.set({ gmailRefresh: '', gmailAccess: '', gmailUntil: 0 });
}

let renewing = null;
async function access(old) {
  const s = await secrets.get();
  if (!s.gmailRefresh) throw new GmailError('Connect Gmail in Settings first.', { signin: true });
  if (s.gmailAccess && s.gmailAccess !== old && s.gmailUntil > Date.now() + 60000) return s.gmailAccess;
  renewing ||= tokens({ grant_type: 'refresh_token', refresh_token: s.gmailRefresh }).finally(() => { renewing = null; });
  return (await renewing).access_token;
}

async function get(path) {
  const go = (key) => ask(API + path, { headers: { authorization: `Bearer ${key}` } });
  let key = await access(), res = await go(key);
  if (res.status === 401) { key = await access(key); res = await go(key); }
  const body = await res.json().catch(() => ({}));
  if (res.ok) return body;
  if (res.status === 401) throw new GmailError('Gmail needs you to connect again in Settings.', { signin: true });
  if (res.status === 404) throw new GmailError('That email isn’t in the Gmail account connected on this device. Connect the one that gets your shops’ emails.');
  const why = body.error?.message || res.status;
  if (/has not been used|is disabled/i.test(why)) throw new GmailError('Turn on the Gmail API for your Google project, wait a few minutes, then try again.');
  throw new GmailError(res.status === 429 || /rate|quota/i.test(why) ? 'Gmail asked Flow State to slow down.' : `Gmail said: ${why}`);
}

/** Ids of marketplace emails since a moment, newest first. Spam and trash are left out. */
export async function list(sinceMs, max = 500, from = Object.values(SENDERS).flat(), untilMs = 0, more = '') {
  const ids = [];
  let page = '';
  do {
    const r = await get(`?${new URLSearchParams({ q: `from:(${from.join(' OR ')}) after:${Math.floor(sinceMs / 1000)}${untilMs ? ` before:${Math.ceil(untilMs / 1000)}` : ''}${more && ` ${more}`}`, maxResults: Math.min(max, 100), ...(page && { pageToken: page }) })}`);
    ids.push(...(r.messages || []).map((m) => m.id));
    page = r.nextPageToken;
  } while (page && ids.length < max);
  return ids;
}

/** Sender, subject and preview only. */
export const peek = (id) => get(`/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Authentication-Results`);
export const read = (id) => get(`/${id}?format=full`);
/** The label PDF from a sale email. It holds the buyer's address, so it is fetched each time and never saved. */
export async function label(id) {
  const { trusted, label: at } = parseMail(await read(id));
  if (!trusted || !at) throw new GmailError('That email has no label.');
  const byHand = () => Object.assign(new GmailError('Depop’s label could not be fetched just now.'), { url: at.url });
  let pdf;
  if (at.file) pdf = Uint8Array.from(atob((await get(`/${id}/attachments/${at.file}`)).data.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  else if (globalThis.WEB) { // a web page may not read files from another site, so the server passes this one on and keeps nothing
    const via = sharedBy(await secrets.get()); if (!via) throw byHand();
    const res = await ask(`${via.url}/label`, { method: 'POST', headers: via.headers, body: JSON.stringify({ url: at.url }) }).catch(() => null);
    if (!res?.ok) throw byHand();
    pdf = new Uint8Array(await res.arrayBuffer());
  } else {
    const res = await ask(at.url).catch(() => null);
    pdf = new Uint8Array(res?.ok ? await res.arrayBuffer() : 0);
  }
  if (String.fromCharCode(...pdf.slice(0, 5)) !== '%PDF-') throw new GmailError('The shop didn’t send the label. Choose More > Open the order and print it there.');
  return new Blob([pdf], { type: 'application/pdf' });
}
export const address = async () => (await get('/../profile')).emailAddress.toLowerCase();
