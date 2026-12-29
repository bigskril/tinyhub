// Makes the server owner's own account its admin, and says who sees Developer.
import { creditsLeft } from './ai.js';
import { keysFor } from './cloud.js';
import { secrets } from './ebay.js';
import * as gmail from './gmail.js';

/** The device with your server's token, the admin account, or a device where the hidden steps were done. */
export const canDevelop = (s) => !!(s.aiAdmin || s.admin || s.devOn);
/** Asks the server whether this account is the admin. True when that changed. */
export async function checkAdmin() {
  const s = await secrets.get(); if (!s.aiCode) return false;
  const admin = !!(await creditsLeft(s)).admin; if (admin === !!s.admin) return false;
  await secrets.set({ admin }); return true;
}

/** On the device that holds your server's token, your own account becomes the admin, once. Only ever one it can prove is yours. */
export async function ownerIsAdmin() {
  const s = await secrets.get(); if (s.adminSet || !s.aiAdmin || !s.aiServer) return;
  const { token } = await keysFor('', s.aiAdmin), [url, code] = (s.aiCode || '').split('#');
  const call = async (method, path, key = token) => { const r = await fetch(s.aiServer + path, { method, headers: { authorization: `Bearer ${key}` }, ...(method === 'POST' && { body: '{}' }), signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(`The server answered ${r.status}`); return r.json(); };
  const { people } = await call('GET', '/people');
  if (!people.some((p) => p.admin)) {
    const { email } = url === s.aiServer ? await call('GET', '/me', code) : {};
    let me = email && people.find((p) => p.email === email);
    // Anyone can type an email with a password, so the connected Gmail only counts for an account Google signed in.
    if (!me && await gmail.connected()) { const mine = await gmail.address(); me = people.find((p) => p.email === mine && !p.password); }
    if (!me) return;
    await call('POST', `/people/${me.id}/admin`);
    await chrome.notifications.create('admin', { type: 'basic', iconUrl: 'icons/128.png', title: 'You’re the Flow State admin', message: `${me.email} has no credit limit now, and can’t be stopped.` });
  }
  await secrets.set({ adminSet: true });
}
