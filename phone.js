// Phone app only: the header, the bottom bar, its menus, the Inventory Finder start page and Generate Listing. The colors are in phone.css.
import { MARKETS, MARKET_IDS } from './lib/markets.js';
import { AIS, chosenAi, noAi, writeListing } from './lib/ai.js';
import { secrets } from './lib/ebay.js';
import { addFile, toBase64 } from './lib/photos.js';
import { el, button, field, icon, photo } from './lib/ui.js';

const I = {
  bolt: 'M13 3 5 14h6l-1 7 8-11h-6Z',
  menu: 'M4 6h16M4 12h16M4 18h16', plus: 'M12 5v14M5 12h14', next: 'm9 6 6 6-6 6', tick: 'm5 12.500 4.500 4.500L19 7.500', pen: 'M4 20h4L19 9l-4-4L4 16ZM13 7l4 4',
  cam: 'M4 8h3l2-3h6l2 3h3v11H4ZM12 10a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7Z', spark: 'm11 4 2 6 6 2-6 2-2 6-2-6-6-2 6-2ZM19 3v4M17 5h4', flame: 'M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2 1-3.500 2-4.500 0 2 1 3 2 3 0-4 0-6 2-9.500Z',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01', cal: 'M5 6h14v14H5ZM5 10h14M9 3v4M15 3v4', trend: 'm3 17 6-6 4 4 8-8M15 7h6v6',
};
const FRESH = () => ({ photos: [], title: '', d: {}, hint: '', saved: null });

export function phonePages({ canDev, icons, toast, modal, closeModal, getState, redraw, go, openFinder, openSetting, addItem }) {
  const $ = (id) => document.getElementById(id);
  let g = FRESH(), busy = false;

  const lead = (d, title, text) => el('div', { class: 'lead' }, el('span', { class: 'tile' }, icon(d)), el('div', {}, el('h1', {}, title), el('p', { class: 'muted' }, text)));
  const feats = (list) => el('div', { class: 'feats' }, list.map(([d, title, text, fn]) => el('button', { type: 'button', class: 'feat', onclick: fn }, el('span', { class: 'tile' }, icon(d)), el('span', { class: 'ftext' }, el('b', {}, title), el('span', { class: 'muted' }, text)), icon(I.next))));
  function sheet(title, list) {
    modal(title, feats(list.map(([d, t, text, fn]) => [d, t, text, () => { closeModal(); fn(); }])));
  }

  const menu = () => sheet('Menu', [
    [icons.todo, 'Listings', 'What’s going up, and what needs you', () => go('todo')],
    [icons.money, 'Finances', 'Profit, expenses and bank statements', () => go('money')], [I.cal, 'Subscriptions', 'What renews and when', () => go('subs')], [icons.insights, 'Analytics', 'What sells, where and how fast', () => go('insights')],
    [icons.assistant, getState().settings.me.helper || 'Assistant', 'Ask about your business', () => go('assistant')], [icons.account, 'My Account', 'Your name, photo, sign-in and credits', () => go('account')], [icons.settings, 'Settings', 'Prices, alerts, sync, AI and appearance', () => go('settings')], canDev() && [icons.developer, 'Developer', 'AI keys, backups and AI costs', () => go('developer')]].filter(Boolean));
  const add = () => sheet('Add', [
    [I.bolt, 'Quick Listing', 'Photos of one item after another. AI writes them as you go', () => go('quick')],
    [icons.todo, 'Bulk Listing', 'Photos of many items at once, then list them together', () => go('bulk')],
    [I.cam, 'Identify & Value', 'Find out what it is and what it’s worth', () => openFinder('value')], [I.spark, 'Generate Listing', 'Let AI write it from your photos', () => { if (!busy) g = FRESH(); go('write'); }], [I.pen, 'Add item', 'Type in the details yourself', () => addItem()]]);

  // The logo on one line, and the menu button.
  {
    const brand = document.querySelector('.brand'), mark = brand.querySelector('svg'), word = mark.cloneNode(true);
    mark.setAttribute('viewBox', '26 -2 212 78'); word.setAttribute('viewBox', '18 76 208 56'); word.setAttribute('aria-hidden', 'true'); word.classList.add('word');
    brand.append(word); brand.after(el('button', { type: 'button', class: 'plain burger', 'aria-label': 'Menu', onclick: menu }, icon(I.menu)));
  }
  const BAR = [['home', 'Home'], ['inventory', 'Inventory'], [], ['sales', 'Sales'], ['finder', 'Finder']];
  function nav(tab, counts, ping) {
    $('tabs').replaceChildren(...BAR.map(([id, label]) => (!id ? el('button', { type: 'button', class: 'add', 'aria-label': 'Add or identify an item', onclick: add }, icon(I.plus))
      : el('button', { type: 'button', 'aria-current': tab === id ? 'page' : null, onclick: () => (id === 'finder' ? openFinder('start') : go(id)) }, icon(icons[id]), label, id === 'sales' && (ping ? el('span', { class: 'ping' }, el('span', { class: 'hush' }, 'New sale')) : counts.sales > 0 && el('span', { class: 'count' }, String(counts.sales)))))));
  }

  const start = () => [lead(icons.finder, 'Inventory Finder', 'Find in-demand brands and items to look for while thrifting.'), feats([
    [I.cam, 'Identify & Value', 'Snap a find to see what it’s worth', () => openFinder('value')], [I.flame, 'Trending Brands', 'Brands that resell well, and how to spot them', () => openFinder('brands')],
    [I.list, 'Sourcing Lists', 'Your saved brands to look for while thrifting', () => openFinder('lists')], [I.trend, 'My Sales Insights', 'What has sold best for you, and where', () => go('insights')]])];
  const back = () => el('button', { type: 'button', class: 'plain back', onclick: () => openFinder('start') }, icon('m15 6-6 6 6 6'), 'Inventory Finder');

  // ---------- Generate Listing ----------

  async function addPhotos(files) { const to = g; for (const f of files) try { to.photos.push(await addFile(f)); } catch (e) { toast(e.message, true); } redraw(); }
  const open = (from, r = {}) => {
    const got = Object.fromEntries(['description', 'brand', 'size', 'color', 'category', 'condition'].filter((k) => r[k]).map((k) => [k, r[k]]));
    addItem({ title: r.title || from.title, unsure: r.unsure, worth: r.worth || from.worth, value: r.worth ? null : from.value, d: { ...from.d, ...got, photos: from.photos, aspects: { ...from.d.aspects, ...r.aspects }, sites: { ...r.sites, ...from.d.sites } }, saved: async () => { await from.saved?.(); if (g === from) g = FRESH(); redraw(); } });
  };
  async function generate() {
    if (busy) return;
    const from = g, ai = chosenAi(await secrets.get()), style = getState().settings.writing;
    if (!ai.key) { toast(noAi(ai), true); return openSetting('ai'); }
    busy = true; redraw();
    try {
      const r = await writeListing({ ai, style, images: await Promise.all(from.photos.slice(0, style.photos).map((p) => toBase64(p))), hints: [from.title && `It was identified as: ${from.title}`, from.hint].filter(Boolean).join('. ') });
      open(from, r);
    } catch (e) { toast(e.message, true); } finally { busy = false; redraw(); }
  }
  function write() {
    const n = g.photos.length, pick = el('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: () => addPhotos(pick.files) });
    return [lead(I.spark, 'Generate Listing', 'Create listings with AI in seconds. You check it before it’s saved.'),
      el('section', { class: 'panel gen' },
        el('div', { class: 'genhead' }, el('button', { type: 'button', class: 'thumb', disabled: busy, 'aria-label': 'Add photos', onclick: () => pick.click() }, n ? photo(g.photos[0], '', true) : icon(I.cam)), el('div', {}, el('b', {}, g.title || (n ? 'Your item' : 'Add photos of your item')), el('span', { class: 'muted' }, n ? `${n} photo${n === 1 ? '' : 's'}` : 'Front, back, tags and any flaws')), pick),
        n > 1 && el('div', { class: 'bstrip' }, g.photos.slice(1).map((id) => photo(id))),
        el('ul', { class: 'ticks' }, ['Title buyers search for', 'Detailed description', 'Brand, size, color and category', 'Condition notes', 'Suggested price, with a low and high', 'One listing for all your marketplaces'].map((t) => el('li', {}, icon(I.tick), t)))),
      el('div', { class: 'mkts', 'aria-label': 'Marketplaces' }, MARKET_IDS.map((id) => el('span', {}, MARKETS[id].name))),
      field('Anything the photos don’t show (optional)', el('input', { value: g.hint, maxLength: 300, placeholder: 'Flaws or measurements', oninput: (e) => { g.hint = e.target.value; } })),
      n ? el('button', { type: 'button', class: 'primary ico wideb', disabled: busy, onclick: generate }, icon(I.spark), busy ? 'Writing…' : 'Generate Listing') : el('button', { type: 'button', class: 'primary ico wideb', onclick: () => pick.click() }, icon(I.cam), 'Add photos'),
      n > 0 && !busy && el('div', { class: 'row even' }, button('Add more photos', () => pick.click()), button('Fill it in myself', () => open(g))),
      el('p', { class: 'muted' }, 'Next you check it, and press Post now to send it to your marketplaces.')];
  }
  return { nav, start, back, write, startWrite: (from) => { if (busy) return toast('A listing is still being written.', true); g = { ...FRESH(), title: from.title, d: from.d, worth: from.worth, value: from.value, photos: [...(from.d.photos || [])], saved: from.saved }; go('write'); } };
}
