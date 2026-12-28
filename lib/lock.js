// The Developer password. Only a slow fingerprint of it is kept, never the password.
// shortcut: it keeps people out of the screen, not someone who can open this browser profile's files. Keys that must stay secret belong on the AI server.
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
export async function print(password, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 600000 }, key, 256));
}
export async function makeLock(password) { const salt = crypto.randomUUID(); return { salt, print: await print(password, salt) }; }
export const opens = async (lock, password) => await print(password, lock.salt) === lock.print;
