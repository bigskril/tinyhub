// Functions the browser copies into a marketplace page. Each must stay self-contained.
// They work from visible labels, never guess, and stop at sign-in pages and human checks.

// Fills a listing form. Never presses publish.
export async function fillForm(data) {
  const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); if (document.hidden) globalThis.chrome?.runtime?.sendMessage?.({ type: 'nap', ms })?.then(r, () => {}); }); // a hidden page's own timers take at least a second, the worker's don't
  // Moves on as soon as the page has stopped reacting, and never waits longer than ms.
  const calm = async (ms, quiet = 120) => {
    const start = Date.now(); let at = start; const eye = new MutationObserver(() => { at = Date.now(); });
    eye.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    do await sleep(40); while (Date.now() - at < quiet && Date.now() - start < ms);
    eye.disconnect();
  };
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const words = (el) => [
    ...[...(el.labels || [])].map((l) => l.innerText), el.getAttribute('aria-label'), el.placeholder, el.name, el.id,
    (el.getAttribute('aria-labelledby') || '').split(' ').map((id) => document.getElementById(id)?.innerText).join(' '),
    el.getAttribute('data-testid'), el.getAttribute('data-vv-name'),
  ].filter(Boolean).join(' | ').toLowerCase();
  const RULES = {
    title: { yes: /title|what are you selling|^name$/, no: /search/ },
    description: { yes: /descri|tell buyers/, no: /search/ },
    price: { yes: /price/, no: /original|search|minimum|floor|lowest|shipping|cost/ },
    brand: { yes: /brand/, no: /search all/ },
  };

  // A page out of sight loads slowly, and the photo and description boxes can come well after the rest.
  const wants = [data.photos.length && 'input[type="file"]', data.description && 'textarea'].filter(Boolean), blocked = () => /verify (that )?you('| a)?re (a )?human|are you a (human|robot)|unusual traffic|press (&|and) hold|security check/i.test(document.body.innerText.slice(0, 3000));
  for (const end = Date.now() + 30000; Date.now() < end && !wants.every((s) => document.querySelector(s)) && !blocked() && !document.querySelector('input[type="password"]');) await sleep(100);
  if (blocked()) return { problem: 'The site asked for a human check. Complete it yourself, then try again.' };
  if (document.querySelector('input[type="password"]')) return { problem: 'Sign in to this site first, then try again.' };

  const filled = [], todo = [], skipped = [], seen = [];
  // Poshmark opens its own windows after photos (crop, then Apply) and after the price (then Done). They block everything until closed.
  const windowOpen = () => [...document.querySelectorAll('[data-test="modal-container"]')].filter(shown).at(-1);
  const drawn = (c) => { try { return c.getContext('2d').getImageData(c.width >> 1, c.height >> 1, 1, 1).data[3] > 0; } catch { return true; } };
  const finishWindow = async (name, ms) => {
    let presses = 0;
    for (const end = Date.now() + ms; presses < 20;) {
      const b = [...(windowOpen()?.querySelectorAll('button') || [])].find((x) => shown(x) && !x.disabled && name.test(x.innerText.trim()));
      // Poshmark's crop window shows Apply before the cover photo is drawn. Pressed then, the cover goes up black.
      const crop = b && windowOpen().querySelector('canvas.cr-image');
      if (crop && !drawn(crop)) { if (Date.now() > end + 20000) return false; await sleep(300); continue; }
      if (crop) await sleep(300);
      if (b) { b.click(); presses++; for (const gone = Date.now() + 1200; b.isConnected && shown(b) && Date.now() < gone;) await sleep(50); await calm(500, 250); } else if (presses || Date.now() > end) break; else await sleep(300);
    }
    return presses > 0;
  };
  // Depop lets you press Post while photos are still going up, so its spinners are watched.
  const spinning = () => [...document.querySelectorAll('[class*="spinner" i], [role="progressbar"], [aria-busy="true"]')].filter(shown).length, still = spinning();
  if (data.photos.length) {
    const input = [...document.querySelectorAll('input[type="file"]')].find((i) => !i.accept || /image|jpe?g|png|\*/i.test(i.accept));
    if (input) {
      const dt = new DataTransfer();
      for (const [n, b64] of (input.multiple ? data.photos : data.photos.slice(0, 1)).entries()) {
        const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        dt.items.add(new File([bytes], `photo-${n + 1}.jpg`, { type: 'image/jpeg' }));
      }
      input.files = dt.files;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      filled.push('photos');
      if (!document.querySelector('[data-test="modal-container"]') || !await finishWindow(/^apply$/i, 8000)) await calm(document.querySelector('[data-test="modal-container"]') ? 2500 : 500, 150);
      const crop = windowOpen()?.querySelector('canvas.cr-image');
      if (crop && !drawn(crop)) { filled.pop(); todo.push('photos'); seen.push('Photos: the cover photo never appeared in the crop window'); }
    } else todo.push('photos');
  }

  for (const [key, rule] of Object.entries(RULES)) {
    if (data[key] == null || data[key] === '') continue;
    const look = () => [...document.querySelectorAll('input:not([type]), input[type="text"], input[type="number"], input[type="tel"], textarea')]
      .find((e) => shown(e) && !e.disabled && !e.readOnly && rule.yes.test(words(e)) && !rule.no.test(words(e)));
    let el = look();
    for (const end = Date.now() + 5000; !el && Date.now() < end; el = look()) await sleep(250);
    if (!el) { todo.push(key); continue; }
    const value = String(data[key]);
    // The site's own code listens for typed input, so set the value the way a keystroke would.
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    el.focus();
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.blur();
    await calm(300);
    if (key === 'price' && document.getElementById('listing-price-modal-listing-price-input')) {
      const was = document.getElementById('listing-price-modal-original-price-input'), p = data.picks?.find((x) => x.name === 'Original price');
      for (let i = 0; i < 5 && !windowOpen(); i++) await sleep(300);
      // A window in the background gets no focus events, so the page is told directly when there is an original price to enter.
      if (p && !windowOpen()) { el.dispatchEvent(new FocusEvent('focus')); el.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); el.click(); for (let i = 0; i < 5 && !windowOpen(); i++) await sleep(300); }
      if (p && was && shown(was)) {
        was.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(was, p.values[0]);
        was.dispatchEvent(new Event('input', { bubbles: true })); was.dispatchEvent(new Event('change', { bubbles: true })); await sleep(300);
        if (parseFloat(was.value.replace(/[^\d.]/g, '')) === parseFloat(p.values[0])) { p.done = true; filled.push('original price'); }
      }
      await finishWindow(/^done$/i, 1500);
      if (windowOpen()) { todo.push(key); seen.push('Price: the price window stayed open'); continue; }
    }
    const same = key === 'price' ? parseFloat(el.value.replace(/[^\d.]/g, '')) === parseFloat(value) : el.value.trim() === value.trim();
    (same ? filled : todo).push(key);
  }

  // ---------- Menus: category, size, condition and so on ----------
  const norm = (v) => String(v || '').toLowerCase().replace(/grey/g, 'gray').replace(/’/g, "'").replace(/\s+/g, ' ').trim();
  const CONTROL = 'select, input:not([type="hidden"]):not([type="file"]):not([type="checkbox"]):not([type="radio"]), textarea, button, [role="button"], [role="combobox"], [aria-haspopup]';
  const HIT = '[role="option"], [role="menuitem"], [role="menuitemradio"], [role="radio"], [role="treeitem"], li, label, button, [role="button"], a';
  const line = (e) => norm((e.innerText || e.getAttribute('aria-label') || '').trim().split('\n')[0]);
  const mouse = (e) => { for (const n of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) e.dispatchEvent(new (n.startsWith('pointer') ? PointerEvent : MouseEvent)(n, { bubbles: true, cancelable: true, composed: true, button: 0, pointerType: 'mouse', isPrimary: true })); };
  const wait = async (fn, ms) => { for (const end = Date.now() + ms; ;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await sleep(150); } };
  const type = (e, v) => { e.focus(); Object.getOwnPropertyDescriptor(e.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set.call(e, v); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); };
  const says = (e) => norm(e.matches('select') ? e.selectedOptions[0]?.text : e.value || e.innerText || e.getAttribute('aria-label'));
  const strip = (v) => norm(v).replace(/\s*(\*|\(optional\)|\(required\)|optional|required)\s*$/, '').trim();
  const labels = (re) => [...document.querySelectorAll('label, legend, span, div, p, h2, h3, h4, h5')].filter((e) => shown(e) && e.textContent.length < 60 && re.test(strip(e.innerText)) && ![...e.children].some((c) => re.test(strip(c.innerText || ''))));
  // A label can wrap its own menu, whose choices are not part of the name.
  const caption = (l) => { const c = l.cloneNode(true); for (const x of c.querySelectorAll('select, textarea, button, input, ul, [role="listbox"]')) x.remove(); return c.textContent; };
  // The control named by a label, or the only one sharing a small area with it.
  const control = (re) => {
    const all = [...document.querySelectorAll(CONTROL)].filter((e) => shown(e) && !e.disabled);
    const named = all.find((e) => [...[...(e.labels || [])].map(caption), e.getAttribute('aria-label'), e.placeholder, e.name].some((w) => w && re.test(strip(w))));
    if (named) return named;
    for (const l of labels(re)) for (let box = l, n = 0; box && box !== document.body && n < 6; box = box.parentElement, n++) {
      if (box.matches(CONTROL)) return box;
      const near = all.filter((e) => box.contains(e)), found = near.filter((e) => !near.some((o) => o !== e && o.contains(e)));
      if (found.length === 1) return found[0];
      if (found.length > 1) { const menus = found.filter((e) => e.matches('select, input, [role="combobox"], [aria-haspopup]')); if (menus.length === 1) return menus[0]; break; }
    }
    return null;
  };
  // Everything visible with exactly this name. "L" also finds "L (42-44)", when only one name starts that way.
  const choices = (want, root = document) => {
    const w = norm(want), all = [...root.querySelectorAll(`${HIT}, span, div, p`)].filter((e) => shown(e) && e.textContent.length < 200 && !e.closest('header, nav, #rackhand-note'));
    let hits = all.filter((e) => line(e) === w);
    if (!hits.length) { const near = all.filter((e) => line(e).startsWith(`${w} (`)); if (new Set(near.map(line)).size === 1) hits = near; }
    const best = hits.filter((e) => e.matches(HIT));
    return best.length ? best : hits.filter((e) => !hits.some((o) => o !== e && e.contains(o)));
  };
  const isOn = (e) => !!e && (e.matches('[aria-checked="true"], [aria-selected="true"], [aria-pressed="true"]') || !!e.querySelector('input:checked') || !!e.control?.checked || !!e.closest('label')?.control?.checked);
  const around = (e) => { let b = e; for (let n = 0; n < 2 && b.parentElement && b.parentElement !== document.body && b.parentElement.innerText.length < 400; n++) b = b.parentElement; return norm(b.innerText); };

  // An on/off switch. Sites without that switch are fine; one that won't change is not.
  async function flip(re, want) {
    const SW = '[role="switch"], [role="checkbox"], input[type="checkbox"]', state = (e) => (e.matches('input') ? e.checked : e.getAttribute('aria-checked') === 'true');
    const find = () => { for (const l of labels(re)) for (let b = l, n = 0; b && b !== document.body && n < 6; b = b.parentElement, n++) { const all = b.querySelectorAll(SW); if (all.length === 1) return all[0]; if (all.length) break; } return null; };
    const e = await wait(find, 3000);
    if (!e) return 'switch not found';
    if (state(e) !== want) { e.click(); await wait(() => { const x = find(); return x && state(x) === want; }, 800); await calm(300); }
    const now = find();
    if (!now || state(now) !== want) throw new Error(`the switch stayed ${want ? 'off' : 'on'}`);
    return '';
  }
  // ---------- Two kinds of menu seen on the real forms ----------
  // Names of a choice: its own small texts, such as "Small" and "Under 12oz". Works for menus that are still folded away.
  const bits = (e) => { const all = [...e.querySelectorAll('*')].filter((x) => !x.children.length && !/^(svg|path|i)$/i.test(x.tagName)).map((x) => norm(x.textContent)).filter(Boolean); return all.length ? all : [norm(e.textContent)].filter(Boolean); };
  const spaced = (e) => ` ${bits(e).join(' ')} `;
  const some = (list) => (list.length ? ` It offered: ${list.slice(0, 8).join(', ')}${list.length > 8 ? '…' : ''}` : '');

  // A search box tied to its own list (Depop). Only choices inside that list count.
  async function combo(el, p) {
    const { values, kind, tries } = p, home = el.id, unseen = p.name === 'Brand' && document.hidden; // its rows are never drawn out of sight
    const menu = () => document.getElementById(el.getAttribute('aria-controls')), opts = () => [...(menu()?.querySelectorAll('[role="option"]') || [])].filter((o) => o.getAttribute('aria-disabled') !== 'true');
    const chips = () => [...(menu()?.parentElement.querySelectorAll('button[aria-label^="Remove "]') || [])].map((b) => norm(b.getAttribute('aria-label').slice(7)));
    const group = (o) => { if (o.parentElement === menu()) return []; const g = o.parentElement.cloneNode(true); for (const x of g.querySelectorAll('[role="option"]')) x.remove(); return norm(g.textContent).split(/\s*>\s*/); };
    // "Levis" is Levi's and "H and M" is H&M, but a different name is never taken.
    const flat = (s) => norm(s).normalize('NFD').replace(/&/g, 'and').replace(/[^a-z0-9"]/g, '');
    const named = (w) => { const all = opts(), exact = all.filter((o) => bits(o).includes(norm(w)) || (flat(w) && [...bits(o), bits(o).join('')].some((x) => flat(x) === flat(w)))); return exact[0] || (all.filter((o) => bits(o)[0]?.startsWith(`${norm(w)} (`)).length === 1 ? all.find((o) => bits(o)[0].startsWith(`${norm(w)} (`)) : null); };
    const open = async () => { el.focus(); if (el.getAttribute('aria-expanded') !== 'true') { el.click(); await calm(200, 40); } };
    // Leaving an open list can choose whatever is highlighted, so it is folded with its own arrow.
    const fold = async () => { if (el.getAttribute('aria-expanded') === 'true') { menu()?.parentElement.querySelector(`button[aria-controls="${CSS.escape(el.getAttribute('aria-controls'))}"]`)?.click(); await calm(250); } };
    // Depop doesn't draw its long brand list on a page out of sight, though the list is there. Arrow keys and Enter still choose from it.
    // true: chosen, 'no': the list has no such name, null: no list yet.
    const byKeys = async (w, most = 8, slow = false) => {
      const key = (k) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: k, bubbles: true, cancelable: true })), lit = () => el.getAttribute('aria-activedescendant') || '';
      for (let n = 1; n <= most; n++) {
        el.focus(); if (el.getAttribute('aria-expanded') !== 'true') { el.click(); await sleep(200); }
        type(el, ''); await calm(150, 40); type(el, w); await calm(600, slow ? 400 : 120);
        if (opts().length) return null; // it is drawn after all
        const been = [];
        for (let i = 0; i < n; i++) { key('ArrowDown'); await sleep(40); been.push(lit()); }
        if (!been[0]) return null;
        if (new Set(been).size < n) break; // round to the first one again
        key('Enter'); await wait(() => el.getAttribute('aria-expanded') !== 'true' || !el.isConnected, 500);
        if (!el.isConnected && home) el = document.getElementById(home) || el;
        if (el.getAttribute('aria-expanded') !== 'true' && flat(el.value) === flat(w)) return true;
      }
      return 'no';
    };
    const path = kind === 'path', parents = values.slice(0, -1).map(norm), got = [];
    // Depop guesses colors from the photos. A guess that isn't yours can take the last place, so it goes first.
    const guess = () => !path && [...(menu()?.parentElement.querySelectorAll('button[aria-label^="Remove "]') || [])].find((b) => !values.some((v) => norm(v) === norm(b.getAttribute('aria-label').slice(7))));
    for (let n = 0, b; n < 5 && (b = guess()); n++) { b.click(); await calm(300, 60); } // looked for afresh: the page redraws them each time
    for (const v of path ? [values.at(-1)] : values) {
      const wants = path ? [v] : [v, ...(tries || [])];
      if (chips().includes(norm(v))) { got.push([norm(v)]); continue; }
      const find = path ? () => { const all = opts().filter((o) => bits(o).includes(norm(v)) && parents.every((p) => group(o).includes(p))); return all.length === 1 ? all[0] : null; } : () => { for (const w of wants) { const o = named(w); if (o) return o; } return null; };
      await open();
      let o = path ? null : find();
      // Some lists stay empty until something is typed.
      // Others are downloaded by the page and can be late, so an empty list is searched again for a while.
      const near = new Set(), terms = [...new Set([...wants, ...(p.search ? [v.replace(/\s+and\s+/i, ' & '), v.replace(/\s+and\s+/i, '&'), v.split(/\s+/)[0], v.slice(0, 4), v.slice(0, 3)].filter((x) => x.length > 2) : [])])];
      let any = false, keyed = false;
      for (const end = Date.now() + (p.patience || 25000); !o;) {
        for (const w of terms) {
          if (!el.isConnected && home) el = document.getElementById(home) || el;
          // Once the list has changed and then stays the same, more waiting won't add the choice.
          const list = () => opts().map((x) => x.textContent).join('|'), was = list(); let last = was, since = Date.now();
          if (unseen && !keyed) {
            const k = await byKeys(w);
            if (k === true) { keyed = true; break; }
          }
          type(el, w); o = await wait(() => { const hit = find(), now = list(); if (now !== last) { last = now; since = Date.now(); } return hit || (now && now !== was && Date.now() - since > 800 && 'none'); }, unseen ? 500 : 2500);
          if (o === 'none') o = null;
          if (o) break;
          if (p.name === 'Brand' && !opts().length) {
            let k = null;
            for (const x of [...new Set(wants)]) if ((k = await byKeys(x, 4, true)) !== 'no') break;
            if (k === 'no' && await byKeys('Other', 14, true) === true) { p.other = v; k = true; }
            if (k === true) { keyed = true; break; }
          }
          for (const x of opts()) { any = true; const n = x.textContent.trim(); if (p.search && !/^other$/i.test(n) && flat(n).startsWith(flat(v).slice(0, 3))) near.add(n); }
        }
        if (o || keyed || any || Date.now() > end) break;
        type(el, ''); await sleep(500);
      }
      if (keyed) { got.push([norm(el.value)]); continue; }
      // A brand the site doesn't know is listed as Other, so it never holds up the listing.
      if (!o && any && p.name === 'Brand') { type(el, 'Other'); o = await wait(() => opts().find((x) => bits(x).includes('other')), 2500); if (o) p.other = v; }
      if (!o) { const seenNow = opts().map((x) => (path ? [...group(x), bits(x)[0]].join(' > ') : bits(x)[0])); type(el, ''); await fold(); p.empty = !any; if (!any) return 'the site’s list never loaded'; if (p.search) return `there is no “${v}” in the site’s list.${near.size ? ` Closest: ${[...near].slice(0, 5).join(', ')}` : ''}`; return `“${path ? values.join(' > ') : v}” wasn’t offered.${some(seenNow)}`; }
      const names = bits(o), id = el.id; o.click(); await calm(600);
      if (!el.isConnected && id) el = document.getElementById(id) || el; // Depop swaps the size box for a fresh one after a choice
      got.push(names);
    }
    await fold();
    if (!el.isConnected) return 'the box changed while it was being filled';
    const ok = (names) => names.some((n) => { const now = norm(el.value); return chips().includes(n) || now === n || (path && now.split(/\s*>\s*/).includes(n)); });
    return await wait(() => got.every(ok), 800) ? '' : `page shows “${el.value || chips().join(', ') || 'nothing'}”`;
  }

  // Poshmark's own menus. Pressing the frame does nothing; the part inside it opens the menu.
  const poshBoxes = () => [...document.querySelectorAll('[data-test="dropdown"]')].filter((d) => shown(d) && d.querySelector('.dropdown__selector') && !d.parentElement.closest('[data-test="dropdown"]'));
  const poshBox = (re) => { for (const l of labels(re)) { const s = l.closest('section'), d = s && poshBoxes().find((x) => s.contains(x) && !x.contains(l) && l.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING); if (d) return d; } return null; };
  async function posh(d, { values, kind, tries, tab }) {
    const trig = d.querySelector('.dropdown__selector'), menu = (x = d) => x.querySelector('.dropdown__menu'), field = trig.querySelector('input');
    const leaf = (w, x = d) => { const all = [...(menu(x)?.querySelectorAll('*') || [])].filter((e) => !e.children.length && !e.closest('[class*="size-system"], nav')), n = norm(w); return all.find((e) => norm(e.textContent) === n) || all.find((e) => norm(e.textContent).startsWith(`${n} (`)); };
    const press = (e) => { const li = e.closest('li'); (e.closest('a, button, .dropdown__link') || li?.querySelector('a, button') || li || e).click(); };
    const open = async (x = d) => { if (!menu(x) || !shown(menu(x))) { x.querySelector('.dropdown__selector').click(); await wait(() => menu(x) && shown(menu(x)), 500); await calm(200); } };
    const offered = (x = d) => [...(menu(x)?.querySelectorAll('li') || [])].filter((e) => !e.closest('[class*="size-system"], nav')).map((e) => e.textContent.trim().split('\n')[0].trim()).filter((x) => x && !/^(save|done)$/i.test(x));
    const shows = (w, x = d) => spaced(x.querySelector('.dropdown__selector')).includes(` ${norm(w)} `);
    if (field) {
      for (const v of values) {
        type(field, v);
        const c = await wait(() => leaf(v), 3000);
        if (c) { press(c); await calm(500); }
        if (norm(field.value) !== norm(v) && !shows(v)) return `page shows “${field.value}”`;
      }
      field.blur();
      return '';
    }
    if (kind === 'path') {
      for (const [n, v] of values.slice(0, 2).entries()) {
        await open();
        if (!n && !leaf(v) && leaf('All Categories')) { press(leaf('All Categories')); await calm(700, 200); await open(); } // already inside another department
        const c = await wait(() => leaf(v), 4000);
        if (!c) return `“${v}” wasn’t offered.${some(offered())}`;
        press(c); await calm(700, 200);
      }
      if (!await wait(() => values.slice(0, 2).every((v) => shows(v)), 700)) return `page shows “${spaced(trig).trim()}”`;
      const sub = values[2];
      if (!sub) return '';
      const next = await wait(() => { const all = poshBoxes(), x = all[all.indexOf(d) + 1]; return x && x.closest('section') === d.closest('section') && offered(x).length ? x : null; }, 5000);
      const c = next && leaf(sub, next);
      if (!c) return /^other$/i.test(sub) ? '' : `“${sub}” wasn’t offered.${some(next ? offered(next) : [])}`; // "Other" means no subcategory here
      await open(next); press(leaf(sub, next));
      return await wait(() => shows(sub, next), 1000) ? '' : `the subcategory shows “${spaced(next.querySelector('.dropdown__selector')).trim()}”`;
    }
    const got = [];
    for (const v of values) {
      if (shows(v)) { got.push(v); continue; }
      await open();
      if (tab) {
        const t = await wait(() => [...menu().querySelectorAll('[data-test^="horizontal-nav-"]')].find((e) => norm(e.textContent) === norm(tab)), 1500);
        if (t) { t.click(); await calm(500); } else if (norm(tab) !== 'standard') return `the “${tab}” sizes weren’t offered`;
      }
      const w = await wait(() => [v, ...(tries || [])].find((x) => leaf(x)), 3000);
      if (!w) { const list = offered(); if (shown(menu())) trig.click(); return `“${v}” wasn’t offered.${some(list)}`; }
      const c = leaf(w); got.push(c.textContent.trim()); press(c); await calm(500);
    }
    const done = shown(menu()) && [...menu().querySelectorAll('button')].find((b) => /^(done|apply|save)$/i.test(b.textContent.trim()));
    if (done) { done.click(); await calm(500); }
    return await wait(() => got.every((v) => shows(v)), 800) ? '' : `page shows “${spaced(trig).trim()}”`;
  }
  async function pick(p) {
    const { on, values, kind } = p;
    if (kind === 'switch') return flip(new RegExp(`^(?:${on})$`, 'i'), values[0] === 'Yes');
    const re = new RegExp(`^(?:${on})$`, 'i'), last = values.at(-1);
    const box = await wait(() => poshBox(re) || control(re), p.fine ? 250 : p.soft ? 2500 : 6000);
    // The site picks this one itself from the category and brand. Its choice stands.
    if (p.auto && box && await wait(() => says(box), 5000)) return '';
    if (p.auto && !last) return 'the site didn’t pick one, and none is chosen here';
    if (box?.matches('[data-test="dropdown"]')) return posh(box, p);
    if (box?.matches('input[role="combobox"][aria-controls]') && kind !== 'number' && kind !== 'text') return combo(box, p);
    const el = box;
    // Choices that are already on the page, such as a row of condition buttons.
    const inline = (v) => { for (const l of labels(re)) for (let box = l.parentElement, n = 0; box && box !== document.body && n < 4 && box.innerText.length < 1500; box = box.parentElement, n++) { const c = choices(v, box).find((e) => e !== el && e !== l && !e.contains(l)); if (c) return c; } return null; };
    if (kind !== 'path' && !(el && has(el, last)) && values.every(inline)) {
      for (const v of values) { const c = inline(v); if (!isOn(c)) { c.click(); await wait(() => isOn(inline(v)), 500); } }
      return values.every((v) => isOn(inline(v))) ? '' : 'the choice was pressed, but the page doesn’t show it as chosen';
    }
    if (!el) return p.fine ? '' : 'box not found'; // some sites no longer ask, and the usual answer applies
    if (kind === 'number' || kind === 'text') { type(el, last); el.blur(); await calm(400); return norm(el.value) === norm(last) || (kind === 'number' && parseFloat(el.value.replace(/[^\d.]/g, '')) === parseFloat(last)) ? '' : `page shows “${el.value}”`; }
    if (el.matches('select')) {
      const o = [...el.options].find((x) => norm(x.text) === norm(last)) || [...el.options].filter((x) => norm(x.text).startsWith(`${norm(last)} (`))[0];
      if (!o) return `“${last}” isn’t in the menu`;
      el.value = o.value; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); await calm(500);
      return control(re)?.value === o.value ? '' : 'the menu changed back';
    }
    if (values.length === 1 && has(el, last)) return '';
    const before = around(el);
    let old = new Set(values.flatMap((v) => choices(v))), open = false;
    for (const [n, v] of values.entries()) {
      // Only something that appeared after the menu opened counts, so a link elsewhere with the same name is never pressed.
      const fresh = () => choices(v).filter((e) => !old.has(e) && !e.contains(el)).at(-1);
      if (!open || !fresh()) { if (!n || kind !== 'path') { el.focus?.(); el.click(); open = true; await calm(500); } }
      let c = await wait(fresh, 1800);
      if (!c && !n) { mouse(el); c = await wait(fresh, 1800); }
      if (!c && kind !== 'path') {
        const box = el.matches('input') ? el : [...document.querySelectorAll('[role="dialog"] input, [role="listbox"] input, input[type="search"]')].filter(shown).at(-1);
        if (box && !box.readOnly) { type(box, v); c = await wait(fresh, 3500); if (!c && box === el && norm(el.value) === norm(v)) { el.blur(); await sleep(300); if (norm(el.value) === norm(v)) continue; } }
      }
      if (!c) return `“${v}” wasn’t offered`;
      old = new Set([...old, ...values.slice(n + 1).flatMap((x) => choices(x))]);
      if (kind === 'path') old = new Set(values.slice(n + 1, n + 2).flatMap((x) => choices(x)));
      c.click(); await calm(700, 200);
    }
    const root = [...document.querySelectorAll('[role="dialog"], dialog[open]')].filter(shown).at(-1), done = root && [...root.querySelectorAll('button, [role="button"]')].find((b) => shown(b) && !b.disabled && /^(done|apply|save|confirm)$/i.test(line(b)));
    if (done) { done.click(); await calm(600); }
    let now; const look = () => { now = control(re) || (el.isConnected ? el : null); return (kind === 'path' ? [last] : values).every(ok); };
    const ok = (v) => (now && has(now, v)) || (now && around(now).includes(norm(v)) && !before.includes(norm(v)));
    return await wait(look, 800) ? '' : `page shows “${now ? says(now).slice(0, 80) : 'nothing'}”`;
  }
  function has(e, v) { const s = says(e), w = norm(v); return s === w || s.startsWith(`${w} (`) || s.split(/\s*(?:>|\/|,|\n)\s*/).includes(w); }

  // A list that never loaded gets one more try once everything else is filled.
  const queue = [...(data.picks || [])];
  for (const p of queue) {
    if (p.done) continue;
    let why, hard = !p.soft;
    try { why = await pick(p); if (why && p.empty && !p.again) { p.again = true; queue.push(p); continue; } } catch (e) { why = e.message; hard ||= p.kind === 'switch'; } // a price setting left wrong must stop the listing
    if (!why) { filled.push(p.name.toLowerCase()); if (p.other) skipped.push(`brand “${p.other}”, which isn’t in the site’s list, so it says Other`); continue; }
    (hard ? todo : skipped).push(p.name.toLowerCase());
    seen.push(`${p.name}: ${why}`);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  }

  if (data.press && filled.includes('photos') && !await wait(() => spinning() <= still, 60000)) { filled.splice(filled.indexOf('photos'), 1); todo.push('photos'); seen.push('Photos: they were still uploading after a minute'); }

  // A small note on the page, so everything still to choose is in view.
  document.getElementById('rackhand-note')?.remove();
  if (data.press && !todo.length) return { filled, todo, skipped, seen };
  const note = document.createElement('div');
  note.id = 'rackhand-note';
  note.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647;max-width:300px;padding:14px 16px;border-radius:12px;border:1px solid #292930;background:#141418;color:#f5f5f5;font:14px/1.45 system-ui;box-shadow:0 6px 24px #0005;white-space:pre-line';
  note.textContent = [`Filled: ${filled.join(', ') || 'nothing'}`, [...todo, ...skipped].length && `Set these yourself: ${[...todo, ...skipped].join(', ')}`, data.choose?.length && `Choose yourself:\n${data.choose.join('\n')}`, 'Check everything, then publish.'].filter(Boolean).join('\n\n');
  const close = document.createElement('button');
  close.textContent = 'Hide';
  close.style.cssText = 'display:block;margin-top:10px;padding:5px 12px;border:0;border-radius:8px;background:#8b5cf6;color:#fff;font:inherit;cursor:pointer';
  close.onclick = () => note.remove();
  note.append(close);
  document.body.append(note);
  return { filled, todo, skipped, seen };
}

// Presses the site's own List button once, going through its Next screens first. Only used after every box was filled and read back.
export async function pressList({ next, post, patience = 45000 }) {
  const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); if (document.hidden) globalThis.chrome?.runtime?.sendMessage?.({ type: 'nap', ms })?.then(r, () => {}); }); // a hidden page's own timers take at least a second, the worker's don't
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const label = (el) => (el.innerText?.trim() || el.value || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
  const find = (names) => {
    const root = [...document.querySelectorAll('[role="dialog"], dialog[open], .modal')].filter(shown).at(-1) || document, re = new RegExp(`^(?:${names})$`, 'i');
    return [...root.querySelectorAll('button, [role="button"], input[type="submit"]')].filter((e) => shown(e) && !e.closest('header, nav') && re.test(label(e)) && !e.disabled && e.getAttribute('aria-disabled') !== 'true');
  };
  const errors = () => [...document.querySelectorAll('[role="alert"], [class*="error" i]')].filter(shown).map((e) => e.innerText.replace(/\s+/g, ' ').trim()).filter((t) => t.length > 3 && t.length < 200);
  let presses = 0;
  for (const end = Date.now() + patience; Date.now() < end;) {
    if (/verify (that )?you('| a)?re (a )?human|are you a (human|robot)|unusual traffic|press (&|and) hold|security check/i.test(document.body.innerText.slice(0, 3000))) return { ok: false, why: 'The site asked for a human check.' };
    const ready = find(post);
    if (ready.length > 1) return { ok: false, why: 'More than one List button was found, so none was pressed.' };
    if (ready.length) { ready[0].click(); return { ok: true }; }
    const [go] = next ? find(next) : [];
    if (go && presses < 4) { go.click(); presses++; for (const gone = Date.now() + 2000; Date.now() < gone && find(next)[0] === go;) await sleep(100); await sleep(300); continue; }
    if (go) break;
    await sleep(250);
  }
  return { ok: false, why: `The List button never became available.${errors().length ? ` The page says: ${[...new Set(errors())].slice(0, 2).join(' ')}` : ''}` };
}

// After pressing: does the page say it worked, or complain?
export function listedYet() {
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const text = document.body.innerText.slice(0, 8000);
  return {
    yes: /\b(your (item|listing) (is|has been|was) (now )?(live|listed|published|posted)|listing (is )?(live|published|created|complete)|successfully (listed|published|posted)|item listed|your listing is up)\b/i.test(text),
    bad: [...document.querySelectorAll('[role="alert"], [class*="error" i]')].filter(shown).map((e) => e.innerText.replace(/\s+/g, ' ').trim()).filter((t) => t.length > 3 && t.length < 200).slice(0, 2).join(' '),
  };
}

// Follows a short list of labelled steps. Stops at the first one it can't find.
// step: { click: 'regex' } | { type: 'regex for the field', value } ; optional: true skips a missing step
export async function followSteps(steps) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const label = (el) => (el.innerText || el.value || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
  const blocked = () => /verify (that )?you('| a)?re (a )?human|are you a (human|robot)|unusual traffic|press (&|and) hold|security check/i.test(document.body.innerText.slice(0, 3000));
  await sleep(1500);
  for (const [n, step] of steps.entries()) {
    let el;
    for (let i = 0; i < (step.optional ? 6 : 24) && !el; i++) {
      if (blocked()) return { ok: false, blocked: true, done: n, why: 'The site asked for a human check.' };
      if (document.querySelector('input[type="password"]')) return { ok: false, done: n, why: 'You need to sign in to this site.' };
      // When a dialog is open, only look inside it.
      const dialog = [...document.querySelectorAll('[role="dialog"], dialog[open], .modal')].filter(shown).at(-1);
      const root = dialog || document;
      if (step.click) {
        const re = new RegExp(`^(?:${step.click})$`, 'i');
        el = [...root.querySelectorAll('button, a, [role="button"], [role="menuitem"], input[type="submit"]')].find((e) => shown(e) && !e.disabled && re.test(label(e)));
      } else {
        const re = new RegExp(step.type, 'i');
        el = [...root.querySelectorAll('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"])')]
          .find((e) => shown(e) && !e.disabled && re.test([...(e.labels || [])].map((l) => l.innerText).concat(e.placeholder, e.name, e.getAttribute('aria-label')).join(' ')));
      }
      if (!el) await sleep(500);
    }
    if (!el) {
      if (step.optional) continue;
      return { ok: false, done: n, why: `Couldn't find "${(step.click || step.type).split('|')[0]}" on the page.` };
    }
    if (step.click) el.click();
    else {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(step.value));
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      await sleep(400);
      if (parseFloat(el.value.replace(/[^\d.]/g, '')) !== Number(step.value)) return { ok: false, done: n, why: 'The page changed the price that was entered.' };
    }
    await sleep(1500);
  }
  return { ok: true, done: steps.length };
}

// Presses the same control on many tiles, with a fixed pause, up to `max`.
export async function repeatClicks({ each, then, max, pauseMs }) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const label = (el) => (el.innerText || el.getAttribute('aria-label') || el.getAttribute('data-et-name') || el.title || '').replace(/\s+/g, ' ').trim();
  const find = (re, root = document) => [...root.querySelectorAll('button, a, [role="button"], [data-et-name]')].filter((e) => shown(e) && re.test(label(e)));
  const eachRe = new RegExp(`^(?:${each})$`, 'i'), thenRe = then && new RegExp(`^(?:${then})$`, 'i');
  const seen = new WeakSet();
  let n = 0, dry = 0;
  await sleep(2500);
  while (n < max && dry < 4) {
    if (/verify (that )?you('| a)?re (a )?human|are you a (human|robot)|unusual traffic|press (&|and) hold|security check|captcha/i.test(document.body.innerText.slice(0, 3000))
      || [...document.querySelectorAll('iframe[src*="captcha"]')].some(shown)) return { n, blocked: true, why: 'The site asked for a human check.' };
    if (document.querySelector('input[type="password"]')) return { n, why: 'You need to sign in to this site.' };
    const el = find(eachRe).find((e) => !seen.has(e));
    if (!el) { dry++; scrollTo(0, document.body.scrollHeight); await sleep(2000); continue; }
    dry = 0;
    seen.add(el);
    el.scrollIntoView({ block: 'center' });
    el.click();
    if (thenRe) {
      let next;
      for (let i = 0; i < 12 && !next; i++) { await sleep(400); [next] = find(thenRe); }
      if (!next) return { n, why: `Couldn't find "${then.split('|')[0]}" on the page.` };
      next.click();
    }
    n++;
    await sleep(pauseMs);
  }
  return { n, why: n ? '' : 'Nothing to press was found on the page.' };
}

// Is the listing gone? 'stuck' is a sign-in page or human check, which proves nothing. `moved`: the site sent us to another address.
export const pageGone = async (moved) => {
  await new Promise((r) => setTimeout(r, 3000));
  const text = document.body.innerText.slice(0, 6000);
  if (document.querySelector('input[type="password"]') || /\/(log-?in|sign-?in|sign-?up|captcha|challenge)\b/i.test(location.pathname)
    || /verify (that )?you('| a)?re (a )?human|are you a (human|robot)|unusual traffic|press (&|and) hold|security check/i.test(text)) return 'stuck';
  // A live listing can say "404" or "not found in stores" too, but it still has its buttons.
  if ([...document.querySelectorAll('button, a')].some((e) => /^(buy now|add to (cart|bag|bundle)|make (an )?offer|edit( listing)?)$/i.test((e.innerText || '').trim()))) return moved ? 'gone' : 'up';
  return moved || /not found|no longer available|doesn.t exist|does not exist|has been (removed|deleted)|page (is )?(missing|unavailable)|listing (was )?deleted|\b404\b/i.test(text) ? 'gone' : 'up';
};
