// Runs inside your own listings page. Read-only: it scrolls, and never clicks, types or sends anything.
// Must stay self-contained, because the browser copies this one function into the page.
export async function readListings(pattern, { most = 2000, pause = 900, first = 15000, longest = 240000 } = {}) {
  const re = new RegExp(pattern, 'i'), found = new Map(), wait = (ms) => new Promise((r) => setTimeout(r, ms)), start = Date.now();
  const idOf = (a) => a.href.match(re)?.[1]?.toLowerCase();
  const alone = (box) => new Set([...box.querySelectorAll('a[href]')].map(idOf).filter(Boolean)).size < 2;
  const clean = (t) => (t || '').replace(/,\s*(?:brand|condition|size|price):.*$/is, '').replace(/^(?:image|photo|picture|thumbnail)(?: of)?:?\s+/i, '').replace(/\s+/g, ' ').trim();
  const money = /\$\s?(\d[\d,]*(?:\.\d{1,2})?)/;
  let last = null;
  const look = () => {
    let news = 0;
    for (const a of document.querySelectorAll('a[href]')) {
      const id = idOf(a);
      if (!id) continue;
      last = a;
      if (found.get(id)?.img) continue;
      let box = a;
      while (box.parentElement && box.parentElement !== document.body && alone(box.parentElement)) box = box.parentElement;
      const lines = (box.innerText || '').split('\n').map((t) => t.trim()).filter(Boolean), links = [...box.querySelectorAll('a[href]'), a].filter((x) => idOf(x) === id);
      const pics = [...box.querySelectorAll('img')], img = pics.map((x) => x.currentSrc || x.src).find((x) => /^https:/.test(x)) || '';
      const said = [...pics.map((x) => x.alt), ...links.flatMap((x) => [x.title, x.getAttribute('aria-label'), ...(x.innerText || '').split('\n')])].filter(Boolean);
      const names = said.map(clean).filter((t) => t.length > 5 && t.length <= 200 && !money.test(t)).sort((x, y) => y.length - x.length);
      const all = [...said, ...lines].join('\n'), part = (k) => all.match(new RegExp(`\\b${k}:\\s*([^,\\n]{1,40})`, 'i'))?.[1].trim() || '';
      if (!found.has(id)) news++;
      found.set(id, {
        url: a.href, img, price: Number((lines.find((t) => money.test(t)) || all).match(money)?.[1].replace(/,/g, '')) || null, size: part('size'), brand: part('brand'),
        title: names[0] || id.replace(/-[0-9a-f]{4}$/, '').replace(/-/g, ' '), // Depop's own link is made from the description
        gone: lines.some((t) => /^(?:sold|sold out|reserved|not for sale)$/i.test(t)),
      });
    }
    return news;
  };
  for (let still = 0; still < 5 && found.size < most && Date.now() - start < longest;) {
    if (look()) still = 0; else if (found.size || Date.now() - start > first) still++;
    last?.scrollIntoView({ block: 'end' });
    await wait(pause);
  }
  return [...found.values()].filter((x) => !x.gone);
}
