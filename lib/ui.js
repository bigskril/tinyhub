// Small helpers for the app page.
import { getThumb } from './photos.js';

export async function send(type, data = {}) {
  if (localStorage.tester === '1' && ['logIn', 'usePair', 'syncOn'].includes(type)) throw new Error('Press End test first. That keeps the made-up items out of your account.');
  const res = await chrome.runtime.sendMessage({ ...data, type });
  if (!res) throw new Error('Flow State did not respond. Reload this page.');
  if (!res.ok) throw new Error(res.error === 'Unknown request.' ? 'Flow State has a new version. Press Update Flow State in the side menu first.' : res.error);
  return res.data;
}

/** A page opened after the files changed is newer than the background part, which can't answer its new buttons. Reloads both, once. */
export async function catchUp() {
  const { version } = await (await fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' })).json();
  if (version === chrome.runtime.getManifest().version) return;
  await chrome.storage.session.set({ updateReady: version }); // shows the button, in case it can't reload now
  const { update } = await chrome.storage.local.get('update');
  if (update?.version === version || (await chrome.tabs.query({ url: chrome.runtime.getURL('app.html*') })).length > 1) return; // tried already, or another page may hold unsaved typing
  await send('updateNow');
}

// Builds elements with text only, so listing text can never run as code.
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k in node && k !== 'list') node[k] = v;
    else node.setAttribute(k, v);
  }
  node.append(...children.flat(3).filter((c) => c != null && c !== false && c !== ''));
  return node;
}

export function icon(d) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'icon'); svg.setAttribute('aria-hidden', 'true'); path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

export const button = (label, onclick, cls) => el('button', { type: 'button', onclick, class: cls }, label);
export const link = (label, href) => el('a', { href, target: '_blank', rel: 'noopener' }, label);
export const field = (label, input, hint) => el('label', { class: 'field' }, el('span', {}, label), input, hint && el('small', {}, hint));
export const select = (name, options, value) => el('select', { name }, options.map(([v, t]) => el('option', { value: v, selected: v === value }, t)));
export const check = (name, label, checked, onchange) => el('label', { class: 'check' }, el('input', { type: 'checkbox', name, checked, onchange }), label);
// Tabs inside a page. options: [[id, label, count]]
export const segments = (label, options, value, onpick) => el('div', { class: 'segments', role: 'group', 'aria-label': label }, options.map(([id, text, n]) => el('button', { type: 'button', 'aria-pressed': String(id === value), onclick: () => onpick(id) }, text, n > 0 && el('span', {}, String(n)))));
// What the AI wasn't sure of, as short names. The full wording opens on request, so a long note can't stretch the page.
const brief = (t) => { const w = String(t).split(/[:;(.–—]|, | - /)[0].trim() || String(t); return w.length <= 28 ? w : `${w.slice(0, 28).replace(/\s+\S*$/, '')}…`; };
// The box a note is about: the one with that name, then one that means the same. Measurements belong in the description.
const ABOUT = [[/depart|gender|categor|\btype\b/i, 'Category'], [/material|fabric|fiber|cotton|leather/i, 'Material'], [/brand|logo|maker|authentic|neck tag/i, 'Brand'], [/colou?r|shade/i, 'Color'], [/condition|flaw|stain|hole|wear|damage/i, 'Condition'], [/\bsize|\bfit\b/i, 'Size'], [/price|value/i, 'Price'], [/weight/i, 'Weight'], [/title|name|model/i, 'Title'], [/./, 'Description']];
export function boxFor(root, note) {
  const all = [...root.querySelectorAll('.field')].map((f) => [f, (f.querySelector(':scope > span')?.textContent || '').toLowerCase()]).filter(([f, t]) => t && f.getClientRects().length);
  const at = (w) => (all.find(([, t]) => t === w) || all.find(([, t]) => t.startsWith(w)))?.[0], n = note.toLowerCase().trim();
  return at(n) || at(ABOUT.find(([re]) => re.test(n))[1].toLowerCase()) || at('description');
}
function jump(e, note) {
  e.preventDefault();
  const box = boxFor(e.currentTarget.closest('.blist, form') || document, note), into = box?.querySelector('input, select, textarea');
  if (!into) return;
  box.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  into.focus({ preventScroll: true }); box.classList.add('look'); setTimeout(() => box.classList.remove('look'), 2500);
}
/** go: the boxes to correct are on this page, so pressing a note leads to its box. */
export function toCheck(list, go) {
  if (!list?.length) return null;
  const names = [...new Set(list.map(brief))], chips = names.map((n) => (go ? el('button', { type: 'button', class: 'chip warn', title: 'Go to this box', onclick: (e) => jump(e, n) }, n) : el('span', { class: 'chip warn' }, n)));
  if (list.every((t) => names.includes(t))) return el('div', { class: 'tocheck' }, el('span', { class: 'muted' }, 'Please check'), chips);
  return el('details', { class: 'tocheck' }, el('summary', {}, el('span', { class: 'muted' }, 'Please check'), chips, el('span', { class: 'why' }, 'Why?')), el('ul', {}, list.map((t) => el('li', {}, t))));
}
export const usd = (n) => (n == null ? '–' : n.toLocaleString('en-US', { style: 'currency', currency: 'USD' }));

export function ago(ts) {
  const min = Math.round((Date.now() - ts) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  if (min < 48 * 60) return `${Math.round(min / 60)} hr ago`;
  return new Date(ts).toLocaleDateString();
}

const urls = new Map();
async function show(img, id, medium) {
  const key = medium ? `m|${id}` : id;
  if (!urls.has(key)) {
    const blob = await getThumb(id, medium);
    if (!blob) return;
    urls.set(key, URL.createObjectURL(blob));
  }
  img.src = urls.get(key);
}
// Medium copies are only made for pictures you scroll to.
const waiting = new WeakMap();
const watcher = new IntersectionObserver((list) => { for (const e of list) if (e.isIntersecting) { watcher.unobserve(e.target); show(e.target, waiting.get(e.target), true).catch(() => {}); } }, { rootMargin: '400px' });
export function photo(id, alt = '', medium = false) {
  const img = el('img', { alt, loading: 'lazy' });
  if (medium && !urls.has(`m|${id}`)) { waiting.set(img, id); watcher.observe(img); } else show(img, id, medium).catch(() => {});
  return img;
}

export function download(name, blob) {
  const url = URL.createObjectURL(blob);
  el('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
