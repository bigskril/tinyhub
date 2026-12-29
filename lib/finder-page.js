// Runs inside a Poshmark page. Each function is sent there on its own, so it can't use anything from outside itself.

// The listings on a search page: title, price, size, picture and link.
export async function readCards() {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const links = () => [...document.querySelectorAll('a[href*="/listing/"]')].filter((a) => a.querySelector('img'));
  for (let i = 0; i < 20 && !links().length; i++) {
    if (/verify (that )?you are (a )?human|press (and|&) hold|access denied|unusual traffic/i.test(document.body?.innerText || '')) return { problem: 'Poshmark is asking for a human check. Open poshmark.com, answer it, then try again.' };
    await wait(500);
  }
  await wait(700);
  const seen = new Set(), cards = [];
  for (const a of links()) {
    if (seen.has(a.pathname)) continue;
    seen.add(a.pathname);
    let box = a;
    while (box.parentElement && new Set([...box.parentElement.querySelectorAll('a[href*="/listing/"]')].map((x) => x.pathname)).size < 2) box = box.parentElement;
    const lines = (box.innerText || '').split('\n').map((t) => t.trim()).filter(Boolean), img = a.querySelector('img'), money = lines.findIndex((t) => /^\$[\d,]+/.test(t));
    const src = img.currentSrc || img.getAttribute('src') || img.dataset.src || '';
    if (!/^https:/.test(src)) continue;
    cards.push({ url: a.origin + a.pathname, title: img.alt || lines[Math.max(0, money - 1)] || '', img: src, price: money >= 0 ? lines[money].match(/^\$[\d,]+/)[0] : '', size: money >= 0 ? lines.slice(money + 1).filter((t) => !t.startsWith('$')).pop()?.slice(0, 12) || '' : '' });
  }
  return { cards: cards.slice(0, 48) };
}

// Every photo of these listings, small and large. They are read without opening them, which takes a moment instead of a minute.
export async function readPhotos(urls) {
  const lists = await Promise.all(urls.map(async (from) => {
    const id = from.split('-').pop(), out = new Map();
    const html = await fetch(from).then((r) => (r.ok ? r.text() : '')).catch(() => '');
    for (const m of html.matchAll(/(https:\/\/[^"'\s\\]+\/)([a-z])_(wp_)?([a-f\d]+)\.(\w+)/g)) {
      if (!m[1].endsWith(`/${id}/`)) continue;
      const file = (size) => `${m[1]}${size}_${m[3] || ''}${m[4]}.${m[5]}`;
      if (!out.has(m[4]) || m[2] === 's') out.set(m[4], { small: file('s'), url: file('l') });
    }
    return [...out.values()].slice(0, 12).map((p, n) => ({ ...p, n, from }));
  }));
  return { photos: lists.flat() };
}

// A Depop search: the brands it calls popular, and each listing's brand, title and price.
export async function readDepop() {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms)), tiles = () => [...document.querySelectorAll('[data-product-card] a[href^="/products/"], li a[href^="/products/"]')].filter((a) => a.querySelector('img'));
  for (let i = 0; i < 20 && !tiles().length; i++) {
    if (/verify (that )?you are (a )?human|press (and|&) hold|access denied|unusual traffic/i.test(document.body?.innerText || '')) return { problem: 'Depop is asking for a human check.' };
    await wait(500);
  }
  await wait(500);
  const seen = new Set(), cards = [];
  for (const a of tiles()) {
    if (seen.has(a.pathname)) continue;
    seen.add(a.pathname);
    const lines = a.innerText.split('\n').map((t) => t.trim()).filter(Boolean);
    cards.push({ url: a.origin + a.pathname, title: a.querySelector('img').alt, brand: /^\$/.test(lines[0] || '$') ? '' : lines[0], price: lines.find((t) => /^(US)?\$\d/.test(t)) || '' });
  }
  const head = [...(document.querySelector('main') || document.body).querySelectorAll('*')].find((e) => !e.children.length && e.textContent.trim() === 'Popular brands');
  let box = head; while (box && box.parentElement && box.innerText.trim() === 'Popular brands') box = box.parentElement;
  const popular = box ? box.innerText.split('\n').map((t) => t.trim()).filter((t) => t && t !== 'Popular brands' && t.length < 40).slice(0, 12) : [];
  return { cards: cards.slice(0, 48), popular };
}

// What people say about a hashtag. TikTok keeps the whole caption as the picture's description.
export async function readTikTok() {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms)), pics = () => [...document.querySelectorAll('a[href*="/video/"] img[alt]')].filter((i) => / created by /.test(i.alt)); // the others are profile pictures
  for (let i = 0; i < 20 && !pics().length; i++) await wait(500);
  await wait(500);
  const seen = new Set(), cards = [];
  for (const i of pics()) { const a = i.closest('a'); if (!seen.has(a.pathname)) { seen.add(a.pathname); cards.push({ url: a.origin + a.pathname, title: i.alt.replace(/\s*created by [\s\S]*$/, '') }); } }
  return { cards: cards.slice(0, 30) };
}
