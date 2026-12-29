// Photo posts: getting photos ready, and turning slides and a sound into one MP4 on this PC. Nothing is uploaded to do it.

export const MOST_SLIDES = 35;
const W = 1080, H = 1920, FPS = 30, RATE = 48000, SLIDE = 0.35; // the last one is how long a swipe takes, in seconds

const draw = (bmp, w, h) => { const c = new OffscreenCanvas(w, h), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(bmp, 0, 0, w, h); return c; };
const jpeg = (c, quality) => c.convertToBlob({ type: 'image/jpeg', quality });

// Every site takes JPG, so photos are saved that way, with a small copy for lists.
export async function preparePhoto(file) {
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw new Error(`${file.name || 'That photo'} can't be read here. Save it as JPG or PNG first (iPhone HEIC photos need converting).`); }
  const fit = (max) => { const k = Math.min(1, max / Math.max(bmp.width, bmp.height)); return [Math.round(bmp.width * k), Math.round(bmp.height * k)]; };
  const blob = file.type === 'image/jpeg' && Math.max(bmp.width, bmp.height) <= 2160 ? file : await jpeg(draw(bmp, ...fit(2160)), 0.92);
  const small = await jpeg(draw(bmp, ...fit(400)), 0.8);
  bmp.close();
  return { blob, small };
}

export const isPhoto = (f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|avif|hei[cf])$/i.test(f.name);
export const isSound = (f) => /^audio\//.test(f.type) || /\.(mp3|m4a|aac|wav|ogg|opus|flac)$/i.test(f.name);

export async function readSound(blob) {
  if (blob.size > 100 * 1048576) throw new Error('That sound is over 100 MB. Use a shorter one.');
  let s;
  try { s = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(await blob.arrayBuffer()); } catch { throw new Error('This browser can’t read that sound. Try an MP3, M4A or WAV file.'); }
  if (!s.length) throw new Error('That sound is empty.');
  return s;
}

// ---------- The MP4 file ----------

const join = (parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
const n32 = (...v) => { const d = new DataView(new ArrayBuffer(v.length * 4)); v.forEach((x, i) => d.setUint32(i * 4, x)); return new Uint8Array(d.buffer); };
const n16 = (...v) => { const d = new DataView(new ArrayBuffer(v.length * 2)); v.forEach((x, i) => d.setUint16(i * 2, x)); return new Uint8Array(d.buffer); };
const n8 = (...v) => Uint8Array.from(v);
const ascii = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const box = (type, ...parts) => { const body = join(parts); return join([n32(body.length + 8), ascii(type), body]); };
const MATRIX = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000];

// tracks: { video, scale, step, entry, samples: [{ data, key }], chunk }. Pieces of picture and sound take turns, and the index comes first, so a site can start reading at once.
export function mp4(tracks) {
  const pieces = tracks.flatMap((t, k) => Array.from({ length: Math.ceil(t.samples.length / t.chunk) }, (_, n) => ({ k, list: t.samples.slice(n * t.chunk, (n + 1) * t.chunk), at: (n * t.chunk * t.step) / t.scale }))).sort((a, b) => a.at - b.at || a.k - b.k);
  const long = (t) => Math.round((t.samples.length * t.step * 1000) / t.scale), total = Math.max(...tracks.map(long));
  const index = (start) => {
    let at = start;
    const where = tracks.map(() => []);
    for (const p of pieces) { where[p.k].push(at); at += p.list.reduce((n, s) => n + s.data.length, 0); }
    return box('moov', box('mvhd', n32(0, 0, 0, 1000, total, 0x10000, 0x1000000, 0, 0, ...MATRIX, 0, 0, 0, 0, 0, 0, tracks.length + 1)), ...tracks.map((t, k) => {
      const mine = pieces.filter((p) => p.k === k), keys = t.samples.flatMap((s, n) => (s.key ? [n + 1] : []));
      return box('trak', box('tkhd', n32(3, 0, 0, k + 1, 0, long(t), 0, 0, 0, t.video ? 0 : 0x1000000, ...MATRIX, t.video ? W * 65536 : 0, t.video ? H * 65536 : 0)),
        box('mdia', box('mdhd', n32(0, 0, 0, t.scale, t.samples.length * t.step, 0x55c40000)), box('hdlr', n32(0, 0), ascii(t.video ? 'vide' : 'soun'), n32(0, 0, 0), ascii('Flow State\0')),
          box('minf', t.video ? box('vmhd', n32(1, 0, 0)) : box('smhd', n32(0, 0)), box('dinf', box('dref', n32(0, 1), box('url ', n32(1)))),
            box('stbl', box('stsd', n32(0, 1), t.entry), box('stts', n32(0, 1, t.samples.length, t.step)), t.video ? box('stss', n32(0, keys.length, ...keys)) : n8(),
              box('stsc', n32(0, mine.length, ...mine.flatMap((p, n) => [n + 1, p.list.length, 1]))), box('stsz', n32(0, 0, t.samples.length, ...t.samples.map((s) => s.data.length))), box('stco', n32(0, where[k].length, ...where[k]))))));
    }));
  };
  const head = box('ftyp', ascii('isom'), n32(512), ascii('isomiso2avc1mp41')), size = pieces.reduce((n, p) => n + p.list.reduce((m, s) => m + s.data.length, 0), 0);
  const start = head.length + index(0).length + 8;
  return new Blob([head, index(start), n32(size + 8), ascii('mdat'), ...pieces.flatMap((p) => p.list.map((s) => s.data))], { type: 'video/mp4' });
}

const bytes = (v) => (ArrayBuffer.isView(v) ? new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice() : new Uint8Array(v));
const picture = (type, extra) => box(type, n32(0, 1, 0, 0, 0, 0, W * 65536 + H, 0x480000, 0x480000, 0), n16(1), new Uint8Array(32), n16(0x18, 0xffff), extra);
const part = (tag, ...p) => { const b = join(p); return join([n8(tag, b.length), b]); };
const audio = (type, extra) => box(type, n32(0, 1, 0, 0, 2 * 65536 + 16, 0, RATE * 65536), extra);

// The first pair is what every site expects. The second is for a browser that can't write it.
const PICTURE = [
  { codec: 'avc1.640028', entry: (d) => picture('avc1', box('avcC', bytes(d))) },
  { codec: 'avc1.42E028', entry: (d) => picture('avc1', box('avcC', bytes(d))) },
  { codec: 'vp09.00.40.08', entry: () => picture('vp09', box('vpcC', n32(0x1000000), n8(0, 40, 0x82, 1, 1, 1, 0, 0))) },
];
const SOUND = [
  { codec: 'mp4a.40.2', step: 1024, entry: (d) => audio('mp4a', box('esds', n32(0), part(3, n16(1), n8(0), part(4, n8(0x40, 0x15, 0, 0, 0), n32(0, 128000), part(5, bytes(d))), part(6, n8(2))))) },
  { codec: 'opus', step: 960, entry: (d) => { const h = d && bytes(d), skip = h?.length > 11 ? h[10] + h[11] * 256 : 312; return audio('Opus', box('dOps', n8(0, 2), n16(skip), n32(RATE), n16(0), n8(0))); } },
];
async function choose(list, Coder, settings) {
  for (const o of list) { const config = { ...settings, codec: o.codec }; if (await Coder?.isConfigSupported(config).then((r) => r.supported, () => false)) return { ...o, config }; }
  return null;
}
const SHOW = { width: W, height: H, bitrate: 6e6, framerate: FPS }, HEAR = { sampleRate: RATE, numberOfChannels: 2, bitrate: 128000 };

// Encodes everything `feed` hands over, and waits when the encoder falls behind.
async function encode(Coder, pick, feed) {
  const samples = []; let extra, broke;
  const coder = new Coder({ output: (c, meta) => { extra ??= meta?.decoderConfig?.description; const data = new Uint8Array(c.byteLength); c.copyTo(data); samples.push({ data, key: c.type === 'key' }); }, error: (e) => { broke = e; } });
  coder.configure(pick.config);
  try {
    await feed(async (frame, options) => { if (broke) throw broke; coder.encode(frame, options); frame.close(); while (coder.encodeQueueSize > 6 && !broke) await new Promise((r) => setTimeout(r, 2)); });
    await coder.flush();
  } finally { if (coder.state !== 'closed') coder.close(); }
  if (broke) throw broke;
  return { samples, entry: pick.entry(extra) };
}

// photos: picture files in order. each: seconds for one slide. sound: a file or nothing. It repeats if it is shorter than the slides and fades out at the end.
export async function slideshow({ photos, each = 3, sound, onStep = () => {} }) {
  const show = await choose(PICTURE, globalThis.VideoEncoder, SHOW), hear = sound && await choose(SOUND, globalThis.AudioEncoder, HEAR);
  if (!show || (sound && !hear)) throw new Error('This browser can’t make a video from photos. Send them as photos, or make the video in another app.');
  const heard = sound && await readSound(sound);
  const seconds = Math.max(5, photos.length * each), per = (seconds * FPS) / photos.length, frames = Math.round(seconds * FPS);

  // The whole photo shows, over a soft copy of itself.
  const slide = async (blob) => {
    const b = await createImageBitmap(blob), c = new OffscreenCanvas(W, H), g = c.getContext('2d');
    const put = (k) => g.drawImage(b, (W - b.width * k) / 2, (H - b.height * k) / 2, b.width * k, b.height * k);
    g.fillStyle = '#111'; g.fillRect(0, 0, W, H);
    g.filter = 'blur(40px) brightness(0.55)'; put(Math.max(W / b.width, H / b.height) * 1.1); g.filter = 'none'; put(Math.min(W / b.width, H / b.height));
    b.close(); return c;
  };
  const c = new OffscreenCanvas(W, H), g = c.getContext('2d');
  let before = null, here = null, at = -1;
  const video = await encode(VideoEncoder, show, async (add) => {
    for (let n = 0; n < frames; n++) {
      const k = Math.min(photos.length - 1, Math.floor(n / per)), fresh = k !== at;
      if (fresh) { before = here; here = await slide(photos[k]); at = k; }
      const t = before ? Math.min(1, (n - Math.ceil(k * per)) / (SLIDE * FPS)) : 1, x = Math.round(W * (1 - t) ** 3);
      if (x > 0) g.drawImage(before, x - W, 0);
      g.drawImage(here, x, 0);
      await add(new VideoFrame(c, { timestamp: Math.round((n * 1e6) / FPS), duration: Math.round(1e6 / FPS) }), { keyFrame: fresh || n % (FPS * 2) === 0 });
      if (n % 15 === 0) onStep(Math.round((n / frames) * 100));
    }
  });
  const tracks = [{ video: true, scale: FPS, step: 1, chunk: FPS, ...video }];
  if (heard) {
    const long = Math.round(seconds * RATE), sides = [heard.getChannelData(0), heard.getChannelData(heard.numberOfChannels > 1 ? 1 : 0)], fade = RATE * 0.8;
    const made = await encode(AudioEncoder, hear, async (add) => {
      for (let from = 0; from < long; from += hear.step) {
        const data = new Float32Array(hear.step * 2);
        for (let i = 0; i < hear.step && from + i < long; i++) for (const s of [0, 1]) data[s * hear.step + i] = sides[s][(from + i) % heard.length] * Math.min(1, (long - from - i) / fade);
        await add(new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: hear.step, numberOfChannels: 2, timestamp: Math.round((from * 1e6) / RATE), data }));
      }
    });
    tracks.push({ scale: RATE, step: hear.step, chunk: Math.round(RATE / hear.step), ...made });
  }
  onStep(100);
  return { blob: mp4(tracks), seconds, width: W, height: H, codec: show.codec };
}
