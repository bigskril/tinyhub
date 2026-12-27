// Reads marketplace emails through your own Google connection. It can only read: the permission has no way to send or delete.
import { secrets } from './ebay.js';
import { SENDERS } from './mail-sync.js';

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

async function tokens(params) {
  const s = await secrets.get();
  const res = await ask(TOKEN, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: s.gmailId, client_secret: s.gmailSecret, ...params }) });
  const t = await res.json().catch(() => ({}));
  if (!res.ok || !t.access_token) {
    if (t.error === 'invalid_client') throw new GmailError('Google did not accept the Client ID or Client secret. Check them in Settings.', { signin: true });
    if (t.error === 'invalid_grant') throw new GmailError('Gmail needs you to connect again in Settings. If this happens every week, publish your Google app (see the README).', { signin: true });
    throw new GmailError(`Google sign-in failed: ${t.error_description || t.error || res.status}`);
  }
  await secrets.set({ gmailAccess: t.access_token, gmailUntil: Date.now() + (t.expires_in || 3600) * 1000, ...(t.refresh_token && { gmailRefresh: t.refresh_token }) });
  return t;
}

export async function connect() {
  const s = await secrets.get();
  if (!s.gmailId || !s.gmailSecret) throw new Error('Save your Google Client ID and Client secret first.');
  const state = crypto.randomUUID();
  const url = `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: s.gmailId, redirect_uri: redirect(), response_type: 'code', scope: SCOPE, state, access_type: 'offline', prompt: 'consent' })}`;
  const back = new URL(await chrome.identity.launchWebAuthFlow({ url, interactive: true }));
  if (back.searchParams.get('state') !== state) throw new Error('The Google sign-in did not match this request. Try again.');
  const code = back.searchParams.get('code');
  if (!code) throw new Error('Google did not grant access.');
  const t = await tokens({ grant_type: 'authorization_code', code, redirect_uri: redirect() });
  if (t.scope && !t.scope.split(' ').includes(SCOPE)) throw new Error('Google did not include permission to read email. Connect again and tick that box.');
  if (!t.refresh_token) throw new Error('Google did not allow a lasting connection. Try connecting again.');
}

export async function disconnect() {
  const s = await secrets.get();
  if (s.gmailRefresh) await ask('https://oauth2.googleapis.com/revoke', { method: 'POST', body: new URLSearchParams({ token: s.gmailRefresh }) }).catch(() => {});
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
  const why = body.error?.message || res.status;
  if (/has not been used|is disabled/i.test(why)) throw new GmailError('Turn on the Gmail API for your Google project, wait a few minutes, then try again.');
  throw new GmailError(res.status === 429 || /rate|quota/i.test(why) ? 'Gmail asked TinyHub to slow down.' : `Gmail said: ${why}`);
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
