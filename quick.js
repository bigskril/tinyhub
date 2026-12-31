// Phone app only. Quick Listing: up to 10 photos in a row, then the next item, while AI writes the one before.
// Written items are saved under Not listed yet, and go up when you press List.
import * as cat from './lib/catalog.js';
import * as v from './lib/value.js';
import { AIS, chosenAi, noAi, writeListing } from './lib/ai.js';
import { secrets } from './lib/ebay.js';
import { addFile, toBase64, deletePhoto, copiesOf } from './lib/photos.js';
import { send, el, button, check, icon, photo } from './lib/ui.js';

const MOST = 10, SHOWN = 10, SIZE = 1600; // the longest side a photo is kept at
const CAM = 'M4 8h3l2-3h6l2 3h3v11H4ZM12 10a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7Z', BOLT = 'M13 3 5 14h6l-1 7 8-11h-6Z', X = 'M7 7l10 10M17 7 7 17';
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
// shots: photos taken, including those still being saved.
const fresh = () => ({ id: crypto.randomUUID(), photos: [], shots: 0 });

export function quickPage({ toast, getState, redraw, openItem, showDrafts, list }) {
  let q = { auto: true, now: fresh(), rows: [], done: [] };
  let line = Promise.resolve(), writing = '', cam = null, starting = false;
  const keep = () => chrome.storage.local.set({ quick: q });
  // Photos are saved one after the other, so they stay in the order they were taken.
  const then = (fn) => (line = line.then(fn).catch((e) => toast(e.message, true)));
  const show = () => { cam?.draw(); redraw(); };
  const forget = async (ids) => { const used = new Set(getState().items.flatMap((i) => i.d.photos)); for (const id of ids) if (!used.has(id)) await Promise.all([id, ...copiesOf(id)].map(deletePhoto)).catch(() => {}); };

  // ---------- Photos ----------

  // With an id, the picture is already the right size and is kept as it is.
  function add(file, id) {
    const row = q.now;
    if (row.shots >= MOST) return false;
    row.shots++;
    then(async () => {
      try { row.photos.push(await addFile(await file, id)); await keep(); } catch (e) { row.shots--; throw e; } finally { show(); }
    });
    return true;
  }
  function choose(files) {
    const left = [...files].filter((f) => !add(f)).length; show();
    if (left) toast(`${MOST} photos is the most for one item, so ${left} ${left === 1 ? 'was' : 'were'} left out.`, true);
  }
  function undo() {
    const row = q.now;
    then(async () => { const id = row.photos.pop(); if (!id) return; row.shots--; await keep(); await forget([id]); show(); });
  }
  function next() {
    const row = q.now;
    if (!row.shots) return;
    q.rows.push(row); q.now = fresh(); show();
    then(async () => { if (!row.photos.length) q.rows = q.rows.filter((x) => x !== row); await keep(); show(); pump(); });
  }

  // ---------- Writing, one item at a time ----------

  const saving = (r) => r.photos.length < r.shots;
  const waiting = () => q.rows.filter((r) => !r.error && !saving(r) && r.id !== writing);
  async function pump(all, one) {
    const pick = () => waiting().find((r) => all || q.auto || r.id === one);
    if (writing || !pick()) return;
    const ai = chosenAi(await secrets.get());
    if (!ai.key) { toast(noAi(ai), true); return; }
    let bad = 0;
    // Two failures in a row usually means the key or the connection, so the rest wait.
    while (!writing && navigator.onLine && bad < 2) {
      const row = pick();
      if (!row) break;
      writing = row.id; show();
      try { await write(row, ai); bad = 0; } catch (e) { row.error = e.message; bad++; }
      writing = ''; await keep(); show();
    }
  }
  async function write(row, ai) {
    const s = cat.upgrade((await chrome.storage.local.get('state')).state), { writing: style, listing: p } = s.settings;
    const had = s.items.find((i) => i.d.photos.includes(row.photos[0])); // saved just before the app was closed
    let id = had?.id, title = had?.title;
    if (!had) {
      const r = await writeListing({ use: 'bulk', ai, style, images: await Promise.all(row.photos.slice(0, style.photos).map((x) => toBase64(x))) });
      const start = v.asItem({ r, value: v.valueOf(r.worth, []), photos: row.photos });
      title = start.title || 'Untitled item';
      const notes = [start.d.notes, r.unsure?.length && `Check: ${r.unsure.join(', ')}`].filter(Boolean).join('. ');
      [id] = await send('addItems', { items: [{ title, sku: cat.nextSkus(s, p.skuPrefix, 1)[0], d: { ...start.d, aspects: r.aspects, sites: r.sites, notes, condition: p.condition || start.d.condition, weightOz: p.weightOz, labels: [p.label], description: [r.description, p.footer].filter(Boolean).join('\n\n') } }] });
    }
    q.rows = q.rows.filter((x) => x !== row);
    q.done = [{ id, title, photo: row.photos[0] }, ...q.done].slice(0, SHOWN);
  }
  addEventListener('online', () => pump());

  // ---------- The camera ----------

  async function openCam() {
    if (cam || starting) return;
    starting = true;
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1920 } } }); } catch (e) {
      toast(e.name === 'NotAllowedError' ? 'Flow State isn’t allowed to use the camera. Allow it in your browser’s settings for this site, or use Choose photos.' : 'The camera could not be opened. Use Choose photos instead.', true); return;
    } finally { starting = false; }
    const video = el('video', { muted: true, autoplay: true, playsInline: true }), count = el('p', { role: 'status' }), strip = el('div', { class: 'bstrip' });
    const snap = el('button', { type: 'button', class: 'shutter', 'aria-label': 'Take photo', onclick: () => {
      if (!video.videoWidth) return; // still starting
      const k = Math.min(1, SIZE / Math.max(video.videoWidth, video.videoHeight)), c = el('canvas', { width: Math.round(video.videoWidth * k), height: Math.round(video.videoHeight * k) }); c.getContext('2d').drawImage(video, 0, 0, c.width, c.height); // the picture as it is at this tap
      add(new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('That photo could not be saved. Take it again.'))), 'image/jpeg', 0.92)), crypto.randomUUID()); show();
    } });
    const back = button('Undo', undo), on = button('Next item', next, 'primary');
    const box = el('dialog', { class: 'cam', 'aria-label': 'Quick Listing camera' }, el('div', { class: 'camtop' }, count, el('button', { type: 'button', 'aria-label': 'Close camera', onclick: () => box.close() }, icon(X))), video, strip, el('div', { class: 'cambar' }, back, snap, on));
    const hide = () => { if (document.hidden) box.close(); }; // the phone takes the camera away from a hidden app anyway
    box.addEventListener('close', () => { stream.getTracks().forEach((t) => t.stop()); document.removeEventListener('visibilitychange', hide); box.remove(); cam = null; redraw(); });
    document.addEventListener('visibilitychange', hide);
    cam = { draw() {
      const n = q.now.shots, left = q.rows.length;
      count.textContent = `${n} of ${MOST} photos${n === MOST ? '. Tap Next item' : ''}${left ? ` · ${left} ${q.auto ? 'being written' : 'waiting'}` : ''}`;
      strip.replaceChildren(...q.now.photos.map((id) => photo(id))); strip.scrollLeft = strip.scrollWidth;
      snap.disabled = n >= MOST; back.disabled = !n; on.disabled = !n;
    } };
    video.srcObject = stream; document.body.append(box); box.showModal(); cam.draw(); video.play().catch(() => {});
  }

  // ---------- Page ----------

  const status = (r) => (saving(r) ? ['wait', 'Saving photos'] : r.id === writing ? ['wait', 'Writing'] : r.error ? ['bad', 'Not written'] : ['off', navigator.onLine ? 'Waiting' : 'Waiting for a connection']);
  function rowOf(r) {
    const [tone, text] = status(r);
    return el('div', { class: 'qrow' }, el('span', { class: 'shot' }, r.photos[0] && photo(r.photos[0])), el('div', { class: 'grow' }, el('span', { class: `state ${tone}` }, text), el('span', { class: 'muted' }, r.error || plural(r.shots, 'photo'))),
      r.error && button('Try again', () => { r.error = ''; keep(); show(); pump(false, r.id); }),
      r.id !== writing && !saving(r) && el('button', { type: 'button', class: 'plain', 'aria-label': 'Remove this item', onclick: () => { if (!confirm(`Remove this item and its ${plural(r.photos.length, 'photo')}?`) || r.id === writing) return; q.rows = q.rows.filter((x) => x !== r); keep(); forget(r.photos); show(); } }, icon(X)));
  }
  function view() {
    const n = q.now.shots, todo = waiting().length, live = new Set(getState().items.map((i) => i.id)), done = q.done.filter((x) => live.has(x.id));
    const pick = el('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: () => choose(pick.files) });
    return [el('div', { class: 'lead' }, el('span', { class: 'tile' }, icon(BOLT)), el('div', {}, el('h1', {}, 'Quick Listing'), el('p', { class: 'muted' }, `Take up to ${MOST} photos, tap Next item, and keep going. AI writes each one while you shoot.`))),
      el('section', { class: 'panel' }, el('b', {}, n ? `This item: ${n} of ${MOST} photos` : 'Ready for your next item'), n > 0 && el('div', { class: 'bstrip' }, q.now.photos.map((id) => photo(id))),
        el('button', { type: 'button', class: 'primary ico wideb', onclick: openCam }, icon(CAM), n ? 'Keep taking photos' : 'Open camera'), pick,
        el('div', { class: 'row even' }, button('Choose photos', () => pick.click()), n > 0 && [button('Undo last', undo), button('Next item', next, 'primary')]),
        check('auto', 'Write each listing as soon as I move on', q.auto, (e) => { q.auto = e.target.checked; keep(); show(); pump(); })),
      q.rows.length > 0 && [el('h2', {}, `In progress (${q.rows.length})`), el('div', { class: 'panel' }, q.rows.map(rowOf), !writing && todo > 0 && el('button', { type: 'button', class: 'primary wideb', onclick: () => pump(true) }, `Write ${plural(todo, 'listing')}`)), el('p', { class: 'muted' }, 'Keep Flow State open while it writes. If you leave, it carries on when you come back.')],
      done.length > 0 && [el('h2', {}, 'Ready to check'), el('div', { class: 'panel recents' }, done.map((x) => el('button', { type: 'button', class: 'recent', onclick: () => openItem(x.id) }, el('span', { class: 'shot' }, photo(x.photo)), el('span', { class: 'about' }, el('b', {}, x.title), el('span', { class: 'muted' }, 'Check the details and price'))))), el('button', { type: 'button', class: 'primary wideb', onclick: () => list(done.map((x) => x.id)) }, `List ${done.length === 1 ? 'it' : `all ${done.length}`} on…`), button('See everything not listed yet', showDrafts, 'plain')],
      el('p', { class: 'muted' }, 'Finished items are saved with AI’s suggested price, on your phone and PC. Nothing is posted until you choose to.')];
  }
  async function load() {
    const { quick } = await chrome.storage.local.get('quick');
    if (quick) { q = quick; q.rows = q.rows.filter((r) => r.photos.length); for (const r of [q.now, ...q.rows]) r.shots = r.photos.length; }
    if (q.rows.length) pump();
  }
  return { view, load };
}
