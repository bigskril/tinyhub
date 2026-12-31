// Identify & Value: photos in, what it is and what it sells for out. Keep it for later or turn it into an item.
import * as v from './lib/value.js';
import { AIS, chosenAi, noAi } from './lib/ai.js';
import { secrets } from './lib/ebay.js';
import { addFile, toBase64, deletePhoto, copiesOf } from './lib/photos.js';
import { CONDITIONS } from './lib/catalog.js';
import { send, el, button, link, field, select, icon, photo, usd, ago, toCheck } from './lib/ui.js';

const PLUS = 'M12 5v14M5 12h14', X = 'M7 7l10 10M17 7 7 17', CAM = 'M4 8h3l2-3h6l2 3h3v11H4ZM12 10a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7Z';
const dollars = (n) => usd(n).replace(/\.00$/, ''), range = (a, b) => (a === b ? dollars(a) : `${dollars(a)} – ${dollars(b)}`);
const PHONE = !!globalThis.PHONE, WEB = !!globalThis.WEB, thumbs = (list) => (PHONE ? el('div', {}, list) : list); // on a phone they scroll beside the big photo
const START = () => ({ id: '', photos: [], hint: '', r: null, value: null, sold: [] });

/** Suggested price, low and high for a listing form. now: what is known so far, { worth, value }. about(): the item as typed. use(n): puts a price in the form. */
export function pricer({ about, use, toast, now = {}, keep = () => {} }) {
  const node = el('div', { class: 'pricer' });
  const run = (label, during, fn) => button(label, async (e) => { e.target.disabled = true; e.target.textContent = during; try { await fn(); keep(); } catch (x) { toast(x.message, true); } draw(); });
  const estimate = async () => {
    const worth = await v.priceIdea({ ai: chosenAi(await secrets.get()), item: about() }), value = v.valueOf(worth, []);
    if (!value) throw new Error('The AI could not price this one. Add more details and try again.');
    Object.assign(now, { worth, value });
  };
  const sold = async () => {
    const x = v.valueOf(now.worth, await send('soldLike', { searches: [now.worth.search, now.worth.wider], brand: about().brand || '' }));
    if (x?.from === 'sold') now.value = x; else toast('Too few sold listings matched, so this is still the AI’s estimate.');
  };
  const tile = (label, n, best) => el('div', { class: best ? 'best' : '' }, el('span', { class: 'muted' }, label), el('b', {}, dollars(n)), el('button', { type: 'button', 'aria-label': `Use ${dollars(n)} as the price`, onclick: () => use(n) }, 'Use'));
  function draw() {
    const x = now.value;
    node.replaceChildren(...[
      x && el('div', { class: 'vworth' }, tile('Suggested price', x.list, true), tile('Low, for a quick sale', x.low), tile('High', x.high)),
      x && el('p', { class: 'muted' }, x.from === 'sold' ? `From ${x.n} sold Poshmark listings like it. An accepted offer can be lower than the price shown there.` : 'The AI’s own estimate, not real sales. Check sold listings before you rely on it.'),
      el('div', { class: 'row flinks' }, run(x ? 'Suggest again' : 'Suggest a price', 'Pricing…', estimate), x && !WEB && run('Check sold prices', 'Reading sold listings…', sold),
        x && v.valueLinks({ search: now.worth.search, name: about().title || '' }).slice(0, 2).map(([l, u]) => link(l, u)))].filter(Boolean));
  }
  draw();
  return { node, show(worth, value) { Object.assign(now, { worth, value: value || v.valueOf(worth, []) }); draw(); } };
}

export function valuePage({ act, toast, modal, closeModal, getState, redraw, openSetting, addItem }) {
  let now = START(), big = 0, busy = '', changedPhotos = false;
  const kept = () => new Set(getState().looks.flatMap((x) => x.photos));
  const forget = async (ids) => { const keep = kept(); for (const id of ids) if (!keep.has(id)) await Promise.all([id, ...copiesOf(id)].map(deletePhoto)).catch(() => {}); };
  const step = (t) => { busy = t; const p = document.getElementById('vsaid'); if (p && t) p.textContent = t; else redraw(); };

  async function add(files) {
    for (const f of files) {
      if (now.photos.length >= v.MOST) { toast(`${v.MOST} photos is the most.`, true); break; }
      try { now.photos.push(await addFile(f)); changedPhotos = true; } catch (e) { toast(e.message, true); }
    }
    redraw();
  }
  async function identify(careful) {
    if (busy) return;
    const ai = chosenAi(await secrets.get()), look = now;
    if (!ai.key) { toast(noAi(ai), true); return openSetting('ai'); }
    step('Looking at your photos…');
    try {
      const r = await v.identify({ ai, careful, hint: look.hint, images: await Promise.all(look.photos.slice(0, v.SENT).map((p) => toBase64(p))) });
      Object.assign(look, { r: v.cleanLook({ r }).r, sold: [] }); changedPhotos = false;
      await price(look);
    } catch (e) { toast(e.message, true); }
    step('');
  }
  // The AI's own numbers still count when Poshmark can't be read.
  async function price(look) {
    step('Finding sold listings like it…');
    const { search, wider, brand } = look.r; let why = '';
    if (!WEB) try { look.sold = await send('soldLike', { searches: [search, wider], brand }); } catch (e) { look.sold = []; why = e.message; }
    look.value = v.valueOf(look.r, look.sold);
    if (why) toast(`Sold listings could not be read: ${why}`, true);
    try { const id = await send('noteLook', { look }); if (id !== look.id) Object.assign(look, { id, recent: true }); } catch (e) { toast(`This lookup is not in your history: ${e.message}`, true); }
  }
  async function later() {
    const id = await act('saveLook', { look: now }, now.id && !now.recent ? 'Saved.' : 'Saved for later.');
    if (id) { now = START(); big = 0; redraw(); }
  }
  function toItem(look) {
    addItem({ ...v.asItem(look), worth: look.r, value: look.value, saved: async () => { if (look.id) await act('usedLook', { id: look.id }); if (now === look || now.id === look.id) { now = START(); big = 0; redraw(); } } });
  }
  function review() {
    const r = now.r, text = (k, label, max, hint) => field(label, el('input', { name: k, value: r[k], maxLength: max }), hint);
    const f = el('form', { onsubmit: async (e) => {
      e.preventDefault(); const look = now;
      Object.assign(look.r, Object.fromEntries(new FormData(f)), { because: 'Corrected by you', unsure: [], confidence: 100 });
      if (look.r.title && !look.r.title.toLowerCase().includes(look.r.brand.toLowerCase())) look.r.title = look.r.name.slice(0, 80);
      closeModal(); await price(look); step('');
    } }, el('div', { class: 'grid' }, el('div', { class: 'wide' }, text('name', 'What it is', 90)), text('brand', 'Brand', 60), text('category', 'Category', 60), text('size', 'Size', 40), text('era', 'Era', 40), field('Condition', select('condition', CONDITIONS.map((c) => [c, c]), r.condition)),
      el('div', { class: 'wide' }, text('search', 'Words to search sold listings for', 80, 'Brand and kind of item work best.'))),
    el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Save and look up prices'), button('Cancel', closeModal)));
    modal('Review identification', f);
  }

  // ---------- Parts of the page ----------

  const remote = (c) => { const i = el('img', { alt: '', loading: 'lazy', referrerPolicy: 'no-referrer', src: c.img }); i.onerror = () => i.remove(); return i; };
  function photosPanel() {
    const n = now.photos.length; big = Math.min(big, Math.max(0, n - 1));
    const pick = el('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: () => add(pick.files) });
    const shoot = el('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true, onchange: () => add(shoot.files) });
    const touch = matchMedia('(pointer: coarse)').matches, then = (input) => () => { closeModal(); input.click(); };
    const ask = () => (touch ? modal('Add photos', el('div', { class: 'row even' }, button('Take photo', then(shoot), 'primary'), button('Choose photos', then(pick)))) : pick.click());
    const chooser = n > 0 && el('div', { class: 'row vadd' }, el('button', { type: 'button', class: 'ico', disabled: !!busy, onclick: () => pick.click() }, icon(PLUS), 'Add photos'),
      touch && el('button', { type: 'button', class: 'ico', disabled: !!busy, onclick: () => shoot.click() }, icon(CAM), 'Take photo'));
    const over = (on) => (e) => { e.preventDefault(); e.currentTarget.classList.toggle('over', on); };
    const box = { type: 'button', disabled: !!busy, onclick: ask, ondragover: over(true), ondragleave: over(false), ondrop: (e) => { e.preventDefault(); if (!busy) add(e.dataTransfer.files); } };
    const hint = el('input', { value: now.hint, maxLength: 300, placeholder: 'Anything you know, like “neck tag says Talon zip”', oninput: (e) => { now.hint = e.target.value; } });
    const shots = [n ? el('button', { class: 'vbig', 'aria-label': 'Add more photos', title: 'Add more photos', ...box }, photo(now.photos[big], '', true)) : el('button', { class: 'drop vbig', ...box }, icon(CAM), el('b', {}, touch ? 'Tap to take or add photos' : 'Click to add photos, or drop them here'), el('span', {}, 'Front, back, tags and any flaws work best')),
      n > 0 && el('div', { class: 'vthumbs' }, thumbs(now.photos.map((id, i) => el('span', { class: i === big ? 'on' : '' }, el('button', { type: 'button', 'aria-label': `Show photo ${i + 1}`, 'aria-pressed': String(i === big), onclick: () => { big = i; redraw(); } }, photo(id)),
        !busy && el('button', { type: 'button', class: 'off', 'aria-label': `Remove photo ${i + 1}`, title: 'Remove', onclick: () => { now.photos = now.photos.filter((p) => p !== id); changedPhotos = true; forget([id]); redraw(); } }, icon(X))))))];
    const rest = [chooser, pick, shoot, el('p', { class: 'muted' }, `Up to ${v.MOST} photos, JPG or PNG. The AI looks at the first ${v.SENT}.`),
      field('Hint for the AI (optional)', hint),
      el('button', { type: 'button', class: 'primary vgo', disabled: !n || !!busy, onclick: () => identify(false) }, !PHONE && icon('M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM16 16l5 5'), busy ? 'Working…' : now.r ? 'Identify again' : 'Identify and value'),
      busy && el('p', { class: 'fsaid', id: 'vsaid', role: 'status' }, busy),
      n > 0 && !busy && button('Start over', () => { const old = now.photos; now = START(); big = 0; forget(old); redraw(); }, 'plain')];
    return PHONE ? [el('div', { class: `vshots${n ? ' many' : ''}` }, shots), el('div', { class: 'vleft' }, rest)] : [el('div', { class: 'vleft' }, shots, rest)];
  }
  const line = (l, x) => x && el('div', {}, el('span', { class: 'muted' }, l), el('b', {}, x));
  function idPanel() {
    const { r } = now, c = r.confidence;
    return el('section', { class: 'panel' }, el('div', { class: 'row' }, el('h2', { class: 'grow' }, 'AI Identification'), button('Review', review, 'plain')),
      el('div', { class: 'row vname' }, el('b', { class: 'grow' }, r.name), el('span', { class: `chip v${v.tone(c)}` }, `${c}% confidence`)),
      el('div', { class: 'facts' }, line('Brand', r.brand || 'Not certain'), line('Era', r.era), line('Category', r.category), line('Size', r.size), line('Condition', r.condition), line('Rarity', r.rarity)),
      el('div', { class: `meter v${v.tone(c)}`, role: 'progressbar', 'aria-label': 'How sure the AI is', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': c }, el('i', { style: `width:${c}%` })),
      el('p', { class: 'muted' }, [c >= 80 ? 'Strong match' : c >= 50 ? 'Possible match' : 'Weak match', r.because].filter(Boolean).join(': ')), toCheck(r.unsure),
      changedPhotos && el('p', { class: 'muted' }, 'The photos changed since this was identified.'),
      !r.careful && el('div', { class: 'row' }, el('span', { class: 'muted grow' }, c < 80 ? 'Not sure enough? Add a photo of the tag, or let the stronger AI look.' : 'The stronger AI can check it.'), el('button', { type: 'button', disabled: !!busy, onclick: () => identify(true) }, 'Look closer')));
  }
  function valuePanel() {
    const { r, value: x } = now;
    if (!x) return el('section', { class: 'panel' }, el('h2', {}, 'Value Estimate'), el('p', { class: 'muted' }, 'Nothing to base a price on yet. Try the search links below.'));
    return el('section', { class: 'panel' }, el('h2', {}, 'Value Estimate'),
      el('div', { class: 'vworth' }, r.retailLow > 0 && line('New today (AI estimate)', range(r.retailLow, r.retailHigh)), line('Resale value', range(x.low, x.high)), el('div', { class: 'best' }, el('span', { class: 'muted' }, 'Suggested listing price'), el('b', {}, dollars(x.list))), line('Quick-sale price', dollars(x.quick))),
      el('p', { class: 'muted' }, x.from === 'sold' ? `From ${x.n} sold Poshmark listings like it. An accepted offer can be lower than the price shown there.` : 'The AI’s own estimate: too few sold listings matched. Check the links before you buy.'));
  }
  const soldPanel = () => el('section', { class: 'panel' }, el('h2', {}, 'Sold listings like it'),
    now.sold.length ? el('div', { class: 'vsold' }, now.sold.slice(0, 6).map((c) => el('a', { href: c.url, target: '_blank', rel: 'noopener' }, el('span', { class: 'shot' }, c.img && remote(c)), el('span', { class: 'vt' }, c.title), el('span', { class: 'row' }, el('b', {}, c.price), el('span', { class: 'chip sold' }, 'Sold'))))) : el('p', { class: 'muted' }, PHONE ? 'Your PC can read these for you. On your phone, use the links.' : 'None were found that clearly match.'),
    el('div', { class: 'row flinks' }, el('span', { class: 'muted' }, 'Look for yourself:'), v.valueLinks(now.r).map(([l, u]) => link(l, u))));
  const openLook = (x) => { if (busy) return; now = structuredClone(x); big = 0; changedPhotos = false; redraw(); scrollTo(0, 0); };
  const recentRow = (x) => el('button', { type: 'button', class: 'recent', onclick: () => openLook(x) }, el('span', { class: 'shot' }, x.photos[0] ? photo(x.photos[0]) : icon(CAM)), el('span', { class: 'about' }, el('b', {}, x.r.name), el('span', { class: 'muted' }, `${x.value ? range(x.value.low, x.value.high) : 'No price yet'} · ${ago(x.at)}`)));
  const savedCard = (x) => el('div', { class: 'card vcard' }, el('button', { type: 'button', class: 'thumb', 'aria-label': `Open ${x.r.name}`, onclick: () => openLook(x) }, x.photos[0] ? photo(x.photos[0], '', true) : icon(CAM)),
    el('div', { class: 'about' }, el('b', {}, x.r.name), el('span', { class: 'price' }, x.value ? range(x.value.low, x.value.high) : 'No price yet'), el('span', { class: 'muted' }, `${x.r.confidence}% sure · looked up ${ago(x.at)}`),
      el('div', { class: 'row' }, button(PHONE ? 'Create listing' : 'Add to inventory', () => toItem(x), 'primary'), button('Delete', async () => { if (confirm(`Delete “${x.r.name}” and its photos?`) && await act('dropLook', { id: x.id }, 'Deleted.') && now.id === x.id) now = START(); redraw(); }, 'plain'))));

  // What will show up here, so the page is full before the first photo.
  const titled = (d, t) => el('div', { class: 'cardhead' }, icon(d), el('h3', {}, t)), soon = (label, best) => el('div', { class: best ? 'best' : '' }, el('span', { class: 'muted' }, label), el('b', {}, '–'));
  const preview = () => [
    el('section', { class: 'panel' }, titled(CAM, 'What it is'), el('p', { class: 'muted' }, 'Add photos and choose Identify and value. The AI names the item and says how sure it is.'), el('div', { class: 'facts' }, ['Brand', 'Era', 'Category', 'Size', 'Condition', 'Rarity'].map((l) => soon(l)))),
    el('section', { class: 'panel' }, titled('M12 2v20M17 7c-.8-1.700-2.600-2.500-5-2.500-3 0-5 1.300-5 3.600 0 5.400 10 2.400 10 7.800 0 2.300-2 3.600-5 3.600-2.600 0-4.600-.9-5.400-2.700', 'What it’s worth'), el('div', { class: 'vworth' }, soon('Resale value'), soon('Suggested listing price', true), soon('Quick-sale price'))),
    el('section', { class: 'panel vghost' }, titled('M3 12V4h8l10 10-8 8ZM7.500 8h.01', 'Sold listings like it'), el('div', { class: 'vsold', 'aria-hidden': 'true' }, Array.from({ length: 6 }, () => el('span', { class: 'shot' }, icon(CAM)))), el('p', { class: 'muted' }, 'Real sales of similar items show up here, so you can check the price yourself.'))];

  function view(tabs) {
    const saved = getState().looks.filter((x) => !x.recent), recent = v.recentLooks(getState()), [shots, rest] = photosPanel();
    const main = el('button', { type: 'button', class: 'primary', disabled: !!busy, onclick: () => toItem(now) }, PHONE ? 'Create listing' : 'Add to inventory now'), keep = el('button', { type: 'button', disabled: !!busy, onclick: later }, now.id && !now.recent ? 'Save changes' : PHONE ? 'Save' : 'Save for later');
    const doing = now.r && el('div', { class: 'row even vdo' }, PHONE ? [keep, main] : [main, keep]);
    const right = el('div', { class: 'vright' }, now.r ? [idPanel(), valuePanel(), PHONE ? [doing, soldPanel()] : [soldPanel(), doing],
      el('p', { class: 'muted' }, `AI estimates are a guide. They don’t prove an item is real or promise a price.`)]
      : !PHONE ? preview() : el('div', { class: 'panel empty' }, 'Add photos and choose Identify and value. You’ll see what it is, how sure the AI is, and what similar items sold for.'));
    return [el('div', { id: 'value' },
      el('div', { class: 'top' }, PHONE && el('span', { class: 'tile' }, icon(CAM)), el('div', { class: 'heading' }, el('h1', {}, PHONE ? 'Identify & Value' : 'Identify & Value an Item'), el('p', { class: 'muted' }, 'Upload photos to identify your find and estimate its resale potential.'))), tabs,
      el('div', { class: `vgrid${PHONE ? '' : ' glow'}` }, PHONE && now.r ? [shots, right, rest] : [shots, rest, right]),
      recent.length > 0 && [el('h2', {}, 'Recent lookups'), el('div', { class: 'recents' }, recent.map(recentRow))],
      saved.length > 0 && [el('h2', {}, `Saved for later (${saved.length})`), el('div', { class: 'cards' }, saved.map(savedCard))])];
  }
  return { view };
}
