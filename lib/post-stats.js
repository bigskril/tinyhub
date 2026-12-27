// Links to posts that are already up, and reading their caption and counts from the post's own page.
import { PLATFORMS } from './social.js';

const SITES = {
  tiktok: { host: /(^|\.)tiktok\.com$/, key: /\/(?:video|photo)\/(\d{8,})/, short: (u) => /^v[mt]\./.test(u.hostname) || /^\/t\/\w/.test(u.pathname), url: (key, u) => `https://www.tiktok.com${u.pathname.match(/^\/@[\w.-]*/)?.[0] || '/@'}/video/${key}` },
  instagram: { host: /(^|\.)instagram\.com$/, key: /\/(?:p|reels?|tv)\/([\w-]{5,})/, short: (u) => /^\/share\/./.test(u.pathname), url: (key) => `https://www.instagram.com/p/${key}/` },
  facebook: { host: /(^|\.)(facebook\.com|fb\.watch)$/, key: /\/(?:reel|videos(?:\/[^/]+)?)\/(\d{8,})|[?&](?:v|fbid)=(\d{8,})|\/photos\/(?:[^/]+\/)*(\d{8,})/, short: (u) => (u.hostname.endsWith('fb.watch') && u.pathname.length > 2) || /^\/share\/./.test(u.pathname), url: (key, u) => (/\/photos?(\/|\.php|$)/.test(u.pathname) ? `https://www.facebook.com/photo/?fbid=${key}` : `https://www.facebook.com/reel/${key}/`) },
  pinterest: { host: /(^|\.)(pinterest\.(com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})|pin\.it)$/, key: /\/pin\/(?:[^/]*--)?(\d{8,})/, short: (u) => u.hostname === 'pin.it' && u.pathname.length > 2, url: (key) => `https://www.pinterest.com/pin/${key}/` },
};

// Which post a link is for. Links copied from a phone are short and have no key until the page has opened.
export function postLink(text) {
  let u;
  try { u = new URL(/^https?:\/\//i.test(text.trim()) ? text.trim() : `https://${text.trim()}`); } catch { throw new Error('That isn’t a link.'); }
  const id = Object.keys(SITES).find((k) => SITES[k].host.test(u.hostname));
  if (!id) throw new Error('Use a link from TikTok, Instagram, Facebook or Pinterest.');
  const m = `${u.pathname}${u.search}`.match(SITES[id].key), key = m && (m[1] || m[2] || m[3]);
  if (key) return { id, key, url: SITES[id].url(key, u) };
  if (SITES[id].short(u)) return { id, key: '', url: `https://${u.host}${u.pathname}${u.search}` };
  throw new Error(`That ${PLATFORMS[id].name} link isn’t for one post. Open the video or photo, then copy its link.`);
}

// ---------- Copying the video, sound included ----------

// Runs inside the post's page. Sites store the finished video there as one MP4. It is held in the page until videoPiece has passed it on.
export async function grabVideo(id, key, most = 500 * 1048576) {
  const find = (o, test, out = [], depth = 0) => { if (!o || typeof o !== 'object' || depth > 70) return out; if (test(o)) out.push(o); for (const k in o) find(o[k], test, out, depth + 1); return out; };
  const data = [...document.querySelectorAll('script[type="application/json"], script#__UNIVERSAL_DATA_FOR_REHYDRATION__')].filter((s) => s.textContent.includes(key)).map((s) => { try { return JSON.parse(s.textContent); } catch { return null; } });
  const wide = (a, b) => (b.width || 0) - (a.width || 0);
  const LINKS = {
    tiktok: () => find(data, (o) => o.id === key && o.video && o.stats).flatMap(({ video: v }) => [...[...(v.bitrateInfo || [])].filter((b) => /h264/i.test(b.CodecType)).sort((a, b) => b.Bitrate - a.Bitrate).slice(0, 2).flatMap((b) => b.PlayAddr?.UrlList || []), v.playAddr]),
    instagram: () => find(data, (o) => o.code === key && Array.isArray(o.video_versions)).flatMap((o) => [...o.video_versions].sort(wide).map((v) => v.url)),
    facebook: () => find(data, (o) => o.id === key).flatMap((o) => {
      const f = o.videoDeliveryLegacyFields || o, more = find([o.videoDeliveryResponseFragment, o.videoDeliveryResponse], (x) => typeof x.progressive_url === 'string').sort((a, b) => (b.metadata?.quality === 'HD') - (a.metadata?.quality === 'HD'));
      return [f.browser_native_hd_url, f.playable_url_quality_hd, ...more.map((x) => x.progressive_url), f.browser_native_sd_url, f.playable_url];
    }),
    pinterest: () => find(find(data, (o) => o.id === key), (o) => o.video_list).flatMap((o) => Object.values(o.video_list).filter((v) => v?.url).sort(wide)).map((v) => v.url)
      .map((u) => (/\.m3u8/.test(u) ? u.replace(/\/hls\//, '/720p/').replace(/\.m3u8.*/, '.mp4') : u)).sort((a, b) => /720p/.test(b) - /720p/.test(a)),
  };
  const links = [...new Set(LINKS[id]().filter((u) => /^(https|data|blob):/.test(u || '')))];
  if (!links.length) return { problem: 'No video was found in this post.' };
  let big = false;
  for (const url of links.slice(0, 8)) for (const credentials of ['omit', 'include']) try {
    const res = await fetch(url, { credentials });
    if (!res.ok) continue;
    if (Number(res.headers.get('content-length')) > most) { big = true; await res.body?.cancel(); break; }
    const b = new Uint8Array(await res.arrayBuffer()), word = (at, w) => [...w].every((c, n) => b[at + n] === c.charCodeAt(0));
    if (!word(4, 'ftyp')) continue; // an error page, not a video
    let sound = false;
    for (let at = b.indexOf(104); at >= 0 && !sound; at = b.indexOf(104, at + 1)) sound = word(at, 'hdlr') && word(at + 12, 'soun');
    globalThis.tinyhubVideo = new Blob([b], { type: 'video/mp4' });
    return { size: b.length, sound };
  } catch { /* try the next address */ }
  return { problem: big ? 'That video is over 500 MB.' : 'The site didn’t hand over the video. Try again later.' };
}
// The same for a photo post: every slide in order, then its sound where the site gives one. They are held together, and sizes says where each ends.
export async function grabPhotos(id, key, most = 35) {
  const find = (o, test, out = [], depth = 0) => { if (!o || typeof o !== 'object' || depth > 70) return out; if (test(o)) out.push(o); for (const k in o) find(o[k], test, out, depth + 1); return out; };
  const data = [...document.querySelectorAll('script[type="application/json"], script#__UNIVERSAL_DATA_FOR_REHYDRATION__')].filter((s) => s.textContent.includes(key)).map((s) => { try { return JSON.parse(s.textContent); } catch { return null; } });
  const widest = (list) => [...(list || [])].sort((a, b) => (b.width || 0) - (a.width || 0)).map((v) => v.url);
  const sizes = (o) => Object.entries(o || {}).filter(([, v]) => v?.url).sort(([a, x], [b, y]) => (b === 'orig') - (a === 'orig') || (y.width || 0) - (x.width || 0)).map(([, v]) => v.url);
  let clips = 0;
  // Each slide is a list of addresses for the same photo, best first.
  const POSTS = {
    tiktok: () => find(data, (o) => o.id === key && o.imagePost?.images).map((o) => ({ slides: o.imagePost.images.map((i) => i.imageURL?.urlList || []), sound: [o.music?.playUrl] })),
    instagram: () => find(data, (o) => o.code === key && !o.video_versions?.length && (o.carousel_media?.length || o.image_versions2)).map((o) => {
      const all = o.carousel_media?.length ? o.carousel_media : [o], photos = all.filter((m) => m.media_type !== 2 && !m.video_versions?.length);
      clips = all.length - photos.length;
      return { slides: photos.map((m) => widest(m.image_versions2?.candidates)), sound: find(o.music_metadata, (x) => typeof x.progressive_download_url === 'string').map((x) => x.progressive_download_url) };
    }),
    facebook: () => find(data, (o) => o.id === key && o.__typename === 'Photo' && o.image?.uri).map((o) => ({ slides: [[o.image.uri]], sound: [] })),
    pinterest: () => find(data, (o) => o.id === key && o.images && 'repin_count' in o).filter((o) => !find(o, (x) => x.video_list).length).map((o) => {
      const more = find(o.carousel_data, (x) => x.images && typeof x.images === 'object').map((x) => sizes(x.images)).filter((l) => l.length);
      return { slides: more.length ? more : [sizes(o.images)], sound: [] };
    }),
  };
  const post = POSTS[id]().find((p) => p.slides.some((l) => l.length));
  if (!post) return { problem: 'No photos were found in this post.' };
  const get = async (links, ok) => {
    for (const url of [...new Set(links)].filter((u) => /^(https|data|blob):/.test(u || '')).slice(0, 6)) for (const credentials of ['omit', 'include']) try {
      const res = await fetch(url, { credentials }), b = res.ok && await res.blob();
      if (b && b.size && b.size < 60 * 1048576 && ok.test(b.type || res.headers.get('content-type') || '')) return b;
    } catch { /* try the next address */ }
    return null;
  };
  const parts = [];
  for (const links of post.slides.slice(0, most)) { const b = await get(links, /^image\//); if (!b) return { problem: `The site didn’t hand over photo ${parts.length + 1}. Try again later.` }; parts.push(b); }
  const sound = await get(post.sound, /^(audio|video)\//);
  if (sound) parts.push(sound);
  globalThis.tinyhubVideo = new Blob(parts);
  return { size: globalThis.tinyhubVideo.size, sizes: parts.map((p) => p.size), photos: parts.length - !!sound, sound: !!sound, soundType: sound?.type || '', clips };
}
export async function videoPiece(at, size) {
  const v = globalThis.tinyhubVideo;
  if (!v) return null;
  const bytes = new Uint8Array(await v.slice(at, at + size).arrayBuffer());
  if (at + size >= v.size) delete globalThis.tinyhubVideo;
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(s);
}

// ---------- Finding a post you just made ----------

export const OWN_PAGE = { tiktok: 'https://www.tiktok.com/tiktokstudio/content', instagram: 'https://www.instagram.com/', facebook: 'https://www.facebook.com/me/', pinterest: 'https://www.pinterest.com/' };

// Runs inside one of those pages. Either says which page of yours lists your posts, or returns the newest links on it.
export async function ownPosts(id, there = false, patience = 12000, photos = false) {
  const PATH = { tiktok: /\/(video|photo)\/\d{8,}/, instagram: /\/(reel|p)\/[\w-]{5,}/, facebook: photos ? /\/photo(\.php)?\/?\?fbid=\d{8,}/ : /\/(reel|videos)\/\d{8,}/, pinterest: /\/pin\/\d{8,}/ }[id];
  const mine = {
    instagram: () => { const a = [...document.querySelectorAll('a[href^="/"]')].find((x) => /^\/[\w.]+\/$/.test(x.getAttribute('href')) && (/^profile$/i.test(x.innerText.trim()) || x.querySelector('img[alt*="profile picture" i]'))); return a && `${a.href}${photos ? '' : 'reels/'}`; },
    facebook: () => { const u = new URL(location.href), tab = photos ? 'photos_by' : 'reels'; if (/^\/(me)?\/?$/.test(u.pathname)) return null; return u.pathname === '/profile.php' ? `${u.origin}/profile.php?id=${u.searchParams.get('id')}&sk=${photos ? 'photos_by' : 'reels_tab'}` : `${u.origin}/${u.pathname.split('/')[1]}/${tab}/`; },
    pinterest: () => { const a = document.querySelector('[data-test-id="header-profile"] a[href], a[data-test-id="header-profile"]'); return a && `${a.href.replace(/\/?$/, '/')}_created/`; },
  }[id];
  for (const until = Date.now() + patience; Date.now() < until; await new Promise((r) => setTimeout(r, 500))) {
    if (!there && mine) { const go = mine(); if (go) return { go }; continue; }
    const links = [...new Set([...document.querySelectorAll('a[href]')].map((a) => a.href).filter((h) => PATH.test(h)))];
    if (links.length) return { links: links.slice(0, 6) };
  }
  if (/captcha|verify (you are|you’re|you're) human|unusual traffic/i.test(`${document.title} ${document.body?.innerText.slice(0, 3000)}`)) return { problem: 'The site asked for a human check. Open it yourself, then try again.' };
  if (document.querySelector('input[type=password]') || /\/login/.test(location.pathname)) return { problem: 'The site asked you to sign in first.' };
  return { links: [] };
}

// ---------- Reading a post ----------

// Runs inside the post's page. Only counts stored with this post's own number are used, never a suggested video's.
export async function readPostPage(id, key, patience = 10000) {
  const num = (v) => {
    if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? Math.round(v) : null;
    const m = String(v ?? '').trim().replace(/,/g, '').match(/^(\d+(?:\.\d+)?)\s*([KMB]?)$/i);
    return m ? Math.round(m[1] * { '': 1, K: 1e3, M: 1e6, B: 1e9 }[m[2].toUpperCase()]) : null;
  };
  const meta = (n) => document.querySelector(`meta[property="${n}"], meta[name="${n}"]`)?.content || '';
  const mine = () => location.href.includes(key) || meta('og:url').includes(key);
  const parsed = () => [...document.querySelectorAll('script[type="application/json"], script#__UNIVERSAL_DATA_FOR_REHYDRATION__')].filter((s) => s.textContent.includes(key)).map((s) => { try { return JSON.parse(s.textContent); } catch { return null; } });
  const find = (o, test, skip, out = [], depth = 0) => {
    if (!o || typeof o !== 'object' || depth > 60) return out;
    if (test(o)) out.push(o);
    for (const k in o) if (!skip?.test(k)) find(o[k], test, skip, out, depth + 1);
    return out;
  };

  const READ = {
    tiktok() {
      const v = find(parsed(), (o) => o.id === key && o.stats)[0], n = v && { ...v.stats, ...v.statsV2 };
      return v && { caption: v.desc, at: v.createTime * 1000, stats: { views: num(n.playCount), likes: num(n.diggCount), comments: num(n.commentCount), shares: num(n.shareCount), saves: num(n.collectCount) } };
    },
    instagram() {
      const v = find(parsed(), (o) => o.code === key && 'like_count' in o)[0];
      if (v) return { caption: v.caption?.text, at: v.taken_at * 1000, stats: { views: num(v.play_count ?? v.ig_play_count ?? v.view_count), likes: v.like_and_view_counts_disabled ? null : num(v.like_count), comments: num(v.comment_count) } };
      if (!mine()) return null;
      const d = meta('og:description') || meta('description'), said = d.match(/^([\d.,]+[KMB]?) likes?, ([\d.,]+[KMB]?) comments? - /i), text = d.match(/: ["“]([\s\S]*)["”]\.?\s*$/);
      return (said || text) && { caption: text?.[1], at: Date.parse(document.querySelector('time[datetime]')?.dateTime), stats: { likes: num(said?.[1]), comments: num(said?.[2]) } };
    },
    facebook() {
      // One page's data also holds the next reels, so those branches are skipped.
      const other = /^(edges|viewer|attachments|extensions)$/, got = { views: null, likes: null, comments: null, shares: null };
      let caption = '', at = NaN;
      for (const root of find(parsed(), (o) => o.video?.id === key || (o.id === key && 'feedback' in o))) {
        const first = (k) => find(root, (o) => o[k] != null, other)[0]?.[k];
        got.views ??= num(first('play_count') ?? first('video_view_count') ?? first('play_count_reduced'));
        got.likes ??= num(first('unified_reactors')?.count ?? first('likers')?.count);
        got.comments ??= num(first('total_comment_count'));
        got.shares ??= num(first('share_count')?.count ?? first('share_count_reduced'));
        caption ||= find(root, (o) => typeof o.message?.text === 'string', other)[0]?.message.text || '';
        at ||= first('creation_time') * 1000;
      }
      if (mine() && meta('og:title')) {
        const [, views, likes] = meta('og:title').match(/^(?:([\d.,]+[KMB]?) views)?[ ·]*(?:([\d.,]+[KMB]?) reactions)?/i) || [];
        got.views ??= num(views); got.likes ??= num(likes);
        caption ||= meta('og:description');
      }
      return (caption || Object.values(got).some((v) => v != null)) && { caption, at, stats: got };
    },
    pinterest() {
      const v = find(parsed(), (o) => o.id === key && 'repin_count' in o)[0];
      if (!v) return null;
      const likes = v.reaction_counts && Object.values(v.reaction_counts).reduce((a, b) => a + (Number(b) || 0), 0);
      return { caption: [v.title || v.grid_title, v.closeup_description || v.description].map((t) => String(t || '').trim()).filter(Boolean).filter((t, n, all) => all.indexOf(t) === n).join('\n'), at: Date.parse(v.created_at), stats: { likes: num(likes), comments: num(v.comment_count), shares: num(v.share_count), saves: num(v.repin_count) } };
    },
  };

  const until = Date.now() + patience;
  for (;;) {
    let r = null;
    try { r = READ[id](); } catch { /* The page is still filling in. */ }
    if (r) return { caption: String(r.caption || '').trim(), at: r.at > 0 ? r.at : null, stats: r.stats };
    if (Date.now() > until) break;
    await new Promise((next) => setTimeout(next, 500));
  }
  if (/captcha|verify (you are|you’re|you're) human|unusual traffic/i.test(`${document.title} ${document.body?.innerText.slice(0, 3000)}`)) return { problem: 'The site asked for a human check. Open it yourself, then try again.' };
  if (document.querySelector('input[type=password]') || /\/(login|accounts\/login)/.test(location.pathname)) return { problem: 'The site asked you to sign in first.' };
  return { problem: 'Couldn’t read this post. It may be private or deleted, or the page has changed.' };
}
