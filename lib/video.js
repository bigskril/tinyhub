// Videos waiting to be posted, and those of your latest posts, kept in the browser's own database.

export const MAX_BYTES = 500 * 1024 * 1024;

let opening;
function db() {
  opening ||= new Promise((resolve, reject) => {
    const r = indexedDB.open('listora-video', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => { opening = null; reject(r.error); };
  });
  return opening;
}
async function run(mode, fn) {
  const tx = (await db()).transaction('files', mode);
  const req = fn(tx.objectStore('files'));
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error?.name === 'QuotaExceededError' ? new Error('There is not enough free space on this PC to keep that video.') : tx.error || new Error('The video could not be saved.'));
  });
}

export const getVideo = (id) => run('readonly', (s) => s.get(id));
export const getCover = (id) => run('readonly', (s) => s.get(`cover-${id}`));
export const dropVideo = (id) => run('readwrite', (s) => s.delete(id)); // keeps the small cover for the history
export async function deleteVideo(id) { await dropVideo(id); await run('readwrite', (s) => s.delete(`cover-${id}`)); }
export async function putVideo(blob, cover) {
  const id = crypto.randomUUID();
  await run('readwrite', (s) => s.put(blob, id));
  if (cover) await run('readwrite', (s) => s.put(cover, `cover-${id}`));
  return id;
}

export const setCover = (id, cover) => run('readwrite', (s) => s.put(cover, `cover-${id}`));
export const allVideoKeys = () => run('readonly', (s) => s.getAllKeys());

export function checkFile(file) {
  if (!/\.(mp4|mov|m4v|webm)$/i.test(file.name) && !/^video\/(mp4|quicktime|webm)$/.test(file.type)) throw new Error('Choose an MP4, MOV or WebM video.');
  if (!file.size) throw new Error('That video file is empty.');
  if (file.size > MAX_BYTES) throw new Error('That video is over 500 MB. Export a smaller copy first.');
}

const waitFor = (video, name) => new Promise((resolve, reject) => {
  const done = (fn, v) => { clearTimeout(t); video.removeEventListener(name, ok); video.removeEventListener('error', bad); fn(v); };
  const ok = () => done(resolve), bad = () => done(reject, new Error('This browser can’t read that video.'));
  const t = setTimeout(bad, 10000);
  video.addEventListener(name, ok); video.addEventListener('error', bad);
});

// Length, shape and a few still frames. Returns null when this browser can't decode the file; it can still be posted.
export async function look(blob, count = 6) {
  const url = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.muted = true; video.playsInline = true; video.preload = 'auto';
  try {
    const ready = waitFor(video, 'loadeddata');
    video.src = url;
    await ready;
    const { videoWidth: width, videoHeight: height } = video;
    if (!width) return null;
    const seconds = Number.isFinite(video.duration) ? video.duration : null;
    const k = Math.min(1, 768 / Math.max(width, height));
    const c = new OffscreenCanvas(Math.round(width * k), Math.round(height * k)), g = c.getContext('2d');
    const tiny = new OffscreenCanvas(8, 8).getContext('2d', { willReadFrequently: true });
    const frames = [];
    for (let n = 0; n < (seconds ? count : 1); n++) {
      if (seconds) { const there = waitFor(video, 'seeked'); video.currentTime = seconds * (n + 0.5) / count; await there; }
      // A video read for the first time can hand back blank frames while it warms up.
      for (let tries = 0; tries < 6; tries++) {
        g.drawImage(video, 0, 0, c.width, c.height);
        tiny.drawImage(c, 0, 0, 8, 8);
        if (tiny.getImageData(0, 0, 8, 8).data.some((v, i) => i % 4 !== 3 && v > 0)) break;
        await new Promise((r) => setTimeout(r, 200));
      }
      frames.push(await c.convertToBlob({ type: 'image/jpeg', quality: 0.8 }));
    }
    return { width, height, seconds, frames };
  } catch { return null; } finally { video.removeAttribute('src'); video.load(); URL.revokeObjectURL(url); }
}

export async function base64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(s);
}
