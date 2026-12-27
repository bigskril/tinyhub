// Runs inside the marketplace page. Read-only: it never clicks, types or sends anything.
// Must stay self-contained, because the browser copies this one function into the page.

export async function extractPage(maxWaitMs = 20000) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // These sites fill in content after loading. Wait until the text stops changing.
  let last = -1, steady = 0;
  const start = Date.now();
  while (Date.now() - start < maxWaitMs) {
    const len = document.body ? document.body.innerText.length : 0;
    steady = len === last && len > 200 ? steady + 1 : 0;
    last = len;
    // Menus often settle before the sales arrive, so without a price on the page, keep waiting.
    const ready = /\$\s?\d/.test(document.body?.innerText || '');
    if (steady >= 3 && Date.now() - start > (ready ? 3000 : maxWaitMs)) break;
    await sleep(700);
  }

  const body = document.body;
  const MAX_CHARS = 600;
  const imageCount = new Map();
  const photos = (el) => {
    if (!imageCount.has(el)) {
      let n = 0;
      for (const img of el.querySelectorAll('img')) {
        if (img.getBoundingClientRect().width >= 40 && ++n > 1) break;
      }
      imageCount.set(el, n);
    }
    return imageCount.get(el);
  };

  // A "row" is the biggest box around some text that still looks like a single order.
  const rowOf = (el) => {
    let row = el;
    while (row.parentElement && row.parentElement !== body) {
      const p = row.parentElement;
      if (p.textContent.length > MAX_CHARS || photos(p) > 1) break;
      row = p;
    }
    return row;
  };

  const rows = new Map();
  const add = (el, text) => {
    const t = (text || '').trim();
    if (t.length < 3) return;
    const key = rowOf(el);
    if (!rows.has(key)) {
      if (rows.size >= 3000) return;
      const links = [...key.querySelectorAll('a[href]')];
      const outer = key.closest('a[href]');
      if (outer) links.push(outer);
      rows.set(key, {
        texts: new Set(),
        hrefs: [...new Set(links.map((a) => a.href))].slice(0, 30),
        context: (key.innerText || key.textContent || '').slice(0, 1200),
      });
    }
    rows.get(key).texts.add(t.slice(0, 600));
  };

  if (body) {
    for (const el of body.querySelectorAll('*')) {
      if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(el.tagName)) continue;
      if (el.tagName === 'IMG') { add(el, el.alt); continue; }
      let own = '';
      for (const n of el.childNodes) if (n.nodeType === 3) own += n.nodeValue;
      add(el, own);
      if (el.hasAttribute('aria-label')) add(el, el.getAttribute('aria-label'));
    }
  }

  const text = body ? body.innerText : '';
  return {
    url: location.href,
    textLength: text.length,
    hasPassword: !!document.querySelector('input[type="password"]'),
    robotCheck: text.length < 3000 &&
      /verify (that )?you('| a)?re (a )?human|are you (a )?(human|robot)|unusual traffic|press (&|and) hold|checking your browser|security (check|verification)|pardon our interruption/i.test(text),
    rows: [...rows.values()].map((r) => ({ ...r, texts: [...r.texts] })),
  };
}
