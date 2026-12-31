// Bulk Listing: photos for many items, a few details, then AI writes each listing. Nothing is listed on a marketplace from here.
import { MARKETS, MARKET_IDS } from './lib/markets.js';
import * as cat from './lib/catalog.js';
import { addFile, toBase64 } from './lib/photos.js';
import { AIS, chosenAi, noAi, writeListing } from './lib/ai.js';
import { catList, sharedForm, siteForms } from './sites.js';
import { valueOf } from './lib/value.js';
import { pricer } from './value.js';
import { secrets } from './lib/ebay.js';
import { send, el, button, field, select, check, icon, photo, toCheck } from './lib/ui.js';

const MOST = 10;
const SPARK = 'm12 3 2 7 7 2-7 2-2 7-2-7-7-2 7-2Z', GEAR = 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.500v5M8 14.500v5', BACK = 'M19 12H5M11 6l-6 6 6 6';
const PICTURE = 'M4 5h16v14H4ZM4 16l5-5 4 4 2-2 5 4M15.500 9.500h.01', GRIP = 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01', CROSS = 'M7 7l10 10M17 7 7 17', PLUS = 'M12 5v14M5 12h14', UP = 'M12 16V4M7 9l5-5 5 5M4 20h16';
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const blank = () => ({ id: crypto.randomUUID(), photos: [], note: '', price: '', cost: '', sku: '', qty: '', weightOz: '', condition: '', out: null, error: '' });
const start = () => { const rows = Array.from({ length: 10 }, blank); return { step: 1, at: rows[0].id, rows }; };

// Every photo that unfinished rows are holding on to, here and in Quick Listing on the phone.
export async function bulkPhotos() { const { bulk, quick } = await chrome.storage.local.get(['bulk', 'quick']); return [...(bulk?.rows || []), ...(quick ? [quick.now, ...quick.rows] : [])].flatMap((r) => r.photos); }

export function bulkPage({ act, toast, modal, closeModal, slow, getState, go, refresh, openSetting, spreadsheet, saved, ebayOn }) {
  let b = start(), drag = null, timer, running = false, stop = false;
  const busy = new Map(); // photos still being read, by row
  const cards = new Map(); // the listing cards on screen, by row
  const prefs = () => cat.upgrade(getState()).settings;
  const used = () => b.rows.filter((r) => r.photos.length);
  const row = (id) => b.rows.find((r) => r.id === id);
  const numberOf = (r) => b.rows.indexOf(r) + 1;
  const keep = () => { clearTimeout(timer); timer = setTimeout(() => chrome.storage.local.set({ bulk: b }), 300); };
  const box = () => document.getElementById('bulk');
  const draw = () => { box()?.replaceChildren(...body()); };
  const step = (n) => { b.step = n; if (n > 1) defaults(); keep(); draw(); scrollTo(0, 0); };
  const glyph = (d, label, cls, onclick) => el('button', { type: 'button', class: cls, onclick }, icon(d), label);

  // ---------- 1. Photos ----------

  const picker = el('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: () => { const files = [...picker.files]; picker.value = ''; add(row(picker.row), files); } });
  const folder = el('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: () => { const files = [...folder.files]; folder.value = ''; byName(files); } });
  const pick = (r) => { b.at = r.id; draw(); picker.row = r.id; picker.click(); };

  async function add(r, files) {
    files = files.filter((f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic)$/i.test(f.name));
    if (!r || !files.length) return;
    const room = MOST - r.photos.length - (busy.get(r.id) || 0), take = files.slice(0, Math.max(0, room)), left = files.length - take.length;
    if (left) toast(`Item ${numberOf(r)} holds ${MOST} photos, so ${plural(left, 'photo')} ${left === 1 ? 'was' : 'were'} left out.`, true);
    b.at = r.id; busy.set(r.id, (busy.get(r.id) || 0) + take.length); draw();
    for (const f of take) {
      try { const id = await addFile(f); if (r.photos.length < MOST) r.photos.push(id); } catch (e) { toast(e.message, true); }
      busy.set(r.id, busy.get(r.id) - 1); keep(); if (b.step === 1) draw();
    }
  }
  // shirt_1.jpg and shirt_2.jpg share a row.
  function byName(files) {
    const groups = [...Map.groupBy(files, (f) => f.name.replace(/\.[^.]+$/, '').replace(/[\s_-]*\(?\d+\)?$/, '') || f.name).values()];
    for (const group of groups) {
      let r = b.rows.find((x) => !x.photos.length && !busy.get(x.id));
      if (!r) b.rows.push(r = blank());
      add(r, group);
    }
    if (groups.length) toast(`${plural(files.length, 'photo')} sorted into ${plural(groups.length, 'item')}.`);
  }
  function next(r) {
    const n = b.rows.indexOf(r) + 1;
    if (!b.rows[n]) b.rows.push(blank());
    b.at = b.rows[n].id; keep(); draw();
    const on = box().querySelector('.brow.on'); on.scrollIntoView({ block: 'nearest' }); on.querySelector('.fill').focus({ preventScroll: true });
  }
  function moveRow(r, to, focus) {
    const from = b.rows.indexOf(r);
    if (to < 0 || to >= b.rows.length || to === from) return;
    b.rows.splice(to, 0, ...b.rows.splice(from, 1)); keep(); draw();
    if (focus) box().querySelectorAll('.grip')[to].focus();
  }
  function movePhoto(from, n, to, at) {
    if (from !== to && to.photos.length >= MOST) return toast(`Item ${numberOf(to)} already has ${MOST} photos.`, true);
    const [id] = from.photos.splice(n, 1);
    to.photos.splice(Math.min(at, to.photos.length), 0, id); keep(); draw();
  }
  function removeRow(r) {
    if (r.photos.length && !confirm(`Remove item ${numberOf(r)} and its ${plural(r.photos.length, 'photo')}?`)) return;
    const n = b.rows.indexOf(r); b.rows.splice(n, 1);
    if (!b.rows.length) b.rows.push(blank());
    if (b.at === r.id) b.at = b.rows[Math.min(n, b.rows.length - 1)].id;
    keep(); draw();
  }
  const slotAt = (e) => { const s = e.target.closest?.('.slot'); return s ? Number(s.dataset.n) : MOST; };

  function photoRow(r) {
    const on = r.id === b.at, waiting = busy.get(r.id) || 0, full = r.photos.length + waiting >= MOST;
    const slot = (n) => {
      const id = r.photos[n], props = { class: `slot${id ? ' has' : ''}`, 'data-n': n };
      if (id) return el('div', { ...props, draggable: true, tabIndex: 0, title: 'Drag to move', 'aria-label': `Item ${numberOf(r)}, photo ${n + 1}. Use the left and right arrow keys to move it.`,
        ondragstart: (e) => { drag = { r, n }; e.dataTransfer.setData('text/plain', 'photo'); e.stopPropagation(); },
        onkeydown: (e) => { const to = { ArrowLeft: n - 1, ArrowRight: n + 1 }[e.key]; if (to == null || to < 0 || to >= r.photos.length) return; e.preventDefault(); movePhoto(r, n, r, to); box().querySelectorAll('.brow')[numberOf(r) - 1].querySelectorAll('.slot')[to].focus(); } },
      photo(id, ''), n === 0 && el('span', { class: 'tag' }, 'Cover'), el('button', { type: 'button', class: 'off', 'aria-label': `Remove photo ${n + 1}`, title: 'Remove', onclick: (e) => { e.stopPropagation(); r.photos.splice(n, 1); keep(); draw(); } }, icon(CROSS)));
      if (n < r.photos.length + waiting) return el('div', { ...props, class: 'slot wait', role: 'status' }, 'Adding…');
      return el('button', { ...props, type: 'button', tabIndex: n === r.photos.length ? 0 : -1, 'aria-label': `Add photos to item ${numberOf(r)}`, onclick: (e) => { e.stopPropagation(); pick(r); } }, icon(PICTURE));
    };
    const node = el('div', { class: `brow${on ? ' on' : ''}`, onclick: () => { if (b.at !== r.id) { b.at = r.id; keep(); draw(); } },
      ondragover: (e) => { e.preventDefault(); node.classList.add('over'); }, ondragleave: (e) => { if (!node.contains(e.relatedTarget)) node.classList.remove('over'); },
      ondrop: (e) => {
        e.preventDefault(); e.stopPropagation(); node.classList.remove('over'); const d = drag; drag = null;
        if (e.dataTransfer.files.length) return add(r, [...e.dataTransfer.files]);
        if (d?.row) moveRow(d.row, b.rows.indexOf(r)); else if (d) movePhoto(d.r, d.n, r, slotAt(e));
      } },
    el('div', { class: 'bhead' }, el('button', { type: 'button', class: 'grip', draggable: true, title: 'Drag to reorder', 'aria-label': `Move item ${numberOf(r)}. Use the up and down arrow keys.`, ondragstart: (e) => { drag = { row: r }; e.dataTransfer.setData('text/plain', 'row'); }, onkeydown: (e) => { const by = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (by) { e.preventDefault(); moveRow(r, b.rows.indexOf(r) + by, true); } } }, icon(GRIP)), el('b', {}, `Item ${numberOf(r)}`)),
    el('div', { class: 'slots' }, Array.from({ length: MOST }, (_, n) => slot(n))),
    el('button', { type: 'button', class: 'gone', 'aria-label': `Remove item ${numberOf(r)}`, title: 'Remove this row', onclick: (e) => { e.stopPropagation(); removeRow(r); } }, icon(CROSS)),
    on && el('div', { class: 'bfoot' }, el('span', { class: 'muted grow' }, full ? 'This item is full.' : `${r.photos.length} of ${MOST} photos`), el('button', { type: 'button', class: 'fill', disabled: full, onclick: (e) => { e.stopPropagation(); pick(r); } }, `Add photos to item ${numberOf(r)}`), button('Next item', (e) => { e.stopPropagation(); next(r); }, 'primary')));
    return node;
  }

  const toReview = () => el('button', { type: 'button', class: 'primary', disabled: !used().length || [...busy.values()].some((n) => n > 0), onclick: () => step(2) }, 'Next: Review & Edit');
  function photosStep() {
    const list = used();
    return [el('div', { class: 'panel', ondragover: (e) => e.preventDefault(), ondrop: (e) => { e.preventDefault(); if (e.dataTransfer.files.length) add(row(b.at), [...e.dataTransfer.files]); } },
      el('div', { class: 'row' }, el('div', { class: 'grow' }, el('h3', {}, 'Upload Item Photos'), el('p', { class: 'muted' }, `Add up to ${MOST} photos per item (front, back, tag, details). They fill the highlighted row, then press Next item for the row below. Each row becomes its own listing.`)),
        glyph(PLUS, 'Add Row', 'ico', () => { b.rows.push(blank()); keep(); draw(); }), glyph(UP, 'Upload Photos', 'ico primary', () => { const r = row(b.at); if (r.photos.length >= MOST) return toast(`Item ${numberOf(r)} is full. Press Next item first.`, true); pick(r); })),
      el('div', { class: 'brows' }, b.rows.map(photoRow)),
      glyph(PLUS, 'Add Another Row', 'ico another', () => { b.rows.push(blank()); keep(); draw(); }),
      el('div', { class: 'row', style: 'margin-top:12px' }, el('span', { class: 'muted' }, 'Other ways to add:'), button('Sort many photos by file name', () => folder.click(), 'plain'), button('Paste from a spreadsheet', spreadsheet, 'plain'), list.length > 0 && button('Start over', () => { if (confirm('Clear every row on this page?')) { b = start(); chrome.storage.local.set({ bulk: b }); draw(); } }, 'plain'))),
    el('div', { class: 'foot' }, el('span', { class: 'muted grow' }, list.length ? `${plural(list.length, 'item')}, ${plural(list.reduce((n, r) => n + r.photos.length, 0), 'photo')}` : 'Add photos to at least one row.'), toReview())];
  }

  // ---------- 2. Details AI can't see ----------

  // Your listing settings fill whatever is still empty, once per row.
  function defaults() {
    const p = prefs().listing, fresh = used().filter((r) => !r.set);
    const need = fresh.filter((r) => !r.sku), skus = cat.nextSkus(getState(), p.skuPrefix, need.length, b.rows.map((r) => r.sku));
    need.forEach((r, n) => { r.sku = skus[n]; });
    for (const r of fresh) { r.condition ||= p.condition; r.weightOz ||= p.weightOz ?? ''; r.set = true; }
  }
  const input = (o, k, more = {}) => el('input', { value: o[k] ?? '', ...more, oninput: (e) => { o[k] = e.target.value; keep(); } });
  const money = { type: 'number', min: 0, step: 0.01, placeholder: '0.00' };
  const strip = (r) => el('div', { class: 'bstrip' }, r.photos.map((id) => photo(id, '')));
  const conditions = (o, any) => { const s = select('condition', [...(any ? [['', 'Let AI decide']] : []), ...cat.CONDITIONS.map((c) => [c, c])], o.condition || ''); s.onchange = () => { o.condition = s.value; keep(); }; return s; };

  const toListings = () => el('button', { type: 'button', class: 'primary', onclick: () => { if ([...box().querySelectorAll('input')].every((x) => x.reportValidity())) step(3); } }, 'Next: Generate Listings');
  function reviewStep() {
    const list = used();
    return [el('p', { class: 'muted' }, 'Check that each item has the right photos, then add what they don’t show. Everything here is optional.'),
      list.map((r) => el('div', { class: 'panel' }, el('div', { class: 'row' }, el('h3', { class: 'grow' }, `Item ${numberOf(r)}`), button('Change photos', () => { b.at = r.id; step(1); box().querySelector('.brow.on')?.scrollIntoView({ block: 'center' }); }, 'plain')), strip(r),
        el('div', { class: 'grid' }, el('div', { class: 'wide' }, field('Notes for AI', input(r, 'note', { placeholder: 'Flaws, measurements, or anything else the photos don’t show', maxLength: 600 }))),
          field('Price', input(r, 'price', money)), field('What you paid', input(r, 'cost', money)), field('SKU', input(r, 'sku', { maxLength: 60 })), field('Quantity', input(r, 'qty', { type: 'number', min: 1, step: 1, placeholder: '1' })), field('Weight (oz)', input(r, 'weightOz', { type: 'number', min: 0, step: 0.1 })), field('Condition', conditions(r, true))))),
      el('div', { class: 'foot' }, button('Back', () => step(1)), toListings())];
  }

  // ---------- 3. The listings ----------

  const ready = () => used().filter((r) => r.out);
  let ai = { id: 'claude', key: '' };
  const readAi = async () => { ai = chosenAi(await secrets.get()); };
  const withFooter = (text) => { const { footer } = prefs().listing; return footer && !text.includes(footer) ? `${text}\n\n${footer}`.trim() : text; };

  async function write(r) {
    const w = prefs().writing;
    r.error = ''; r.writing = true; redo(r);
    try {
      const images = await Promise.all(r.photos.slice(0, w.photos).map((id) => toBase64(id)));
      const { worth, ...out } = await writeListing({ use: 'bulk', ai, images, style: w, hints: [r.note, r.condition && `Condition: ${r.condition}`].filter(Boolean).join('. ') });
      r.out = { ...out, condition: r.condition || out.condition, description: withFooter(out.description) }; r.est = { worth, value: valueOf(worth, []) };
    } catch (e) { r.error = e.message; } finally { delete r.writing; keep(); redo(r); }
  }
  async function writeAll() {
    await readAi();
    if (!ai.key) { toast(noAi(ai), true); return openSetting('ai'); }
    const todo = used().filter((r) => !r.out);
    running = true; stop = false; draw();
    // Three at a time. A bad key or an empty balance would fail them all, so the first failure of each three ends the run.
    for (let i = 0; i < todo.length && !stop; i += 3) { const now = todo.slice(i, i + 3); await Promise.all(now.map(write)); if (now.every((r) => r.error)) break; }
    running = false; draw();
    const bad = todo.filter((r) => r.error).length;
    toast(bad ? `${plural(bad, 'item')} couldn’t be written. The reason is on each one.` : stop ? 'Stopped.' : 'Listings are ready. Read them before you save.', bad > 0);
  }
  const byHand = (r) => { r.out = { title: '', description: withFooter(''), brand: '', size: '', color: '', category: '', condition: r.condition || 'Good', aspects: {}, unsure: [] }; r.error = ''; keep(); redo(r); foot(); };

  // The same boxes for each marketplace as when you edit one item. What you tick here is where this item goes.
  function shops(r) {
    const o = r.out, n = (v) => (v === '' || v == null ? null : Number(v)); let forms = null;
    const draft = () => ({ title: o.title, d: { ...o, photos: r.photos, price: n(r.price), weightOz: n(r.weightOz), prices: o.prices || {}, sites: forms?.value() || o.sites || {} } });
    const cats = el('div', { class: 'chips' }), number = input(o, 'ebayCategory');
    const ebay = el('div', {}, el('div', { class: 'row', style: 'margin-top:12px' }, field('Category number', number), slow('Suggest from title', 'Looking…', async () => {
      cats.replaceChildren(...(await send('ebayCategories', { q: o.title })).map((c) => button(c.name, () => { number.value = o.ebayCategory = c.id; cats.replaceChildren(el('span', { class: 'muted' }, c.name)); forms.refresh(); }, 'chip')));
    })), cats);
    forms = siteForms({ state: getState, draft, item: () => ({ status: 'active', markets: [], links: {}, d: { sites: o.sites, prices: o.prices } }), ebay, ebayOn, ticked: r.to || prefs().listing.sites, actions: () => null });
    const keepIt = () => { o.sites = forms.value(); o.prices = Object.fromEntries([...forms.node.querySelectorAll('input[name^="p-"]')].filter((x) => x.value !== '').map((x) => [x.name.slice(2), Number(x.value)])); r.to = forms.picked(); keep(); foot(); };
    forms.node.oninput = forms.node.onchange = forms.node.onclick = keepIt;
    const shared = sharedForm({ all: o.all ||= {}, draft, changed: () => { forms.refresh(); keep(); } });
    shared.draw();
    return { node: el('div', {}, el('h3', { style: 'margin-top:16px' }, 'For every marketplace'), el('p', { class: 'muted' }, 'Fill these in once and every marketplace that asks for them gets them. The names under each box show which ones do. Anything you change inside one marketplace stays just for that one.'), shared.node, el('h3', { style: 'margin-top:16px' }, 'Marketplaces'), el('p', { class: 'muted' }, 'Tick where this item goes. Red shows what a marketplace still needs.'), forms.node), refresh: () => { forms.refresh(); shared.refresh(); } };
  }
  const goes = (r) => r.to || prefs().listing.sites;
  function listing(r) {
    const o = r.out, count = el('small', {}), tally = () => { count.textContent = `${o.title.length} of 80 characters`; };
    const cost = input(r, 'price', money), prices = o && pricer({ toast, keep, now: r.est ||= {}, about: () => o, use: (n) => { r.price = cost.value = String(n); keep(); sites.refresh(); } });
    const sites = o && shops(r);
    let title;
    if (o) { title = el('input', { value: o.title, maxLength: 140, oninput: () => { o.title = title.value; tally(); keep(); } }); tally(); }
    return el('div', { class: 'panel blist', oninput: () => sites?.refresh(), onchange: () => sites?.refresh() }, el('div', { class: 'row' }, el('h3', { class: 'grow' }, `Item ${numberOf(r)}`),
      r.writing ? el('span', { class: 'state wait', role: 'status' }, 'Writing') : r.error ? el('span', { class: 'state bad' }, 'Not written') : o ? el('span', { class: 'state good' }, 'Ready') : el('span', { class: 'state off' }, 'Waiting'),
      !r.writing && !running && (o || r.error) && button(o ? 'Write again' : 'Try again', async () => { await readAi(); if (!ai.key) return toast(noAi(ai), true); await write(r); foot(); }, 'plain'), !o && !r.writing && button('Write it myself', () => byHand(r), 'plain')),
    strip(r), r.error && el('p', { class: 'error' }, r.error),
    o && [toCheck(o.unsure, true),
      el('div', { class: 'grid' }, el('div', { class: 'wide' }, field('Title', title), count), el('div', { class: 'wide' }, field('Description', el('textarea', { value: o.description, oninput: (e) => { o.description = e.target.value; keep(); } }))),
        field('Price', cost), field('Brand', input(o, 'brand')), field('Size', input(o, 'size')), field('Color', input(o, 'color')), field('Material', input(o.aspects ||= {}, 'Material')), el('div', { class: 'wide' }, field('Category', input(o, 'category', { list: 'cats-depop', placeholder: 'Men > Tops > Hoodies' }), 'Pick one from the list and Depop and Poshmark both get theirs.')), field('Condition', conditions(o))), prices.node, sites.node]);
  }
  const redo = (r) => { const old = cards.get(r.id); if (!old?.isConnected) return; const now = listing(r); cards.set(r.id, now); old.replaceWith(now); };

  async function save(list) {
    const ok = ready(), bad = ok.find((r) => !r.out.title.trim());
    if (bad) { cards.get(bad.id).querySelector('input').focus(); throw new Error(`Item ${numberOf(bad)} needs a title.`); }
    const { label } = prefs().listing;
    const ids = await send('addItems', { items: ok.map((r) => { const { title, unsure, ...d } = r.out; return { title, sku: r.sku, qty: r.qty, d: { ...d, photos: r.photos, price: r.price, cost: r.cost, weightOz: r.weightOz, labels: [label], notes: unsure?.length ? `Check: ${unsure.join(', ')}` : '' } }; }) });
    b.rows = b.rows.filter((r) => !ok.includes(r));
    const left = used().length;
    if (!left) b = start(); else b.at = b.rows[0].id;
    clearTimeout(timer); await chrome.storage.local.set({ bulk: b });
    await refresh(); saved(ids, list ? new Map(ids.map((id, n) => [id, goes(ok[n])])) : null);
    toast(`${plural(ids.length, 'item')} saved.${left ? ` ${plural(left, 'item')} still on the Bulk Listing page.` : ''}`);
  }
  function footer() {
    const n = ready().length, sites = MARKET_IDS.filter((mp) => ready().some((r) => goes(r).includes(mp)));
    return el('div', { class: 'foot', id: 'bulkfoot' }, el('button', { type: 'button', disabled: running, onclick: () => step(2) }, 'Back'), !running && n > 0 && [slow(`Save ${plural(n, 'item')}`, 'Saving…', () => save(false), 'primary'), sites.length > 0 && slow(`Save, then list on ${sites.map((m) => MARKETS[m].name).join(', ')}…`, 'Saving…', () => save(true))]);
  }
  const foot = () => document.getElementById('bulkfoot')?.replaceWith(footer());

  function generateStep() {
    const list = used(), todo = list.filter((r) => !r.out).length, w = prefs().writing;
    cards.clear(); for (const r of list) cards.set(r.id, listing(r));
    return [(todo > 0 || running) && el('div', { class: 'panel row' }, el('div', { class: 'grow' }, el('h3', {}, running ? 'Writing your listings' : `${plural(todo, 'item')} to write`), el('p', { class: 'muted' }, running ? 'You can open other tabs in Flow State while this runs. Keep this page open.' : `Up to ${plural(w.photos, 'photo')} for each item ${w.photos === 1 ? 'is' : 'are'} sent to the AI you chose, billed to your own key.`)),
      running ? button('Stop', (e) => { stop = true; e.target.disabled = true; }) : glyph(SPARK, `Generate ${plural(todo, 'listing')}`, 'ico primary', () => writeAll().catch((e) => { running = false; draw(); toast(e.message, true); }))),
    [...cards.values()], catList('depop'), el('p', { class: 'muted' }, 'Saved items go to Not listed yet. Nothing goes on a marketplace until you choose to list it.'), footer()];
  }

  // ---------- Settings ----------

  async function aiSettings() {
    await readAi();
    const w = prefs().writing, keys = await secrets.get();
    const f = el('form', { onsubmit: async (e) => {
      e.preventDefault(); const x = f.elements;
      await secrets.set({ ai: x.ai.value });
      if (await act('saveSettings', { settings: { writing: { length: x.length.value, tone: x.tone.value, photos: x.photos.value, tags: x.tags.checked, always: x.always.value } } }, 'AI settings saved.')) { await refresh(); closeModal(); draw(); }
    } },
    el('fieldset', {}, el('legend', {}, 'Write with'), el('div', { class: 'spans' }, Object.entries(AIS).map(([id, a]) => el('label', {}, el('input', { type: 'radio', name: 'ai', value: id, checked: ai.id === id }), `${a.name}${keys[id] || ai.url ? '' : ' (no key yet)'}`)))),
    el('div', { class: 'grid' }, field('Description length', select('length', Object.entries(cat.LENGTHS), w.length)), field('Style', select('tone', Object.entries(cat.TONES), w.tone)), field('Photos sent for each item', el('input', { name: 'photos', type: 'number', min: 1, max: MOST, required: true, value: w.photos }), 'More photos cost a little more.')),
    el('div', { style: 'margin:16px 0' }, check('tags', 'End descriptions with 3 to 5 hashtags', w.tags)),
    field('Always tell the AI', el('textarea', { name: 'always', maxLength: 600, value: w.always, placeholder: 'Mention that the item comes from a smoke-free home. List measurements in inches.', style: 'min-height:80px' })),
    el('p', { class: 'muted' }, 'These also apply to Write with AI when you edit one item. It never guesses a brand, size or measurement.'),
    el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Save'), button('Cancel', closeModal), button('Add or change a key', () => { closeModal(); openSetting('ai'); }, 'plain')));
    modal('AI Settings', f);
  }
  function listingSettings() {
    const p = prefs().listing;
    const f = el('form', { onsubmit: async (e) => {
      e.preventDefault(); const x = f.elements;
      if (!await act('saveSettings', { settings: { listing: { condition: x.condition.value, weightOz: x.weightOz.value, skuPrefix: x.skuPrefix.value, label: x.label.value, footer: x.footer.value, sites: MARKET_IDS.filter((m) => x[m].checked) } } }, 'Listing settings saved.')) return;
      await refresh(); for (const r of b.rows) delete r.set; // fills boxes that are still empty
      if (b.step > 1) defaults(); keep(); closeModal(); draw();
    } }, el('p', { class: 'muted' }, 'Filled in for every item you add here. You can change them on each item.'),
    el('div', { class: 'grid' }, field('Condition', select('condition', [['', 'Let AI decide'], ...cat.CONDITIONS.map((c) => [c, c])], p.condition)), field('Weight (oz)', el('input', { name: 'weightOz', type: 'number', min: 0, step: 0.1, value: p.weightOz ?? '' })),
      field('SKU starts with', el('input', { name: 'skuPrefix', maxLength: 20, value: p.skuPrefix, placeholder: 'B-' }), 'Flow State continues from your highest number.'), field('Label', el('input', { name: 'label', maxLength: 40, value: p.label, placeholder: 'Optional' }))),
    el('div', { style: 'margin:16px 0' }, field('Add to the end of every description', el('textarea', { name: 'footer', maxLength: 1000, value: p.footer, placeholder: 'Ships within 1 business day. Bundle to save.', style: 'min-height:80px' }))),
    el('fieldset', {}, el('legend', {}, 'Where you usually list'), el('div', { class: 'grid' }, MARKET_IDS.map((m) => check(m, MARKETS[m].name, p.sites.includes(m)))), el('small', {}, 'Adds a button that saves and then opens the listing choices with these ticked.')),
    el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Save'), button('Cancel', closeModal)));
    modal('Listing Settings', f);
  }

  // ---------- Page ----------

  const STEPS = ['Upload Photos', 'Review & Edit', 'Generate Listings'];
  function body() {
    if (b.step > 1 && !used().length) b.step = 1;
    return [picker, folder,
      el('div', { class: 'row', style: 'margin-bottom:18px' }, glyph(BACK, 'Back to listings', 'ico plain', () => go('todo')), el('span', { class: 'grow' }), glyph(SPARK, 'AI Settings', 'ico spark', aiSettings), glyph(GEAR, 'Listing Settings', 'ico', listingSettings), b.step === 1 ? toReview() : b.step === 2 && toListings()),
      el('div', { class: 'heading' }, el('h1', { class: 'btitle' }, icon(SPARK), 'Bulk Generate Listings with AI'), el('p', { class: 'muted' }, 'Upload photos for multiple items and let AI create optimized listings for each one.')),
      el('ol', { class: 'steps' }, STEPS.map((l, n) => el('li', {}, el('button', { type: 'button', 'aria-current': b.step === n + 1 ? 'step' : null, disabled: running || (n > 0 && !used().length), onclick: () => step(n + 1) }, el('span', {}, String(n + 1)), l)))),
      ...[photosStep, reviewStep, generateStep][b.step - 1]().flat(2).filter(Boolean)];
  }
  return {
    load: async () => { const { bulk } = await chrome.storage.local.get('bulk'); if (bulk?.rows?.length) { b = bulk; for (const r of b.rows) delete r.writing; if (!row(b.at)) b.at = b.rows[0].id; } },
    view: () => [el('div', { id: 'bulk' }, body())],
  };
}
