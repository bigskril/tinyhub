// From its link Flow State is a web app, not an extension. This stands in for the extension features it uses, and keeps its data on the phone.
// Work that opens marketplace pages can only happen on the PC, so it says so instead.
globalThis.WEB = true; // phone.html decides between the phone and the PC look

const db = await new Promise((resolve, reject) => {
  const r = indexedDB.open('tinyhub-phone', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
});
const run = (mode, fn) => new Promise((resolve, reject) => {
  const tx = db.transaction('kv', mode), req = fn(tx.objectStore('kv'));
  tx.oncomplete = () => resolve(req?.result); tx.onerror = tx.onabort = () => reject(tx.error || new Error('This device could not save this. It may be out of space.'));
});

const event = () => { const fns = []; return { addListener: (f) => fns.push(f), fire: (...a) => fns.map((f) => f(...a)) }; };
const changed = event(), onMessage = event(), nothing = async () => {}, onlyPc = async () => { throw new Error('This only works in the Flow State extension on your PC.'); };
const list = (k) => [].concat(k);
const tell = (o) => changed.fire(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { newValue: v }])));

const local = {
  get: async (k) => Object.fromEntries((await Promise.all(list(k).map(async (x) => [x, await run('readonly', (s) => s.get(x))]))).filter(([, v]) => v !== undefined)),
  set: async (o) => { await run('readwrite', (s) => { for (const [k, v] of Object.entries(o)) s.put(v, k); }); tell(o); },
  remove: async (k) => { await run('readwrite', (s) => { for (const x of list(k)) s.delete(x); }); tell(Object.fromEntries(list(k).map((x) => [x, undefined]))); },
  setAccessLevel: nothing,
};
const memory = {}, session = {
  get: async (k) => structuredClone(Object.fromEntries(list(k).filter((x) => x in memory).map((x) => [x, memory[x]]))),
  set: async (o) => { Object.assign(memory, structuredClone(o)); tell(o); },
  remove: async (k) => { for (const x of list(k)) delete memory[x]; tell(Object.fromEntries(list(k).map((x) => [x, undefined]))); },
};
const here = new URL('./', location.href).href;
globalThis.chrome = {
  storage: { local, session, onChanged: changed },
  runtime: {
    id: 'phone', getURL: (p) => here + p, getPlatformInfo: nothing, onMessage, onInstalled: event(), onStartup: event(),
    sendMessage: (m) => new Promise((r) => { onMessage.fire(structuredClone(m), { id: 'phone', url: `${here}app.html` }, r); }),
  },
  action: { setBadgeText: nothing, setBadgeBackgroundColor: nothing, onClicked: event() },
  alarms: { create: nothing, clear: nothing, onAlarm: event() },
  notifications: { create: nothing, clear: nothing, onClicked: event() },
  identity: { getRedirectURL: (p = '') => here + p, launchWebAuthFlow: onlyPc },
  windows: { getAll: onlyPc, create: onlyPc, get: onlyPc, update: nothing },
  tabs: { onUpdated: event(), onRemoved: event(), create: onlyPc, query: async () => [], get: onlyPc, remove: nothing, update: onlyPc },
  scripting: { executeScript: onlyPc },
};
