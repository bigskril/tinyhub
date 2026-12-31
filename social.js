// The Social page, in four tabs: make a post, what hasn't gone out yet, what is posted, and how it is doing.
import { PLATFORMS, PLATFORM_IDS, COUNTS, canEdit, KEEP_VIDEOS, captionFor, finished, latest, seeking, socialPatterns, socialReport, upgradePosts, goesAs, mediaOf } from './lib/social.js';
import { MOST_SLIDES, isPhoto, isSound, preparePhoto, readSound, slideshow } from './lib/slides.js';
import { postLink } from './lib/post-stats.js';
import { lineChart, columnChart, splitBar, bars } from './lib/chart.js';
import { checkFile, look, putVideo, getVideo, getCover, setCover, deleteVideo, base64 } from './lib/video.js';
import { AIS, chosenAi, noAi, writeCaptions } from './lib/ai.js';
import { secrets } from './lib/ebay.js';
import { send, el, button, field, select, check, icon, link, segments, download } from './lib/ui.js';

const VIDEO = 'M4 5h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM17 10l5-3v10l-5-3';
const PHOTO = 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1ZM3 16l5-5 4 4 3-3 6 6M15.500 9h.01';
const PHOTOS_ART = 'M8 5h10a1.500 1.500 0 0 1 1.500 1.500v8A1.500 1.500 0 0 1 18 16H8a1.500 1.500 0 0 1-1.500-1.500v-8A1.500 1.500 0 0 1 8 5ZM6.500 14l3.500-4 3 3 2-2 4.500 4M15.700 8h.01M6.500 7.500 4 8.200a1 1 0 0 0-.7 1.300l2.300 8a1 1 0 0 0 1.300.700L11 17M19.500 7.500l2 .600a1 1 0 0 1 .700 1.300l-2.200 8a1 1 0 0 1-1.300.700L15 17';
const SPARK = 'm10 5 1.600 5.400L17 12l-5.400 1.600L10 19l-1.600-5.400L3 12l5.400-1.600ZM18.500 3l.700 2.300 2.300.700-2.300.700-.700 2.300-.700-2.300-2.300-.700 2.300-.700ZM18.500 16l.6 1.900 1.900.6-1.900.6-.6 1.900-.6-1.900-1.900-.6 1.900-.6Z', SEND = 'm22 2-7 20-4-9-9-4ZM22 2 11 13', LAYERS = 'm12 3 9 5-9 5-9-5ZM3 12.500l9 5 9-5M3 17l9 5 9-5', PEN = 'm4 20 1-5L16 4l4 4L9 19ZM13.500 6.500l4 4', CALENDAR = 'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1ZM4 10h16M8 3v4M16 3v4', FLAG = 'M5 21V4M5 4c4-2 7 2 14 0v10c-7 2-10-2-14 0', DISK = 'M5 4h11l4 4v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM8 4v5h7V4M8 20v-6h8v6', UPLOAD = 'M12 16V4M7 9l5-5 5 5M4 15v5h16v-5', DONE = 'M12 3a9 9 0 1 0 9 9M8 11.500l3.500 3.500L21 5.500', CHART = 'M5 20v-9M12 20V4M19 20v-6';
const LOGOS = { tiktok: 'M12.525.02c1.310-.02 2.610-.01 3.910-.02.080 1.530.630 3.090 1.750 4.170 1.120 1.110 2.700 1.620 4.240 1.790v4.030c-1.440-.050-2.890-.350-4.200-.970-.570-.260-1.100-.590-1.620-.930-.010 2.920.010 5.840-.020 8.750-.080 1.400-.540 2.790-1.350 3.940-1.310 1.920-3.580 3.170-5.910 3.210-1.430.080-2.860-.310-4.080-1.030-2.020-1.190-3.440-3.370-3.650-5.710-.020-.500-.030-1-.010-1.490.180-1.900 1.120-3.720 2.580-4.960 1.660-1.440 3.980-2.130 6.150-1.720.020 1.480-.040 2.960-.040 4.440-.990-.320-2.150-.230-3.020.370-.630.410-1.110 1.040-1.360 1.750-.210.510-.150 1.070-.140 1.610.240 1.640 1.820 3.020 3.500 2.870 1.120-.010 2.190-.660 2.770-1.610.190-.330.400-.670.410-1.060.100-1.790.060-3.570.070-5.360.010-4.030-.010-8.050.020-12.070Z', instagram: 'M7 2.500h10A4.500 4.500 0 0 1 21.500 7v10a4.500 4.500 0 0 1-4.500 4.500H7A4.500 4.500 0 0 1 2.500 17V7A4.500 4.500 0 0 1 7 2.500ZM12 7.800a4.200 4.200 0 1 0 0 8.400 4.200 4.200 0 0 0 0-8.400ZM17.300 6.700h.01', facebook: 'M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.990 4.388 10.954 10.125 11.854v-8.385H7.078v-3.470h3.047V9.430c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.830c-1.491 0-1.956.925-1.956 1.874v2.250h3.328l-.532 3.470h-2.796v8.385C19.612 23.027 24 18.062 24 12.073Z', pinterest: 'M12.017 0C5.396 0 .029 5.367.029 11.987c0 5.079 3.158 9.417 7.618 11.162-.105-.949-.199-2.403.041-3.439.219-.937 1.406-5.957 1.406-5.957s-.359-.720-.359-1.781c0-1.663.967-2.911 2.168-2.911 1.024 0 1.518.769 1.518 1.688 0 1.029-.653 2.567-.992 3.992-.285 1.193.600 2.165 1.775 2.165 2.128 0 3.768-2.245 3.768-5.487 0-2.861-2.063-4.869-5.008-4.869-3.410 0-5.409 2.562-5.409 5.199 0 1.033.394 2.143.889 2.741.099.120.112.225.085.345-.090.375-.293 1.199-.334 1.363-.053.225-.172.271-.401.165-1.495-.690-2.433-2.878-2.433-4.646 0-3.776 2.748-7.252 7.920-7.252 4.158 0 7.392 2.967 7.392 6.923 0 4.135-2.607 7.462-6.233 7.462-1.214 0-2.354-.629-2.758-1.379l-.749 2.848c-.269 1.045-1.004 2.352-1.498 3.146 1.123.345 2.306.535 3.550.535 6.607 0 11.985-5.365 11.985-11.987C23.970 5.390 18.592.026 11.985.026Z' };
const titled = (d, text, ...more) => el('div', { class: 'cardhead' }, icon(d), el('h3', {}, text), ...more);
const words = (b, text) => { b.lastChild.textContent = text; }; // changes a button's words and keeps its icon
const VIDEOS = 'video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm', PHOTOS = 'image/*,.jpg,.jpeg,.png,.webp,.avif', SOUNDS = 'audio/*,.mp3,.m4a,.aac,.wav,.ogg,.opus,.flac';
// A saved file shown on the page. Its address is let go once the page has read it.
const shot = (id, props) => { const img = el('img', { alt: '', ...props }); getVideo(id).then((b) => { if (!b) return; img.src = URL.createObjectURL(b); img.onload = () => URL.revokeObjectURL(img.src); }).catch(() => {}); return img; };
const player = (id) => { const a = el('audio', { controls: true, preload: 'metadata' }); getVideo(id).then((b) => { if (b) a.src = URL.createObjectURL(b); }).catch(() => {}); return a; };
const local = (ms) => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const nice = (ms) => new Date(ms).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function socialPage({ act, toast, modal, closeModal, leaveModal, setGuard, slow, getState, go }) {
  let pane = 'create';
  let composer = null; // kept between redraws, so nothing you typed is lost
  let playing = '';

  function compose(post) {
    if (playing) { URL.revokeObjectURL(playing); playing = ''; }
    const d = {
      id: post?.id, file: null, videoId: post?.videoId || '', video: post?.video || null, frames: [], caption: post?.caption || '',
      photos: [...(post?.photos || [])], sound: post?.sound || null, each: post?.each || 3, as: Object.fromEntries(PLATFORM_IDS.map((id) => [id, post?.targets[id]?.as || ''])),
      press: post?.press ?? upgradePosts(getState()).settings.social.press,
      on: Object.fromEntries(PLATFORM_IDS.map((id) => [id, !!post?.targets[id]])),
      own: Object.fromEntries(PLATFORM_IDS.map((id) => [id, post?.targets[id]?.caption || ''])),
      opts: Object.fromEntries(PLATFORM_IDS.map((id) => [id, { ...(id === 'pinterest' && { board: upgradePosts(getState()).settings.social.board || '' }), ...post?.targets[id]?.opts }])),
    };
    let reading = null; // frames are read in the background after a video is chosen

    // Video, or photos with a sound
    const stage = el('div', { class: 'stage' });
    const picker = el('input', { type: 'file', accept: `${VIDEOS},${PHOTOS}`, multiple: true, hidden: true, onchange: (e) => { takeAll([...e.target.files]); e.target.value = ''; } });
    const soundPicker = el('input', { type: 'file', accept: `${SOUNDS},.mp4,.mov,.webm`, hidden: true, onchange: (e) => { if (e.target.files[0]) takeSound(e.target.files[0]); e.target.value = ''; } });
    const show = (blob) => {
      if (playing) URL.revokeObjectURL(playing);
      playing = URL.createObjectURL(blob);
      const info = el('p', { class: 'muted' });
      const v = el('video', { src: playing, controls: true, playsInline: true, preload: 'metadata', onerror: () => { info.textContent = `${d.video.name}. No preview here, but it can still be posted.`; v.hidden = true; } });
      info.textContent = [d.video.name, `${(blob.size / 1048576).toFixed(1)} MB`, d.video.seconds && clock(d.video.seconds)].filter(Boolean).join(' · ');
      stage.replaceChildren(v, info, el('div', { class: 'row' }, button('Change', () => picker.click()), button('Remove', () => { d.file = null; d.videoId = ''; d.video = null; d.frames = []; reading = null; empty(); }, 'plain')));
    };
    const empty = () => { stage.replaceChildren(el('div', { class: 'drop tall' }, icon(PHOTOS_ART), el('b', {}, 'Drop a video or photos here'), el('span', { class: 'muted' }, 'One video up to 500 MB, or up to 35 photos for a slide post'), button([icon(UPLOAD), 'Choose from files'], () => picker.click()))); drawCards(); };
    async function take(file) {
      try { checkFile(file); } catch (e) { return toast(e.message, true); }
      if (d.photos.length && !confirm('Replace your photos with this video?')) return;
      d.photos = []; d.sound = null;
      d.file = file; d.videoId = ''; d.frames = []; d.video = { name: file.name };
      show(file); drawCards();
      const job = look(file).then((r) => {
        if (d.file !== file || !r) return;
        d.frames = r.frames; d.video = { name: file.name, seconds: r.seconds, width: r.width, height: r.height };
        stage.querySelector('p').textContent = [file.name, `${(file.size / 1048576).toFixed(1)} MB`, r.seconds && clock(r.seconds), r.width > r.height && 'Tall videos (9:16) fit these apps best'].filter(Boolean).join(' · ');
      });
      reading = job;
    }
    async function takeAll(files) {
      if (!files.length) return;
      const photos = files.filter(isPhoto), sound = files.find(isSound), video = files.find((f) => !isPhoto(f) && !isSound(f));
      if (photos.length) await takePhotos(photos); else if (video) return take(video);
      if (sound) await takeSound(sound);
    }
    let adding = 0;
    async function takePhotos(files) {
      if ((d.file || (d.videoId && !d.photos.length)) && !confirm('Replace your video with these photos?')) return;
      d.file = null; d.videoId = ''; d.video = null; d.frames = []; reading = null;
      const room = MOST_SLIDES - d.photos.length - adding, list = files.slice(0, Math.max(0, room));
      if (list.length < files.length) toast(`A post can have up to ${MOST_SLIDES} photos, so ${plural(files.length - list.length, 'photo')} ${files.length - list.length === 1 ? 'was' : 'were'} left out.`, true);
      adding += list.length; slides();
      for (const f of list) { try { const p = await preparePhoto(f); d.photos.push(await putVideo(p.blob, p.small)); } catch (e) { toast(e.message, true); } adding--; slides(); }
      if (!d.photos.length) empty();
    }
    async function takeSound(file) {
      if (!d.photos.length && !adding) return toast('Add photos first. A video already has its own sound.', true);
      try { await readSound(file); d.sound = { id: await putVideo(file), name: file.name }; slides(); } catch (e) { toast(e.message, true); }
    }
    let drag = -1;
    const shift = (from, to) => { if (from < 0 || to < 0 || to >= d.photos.length || from === to) return; d.photos.splice(to, 0, ...d.photos.splice(from, 1)); slides(); };
    function slides() {
      if (playing) { URL.revokeObjectURL(playing); playing = ''; }
      const slot = (id, n) => el('div', { class: 'slot has', draggable: true, tabIndex: 0, title: 'Drag to move', 'aria-label': `Photo ${n + 1}. Use the left and right arrow keys to move it.`,
        ondragstart: (e) => { drag = n; e.dataTransfer.setData('text/plain', 'photo'); }, ondragover: (e) => e.preventDefault(), ondrop: (e) => { if (drag < 0) return; e.preventDefault(); e.stopPropagation(); shift(drag, n); drag = -1; }, ondragend: () => { drag = -1; },
        onkeydown: (e) => { const to = { ArrowLeft: n - 1, ArrowRight: n + 1 }[e.key]; if (to == null || to < 0 || to >= d.photos.length) return; e.preventDefault(); shift(n, to); stage.querySelectorAll('.slot')[to].focus(); } },
      shot(id), el('span', { class: 'tag' }, String(n + 1)), el('button', { type: 'button', class: 'off', 'aria-label': `Remove photo ${n + 1}`, onclick: () => { d.photos.splice(n, 1); if (d.photos.length) slides(); else { d.sound = null; empty(); } } }, icon('M6 6l12 12M18 6 6 18')));
      const each = select('each', [2, 3, 4, 5, 7, 10].map((n) => [n, `${n} seconds`]), d.each); each.onchange = () => { d.each = Number(each.value); slides(); };
      stage.replaceChildren(el('div', { class: 'slides' }, d.photos.map(slot), Array.from({ length: adding }, () => el('div', { class: 'slot wait', role: 'status' }, 'Adding…')), d.photos.length + adding < MOST_SLIDES && el('button', { type: 'button', class: 'slot', 'aria-label': 'Add photos', title: 'Add photos', onclick: () => picker.click() }, icon('M12 5v14M5 12h14'))),
        el('p', { class: 'muted' }, d.photos.length > 1 ? `${d.photos.length} slides. Drag to change the order.` : 'Add more photos to make slides.'),
        el('div', { class: 'soundrow' }, d.sound ? [el('div', { class: 'row' }, el('span', { class: 'grow' }, d.sound.name), button('Remove', () => { d.sound = null; slides(); }, 'plain')), player(d.sound.id)] : button('Add a sound', () => soundPicker.click()),
          field('Each slide shows for', each, 'Used when the slides go up as a video.'),
          slow('Preview as a video', 'Making it…', async () => { const v = await render(); const url = URL.createObjectURL(v); modal('Your slides as a video', el('video', { src: url, controls: true, autoplay: true, playsInline: true, class: 'big' }), el('div', { class: 'foot' }, button('Save to this PC', () => download('slides.mp4', v)), button('Close', closeModal))); document.getElementById('dialog').addEventListener('close', (e) => { e.target.querySelector('video')?.pause(); setTimeout(() => URL.revokeObjectURL(url), 3000); }, { once: true }); })));
      drawCards();
    }
    // The slides as an MP4, made again only when something about them changed.
    let made = { key: '', blob: null };
    const slidesKey = () => [...d.photos, d.sound?.id, d.each].join('|');
    async function render(onStep) {
      const key = slidesKey();
      if (made.key === key) return made.blob;
      const photos = await Promise.all(d.photos.map(getVideo)), sound = d.sound && await getVideo(d.sound.id);
      if (!photos.length) throw new Error('Add photos first.');
      if (photos.some((p) => !p) || (d.sound && !sound)) throw new Error('Some of these files are no longer saved here. Add them again.');
      const r = await slideshow({ photos, sound, each: d.each, onStep });
      made = { key, blob: r.blob };
      d.video = { name: 'slides.mp4', seconds: r.seconds, width: r.width, height: r.height };
      return r.blob;
    }
    const sendsAs = (id) => goesAs({ photos: d.photos, sound: d.sound, targets: { [id]: { as: d.as[id] } } }, id);
    const zone = el('div', { class: 'zone', ondragover: (e) => { e.preventDefault(); if (drag < 0) zone.classList.add('over'); }, ondragleave: (e) => { if (!zone.contains(e.relatedTarget)) zone.classList.remove('over'); }, ondrop: (e) => { e.preventDefault(); zone.classList.remove('over'); takeAll([...e.dataTransfer.files]); } }, stage, picker, soundPicker);
    // Caption
    const count = el('small', {});
    const caption = el('textarea', { value: d.caption, placeholder: 'Write your caption and hashtags', 'aria-label': 'Caption', oninput: () => { d.caption = caption.value; tally(); } });
    const tally = () => {
      const on = PLATFORM_IDS.filter((id) => d.on[id] && !d.own[id]);
      const low = on.sort((a, b) => PLATFORMS[a].caption - PLATFORMS[b].caption)[0];
      count.textContent = `${caption.value.length} characters${low ? `. ${PLATFORMS[low].name} allows ${PLATFORMS[low].caption}.` : ''}`;
      count.className = low && caption.value.trim().length > PLATFORMS[low].caption ? 'error' : '';
    };
    const about = el('input', { class: 'grow', placeholder: 'Add a short description or context', 'aria-label': 'What the post is about' });
    const ai = slow([icon(SPARK), 'Write with AI'], 'Writing…', async () => {
      const using = chosenAi(await secrets.get());
      if (!using.key) throw new Error(noAi(using));
      if (!d.file && !d.videoId && !d.photos.length) throw new Error('Add a video or photos first.');
      if (reading) await reading;
      const pics = d.photos.length ? (await Promise.all(d.photos.slice(0, 8).map(async (id) => await getCover(id) || getVideo(id)))).filter(Boolean) : null;
      if (!pics && !d.frames.length && d.videoId) { const blob = await getVideo(d.videoId); d.frames = (blob && (await look(blob))?.frames) || []; }
      const on = PLATFORM_IDS.filter((id) => d.on[id]);
      const out = await writeCaptions({ ai: using, about: about.value.trim(), photos: !!pics, images: await Promise.all((pics || d.frames).map(base64)), platforms: Object.fromEntries(on.map((id) => [id, PLATFORMS[id].caption])) });
      caption.value = d.caption = out.main;
      for (const id of on) d.own[id] = out[id];
      if (out.pinTitle) d.opts.pinterest.title = out.pinTitle.slice(0, 100);
      drawCards(); tally(); toast('Captions written. Read them before you post.');
    }, 'primary');

    // Platforms
    const cards = el('div', { class: 'platforms' });
    const drawCards = () => cards.replaceChildren(...PLATFORM_IDS.map((id) => {
      const p = PLATFORMS[id];
      const own = el('textarea', { value: d.own[id], placeholder: 'Uses the main caption', 'aria-label': `${p.name} caption`, oninput: () => { d.own[id] = own.value; tally(); } });
      return el('section', { class: `platform ${d.on[id] ? 'on' : ''}` },
        el('label', { class: 'flip' }, el('span', { class: `plogo ${id}` }, icon(LOGOS[id])), el('b', {}, p.name), el('input', { type: 'checkbox', role: 'switch', class: 'switch', checked: d.on[id], 'aria-label': `Post on ${p.name}`, onchange: (e) => { d.on[id] = e.target.checked; drawCards(); tally(); cards.querySelectorAll('.switch')[PLATFORM_IDS.indexOf(id)].focus(); } })),
        d.on[id] && el('div', { class: 'opts' },
          d.photos.length > 0 && (p.photos ? (() => { const s = select('', [['photos', p.photos === 1 && d.photos.length > 1 ? 'First photo only, no sound' : 'Photos, no sound'], ['video', d.sound ? 'Video with your sound' : 'Video of the slides']], sendsAs(id)); s.onchange = () => { d.as[id] = s.value; }; return field('Send as', s); })() : el('small', {}, `Goes up as a video${d.sound ? ' with your sound' : ''}. TikTok’s help describes photo posts only for its phone app.`)),
          Object.entries(p.options).map(([k, o]) => {
            const keep = (e) => { d.opts[id][k] = o.kind === 'check' ? e.target.checked : e.target.value; };
            if (o.kind === 'check') return check('', o.label, !!d.opts[id][k], keep);
            if (o.kind === 'select') { const s = select('', o.choices, d.opts[id][k] || ''); s.onchange = keep; return field(o.label, s); }
            return field(o.label, el('input', { type: o.kind, value: d.opts[id][k] || '', maxLength: o.max, placeholder: o.kind === 'url' ? 'https://' : '', oninput: keep }));
          }),
          el('details', { open: !!d.own[id] }, el('summary', {}, `Different caption for ${p.name}`), own),
          p.note && el('small', {}, p.note)));
    }));

    // When
    const later = !!post?.scheduled;
    const at = el('input', { type: 'datetime-local', value: later ? local(post.runAt) : '', min: local(Date.now()), 'aria-label': 'Date and time', hidden: !later });
    const radio = (group, value, label, on, onchange) => el('label', { class: 'check' }, el('input', { type: 'radio', name: group, value, checked: on, onchange, style: 'padding:0' }), label);
    const submit = el('button', { type: 'button', class: 'primary' }, icon(SEND), el('span', {}, later ? 'Schedule post' : 'Post now'));
    const setLater = (on) => { at.hidden = !on; if (on && !at.value) at.value = local(Math.ceil((Date.now() + 3600000) / 900000) * 900000); words(submit, on ? 'Schedule post' : 'Post now'); };
    const save = async (draft) => {
      if (adding) throw new Error('Your photos are still being added.');
      if (!draft && !d.file && !d.videoId && !d.photos.length) throw new Error('Add a video or photos first.');
      const when = at.hidden ? null : new Date(at.value).getTime();
      if (!at.hidden && !Number.isFinite(when)) throw new Error('Pick a date and time.');
      if (reading) await reading;
      let fresh = '';
      if (d.photos.length) {
        const key = slidesKey(), needs = !draft && PLATFORM_IDS.some((id) => d.on[id] && sendsAs(id) === 'video');
        if (!needs) { d.videoId = ''; d.video = null; } else if (!d.videoId || d.video?.made !== key) {
          const blob = await render((n) => { words(submit, `Making the video… ${n}%`); });
          fresh = d.videoId = await putVideo(blob); d.video = { ...d.video, name: 'slides.mp4', made: key };
        }
      } else if (d.file) fresh = d.videoId = await putVideo(d.file, d.frames[0]);
      try {
        await send('savePost', { post: { id: d.id, draft, videoId: d.videoId, video: d.video, photos: d.photos, sound: d.sound, each: d.each, caption: d.caption, press: d.press, runAt: when, targets: Object.fromEntries(PLATFORM_IDS.filter((id) => d.on[id]).map((id) => [id, { caption: d.own[id], opts: d.opts[id], as: d.as[id] }])) } });
      } catch (e) { if (fresh) { await deleteVideo(fresh); d.videoId = ''; } throw e; }
      toast(draft ? 'Draft saved.' : when ? `Scheduled for ${nice(when)}.` : 'Opening each platform now. Keep this browser open.');
      composer = null; pane = 'waiting'; go('social');
    };
    const busy = (b, during, draft) => async () => { const was = b.textContent; b.disabled = true; words(b, during); try { await save(draft); } catch (e) { toast(e.message, true); } finally { b.disabled = false; words(b, was); } };
    submit.onclick = busy(submit, 'Saving…', false);
    const draft = button([icon(DISK), el('span', {}, 'Save draft')]); draft.onclick = busy(draft, 'Saving…', true);

    if (d.photos.length) slides(); else empty();
    tally();
    if (d.videoId && !d.photos.length) getVideo(d.videoId).then((b) => {
      if (!b) { d.videoId = ''; d.video = null; return; }
      d.video ||= { name: 'Video' }; show(b);
      // A video copied from a site hasn't been measured yet, and its length is checked before posting.
      if (!d.video.seconds) { const id = d.videoId; reading = look(b).then((r) => { if (r && d.videoId === id) { d.frames = r.frames; d.video = { ...d.video, seconds: r.seconds, width: r.width, height: r.height }; } }); }
    });
    return el('div', { class: 'composer' }, zone, el('div', { class: 'side' },
      el('div', { class: 'panel words' }, titled(PEN, 'Caption', count), caption,
        titled(SPARK, 'What’s it about?', el('small', {}, 'Optional')), el('div', { class: 'row' }, about, ai), el('small', {}, 'AI sees up to eight photos or six video frames, not the sound. Uses the AI you chose in Settings.')),
      el('div', { class: 'panel' }, titled(LAYERS, 'Post to'), cards),
      el('div', { class: 'duo' }, el('div', { class: 'panel' }, titled(CALENDAR, 'When'),
        el('div', { class: 'row whenrow', role: 'radiogroup', 'aria-label': 'When' }, radio('when', 'now', 'Now', !later, () => setLater(false)), radio('when', 'later', 'Schedule', later, () => setLater(true)), at)),
        el('div', { class: 'panel' }, titled(FLAG, 'Final step'),
        el('div', { class: 'stack', role: 'radiogroup', 'aria-label': 'Final step' }, radio('press', 'me', 'Fill everything in and let me press Post', !d.press, () => { d.press = false; }), radio('press', 'app', 'Press Post for me', d.press, () => { d.press = true; })),
        el('p', { class: 'muted' }, 'These sites limit automated posting, so letting TinyHub press Post carries some risk to your accounts.'))),
      el('div', { class: 'foot' }, submit, draft, d.id && button('Cancel changes', () => { composer = null; pane = 'waiting'; go('social'); }, 'plain'))));
  }

  const TONE = { draft: ['off', 'Draft'], waiting: ['wait', 'Waiting'], running: ['wait', 'Posting'], posted: ['good', 'Posted'], 'needs you': ['bad', 'Needs you'], skipped: ['off', 'Skipped'] };
  const when = (ms) => new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
  const said = (post, id) => ((id && captionFor(post, id)) || post.caption || post.video?.name || 'No caption').split('\n')[0].slice(0, 90);
  const whole = (n) => (n == null ? '–' : n.toLocaleString('en-US'));
  const compact = (n) => (n < 10000 ? n.toLocaleString('en-US') : n.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 1 }));
  const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

  function row(post) {
    const have = mediaOf(post).length > 0 && !post.gone, face = post.photos?.[0] || post.videoId, ids = PLATFORM_IDS.filter((id) => post.targets[id]), where = ids.find((id) => post.targets[id].url);
    const thumb = have ? el('button', { type: 'button', class: 'thumb', 'aria-label': post.photos?.length ? 'See the photos' : 'Play the video', title: post.photos?.length ? 'See the photos' : 'Play the video', onclick: () => play(post) }, icon(VIDEO)) : el('div', { class: 'thumb' }, icon(VIDEO));
    if (face) getCover(face).then((b) => { if (!b) return; const url = URL.createObjectURL(b); thumb.replaceChildren(el('img', { alt: '', src: url, onload: () => URL.revokeObjectURL(url) })); }).catch(() => {});
    const running = ids.some((id) => post.targets[id].status === 'running');
    const last = Math.max(...ids.map((id) => post.targets[id].at || 0));
    return el('div', { class: 'post' },
      el('div', { class: 'row' }, thumb, el('div', { class: 'grow' }, el('b', {}, said(post, post.caption ? '' : ids[0])),
        el('div', { class: 'muted' }, post.draft ? 'Draft' : finished(post) ? `Posted ${when(last)}` : post.scheduled ? nice(post.runAt) : 'Now', post.photos?.length > 0 && `, ${plural(post.photos.length, 'photo')}${post.sound ? ' with sound' : ''}`)),
      canEdit(post) && button('Edit', () => { composer = compose(post); pane = 'create'; go('social'); }),
      finished(post) && (have ? button('Post again', () => reuse(post, ids[0]), 'primary') : [where && slow('Get it back', 'Copying…', () => getAgain(post, where)), button('Use caption again', () => reuse(post, ids[0]))]),
      !running && button(finished(post) ? 'Remove' : 'Delete', () => { if (confirm(finished(post) ? 'Remove this post and its numbers from TinyHub? It stays up on the site.' : 'Delete this post and TinyHub’s copy of its video or photos? Anything already on a platform stays up.')) act('deletePost', { id: post.id }); }, 'plain')),
      ids.map((id) => {
        const t = post.targets[id], [tone, label] = TONE[t.status], n = latest(t);
        return el('div', { class: 'target' }, el('span', { class: 'where' }, PLATFORMS[id].name), el('span', { class: `state ${tone}` }, label), t.status === 'needs you' && [el('span', { class: 'why' }, t.error),
          el('div', { class: 'row' }, t.tab && button('Show the page', () => act('showPost', { id: post.id, target: id }), 'primary'), button('I posted it', () => act('settlePost', { id: post.id, target: id, posted: true })),
            button('Try again', () => { if (!t.pressed || confirm(`Post was already pressed on ${PLATFORMS[id].name}. Have you checked it isn’t up? Trying again could post it twice.`)) act('retryPost', { id: post.id, target: id }); }),
            button('Skip', () => act('settlePost', { id: post.id, target: id, posted: false }), 'plain'))],
          t.status === 'posted' && [el('span', { class: 'why' }, n ? Object.entries(COUNTS).filter(([k]) => n[k] != null).map(([k, l]) => `${whole(n[k])} ${l.toLowerCase()}`).join(' · ') : t.url ? 'No numbers yet' : seeking(upgradePosts(getState()), post, t) ? 'Looking for its link' : 'Add its link to see its numbers'),
            t.url && link('Open', t.url), button(t.url ? 'Edit' : 'Add link', () => details(post, id))]);
      }));
  }

  // Starts a new post from an older one, with its video or photos when TinyHub has them. The other platforms are switched on.
  function reuse(post, id) {
    const have = mediaOf(post).length > 0 && !post.gone;
    const text = (id && captionFor(post, id)) || post.caption;
    if (composer?.querySelector('textarea').value.trim() && !confirm('Replace the post you’re writing now?')) return;
    const others = have ? PLATFORM_IDS.filter((x) => post.targets[x]?.status !== 'posted' && x !== 'pinterest') : [];
    composer = compose({ caption: text, videoId: have ? post.videoId : '', video: have ? post.video : null, ...(have && { photos: post.photos, sound: post.sound, each: post.each }), targets: Object.fromEntries(others.map((x) => [x, {}])) }); pane = 'create'; go('social');
    toast(have ? `The ${post.photos?.length ? 'photos' : 'video'} and caption are in a new post. Check the platforms, then post it.` : 'Caption copied into a new post. Change anything you like.');
  }

  async function play(post) {
    if (post.photos?.length) {
      return modal(said(post, PLATFORM_IDS.find((id) => post.targets[id])), el('div', { class: 'shots big' }, post.photos.map((id) => shot(id))), post.sound && el('div', { class: 'stage' }, player(post.sound.id)),
        el('div', { class: 'foot' }, button('Post again', () => { closeModal(); reuse(post, PLATFORM_IDS.find((id) => post.targets[id])); }, 'primary'), button(post.videoId ? 'Save the video to this PC' : 'Save photos to this PC', async () => { if (post.videoId) return download('slides.mp4', await getVideo(post.videoId)); for (const [n, id] of post.photos.entries()) download(`photo-${n + 1}.jpg`, await getVideo(id)); }), button('Close', closeModal)));
    }
    const blob = await getVideo(post.videoId);
    if (!blob) return toast('That video is no longer saved here.', true);
    const url = URL.createObjectURL(blob);
    modal(said(post, PLATFORM_IDS.find((id) => post.targets[id])), el('video', { src: url, controls: true, autoplay: true, playsInline: true, class: 'big' }),
      el('div', { class: 'foot' }, button('Post again', () => { closeModal(); reuse(post, PLATFORM_IDS.find((id) => post.targets[id])); }, 'primary'), button('Save to this PC', () => download(post.video?.name || 'video.mp4', blob)), button('Close', closeModal)));
    document.getElementById('dialog').addEventListener('close', (e) => { e.target.querySelector('video')?.pause(); setTimeout(() => URL.revokeObjectURL(url), 3000); }, { once: true });
  }

  // The small picture for the list, made once from the video.
  async function cover(videoId) { const r = await look(await getVideo(videoId), 1); if (r) await setCover(videoId, r.frames[0]); return r; }
  async function getAgain(post, id) {
    const got = await send('fetchVideo', { id: post.id, target: id });
    if (got.videoId) await cover(got.videoId);
    draw();
    toast(`${got.photos ? plural(got.photos, 'photo') : 'Video'} copied${got.sound ? ', with sound.' : '. No sound came with it.'}`);
  }
  // ---------- Posts already on the sites ----------

  const countBoxes = (n) => Object.fromEntries(Object.keys(COUNTS).map((k) => [k, el('input', { type: 'number', min: 0, step: 1, value: n?.[k] ?? '' })]));
  const boxGrid = (boxes) => el('div', { class: 'grid' }, Object.entries(COUNTS).map(([k, l]) => field(l, boxes[k])));
  const boxValues = (boxes) => Object.fromEntries(Object.entries(boxes).map(([k, b]) => [k, b.value]));

  function details(post, id) {
    const t = post.targets[id], url = el('input', { type: 'text', value: t.url || '', placeholder: 'https://' });
    const caption = el('textarea', { value: captionFor(post, id) }), boxes = countBoxes(latest(t));
    const f = el('form', { onsubmit: async (e) => {
      e.preventDefault();
      let to;
      try { if (url.value.trim() && url.value.trim() !== t.url) to = postLink(url.value); } catch (err) { return toast(err.message, true); }
      const typed = boxValues(boxes), was = latest(t), changed = Object.keys(typed).some((k) => typed[k] !== String(was?.[k] ?? ''));
      const read = to && !changed; // a new link brings its own numbers
      const b = e.submitter; if (b) { b.disabled = true; if (read) b.textContent = 'Reading the post…'; }
      try {
        const got = read || (to && !to.key) ? await send('readPost', { url: to.url }) : null;
        await send('editPosted', { id: post.id, target: id, edit: { caption: caption.value, link: got ? { id: got.id, key: got.key, url: got.url } : to, stats: changed ? typed : got?.stats } });
        closeModal(); toast('Saved.');
      } catch (err) { toast(err.message, true); if (b) { b.disabled = false; b.textContent = 'Save'; } }
    } }, field('Link to the post', url), el('div', { style: 'margin-top:14px' }, field('Caption', caption, 'Changes here stay in TinyHub. The post on the site isn’t edited.')),
    el('h2', {}, 'Numbers'), el('p', { class: 'muted' }, 'Read from the post’s page. Type in anything the site doesn’t show there, such as Instagram or Pinterest views.'), boxGrid(boxes),
    el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Save'), button('Cancel', closeModal)));
    modal(`${PLATFORMS[id].name} post`, f);
  }

  function addOld() {
    const links = el('textarea', { placeholder: 'https://www.tiktok.com/@you/video/…\nhttps://www.instagram.com/reel/…', 'aria-label': 'Links to your posts, one per line', style: 'min-height:90px' });
    const wantVideo = check('video', 'Copy the video or photos too, with their sound', true);
    const found = el('div', {}), list = [];
    let saved = false;
    const filesOf = (x) => mediaOf({ ...x, sound: x.audio }), forget = (x) => { for (const id of filesOf(x)) deleteVideo(id); };
    const save = async (again) => {
      const n = await send('addPosted', { posts: list.map((x) => ({ id: x.id, key: x.key, url: x.url, at: x.at || (x.date.value ? new Date(`${x.date.value}T12:00`).getTime() : null), caption: x.caption.value, stats: boxValues(x.boxes), videoId: x.videoId, video: x.video, photos: x.photos, sound: x.audio })) });
      saved = true;
      const first = list[0];
      closeModal(); pane = 'posted'; from = 'added';
      if (n < list.length) { const kept = new Set(upgradePosts((await chrome.storage.local.get('state')).state).posts.flatMap(mediaOf)); for (const x of list) if (!filesOf(x).some((id) => kept.has(id))) forget(x); }
      if (again) reuse({ caption: first.caption.value.trim(), videoId: first.videoId, video: first.video, photos: first.photos, sound: first.audio, targets: { [first.id]: { status: 'posted' } } });
      else { go('social'); toast(n === list.length ? `${plural(n, 'post')} added.` : `${plural(n, 'post')} added. The rest were already here.`); }
    };
    const saveButton = slow('Save posts', 'Saving…', () => save(false), 'primary'), again = slow('Save and post it elsewhere', 'Saving…', () => save(true));
    const buttons = () => { saveButton.hidden = !list.length; again.hidden = list.length !== 1 || !filesOf(list[0]).length; };
    const drop = (x) => { list.splice(list.indexOf(x), 1); x.box.remove(); forget(x); buttons(); };
    const card = (r, why) => {
      const x = { ...r, caption: el('textarea', { value: r.caption || '', 'aria-label': 'Caption', placeholder: 'Type or paste the caption' }), boxes: countBoxes(r.stats), date: el('input', { type: 'date', value: r.at ? new Date(r.at).toLocaleDateString('en-CA') : '' }), clip: el('div', { class: 'clip' }) };
      const day = x.date.value; x.date.onchange = () => { if (x.date.value !== day) x.at = null; };
      const pick = el('input', { type: 'file', accept: `${VIDEOS},${PHOTOS}`, multiple: true, hidden: true, onchange: async () => {
        const files = [...pick.files], photos = files.filter(isPhoto).slice(0, MOST_SLIDES); pick.value = ''; if (!files.length) return;
        const next = {};
        try {
          if (photos.length) { next.photos = []; for (const f of photos) { const p = await preparePhoto(f); next.photos.push(await putVideo(p.blob, p.small)); } } else { checkFile(files[0]); next.videoId = await putVideo(files[0]); next.video = { name: files[0].name }; }
          if (saved || !list.includes(x)) return forget(next);
          forget(x); Object.assign(x, { videoId: '', video: null, photos: [], audio: null, sound: null }, next);
          await clip();
        } catch (e) { forget(next); toast(e.message, true); }
      } });      const clip = async (note) => {
        const choose = button(filesOf(x).length ? 'Use other files' : 'Choose files', () => pick.click());
        if (x.photos?.length) {
          x.clip.replaceChildren(el('div', { class: 'shots', style: 'max-width:100%' }, x.photos.map((id) => shot(id))), el('div', {}, el('b', {}, `${plural(x.photos.length, 'photo')} ${x.audio ? 'copied, with the sound' : 'added'}`), !x.audio && x.sound === false && el('div', { class: 'muted' }, 'The site didn’t give a sound for this one.'), x.clips > 0 && el('div', { class: 'muted' }, `${plural(x.clips, 'video slide')} left out.`), x.audio && player(x.audio.id), el('div', { style: 'margin-top:8px' }, choose, pick)));
          return buttons();
        }
        if (!x.videoId) { x.clip.replaceChildren(el('span', { class: note ? 'error' : 'muted' }, note ? `Not copied: ${note}` : 'No video or photos with this one.'), choose, pick); return buttons(); }
        const blob = await getVideo(x.videoId), url = URL.createObjectURL(blob), v = el('video', { src: url, controls: true, playsInline: true, preload: 'metadata' });
        x.clip.replaceChildren(v, el('div', {}, el('b', {}, x.sound === false ? 'Video copied, but it has no sound on the site' : x.sound ? 'Video copied, with sound' : 'Video added'), el('div', { class: 'muted' }, `${(blob.size / 1048576).toFixed(1)} MB`), el('div', { style: 'margin-top:8px' }, choose, pick)));
        buttons();
        const id = x.videoId, m = await cover(id);
        if (m && x.videoId === id) x.video = { ...x.video, seconds: m.seconds, width: m.width, height: m.height };
      };
      x.box = el('div', { class: 'found' }, el('div', { class: 'row' }, el('b', { class: 'grow' }, PLATFORMS[r.id].name), link('Open', r.url), button('Leave out', () => drop(x), 'plain')), why && el('p', { class: 'error' }, `${why} You can still type it in here.`), x.clip, x.caption,
        el('div', { style: 'margin-top:12px' }, boxGrid(x.boxes)), el('div', { style: 'margin-top:12px;max-width:190px' }, field('Date posted', x.date)));
      clip(r.videoWhy).catch((e) => toast(e.message, true));
      return x;
    };
    const read = slow('Read posts', 'Reading…', async () => {
      const lines = [...new Set(links.value.split(/\s+/).filter(Boolean))], left = [], video = wantVideo.firstChild.checked;
      if (!lines.length) throw new Error('Paste at least one link first.');
      for (const [n, line] of lines.entries()) {
        const status = el('p', { class: 'muted', role: 'status' }, `Reading ${n + 1} of ${lines.length}.${video ? ' Copying can take a minute.' : ''}`);
        found.append(status);
        let want;
        try {
          want = postLink(line);
          const same = (id, key) => key && list.some((x) => x.id === id && x.key === key);
          if (!same(want.id, want.key)) {
            let r = want, why = '';
            try { r = await send('readPost', { url: line, video }); } catch (e) { why = e.message; if (!want.key) throw e; }
            if (!links.isConnected || !document.getElementById('dialog').open) { forget(r); return; } // you closed this window
            if (!same(r.id, r.key)) { const x = card(r, why); list.push(x); found.append(x.box); buttons(); } else forget(r);
          }
        } catch (e) { left.push(line); found.append(el('p', { class: 'error' }, `${line.slice(0, 80)}: ${e.message}`)); } finally { status.remove(); }
      }
      links.value = left.join('\n');
    });
    buttons();
    modal('Add posts you already posted', el('p', { class: 'muted' }, 'Paste a link to each of your own posts, one per line. TinyHub copies in the video or photos, caption, date and numbers, and you can change any of it before you save. Nothing on the sites is edited.'),
      links, el('div', { class: 'row', style: 'margin-top:10px' }, read, wantVideo), found, el('div', { class: 'foot' }, saveButton, again, button('Cancel', leaveModal)));
    setGuard(() => !list.length || confirm('Close without saving these posts?'));
    document.getElementById('dialog').addEventListener('close', () => { if (!saved) for (const x of list) forget(x); }, { once: true });
  }
  // ---------- Tabs ----------

  function sorted() {
    const { posts } = upgradePosts(getState()), at = (p) => Math.max(...Object.values(p.targets).map((t) => t.at || 0));
    return { waiting: posts.filter((p) => !finished(p)), done: posts.filter(finished).sort((a, b) => at(b) - at(a)) };
  }
  const has = (p, ...st) => Object.values(p.targets).some((t) => st.includes(t.status));
  const oldButton = (cls) => button('Add posts you already posted', addOld, cls);
  let allPosted = false, from = null; // which posts to show: '' all, 'tinyhub' or 'added'
  const FROM = { tinyhub: 'Made with TinyHub', added: 'Added by you', '': 'All' };

  function waitingPane() {
    const { waiting } = sorted(), { settings } = getState(), needs = waiting.filter((p) => has(p, 'needs you')), drafts = waiting.filter((p) => p.draft);
    const queued = waiting.filter((p) => !needs.includes(p) && !p.draft).sort((a, b) => a.runAt - b.runAt);
    const group = (title, list) => list.length > 0 && [el('h2', {}, `${title} (${list.length})`), el('div', { class: 'sales unposted' }, list.map(row))];
    return [settings.paused && queued.length > 0 && el('p', { class: 'error' }, 'Automations are paused, so scheduled posts won’t go out. Turn them back on in Automations.'),
      group('Needs you', needs), group('Scheduled', queued), group('Drafts', drafts), !waiting.length && el('div', { class: 'panel empty' }, 'Nothing is waiting to be posted.')];
  }
  function postedPane() {
    const { done } = sorted(), count = { tinyhub: done.filter((p) => !p.added).length, added: done.filter((p) => p.added).length, '': done.length };
    from ??= count.tinyhub || !count.added ? 'tinyhub' : 'added';
    const mine = done.filter((p) => !from || (from === 'added') === !!p.added), shown = allPosted ? mine : mine.slice(0, KEEP_VIDEOS);
    return [el('div', { class: 'row', style: 'margin-bottom:12px' }, el('p', { class: 'muted grow' }, `Your latest ${KEEP_VIDEOS} posts keep their video or photos, so you can open them or post them again.`), oldButton()),
      el('div', { id: 'social-from' }, segments('Which posts', Object.entries(FROM).map(([k, l]) => [k, l, count[k]]), from, (k) => { from = k; allPosted = false; draw(); document.querySelector('#social-from [aria-pressed=true]')?.focus(); })),
      mine.length ? el('div', { class: 'sales' }, shown.map(row), mine.length > shown.length && button(`Show all ${mine.length}`, () => { allPosted = true; draw(); }, 'more')) : el('div', { class: 'panel empty' }, from === 'tinyhub' ? 'Nothing posted with TinyHub yet.' : 'No posts yet. Add ones you posted before, or make a new one.')];
  }
  // ---------- Analytics ----------

  let only = '', whose = '', order = 'views', updating = '', stop = false;
  async function updateAll() {
    const list = socialReport(getState(), only, whose).rows.filter((r) => r.t.url), bad = [];
    stop = false;
    for (const [n, r] of list.entries()) {
      if (stop) break;
      updating = `Reading ${n + 1} of ${list.length}`; draw();
      try { await send('updatePost', { id: r.post.id, target: r.id }); } catch (e) { bad.push(`${PLATFORMS[r.id].name}: ${e.message}`); if (/human check|sign in/.test(e.message)) break; }
    }
    updating = ''; draw();
    toast(bad.length ? `${bad.length} couldn’t be read. ${bad[0]}` : stop ? 'Stopped.' : 'Numbers updated.', !!bad.length);
  }

  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MIX = { likes: '#d9822b', comments: '#3b8fe0', shares: '#178a66', saves: '#d6568f' };
  const chart = (title, note, body) => el('section', { class: 'panel' }, el('h3', {}, title), note && el('p', { class: 'muted' }, note), el('div', { style: 'margin-top:12px' }, body));
  const tile = (label, value) => el('div', {}, el('span', { class: 'muted' }, label), el('b', {}, value));
  function analyticsPane() {
    const s = upgradePosts(getState()), r = socialReport(s, only, whose), any = socialReport(s).rows.length, p = socialPatterns(r);
    if (!any) return [el('div', { class: 'panel empty' }, el('p', {}, 'Your numbers show here once TinyHub knows about your posts.'), el('div', { class: 'foot', style: 'justify-content:center' }, oldButton('primary')))];
    const platform = select('only', [['', 'All platforms'], ...PLATFORM_IDS.map((id) => [id, PLATFORMS[id].name])], only);
    platform.setAttribute('aria-label', 'Platform'); platform.onchange = () => { only = platform.value; draw(); };
    const which = select('whose', [['', 'All posts'], ['tinyhub', FROM.tinyhub], ['added', FROM.added]], whose);
    which.setAttribute('aria-label', 'Which posts'); which.onchange = () => { whose = which.value; draw(); };
    const sort = select('order', [...Object.entries(COUNTS).map(([k, l]) => [k, `Most ${l.toLowerCase()}`]), ['new', 'Newest']], order);
    sort.setAttribute('aria-label', 'Sort posts by'); sort.onchange = () => { order = sort.value; draw(); };
    const linked = r.rows.length - r.noLink, checked = Math.max(0, ...r.rows.map((x) => x.now?.at || 0));
    const list = r.rows.sort((a, b) => (order === 'new' ? 0 : (b.now?.[order] ?? -1) - (a.now?.[order] ?? -1)) || b.t.at - a.t.at).slice(0, 100);
    const change = (x) => { const n = x.before && x.now.views != null && x.before.views != null ? x.now.views - x.before.views : 0; return n !== 0 && el('div', { class: `change ${n > 0 ? 'up' : 'down'}`, title: `Since ${when(x.before.at)}` }, `${n > 0 ? '+' : ''}${whole(n)}`); };
    return [
      el('div', { class: 'row', style: 'margin-bottom:16px' }, el('span', { class: 'muted grow', role: 'status' }, updating ? `${updating}.` : checked ? `Last read ${when(checked)}.` : 'Not read yet.'), which, platform,
        updating ? button('Stop', () => { stop = true; }) : linked > 0 && button('Update numbers', updateAll, 'primary')),
      el('div', { class: 'panel row' }, el('label', { class: 'check grow' }, el('input', { type: 'checkbox', role: 'switch', class: 'switch', checked: s.settings.social.dailyPages, onchange: (e) => act('socialAuto', { on: e.target.checked }, e.target.checked ? 'Numbers will update by themselves.' : 'Automatic updates are off.') }), 'Update posts made with TinyHub automatically'), el('span', { class: s.settings.social.dailyPages && s.settings.paused ? 'error' : 'muted' }, s.settings.social.dailyPages && s.settings.paused ? 'On hold while automations are paused.' : 'Opens each post in a minimized window: daily for a month, then weekly until 90 days. Posts you added yourself change only when you press Update numbers.')),
      el('div', { class: 'stats' }, tile('Views', r.total.views == null ? '–' : compact(r.total.views)), ...['likes', 'comments', 'shares', 'saves'].map((k) => tile(COUNTS[k], r.total[k] == null ? '–' : compact(r.total[k]))), tile('Engagement', r.engagement == null ? '–' : `${r.engagement.toFixed(1)}%`)),
      el('p', { class: 'muted' }, [`From ${plural(r.read, 'post')}.`, r.engagement != null && 'Engagement is likes, comments, shares and saves for every 100 views.', r.noViews > 0 && `${plural(r.noViews, 'post')} ${r.noViews === 1 ? 'has' : 'have'} no view count, because the site doesn’t show it on the post. Choose Edit to type it in.`].filter(Boolean).join(' ')),
      r.noLink > 0 && el('div', { class: 'panel row' }, el('span', { class: 'grow' }, `${plural(r.noLink, 'post')} ${r.noLink === 1 ? 'has' : 'have'} no link, so TinyHub can’t read ${r.noLink === 1 ? 'its' : 'their'} numbers. For new posts it looks for the link itself during the first day.`), button('Add links', () => { pane = 'posted'; from = ''; draw(); })),
      r.growth.length > 1 && r.growth.at(-1).views > 0 && [el('h2', {}, 'Total views over time'), el('div', { class: 'panel' }, el('p', { class: 'muted' }, 'One point for each day you updated. Adding an older post raises the line too.'),
        lineChart(r.growth.map((g) => { const d = new Date(`${g.day}T12:00:00`); return { label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), full: when(d), value: g.views }; }), { title: 'Total views over time', show: whole, short: compact }))],
      el('div', { class: 'charts' },
        !only && r.byPlatform.some((x) => x.views) && chart('Views by platform', '', bars(r.byPlatform.filter((x) => x.views != null).sort((a, b) => b.views - a.views).map((x) => [PLATFORMS[x.id].name, x.views, `${compact(x.views)} · ${plural(x.posts, 'post')}`]))),
        !only && p.engagement.length > 1 && chart('Engagement by platform', 'Likes, comments, shares and saves for every 100 views.', bars([...p.engagement].sort((a, b) => b.rate - a.rate).map((x) => [PLATFORMS[x.id].name, x.rate, `${x.rate.toFixed(1)}%`]))),
        p.top.length > 1 && chart('Most watched posts', '', bars(p.top.map((x) => [said(x.post, x.id), x.now.views, `${compact(x.now.views)} · ${PLATFORMS[x.id].name}`]))),
        Object.values(p.mix).some((v) => v > 0) && chart('How people react', '', splitBar(Object.entries(MIX).map(([k, color]) => ({ name: COUNTS[k], value: p.mix[k], color })), { title: 'How people react', show: whole }))),
      p.days && [el('h2', {}, 'Best day to post'), el('div', { class: 'panel' }, el('p', { class: 'muted' }, `Average views for each post, by the day it went up. Based on ${plural(p.days.reduce((n, d) => n + d.posts, 0), 'post')}.`), columnChart(p.days.map((d, n) => ({ label: DAYS[n].slice(0, 3), full: `${DAYS[n]}, ${plural(d.posts, 'post')}`, values: [d.views] })), [{ name: 'Average views', color: 'var(--accent)' }], { title: 'Average views by day posted', show: whole, short: compact }))],
      el('div', { class: 'row' }, el('h2', { class: 'grow' }, 'Your posts'), sort),
      list.length ? el('div', { class: 'tablewrap' }, el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, 'Post'), Object.values(COUNTS).map((l) => el('th', { class: 'num' }, l)), el('th', {}, ''))),
        el('tbody', {}, list.map((x) => el('tr', {}, el('td', {}, x.t.url ? el('a', { class: 'title', href: x.t.url, target: '_blank', rel: 'noopener' }, said(x.post, x.id)) : el('span', { class: 'title' }, said(x.post, x.id)), el('div', { class: 'muted' }, `${PLATFORMS[x.id].name} · ${when(x.t.at)}`)),
          Object.keys(COUNTS).map((k) => el('td', { class: 'num' }, whole(x.now?.[k]), k === 'views' && x.now && change(x))), el('td', {}, button(x.t.url ? 'Edit' : 'Add link', () => details(x.post, x.id)))))))) : el('div', { class: 'panel empty' }, 'No posts on this platform yet.'),
    ];
  }

  const PANES = {
    create: () => [composer ||= compose(), el('p', { class: 'muted socialnote' }, `Scheduled posts need this PC awake and the browser open. TinyHub keeps the videos and photos of your latest ${KEEP_VIDEOS} posts so you can use them again, then clears the oldest. Your original file isn’t touched.`)],
    waiting: waitingPane, posted: postedPane, analytics: analyticsPane,
  };
  const tabs = () => { const { waiting, done } = sorted(); return segments('Social pages', [['create', [icon(SEND), 'New post']], ['waiting', [icon(LAYERS), 'Not posted yet'], waiting.length], ['posted', [icon(DONE), 'Posted'], done.length], ['analytics', [icon(CHART), 'Analytics']]], pane, (id) => { pane = id; draw(); document.querySelector('#social-tabs [aria-pressed=true]')?.focus(); }); };
  const body = () => PANES[pane]().flat(2).filter(Boolean);
  function draw() {
    document.getElementById('social-tabs')?.replaceChildren(tabs());
    document.getElementById('social-body')?.replaceChildren(...body());
  }

  return {
    view: () => [el('div', { class: 'socialart', 'aria-hidden': 'true' }), el('div', { class: 'top' }, el('div', { class: 'heading' }, el('h1', {}, 'Social Media', icon('M1 18C6 14 11 12 15 11M18 5l1.300 4.700L24 11l-4.700 1.300L18 17l-1.300-4.700L12 11l4.700-1.300Z')), el('p', { class: 'muted' }, 'Post videos and photos, and see how they do across your platforms.'))),
      el('div', { id: 'social-tabs' }, tabs()), el('div', { id: 'social-body' }, body())],
    // The composer stays exactly as you left it, and an open menu isn't closed under you.
    refresh: () => { if (pane === 'create' || document.activeElement?.matches('#social-body select')) document.getElementById('social-tabs')?.replaceChildren(tabs()); else draw(); },
    show: (id) => { pane = id; },
  };
}