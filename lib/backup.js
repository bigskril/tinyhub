// Backups as one line of data followed by one line per photo, so hundreds of photos never have to fit in a single text.
import { getPhoto, putPhoto } from './photos.js';
import { listPhotos } from './finder.js';

const dataUrl = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result); r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});

export async function makeBackup(state) {
  const lines = [];
  for (const id of new Set([...state.items.flatMap((i) => i.d.photos), ...listPhotos(state)])) {
    const blob = await getPhoto(id);
    if (blob) lines.push(new Blob([`\n${JSON.stringify([id, await dataUrl(blob)])}`]));
  }
  return new Blob([JSON.stringify({ app: 'tinyhub', version: 2, count: lines.length, state }), ...lines], { type: 'application/json' });
}

async function* readLines(file) {
  const reader = file.stream().pipeThrough(new TextDecoderStream()).getReader();
  let parts = [];
  for (;;) {
    let { value, done } = await reader.read();
    if (done) break;
    for (let at; (at = value.indexOf('\n')) >= 0; value = value.slice(at + 1)) { parts.push(value.slice(0, at)); yield parts.join(''); parts = []; }
    parts.push(value);
  }
  const last = parts.join('');
  if (last.trim()) yield last;
}

/** Puts the photos back and returns the saved data, or null when `agree` says no. Older one-line backups work too. */
export async function readBackup(file, agree) {
  let b, n = 0;
  for await (const line of readLines(file)) {
    if (!b) {
      try { b = JSON.parse(line); } catch { throw new Error('That is not a Flow State backup.'); }
      if (!['tinyhub', 'listora', 'rackhand'].includes(b.app) || !Array.isArray(b.state?.items)) throw new Error('That is not a Flow State backup.');
      if (!agree(b.state)) return null;
      for (const [id, data] of Object.entries(b.photos || {})) await putPhoto(await (await fetch(`data:image/jpeg;base64,${data}`)).blob(), id);
      continue;
    }
    let row;
    try { row = JSON.parse(line); } catch { break; } // cut off: the count below says so
    await putPhoto(await (await fetch(row[1])).blob(), row[0]); n++;
  }
  if (!b) throw new Error('That file is empty.');
  if (b.count != null && n !== b.count) throw new Error(`That backup is incomplete: ${n} of ${b.count} photos. Nothing was replaced.`);
  return b.state;
}
