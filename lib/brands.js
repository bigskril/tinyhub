// The brands Depop lets you choose, read from Depop's own public list and kept for a week.
const URL = 'https://webapi.depop.com/presentation/api/v2/attributes/brands/';
const flat = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
let list = null, asking = null;
export const useBrands = (names) => { list = names?.map((n) => [n, flat(n)]) || null; };
/** Resolves to true once the list is here. Without it, brands are simply not checked. */
export function loadBrands() {
  if (list) return Promise.resolve(true);
  return asking ||= (async () => {
    const { depopBrands: had } = await chrome.storage.local.get('depopBrands');
    if (had && Date.now() - had.at < 7 * 86400000) return useBrands(had.names), true;
    try {
      const names = (await (await fetch(URL, { credentials: 'omit' })).json()).map((b) => b.name).filter((n) => typeof n === 'string');
      if (names.length < 1000) throw new Error('short list');
      await chrome.storage.local.set({ depopBrands: { at: Date.now(), names } });
      useBrands(names);
    } catch { if (had) useBrands(had.names); }
    return !!list;
  })().finally(() => { asking = null; });
}
/** null until the list is here. name: Depop's spelling of this brand, near: the closest others. */
export function depopBrand(text) {
  const q = flat(text);
  if (!list || !q) return null;
  const hit = list.find(([, f]) => f === q), first = flat(String(text).trim().split(/\s+/)[0]);
  const by = (test) => list.filter((x) => x !== hit && test(x[1])).sort((a, b) => a[1].length - b[1].length);
  const near = q.length < 2 ? [] : [...by((f) => f.startsWith(q)), ...by((f) => q.length > 3 && f.includes(q)), ...by((f) => f.length > 3 && q.startsWith(f)), ...(first.length > 3 ? by((f) => f.startsWith(first)) : [])];
  return { name: hit?.[0] || '', near: [...new Set(near.map(([n]) => n))].slice(0, 6) };
}
