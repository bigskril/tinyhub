// What each AI prompt cost, kept in this browser for Settings > Developer. Never the prompt itself, only its size and price.
export const USES = {
  brands: 'Inventory Finder: search', tags: 'Inventory Finder: tag pictures', value: 'Inventory Finder: Identify & Value', listing: 'Edit item: Write with AI', price: 'Listing forms: Suggest a price', bulk: 'Bulk Listing: Generate Listings', captions: 'Social Media: captions',
  read: 'Finances: read a statement', receipt: 'Finances: read a receipt', review: 'Finances: overview or question', subs: 'Subscriptions: read a statement', assistant: 'Assistant',
};
const KEEP = 60; // recent prompts shown one by one. The totals count all of them.
export const monthOf = (at) => { const d = new Date(at); return `${d.getFullYear()}-${d.getMonth() + 1}`; };

export function addUse(log, e) {
  const t = log.totals[e.use] ||= { n: 0, cost: 0, last: 0, month: '', monthCost: 0 }, month = monthOf(e.at);
  if (t.month !== month) { t.month = month; t.monthCost = 0; }
  t.n++; t.cost += e.cost; t.monthCost += e.cost; t.last = e.cost;
  log.recent.unshift(e); log.recent.length = Math.min(log.recent.length, KEEP);
  return log;
}
export const readLog = async () => (await chrome.storage.local.get('aiLog')).aiLog || null;
// One change at a time, because several prompts can finish together.
const change = (fn) => navigator.locks.request('aiLog', async () => { const next = fn(await readLog()); if (next) await chrome.storage.local.set({ aiLog: next }); });

/** Starts the history. Brand searches made before it existed kept their own cost, so they go in first. */
export const startLog = (finds = []) => change((log) => !log && [...finds].sort((a, b) => a.at - b.at).filter((f) => f.cost > 0)
  .reduce((l, f) => addUse(l, { at: f.at, use: 'brands', ai: f.ai, in: null, out: null, searches: f.searches, cost: f.cost }), { totals: {}, recent: [] }));

/** Notes one prompt. A problem here must never cost you the answer you paid for. */
export async function record(e) {
  try { await change((log) => addUse(log || { totals: {}, recent: [] }, e)); } catch { /* only the history misses it */ }
}
