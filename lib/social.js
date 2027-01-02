// Social posts: platform rules, scheduling and status. No browser calls, so it is testable.

const KEEP = ['', 'Keep my usual setting'];

// `photos` is how many photos Flow State sends there as photos. With 0, slides go up as a video.
// Each option has a `kind` the composer can draw. Empty means "leave it as the site has it".
export const PLATFORMS = {
  tiktok: {
    name: 'TikTok', caption: 4000, photos: 0, tags: 5, min: 1, max: 3600,
    url: 'https://www.tiktok.com/tiktokstudio/upload?from=webapp',
    options: {
      audience: { kind: 'select', label: 'Who can watch', choices: [KEEP, ['Everyone', 'Everyone'], ['Friends', 'Friends'], ['Only you', 'Only you']] },
      comments: { kind: 'select', label: 'Comments', choices: [KEEP, ['on', 'Allow'], ['off', 'Turn off']] },
      brand: { kind: 'check', label: 'Promotes my own business' },
      ai: { kind: 'check', label: 'Label as AI-generated' },
    },
  },
  instagram: {
    name: 'Instagram', caption: 2200, photos: 10, tags: 5, min: 3, max: 900,
    url: 'https://www.instagram.com/',
    options: {
      hideLikes: { kind: 'check', label: 'Hide like and view counts' },
      noComments: { kind: 'check', label: 'Turn off comments' },
    },
  },
  facebook: {
    name: 'Facebook', caption: 2200, photos: 30, tags: null, min: 3, max: null,
    url: 'https://www.facebook.com/reels/create',
    note: 'Posts as whichever profile or Page Facebook is switched to.',
    options: { audience: { kind: 'select', label: 'Who can see it', choices: [KEEP, ['Public', 'Public'], ['Friends', 'Friends'], ['Only me', 'Only me']] } },
  },
  pinterest: {
    name: 'Pinterest', caption: 500, photos: 1, tags: null, min: 4, max: 900,
    url: 'https://www.pinterest.com/pin-creation-tool/',
    options: {
      title: { kind: 'text', label: 'Pin title', max: 100 },
      board: { kind: 'text', label: 'Board name (required)', max: 50 },
      link: { kind: 'url', label: 'Link to open', max: 2000 },
      noComments: { kind: 'check', label: 'Turn off comments' },
    },
  },
};
export const PLATFORM_IDS = Object.keys(PLATFORMS);

export const LATE = 60 * 60000; // after this, a missed post asks you instead of going out late
const text = (v, max) => String(v ?? '').trim().slice(0, max);

export function upgradePosts(s) {
  s.posts ||= [];
  s.settings.social = { press: false, dailyPages: false, wait: {}, ...s.settings.social };
  return s;
}

export const findPost = (s, id) => s.posts.find((p) => p.id === id);
export const captionFor = (post, id) => post.targets[id]?.caption || post.caption;
const live = (post) => PLATFORM_IDS.filter((id) => post.targets[id]);

// A post is one video, or photos with an optional sound. Flow State can't add a sound to a photo post on these sites,
// so slides with a sound go up as a video made on this PC. `videoId` then holds that video.
export const goesAs = (post, id) => (!post.photos?.length || !PLATFORMS[id].photos ? 'video' : post.targets[id]?.as || (post.sound ? 'video' : 'photos'));
export const mediaOf = (post) => [post?.videoId, ...(post?.photos || []), post?.sound?.id].filter(Boolean);

// What stops this post from going out. Empty means ready.
export function problems(post) {
  const out = [];
  const slides = post.photos?.length || 0;
  if (!post.videoId && !slides) out.push('Add a video or photos.');
  if (!live(post).length) out.push('Turn on at least one platform.');
  for (const id of live(post)) {
    const p = PLATFORMS[id], t = post.targets[id], caption = captionFor(post, id), asVideo = goesAs(post, id) === 'video', sec = asVideo && post.video?.seconds;
    if (asVideo && slides && !post.videoId) out.push(`${p.name}: the slides haven’t been made into a video yet. Open the post and save it again.`);
    if (!asVideo && p.photos > 1 && slides > p.photos) out.push(`${p.name}: use ${p.photos} photos or fewer, or send the slides as a video.`);
    if (caption.length > p.caption) out.push(`${p.name}: shorten the caption to ${p.caption} characters (now ${caption.length}).`);
    const tags = (caption.match(/#[\p{L}\p{N}_]+/gu) || []).length;
    if (p.tags && tags > p.tags) out.push(`${p.name}: use ${p.tags} hashtags or fewer (now ${tags}).`);
    if (sec && sec < p.min) out.push(`${p.name}: videos need to be at least ${p.min} seconds.`);
    if (sec && p.max && sec > p.max) out.push(`${p.name}: videos can be up to ${p.max / 60} minutes.`);
    if (id === 'pinterest' && !t.opts.board) out.push('Pinterest: add the name of one of your boards.');
    if (t.opts.link && !/^https?:\/\/[^\s.]+\.\S+$/i.test(t.opts.link)) out.push(`${p.name}: the link should start with https://`);
  }
  return out;
}

const cleanOpts = (id, opts = {}) => Object.fromEntries(Object.entries(PLATFORMS[id].options).map(([k, o]) => [k,
  o.kind === 'check' ? !!opts[k] : o.kind === 'select' ? (o.choices.some(([v]) => v === opts[k]) ? opts[k] : '') : text(opts[k], o.max)]));

// A post can be changed until any platform has started on it.
export const canEdit = (post) => live(post).every((id) => ['draft', 'waiting', 'needs you'].includes(post.targets[id].status) && !post.targets[id].pressed);

export function savePost(s, data, now = Date.now()) {
  const old = data.id && findPost(s, data.id);
  if (data.id && !old) throw new Error('That post no longer exists.');
  if (old && !canEdit(old)) throw new Error('This post has already started, so it can’t be changed.');
  const runAt = data.runAt ? Number(data.runAt) : now;
  if (!Number.isFinite(runAt)) throw new Error('Pick a date and time.');
  if (!data.draft && data.runAt && runAt < now - 60000) throw new Error('That time has already passed. Pick a later one.');
  const status = data.draft ? 'draft' : 'waiting';
  const post = {
    id: old?.id || crypto.randomUUID(), createdAt: old?.createdAt || now, draft: !!data.draft, runAt, scheduled: !!data.runAt, press: !!data.press,
    videoId: data.videoId || '', video: data.video || null, photos: data.photos || [], sound: (data.photos?.length && data.sound) || null, each: data.each || 3, caption: text(data.caption, 5000),
    targets: Object.fromEntries(PLATFORM_IDS.filter((id) => data.targets?.[id]).map((id) => [id, { caption: text(data.targets[id].caption, 5000), opts: cleanOpts(id, data.targets[id].opts), ...(['photos', 'video'].includes(data.targets[id].as) && { as: data.targets[id].as }), status, error: '' }])),
  };
  const wrong = data.draft ? (mediaOf(post).length || post.caption ? [] : ['Add a video, photos or a caption first.']) : problems(post);
  if (wrong.length) throw new Error(wrong.join(' '));
  if (old) s.posts[s.posts.indexOf(old)] = post; else s.posts.push(post);
  s.settings.social.press = post.press;
  if (post.targets.pinterest?.opts.board) s.settings.social.board = post.targets.pinterest.opts.board; // filled in for you next time
  return post.id;
}

const waiting = (s) => s.posts.flatMap((post) => live(post).filter((id) => post.targets[id].status === 'waiting').map((id) => ({ post, id })))
  .sort((a, b) => (a.post.targets[a.id].later || 0) - (b.post.targets[b.id].later || 0) || a.post.runAt - b.post.runAt); // skipped ones last
const allowed = (s, post) => !s.settings.paused || !post.scheduled;

// Takes the next platform that is due and marks it started, so it can never be picked twice.
export function takeNext(s, now = Date.now()) {
  for (const { post, id } of waiting(s)) {
    if (post.runAt > now) continue;
    const t = post.targets[id];
    // Time spent on earlier platforms doesn't count as late.
    if (post.scheduled && !post.startedAt && now - post.runAt > LATE) { Object.assign(t, { status: 'needs you', error: `Missed its time (${new Date(post.runAt).toLocaleString()}). Automations were paused or the browser was closed.` }); continue; }
    if (!allowed(s, post)) continue;
    post.startedAt ||= now;
    Object.assign(t, { status: 'running', error: '' });
    return { postId: post.id, id };
  }
  return null;
}
export const nextTime = (s) => { const at = waiting(s).filter(({ post }) => allowed(s, post)).map(({ post }) => post.runAt); return at.length ? Math.min(...at) : null; };
/** Stuck or skipped before Post was pressed: once more, after the others. False when it has had that chance. */
export function putBack(s, postId, id, ok = true, now = Date.now()) {
  const t = findPost(s, postId)?.targets[id];
  if (!ok || !t || t.pressed || t.again) return false;
  Object.assign(t, { status: 'waiting', error: '', again: true, later: now });
  return true;
}

export function setTarget(s, postId, id, patch, now = Date.now()) {
  const t = findPost(s, postId)?.targets[id];
  if (t) Object.assign(t, patch, { at: now });
}

// Work cut off half way may or may not have gone out, so it is never repeated by itself.
export function recover(s) {
  let n = 0;
  for (const p of s.posts) for (const id of live(p)) {
    const t = p.targets[id];
    if (t.status !== 'running') continue;
    Object.assign(t, { status: 'needs you', error: t.pressed ? 'The browser stopped just after Post was pressed. Check your profile before trying again.' : 'The browser stopped before this was posted.' });
    n++;
  }
  return n;
}

export function retryTarget(s, postId, id, now = Date.now()) {
  const p = findPost(s, postId), t = p?.targets[id];
  if (!t || t.status !== 'needs you') return;
  Object.assign(t, { status: 'waiting', error: '', pressed: false, again: false, later: 0 });
  Object.assign(p, { runAt: now, scheduled: false });
}

export const finished = (post) => live(post).length > 0 && live(post).every((id) => ['posted', 'skipped'].includes(post.targets[id].status));
export const postsNeedingYou = (s) => (s.posts || []).filter((p) => live(p).some((id) => p.targets[id].status === 'needs you')).length;

// ---------- Posts that are up, and how they are doing ----------

export const COUNTS = { views: 'Views', likes: 'Likes', comments: 'Comments', shares: 'Shares', saves: 'Saves' };
const COUNT_IDS = Object.keys(COUNTS);
const dayOf = (at) => new Date(at).toLocaleDateString('en-CA');
const count = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) || Number(v) < 0 ? null : Math.round(Number(v)));

export const posted = (s) => s.posts.flatMap((post) => live(post).filter((id) => post.targets[id].status === 'posted').map((id) => ({ post, id, t: post.targets[id] })));
export const latest = (t) => t.stats?.at(-1) || null;

// Keeps one reading a day. A count the site doesn't show keeps the last one you had.
export function addReading(t, stats, now = Date.now()) {
  const last = latest(t), next = { at: now };
  for (const k of COUNT_IDS) next[k] = count(stats?.[k]) ?? last?.[k] ?? null;
  if (COUNT_IDS.every((k) => next[k] == null)) return;
  t.stats ||= [];
  if (last && dayOf(last.at) === dayOf(now)) t.stats[t.stats.length - 1] = next; else t.stats.push(next);
  t.stats = t.stats.slice(-200);
}

const findKey = (s, id, key) => key && posted(s).find((x) => x.id === id && x.t.key === key);
const DOUBLE = 'That post is already in Flow State.';

// Adds posts that went up without Flow State. Each: { id, key, url, caption, at, stats }.
export function addPosted(s, list, now = Date.now()) {
  let n = 0;
  for (const p of list) {
    if (!PLATFORMS[p.id] || !/^https:\/\//.test(p.url || '')) throw new Error('That isn’t a post link.');
    if (findKey(s, p.id, p.key)) continue;
    const at = p.at > 0 && p.at <= now ? p.at : now;
    const t = { caption: '', opts: cleanOpts(p.id), status: 'posted', error: '', at, url: p.url, key: p.key || '' };
    if (p.stats) addReading(t, p.stats, now);
    s.posts.push({ id: crypto.randomUUID(), createdAt: at, added: true, draft: false, runAt: at, scheduled: false, press: false, videoId: p.videoId || '', video: p.videoId ? p.video || null : null, photos: p.photos || [], sound: p.sound || null, keptAt: now, caption: text(p.caption, 5000), targets: { [p.id]: t } });
    n++;
  }
  return n;
}

// Changes what Flow State remembers about a post. The post on the site is not touched.
export function editPosted(s, postId, id, { caption, link, stats }, now = Date.now()) {
  const post = findPost(s, postId), t = post?.targets[id];
  if (t?.status !== 'posted') throw new Error('That post no longer exists.');
  if (link) {
    if (link.id !== id) throw new Error(`That link is for ${PLATFORMS[link.id].name}, not ${PLATFORMS[id].name}.`);
    const same = findKey(s, id, link.key);
    if (same && same.t !== t) throw new Error(DOUBLE);
    if (t.key !== link.key) delete t.stats;
    Object.assign(t, { url: link.url, key: link.key });
  }
  if (caption != null) { if (live(post).length > 1) t.caption = text(caption, 5000); else { post.caption = text(caption, 5000); t.caption = ''; } }
  if (stats) addReading(t, stats, now);
}

const sum = (rows, k) => rows.reduce((n, r) => n + (r.now?.[k] ?? 0), 0);
// from: 'tinyhub' for posts that went out through Flow State, 'added' for ones you brought in, empty for all.
const isFrom = (post, from) => !from || (from === 'added') === !!post.added;
export function socialReport(s, only = '', from = '') {
  const rows = posted(s).filter((x) => (!only || x.id === only) && isFrom(x.post, from)).map((x) => ({ ...x, now: latest(x.t), before: x.t.stats?.at(-2) || null }));
  const read = rows.filter((r) => r.now), seen = read.filter((r) => r.now.views > 0);
  const total = Object.fromEntries(COUNT_IDS.map((k) => [k, read.some((r) => r.now[k] != null) ? sum(read, k) : null]));
  const reacts = COUNT_IDS.slice(1).reduce((n, k) => n + sum(seen, k), 0);
  // Total views on each day there was a reading, using each post's newest number up to then.
  const days = [...new Set(read.flatMap((r) => r.t.stats.map((x) => dayOf(x.at))))].sort();
  const growth = days.map((day) => ({ day, views: read.reduce((n, r) => n + (r.t.stats.findLast((x) => dayOf(x.at) <= day)?.views ?? 0), 0) }));
  return {
    rows, read: read.length, total, growth, noLink: rows.filter((r) => !r.t.url).length, noViews: read.filter((r) => r.now.views == null).length,
    engagement: seen.length ? (reacts / sum(seen, 'views')) * 100 : null,
    byPlatform: PLATFORM_IDS.map((id) => [id, read.filter((r) => r.id === id)]).filter(([, l]) => l.length).map(([id, l]) => ({ id, posts: l.length, views: l.some((r) => r.now.views != null) ? sum(l, 'views') : null, reactions: COUNT_IDS.slice(1).reduce((n, k) => n + sum(l, k), 0) })),
  };
}

// What the charts show, worked out from a report's rows.
export function socialPatterns({ rows, read }) {
  const seen = rows.filter((r) => r.now?.views > 0), reacts = (r) => COUNT_IDS.slice(1).reduce((n, k) => n + (r.now[k] ?? 0), 0);
  const days = Array.from({ length: 7 }, () => []);
  for (const r of seen) days[new Date(r.t.at).getDay()].push(r.now.views);
  return {
    top: [...seen].sort((a, b) => b.now.views - a.now.views).slice(0, 5),
    mix: Object.fromEntries(COUNT_IDS.slice(1).map((k) => [k, read ? sum(rows, k) : 0])),
    days: seen.length >= 4 ? days.map((l) => ({ posts: l.length, views: l.length ? Math.round(l.reduce((a, b) => a + b, 0) / l.length) : 0 })) : null,
    engagement: PLATFORM_IDS.map((id) => [id, seen.filter((r) => r.id === id)]).filter(([, l]) => l.length).map(([id, l]) => ({ id, rate: (l.reduce((n, r) => n + reacts(r), 0) / sum(l, 'views')) * 100 })),
  };
}

// ---------- Videos and photos kept for posting again ----------

export const KEEP_VIDEOS = 20;
const doneAt = (p) => Math.max(p.keptAt || 0, ...live(p).map((id) => p.targets[id].at || 0));
export const videoUsed = (s, id) => s.posts.some((p) => !p.gone && mediaOf(p).includes(id));

// Keeps the newest videos of finished posts. Returns the ones nothing needs any more.
export function trimVideos(s, keep = KEEP_VIDEOS) {
  const old = s.posts.filter((p) => mediaOf(p).length && !p.gone && finished(p)).sort((a, b) => doneAt(b) - doneAt(a)).slice(keep);
  for (const p of old) p.gone = true;
  return [...new Set(old.flatMap(mediaOf))].filter((id) => !videoUsed(s, id));
}

// ---------- Numbers that update by themselves, for posts made with Flow State ----------

const DAY = 86400000, HOUR = 3600000;
const SEEK = [2 * 60000, 30 * 60000, 6 * HOUR, DAY]; // when to look for a new post's link
export const seeking = (s, post, t) => s.settings.social.dailyPages && !post.added && !t.url && (t.tries || 0) < SEEK.length && Date.now() - t.at < 14 * DAY;

// The next thing to look at: first the link of a new post, then whichever numbers are oldest. Once a day, then weekly after a month, until 90 days.
export function nextReading(s, now = Date.now()) {
  const { dailyPages, wait } = s.settings.social;
  if (!dailyPages || s.settings.paused) return null;
  const list = posted(s).filter((x) => !x.post.added && !(wait[x.id] > now));
  const find = list.find(({ t }) => !t.url && (t.tries || 0) < SEEK.length && now - t.at < 14 * DAY && now - (t.triedAt || t.at) >= SEEK[t.tries || 0]);
  if (find) return { postId: find.post.id, id: find.id, kind: 'find' };
  const read = list.filter(({ t }) => { const age = now - t.at; return t.url && age < 90 * DAY && now - (latest(t)?.at || 0) >= (age < 30 * DAY ? DAY : 7 * DAY) && now - (t.triedAt || 0) >= 6 * HOUR; })
    .sort((a, b) => (latest(a.t)?.at || 0) - (latest(b.t)?.at || 0))[0];
  return read ? { postId: read.post.id, id: read.id, kind: 'read' } : null;
}

// Is what was read off a page the post Flow State just made? The words must match, and the time when the page shows one.
const plain = (v) => String(v || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
export function isSamePost(post, id, read) {
  const mine = plain(captionFor(post, id)).slice(0, 60), theirs = plain(read.caption), at = post.targets[id].at;
  const words = mine ? theirs.includes(mine) : !theirs;
  return words && (read.at ? read.at > at - 2 * DAY && read.at < at + HOUR : mine.length >= 12);
}

// ---------- What to do on each site ----------
// Steps run in order in lib/post-page.js. Button names change now and then: fix them here.

const FB_AUDIENCE = 'who can see( (this|your) (post|reel|video))?\\??|((reel|post) )?audience';

export function planFor(post, id) {
  const { opts } = post.targets[id], caption = captionFor(post, id), photos = goesAs(post, id) === 'photos';
  const say = (css, words, extra) => ({ text: caption, name: 'caption', css, words, ...extra });
  const toggle = (label, on) => ({ toggle: label, on, name: label.split('|')[0] });
  if (id === 'tiktok') return {
    before: [], post: 'post', uploaded: '\\buploaded\\b', success: 'video (has been )?(published|posted|uploaded)|your video is being', successUrl: '/tiktokstudio/content',
    steps: [
      say('.public-DraftEditor-content, [contenteditable="true"]', 'caption|description'),
      opts.audience && { pick: 'who can (watch|see|view)( (this|your) (post|video))?', value: opts.audience, name: 'who can watch' },
      (opts.comments || opts.brand || opts.ai) && { reveal: 'show more' },
      opts.comments && toggle('comments?|allow comments?', opts.comments === 'on'),
      opts.brand && toggle('disclose (post|video) content|content disclosure', true),
      opts.brand && toggle('your brand', true),
      opts.ai && toggle('ai-generated content|ai-generated', true),
    ].filter(Boolean),
  };
  if (id === 'instagram') return {
    // Your profile page has an upload box of its own, for your picture. Only the new post's box counts.
    where: '[role="dialog"] input[type="file"], body:has([role="dialog"]) input[type="file"][multiple]', drop: 'drag photos and videos here',
    before: [{ click: 'profile', optional: true }, { click: 'post' }], post: 'share', success: '(reel|post|video) (has been|was) shared|(reel|post) shared',
    steps: [
      { advance: 'next|ok', css: '[aria-label^="Write a caption"], [contenteditable="true"]' },
      say('[aria-label^="Write a caption"], [contenteditable="true"]', 'caption'),
      (opts.hideLikes || opts.noComments) && { reveal: 'advanced settings' },
      opts.hideLikes && toggle('hide like and view counts on this post', true),
      opts.noComments && toggle('turn off commenting', true),
    ].filter(Boolean),
  };
  // Photos go through the normal post window on your home page. Only its own upload box is used, never a comment's.
  if (id === 'facebook' && photos) return {
    url: 'https://www.facebook.com/', where: '[role="dialog"] input[type="file"]',
    before: [{ click: 'photo/video|photos?/videos?|photo' }], post: 'post|publish|share now', success: '(photos?|post) (has been|was|were|is|are) (published|shared|posted)|post shared|shared with your',
    steps: [
      say('[role="dialog"] [contenteditable="true"][role="textbox"]', 'on your mind|say something'),
      { advance: 'next', button: 'post|publish|share now' },
      opts.audience && { pick: 'edit privacy.*|(post|default) audience|who can see (this|your) post\\??', value: opts.audience, then: 'done|save', name: 'who can see it' },
    ].filter(Boolean),
  };
  if (id === 'facebook') return {
    before: [], post: 'publish|post|share now', success: '(reel|post|video) (has been|was|is) (published|shared|being processed|posted)|reel (published|shared)',
    steps: [
      { advance: 'next', css: '[contenteditable="true"][aria-label*="escri" i], [contenteditable="true"][aria-placeholder*="escri" i]' },
      say('[contenteditable="true"][aria-label*="escri" i], [contenteditable="true"][aria-placeholder*="escri" i]', 'describe|description'),
      // The audience and the Post button are on the screen after the caption.
      { advance: 'next', label: FB_AUDIENCE, button: 'publish|post|share now' },
      opts.audience && { pick: FB_AUDIENCE, value: opts.audience, then: 'done|save', name: 'who can see it' },
    ].filter(Boolean),
  };
  return {
    before: [], post: 'publish', success: '(pin|post) (has been |was |is )?(published|created|saved)|your pin (has been|was|is)|saved to',
    steps: [
      opts.title && { text: opts.title, name: 'title', css: '#storyboard-selector-title', words: 'title' },
      caption && say('[data-test-id="storyboard-description-field-container"] [contenteditable="true"], [contenteditable="true"]', 'description|tell everyone'),
      opts.link && { text: opts.link, name: 'link', css: '#WebsiteField', words: 'link|website' },
      { pick: '^board', css: '[data-test-id="board-dropdown-select-button"]', value: opts.board, name: 'board' },
      opts.noComments && { reveal: 'more options' },
      opts.noComments && toggle('allow (people to )?comments?', false),
    ].filter(Boolean),
  };
}
