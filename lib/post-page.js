// Functions the browser copies into a social site's upload page. Each must stay self-contained.
// They never guess: anything that can't be filled and read back is handed to you, and Post is not pressed.

// Gets the page to where it accepts a file. kind: 'video' or 'image'. where: only accept an upload box that matches this.
export async function findUpload(before, kind = 'video', where = 'input[type="file"]') {
  const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); if (document.hidden) globalThis.chrome?.runtime?.sendMessage?.({ type: 'nap', ms })?.then(r, () => {}); }); // a hidden page's own timers take at least a second, the worker's don't
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  // Everything a button could be called: its text, each line of it, its own label, and the labels on icons inside it.
  const names = (el) => [el.innerText, el.textContent, ...(el.innerText || '').split('\n'), ...[el, ...el.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label')), ...[...el.querySelectorAll('svg title')].map((e) => e.textContent)]
    .filter(Boolean).map((n) => n.replace(/\s+/g, ' ').trim());
  const mouse = (el) => { for (const n of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) el.dispatchEvent(new (n.startsWith('pointer') ? PointerEvent : MouseEvent)(n, { bubbles: true, cancelable: true, composed: true, button: 0, pointerType: 'mouse', isPrimary: true })); };
  const CLICKS = 'a, button, [role="button"], [role="link"], [role="menuitem"]';
  const open = (i) => { const box = i.closest('[role="dialog"]'); return !box || shown(box); }; // not one in a window that is still closed
  const input = () => [...document.querySelectorAll(where)].some((i) => open(i) && (!i.accept || (kind === 'image' ? /image|jpe?g|\*\/\*/i : /video|mp4|\*\/\*/i).test(i.accept)));
  const stopped = () => {
    if (/verify (that )?you('| a)?re (a )?human|are you a (human|robot)|unusual traffic|press (&|and) hold|security check|drag the slider/i.test(document.body.innerText.slice(0, 3000))) return 'The site asked for a human check. Complete it, then try again.';
    if (document.querySelector('input[type="password"]') || /\/(login|accounts\/login)/.test(location.pathname)) return 'Sign in to this site first, then try again.';
    return '';
  };
  delete globalThis.listoraVideo;
  const from = Date.now();
  let step = 0, tried = 0, last = null;
  while (Date.now() - from < 75000) {
    if (stopped()) return { problem: stopped() };
    if (input()) return { ok: true };
    if (before[step]) {
      const re = new RegExp(`^(?:${before[step].click})$`, 'i');
      const icons = [...document.querySelectorAll('svg[aria-label]')].filter((e) => shown(e) && re.test(e.getAttribute('aria-label').trim())).map((e) => e.closest(`${CLICKS}, [tabindex]`) || e);
      const all = [...[...document.querySelectorAll(CLICKS)].filter((e) => shown(e) && names(e).some((n) => re.test(n))), ...icons];
      // Sites keep closed menus on the page, so prefer a button you could really click. Settle for a hidden one after a few seconds.
      const onTop = (e) => { const r = e.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!hit && (e.contains(hit) || hit.contains(e)) && (e.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? true); };
      const el = all.find(onTop) || (tried >= 40 && all[0]);
      if (el) { if (el.click) el.click(); else mouse(el); last = el; step++; tried = 0; for (let n = 0; n < 7 && !input(); n++) await sleep(100); continue; }
      // The last button may not have reacted to a plain click.
      if (++tried === 50 && last?.isConnected) mouse(last);
      if (before[step].optional && tried > 100) { step++; tried = 0; continue; }
      if (tried > 250) {
        const saw =[...new Set([...document.querySelectorAll('svg[aria-label]')].filter(shown).map((e) => e.getAttribute('aria-label').trim()))].slice(0, 25);
        return { problem: `Couldn’t find “${before[step].click.split('|')[0]}” on the page.${last ? ' The button before it was pressed.' : ''} Icons Flow State saw: ${saw.join(', ') || 'none'}.` };
      }
    } else if (++tried === 50 && last?.isConnected) mouse(last);
    await sleep(100);
  }
  return { problem: `Couldn’t find where to add the ${kind === 'image' ? 'photos' : 'video'}. Check that you are signed in.` };
}

// Large files arrive in pieces. n is which file a piece belongs to.
export function addChunk(b64, first, n = 0) {
  if (first) globalThis.listoraVideo = [];
  if (!globalThis.listoraVideo) return { problem: 'The page reloaded while the files were being added.' };
  (globalThis.listoraVideo[n] ||= []).push(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]));
  return { ok: true };
}

export async function fillPost({ steps, file, files = [file], kind = 'video', where = 'input[type="file"]', drop, press, patience = 120000 }) {
  const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); if (document.hidden) globalThis.chrome?.runtime?.sendMessage?.({ type: 'nap', ms })?.then(r, () => {}); }); // a hidden page's own timers take at least a second, the worker's don't
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const label = (el) => (el.innerText?.trim() || el.value || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
  const bare = (v) => v.normalize('NFC').replace(/[\s\p{Cf}]+/gu, ''); // ignores spacing and invisible characters
  const same = (a, b) => bare(a) === bare(b);
  // Some menus ignore a plain click and only react to the mouse going down.
  const mouse = (el) => { for (const n of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) el.dispatchEvent(new (n.startsWith('pointer') ? PointerEvent : MouseEvent)(n, { bubbles: true, cancelable: true, composed: true, button: 0, pointerType: 'mouse', isPrimary: true })); };
  const top = () => [...document.querySelectorAll('[role="dialog"], dialog[open]')].filter(shown).at(-1) || document;
  const CLICKS = 'button, a, [role="button"], [role="menuitem"], [role="option"], [role="radio"], [role="tab"]';
  const find = (names, root = top()) => { const re = new RegExp(`^(?:${names})$`, 'i'); return [...root.querySelectorAll(CLICKS)].find((e) => shown(e) && !e.disabled && e.getAttribute('aria-disabled') !== 'true' && re.test(label(e))); };
  const wait = async (fn, ms) => { for (const end = Date.now() + ms; ;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await sleep(100); } };
  const words = (el) => [...[...(el.labels || [])].map((l) => l.innerText), el.getAttribute('aria-label'), el.placeholder, el.getAttribute('aria-placeholder'), el.name, el.id].filter(Boolean).join(' | ');
  const texts = (names, root = document) => { const re = new RegExp(`^(?:${names})$`, 'i'); return [...root.querySelectorAll('label, span, div, p, h2, h3, h4')].filter((e) => shown(e) && e.innerText.length < 80 && re.test(e.innerText.trim())); };
  // The control that belongs to a piece of text: the nearest one sharing a small area with it.
  const beside = (names, css, only = () => true) => {
    const re = new RegExp(`^(?:${names})$`, 'i');
    const direct = [...document.querySelectorAll(css)].find((e) => re.test((e.getAttribute('aria-label') || [...(e.labels || [])].map((l) => l.innerText).join(' ')).trim()));
    if (direct) return direct;
    for (const t of texts(names).reverse()) for (let box = t, n = 0; box && n < 8; box = box.parentElement, n++) {
      if (box.matches(css) && only(box)) return box; // the whole row is the button
      const all = [...box.querySelectorAll(css)].filter(only), found = all.filter((e) => !all.some((o) => o !== e && o.contains(e)));
      if (found.length === 1) return found[0];
      if (found.length > 1) break;
    }
    return null;
  };
  const isOn = (el) => (el.matches('input') ? el.checked : el.getAttribute('aria-checked') === 'true');

  const input = [...document.querySelectorAll(where)].find((i) => !i.accept || (kind === 'image' ? /image|jpe?g|\*\/\*/i : /video|mp4|\*\/\*/i).test(i.accept));
  if (!input || globalThis.listoraVideo?.length !== files.length) return { problem: 'The page changed before the files could be added.' };
  if (files.length > 1 && !input.multiple) return { problem: 'This page took only one photo at a time. Send the slides as a video instead.' };
  const dt = new DataTransfer();
  files.forEach((f, n) => dt.items.add(new File(globalThis.listoraVideo[n], f.name, { type: f.type })));
  delete globalThis.listoraVideo;
  input.files = dt.files;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  const calm = kind === 'video' ? 1500 : 250; // a video makes the site rebuild its page once it has read it
  await sleep(calm);
  // Still asking for the files: this box wants them dropped on it instead.
  const asks = () => drop && texts(drop, top()).at(-1);
  if (asks() && !await wait(() => !asks(), 5000)) {
    for (const n of ['dragenter', 'dragover', 'drop']) asks()?.dispatchEvent(new DragEvent(n, { bubbles: true, cancelable: true, composed: true, dataTransfer: dt }));
    if (!await wait(() => !asks(), 5000)) return { problem: `The site didn’t take the ${kind === 'image' ? 'photos' : 'video'}.` };
  }

  const todo = [], seen = []; // seen: what the page showed instead, so a wrong step can be fixed
  const missed = (name, what) => { todo.push(name); seen.push(`${name}: ${String(what).replace(/\s+/g, ' ').trim().slice(0, 160)}`); };
  for (const step of steps) {
    if (step.advance) {
      // Press Next until the wanted box, label or button shows.
      const there = () => (step.css && [...top().querySelectorAll(step.css)].some(shown)) || (step.label && texts(step.label).length > 0) || (step.button && !!find(step.button));
      let presses = 0;
      const end = Date.now() + patience;
      while (!there() && presses < 6 && Date.now() < end) {
        const next = find(step.advance);
        if (next) { const was = top().innerText; next.click(); presses++; await wait(() => there() || !next.isConnected || top().innerText !== was, 1800); await sleep(300); } else await sleep(100);
      }
      continue;
    }
    if (step.reveal) { const el = await wait(() => find(step.reveal, document), 4000); if (el && el.getAttribute('aria-expanded') !== 'true') { el.click(); await sleep(300); } continue; }

    if ('text' in step) {
      const re = new RegExp(step.words, 'i');
      const box = () => [...top().querySelectorAll(step.css)].find((e) => shown(e) && !e.disabled)
        || [...top().querySelectorAll('input:not([type]), input[type="text"], input[type="url"], textarea, [contenteditable="true"]')].find((e) => shown(e) && !e.disabled && re.test(words(e)));
      let el = await wait(box, patience);
      if (!el) { if (step.text) missed(step.name, 'box not found'); continue; }
      el.focus();
      if (el.matches('input, textarea')) {
        Object.getOwnPropertyDescriptor(el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set.call(el, step.text);
        el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); el.blur();
        await sleep(600);
        if (!same(el.value, step.text)) missed(step.name, `page shows “${el.value}”`);
        continue;
      }
      // The site may rebuild its editor while the video loads, so look it up again each time.
      const now = () => { if (!el.isConnected || !shown(el)) el = box() || el; return el; };
      const all = () => { const e = now(); e.focus(); const r = document.createRange(); r.selectNodeContents(e); const s = getSelection(); s.removeAllRanges(); s.addRange(r); };
      const ok = () => { const e = now(); return same(e.innerText, step.text) || same([...e.querySelectorAll('[data-text="true"]')].map((x) => x.textContent).join(''), step.text); };
      const type = async () => { all(); await sleep(150); document.execCommand(step.text ? 'insertText' : 'delete', false, step.text); await sleep(calm / 2); await wait(ok, 3000); await sleep(calm); };
      const paste = async () => { all(); await sleep(150); const data = new DataTransfer(); data.setData('text/plain', step.text); now().dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); await sleep(calm / 2); await wait(ok, 3000); await sleep(calm); };
      if (!ok()) {
        // Draft.js editors (TikTok, Pinterest) draw their own copy of a typed hashtag, doubling it. A paste goes through them cleanly.
        const draft = el.matches('.public-DraftEditor-content') || el.closest('.DraftEditor-root') || el.querySelector('[data-contents="true"]');
        const before = bare(el.innerText);
        if (!step.text || !draft) { await type(); if (!ok() && step.text) await paste(); }
        else {
          await paste();
          if (!ok()) await (bare(now().innerText) === before ? type() : paste()); // type only if the paste was ignored
        }
      }
      if (!ok()) missed(step.name, `page shows “${now().innerText}”`);
      continue;
    }

    if (step.toggle) {
      const css = 'input[type="checkbox"], [role="switch"], [role="checkbox"]';
      const el = await wait(() => beside(step.toggle, css), 5000);
      if (!el) { missed(step.name, 'switch not found'); continue; }
      if (isOn(el) !== step.on) { el.click(); await sleep(900); }
      const after = beside(step.toggle, css) || el;
      if (isOn(after) !== step.on) missed(step.name, 'switch did not change');
      continue;
    }

    if (step.pick) {
      const css = 'button, [role="button"], [role="combobox"], select';
      const control = () => (step.css && [...document.querySelectorAll(step.css)].find(shown)) || beside(step.pick, css, shown);
      const first = (el) => (el.innerText || el.getAttribute('aria-label') || '').trim().split('\n')[0].trim().toLowerCase();
      const want = step.value.toLowerCase();
      const has = (el) => (el.matches('select') ? el.selectedOptions[0]?.text.trim().toLowerCase() === want : (el.innerText || el.getAttribute('aria-label') || '').split('\n').some((l) => l.trim().toLowerCase() === want));
      const el = await wait(control, 15000);
      if (!el) { missed(step.name, 'menu not found'); continue; }
      if (has(el)) continue;
      if (el.matches('select')) {
        const o = [...el.options].find((x) => x.text.trim().toLowerCase() === want);
        if (o) { el.value = o.value; el.dispatchEvent(new Event('change', { bubbles: true })); await sleep(500); }
      } else {
        const CHOICES = '[role="option"], [role="menuitem"], [role="menuitemradio"], [role="radio"]';
        const option = () => [...document.querySelectorAll(`${CHOICES}, li, [data-test-id^="board-row"], [role="listitem"], label`)].find((o) => o !== el && !o.contains(el) && shown(o) && first(o) === want)
          // Otherwise the innermost plain text with that name, but only inside a pop-up.
          || (top() !== document && texts(want.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), top()).at(-1));
        el.click(); await sleep(1000);
        let choice = await wait(option, 2500);
        if (!choice) { if (el.getAttribute('aria-expanded') !== 'true') mouse(el); choice = await wait(option, 4000); }
        if (!choice) { missed(step.name, `“${step.value}” isn’t in the menu. It shows: ${[...document.querySelectorAll(CHOICES)].filter(shown).map(first).join(', ') || 'nothing'}`); continue; }
        choice.click(); await sleep(900);
        // Still open and unchanged: this menu wants a full mouse press too.
        if (!step.then && control() && !has(control()) && option()) { mouse(option()); await sleep(900); }
        if (step.then) { const d = find(step.then); if (d) { d.click(); await sleep(900); } }
      }
      const after = control();
      if (!after || !has(after)) missed(step.name, `menu shows “${after ? label(after) : 'nothing'}”`);
    }
  }

  if (press && !todo.length) return { ok: true, todo };
  document.getElementById('listora-note')?.remove();
  const note = document.createElement('div');
  note.id = 'listora-note';
  note.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:2147483647;max-width:300px;padding:14px 16px;border-radius:12px;border:1px solid #292930;background:#141418;color:#f5f5f5;font:14px/1.45 system-ui;box-shadow:0 6px 24px #0005;white-space:pre-line';
  note.textContent = `${todo.length ? `Set these yourself: ${todo.join(', ')}.` : 'Everything is filled in.'}\n\nCheck everything, then post it here. Afterwards, mark it as posted in Flow State.`;
  const close = document.createElement('button');
  close.textContent = 'Hide';
  close.style.cssText = 'display:block;margin-top:10px;padding:5px 12px;border:0;border-radius:8px;background:#8b5cf6;color:#fff;font:inherit;cursor:pointer';
  close.onclick = () => note.remove();
  note.append(close);
  document.body.append(note);
  return { ok: true, todo, seen };
}

// Waits for the upload to finish, then presses Post once.
export async function pressPost({ post, uploaded, success, patience = 600000 }) {
  const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); if (document.hidden) globalThis.chrome?.runtime?.sendMessage?.({ type: 'nap', ms })?.then(r, () => {}); }); // a hidden page's own timers take at least a second, the worker's don't
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const label = (el) => (el.innerText?.trim() || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
  const re = new RegExp(`^(?:${post})$`, 'i'), up = uploaded && new RegExp(uploaded, 'i');
  const end = Date.now() + patience;
  while (Date.now() < end) {
    const root = [...document.querySelectorAll('[role="dialog"], dialog[open]')].filter(shown).at(-1) || document;
    const found = [...root.querySelectorAll('button, [role="button"]')].filter((e) => shown(e) && re.test(label(e)));
    const ready = found.filter((e) => !e.disabled && e.getAttribute('aria-disabled') !== 'true' && e.getAttribute('data-disabled') !== 'true');
    if (found.length > 1 && ready.length > 1) return { ok: false, why: 'More than one Post button was found, so none was pressed.' };
    if (ready.length === 1 && (!up || up.test(document.body.innerText))) {
      const before = (document.body.innerText.match(new RegExp(success, 'gi')) || []).length;
      ready[0].click();
      return { ok: true, before };
    }
    await sleep(150);
  }
  return { ok: false, why: 'The upload didn’t finish, or the Post button never became available.' };
}

// Has the page said it worked? Only counts messages that appeared after pressing.
export function saysPosted(success, before) {
  return { yes: (document.body.innerText.match(new RegExp(success, 'gi')) || []).length > before };
}
