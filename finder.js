// Inventory Finder: AI looks up which brands sell, shows what to look for, and you keep your own lists for the thrift store.
import * as f from './lib/finder.js';
import { AIS, chosenAi, noAi } from './lib/ai.js';
import { secrets } from './lib/ebay.js';
import { addFile } from './lib/photos.js';
import { base64 } from './lib/video.js';
import { send, el, button, link, field, select, check, icon, photo, download, ago } from './lib/ui.js';

const D = { pen: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM16 16l5 5', save: 'M6 4h12v17l-6-4.500L6 21Z', file: 'M12 4v12M7 11l5 5 5-5M4 20h16', book: 'M5 4h14v16H5zM9 8h6M9 12h6M9 16h3', tag: 'M3 12V4h8l10 10-8 8ZM7.500 8h.01', shirt: 'm8 4-5 3 2 4 2-1v10h10V10l2 1 2-4-5-3c-.600 1.500-2 2.500-4 2.500S8.600 5.500 8 4Z', x: 'M7 7l10 10M17 7 7 17', plus: 'M12 5v14M5 12h14', up: 'm4 17 6-6 4 4 6-8M15 7h5v5', flat: 'M4 12h16', down: 'm4 7 6 6 4-4 6 8M15 17h5v-5' };
const RACK = `<svg xmlns="http://www.w3.org/2000/svg" class="rack" viewBox="0 0 330 104" aria-hidden="true"><path class="r1" d="M14 100V14h302v86M4 100h20M306 100h20"/>${[[40, 'k1'], [82, 'k2'], [124, 'k3'], [206, 'k2'], [248, 'k1'], [290, 'k4']].map(([x, k]) => `<path class="r2" d="M${x} 14v7l-15 9h30l-15-9"/><path class="${k}" d="M${x - 9} 27l-10 7 4 9 5-2v41h20V41l5 2 4-9-10-7c-2 4-5 5-9 5s-7-1-9-5Z"/>`).join('')}<path class="r2" d="M165 14v9M147 32l18-9 18 9"/><rect class="r3" x="136" y="32" width="58" height="50" rx="6"/><text x="165" y="48">THRIFT</text><text x="165" y="61">SOURCE</text><text x="165" y="74">RESELL</text></svg>`;
const art = () => document.importNode(new DOMParser().parseFromString(RACK, 'image/svg+xml').documentElement, true);
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const act2 = (d, label, onclick, cls) => el('button', { type: 'button', class: `ico ${cls || ''}`, onclick }, icon(d), label);

export function finderPage({ act, toast, modal, closeModal, slow, getState, setGuard, show, redraw, openSetting }) {
  const form = structuredClone(f.START), lastCount = Number(localStorage.findCount);
  if (f.COUNTS.includes(lastCount)) form.count = lastCount;
  let open = '', page = 0, size = 10, running = null, said = '', list = '', noteGuard = null, filling = '', began = 0;
  // A new search shows up once its pictures and tags are in, all at once.
  const finds = () => getState().finds.filter((x) => !(running && x.at >= began)), current = () => finds().find((x) => x.id === open) || finds()[0];

  // ---------- Search ----------

  const progress = (t) => { said = t; const p = document.getElementById('fsaid'); if (p) p.textContent = t; };
  async function run() {
    if (running) return;
    if (filling) return toast('Pictures are still being added to your last search. Try again when that is done.', true);
    const now = chosenAi(await secrets.get());
    if (!now.key) { toast(noAi(now), true); return openSetting('ai'); }
    running = new AbortController(); began = Date.now(); progress('Starting the search…'); redraw();
    try {
      let market = [];
      if (!globalThis.WEB && f.marketPages(form).length) { progress('Reading what Depop, Poshmark and TikTok show now…'); market = await send('readMarket', { options: form }).catch((e) => { toast(e.message, true); return []; }); running.signal.throwIfAborted(); }
      const find = await f.findBrands({ ai: now, options: form, market, step: progress, signal: running.signal }), missed = [...new Set(market.filter((p) => !p.cards?.length && !market.some((x) => x.place === p.place && x.cards?.length)).map((p) => f.PLACES[p.place][0]))];
      const id = await act('addFind', { find });
      if (id) { await fill(id, running.signal); open = id; page = 0; toast(`${plural(find.rows.length, 'brand')} found.${missed.length ? ` Nothing could be read on ${missed.join(' or ')}.` : ''}`); }
    } catch (e) { toast(e.name === 'AbortError' ? 'Search stopped. What it had used so far is still billed.' : e.message, e.name !== 'AbortError'); } finally { running = null; said = ''; redraw(); }
  }
  // Pictures and tags for every brand of a search. Stopping keeps what is there already.
  const bare = (b) => !b.pics.some((p) => p.kind !== 'item');
  async function fill(id, signal) {
    if (filling) return;
    filling = id; await redraw();
    const where = { find: id }, todo = (f.placeOf(getState(), where)?.rows || []).filter(bare), jobs = []; let why = '';
    try {
      for (const [n, b] of todo.entries()) {
        if (signal?.aborted) break;
        progress(`Getting pictures and tags: ${n + 1} of ${todo.length}`);
        const got = await send('brandPhotos', { brand: b.brand, item: b.items[0] || '' });
        // The AI looks at these while the next brand is opened.
        if (got.found.length) jobs.push(pickPics(got, b.brand).then(async (r) => {
          why ||= r.why;
          await send('editBrand', { where, id: b.id, edit: { pics: r.pics } }); await redraw();
          if (document.getElementById('dialog').open && document.getElementById('fbrand')?.dataset.id === b.id) brandDialog(where, b.id);
        }));
      }
    } catch (e) { why = e.message; }
    if (jobs.length) progress('Picking out the tags…');
    for (const r of await Promise.allSettled(jobs)) if (r.reason) why ||= r.reason.message;
    filling = ''; await redraw();
    if (why) toast(why, true);
  }
  const itemPic = (c) => ({ kind: 'item', url: c.img, from: c.url, label: [c.live ? 'For sale' : 'Sold', c.price, c.size].filter(Boolean).join(' · ') });
  function searchPanel() {
    const pick = (key, options, label, number) => { const s = select(key, options.map((o) => (Array.isArray(o) ? o : [o, o])).map(([v, l]) => [String(v), l]), String(form[key])); s.onchange = () => { form[key] = number ? Number(s.value) : s.value; if (key === 'count') localStorage.findCount = form.count; }; return field(label, s); };
    return el('form', { class: 'panel fsearch', onsubmit: (e) => { e.preventDefault(); run(); } },
      el('div', { class: 'fask' }, el('div', { class: 'wide' }, field('What are you looking for?', el('input', { type: 'search', value: form.q, maxLength: 300, placeholder: 'Leave empty for everything, or try: 90s outdoor jackets', oninput: (e) => { form.q = e.target.value; } }))), pick('count', f.COUNTS.map((n) => [n, `${n} brands`]), 'Result count', true),
        running ? button('Stop', () => running.abort(), 'fgo') : el('button', { class: 'primary ico fgo' }, icon(D.search), 'Find inventory')),
      el('fieldset', {}, el('legend', {}, 'Search sources'), el('div', { class: 'chips' }, Object.entries(f.PLACES).map(([k, [l]]) => el('label', { class: 'pickchip' }, el('input', { type: 'checkbox', checked: form.places.includes(k), onchange: (e) => { form.places = Object.keys(f.PLACES).filter((x) => (x === k ? e.target.checked : form.places.includes(x))); } }), l)))),
      el('div', { class: 'grid' }, pick('kind', f.KINDS, 'Category'), pick('who', Object.entries(f.WHO), 'Gender'), pick('size', f.SIZES, 'Size focus'), pick('days', Object.entries(f.SPANS), 'Timeframe', true)),
      el('label', { class: 'check', style: 'margin-top:14px' }, el('input', { type: 'checkbox', class: 'switch', checked: form.tips, onchange: (e) => { form.tips = e.target.checked; } }), 'Include thrift tips'),
      running && el('p', { class: 'fsaid', role: 'status', id: 'fsaid' }, said), running && el('p', { class: 'muted' }, 'This can take a few minutes. You can use other Flow State pages while it runs, but keep this tab open.'));
  }

  // ---------- Parts of a brand ----------

  const dots = (b, names) => el('span', { class: 'dots' }, b.colors.map((c) => { const d = f.dotOf(c); return el('span', { class: 'dot', title: c }, d ? el('i', { style: `background:${d}` }) : null, el('span', { class: d && !names ? 'hush' : '' }, c)); }));
  const who = (b) => el('span', { class: 'whos' }, b.who.map((w) => el('span', { class: `who ${w}`, title: f.WHO[w] }, el('span', { 'aria-hidden': 'true' }, w), el('span', { class: 'hush' }, f.WHO[w]))));
  const trend = (b) => (b.trend ? el('span', { class: `trend ${f.TRENDS[b.trend]}`, title: b.change ? 'As stated on a page it found' : 'The AI’s reading of the pages it found' }, icon(D[f.TRENDS[b.trend]]), b.change || b.trend) : '');
  const picture = (p, big) => {
    if (p.id) return photo(p.id, p.label || '', true);
    const img = el('img', { alt: p.label || '', loading: 'lazy', referrerPolicy: 'no-referrer', src: big ? p.url : p.small || p.url });
    img.onerror = () => { if (img.src !== p.url) img.src = p.url; else img.replaceWith(el('span', { class: 'gone muted' }, 'Picture is gone')); };
    return img;
  };
  const face = (b) => { const p = b.pics.find((x) => x.kind === 'item') || b.pics.find((x) => x.kind === 'tag'); return el('span', { class: 'thumb' }, p ? picture(p) : el('b', { 'aria-hidden': 'true' }, (b.brand.match(/[\p{L}\p{N}]/u)?.[0] || '•').toUpperCase())); };

  // ---------- Results ----------

  function results() {
    const x = current(), all = finds();
    if (!x) return [el('div', { class: 'panel empty' }, 'No searches yet. Results show each brand’s best sellers, colors, sizes and who buys them. Click a brand for pictures and its tag.')];
    const o = x.options, pages = Math.ceil(x.rows.length / size); page = Math.min(page, pages - 1);
    const past = select('past', all.map((a) => [a.id, `${a.options.q || a.options.kind}, ${ago(a.at)}`]), x.id); past.setAttribute('aria-label', 'Past searches'); past.onchange = () => { open = past.value; page = 0; redraw(); };
    const per = select('per', ['10', '25', '50'].map((n) => [n, `${n} rows`]), String(size)); per.setAttribute('aria-label', 'Rows on a page'); per.onchange = () => { size = Number(per.value); page = 0; redraw(); };
    const top = [...x.rows.reduce((m, r) => m.set(r.category || 'Other', (m.get(r.category || 'Other') || 0) + 1), new Map())].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k);
    const line = (l, v) => el('div', {}, el('span', { class: 'muted' }, l), el('b', {}, v));
    return [
      el('div', { class: 'row fhead' }, el('h2', { class: 'grow' }, `Top ${plural(x.rows.length, 'brand')} to source`), all.length > 1 && past, filling === x.id ? el('span', { class: 'muted', role: 'status' }, `Getting pictures and tags… ${x.rows.filter((b) => !bare(b)).length} of ${x.rows.length}`) : !filling && !running && x.rows.some(bare) && button('Get pictures and tags', () => fill(x.id)), act2(D.save, 'Save list', () => saveDialog(x.rows, x.options.q || 'Brands to source')), act2(D.file, 'Export CSV', () => csv(x.rows)), act2(D.book, 'Saved lists', () => show('lists'))),
      el('div', { class: 'panel fsum' }, el('p', {}, x.summary), el('div', { class: 'facts' }, line('Pages found', String(x.read)), line('Web searches', String(x.searches)), line('Top categories', top.join(', ')), line('Timeframe', f.SPANS[o.days]))),
      el('div', { class: 'tablewrap finds' }, el('table', {}, el('thead', {}, el('tr', {}, ['#', 'Brand', 'High-demand products', 'Colors', 'For', 'Sizes to look for', 'Trend', ''].map((h) => el('th', {}, h || el('span', { class: 'hush' }, 'Save'))))),
        el('tbody', {}, x.rows.slice(page * size, (page + 1) * size).map((b, n) => el('tr', { onclick: (e) => { if (!e.target.closest('button, a')) brandDialog({ find: x.id }, b.id); } },
          el('td', { class: 'muted' }, String(page * size + n + 1)), el('td', {}, el('span', { class: 'fbrand' }, face(b), el('button', { type: 'button', class: 'title', onclick: () => brandDialog({ find: x.id }, b.id) }, b.brand))), el('td', {}, b.items.join(', ')), el('td', {}, dots(b)), el('td', {}, who(b)), el('td', {}, b.sizes.join(', ')), el('td', {}, trend(b)),
          el('td', {}, el('button', { type: 'button', class: 'plain', title: 'Save to a list', 'aria-label': `Save ${b.brand} to a list`, onclick: () => saveDialog([b]) }, icon(D.save)))))))),
      el('div', { class: 'row fpages' }, el('span', { class: 'muted grow' }, `Showing ${page * size + 1} to ${Math.min(x.rows.length, (page + 1) * size)} of ${x.rows.length}`), pages > 1 && [el('button', { type: 'button', disabled: !page, 'aria-label': 'Previous page', onclick: () => { page--; redraw(); } }, icon('m15 6-6 6 6 6')), el('span', { class: 'muted' }, `${page + 1} of ${pages}`), el('button', { type: 'button', disabled: page >= pages - 1, 'aria-label': 'Next page', onclick: () => { page++; redraw(); } }, icon('m9 6 6 6-6 6'))], per),
      el('p', { class: 'muted' }, 'AI put this together from pages it found, so treat it as a starting point. A percentage is shown only when a page it read says so.'),
    ];
  }
  const csv = (rows) => download(`tinyhub-brands-${new Date().toLocaleDateString('en-CA')}.csv`, new Blob([f.brandsCsv(rows)], { type: 'text/csv' }));

  // ---------- Pictures ----------

  const blobOf = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error('A picture could not be opened.'); return r.blob(); };
  // A saved list keeps its own copy, because listings get deleted.
  async function keep(pics) {
    const out = [];
    for (const p of pics) {
      if (p.id) { out.push(p); continue; }
      try { out.push({ ...p, id: await addFile(await blobOf(p.url)) }); } catch { out.push(p); } // the link still works for now
    }
    return out;
  }
  // Sorts what Poshmark gave: the items, the tags your AI picked out, and the other photos.
  async function pickPics({ found, photos }, brand) {
    const now = chosenAi(await secrets.get()), look = photos.filter((p) => p.n > 0).slice(0, 30); // the first photo is the whole item
    let tags = [], why = '';
    if (!now.key) why = 'Add an AI key in Settings to have the tag photos picked out.';
    else if (look.length) try { tags = await f.findTags({ ai: now, brand, images: await Promise.all(look.map(async (p) => base64(await blobOf(p.small || p.url)))) }); } catch (e) { why = e.message; }
    const chosen = new Set(tags.map((t) => t.n));
    return { tags, why, pics: [
      ...found.map(itemPic),
      ...tags.map((t) => ({ kind: 'tag', url: look[t.n].url, small: look[t.n].small, from: look[t.n].from, label: `${t.shows}${t.detail ? `: ${t.detail}` : ''}` })),
      ...look.filter((_, n) => !chosen.has(n)).slice(0, 20).map((p) => ({ kind: 'more', url: p.url, small: p.small, from: p.from, label: '' }))] };
  }
  async function getPictures(where, id) {
    const b = f.brandOf(getState(), where, id), got = await act('brandPhotos', { brand: b.brand, item: b.items[0] || '' });
    if (!got) return;
    if (!got.found.length) return toast(`Poshmark has no listings with “${b.brand}” in the title. Use the search links instead.`, true);
    let { pics, tags, why } = await pickPics(got, b.brand);
    if (where.list) pics = [...await keep(pics.filter((p) => p.kind !== 'more')), ...pics.filter((p) => p.kind === 'more')];
    const fresh = f.brandOf(getState(), where, id)?.pics || [], old = fresh.filter((p) => (where.list ? p.kind !== 'more' : p.own)), had = new Set(old.map((p) => p.url));
    if (await act('editBrand', { where, id, edit: { pics: [...old, ...pics.filter((p) => !had.has(p.url))] } })) toast(tags.length ? `${plural(tags.length, 'tag photo')} found.` : why || 'No clear tag photo was found. Look through the other photos below.', !tags.length && !!why);
  }
  // ---------- One brand ----------

  function brandDialog(where, id) {
    const b = f.brandOf(getState(), where, id);
    if (!b) return closeModal();
    const again = async () => { await redraw(true); if (document.getElementById('dialog').open && document.getElementById('fbrand')?.dataset.id === id) brandDialog(where, id); };
    const save = async (edit, done) => { if (await act('editBrand', { where, id, edit }, done)) await again(); };
    const figure = (p) => el('figure', { class: 'fpic' }, p.id && !p.from ? el('div', { class: 'shot' }, picture(p, true)) : el('a', { class: 'shot', href: p.from || p.url, target: '_blank', rel: 'noopener', title: 'Open the listing' }, picture(p)),
      el('figcaption', {}, p.label && el('span', {}, p.label), p.kind === 'more' && button('This shows the tag', async () => { const t = { ...p, kind: 'tag', label: 'Tag, picked by you' }; await save({ pics: [...b.pics.filter((x) => x !== p), ...(where.list ? await keep([t]) : [t])] }); }, 'plain tight')),
      where.list && p.kind !== 'more' && el('button', { type: 'button', class: 'off', title: 'Remove picture', 'aria-label': 'Remove picture', onclick: () => save({ pics: b.pics.filter((x) => x !== p) }) }, icon(D.x)));
    const upload = (kind) => { const pick = el('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: async () => {
      const add = [];
      for (const file of pick.files) try { add.push({ kind, id: await addFile(file), own: true, label: 'Your picture' }); } catch (e) { toast(e.message, true); }
      if (add.length) await save({ pics: [...(f.brandOf(getState(), where, id)?.pics || []), ...add] });
    } }); return [act2(D.plus, 'Add my own', () => pick.click(), 'tightico'), pick]; };
    const shelf = (kind, title, none) => { const pics = b.pics.filter((p) => p.kind === kind); return [el('div', { class: 'row' }, el('h2', { class: 'grow' }, title), where.list && upload(kind)), pics.length ? el('div', { class: `fpics ${kind}` }, pics.map(figure)) : el('p', { class: 'muted' }, none)]; };
    const more = b.pics.filter((p) => p.kind === 'more'), fact = (l, ...v) => el('div', {}, el('span', { class: 'muted' }, l), el('div', {}, ...v));
    const get = slow(b.pics.some((p) => !p.own) ? 'Get tag pictures' : 'Get pictures', 'Looking on Poshmark…', async () => { await getPictures(where, id); await again(); }, 'primary');
    modal(b.brand, el('div', { id: 'fbrand', 'data-id': id, class: 'row' }, trend(b), who(b), b.price && el('span', { class: 'chip' }, b.price), b.category && el('span', { class: 'chip' }, b.category), b.basis === 'general' && el('span', { class: 'chip warn', title: 'Not backed by a page it found' }, 'General knowledge')),
      b.why && el('p', {}, b.why),
      where.list && noteBox(b, save),
      el('div', { class: 'panel facts' }, b.items.length > 0 && fact('Look for', b.items.join(', ')), b.sizes.length > 0 && fact('Sizes', b.sizes.join(', ')), b.colors.length > 0 && fact('Colors', dots(b, true)), b.tag && fact('The tag', b.tag), b.tip && fact('Thrift tip', b.tip)),
      el('div', { class: 'row', style: 'margin-top:18px' }, get, el('span', { class: 'muted grow' }, 'Opens a few Poshmark listings out of sight. Your AI then picks the photos of brand and size labels, for under a cent with Claude.')),
      shelf('item', 'What it looks like', 'No pictures yet.'), shelf('tag', 'Tags to look for', 'No tag pictures yet.'),
      more.length > 0 && el('details', { style: 'margin-top:14px' }, el('summary', {}, `More photos from these listings (${more.length})`), el('div', { class: 'fpics more' }, more.map(figure))),
      b.pics.some((p) => p.kind === 'tag') && el('p', { class: 'muted' }, 'These come from sellers’ listings and haven’t been checked. They help you spot a brand, but don’t prove an item is real.'),
      el('h2', {}, 'Look for yourself'), el('div', { class: 'row flinks' }, f.lookLinks(b).map(([l, u]) => link(l, u))),
      b.pages.length > 0 && [el('h2', {}, 'Pages this came from'), el('ul', {}, b.pages.map((p) => el('li', {}, link(p.title || new URL(p.url).hostname, p.url))))],
      el('div', { class: 'foot' }, where.list ? [button('Edit details', () => editDialog(where, b)), button('Remove from list', async () => { if (confirm(`Remove ${b.brand} and its pictures from this list?`) && await act('dropBrand', { id: where.list, brand: id }, 'Removed.')) closeModal(); }, 'danger push')] : button('Save to a list', () => saveDialog([b]), 'primary'), button('Close', closeModal)));
    document.getElementById('dialog').className = 'wide'; if (where.list) setGuard(noteGuard);
  }
  function noteBox(b, save) {
    const t = el('textarea', { value: b.note, maxLength: 600, 'aria-label': 'Your note', placeholder: 'Your note, like “only the ones made in USA” or “skip under $8”', style: 'min-height:64px' });
    noteGuard = () => t.value.trim() === b.note || confirm('Close without saving your note?');
    return el('div', { class: 'fnote' }, t, button('Save note', () => save({ note: t.value }, 'Note saved.')));
  }

  // ---------- Lists ----------

  function saveDialog(rows, name = '') {
    const lists = getState().lists, one = rows.length === 1;
    const title = el('input', { name: 'name', maxLength: 60, value: name || (one ? 'Brands to watch for' : ''), required: !lists.length || !one }), fresh = el('div', {}, field('List name', title));
    const to = lists.length > 0 && select('to', [...lists.map((l) => [l.id, l.name]), ['', 'A new list']], one ? lists[0].id : '');
    const show = () => { fresh.hidden = !!to?.value; title.required = !to?.value; };
    if (to) to.onchange = show; show();
    const go2 = el('button', { class: 'primary' }, 'Save');
    const s = el('form', { onsubmit: async (e) => {
      e.preventDefault(); go2.disabled = true; go2.textContent = 'Saving…';
      try {
        const ready = [];
        for (const b of rows) ready.push({ ...b, pics: await keep(b.pics.filter((p) => p.kind !== 'more')) });
        const r = await act('addToList', { id: to?.value || '', name: title.value, rows: ready });
        if (r) { closeModal(); const to = getState().lists.find((l) => l.id === r.id)?.name || title.value; toast(one ? `${rows[0].brand} saved to ${to}.` : `Saved to ${to}: ${plural(r.added, 'new brand')}.`); }
      } finally { go2.disabled = false; go2.textContent = 'Save'; }
    } }, el('p', { class: 'muted' }, 'You can add your own brands, notes and pictures to a list at any time.'), to && field('Save to', to), fresh, el('div', { class: 'foot' }, go2, button('Cancel', closeModal)));
    modal(one ? `Save ${rows[0].brand}` : `Save ${plural(rows.length, 'brand')}`, s);
  }

  // Adding a brand yourself, or changing one.
  function editDialog(where, b) {
    const x = b || f.cleanBrand({}), pics = [], shown = el('div', { class: 'fpics' });
    const val = (k) => (Array.isArray(x[k]) ? x[k].join(', ') : x[k]), text = (k, label, hint, ph) => field(label, el('input', { name: k, value: val(k), placeholder: ph || '', maxLength: 300 }), hint);
    const add = (kind, label) => { const i = el('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: async () => { for (const file of i.files) try { const p = { kind, id: await addFile(file), own: true, label: 'Your picture' }; pics.push(p); shown.append(el('figure', { class: 'fpic' }, el('div', { class: 'shot' }, picture(p)), el('figcaption', {}, kind === 'tag' ? 'Tag' : 'Item'))); } catch (e) { toast(e.message, true); } i.value = ''; } }); return [act2(D.plus, label, () => i.click()), i]; };
    const look = !b && check('look', 'Then find pictures for me on Poshmark', false);
    const s = el('form', { onsubmit: async (e) => {
      e.preventDefault(); const v = Object.fromEntries(new FormData(s)), wants = !!s.elements.look?.checked;
      const edit = { brand: v.brand, items: v.items, sizes: v.sizes, colors: v.colors, tag: v.tag, note: v.note, who: ['M', 'W', 'U'].filter((w) => v[`w${w}`]) };
      if (b) { if (await act('editBrand', { where, id: b.id, edit }, 'Saved.')) { await redraw(true); brandDialog(where, b.id); } return; }
      const r = await act('addToList', { id: where.list, rows: [{ ...edit, pics }] }, `${v.brand} added.`);
      if (!r) return;
      await redraw(true); closeModal();
      const row = f.placeOf(getState(), where)?.rows.find((y) => f.plain(y.brand) === f.plain(v.brand));
      if (row && wants) { brandDialog(where, row.id); document.querySelector('#dialog button.primary')?.click(); }
    } }, el('div', { class: 'grid' }, field('Brand', el('input', { name: 'brand', required: true, maxLength: 60, value: x.brand, placeholder: 'Pendleton' })), text('items', 'What to look for', 'Separate with commas', 'Wool shirts, blankets'), text('sizes', 'Sizes', '', 'M, L, XL'), text('colors', 'Colors', '', 'red, navy')),
    el('fieldset', { style: 'margin:16px 0' }, el('legend', {}, 'For'), el('div', { class: 'row' }, ['M', 'W', 'U'].map((w) => check(`w${w}`, f.WHO[w], x.who.includes(w))))),
    text('tag', 'How to spot the tag', '', 'Blue and gold label at the neck'), el('div', { style: 'height:12px' }), text('note', 'Your note'),
    !b && [el('h2', {}, 'Example pictures'), el('div', { class: 'row' }, add('item', 'Add item pictures'), add('tag', 'Add tag pictures')), shown, el('div', { style: 'margin-top:12px' }, look)],
    el('div', { class: 'foot' }, el('button', { class: 'primary' }, b ? 'Save' : 'Add brand'), button('Cancel', () => (b ? brandDialog(where, b.id) : closeModal()))));
    modal(b ? `Edit ${b.brand}` : 'Add a brand', s);
  }
  function nameDialog(l) {
    const n = el('input', { required: true, maxLength: 60, value: l?.name || '', placeholder: 'Saturday thrift run' });
    const colors = el('fieldset', { style: 'margin:16px 0' }, el('legend', {}, 'Color'), el('div', { class: 'swatches' }, [['', ['None']], ...Object.entries(f.LIST_COLORS)].map(([k, [t, c]]) => el('label', { class: 'swatch' }, el('input', { type: 'radio', name: 'color', value: k, checked: k === (l?.color || '') }), c && el('i', { style: `background:${c}` }), t))));
    modal(l ? 'Name and color' : 'New list', el('form', { onsubmit: async (e) => { e.preventDefault(); const v = { name: n.value, color: e.target.elements.color.value }, r = l ? await act('renameList', { id: l.id, ...v }, 'Saved.') : await act('addToList', { ...v, rows: [] }, 'List made.'); if (r) { closeModal(); redraw(); } } }, field('Name', n), colors, el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Save'), button('Cancel', closeModal))));
  }

  const card = (l) => (b) => {
    const pic = (kind, d, none) => { const p = b.pics.find((x) => x.kind === kind); return el('span', { class: 'half' }, p ? picture(p, true) : [icon(d), el('small', {}, none)]); };
    return el('button', { type: 'button', class: 'card fcard', onclick: () => brandDialog({ list: l.id }, b.id) }, el('span', { class: 'pair' }, pic('item', D.shirt, 'No item picture'), pic('tag', D.tag, 'No tag picture')),
      el('span', { class: 'about' }, el('b', { class: 'fname' }, b.brand), b.items.length > 0 && el('span', {}, b.items.join(', ')), (b.sizes.length > 0 || b.who.length > 0) && el('span', { class: 'muted' }, [b.who.map((w) => f.WHO[w]).join(', '), b.sizes.join(', ')].filter(Boolean).join(' · ')), b.colors.length > 0 && dots(b), b.note && el('span', { class: 'fsay' }, b.note)));
  };
  const tinted = (l) => (f.LIST_COLORS[l.color] ? `--c:${f.LIST_COLORS[l.color][1]}` : '');
  const goTo = (id) => { list = id; redraw(); scrollTo(0, 0); };
  const box = (l) => el('div', { class: 'lbox', style: tinted(l) }, el('button', { type: 'button', class: 'lopen', onclick: () => goTo(l.id) }, el('b', {}, l.name), el('span', { class: 'muted' }, plural(l.rows.length, 'brand')), l.rows.length > 0 && el('span', { class: 'muted lnames' }, l.rows.slice(0, 6).map((r) => r.brand).join(', '))),
    el('button', { type: 'button', class: 'plain ledit', title: 'Name and color', 'aria-label': `Name and color of ${l.name}`, onclick: () => nameDialog(l) }, icon(D.pen)));
  function lists() {
    const all = getState().lists, l = all.find((x) => x.id === list);
    return [
      el('div', { class: 'top' }, el('div', { class: 'heading' }, el('h1', {}, 'Sourcing Lists'), el('p', { class: 'muted' }, 'Brands to keep an eye out for, with pictures of the item and its tag')), button('New list', () => nameDialog()), l && act2(D.plus, 'Add a brand', () => editDialog({ list: l.id }), 'primary')),
      !l && all.length > 0 && el('div', { class: 'lboxes' }, all.map(box)),
      l && el('div', {}, button('‹ All lists', () => goTo(''), 'plain')),
      !all.length && el('div', { class: 'panel empty' }, el('p', {}, 'No lists yet. Save one from Trending Brands, or start your own.'), el('div', { class: 'row', style: 'justify-content:center' }, button('Open Trending Brands', () => show('brands'), 'primary'), button('Start my own', () => nameDialog()))),
      l && el('div', { class: 'row fhead lhead', style: tinted(l) }, el('h2', { class: 'grow' }, l.name), button('Print or save as PDF', () => print()), act2(D.file, 'Export CSV', () => csv(l.rows)), button('Name and color', () => nameDialog(l), 'plain'), button('Delete', () => { if (confirm(`Delete “${l.name}” and its pictures?`)) act('dropList', { id: l.id }, 'List deleted.'); }, 'danger')),
      l && el('h2', { class: 'onpaper' }, l.name),
      l && (l.rows.length ? el('div', { class: 'cards fcards' }, l.rows.map(card(l))) : el('div', { class: 'panel empty' }, 'This list is empty. Choose Add a brand.')),
    ];
  }

  function view() {
    return [el('div', { id: 'finder' },
      el('div', { class: 'fbanner' }, el('div', { class: 'heading' }, el('h1', {}, 'Inventory Finder', el('span', { class: 'chip aip' }, 'AI sourcing')), el('p', { class: 'muted' }, 'Find brands that sell, what to look for, and how to spot the tag.')), art()),
      searchPanel(), ...results())];
  }
  return { view, lists };
}
