// The marketplace part of the item editor: one box per site, with everything that site asks for.
import { MARKETS, MARKET_IDS } from './lib/markets.js';
import { SHARED, SITES, siteCats, siteStart, siteNeeds, siteFields } from './lib/forms.js';
import * as cat from './lib/catalog.js';
import { send, el, button, link, usd } from './lib/ui.js';
import { depopBrand, loadBrands } from './lib/brands.js';

const known = new Map(); // what a site asks for in one category, as Nifty lists it
const SEARCHED = ['poshmark', 'mercari', 'depop']; // sites whose category names Nifty can look up
const STATUS = { listed: 'Listed', sold: 'Sold', delisted: 'Removed', none: 'Not listed' };
const parts = (v) => v.split(/\s*,\s*/).filter(Boolean);

/** The site's own categories, for a box to suggest while typing. */
export const catList = (mp) => el('datalist', { id: `cats-${mp}` }, siteCats(mp).map((o) => el('option', { value: o })));

/** One box: chips with a menu for several choices, a menu for one, or typing. again() draws it anew after a chip changes. */
function entry({ f, v, list, name, id, d, set, again }) {
  const text = (o) => { const more = f.note?.(d, o); return more ? `${o} (${more})` : o; };
  if (f.many && list) {
    const cur = parts(v), put = (next) => { set(next.join(', ')); again(); };
    return el('div', { class: 'chips' }, cur.map((c) => el('button', { type: 'button', class: 'chip', 'aria-label': `Remove ${c}`, onclick: () => put(cur.filter((x) => x !== c)) }, `${c} ×`)),
      cur.length < f.many && el('select', { 'aria-label': name, onchange: (e) => put([...cur, e.target.value]) }, el('option', { value: '' }, cur.length ? 'Add another' : 'Choose'), list.filter((o) => !cur.includes(o)).map((o) => el('option', { value: o }, o))));
  }
  if (list && list.length <= 80) return el('select', { 'aria-label': name, onchange: (e) => set(e.target.value) }, el('option', { value: '' }, 'Choose'), [...(v && !list.includes(v) ? [v] : []), ...list].map((o) => el('option', { value: o, selected: o === v }, text(o))));
  return el('span', {}, el('input', { 'aria-label': name, value: v, type: f.kind === 'number' ? 'number' : 'text', ...(f.kind === 'number' && { min: 0, step: 1 }), placeholder: f.many ? 'Separate with commas' : '', ...(list && { list: id }), oninput: (e) => set(e.target.value) }), list && el('datalist', { id }, list.map((o) => el('option', { value: o }))));
}

/** Details any site may ask for, filled in once. all is changed in place, draft() gives the item as typed so far. */
export function sharedForm({ all, draft, changed }) {
  const node = el('div', { class: 'grid' });
  const draw = () => node.replaceChildren(...SHARED.map((f) => el('div', { class: `field${f.note ? ' two' : ''}`, 'data-k': f.k }, el('span', {}, f.k),
    entry({ f, d: draft().d, v: siteStart(draft().d, f), list: f.options, name: f.k, id: `all-${f.k.replace(/\W/g, '')}`, set: (x) => { all[f.k] = x; changed(); }, again: () => { draw(); node.querySelector(`[data-k="${f.k}"] select, [data-k="${f.k}"] button`)?.focus(); } }),
    el('small', {}, `${f.uses.map((m) => MARKETS[m].name).join(', ')}${f.many ? `. Up to ${f.many}` : ''}`))));
  return { node, refresh: () => { if (!node.contains(document.activeElement)) draw(); }, draw };
}

/** draft() gives the item as typed so far. actions(mp, status) gives the buttons for one site. */
export function siteForms({ state, draft, item, ebay, ebayOn, ticked, actions }) {
  const sites = structuredClone(item()?.d.sites || {}), open = new Set(), boxes = {};
  const site = (mp) => { const s = sites[mp] ||= {}; s.f ||= {}; return s; };
  const status = (mp) => (item() ? cat.listingStatus(item(), mp) : 'none');
  const usable = (mp) => status(mp) !== 'listed' && item()?.status !== 'sold' && (mp !== 'ebay' || ebayOn());
  const asks = (mp) => known.get(`${mp}|${site(mp).cat}`) || {};
  const options = (mp, f) => { const o = asks(mp)[f.k]?.options; return o?.length ? o : f.options; };

  // Sites word the same size differently: "L" is "L (42-44)" on Mercari. Only a single match is taken.
  const value = (mp, f) => {
    const v = site(mp).f[f.k] ?? siteStart(draft().d, f), list = options(mp, f);
    if (!v || !list || f.many) return v;
    const same = list.find((o) => o.toLowerCase() === v.toLowerCase()), near = list.filter((o) => o.toLowerCase().startsWith(`${v.toLowerCase()} (`));
    const hit = same || (near.length === 1 && near[0]);
    if (hit && hit !== v) site(mp).f[f.k] = hit;
    return hit || v;
  };

  function control(mp, f) {
    const v = value(mp, f), list = options(mp, f), name = `${f.k} on ${MARKETS[mp].name}`;
    const set = (x) => { site(mp).f[f.k] = x; if (f.k === 'Shipping method') draw(mp); tell(mp); };
    if (f.kind === 'path') return category(mp, f, v, name);
    if (mp === 'depop' && f.k === 'Brand') return brand(v, name, set);
    return entry({ f, d: draft().d, v, list, name, id: `site-${mp}-${f.k.replace(/\W/g, '')}`, set, again: () => { draw(mp); boxes[mp].body.querySelector(`[data-k="${f.k}"] select, [data-k="${f.k}"] button`)?.focus(); } });
  }

  // Depop only takes brands from its own list, so the box says what Depop will show and offers its closest names.
  function brand(v, name, set) {
    const hints = el('div', { class: 'chips' }), box = el('input', { 'aria-label': name, value: v, placeholder: 'Type to search Depop’s brands', oninput: () => { set(box.value); show(); } });
    const show = () => {
      const r = depopBrand(box.value), pick = (n) => { box.value = n; set(n); show(); };
      hints.replaceChildren(...(!r ? [] : [el('span', { class: r.name ? 'good' : 'error' }, r.name ? `On Depop: ${r.name}` : 'Not on Depop, so it goes up as Other.'), ...r.near.map((n) => button(n, () => pick(n), 'chip'))]));
    };
    show(); loadBrands().then((ok) => { if (ok) { show(); tell('depop'); } });
    return el('div', {}, box, hints);
  }

  function category(mp, f, v, name) {
    const found = el('div', { class: 'chips' });
    const box = el('input', { class: 'grow', 'aria-label': name, value: v, placeholder: 'Men > Shirts > Casual', list: `cats-${mp}`, oninput: () => { Object.assign(site(mp), { cat: '', need: [] }); site(mp).f.Category = box.value; tell(mp); } });
    const find = async () => {
      const q = box.value.trim() || SEARCHED.map((m) => sites[m]?.f?.Category).find(Boolean) || draft().d.category || draft().title;
      if (!q) return box.focus();
      found.replaceChildren(el('span', { class: 'muted' }, 'Looking…'));
      try {
        const list = await send('siteCategories', { mp, q });
        found.replaceChildren(...(list.length ? list.slice(0, 12).map((c) => button(c.path, () => { Object.assign(site(mp), { cat: c.id, need: [] }); site(mp).f.Category = c.path; draw(mp); tell(mp); learn(mp); }, 'chip')) : [el('span', { class: 'muted' }, `Nothing found for “${q}”. Try a path like Men > Shirts.`)]));
      } catch (e) { found.replaceChildren(el('span', { class: 'error' }, e.message)); }
    };
    return el('div', {}, el('div', { class: 'row' }, box, state().nifty.on && SEARCHED.includes(mp) && button('Find', find)), catList(mp), found);
  }

  // Once the category is known, its own sizes and required boxes replace the general ones.
  async function learn(mp) {
    const id = site(mp).cat, key = `${mp}|${id}`;
    if (!id || !state().nifty.on || !SEARCHED.includes(mp)) return;
    if (!known.has(key)) try { known.set(key, await send('siteFields', { mp, id })); } catch { return; } // the general list still works
    if (site(mp).cat !== id) return;
    site(mp).need = SITES[mp].fields.map((f) => f.k).filter((k) => known.get(key)[k]?.need);
    if (!boxes[mp].body.contains(document.activeElement)) draw(mp);
    tell(mp);
  }

  const price = Object.fromEntries(MARKET_IDS.map((mp) => [mp, el('input', { name: `p-${mp}`, type: 'number', min: 0, step: 0.01, 'aria-label': `Price on ${MARKETS[mp].name}`, value: item()?.d.prices?.[mp] ?? '' })]));
  const box = (label, node, hint, k, wide) => el('div', { class: `field ${wide || ''}`, 'data-k': k }, el('span', {}, label), node, hint && el('small', {}, hint));

  function draw(mp) {
    const b = boxes[mp];
    if (!open.has(mp)) return;
    const plan = cat.priceFor(state(), { ...draft(), d: { ...draft().d, prices: {} } }, mp);
    price[mp].placeholder = plan == null ? '' : String(plan);
    const cost = box('Price', price[mp], plan == null ? '' : `Leave empty for ${usd(plan)}`);
    if (mp === 'ebay') { b.body.replaceChildren(el('div', { class: 'grid' }, cost), ebay); return; }
    b.body.replaceChildren(el('div', { class: 'grid' }, siteFields({ ...draft().d, sites }, mp).map((f) => box(`${f.k}${siteNeeds({ sites }, mp, f) ? ' (required)' : ''}`, control(mp, f), f.hint || (f.many ? `Up to ${f.many}` : ''), f.k, f.kind === 'path' ? 'wide' : f.note && 'two')), cost));
  }

  function tell(mp) {
    const b = boxes[mp], x = draft(), photos = x.d.photos.length, most = SITES[mp]?.photos, on = b.tick.checked && !b.tick.disabled;
    const gaps = on ? cat.gaps(state(), x, mp) : [];
    const known = on && mp === 'depop' && depopBrand(value(mp, SITES.depop.fields.find((f) => f.k === 'Brand'))), other = known && !known.name;
    b.note.className = gaps.length ? 'error' : on ? 'good' : 'muted';
    b.note.textContent = mp === 'ebay' && !ebayOn() ? 'Connect eBay in Settings to post here' : gaps.length ? `Needs ${gaps.join(', ')}` : on ? `Ready${photos > most ? `. The first ${most} photos go up` : ''}${other ? '. Brand goes up as Other' : ''}` : '';
  }

  const toggle = (mp, to) => {
    const b = boxes[mp];
    if (to) open.add(mp); else open.delete(mp);
    b.body.hidden = !to; b.body.parentElement.classList.toggle('opened', to); b.more.textContent = to ? 'Hide details' : 'Details'; b.more.setAttribute('aria-expanded', String(to));
    if (to) { draw(mp); learn(mp); }
  };

  // Prices and eBay's boxes are in the form from the start, so saving with a box closed keeps them.
  const node = el('div', {}, MARKET_IDS.map((mp) => {
    const st = status(mp), b = boxes[mp] = { body: el('div', { class: 'sitebody', hidden: true }, price[mp], mp === 'ebay' && ebay), note: el('span', { class: 'muted' }) };
    b.tick = el('input', { type: 'checkbox', checked: usable(mp) && ticked.includes(mp), disabled: !usable(mp), onchange: () => { tell(mp); if (b.tick.checked) toggle(mp, true); } });
    b.more = button('Details', () => toggle(mp, !open.has(mp)), 'plain');
    b.more.setAttribute('aria-label', `Details for ${MARKETS[mp].name}`);
    b.tick.setAttribute('aria-label', `Post on ${MARKETS[mp].name}`);
    // The whole box opens it. Once open, only the part above the details closes it, so a stray click between two boxes doesn't.
    const press = (e) => { if (e.target.closest('input, select, textarea, button, a, label')) return; if (!open.has(mp)) toggle(mp, true); else if (e.clientY < b.body.getBoundingClientRect().top) toggle(mp, false); };
    return el('div', { class: 'panel site', onclick: press }, el('div', { class: 'row' }, el('span', { class: 'check' }, b.tick, el('b', {}, MARKETS[mp].name)), el('span', { class: `chip ${st}` }, STATUS[st]), el('div', { class: 'grow' }, b.note), item()?.links[mp] && link('Open', item().links[mp].url), actions(mp, st), b.more), b.body);
  }));

  loadBrands().then((ok) => ok && tell('depop'));
  const refresh = () => { for (const mp of MARKET_IDS) { if (open.has(mp) && mp !== 'ebay' && !boxes[mp].body.contains(document.activeElement)) draw(mp); tell(mp); } };
  return {
    node, refresh, value: () => sites,
    suggest: (from = {}) => { for (const [mp, x] of Object.entries(from)) if (!site(mp).f.Category) site(mp).f.Category = x.f.Category; refresh(); },
    picked: () => MARKET_IDS.filter((mp) => boxes[mp].tick.checked && !boxes[mp].tick.disabled),
    show: (mp) => { toggle(mp, true); boxes[mp].body.parentElement.scrollIntoView({ block: 'start', behavior: 'smooth' }); },
  };
}
