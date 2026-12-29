// Subscriptions: a small panel that is always in Finances, a page with a calendar, and the reminders on the Dashboard.
import { EXPENSE_TYPES } from './lib/catalog.js';
import { EVERY, today, daysTo, nextRenewal, renewing, subTotals, reminders, inDays, findRecurring } from './lib/subscriptions.js';
import { el, button, field, select, check, icon, link, usd } from './lib/ui.js';

const BELL = 'M6 9a6 6 0 0 1 12 0c0 6 2.500 7 2.500 7h-17S6 15 6 9M10 20h4';
const CAL = 'M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1ZM8 3.500v4M16 3.500v4M4 10.500h16M8.500 14h.01M12 14h.01M15.500 14h.01M8.500 17h.01M12 17h.01';
const STACK = 'm12 3 9 5-9 5-9-5ZM3 12.500l9 5 9-5M3 17l9 5 9-5';
// The card and calendar beside the title.
const ART = `<svg xmlns="http://www.w3.org/2000/svg" class="sart" viewBox="0 0 92 74" aria-hidden="true"><g transform="rotate(-13 40 34)"><rect class="a1" x="6" y="10" width="70" height="46" rx="8"/><path class="a2" d="M6 20h70v10H6z"/><rect class="a2" x="14" y="38" width="15" height="9" rx="2.500"/></g><rect class="a3" x="52" y="34" width="36" height="35" rx="6"/><path class="a4" d="M61 29v9M79 29v9"/><path class="a5" d="M58 45h24v18H58z"/><path class="a6" d="M64 51h.01M70 51h.01M76 51h.01M64 57.500h.01M70 57.500h.01"/></svg>`;
const art = () => document.importNode(new DOMParser().parseFromString(ART, 'image/svg+xml').documentElement, true);
// Shrinks a logo to a small square picture that is kept with the subscription.
async function shrink(file) {
  let b;
  try { b = await createImageBitmap(file); } catch { throw new Error('That picture can’t be read. Use a PNG or JPG.'); }
  const c = el('canvas', { width: 96, height: 96 }), k = Math.min(96 / b.width, 96 / b.height), w = b.width * k, h = b.height * k;
  c.getContext('2d').drawImage(b, (96 - w) / 2, (96 - h) / 2, w, h); b.close();
  return c.toDataURL('image/webp', 0.9);
}
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const shift = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const nice = (day, more) => new Date(`${day}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...more });

export function subsPage({ act, toast, modal, closeModal, getState, go, statement }) {
  let month = today().slice(0, 7);
  const shown = new Set(); // pop-ups already opened since this page loaded
  const kind = (x) => (x.business ? 'business' : 'personal');

  function form(sub, day) {
    const x = sub || { every: 'month', business: true, type: 'Software', count: true, date: day || today() };
    const more = el('div', { hidden: !x.business }, check('count', 'Add each payment to my Finances expenses when it comes due', x.count), el('p', { class: 'muted' }, 'Leave this off if you add these payments yourself, so they don’t count twice.'));
    let picture = x.logo || '';
    const seen = el('img', { class: 'logopick', alt: '', src: picture, hidden: !picture }), none = button('Remove', () => { picture = ''; seen.hidden = none.hidden = true; file.value = ''; }, 'plain'); none.hidden = !picture;
    const file = el('input', { type: 'file', accept: 'image/*', 'aria-label': 'Logo', onchange: async () => { if (!file.files[0]) return; try { picture = await shrink(file.files[0]); seen.src = picture; seen.hidden = none.hidden = false; } catch (e) { toast(e.message, true); file.value = ''; } } });
    const f = el('form', { onchange: () => { more.hidden = f.elements.who.value !== 'business'; }, onsubmit: async (e) => {
      e.preventDefault(); const v = f.elements;
      if (await act('saveSub', { sub: { id: sub?.id, name: v.name.value, amount: v.amount.value, every: v.every.value, date: v.date.value, business: v.who.value === 'business', type: v.type.value, count: v.count.checked, url: v.url.value.trim(), note: v.note.value, logo: picture } }, 'Saved.')) closeModal();
    } },
    el('div', { class: 'grid' }, el('div', { class: 'wide' }, field('Name', el('input', { name: 'name', required: true, maxLength: 80, value: x.name || '', placeholder: 'Canva Pro' }))),
      field('Amount', el('input', { name: 'amount', type: 'number', min: 0.01, step: 0.01, required: true, value: x.amount ?? '', placeholder: '0.00' })), field('Renews', select('every', Object.entries(EVERY), x.every)), field('Next renewal', el('input', { name: 'date', type: 'date', required: true, value: sub ? nextRenewal(sub) : x.date }))),
    el('fieldset', { style: 'margin:18px 0 12px' }, el('legend', {}, 'What is it for?'), el('div', { class: 'spans' }, [['business', 'Reselling business'], ['personal', 'Personal']].map(([v, l]) => el('label', {}, el('input', { type: 'radio', name: 'who', value: v, checked: (v === 'business') === !!x.business }), l)))),
    more,
    el('div', { class: 'field', style: 'margin:14px 0' }, el('span', {}, 'Logo (optional)'), el('div', { class: 'row' }, seen, file, none)),
    el('details', { open: !!(x.url || x.note) }, el('summary', {}, 'More details'), el('div', { class: 'grid', style: 'margin-top:10px' }, field('Expense type', select('type', EXPENSE_TYPES.map((t) => [t, t]), x.type)), field('Where you manage or cancel it', el('input', { name: 'url', type: 'url', value: x.url || '', placeholder: 'https://' })), field('Note', el('input', { name: 'note', maxLength: 300, value: x.note || '' })))),
    el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Save'), button('Cancel', closeModal),
      sub && button(sub.on ? 'I cancelled it' : 'I have it again', async () => { if (await act('endSub', { id: sub.id, on: !sub.on }, sub.on ? 'Moved to Cancelled. No more reminders.' : 'Back on.')) closeModal(); }, 'push'),
      sub && button('Delete', async () => { if (confirm(`Delete ${sub.name} from Flow State? Expenses already added stay.`) && await act('deleteSub', { id: sub.id }, 'Deleted.')) closeModal(); }, 'danger')));
    modal(sub ? 'Edit subscription' : 'Add a subscription', f);
  }

  // Asks which recurring purchases are for the business. Nothing is picked for you.
  function ask(list = findRecurring(getState())) {
    if (!list.length) return toast('No new recurring purchases found. Two or more months of statements work best.');
    const f = el('form', { onsubmit: async (e) => {
      e.preventDefault();
      const picks = list.map((x, n) => ({ key: x.key, name: f.elements[`name${n}`].value, amount: x.amount, every: f.elements[`every${n}`].value, date: x.date, type: x.type, count: f.elements.count.checked, answer: f.elements[`a${n}`].value })).filter((x) => x.answer);
      if (!picks.length) return toast('Choose an answer for at least one.', true);
      if (await act('answerFound', { list: picks }, (n) => (n ? `${plural(n, 'subscription')} added.` : 'Saved.'))) { closeModal(); go('subs'); }
    } }, list.map((x, n) => el('div', { class: 'ask' },
      el('div', { class: 'row' }, el('input', { name: `name${n}`, class: 'grow', value: x.name, maxLength: 80, required: true, 'aria-label': 'Name' }), el('b', {}, usd(x.amount)), (() => { const s = select(`every${n}`, Object.entries(EVERY), x.every); s.setAttribute('aria-label', `How often ${x.name} renews`); return s; })()),
      el('div', { class: 'muted', style: 'margin-top:4px' }, `${x.said}. ${x.once ? 'Not seen often enough to tell, so check how often it renews.' : `Seen ${x.n} times, last on ${nice(x.date)}.`}`),
      el('div', { class: 'spans', role: 'radiogroup', 'aria-label': `What is ${x.name} for?` }, [['business', 'Business'], ['personal', 'Personal'], ['no', 'Not a subscription']].map(([v, l]) => el('label', {}, el('input', { type: 'radio', name: `a${n}`, value: v }), l))))),
    el('div', { style: 'margin-top:14px' }, check('count', 'Add future business payments to my Finances expenses', false)),
    el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Save answers'), button('Later', closeModal)));
    modal('Which of these are for your reselling business?', el('p', { class: 'muted' }, 'These left your account again and again. Anything you skip is asked again later.'), f);
  }

  const find = () => { const list = findRecurring(getState()); if (list.length) ask(list); else statement('subs'); };
  const foundRow = () => { const n = findRecurring(getState()).length; return n > 0 && el('div', { class: 'panel row' }, el('span', { class: 'grow' }, `${plural(n, 'recurring purchase')} found in your bank statements. Which are for the business?`), button('Choose', () => ask(), 'primary')); };

  const upper = (x) => x[0].toUpperCase() + x.slice(1);
  const pill = (n) => el('span', { class: 'when' }, icon(CAL), upper(inDays(n)));
  const logo = (x) => el('span', { class: 'slogo', 'aria-hidden': 'true' }, x.logo ? el('img', { src: x.logo, alt: '' }) : (x.name.match(/[\p{L}\p{N}]/u)?.[0] || '•').toUpperCase());

  // The next 30 days as a line with a dot for each day. Days with a renewal light up, and get a label where there is room.
  function timeline(list, from) {
    let wide = -9, narrow = -9;
    return el('div', { class: 'rail' }, Array.from({ length: 30 }, (_, n) => {
      const day = shift(from, n), here = list.filter((r) => r.date === day), style = `left:${(n / 29) * 100}%`;
      if (!here.length) return el('i', { style, title: nice(day) });
      const label = n - wide >= 4, small = n - narrow >= 9;
      if (label) wide = n; if (small) narrow = n;
      const names = here.map((r) => `${r.sub.name} ${usd(r.sub.amount)}`).join(', ');
      return el('button', { type: 'button', style, title: `${nice(day)}: ${names}`, 'aria-label': `${upper(inDays(n))}, ${nice(day)}: ${names}`, onclick: () => (here.length === 1 ? form(here[0].sub) : go('subs')) },
        (label || small) && el('span', { class: label && small ? '' : label ? 'roomy' : 'tightonly' }, `${upper(inDays(n))}${here.length > 1 ? ` (${here.length})` : ''}`));
    }));
  }
  function panel() {
    const s = getState(), day = today(), list = renewing(s, day, shift(day, 29)), t = subTotals(s), found = findRecurring(s).length;
    const on = s.subs.filter((x) => x.on).map((x) => ({ x, left: daysTo(day, nextRenewal(x, day)) })).sort((a, b) => a.left - b.left || a.x.name.localeCompare(b.x.name)), show = on.length > 4 ? on.slice(0, 3) : on;
    const extra = (title, text, d, onclick) => el('button', { type: 'button', class: 'scard', onclick }, el('span', { class: 'slogo' }, icon(d)), el('span', { class: 'sabout' }, el('b', {}, title), el('span', { class: 'muted' }, text)), icon('m9 6 6 6-6 6'));
    return el('section', { class: 'panel subsad', 'aria-label': 'Subscriptions', onclick: (e) => { if (!e.target.closest('button, a, input')) go('subs'); } },
      el('div', { class: 'shead' }, art(), el('div', { class: 'sname' }, el('h2', {}, 'Subscriptions'), el('span', { class: 'spaced' }, 'Upcoming renewals & billing')),
        el('div', { class: 'stotal' }, el('div', {}, el('b', {}, usd(t.all)), ' / month'), el('span', { class: 'spaced' }, 'Total subscriptions'), t.business > 0 && t.personal > 0 && el('small', {}, `${usd(t.business)} business, ${usd(t.personal)} personal`)),
        el('button', { type: 'button', class: 'ico scal', onclick: () => go('subs') }, icon(CAL), 'Open subscriptions')),
      el('div', { class: 'scards' }, show.map(({ x, left }, n) => el('button', { type: 'button', class: `scard${n ? '' : ' next'}`, title: `Edit ${x.name}`, onclick: () => form(x) }, logo(x), el('span', { class: 'sabout' }, el('b', {}, x.name), el('span', {}, usd(x.amount)), pill(left)))),
        on.length > 4 ? extra(`+${on.length - 3} more`, 'View all subscriptions', STACK, () => go('subs')) : on.length < 4 && extra(on.length ? 'Add another' : 'Add a subscription', 'Get reminded 10 and 5 days before', 'M12 5v14M5 12h14', () => form()),
        !on.length && extra('Find in bank statements', 'You say which are for the business', 'M6 3h9l4 4v14H6ZM9 12h7M9 16h7', find)),
      el('div', { class: 'row snext' }, el('h3', { class: 'grow' }, 'Next 30 days'), el('span', { class: 'muted' }, list.length ? `${plural(new Set(list.map((r) => r.sub.id)).size, 'subscription')} • ${usd(list.reduce((n, r) => n + r.sub.amount, 0))} total` : 'Nothing renews')),
      timeline(list, day),
      found > 0 && on.length > 0 && el('div', { class: 'foot close' }, el('span', { class: 'grow' }, `${plural(found, 'recurring purchase')} found. Which are for the business?`), button('Choose', () => ask(), 'primary')));
  }
  function calendar() {
    const first = `${month}-01`, start = shift(first, -new Date(`${first}T00:00:00Z`).getUTCDay()), now = today();
    const last = shift(`${shift(first, 31).slice(0, 7)}-01`, -1), cells = Math.ceil((daysTo(start, last) + 1) / 7) * 7, list = renewing(getState(), start, shift(start, cells - 1));
    const move = (n) => { month = shift(n > 0 ? last : first, n).slice(0, 7); go('subs', true); };
    const total = list.filter((r) => r.date.startsWith(month)).reduce((n, r) => n + r.sub.amount, 0);
    return [el('div', { class: 'row', style: 'margin:24px 0 10px' }, el('h2', { style: 'margin:0' }, nice(first, { day: undefined, month: 'long', year: 'numeric' })), el('span', { class: 'muted grow' }, `${usd(total)} renews this month`), month !== now.slice(0, 7) && button('Today', () => { month = now.slice(0, 7); go('subs', true); }, 'plain'), el('button', { type: 'button', 'aria-label': 'Previous month', onclick: () => move(-1) }, icon('m15 6-6 6 6 6')), el('button', { type: 'button', 'aria-label': 'Next month', onclick: () => move(1) }, icon('m9 6 6 6-6 6'))),
      el('div', { class: 'cal' }, ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => el('b', {}, d)), Array.from({ length: cells }, (_, n) => {
        const day = shift(start, n);
        return el('div', { class: `day${day.startsWith(month) ? '' : ' off'}${day === now ? ' now' : ''}` }, el('span', {}, String(Number(day.slice(8)))), list.filter((r) => r.date === day).map((r) => el('button', { type: 'button', class: kind(r.sub), title: `${r.sub.name}, ${usd(r.sub.amount)}, ${kind(r.sub)}`, onclick: () => form(r.sub) }, `${r.sub.name} ${usd(r.sub.amount)}`)));
      })),
      el('div', { class: 'legend' }, [['Business', 'var(--accent)'], ['Personal', 'var(--gray)']].map(([l, c]) => el('span', { class: 'key' }, el('i', { style: `background:${c}` }), l)))];
  }

  function view() {
    const s = getState(), t = subTotals(s), now = today(), on = s.subs.filter((x) => x.on).map((x) => ({ x, date: nextRenewal(x, now) })).sort((a, b) => a.date.localeCompare(b.date)), off = s.subs.filter((x) => !x.on);
    const tile = (l, v) => el('div', {}, el('span', { class: 'muted' }, l), el('b', {}, v));
    const row = ({ x, date }) => el('div', { class: 'need' }, el('div', { class: 'grow' }, el('b', {}, x.name), el('div', { class: 'muted' }, `${x.business ? 'Business' : 'Personal'} · ${EVERY[x.every]}${x.count ? ' · Added to expenses' : ''}`)), el('div', {}, usd(x.amount)), date && el('span', { class: daysTo(now, date) <= 5 ? 'state warn' : 'muted' }, `${nice(date)}, ${inDays(daysTo(now, date))}`), x.url && link('Manage', x.url), button('Edit', () => form(x)));
    return [
      el('div', { class: 'top' }, el('div', { class: 'heading' }, el('h1', {}, 'Subscriptions'), el('p', { class: 'muted' }, 'What renews, when, and what it costs')), button('Find in bank statements', find), button('Add subscription', () => form(), 'primary')),
      due(), foundRow(),
      el('div', { class: 'stats' }, tile('Business a month', usd(t.business)), tile('Personal a month', usd(t.personal)), tile('Business a year', usd(Math.round(t.business * 1200) / 100)), tile('Next renewal', on[0] ? nice(on[0].date) : '–')),
      ...calendar(),
      el('h2', {}, 'All subscriptions'),
      on.length ? el('div', { class: 'sales' }, on.map(row)) : el('div', { class: 'panel empty' }, 'None yet. Add one, or let Flow State look through a bank statement.'),
      on.length > 0 && el('p', { class: 'muted' }, 'You’re reminded 10 and 5 days before each renewal. Weekly ones are only on the calendar.'),
      off.length > 0 && el('details', { style: 'margin-top:12px' }, el('summary', {}, `Cancelled (${off.length})`), el('div', { class: 'sales', style: 'margin-top:10px' }, off.map((x) => row({ x })))),
      s.notSubs.length > 0 && button(`Ask again about ${plural(s.notSubs.length, 'purchase')} I said wasn’t a subscription`, () => act('askAgain', {}, 'They’ll be asked again.'), 'plain'),
    ];
  }

  // ---------- Reminders ----------

  const line = (r) => `${usd(r.sub.amount)} on ${nice(r.date, { weekday: 'long' })}`;
  const cancelled = (r) => button('I cancelled it', () => act('endSub', { id: r.sub.id, on: false }, 'Moved to Cancelled. No more reminders.'), 'plain');
  const due = () => reminders(getState()).map((r) => el('div', { class: 'due' }, icon(BELL), el('div', { class: 'grow' }, el('b', {}, `${r.sub.name} renews ${inDays(r.left)}`), el('div', { class: 'muted' }, line(r))), r.sub.url && link('Manage', r.sub.url), cancelled(r), button('Got it', () => act('seenReminders', { ids: [r.sub.id] }))));
  // Opens once for each reminder. Closing it with the X leaves the reminder on the Dashboard.
  function popup() {
    const list = reminders(getState()).filter((r) => !shown.has(r.sub.id + r.mark));
    if (!list.length || document.getElementById('dialog').open) return;
    for (const r of list) shown.add(r.sub.id + r.mark);
    modal(list.length === 1 ? `${list[0].sub.name} renews ${inDays(list[0].left)}` : `${list.length} subscriptions renew soon`,
      list.map((r) => { const box = el('div', { class: 'ask row' }, icon(BELL), el('div', { class: 'grow' }, el('b', {}, `${r.sub.name} ${inDays(r.left)}`), el('div', { class: 'muted' }, line(r))), r.sub.url && link('Manage', r.sub.url), button('I cancelled it', async () => { if (await act('endSub', { id: r.sub.id, on: false }, 'Moved to Cancelled. No more reminders.')) { box.remove(); if (!document.querySelector('#dialog .ask')) closeModal(); } }, 'plain')); return box; }),
      el('div', { class: 'foot' }, button('Got it', async () => { if (await act('seenReminders', { ids: list.map((r) => r.sub.id) })) closeModal(); }, 'primary'), button('Open calendar', () => { closeModal(); go('subs'); })));
  }

  return { view, panel, due, popup, ask };
}
