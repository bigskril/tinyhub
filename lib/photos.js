import { fetchPhoto } from './cloud.js';

// Photos live in the browser's database on this device. Edits always make a new photo, so the original is recoverable until saved.

let opening;
function db() {
  opening ||= new Promise((resolve, reject) => {
    const r = indexedDB.open('rackhand', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('photos');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => { opening = null; reject(r.error); };
  });
  return opening;
}

async function run(mode, fn) {
  const tx = (await db()).transaction('photos', mode);
  const req = fn(tx.objectStore('photos'));
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error || new Error('The photo could not be saved.'));
  });
}

const saved = (id) => run('readonly', (s) => s.get(id));
export const hasPhoto = async (id) => !!await saved(id);
/** With sync on, a photo added on your other device is fetched the first time it is needed. */
export async function getPhoto(id) {
  const have = await saved(id);
  if (have || id !== fullId(id)) return have;
  const got = await fetchPhoto(id);
  if (got) await putPhoto(got, id);
  return got;
}
export const allPhotoIds = () => run('readonly', (s) => s.getAllKeys());
export const deletePhoto = (id) => run('readwrite', (s) => s.delete(id));
export async function putPhoto(blob, id = crypto.randomUUID()) {
  await run('readwrite', (s) => s.put(blob, id));
  return id;
}

const MAX = 1600; // eBay's zoom works from 1600px, and every site accepts it

function canvasFor(w, h) {
  const c = new OffscreenCanvas(w, h);
  return [c, c.getContext('2d', { willReadFrequently: true })];
}
const jpeg = (c, quality = 0.9) => c.convertToBlob({ type: 'image/jpeg', quality });

export async function addFile(file, id) {
  let bmp;
  try { bmp = await createImageBitmap(file); } catch {
    throw new Error(`${file.name || 'That file'} can't be read here. Save it as JPG or PNG first (iPhone HEIC photos need converting).`);
  }
  if (id && file.type === 'image/jpeg' && Math.max(bmp.width, bmp.height) <= MAX) return putPhoto(file, id); // already right: keep every detail
  const k = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
  const [c, g] = canvasFor(Math.round(bmp.width * k), Math.round(bmp.height * k));
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  return putPhoto(await jpeg(c), id);
}

// Lists show a small copy and cards a medium one, each made once. Sixty full-size photos at a time would slow the page down.
export const copiesOf = (id) => [`t|${id}`, `m|${id}`];
export const fullId = (id) => id.replace(/^[tm]\|/, '');
export async function getThumb(id, medium = false) {
  const key = copiesOf(id)[medium ? 1 : 0], have = await getPhoto(key);
  if (have) return have;
  const blob = await getPhoto(id);
  if (!blob) return null;
  const b = await createImageBitmap(blob), k = Math.min(1, (medium ? 600 : 280) / Math.min(b.width, b.height));
  const [c, g] = canvasFor(Math.round(b.width * k), Math.round(b.height * k));
  g.drawImage(b, 0, 0, c.width, c.height); b.close();
  const made = await jpeg(c, 0.8);
  await putPhoto(made, key);
  return made;
}

// Turns a plain backdrop white by spreading inward from the edges. Busy rooms need a real cut-out tool.
export function whiten(px, w, h, tolerance = 34) {
  const at = (i) => [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]];
  const near = (a, b, t) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) <= t;
  const seen = new Uint8Array(w * h);
  const stack = [];
  const push = (i) => { if (!seen[i]) { seen[i] = 1; stack.push(i); } };
  const corners = [0, w - 1, (h - 1) * w, h * w - 1].map(at);
  const start = (i) => { if (corners.some((c) => near(at(i), c, tolerance * 3))) push(i); };
  for (let x = 0; x < w; x++) { start(x); start((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { start(y * w); start(y * w + w - 1); }
  let n = 0;
  while (stack.length) {
    const i = stack.pop(), c = at(i), x = i % w;
    n++;
    const spread = (j) => { if (!seen[j] && near(at(j), c, tolerance) && corners.some((k) => near(at(j), k, tolerance * 4))) push(j); };
    if (x > 0) spread(i - 1);
    if (x < w - 1) spread(i + 1);
    if (i >= w) spread(i - w);
    if (i < w * (h - 1)) spread(i + w);
  }
  for (let i = 0; i < w * h; i++) if (seen[i]) px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = 255;
  return n / (w * h);
}

export async function editPhoto(id, action) {
  const blob = await getPhoto(id);
  if (!blob) throw new Error('That photo is missing.');
  const b = await createImageBitmap(blob);
  let c, g;
  if (action === 'rotate') {
    [c, g] = canvasFor(b.height, b.width);
    g.translate(b.height, 0); g.rotate(Math.PI / 2); g.drawImage(b, 0, 0);
  } else if (action === 'square') {
    const n = Math.min(b.width, b.height);
    [c, g] = canvasFor(n, n);
    g.drawImage(b, (b.width - n) / 2, (b.height - n) / 2, n, n, 0, 0, n, n);
  } else if (action === 'brighten') {
    [c, g] = canvasFor(b.width, b.height);
    g.filter = 'brightness(1.1) contrast(1.05)'; g.drawImage(b, 0, 0);
  } else if (action === 'white') {
    [c, g] = canvasFor(b.width, b.height);
    g.drawImage(b, 0, 0);
    const data = g.getImageData(0, 0, c.width, c.height);
    const share = whiten(data.data, c.width, c.height);
    if (share < 0.05 || share > 0.97) throw new Error('No plain backdrop found. This works best on an even wall, sheet or table.');
    g.putImageData(data, 0, 0);
  } else throw new Error('Unknown photo edit.');
  return putPhoto(await jpeg(c));
}

// With a shape (width / height), a plain border is added so a site that crops to it keeps the whole photo.
export async function toBase64(id, max = 1024, shape = 0) {
  const b = await createImageBitmap(await getPhoto(id));
  const off = shape && Math.abs(b.width / b.height / shape - 1) > 0.01, W = off ? Math.max(b.width, b.height * shape) : b.width, H = off ? Math.max(b.height, b.width / shape) : b.height;
  const k = Math.min(1, max / Math.max(W, H)), w = Math.round(b.width * k), h = Math.round(b.height * k);
  const [c, g] = canvasFor(Math.round(W * k), Math.round(H * k)), x = Math.floor((c.width - w) / 2), y = Math.floor((c.height - h) / 2);
  g.drawImage(b, x, y, w, h);
  if (off) {
    // Each border takes the color of the two photo corners beside it, usually the backdrop.
    const n = Math.min(8, w, h), color = (spots) => { const t = [0, 0, 0]; let all = 0; for (const [a, z] of spots) { const px = g.getImageData(a, z, n, n).data; for (let i = 0; i < px.length; i += 4) { t[0] += px[i]; t[1] += px[i + 1]; t[2] += px[i + 2]; all++; } } return `rgb(${t.map((v) => Math.round(v / all))})`; };
    const right = x + w, low = y + h, [one, two] = y ? [color([[x, y], [right - n, y]]), color([[x, low - n], [right - n, low - n]])] : [color([[x, y], [x, low - n]]), color([[right - n, y], [right - n, low - n]])];
    g.fillStyle = one; g.fillRect(0, 0, y ? c.width : x, y ? y : c.height);
    g.fillStyle = two; g.fillRect(y ? 0 : right, y ? low : 0, c.width, c.height);
  }
  const bytes = new Uint8Array(await (await jpeg(c, 0.85)).arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(s);
}
