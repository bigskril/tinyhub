import { MARKETS, MARKET_IDS } from './lib/markets.js';
import { openCount } from './lib/core.js';
import * as cat from './lib/catalog.js';
import { itemsFromCsv, itemsToCsv, BULK, rowsFromPaste } from './lib/csv.js';
import { addFile, editPhoto, toBase64, deletePhoto, allPhotoIds, fullId } from './lib/photos.js';
import { makeBackup, readBackup } from './lib/backup.js';
import { needPhotos } from './lib/nifty-sync.js';
import { account, cleanPair } from './lib/cloud.js';
import { AIS, canJoin, chosenAi, creditsLeft, noAi, SHARED_AI, tinyTokens, viaAi, writeListing, assist } from './lib/ai.js';
import { makeLock, opens } from './lib/lock.js';
import { canSignIn, webAnswer, label as mailLabel } from './lib/gmail.js';
import { SENDERS } from './lib/sale-words.js';
import { reportLine, mailWorks } from './lib/quiet.js';
import { STORES } from './lib/store.js';
import { secrets } from './lib/ebay.js';
import { canDevelop, checkAdmin } from './lib/owner.js';
import { readReceipt, sameAs, supplies, SUPPLY } from './lib/receipts.js';
import { GROUPS, SPENDING, LEFT_OUT, readStatement, joinStatements, statementTotals, reviewStatements, planBooks, mustAsk } from './lib/statements.js';
import { postsNeedingYou, upgradePosts, posted, finished } from './lib/social.js';
import { socialPage } from './social.js';
import { bulkPage, bulkPhotos } from './bulk.js';
import { subsPage } from './subs.js';
import { finderPage } from './finder.js';
import { toSvg, workroom, spark } from './lib/scene.js';
import { valuePage, pricer } from './value.js';
import { STEPS, CARRIERS, toShip, onTheWay, trackUrl, untracked, undelivered, orderPage, askQr, noLabel } from './lib/shipping.js';
import { listPhotos, estimate, COUNTS } from './lib/finder.js';
import { cleanUrl, keysFor, makeCode, newKey, readCode } from './lib/cloud.js';
import { STATES, TELLS, byPlace } from './lib/places.js';
import { USES, monthOf, readLog, startLog } from './lib/usage.js';
import { catList, sharedForm, siteForms } from './sites.js';
import { MODES, SCHEMES, LAYOUTS, applyLook, shownMode, watchPc } from './lib/look.js';
import { lineChart, columnChart, splitBar, bars } from './lib/chart.js';
import { send, el, button, link, field, select, check, usd, ago, photo, download, icon, segments, toCheck, catchUp } from './lib/ui.js';

const $ = (id) => document.getElementById(id);
const ICONS = {
  look: 'M12 3a9 9 0 1 0 0 18c1.500 0 2-1 2-2s-1-1.500-1-2.500 1-1.500 2-1.500h2a4 4 0 0 0 4-4c0-4.500-4-8-9-8ZM7.500 12h.01M10 7.500h.01M15 7.500h.01', sync: 'M20 11a8 8 0 0 0-14-4L3 10M3 5v5h5M4 13a8 8 0 0 0 14 4l3-3M21 19v-5h-5',
  developer: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3',
  account: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21c0-4 3.500-6 8-6s8 2 8 6',
  finder: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM16 16l5 5',
  sales: 'M3 12V4h8l10 10-8 8ZM7.500 8h.01', inventory: 'm3 7 9-4 9 4v10l-9 4-9-4ZM3 7l9 4 9-4M12 11v10', todo: 'm12 3 9 5-9 5-9-5ZM3 12.500l9 5 9-5M3 17l9 5 9-5',
  home: 'm3 11 9-8 9 8v9a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z', insights: 'M5 20v-9M12 20V4M19 20v-6',
  social: 'm22 2-7 20-4-9-9-4ZM22 2 11 13', auto: 'M13 2 4 14h7l-1 8 9-12h-7Z', money: 'M12 2v20M17 7c-.800-1.700-2.600-2.500-5-2.500-3 0-5 1.300-5 3.600 0 5.400 10 2.400 10 7.800 0 2.300-2 3.600-5 3.600-2.600 0-4.600-.900-5.400-2.700', assistant: 'm12 3 2 7 7 2-7 2-2 7-2-7-7-2 7-2Z', settings: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.500v5M8 14.500v5',
};
let state = cat.upgrade();
let busy = false, niftyBusy = false;
let tab = 'home';
const name = (mp) => MARKETS[mp]?.name || 'In person';
const social = socialPage({ act, toast, modal, closeModal: () => closeModal(), leaveModal: () => leaveModal(), setGuard: (f) => { guard = f; }, slow: (...a) => slow(...a), getState: () => state, go: (id) => go(id) });
const bulk = bulkPage({ act, toast, modal, closeModal: () => closeModal(), slow: (...a) => slow(...a), getState: () => state, go: (id) => go(id), refresh: () => refresh(), openSetting: (id) => openSetting(id), spreadsheet: () => manyDialog(),
  ebayOn: () => WEB || !!keys.ebayRefresh, saved: (ids, to) => { showDrafts(); if (to) listDialog(ids, [...new Set([...to.values()].flat())], to); } });

const subs = subsPage({ act, toast, modal, closeModal: () => closeModal(), getState: () => state, statement: (mode) => statementDialog(mode), go: (id, stay) => { const y = scrollY; go(id); if (stay) scrollTo(0, y); } });

const finder = finderPage({ act, toast, modal, closeModal: () => closeModal(), slow: (...a) => slow(...a), getState: () => state, setGuard: (f) => { guard = f; }, show: (id) => { finderTab = id; go('finder'); }, openSetting: (id) => openSetting(id),
  redraw: async () => { await refresh(); if (tab === 'finder') { const y = scrollY; render(); scrollTo(0, y); } } });

const PHONE = !!globalThis.PHONE, WEB = !!globalThis.WEB; // the phone look, and the web app, where nothing can open marketplace pages
const TEST_SITE = WEB && location.hostname === 'test.tinyhub.us', TESTER = TEST_SITE && localStorage.tester === '1'; // TESTER: looking around with made-up items and no account
let finderTab = PHONE ? 'start' : 'value';
const value = valuePage({ act, toast, modal, closeModal: () => closeModal(), getState: () => state, openSetting: (id) => openSetting(id), addItem: (start) => (PHONE ? phone.startWrite(start) : editor(null, start)),
  redraw: async () => { await refresh(); if (tab === 'finder' && finderTab === 'value') { const y = scrollY; render(); scrollTo(0, y); } } });
const phone = PHONE && (await import('./phone.js')).phonePages({ canDev: () => canDevelop(keys), icons: ICONS, toast, modal, closeModal: () => closeModal(), getState: () => state, go: (id) => go(id), openSetting: (id) => openSetting(id), addItem: (start) => editor(null, start),
  openFinder: (id) => { finderTab = id; go('finder'); }, redraw: () => { if (tab === 'write') render(); } });
const quick = PHONE && (await import('./quick.js')).quickPage({ toast, getState: () => state, showDrafts: () => showDrafts(), redraw: () => { if (tab === 'quick') { const y = scrollY; render(); scrollTo(0, y); } },
  openItem: async (id) => { await refresh(); editor(cat.findItem(state, id)); }, list: async (ids) => { await refresh(); listDialog(ids, state.settings.listing.sites.length ? state.settings.listing.sites : undefined); } });
const finderPart = (tabs) => (finderTab === 'value' ? value.view(tabs) : finderTab === 'lists' ? finder.lists(tabs) : finder.view(tabs));
const viewFinder = () => (PHONE ? (finderTab === 'start' ? phone.start() : [phone.back(), ...finderPart()]) : finderPart(finderTabs()));
const FINDER = [['value', 'Identify & Value', 'M4 8h3l2-3h6l2 3h3v11H4ZM12 10a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7Z'], ['brands', 'Trending Brands', 'm3 17 6-6 4 4 8-8M15 7h6v6'], ['lists', 'Sourcing Lists', 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01']];
const finderTabs = () => el('div', { id: 'finder-tabs' }, segments('Inventory Finder', FINDER.map(([k, l, d]) => [k, [icon(d), l]]), finderTab, (k) => { finderTab = k; render(); document.querySelector('#finder-tabs [aria-pressed=true]')?.focus(); }));

// ---------- Easy mode (Settings > Appearance) ----------

const easy = () => state.settings.look.easy;
const EASY_TABS = ['home', 'sales', 'todo', 'inventory', 'finder'];
let moreOpen = null; // null: open only on one of its pages
// What the easy pages put behind a button. Everywhere else it shows as usual.
const tucked = (id, title, ...parts) => (!easy() ? parts : [el('details', { class: 'panel setting', open: !!openGroups.get(id), ontoggle: (e) => openGroups.set(id, e.target.open) }, el('summary', {}, el('h3', {}, title), icon('m9 6 6 6-6 6')), el('div', {}, ...parts))]);

let toastTimer;
function toast(text, bad) {
  $('toast').textContent = text; $('toast').className = bad ? 'bad' : ''; $('toast').hidden = false;
  if ($('toast').matches(':popover-open')) $('toast').hidePopover();
  $('toast').showPopover(); // in front of any open pop-up
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, (bad ? 9000 : 4500) * (state && easy() ? 3 : 1));
}
async function act(type, data, done) {
  try { const r = await send(type, data); if (done) toast(typeof done === 'function' ? done(r) : done); return r ?? true; }
  catch (e) { toast(e.message, true); return null; }
}
// Runs slow work with the button showing progress.
const slow = (label, during, fn, cls) => button(label, async (e) => {
  const b = e.currentTarget, was = [...b.childNodes]; b.disabled = true; b.textContent = during;
  try { await fn(); } catch (err) { toast(err.message, true); } finally { b.disabled = false; b.replaceChildren(...was); }
}, cls);

let guard = null; // asks before typed work in a pop-up is thrown away
function modal(title, ...body) {
  const d = $('dialog'), head = el('h1', { tabIndex: -1 }, title);
  guard = null; d.className = '';
  d.replaceChildren(el('div', { class: 'modalhead' }, head, el('button', { type: 'button', 'aria-label': 'Close', title: 'Close', onclick: leaveModal }, icon('M6 6l12 12M18 6 6 18'))), ...body.flat(3).filter(Boolean));
  d.scrollTop = 0;
  if (d.open) return;
  d.showModal();
  // Start in the first box to fill in, not on the X. On a phone that would bring up the keyboard.
  ((!PHONE && [...d.querySelectorAll('input, select, textarea')].find((x) => x.offsetParent)) || head).focus({ preventScroll: true });
}
const closeModal = () => { guard = null; $('dialog').close(); };
const leaveModal = () => { if (!guard || guard()) closeModal(); };
$('dialog').addEventListener('cancel', (e) => { if (guard && !guard()) e.preventDefault(); });

// ---------- Dashboard ----------

let period = '30';
const periodDates = ['', ''];
const whole = (n) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: n % 1 ? 2 : 0 });
const checkSales = () => !WEB && el('button', { type: 'button', class: 'primary', disabled: busy, onclick: () => act('checkNow', {}, 'Checking your marketplaces. This can take a minute.') }, busy ? 'Checking…' : 'Check sales');
const tiles = (list) => el('div', { class: `stats${list.length === 3 ? ' three' : ''}` }, list.map(([label, value, now, before, mark, trend]) => {
  const change = before > 0 && now != null ? Math.round(((now - before) / before) * 100) : null;
  return el('div', {}, mark && el('span', { class: 'mark' }, icon(mark)), el('span', { class: 'muted' }, label), el('b', {}, String(value)), change != null && el('span', { class: `change ${change < 0 ? 'down' : change ? 'up' : ''}`, title: 'Compared with the same length of time before' }, `${change < 0 ? '↓' : change ? '↑' : ''} ${Math.abs(change)}%`), trend && spark(trend));
}));
const titled = (d, text) => el('h2', { class: 'grow' }, icon(d), text); // the picture shows only on the PC Dashboard
function revenueChart() {
  const edges = cat.periodEdges(period, Date.now(), periodDates), size = cat.periodSize(period, edges);
  const label = (t) => new Date(t).toLocaleDateString('en-US', size ? { month: 'short', day: 'numeric' } : { month: 'short', year: edges.length > 13 ? '2-digit' : undefined });
  return lineChart(cat.revenueByEdge(state, edges).map((value, i) => ({ label: label(edges[i]), full: size === 7 ? `Week from ${label(edges[i])}` : label(edges[i]), value })), { title: `Revenue ${size === 7 ? 'by week' : size ? 'by day' : 'by month'}`, show: usd, short: whole });
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
function attention() {
  const c = needs(), s = state.settings;
  return [
    c.sales > 0 && [`${plural(c.sales, 'sale')} to finish or confirm`, 'Open sales', 'sales'],
    c.todo > 0 && [`${plural(c.todo, 'listing job')} ${c.todo === 1 ? 'needs' : 'need'} you`, 'Open listings', 'todo'],
    c.social > 0 && [`${plural(c.social, 'social post')} ${c.social === 1 ? 'needs' : 'need'} you`, 'Open social', 'social'],
    ...[['Nifty', state.nifty, 'nifty'], ['Gmail', state.mail, 'gmail']].map(([n, x, id]) => x.on && x.status !== 'ok' && x.detail && [`${n}: ${x.detail}`, 'Open settings', 'settings', id]),
    synced.error && !synced.offline && [`Phone and PC sync: ${synced.error}`, 'Open settings', 'settings', 'sync'],
    s.paused && ['Automations are paused', 'Open automations', 'auto'],
    !WEB && !s.paused && !slowWatch() && !fastWatch() && ['Nothing is watching for sales', 'Turn on', 'settings', 'checks'],
  ].filter(Boolean);
}

const GOAL_ICONS = { profit: ICONS.money, sales: ICONS.sales, listings: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01', sellThrough: 'm3 17 6-6 4 4 8-8M15 7h6v6' };
const goalText = (kind, n) => (kind === 'profit' ? whole(n) : kind === 'sellThrough' ? `${n}%` : n.toLocaleString('en-US'));
function goalsSection() {
  const card = (g) => {
    const p = cat.goalProgress(state, g), done = !p.left, days = plural(p.days, 'day');
    const daily = p.left / p.days, pace = { profit: `About ${usd(daily)} a day gets you there.`, sales: `About ${Math.ceil(daily * 10) / 10} a day gets you there.`, listings: `About ${Math.ceil(daily * 10) / 10} a day gets you there.` }[g.kind];
    const togo = g.kind === 'sellThrough' ? plural(p.left, 'point') : goalText(g.kind, p.left);
    return el('div', { class: `goal${done ? ' done' : ''}` },
      el('div', { class: 'row' }, el('span', { class: 'muted grow' }, `${cat.GOALS[g.kind][0]} this ${g.every}`), button('Edit', () => goalDialog(g), 'plain tight')),
      el('div', {}, el('b', {}, goalText(g.kind, p.value)), el('span', { class: 'muted' }, ` of ${goalText(g.kind, g.target)}`)),
      el('div', { class: 'meter', role: 'progressbar', 'aria-label': `${cat.GOALS[g.kind][0]} this ${g.every}`, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.floor(p.share * 100) }, el('i', { style: `width:${p.share * 100}%` })),
      el('span', { class: done ? 'good' : 'muted' }, done ? 'Goal reached' : `${togo} to go, ${days} left. ${(p.days > 1 && pace) || ''}`),
      p.unpriced > 0 && el('div', { class: 'muted' }, `${plural(p.unpriced, 'sale')} with no price ${p.unpriced === 1 ? 'isn’t' : 'aren’t'} counted.`));
  };
  return [el('div', { class: 'row' }, titled('M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 12h.01', 'Goals'), state.goals.length > 0 && button('Add a goal', () => goalDialog(), 'plain')),
    state.goals.length ? el('div', { class: 'goals' }, state.goals.map(card)) : el('div', { class: 'panel row' }, el('span', { class: 'muted grow' }, 'Pick a number to aim for, like $1,500 profit a month.'), button('Add a goal', () => goalDialog(), 'primary'))];
}
function goalDialog(g) {
  const target = el('input', { name: 'target', type: 'number', required: true, value: g?.target ?? '', 'aria-label': 'Target' }), before = el('span', {}), after = el('span', {});
  const show = () => {
    const { kind, every } = Object.fromEntries(new FormData(f));
    before.textContent = kind === 'profit' ? '$' : ''; before.hidden = kind !== 'profit';
    after.textContent = `${{ profit: '', sales: 'items ', listings: 'listings ', sellThrough: '% ' }[kind]}a ${every}`;
    Object.assign(target, kind === 'profit' ? { min: 0.01, step: 0.01, max: '' } : { min: 1, step: 1, max: kind === 'sellThrough' ? 100 : '' });
  };
  const f = el('form', { onchange: show, onsubmit: async (e) => {
    e.preventDefault();
    if (await act('saveGoal', { goal: { ...Object.fromEntries(new FormData(f)), id: g?.id } }, g ? 'Goal saved.' : 'Goal added.')) closeModal();
  } },
  el('fieldset', {}, el('legend', {}, 'What do you want to track?'), el('div', { class: 'choices' }, Object.entries(cat.GOALS).map(([k, [l, hint]]) => el('label', { class: 'choice' }, el('input', { type: 'radio', name: 'kind', value: k, checked: k === (g?.kind || 'profit') }), icon(GOAL_ICONS[k]), el('span', {}, el('b', {}, l), el('span', { class: 'muted' }, hint)))))),
  el('fieldset', {}, el('legend', {}, 'How often?'), el('div', { class: 'spans' }, Object.entries(cat.GOAL_SPANS).map(([k, l]) => el('label', {}, el('input', { type: 'radio', name: 'every', value: k, checked: k === (g?.every || 'month') }), l)))),
  el('fieldset', {}, el('legend', {}, 'Target'), el('div', { class: 'amount' }, before, target, after)),
  el('div', { class: 'foot' }, el('button', { class: 'primary' }, g ? 'Save goal' : 'Add goal'), button('Cancel', closeModal), g && button('Delete', async () => { if (await act('deleteGoal', { id: g.id }, 'Goal deleted.')) closeModal(); }, 'danger push')));
  modal(g ? 'Edit goal' : 'Add a goal', f);
  show(); target.focus();
}

/** Orders to send come first on the Dashboard. */
function shipFirst() {
  const todo = toShip(state), all = () => go('ship');
  return todo.length ? [el('div', { class: 'row shipfirst' }, titled(ICONS.inventory, `Orders to ship (${todo.length})`), button(todo.length > 3 ? `See all ${todo.length}` : 'Open To ship', all, 'plain')), el('div', { class: 'sales parcels' }, todo.slice(0, 3).map((s) => parcel(s)))] : [];
}

function viewHome() {
  const edges = cat.periodEdges(period, Date.now(), periodDates), from = edges[0], to = edges.at(-1);
  const r = cat.report(state, from, to), was = cat.reportBefore(state, from, to);
  const hour = new Date().getHours(), todo = attention(), { me } = state.settings, who = me.name.split(' ')[0] || me.shop;
  const range = periodPicker(Object.entries(cat.PERIODS).map(([k, [l]]) => [k, l]), period, periodDates, (v) => { period = v; });
  const recent = state.sales.filter((x) => ['open', 'review', 'done'].includes(x.state)).sort((a, b) => b.foundAt - a.foundAt).slice(0, 5);
  const today = (PHONE || easy()) && cat.report(state, new Date().setHours(0, 0, 0, 0), Date.now() + 1);
  const plain = PHONE || easy(), each = plain ? [] : edges.slice(1).map((e, i) => cat.report(state, edges[i], e));
  const needsYou = [titled('M6 17V11a6 6 0 0 1 12 0v6l2 2H4ZM10 22h4', 'Needs you'),
    todo.length ? el('div', { class: 'sales' }, todo.map(([text, label, to, part]) => el('div', { class: 'need' }, el('span', { class: 'grow' }, text), button(label, () => { if (to === 'social') social.show('waiting'); if (part) openSetting(part); else go(to); })))) : el('div', { class: 'panel' }, el('span', { class: 'state good' }, 'Nothing needs you right now.'))];
  const hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening', about = el('p', { class: 'muted' }, `Here’s how ${me.shop || 'your business'} is doing.`);
  const page = [
    plain ? el('div', { class: 'top' }, el('div', { class: 'heading' }, el('h1', {}, `${hello}${who && `, ${who}`}!`), about), checkSales())
      : el('div', { class: 'top workbanner' }, el('div', { class: 'heading' }, el('h1', {}, hello, who && [', ', el('em', {}, who)], '!'), about, el('div', { class: 'row' }, range, checkSales())), workroom({ bars: cat.revenueByEdge(state, cat.periodEdges('30')).slice(-14), orders: toShip(state).length, hour })),
    moving(),
    ...shipFirst(),
    subs.due(),
    ...(PHONE || easy() ? [tiles([['Sold today', today.sales], ['Revenue today', usd(today.revenue)], ['To ship', toShip(state).length]]), ...needsYou, !easy() && el('div', { class: 'row' }, el('h2', { class: 'grow' }, 'How you’re doing'), range)] : []),
    canJoin(keys) && el('div', { class: 'panel' }, el('h3', {}, 'Create your account'), el('p', { class: 'muted' }, 'It turns on AI and keeps your phone and PC the same.'), el('div', { class: 'foot' }, button('Create account', () => go('account'), 'primary'))),
    !state.items.length && el('div', { class: 'panel' }, el('h3', {}, 'Start with your items'), WEB ? !PHONE ? [el('p', { class: 'muted' }, 'To connect your stores, add the Flow State extension to this browser, then sign in there too. Here you can add items yourself, value finds and see your numbers.'), el('div', { class: 'foot' }, button('Get the extension', getExtension, 'primary'))] : syncOn() ? el('p', { class: 'muted' }, 'Items you add here or on your PC show up on both.') : [el('p', { class: 'muted' }, 'Turn on Phone and PC sync to bring them over from your PC.'), button('Open sync', () => openSetting('sync'), 'primary')] : [el('p', { class: 'muted' }, 'Connect a store and Flow State reads what you have for sale. You can also connect Nifty, or import a CSV.'), el('div', { class: 'foot' }, button('Connect a store', () => go('account'), 'primary'), button('Connect Nifty', () => openSetting('nifty')), button('Go to Inventory', () => go('inventory')))]),
    ...tucked('homemore', 'More numbers', easy() && range, tiles([['Total sales', usd(r.revenue), r.revenue, was?.revenue, ICONS.money, each.map((x) => x.revenue)], ['Items sold', r.sales, r.sales, was?.sales, ICONS.sales, each.map((x) => x.sales)], ['Profit', usd(r.profit), r.profit, was?.profit, 'm3 17 6-6 4 4 8-8M15 7h6v6', each.map((x) => x.profit)], ['Active items', state.items.filter((i) => i.status === 'active' && i.markets.length).length, null, null, ICONS.todo]]),
    gapsRow(r),
    ...goalsSection(),
    edges.length > 2 && el('div', { class: 'panel', style: 'margin-top:12px' }, el('h3', {}, 'Revenue'), r.revenue > 0 ? revenueChart() : el('p', { class: 'empty' }, 'No priced sales in this period.'))),
    ...(PHONE || easy() ? [] : needsYou),
    el('div', { class: 'row' }, titled(ICONS.sales, 'Recently sold'), recent.length > 0 && button('See all sales', () => go('sales'), 'plain')),
    recent.length ? el('div', { class: 'sales' }, recent.map(saleRow)) : el('div', { class: 'panel empty' }, 'No sales yet. New ones appear here.'),
  ];
  return plain ? page : [el('div', { class: 'dash' }, page)];
}

// ---------- Sales ----------

const opened = new Map(); // which sales you have opened or closed yourself
let showAll = false;

function saleState(s) {
  if (s.state === 'review') return ['warn', 'Confirm item'];
  if (s.kind === 'double') return s.state === 'done' ? ['good', 'Handled'] : ['bad', 'Sold twice'];
  if (s.state === 'done') return ['good', s.remaining?.length ? 'Removed' : 'Complete'];
  const jobs = state.jobs.filter((j) => j.saleId === s.id && !s.removed.includes(j.mp));
  if (jobs.some((j) => ['needs you', 'failed'].includes(j.status))) return ['bad', 'Needs you'];
  return ['wait', jobs.some((j) => ['waiting', 'running'].includes(j.status)) ? 'Removing' : 'Pending'];
}

function saleRow(s) {
  const item = cat.findItem(state, s.itemId), review = s.state === 'review', total = s.remaining?.length || 0;
  const [tone, label] = saleState(s);
  const urgent = review || (s.kind === 'double' && s.state === 'open');
  return el('details', { class: 'sale', open: opened.get(s.id) ?? urgent, ontoggle: (e) => { if (e.target.open !== (opened.get(s.id) ?? urgent)) opened.set(s.id, e.target.open); } },
    el('summary', {},
      el('div', { class: 'thumb' }, item?.d.photos[0] ? photo(item.d.photos[0]) : icon(ICONS.inventory)),
      el('div', { class: 'name' }, el('b', { title: s.title }, s.title), el('span', { class: 'muted' }, `${review ? 'Possible sale' : 'Sold'} ${s.mp ? `on ${name(s.mp)}` : 'in person'} · ${ago(s.foundAt)}`)),
      el('span', { class: 'num' }, usd(s.price)),
      el('span', { class: `state ${tone}` }, label),
      el('span', { class: 'sync' }, el('span', {}, review ? 'Choose item' : total ? `${s.removed.length} of ${total} removed` : 'Details'), icon('m9 6 6 6-6 6'))),
    saleBody(s, item));
}

/** Search your items and choose one. The list is part of the page: the browser's own suggestions do not open everywhere. */
function pickItem(items, sold) {
  let id = '';
  const label = (i) => `${i.title}${i.sku ? ` (${i.sku})` : ''}${i.status === 'sold' ? ' already marked sold' : ''}`;
  const list = el('div', { class: 'picks', role: 'group', 'aria-label': 'Matching items' });
  const input = el('input', { type: 'search', class: 'grow', autocomplete: 'off', placeholder: 'Type a title or SKU', 'aria-label': 'Which item sold?', oninput: () => { id = ''; draw(); } });
  const draw = () => {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean), hits = items.filter((i) => words.every((w) => label(i).toLowerCase().includes(w)));
    list.replaceChildren(...hits.slice(0, 30).map((i) => el('button', { type: 'button', onclick: () => { id = i.id; input.value = label(i); list.replaceChildren(); input.focus(); } },
      el('span', { class: 'thumb' }, i.d.photos[0] ? photo(i.d.photos[0]) : icon(ICONS.inventory)), el('span', {}, label(i)))),
    ...(hits.length ? [] : [el('p', { class: 'muted' }, 'No unsold item matches. Try fewer words.')]), ...(hits.length > 30 ? [el('p', { class: 'muted' }, `${hits.length - 30} more. Keep typing to narrow it down.`)] : []));
  };
  draw();
  return el('div', {}, el('div', { class: 'row' }, input, button('This one sold', () => (id ? sold(id) : toast('Pick an item from the list.', true)), 'primary')), list);
}

/** What you paid, asked where it is missing. Items made in Flow State already have it. */
function askCost(save) {
  const cost = el('input', { name: 'cost', type: 'number', min: 0, step: 0.01, required: true, placeholder: '0.00', style: 'width:110px' });
  return el('form', { class: 'row', onsubmit: (e) => { e.preventDefault(); save(Number(cost.value)); } }, el('label', { class: 'row grow' }, el('span', { class: 'grow' }, 'What did you pay for it?'), cost), el('button', { class: 'primary' }, 'Save'));
}

function saleBody(s, item) {
  const box = el('div', { class: 'body' });
  const foot = el('div', { class: 'foot' });
  const no = button('Not a sale', () => act('dismissSale', { saleId: s.id }), 'plain');
  if (s.state === 'review') {
    box.append(el('p', { class: 'muted' }, `Not certain: ${s.why}. ${s.pageText ? `The ${s.mail ? 'email' : 'page'} says: ${s.pageText}` : s.orderNo ? `Receipt number ${s.orderNo}.${state.nifty.on ? ' Flow State looks this up in Nifty and fills in the item by itself.' : ''}` : s.named ? '' : 'Open the order to see which item it was.'}`));
    if (s.named) box.append(el('p', {}, el('b', {}, 'Not in your inventory?'), ' Type what you paid and it is added there as sold.'), askCost((cost) => act('addSold', { saleId: s.id, cost }, 'Added as sold.')), el('p', { class: 'muted' }, 'If it is one of these under another name, pick it, so your other listings of it come down:'));
    if (!s.candidates.length) {
      const options = state.items.filter((i) => i.status === 'active' || (i.soldOn === s.mp && Date.now() - i.soldAt < 14 * 86400000)).sort((a, b) => b.markets.includes(s.mp) - a.markets.includes(s.mp) || a.title.localeCompare(b.title));
      box.append(pickItem(options, (id) => act('confirmSale', { saleId: s.id, itemId: id })));
    }
    for (const id of s.candidates) {
      const c = cat.findItem(state, id);
      if (c) box.append(el('div', { class: 'row' }, el('span', { class: 'grow' }, `${c.sku ? `${c.sku} · ` : ''}${c.title}`), button('This one sold', () => act('confirmSale', { saleId: s.id, itemId: id }), 'primary')));
    }
    foot.append(...[s.orderUrl && link('Open order', s.orderUrl), no].filter(Boolean)); box.append(foot); return box;
  }
  if (s.kind === 'double') box.append(el('p', { class: 'error' }, `Sold twice: on ${name(s.firstSoldOn)}, then on ${name(s.mp)}. You may need to cancel one order.`));
  if (item && item.d.cost == null) box.append(askCost((cost) => act('saveItem', { item: { id: item.id, d: { cost } } }, 'Saved.')));
  if (s.left > 0) box.append(el('p', { class: 'muted' }, `${s.left} left, so your other listings can stay up.`));
  for (const mp of s.remaining || []) {
    const job = state.jobs.find((j) => j.saleId === s.id && j.mp === mp);
    const waiting = job && ['waiting', 'running'].includes(job.status);
    box.append(el('div', { class: 'row' },
      check('', `Removed from ${name(mp)}`, s.removed.includes(mp), (e) => act('toggleRemoved', { saleId: s.id, mp, on: e.target.checked })),
      !s.removed.includes(mp) && el('span', { class: waiting ? 'muted' : 'error' }, waiting ? 'Flow State is removing it' : job?.error || ''),
      !s.removed.includes(mp) && link('Open listing', item?.links[mp]?.url || state.settings.markets[mp].listUrl)));
  }
  if (s.state === 'open') foot.append(button(s.kind === 'double' ? 'Handled' : 'All removed', async () => {
    if (s.kind === 'double') return act('finishSale', { saleId: s.id });
    for (const mp of s.remaining) if (!s.removed.includes(mp)) await act('toggleRemoved', { saleId: s.id, mp, on: true });
  }, 'primary'));
  if (s.kind === 'sale') foot.append(button(s.price == null ? 'Add price' : 'Edit amounts', () => moneyForm(s)));
  foot.append(...[s.orderUrl && link('Open order', s.orderUrl), no].filter(Boolean)); box.append(foot);
  return box;
}
function moneyForm(s) {
  const item = cat.findItem(state, s.itemId);
  const f = el('form', { onsubmit: async (e) => {
    e.preventDefault();
    const { cost, ...money } = Object.fromEntries(new FormData(f));
    if (cost && Number(cost) !== item?.d.cost && !await act('saveItem', { item: { id: item.id, d: { cost: Number(cost) } } })) return;
    if (await act('saveSaleMoney', { saleId: s.id, money }, 'Saved.')) closeModal();
  } }, el('div', { class: 'grid' }, [['price', 'Sold for'], ['fee', 'Marketplace fees'], ['shipping', 'Postage you paid'], ...(item ? [['cost', 'What you paid for the item']] : [])].map(([k, l]) =>
    field(l, el('input', { name: k, type: 'number', min: 0, step: 0.01, value: (k === 'cost' ? item.d.cost : s[k]) ?? '' })))),
  el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Save'), button('Cancel', closeModal)));
  modal('Sale amounts', el('p', { class: 'muted' }, s.title), f);
}

const CHECK = { ok: 'Working', none: 'No items recognized', signin: 'Sign in needed', blocked: 'Paused: human check', moved: 'Page moved', empty: 'Blank page', error: 'Check failed' };
function checkDetails() {
  const lines = MARKET_IDS.filter((mp) => state.checks[mp]?.seen).map((mp) => {
    const { status, seen: v } = state.checks[mp];
    return [`${name(mp)}: ${CHECK[status]}`, `  Asked for: ${state.settings.markets[mp].soldUrl}`, `  Landed on: ${v.landed}`,
      `  Page text: ${v.textLength} characters, ${v.rows} blocks`, `  Blocks with a price: ${v.prices}, with a listing link: ${v.listings}`, `  Sales found: ${v.orders ?? 0}, not matched: ${v.unmatched ?? 0}, longest text beside a price: ${v.longest ?? 0}`, `  Links: ${v.links.join(', ') || 'none'}`].join('\n');
  });
  report('Check details', 'Counts and link shapes only. An address may include your own username, so read it before sharing.', lines);
}
/** Tries reading every sold page without showing it, and says what came back. */
async function quietTest() {
  const all = await send('quietTest');
  report('Quiet check test', 'Nothing was booked or changed. Counts and address shapes only, without names, titles or sign-ins. Copy this and paste it to Claude.', all.map((r) => [name(r.mp), r.page ? `  Page: ${reportLine(r.page)}` : '', ...r.data.slice(0, 8).map((d) => `  Data: ${reportLine(d)}`), r.ready ? '  Ready: turn it on under Frequent checks.' : '  Not ready: no list with only sold items was found.', r.why && `  Stopped: ${r.why}`].filter(Boolean).join('\n')));
}
const STOPPED = { signin: 'Signed out. Sign in to it in this browser, then turn this on again.', blocked: 'The shop refused, so checks stopped. Open its site yourself first, then turn this on again.', changed: 'The sold page changed, so checks stopped. Press Test quiet checks again.', empty: 'The page came back blank, so checks stopped. Press Test quiet checks again.', moved: 'The sold page moved, so checks stopped. Press Test quiet checks again.' };
/** Says what could go wrong before anything is switched on. */
function askRisk(title, points, label, fn) {
  const go = slow(label, 'One moment…', async () => { await fn(); closeModal(); toast('Done.'); render(); }, 'primary');
  modal(title, el('ul', {}, points.map((p) => el('li', {}, p))), el('div', { class: 'foot' }, go, button('Cancel', closeModal)));
}
function quietRow([mp, w]) {
  const shop = name(mp), set = (data) => act('quietSet', { mp, ...data }, 'Done.');
  const turnOn = () => askRisk(`Check ${shop} often?`, [`Flow State reads your ${shop} sold list with this browser’s own sign-in, while the browser is open: every 3 minutes, or every 15 once your sale emails from ${shop} are arriving. No tab opens.`,
    `${shop} may not allow automated reading. It could limit or close your account. That risk is yours.`, 'If the shop refuses or asks for a human check, Flow State stops and tells you. You can turn this off at any time.'], 'I accept the risk, turn on', () => send('quietSet', { mp, on: true }));
  const connect = () => askRisk(`Check ${shop} with your PC off?`, [`Your ${shop} sign-in is copied to the Flow State server and kept there locked. Your password is not. Whoever holds a sign-in can act as you on ${shop}, so only do this if you trust the person who runs this server.`,
    `The server only reads your sold list, about every 5 minutes, and only while this browser isn’t doing it. It also keeps the titles of your ${shop} listings, to name what sold.`, `${shop} may not allow this, and will see visits from a new place. It could sign you out, or limit or close your account. That risk is yours.`,
    'You get a phone alert for each sale. Items come down from other shops when your PC is on. Turning this off deletes the sign-in from the server.'], 'I accept the risk, connect', async () => {
    if (!await chrome.permissions.request({ permissions: ['cookies'] })) throw new Error('The browser needs your OK to share that sign-in. Nothing was sent.');
    await send('quietSet', { mp, server: true });
  });
  return el('tr', {}, el('td', {}, shop), el('td', {}, el('span', { class: `state ${!w.on ? 'off' : w.status ? 'bad' : 'good'}` }, !w.on ? 'Ready' : w.status ? 'Stopped' : 'Watching')),
    el('td', { class: 'muted' }, !w.on ? 'Tested. Turn it on to look for sales every 3 minutes.' : STOPPED[w.status] || `${w.ok ? `Last look ${ago(w.ok)}` : 'First look coming up'}. ${mailWorks(state, mp) ? 'Emails are watched every 30 seconds, so the shop is visited every 15 minutes.' : `Looks every 3 minutes.${state.mail.on ? '' : ' Connect Gmail in Settings to visit it less.'}`}${w.server ? ' With your PC off, the server takes over.' : ''}`),
    el('td', {}, el('div', { class: 'foot' }, !w.on || w.status ? button('Turn on', turnOn) : null, w.on && !w.status && !w.server && ['poshmark', 'mercari'].includes(mp) && button('Connect for PC off', connect), w.server && button('Stop PC-off checks', () => set({ server: false })), w.on && button('Turn off', () => set({ on: false })))));
}
function report(title, note, lines) {
  const box = el('textarea', { readOnly: true, value: lines.join('\n\n'), style: 'min-height:340px;font-family:ui-monospace,Consolas,monospace;font-size:13px', 'aria-label': title });
  modal(title, el('p', { class: 'muted' }, note), box,
    el('div', { class: 'foot' }, button('Copy', async () => { try { await navigator.clipboard.writeText(box.value); toast('Copied.'); } catch { box.select(); toast('Press Ctrl+C to copy.'); } }, 'primary'), button('Close', closeModal)));
}

// ---------- Nifty ----------

const syncText = (r) => `Nifty synced: ${r.added} added, ${r.updated} updated${r.sold ? `, ${r.sold} sold` : ''}.`;
const niftySync = () => act('niftySync', {}, syncText);
function niftyLine() {
  const n = state.nifty;
  if (n.status === 'signin' || n.status === 'error') return `Nifty: ${n.detail}`;
  const photos = needPhotos(state).length, bad = state.items.filter((i) => i.nifty?.photoBad).length;
  const links = state.items.filter((i) => i.nifty && i.status === 'active' && i.markets.length && i.nifty.got !== i.nifty.sig).length;
  return [n.fullAt ? `Nifty synced ${ago(n.fullAt)} (${n.total} items). Syncs 3 times a day.` : 'Nifty is connected but not synced yet.', links > 0 && `Reading details for ${links} more.`, photos > 0 && (state.settings.paused ? `Photos for ${plural(photos, 'item')} are waiting because automations are paused.` : `Copying photos for ${photos} more.`), bad > 0 && `Some photos for ${plural(bad, 'item')} could not be copied. The next sync tries again.`, bad > 0 && n.photoNote && `Reason: ${n.photoNote}`, n.gone > 0 && `${n.gone} active here ${n.gone > 1 ? 'are' : 'is'} no longer in Nifty.`].filter(Boolean).join(' ');
}

// ---------- Gmail ----------

const MAIL_ADDRESS = chrome.identity.getRedirectURL('gmail');
function mailResults(list) {
  const row = (m) => {
    const caught = m.item && m.kind === 'sale' && m.trusted;
    return el('p', {}, el('b', {}, m.item || 'No item recognised'), el('br'), el('span', { class: 'muted' }, `${m.subject} · ${new Date(m.at).toLocaleString()}`), el('br'),
      el('span', { class: caught ? 'good' : 'error' }, caught ? 'Would be caught' : 'Would ask you'), m.minutes != null && ` · email came ${Math.abs(m.minutes) <= 1 ? 'within a minute of' : `${Math.abs(m.minutes)} min ${m.minutes < 0 ? 'before' : 'after'}`} Nifty’s sale time`);
  };
  modal('Your past sale emails', el('p', { class: 'muted' }, 'The newest 60 emails from each site, plus those around your last 8 sales there that Nifty knows about. Nothing was changed. Subjects can include names, so look before sharing.'),
    MARKET_IDS.map((mp) => {
      const r = list.find((x) => x.mp === mp), sales = r?.sales || [];
      return el('details', { open: !!(sales.length || r?.missed.length) }, el('summary', {}, `${name(mp)}: ${sales.length} sale email${sales.length === 1 ? '' : 's'}`), r?.known > 0 && el('p', { class: r.missed.length ? 'error' : 'good' }, `${r.known - r.missed.length} of your last ${r.known} sales here had a matching email.`), sales.slice(0, 20).map(row),
        r?.missed.length > 0 && el('details', { open: true }, el('summary', {}, 'Sales with no matching email'), r.missed.map((k) => el('p', {}, el('b', {}, k.title), el('br'), el('span', { class: 'muted' }, `Sold ${new Date(k.at).toLocaleString()}`), el('br'), k.near.length ? `Emails around then: ${k.near.join(' | ')}` : 'No emails from this site around then.'))),
        !r && el('p', { class: 'muted' }, 'No emails found from this site.'),
        r?.other.length > 0 && el('details', {}, el('summary', {}, 'Emails treated as not a sale'), r.other.map((o) => el('p', { class: 'muted' }, `${o.subject}${o.n > 1 ? ` (${o.n})` : ''}`))));
    }), el('div', { class: 'foot' }, button('Close', closeModal, 'primary')));
}

// ---------- To ship ----------

let saleTab = 'all';
const shipIt = (ids, change, done) => act('setShip', { ids, ...change }, done);
function trackForm(s) {
  const f = el('form', { onsubmit: async (e) => { e.preventDefault(); if (await shipIt([s.id], Object.fromEntries(new FormData(f)), 'Tracking saved.')) closeModal(); } },
    el('div', { class: 'grid' }, field('Tracking number', el('input', { name: 'no', value: s.ship?.no || '', maxLength: 60, autocomplete: 'off' }), 'It is under the barcode on the label.'), field('Carrier', select('carrier', [['', 'Work it out for me'], ...Object.entries(CARRIERS).map(([k, [l]]) => [k, l])], s.ship?.carrier || ''))),
    el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Save'), button('Cancel', closeModal)));
  modal('Tracking', el('p', { class: 'muted' }, s.title), f);
}
function qrDialog(s, item) {
  modal('Shipping QR code', el('div', { class: 'qrbig' }, el('div', { class: 'row' }, el('div', { class: 'thumb' }, item?.d.photos[0] ? photo(item.d.photos[0]) : icon(ICONS.inventory)), el('b', {}, s.title)), el('img', { src: s.ship.qr, alt: 'QR code for this order’s shipping label' }), el('p', { class: 'muted' }, 'Show this at USPS. They scan it and print the label.')));
}
const gmailOn = () => (WEB ? !!keys.gmailRefresh : state.mail.on);
const googleNote = 'Google shows Flow State’s name and asks you to allow reading your email. If it says the app isn’t verified, choose Advanced, then continue. The sign-in passes through the server of whoever runs this Flow State. Your emails never do.';
const webGmail = (page) => slow([googleMark(), 'Connect Gmail'], 'Waiting for Google…', () => send('mailConnect', { page }), 'primary');
/** Runs fn, or first asks for Gmail when this device can't read it yet. */
function withGmail(why, page, fn) {
  if (gmailOn()) return fn();
  if (!WEB) return openSetting('gmail');
  modal('Connect Gmail on this device', el('p', {}, why), el('p', {}, 'Choose the Google account that gets your shops’ emails. Flow State can only read them, never send or delete.'), el('p', { class: 'muted' }, googleNote), el('div', { class: 'foot' }, webGmail(page), button('Not now', closeModal)));
}
/** One PDF with every label, each with its SKU or your own text at the bottom. */
function printLabels(orders) {
  const items = orders.map((s) => cat.findItem(state, s.itemId)), texts = orders.map((s, n) => el('input', { value: (items[n] || s).sku || '', maxLength: 60, placeholder: 'No text', autocomplete: 'off', 'aria-label': `Text on the label for ${s.title}` }));
  const go = slow(WEB ? (orders.length > 1 ? `Get ${orders.length} labels` : 'Get label') : orders.length > 1 ? `Open ${orders.length} labels` : 'Open label', 'Getting labels…', async () => {
    const got = [], missed = [];
    for (const [n, s] of orders.entries()) try { got.push({ s, pdf: await mailLabel(s.ship.mail), text: texts[n].value }); } catch (e) { missed.push([s, e.message, e.url]); }
    const { pdf, bad } = await (await import('./lib/labels.js')).joinLabels(got);
    missed.push(...bad.map((n) => [got[n].s, 'That label could not be read. Choose More > Open the order and print it there.']));
    if (pdf && !WEB) { const url = URL.createObjectURL(pdf); await chrome.tabs.create({ url }); setTimeout(() => URL.revokeObjectURL(url), 60000); }
    if (!missed.length && !WEB) return closeModal();
    const file = pdf && new File([pdf], 'labels.pdf', { type: 'application/pdf' }), files = { files: [file] };
    left.replaceChildren(...[pdf && WEB && el('div', { class: 'row' }, el('b', { class: 'grow' }, got.length - bad.length > 1 ? `${got.length - bad.length} labels are ready.` : 'Your label is ready.'),
      navigator.canShare?.(files) && button('Print or share', () => navigator.share(files).catch((e) => { if (e.name !== 'AbortError') toast('Sharing didn’t work. Save the PDF instead.', true); }), 'primary'), button('Save PDF', () => download('labels.pdf', pdf))),
    missed.length > 0 && el('p', { class: 'error' }, pdf ? 'Not in the PDF:' : 'No label could be added:'), missed.length > 0 && el('ul', {}, missed.map(([s, why, url]) => el('li', {}, `${s.title}: ${why} `, url && link('Open the label', url))))].filter(Boolean));
  }, 'primary'), left = el('div', { role: 'status' });
  modal(orders.length > 1 ? 'Print all labels' : 'Print label', el('p', { class: 'muted' }, `Each label gets the SKU from your inventory at the bottom. Change it to anything you like, or empty it. ${WEB ? 'Then print, share or save the PDF.' : 'The labels open in a new tab, ready to print.'}`),
    el('div', { class: 'typed labels' }, orders.map((s, n) => [el('span', {}, s.title, el('small', { class: 'muted' }, `${name(s.mp)} · ${!items[n] ? 'no matching item in your inventory' : `inventory item: ${items[n].title}${items[n].sku ? '' : ' (no SKU yet)'}`}`)), texts[n]])), left, el('div', { class: 'foot stay' }, go, button('Cancel', closeModal)));
}
function parcel(s, sent) {
  const item = cat.findItem(state, s.itemId), { st, by, no, carrier } = s.ship || {}, at = STEPS.findIndex(([k]) => k === st), url = trackUrl(s.ship), late = by && by - Date.now() < 86400000;
  const day = (t) => new Date(t).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  return el('div', { class: 'parcel' }, el('div', { class: 'thumb' }, item?.d.photos[0] ? photo(item.d.photos[0]) : icon(ICONS.inventory)),
    el('div', { class: 'withqr' }, !sent && s.ship?.qr && el('button', { type: 'button', class: 'qr', 'aria-label': `Show the QR code for ${s.title}`, onclick: () => qrDialog(s, item) }, el('img', { src: s.ship.qr, alt: '', loading: 'lazy' })), el('div', { class: 'name' }, el('b', { title: s.title }, s.title), el('span', { class: 'muted' }, [name(s.mp), (item || s).sku && `SKU ${(item || s).sku}`, `sold ${ago(s.foundAt)}`].filter(Boolean).join(' · ')),
      !sent && by && el('span', { class: late ? 'error' : 'muted' }, `Ship by ${day(by)}`),
      (sent || no) && el('ol', { class: 'steps', 'aria-label': 'Where it is' }, STEPS.map(([k, l], n) => el('li', { class: n <= at ? 'on' : '', 'aria-current': n === at ? 'step' : null }, l))),
      no && el('span', { class: 'muted' }, ` ${no}`))),
    el('div', { class: 'row' }, !sent && s.ship?.mail && button('Print label', () => askPrint([s])), !sent && askQr(s) && link('Get QR code', askQr(s)), !sent && button('Already shipped', () => shipIt([s.id], { st: 'shipped' }, 'Marked as shipped.'), 'primary'), PHONE && !sent && button(no ? 'Change tracking' : 'Add tracking', () => trackForm(s)), url && el('a', { class: 'btn', href: url, target: '_blank', rel: 'noopener' }, 'Track'),
      dropdown(`ship-${s.id}`, 'More', [(!PHONE || sent) && [no ? 'Change tracking number' : 'Add tracking number', () => trackForm(s)], sent && st !== 'delivered' && ['Mark as delivered', () => shipIt([s.id], { st: 'delivered' }, 'Marked as delivered.')], sent && ['Not shipped yet', () => shipIt([s.id], { st: '' }, 'Back under To ship.')],
        ['Open the order', () => open(orderPage(s) || s.orderUrl || state.settings.markets[s.mp].soldUrl, '_blank', 'noopener')]].filter(Boolean))));
}
const askPrint = (orders) => withGmail('Shipping labels come from your shops’ emails, so this device needs to read them.', 'ship', () => printLabels(orders));
function viewShip() {
  const todo = toShip(state), way = onTheWay(state), ready = todo.filter((x) => x.ship?.mail);
  return [
    el('div', { class: 'row' }, el('h2', { class: 'grow' }, `To ship (${todo.length})`), ready.length > 1 && button(`Print all labels (${ready.length})`, () => askPrint(ready), 'primary'), todo.length > 1 && button('All already shipped', () => { if (confirm(`Mark all ${todo.length} as shipped?`)) shipIt(todo.map((x) => x.id), { st: 'shipped' }, `${plural(todo.length, 'order')} marked as shipped.`); }, 'plain')),
    todo.length ? el('div', { class: 'sales parcels' }, todo.map((s) => parcel(s))) : el('div', { class: 'panel empty' }, 'Nothing to ship. New sales appear here by themselves.'),
    way.length > 0 && [el('h2', {}, `Shipped (${way.length})`), el('div', { class: 'sales parcels' }, way.map((s) => parcel(s, true)))],
    (WEB || state.mail.on) && noLabel(state).length > 0 && el('div', { class: 'row', style: 'margin-top:14px' }, el('span', { class: 'muted grow' }, `${plural(noLabel(state).length, 'order')} without a label yet. eBay, Poshmark and Depop send them by email, and new ones come in by themselves.`),
      slow('Find labels', 'Reading emails…', () => withGmail('Shipping labels come from your shops’ emails, so this device needs to read them.', 'ship', async () => { const n = await send('findLabels'); await refresh(); render(); toast(n ? `Found ${plural(n, 'label')}.` : 'No labels in your emails for these orders.'); }))),
    !WEB && (untracked(state).length > 0 || undelivered(state).length > 0) && el('div', { class: 'row', style: 'margin-top:14px' }, el('span', { class: 'muted grow' }, 'See where every parcel is now. Check tracking reads the order and carrier pages in a small pinned tab, and moves each parcel to where the carrier says it is.'),
      slow('Check tracking', 'Checking parcels…', async () => { const { found, moved, left, why } = await send('findTracking'); await refresh(); render(); toast(`${moved ? `${plural(moved, 'parcel')} moved along. ` : ''}${found ? `Found ${plural(found, 'tracking number')}.` : moved ? '' : 'Nothing new.'}${why ? ` ${why}` : left ? ` ${plural(left, 'order')} ${left === 1 ? 'doesn’t' : 'don’t'} show one yet.` : ''}`, !!why && !found && !moved); })),
    el('p', { class: 'muted' }, 'Updated with every sales check, and from marketplace emails when Gmail is connected. Opening Track updates that parcel too. If a site doesn’t say an order was shipped, choose Already shipped. Sales in person don’t show here.'),
  ].flat();
}

function viewSales() {
  const rank = { double: 0, review: 1, sale: 2 };
  const open = state.sales.filter((s) => ['open', 'review'].includes(s.state)).sort((a, b) => rank[a.kind] - rank[b.kind] || b.foundAt - a.foundAt);
  const done = state.sales.filter((s) => s.state === 'done');
  const shown = done.slice(0, showAll ? 100 : 8);
  const today = cat.report(state, new Date().setHours(0, 0, 0, 0), Date.now() + 1);
  const unpaid = state.items.filter((i) => i.status === 'sold' && i.d.cost == null).length;
  return [
    el('div', { class: 'top' }, el('div', { class: 'heading' }, el('h1', {}, 'Sales'), el('p', { class: 'muted' }, 'Manage recently sold items')),
      checkSales()),
    !state.items.length && el('div', { class: 'panel' }, el('h3', {}, 'Start with your items'), el('p', { class: 'muted' }, 'Connect a store in My Account, or import a CSV in Inventory.'), button('Connect a store', () => go('account'))),
    segments('Sales', [['all', 'Sold'], ['ship', 'To ship', toShip(state).length]], saleTab, (k) => { saleTab = k; render(); }),
    ...(saleTab === 'ship' ? viewShip() : [
    tiles([['Sold today', today.sales], ['Revenue today', usd(today.revenue)], ['Pending', open.length]]),
    today.unpriced > 0 && el('p', { class: 'muted' }, `${today.unpriced} of today’s sales ${today.unpriced > 1 ? 'have' : 'has'} no price yet. Open a sale to add it.`),
    unpaid > 0 && el('div', { class: 'panel row' }, el('span', { class: 'grow' }, `${plural(unpaid, 'sold item')} ${unpaid === 1 ? 'needs' : 'need'} what you paid, so your profit is right.`), button('Add costs', () => costDialog('sold'))),
    el('div', { class: 'row' }, el('h2', { class: 'grow' }, 'Recently sold'), WEB ? null : !state.settings.paused && (slowWatch() || fastWatch()) ? el('span', { class: 'state good', title: watchText() }, 'Live sync') : [el('span', { class: 'state off' }, 'Sync off'), button('Turn on', () => openSetting('checks'))]),
    open.length + done.length ? el('div', { class: 'sales' }, [...open, ...shown].map(saleRow), done.length > 8 && button(showAll ? 'Show fewer' : `Show ${Math.min(done.length, 100) - 8} more`, () => { showAll = !showAll; render(); }, 'more')) : el('div', { class: 'panel empty' }, 'No sales yet. New ones appear here.'),
    ...(WEB ? [] : tucked('shopchecks', 'Marketplace checks', el('div', { class: 'row' }, el('h2', { class: 'grow' }, 'Marketplace checks'), Object.values(state.checks).some((c) => c.seen) && button('Show check details', checkDetails, 'plain'), slow('Test quiet checks', 'Testing each shop…', async () => { if (confirm('This reads your sold page on each shop with this browser’s own sign-in, once. Shops may not allow automated reading, so it carries some risk for your accounts. It can take a few minutes. Start?')) await quietTest(); })),
    el('div', { class: 'tablewrap' }, el('table', {}, el('tbody', {}, state.nifty.on && el('tr', {}, el('td', {}, 'Nifty'), el('td', {}, el('span', { class: `state ${state.nifty.status === 'ok' ? 'good' : 'bad'}` }, { ok: 'Watching', signin: 'Connect again' }[state.nifty.status] || CHECK.error)), el('td', { class: 'muted' }, state.nifty.status === 'ok' ? 'Asked every minute for new sales on eBay, Poshmark, Mercari and Depop.' : state.nifty.detail)), state.mail.on && el('tr', {}, el('td', {}, 'Sale emails'), el('td', {}, el('span', { class: `state ${state.mail.status === 'ok' ? 'good' : 'bad'}` }, { ok: 'Watching', signin: 'Connect again' }[state.mail.status] || CHECK.error)), el('td', { class: 'muted' }, state.mail.status === 'ok' ? 'Gmail is asked every minute for new sale emails.' : state.mail.detail)), MARKET_IDS.filter(ownPage).map((mp) => {
      const c = state.checks[mp], on = state.settings.markets[mp].on;
      const tone = !c ? 'off' : c.status === 'ok' ? 'good' : c.status === 'none' ? 'off' : 'bad';
      return el('tr', {}, el('td', {}, name(mp)), el('td', {}, el('span', { class: `state ${tone}` }, c ? CHECK[c.status] : on ? 'Not checked yet' : 'Off')), el('td', { class: 'muted' }, c ? `${ago(c.at)} · ${c.detail || ''}` : ''));
    })))),
    Object.keys(quietShops).length > 0 && [el('h2', {}, 'Frequent checks'), el('div', { class: 'tablewrap' }, el('table', {}, el('tbody', {}, Object.entries(quietShops).map(quietRow))))]).flat()),
    ].flat()),
  ];
}
// ---------- Inventory ----------

const picked = new Set();
const filter = { q: '', status: 'listed', mp: '', label: '', sort: 'new' };
const PAGE = 60;
let drawn = PAGE; // how many rows are on screen: drawing a whole inventory on every key press is slow
const listedSince = (i) => Math.min(...i.markets.map((mp) => i.listedAt[mp]).filter(Boolean), i.addedAt);
const bySku = (a, b) => a.sku.localeCompare(b.sku, undefined, { numeric: true });
const SORTS = {
  new: ['Newest first', (a, b) => b.addedAt - a.addedAt || bySku(a, b)],
  old: ['Listed longest', (a, b) => listedSince(a) - listedSince(b) || bySku(a, b)],
  high: ['Highest price', (a, b) => (b.d.price ?? -1) - (a.d.price ?? -1) || bySku(a, b)],
  low: ['Lowest price', (a, b) => (a.d.price ?? 1e9) - (b.d.price ?? 1e9) || bySku(a, b)],
  sku: ['By SKU', bySku],
};
const stage = (i) => (i.status !== 'active' ? i.status : i.markets.length ? 'listed' : 'draft');
const STAGES = { listed: 'For sale', draft: 'Not listed yet', sold: 'Sold', all: 'All' };
function stageTabs() {
  const n = { all: state.items.length };
  for (const i of state.items) n[stage(i)] = (n[stage(i)] || 0) + 1;
  return segments('Which items', Object.entries(STAGES).map(([k, l]) => [k, l, n[k]]), filter.status, (k) => {
    filter.status = k; drawn = PAGE;
    // The Not listed tab and the Not listed choice in the dropdown are the same thing, so they move together.
    if (k === 'draft') filter.mp = '!all'; else if (filter.mp === '!all') filter.mp = '';
    const s = $('view').querySelector('select[name=mp]'); if (s) s.value = filter.mp;
    refreshTable(); $('stages').querySelector('[aria-pressed=true]').focus(); });
}
function shownItems() {
  const q = filter.q.toLowerCase();
  return state.items.filter((i) => {
    if (filter.status !== 'all' && stage(i) !== filter.status) return false;
    if (filter.mp && filter.mp !== '!all' && (filter.mp[0] === '!' ? i.markets.includes(filter.mp.slice(1)) : !i.markets.includes(filter.mp))) return false;
    if (filter.label && !i.d.labels.includes(filter.label)) return false;
    return !q || `${i.title} ${i.sku} ${i.d.brand} ${i.d.notes}`.toLowerCase().includes(q);
  }).sort(SORTS[filter.sort][1]);
}

// The parts of one item, the same in every layout.
const pickBox = (i) => el('input', { type: 'checkbox', 'aria-label': `Select ${i.title}`, checked: picked.has(i.id), onchange: (e) => { if (e.target.checked) picked.add(i.id); else picked.delete(i.id); refreshTable(); } });
const nameOf = (i) => [el('button', { class: 'title', type: 'button', title: i.title, onclick: () => editor(i) }, i.title), el('div', { class: 'muted' }, [i.sku && `SKU ${i.sku}`, i.qty > 1 && `${i.qty} in stock`, ...i.d.labels].filter(Boolean).join(' · '))];
const chipsOf = (i) => el('div', { class: 'chips' }, stage(i) === 'draft' && el('span', { class: 'chip unlisted' }, 'Not listed'), MARKET_IDS.map((mp) => { const st = cat.listingStatus(i, mp); return st !== 'none' && (i.links[mp] ? el('a', { class: `chip ${st}`, href: i.links[mp].url, target: '_blank', rel: 'noopener' }, name(mp)) : el('span', { class: `chip ${st}` }, name(mp))); }));
const actsOf = (i) => el('div', { class: 'acts' }, i.status === 'active' ? button('Mark sold', () => soldDialog(i)) : button('Back to active', () => act('relistItem', { id: i.id })), el('button', { type: 'button', class: 'plain bin', 'aria-label': `Delete ${i.title}`, title: 'Delete', onclick: () => deleteDialog([i.id]) }, icon(BIN)));
const itemCard = (i) => el('div', { class: `card${stage(i) === 'draft' ? ' unlisted' : ''}${picked.has(i.id) ? ' on' : ''}` },
  el('button', { type: 'button', class: 'thumb', tabIndex: -1, 'aria-hidden': 'true', onclick: () => editor(i) }, i.d.photos[0] ? photo(i.d.photos[0], '', true) : icon(ICONS.inventory)), el('label', { class: 'check' }, pickBox(i)),
  el('div', { class: 'about' }, el('div', {}, nameOf(i)), el('div', { class: 'price' }, usd(i.d.price)), chipsOf(i), actsOf(i)));

function itemTable() {
  const list = shownItems(), layout = PHONE || easy() ? 'cards' : state.settings.look.layout;
  const ids = new Set(list.map((i) => i.id));
  for (const id of picked) if (!ids.has(id)) picked.delete(id);
  const all = el('input', { type: 'checkbox', 'aria-label': 'Select all', checked: list.length > 0 && picked.size === list.length, onchange: (e) => { picked.clear(); if (e.target.checked) list.forEach((i) => picked.add(i.id)); refreshTable(); } });
  return [
    list.length && layout === 'cards' ? [el('label', { class: 'check all' }, all, 'Select all'), el('div', { class: 'cards' }, list.slice(0, drawn).map(itemCard))]
      : list.length ? el('div', { class: `tablewrap ${layout}` }, el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, all), ['', 'Item', 'Marketplaces'].map((h) => el('th', {}, h)), el('th', { class: 'num' }, 'Price'), el('th', {}, ''))),
        el('tbody', {}, list.slice(0, drawn).map((i) => el('tr', { class: stage(i) === 'draft' && 'unlisted' }, el('td', {}, pickBox(i)),
          el('td', {}, el('div', { class: 'thumb' }, i.d.photos[0] ? photo(i.d.photos[0]) : icon(ICONS.inventory))), el('td', {}, nameOf(i)), el('td', {}, chipsOf(i)), el('td', { class: 'num' }, usd(i.d.price)), el('td', {}, actsOf(i))))))) : el('div', { class: 'panel empty' }, !state.items.length ? 'No items yet. Import a CSV or add your first item.' : filter.status === 'draft' && !filter.q ? 'Everything you own is listed somewhere.' : 'No items match.'),
    list.length > drawn && el('div', { class: 'foot' }, button(`Show ${Math.min(PAGE, list.length - drawn)} more`, () => { drawn += PAGE; refreshTable(); }), button(`Show all ${list.length}`, () => { drawn = Infinity; refreshTable(); }, 'plain')),
    el('p', { class: 'muted' }, `${list.length} of ${state.items.length} items`),
    picked.size > 0 && el('div', { class: 'panel row pickbar', role: 'group', 'aria-label': 'Selected items' }, el('b', {}, `${picked.size} selected`), button('List on…', () => listDialog([...picked]), 'primary'), !WEB && button('Remove from…', () => delistDialog([...picked])), button('Change price', priceDialog), button('Add label', labelDialog), button('Delete', () => deleteDialog([...picked]), 'danger push')),
  ].flat().filter(Boolean);
}
const BIN = 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3';
const refreshTable = () => { $('items')?.replaceChildren(...itemTable()); $('stages')?.replaceChildren(stageTabs()); };

// A button that opens a short menu. It stays open through a redraw, and closes when you click elsewhere or press Esc.
let menuOpen = '';
// Moves an open menu sideways when part of it would be off the screen.
const keepOnScreen = (list) => { list.style.translate = ''; const r = list.getBoundingClientRect(), w = document.documentElement.clientWidth; list.style.translate = `${Math.max(8 - r.left, Math.min(0, w - 8 - r.right))}px`; };
const dropdown = (id, label, options) => el('details', { class: 'menu', open: menuOpen === id, ontoggle: (e) => { if (e.target.open) keepOnScreen(e.target.lastElementChild); if (e.target.isConnected) menuOpen = e.target.open ? id : menuOpen === id ? '' : menuOpen; } }, el('summary', {}, label, icon('m6 9 6 6 6-6')),
  el('div', { class: 'menulist' }, options.map(([l, fn, off]) => el('button', { type: 'button', disabled: !!off, onclick: (e) => { menuOpen = ''; e.target.closest('details').open = false; fn(); } }, l))));
document.addEventListener('click', (e) => { for (const d of document.querySelectorAll('details.menu[open]')) if (!d.contains(e.target)) d.open = false; });
document.addEventListener('keydown', (e) => { const d = e.key === 'Escape' && document.querySelector('details.menu[open]'); if (d) { d.open = false; d.querySelector('summary').focus(); } });

const layoutTabs = () => segments('Layout', Object.entries(LAYOUTS), state.settings.look.layout, async (k) => { if (await setLook({ layout: k })) { refreshTable(); $('layouts')?.replaceChildren(layoutTabs()); $('layouts')?.querySelector('[aria-pressed=true]').focus(); } });

function viewInventory() {
  const labels = [...new Set(state.items.flatMap((i) => i.d.labels))].sort();
  const dupes = cat.duplicates(state), noCost = state.items.filter((i) => i.d.cost == null).length;
  const pick = (key, options, label) => { const s = select(key, options, filter[key]); s.setAttribute('aria-label', label); s.onchange = () => { filter[key] = s.value; drawn = PAGE; if (key === 'mp') { if (s.value === '!all') filter.status = 'draft'; else if (filter.status === 'draft') filter.status = 'listed'; } refreshTable(); }; return s; };
  const csv = el('input', { type: 'file', accept: '.csv', hidden: true, onchange: async (e) => {
    try {
      const { items, skipped } = itemsFromCsv(await e.target.files[0].text());
      if (!items.length) throw new Error('No items found in that file.');
      await act('importItems', { items }, (r) => `${r.added} added, ${r.updated} updated${skipped ? `, ${skipped} without a title skipped` : ''}.`);
    } catch (err) { toast(err.message, true); }
  } });
  const extras = [dropdown('files', WEB ? 'Files' : niftyBusy ? 'Syncing…' : 'Sync and files', [!WEB && (state.nifty.on ? [niftyBusy ? 'Syncing Nifty…' : 'Sync Nifty now', niftySync, niftyBusy] : ['Connect Nifty', () => openSetting('nifty')]), ['Import CSV', () => csv.click()], ['Export CSV', () => download(`tinyhub-items-${new Date().toLocaleDateString('en-CA')}.csv`, new Blob([itemsToCsv(state.items)], { type: 'text/csv' }))]].filter(Boolean)), button('Bulk add', () => go('bulk'))];
  const chores = [dupes.length > 0 && el('div', { class: 'panel row' }, el('span', { class: 'grow' }, `${dupes.length} possible duplicate${dupes.length > 1 ? 's' : ''}`), button('Review', () => dupeDialog())),
    noCost > 0 && el('div', { class: 'panel row' }, el('span', { class: 'grow' }, `${plural(noCost, 'item')} ${noCost === 1 ? 'has' : 'have'} no cost yet`), button('Add costs', () => costDialog()))];
  const picks = [pick('mp', [['', 'Any marketplace'], ['!all', 'Not listed'], ...MARKET_IDS.map((m) => [m, `On ${name(m)}`]), ...MARKET_IDS.map((m) => [`!${m}`, `Not on ${name(m)}`])], 'Marketplace'),
      pick('sort', Object.entries(SORTS).map(([k, [l]]) => [k, l]), 'Sort by'),
      labels.length > 0 && pick('label', [['', 'Any label'], ...labels.map((l) => [l, l])], 'Label')];
  return [
    el('div', { class: 'top' }, el('div', { class: 'heading' }, el('h1', {}, 'Inventory'), state.nifty.on && el('p', { class: ['signin', 'error'].includes(state.nifty.status) ? 'error' : 'muted' }, niftyLine())), csv, !easy() && extras, button('Add item', () => editor(), 'primary')),
    ...(easy() ? [] : chores),
    el('div', { class: 'split-row' }, el('div', { id: 'stages' }, stageTabs()), !PHONE && !easy() && el('div', { id: 'layouts' }, layoutTabs())),
    el('div', { class: 'row find', style: PHONE ? '' : 'margin-bottom:12px' },
      el('input', { type: 'search', class: 'grow', placeholder: 'Search title, SKU, brand or notes', 'aria-label': 'Search items', value: filter.q, oninput: (e) => { filter.q = e.target.value; drawn = PAGE; refreshTable(); } }), !easy() && picks),
    easy() && el('div', { class: 'tuck' }, tucked('stockmore', 'More options', ...chores, el('div', { class: 'row find' }, picks), el('div', { class: 'row' }, extras))),
    el('div', { id: 'items' }, itemTable()),
  ];
}

// Type a cost, press Enter, and the next one is ready. Each cost saves by itself.
function costDialog(show = 'missing') {
  let q = '', drawnCosts = PAGE, list = [];
  const rows = el('div', { class: 'costs' }), fill = el('input', { type: 'number', min: 0, step: 0.01, placeholder: '0.00', style: 'width:100px', 'aria-label': 'One cost for all of them' });
  const empty = () => list.filter((id) => cat.findItem(state, id)?.d.cost == null);
  const fillButton = button('', async () => {
    const ids = empty();
    if (!fill.value || !fill.reportValidity()) return toast('Type the cost first.', true);
    if (!ids.length) return toast('None of these are missing a cost.', true);
    if (await act('bulkEdit', { ids, change: { fillCost: fill.value } }, `Cost added to ${plural(ids.length, 'item')}.`)) { fill.value = ''; await refresh(); draw(); }
  });
  const count = () => { const n = empty().length; fillButton.textContent = `Fill ${n} empty`; fillButton.disabled = !n; };
  const line = (id) => {
    const i = cat.findItem(state, id), note = el('span', { class: 'good', role: 'status' });
    let saved = i.d.cost;
    const input = el('input', { type: 'number', min: 0, step: 0.01, value: saved ?? '', 'aria-label': `Cost of ${i.title}`, onkeydown: (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const all = [...rows.querySelectorAll('input')], next = all[all.indexOf(input) + 1];
      if (next) { next.focus(); next.select(); } else input.blur();
    }, onchange: async () => {
      if (!input.reportValidity()) return;
      const cost = input.value === '' ? null : Number(input.value);
      if (cost === saved) return;
      if (await act('saveItem', { item: { id, d: { cost } } })) { saved = cost; note.textContent = 'Saved'; await refresh(); count(); }
    } });
    return el('div', { class: 'cost' }, el('div', { class: 'thumb' }, i.d.photos[0] ? photo(i.d.photos[0]) : icon(ICONS.inventory)),
      el('div', { class: 'name' }, el('b', { title: i.title }, i.title), el('span', { class: 'muted' }, [i.sku && `SKU ${i.sku}`, i.status === 'sold' ? 'Sold' : i.markets.length ? 'For sale' : 'Not listed', i.d.price != null && usd(i.d.price)].filter(Boolean).join(' · '))), note, input);
  };
  const draw = () => {
    list = state.items.filter((i) => (show === 'all' || i.d.cost == null) && (show !== 'sold' || i.status === 'sold') && (!q || `${i.title} ${i.sku}`.toLowerCase().includes(q)))
      .sort((a, b) => (b.status === 'sold') - (a.status === 'sold') || (b.soldAt || 0) - (a.soldAt || 0) || bySku(a, b)).map((i) => i.id);
    rows.replaceChildren(...(list.length ? list.slice(0, drawnCosts).map(line) : [el('p', { class: 'empty' }, q ? 'No items match.' : 'Every item here has a cost.')]),
      ...(list.length > drawnCosts ? [button(`Show ${Math.min(PAGE, list.length - drawnCosts)} more`, () => { drawnCosts += PAGE; draw(); }, 'more')] : []));
    count();
  };
  const which = select('show', [['missing', 'Missing a cost'], ['sold', 'Sold, missing a cost'], ['all', 'All items']], show);
  which.setAttribute('aria-label', 'Which items'); which.onchange = () => { show = which.value; drawnCosts = PAGE; draw(); };
  modal('Add costs', el('p', { class: 'muted' }, `Type what you paid and press Enter for the next item. Each one saves by itself.${state.nifty.on ? ' Costs you type here stay in Flow State and are not sent to Nifty.' : ''}`),
    el('div', { class: 'row' }, el('input', { type: 'search', class: 'grow', placeholder: 'Search title or SKU, like C-04', 'aria-label': 'Search items', oninput: (e) => { q = e.target.value.trim().toLowerCase(); drawnCosts = PAGE; draw(); } }), which),
    el('div', { class: 'row', style: 'margin:12px 0' }, el('span', { class: 'muted' }, 'Paid the same for all of these?'), fill, fillButton), rows,
    el('div', { class: 'foot' }, button('Done', closeModal, 'primary')));
  draw();
}

function dupeDialog() {
  modal('Possible duplicates', el('p', { class: 'muted' }, 'Join records only when they are the same physical item. Marketplace listings are not changed.'),
    ...cat.duplicates(state).map((g) => el('div', { class: 'panel' }, g.map((id) => cat.findItem(state, id)).map((i) => el('p', {}, `${i.sku || 'No SKU'} · ${i.title} (${i.markets.map(name).join(', ') || 'not listed'})`)),
      button('Join into the first', async () => { for (const drop of g.slice(1)) await act('mergeItems', { keep: g[0], drop }); await refresh(); if (cat.duplicates(state).length) dupeDialog(); else closeModal(); }))),
    el('div', { class: 'foot' }, button('Close', closeModal)));
}

function soldDialog(i) {
  const f = el('form', { onsubmit: async (e) => {
    e.preventDefault();
    const { mp, ...money } = Object.fromEntries(new FormData(f));
    if (await act('markSold', { id: i.id, mp, money }, 'Marked as sold.')) { closeModal(); go('sales'); }
  } }, el('div', { class: 'grid' },
    field('Where', select('mp', [...[...i.markets, ...MARKET_IDS.filter((m) => !i.markets.includes(m))].map((m) => [m, name(m)]), ['', 'In person or elsewhere']])),
    field('Sold for', el('input', { name: 'price', type: 'number', min: 0, step: 0.01, value: i.d.price ?? '' })),
    field('Fees', el('input', { name: 'fee', type: 'number', min: 0, step: 0.01 })), field('Postage you paid', el('input', { name: 'shipping', type: 'number', min: 0, step: 0.01 }))),
  el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Mark sold'), button('Cancel', closeModal)));
  modal('Mark as sold', el('p', { class: 'muted' }, i.title), f);
}

const marketChecks = (on) => el('div', { class: 'grid' }, MARKET_IDS.map((mp) => check(mp, name(mp), on(mp))));
const checked = (f) => MARKET_IDS.filter((mp) => f.elements[mp].checked);

// The final button on sites without an official connection. Remembered, and off until you turn it on.
const pressCheck = () => el('div', {}, check('press', 'Press List for me', state.settings.press), el('p', { class: 'muted' }, 'Off: Flow State fills each form and you press List. On: it presses List too, and stops if anything didn’t fill in. Poshmark, Mercari, Depop, Vinted and Facebook have no open seller connection and restrict bots, so an account could be limited. Connected eBay always lists by itself.'));
// Away from the extension, your computer does the listing, and it always presses List: nobody is there to do it.
const viaPc = () => el('p', { class: 'muted' }, 'Your computer does the listing: it fills in each form and presses List for you, as soon as its browser is open. Poshmark, Mercari, Depop, Vinted and Facebook restrict bots, so an account could be limited.');
const pressing = (f) => WEB || f.elements.press.checked;
const askGaps = (i, mp) => cat.gaps(state, i, mp).filter((g) => !WEB || g !== 'an eBay category'); // your computer looks that one up
// Lists items now or later. Nothing opens unless a site needs you.
async function queueListing(jobs, runAt, press) {
  if (WEB) {
    for (const { ids, mp } of jobs) if (!await act('askList', { ids, markets: [mp], runAt })) return false;
    toast(synced.at && !synced.error ? 'Sent to your computer. You can follow it here.' : 'Saved. It goes to your computer as soon as you’re online and signed in here.');
    return true;
  }
  if (press !== state.settings.press) await act('saveSettings', { settings: { press } });
  for (const { ids, mp } of jobs) if (!await act('addJobs', { ids, markets: [mp], job: 'list', runAt, press })) return false;
  const now = runAt <= Date.now();
  if (now) act('runNow');
  toast(state.settings.paused ? 'Added to the queue, but automations are paused, so nothing goes out until you turn them back on.' : now ? 'Working on it. You can follow it here.' : `Scheduled for ${new Date(runAt).toLocaleString()}. Your browser has to be open then.`);
  return true;
}
const localTime = (ms) => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16);

// to: where each item goes, when that was chosen for each one. A marketplace ticked only here takes them all.
function listDialog(ids, sites, to) {
  const items = ids.map((id) => cat.findItem(state, id)).filter((i) => i?.status === 'active');
  const goes = (i, mp) => !i.markets.includes(mp) && (!to || !sites.includes(mp) || to.get(i.id).includes(mp));
  const gaps = el('div', {});
  const f = el('form', { onsubmit: async (e) => {
    e.preventDefault();
    const markets = checked(f);
    if (!markets.length) return toast('Pick at least one marketplace.', true);
    const when = f.elements.when.value ? new Date(f.elements.when.value).getTime() : Date.now();
    if (!await queueListing(markets.map((mp) => ({ mp, ids: items.filter((i) => goes(i, mp)).map((i) => i.id) })), when, pressing(f))) return;
    closeModal(); picked.clear(); go('todo');
  } }, marketChecks((mp) => (!sites || sites.includes(mp)) && items.some((i) => !i.markets.includes(mp))),
  field('When', el('input', { name: 'when', type: 'datetime-local' }), 'Leave empty to start now.'), el('div', { style: 'margin-top:14px' }, WEB ? viaPc() : pressCheck()), gaps,
  el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Add to queue'), button('Cancel', closeModal)));
  const show = () => gaps.replaceChildren(...items.flatMap((i) => {
    const need = [...new Set(checked(f).filter((mp) => goes(i, mp)).flatMap((mp) => (pressing(f) ? askGaps(i, mp) : cat.missing(state, i, mp)).map((g) => (g === 'a category' ? `${g} for ${name(mp)}` : g))))];
    return need.length ? [el('p', { class: 'error' }, `${i.title}: needs ${need.join(', ')}`)] : [];
  }).slice(0, 12));
  f.onchange = show;
  modal(`List ${items.length} item${items.length === 1 ? '' : 's'}`, f);
  show();
  if (!WEB && items[0]) send('warm', { id: items[0].id, markets: checked(f) }).catch(() => {});
}

function delistDialog(ids) {
  const f = el('form', { onsubmit: async (e) => {
    e.preventDefault();
    const markets = checked(f);
    if (!markets.length) return toast('Pick at least one marketplace.', true);
    for (const mp of markets) await act('addJobs', { ids: ids.filter((id) => cat.findItem(state, id)?.markets.includes(mp)), markets: [mp], job: 'delist' });
    closeModal(); picked.clear(); go('todo'); act('runNow');
  } }, marketChecks(() => false), el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Remove listings'), button('Cancel', closeModal)));
  modal(`Remove ${ids.length} item${ids.length === 1 ? '' : 's'} from…`, el('p', { class: 'muted' }, 'This ends the marketplace listings. The items stay in Flow State.'), f);
}

function deleteDialog(ids) {
  const items = ids.map((id) => cat.findItem(state, id)).filter(Boolean), live = items.filter((i) => i.status === 'active' && i.markets.length), one = items.length === 1;
  if (!items.length) return;
  modal(one ? 'Delete this item?' : `Delete ${items.length} items?`, one ? el('p', {}, items[0].title) : el('details', {}, el('summary', {}, 'See which ones'), el('ul', {}, items.slice(0, 100).map((i) => el('li', {}, i.title)), items.length > 100 && el('li', {}, `and ${items.length - 100} more`))),
    live.length > 0 && el('p', { class: 'error' }, `${one ? 'It is' : `${live.length} of them ${live.length === 1 ? 'is' : 'are'}`} still for sale on a marketplace. Deleting here doesn’t take the listing down, and Flow State will no longer watch it for double sales. Use Remove from… first if you want it gone.`),
    el('p', { class: 'muted' }, `This can’t be undone. Photos and details go, and past sales stay in your Finances.${items.some((i) => i.nifty) ? ' Nothing is deleted in Nifty, and the next sync won’t bring these back.' : ''}`),
    el('div', { class: 'foot' }, slow(one ? 'Delete item' : `Delete ${items.length} items`, 'Deleting…', async () => { const n = await send('deleteItems', { ids: items.map((i) => i.id) }); picked.clear(); closeModal(); toast(`${plural(n, 'item')} deleted.`); }, 'danger'), button('Cancel', closeModal)));
}

function askOne(title, label, input, go2) {
  const f = el('form', { onsubmit: async (e) => { e.preventDefault(); if (await go2(input.value)) { closeModal(); picked.clear(); } } }, field(label, input), el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Apply'), button('Cancel', closeModal)));
  modal(title, f);
}
const priceDialog = () => askOne('Change price', 'Percent (use -10 to lower by 10%)', el('input', { type: 'number', min: -90, max: 500, value: -10, required: true }), (v) => act('bulkEdit', { ids: [...picked], change: { pricePercent: v } }, 'Prices changed in Flow State. Live listings keep their price until you update them.'));
const labelDialog = () => askOne('Add label', 'Label', el('input', { maxLength: 40, required: true }), (v) => act('bulkEdit', { ids: [...picked], change: { addLabel: v } }, 'Label added.'));

// A table of new items. Copied spreadsheet cells can be pasted into it.
function manyDialog() {
  const keys = Object.keys(BULK), body = el('tbody', {}), used = () => [...body.rows].filter((r) => r.files.length || r.boxes.some((b, n) => keys[n] !== 'qty' && b.value.trim()));
  const how = { price: { type: 'number', min: 0, step: 0.01 }, cost: { type: 'number', min: 0, step: 0.01 }, qty: { type: 'number', min: 1, step: 1, placeholder: '1' }, title: { maxLength: 140 } };
  const save = el('button', { class: 'primary' });
  const tally = () => { const n = used().length; save.textContent = n ? `Add ${plural(n, 'item')}` : 'Add items'; save.disabled = !n; };
  const line = () => {
    const tr = el('tr', {}), pick = el('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: () => {
      tr.files = [...pick.files]; show(); tally();
    } });
    const pic = button('', () => pick.click(), 'pic');
    const show = () => { pic.replaceChildren(tr.files.length ? String(tr.files.length) : icon('M4 7h3l2-3h6l2 3h3v13H4ZM12 10v6M9 13h6')); pic.title = tr.files.length ? plural(tr.files.length, 'photo') : 'Add photos'; pic.setAttribute('aria-label', pic.title); };
    tr.files = []; show();
    tr.boxes = keys.map((k) => el('input', { 'aria-label': BULK[k][0], ...how[k], oninput: tally, onpaste: (e) => {
      const text = e.clipboardData.getData('text/plain');
      if (!/[\t\n]/.test(text.trim())) return; // one plain value goes in as usual
      e.preventDefault();
      const rows = rowsFromPaste(text, k), first = [...body.rows].indexOf(tr);
      rows.slice(0, 500).forEach((r, n) => {
        while (!body.rows[first + n]) body.append(line());
        for (const [key, v] of Object.entries(r)) body.rows[first + n].boxes[keys.indexOf(key)].value = v;
      });
      tally(); toast(`${plural(Math.min(rows.length, 500), 'row')} pasted.${rows.length > 500 ? ' The rest was left out: 500 at a time is the most.' : ''}`);
    } }));
    tr.append(el('td', {}, pic, pick), ...tr.boxes.map((b) => el('td', {}, b)), el('td', {}, button('Clear', () => { tr.replaceWith(line()); tally(); }, 'plain')));
    return tr;
  };
  const more = (n) => { for (let i = 0; i < n; i++) body.append(line()); };
  const condition = select('condition', cat.CONDITIONS.map((c) => [c, c]), 'Good'), label = el('input', { maxLength: 40, placeholder: 'Optional' });
  const f = el('form', { onsubmit: async (e) => {
    e.preventDefault();
    const rows = used(), noTitle = rows.find((r) => !r.boxes[0].value.trim());
    if (noTitle) { noTitle.boxes[0].focus(); return toast('This row needs a title.', true); }
    if (save.disabled) return;
    save.disabled = true;
    try {
      const items = [];
      for (const r of rows) {
        const { title, sku, qty, ...d } = Object.fromEntries(keys.map((k, n) => [k, r.boxes[n].value]));
        if (r.files.length) save.textContent = `Reading photos, item ${items.length + 1} of ${rows.length}…`;
        const photos = [];
        for (const file of r.files) try { photos.push(await addFile(file)); } catch (err) { throw new Error(`${title}: ${err.message}`); }
        items.push({ title, sku, qty, d: { ...d, photos, condition: condition.value, labels: [label.value] } });
      }
      await send('addItems', { items });
      closeModal(); await refresh(); showDrafts(); toast(`${plural(items.length, 'item')} added.`);
    } catch (err) { toast(err.message, true); tally(); }
  } }, el('div', { class: 'bulk' }, el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, 'Photos'), keys.map((k) => el('th', { style: k === 'title' ? 'width:34%' : '' }, BULK[k][0])), el('th', {}, ''))), body)),
  button('Add 10 more rows', () => more(10)),
  el('div', { class: 'grid', style: 'margin-top:16px' }, field('Condition for all of them', condition), field('Label for all of them', label)),
  el('div', { class: 'foot' }, save, button('Cancel', leaveModal)));
  more(8); tally();
  modal('Add from a spreadsheet', el('p', { class: 'muted' }, 'One row per item, and only the title is needed. You can also copy rows from Excel or Google Sheets and paste them into any box. Nothing is listed until you choose to.'), f);
  $('dialog').className = 'wide';
  guard = () => !used().length || confirm('Close without adding these items? What you typed will be lost.');
}

// start: a new item that is already partly filled in, { title, d, saved }.
// fix: { jobs, label, next } for listing steps that stopped on this item. Opens at those marketplaces' boxes, and lists from here without showing their pages.
function editor(item, start, fix) {
  const fixing = fix?.jobs.map((j) => name(j.mp)).join(' and ');
  const d = structuredClone(item?.d || { photos: [], prices: {}, aspects: {}, labels: [], condition: 'Good', ...start?.d });
  let photos = [...d.photos], savedPhotos = item ? photos.join() : '', aspects = { ...d.aspects };
  const added = new Set();
  const input = (n, value, more = {}) => el('input', { name: n, value: value ?? '', ...more });
  const price = (n, v) => input(n, v, { type: 'number', min: 0, step: 0.01 });
  const count = el('small', {});
  const title = input('title', item?.title ?? start?.title, { required: true, maxLength: 140, oninput: () => { count.textContent = `${title.value.length} characters. eBay, Poshmark and Mercari allow 80.`; } });
  const strip = el('div', { class: 'photos' }), specifics = el('div', { class: 'grid' }), cats = el('div', { class: 'chips' }), unsure = el('div', {});
  const all = { ...d.all };
  let sites = null;
  const edit = async (n, action) => { try { const id = await editPhoto(photos[n], action); added.add(id); photos[n] = id; drawPhotos(); } catch (e) { toast(e.message, true); } };
  const drawPhotos = () => { sites?.refresh(); strip.replaceChildren(...photos.map((id, n) => el('div', { class: 'shot' }, photo(id, `Photo ${n + 1}`), el('div', { class: 'row' },
    n > 0 && button('First', () => { photos = [id, ...photos.filter((p) => p !== id)]; drawPhotos(); }),
    button('Turn', () => edit(n, 'rotate')), button('Square', () => edit(n, 'square')), button('Brighter', () => edit(n, 'brighten')), button('White backdrop', () => edit(n, 'white')),
    button('Remove', () => { photos.splice(n, 1); drawPhotos(); }, 'danger'))))); };
  const addPhotos = async (files) => { for (const f of files) try { const id = await addFile(f); added.add(id); photos.push(id); } catch (e) { toast(e.message, true); } drawPhotos(); };
  const drawAspects = (required = []) => {
    const names = new Set([...required.map((a) => a.name), ...Object.keys(aspects)].filter((a) => !['Brand', 'Size', 'Color', 'Material'].includes(a)));
    specifics.replaceChildren(...[...names].map((a, n) => {
      const values = required.find((r) => r.name === a)?.values || [];
      return field(required.some((r) => r.name === a) ? `${a} (required)` : a, el('span', {}, el('input', { value: aspects[a] || '', list: `asp${n}`, oninput: (e) => { aspects[a] = e.target.value; } }), el('datalist', { id: `asp${n}` }, values.map((v) => el('option', { value: v })))));
    }));
  };
  const loadAspects = async (id) => { try { drawAspects(await send('ebayAspects', { id })); } catch (e) { toast(e.message, true); } };
  const picker = el('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: (e) => addPhotos(e.target.files) });
  const drop = el('div', { class: 'drop', ondragover: (e) => { e.preventDefault(); drop.classList.add('over'); }, ondragleave: () => drop.classList.remove('over'), ondrop: (e) => { e.preventDefault(); drop.classList.remove('over'); addPhotos(e.dataTransfer.files); } }, PHONE ? '' : 'Drop photos here or ', button(PHONE ? 'Add photos' : 'Choose photos', () => picker.click()), picker);

  const ebay = el('div', {}, el('div', { class: 'row', style: 'margin-top:12px' }, field('Category number', input('ebayCategory', d.ebayCategory, { onchange: (e) => e.target.value && loadAspects(e.target.value) })),
    slow('Suggest from title', 'Looking…', async () => {
      const list = await send('ebayCategories', { q: title.value });
      cats.replaceChildren(...list.map((c) => button(c.name, () => { form.elements.ebayCategory.value = c.id; cats.replaceChildren(el('span', { class: 'muted' }, c.name)); loadAspects(c.id); sites.refresh(); }, 'chip')));
    })), cats, specifics);
  const prices = pricer({ toast, about: () => ({ ...draft().d, title: title.value }), use: (n) => { form.elements.price.value = n; sites.refresh(); } });
  const slot = el('div', {}), when = el('input', { type: 'datetime-local', 'aria-label': 'Date and time' });
  const later = el('div', { class: 'row', hidden: true, style: 'margin-top:14px' }, when, slow('Schedule it', 'Saving…', async () => {
    const at = new Date(when.value).getTime();
    if (!(at > Date.now())) return toast('Pick a date and time that is still to come.', true);
    await post(at);
  }, 'primary'));
  when.min = localTime(Date.now());

  const material = el('input', { value: aspects.Material || '', oninput: () => { aspects.Material = material.value; } });
  const shared = sharedForm({ all, draft: () => draft(), changed: () => sites.refresh() });
  const form = el('form', { onsubmit: (e) => { e.preventDefault(); save().then((ok) => ok && closeModal()); } },
    el('h2', {}, 'Photos'), strip, drop,
    el('div', { class: 'row', style: 'margin-top:12px' }, el('input', { name: 'hints', class: 'grow', placeholder: 'Anything the photos don’t show (flaws, measurements)', 'aria-label': 'Hints for AI' }),
      slow('Write with AI', 'Writing…', async () => {
        const r = await writeListing({ ai: chosenAi(await secrets.get()), style: state.settings.writing, images: await Promise.all(photos.slice(0, state.settings.writing.photos).map((p) => toBase64(p))), hints: form.elements.hints.value });
        for (const k of ['title', 'description', 'brand', 'size', 'color', 'category', 'condition']) if (r[k]) form.elements[k].value = r[k];
        aspects = { ...aspects, ...r.aspects }; material.value = aspects.Material || ''; drawAspects(); title.oninput(); sites.suggest(r.sites); shared.refresh(); prices.show(r.worth);
        unsure.replaceChildren(toCheck(r.unsure, true) || el('p', { class: 'muted' }, 'Read it through before you list.'));
      })), unsure,
    el('h2', {}, 'Details'),
    el('div', { class: 'grid' }, el('div', { class: 'wide' }, field('Title', title), count), el('div', { class: 'wide' }, field('Description', el('textarea', { name: 'description', value: d.description || '' }))),
      field('Brand', input('brand', d.brand)), field('Size', input('size', d.size)), field('Color', input('color', d.color)), field('Condition', select('condition', cat.CONDITIONS.map((c) => [c, c]), d.condition)),
      field('Material', material), el('div', { class: 'wide' }, field('Category', input('category', d.category, { list: 'cats-depop', placeholder: 'Men > Tops > Hoodies' }), 'Pick one from the list and Depop and Poshmark both get theirs.')), catList('depop'), field('Weight (oz)', price('weightOz', d.weightOz)), field('SKU', input('sku', item?.sku)), field('Quantity', input('qty', item?.qty || 1, { type: 'number', min: 1, disabled: item?.status === 'sold' })),
      field('Labels', input('labels', (d.labels || []).join(', ')), 'Separate with commas'), el('div', { class: 'wide' }, field('Private notes', input('notes', d.notes)))),
    el('h2', {}, 'For every marketplace'), el('p', { class: 'muted' }, 'Fill these in once and every marketplace that asks for them gets them. The names under each box show which ones do. Anything you change inside one marketplace stays just for that one.'), shared.node,
    el('h2', {}, 'Price'), el('div', { class: 'grid' }, field('Price', price('price', d.price)), field('What you paid', price('cost', d.cost))), item?.status !== 'sold' && prices.node,
    el('h2', {}, 'Marketplaces'), el('p', { class: 'muted' }, 'Tick where this should go. Each one opens with everything that site asks for, already filled from the details above.'), slot, item?.status !== 'sold' && !fix && (WEB ? viaPc() : pressCheck()), later,
    el('div', { class: 'foot' }, fix && [slow(`List on ${fixing}`, 'Saving…', finish, 'primary'), fix.next && button('Skip', fix.next)], item?.status !== 'sold' && !fix && [slow('Post now', 'Saving…', () => post(Date.now()), 'primary'), button('Schedule', () => { later.hidden = !later.hidden; if (!later.hidden) when.focus(); })], el('button', { class: item?.status === 'sold' ? 'primary' : '' }, 'Save'), button('Cancel', closeModal), item && button('Copy item', async () => { const id = await act('duplicateItem', { id: item.id }, 'Copied.'); await refresh(); editor(cat.findItem(state, id)); }),
      item && button('Delete', () => deleteDialog([item.id]), 'danger push')));

  // The item as typed so far, for showing what is still missing.
  function draft() {
    const v = Object.fromEntries(new FormData(form)), n = (x) => (x === '' || x == null ? null : Number(x));
    return { title: title.value, d: { ...v, photos, aspects, all, price: n(v.price), prices: Object.fromEntries(MARKET_IDS.map((mp) => [mp, n(v[`p-${mp}`])]).filter(([, x]) => x != null)), sites: sites?.value() || {} } };
  }
  async function post(runAt) {
    const to = sites.picked(), press = pressing(form);
    if (!to.length) return toast('Tick at least one marketplace first.', true);
    const short = to.map((mp) => [mp, press || mp === 'ebay' ? askGaps(draft(), mp) : cat.missing(state, draft(), mp)]).find(([, g]) => g.length);
    if (short) { sites.show(short[0]); return toast(`${name(short[0])} needs ${short[1].join(', ')}.`, true); }
    if (!await save() || !await queueListing(to.map((mp) => ({ mp, ids: [item.id] })), runAt, press)) return;
    closeModal(); go('todo');
  }
  async function finish() {
    const short = fix.jobs.map((j) => [j.mp, cat.gaps(state, draft(), j.mp)]).find(([, g]) => g.length);
    if (short) { sites.show(short[0]); return toast(`${name(short[0])} needs ${short[1].join(', ')}.`, true); }
    if (!await save()) return;
    for (const j of fix.jobs) await act('retryJob', { id: j.id, press: true });
    toast(state.settings.paused ? 'Saved, but automations are paused, so nothing goes out until you turn them back on.' : `Listing on ${fixing} in the background.`);
    act('runNow'); closeModal(); go('todo'); fix.next?.();
  }
  const again = async (type, mp) => { if (await act(type, { id: item.id, mp })) { await refresh(); editor(cat.findItem(state, item.id)); } };
  sites = siteForms({ state: () => state, draft, item: () => item, ebay, ebayOn: () => WEB || !!keys.ebayRefresh, ticked: fix ? fix.jobs.map((j) => j.mp) : state.settings.listing.sites,
    actions: (mp, st) => item?.status === 'active' && [st === 'listed' ? button('I removed it', () => again('markDelisted', mp)) : button('I listed it', () => again('markListed', mp)),
      !WEB && st === 'listed' && mp !== 'ebay' && button('Relist', async () => { if (await save()) act('openFilled', { id: item.id, mp, relist: true }); })] });
  slot.replaceWith(sites.node);
  if (start?.worth) prices.show(start.worth, start.value);
  shared.draw();
  for (const on of ['input', 'change']) form.addEventListener(on, () => { sites.refresh(); shared.refresh(); });
  async function save() {
    if (!form.reportValidity()) return false;
    const v = Object.fromEntries(new FormData(form));
    const id = await act('saveItem', { item: { id: item?.id, title: v.title, sku: v.sku, qty: v.qty ?? item?.qty, d: { ...v, ...(photos.join() !== savedPhotos && { photos }), aspects, all, sites: sites.value(), labels: v.labels.split(','), prices: Object.fromEntries(MARKET_IDS.map((mp) => [mp, v[`p-${mp}`]])) } } }, 'Item saved.');
    if (id) { added.clear(); savedPhotos = photos.join(); await refresh(); if (!item) { item = cat.findItem(state, id); if (tab === 'inventory') showDrafts(); await start?.saved?.(); } }
    return !!id;
  }
  modal(fix ? fix.label || `Finish on ${fixing}` : item ? 'Edit item' : 'New item', form);
  drawPhotos(); drawAspects(); title.oninput();
  if (fix) { form.prepend(fix.jobs.map((j) => el('p', { class: 'error' }, `${name(j.mp)}: ${j.error}`)), el('p', { class: 'muted' }, `Fill in what’s missing below. Flow State then lists it on ${fixing} for you, out of sight.`)); for (const j of [...fix.jobs].reverse()) sites.show(j.mp); }
  if (start?.unsure) unsure.append(toCheck(start.unsure, true) || el('p', { class: 'muted' }, 'Read it through before you list.'));
}
$('dialog').addEventListener('click', (e) => { if (e.target === $('dialog') && !$('dialog').querySelector('form')) closeModal(); });

// ---------- Listings: where items are live, then the work still to do ----------

const DOING = { list: 'List on', delist: 'Remove from', relist: 'Relist on' };
function coverage() {
  const active = state.items.filter((i) => stage(i) === 'listed');
  const see = (mp) => { Object.assign(filter, { q: '', status: 'listed', mp, label: '' }); go('inventory'); };
  return el('div', { class: 'stats' }, MARKET_IDS.map((mp) => {
    const live = active.filter((i) => i.markets.includes(mp)).length, rest = active.length - live;
    return el('div', {}, el('span', { class: 'muted' }, name(mp)), el('b', {}, String(live)), rest > 0 ? button(`${rest} not listed`, () => see(`!${mp}`), 'plain tight') : el('span', { class: 'muted' }, active.length ? 'All listed' : 'No items yet'));
  }));
}
const showDrafts = () => { Object.assign(filter, { q: '', status: 'draft', mp: '!all', label: '' }); drawn = PAGE; go('inventory'); };
// The stopped listing steps of one item that can be fixed and sent again from here.
const canFinish = (id) => (cat.findItem(state, id)?.status === 'active' ? state.jobs.filter((j) => j.itemId === id && j.type !== 'delist' && !j.pressed && ['needs you', 'failed'].includes(j.status)) : []);
function finishFrom(ids, n = 0) {
  while (n < ids.length && !canFinish(ids[n]).length) n++; // sorted out meanwhile
  if (n >= ids.length) return closeModal();
  editor(cat.findItem(state, ids[n]), null, { jobs: canFinish(ids[n]), label: ids.length > 1 ? `Item ${n + 1} of ${ids.length}` : '', next: ids.length > 1 && (() => finishFrom(ids, n + 1)) });
}
function clearQueue(jobs) {
  const live = jobs.filter((j) => j.type === 'delist').length, pressed = jobs.filter((j) => j.type !== 'delist' && j.pressed).length;
  if (confirm([`Clear all ${plural(jobs.length, 'step')} that need you? Your items stay in Flow State, and nothing changes on the marketplaces.`,
    live && `${plural(live, 'listing')} still to be removed may still be up, so a sold item could sell twice. Check those first.`,
    pressed && `${plural(pressed, 'listing')} may already be up. Check before you list again.`].filter(Boolean).join('\n\n'))) act('cancelJobs', { ids: jobs.map((j) => j.id) }, 'Cleared.');
}
const openRows = new Set(); // items whose marketplaces you opened under Needs you
function viewTodo() {
  const drafts = state.items.filter((i) => stage(i) === 'draft').length;
  // One block for each item, with a line for each marketplace.
  const group = (title, jobs, extra, own, start) => { const sets = [...Map.groupBy(jobs, (j) => j.itemId)]; return jobs.length > 0 && [el('h2', {}, `${title} (${sets.length})`), start, el('div', { class: 'tablewrap' }, el('table', {}, el('tbody', {}, sets.slice(0, 200).map(([id, list]) => {
    const i = cat.findItem(state, id);
    const lines = list.map((j) => el('div', { class: 'row qline' }, el('div', { class: 'grow' }, `${DOING[j.type]} ${name(j.mp)}`, j.error && el('div', { class: j.status === 'done' ? 'muted' : 'error' }, j.error)), i && extra(j, i)));
    return el('tr', {}, el('td', {}, own ? own(list, i, lines) : [el('b', {}, i?.title || 'Deleted item'), lines]));
  }))))]; };
  const by = (...st) => state.jobs.filter((j) => st.includes(j.status));
  const drop = (j) => button('Dismiss', () => act('cancelJob', { id: j.id }));
  const waiting = [...new Set(by('needs you', 'failed').map((j) => j.itemId))].filter((id) => canFinish(id).length);
  // Everything one item needs, in one row. Its marketplaces can still be opened one by one.
  const names = (list) => list.map((j) => name(j.mp)).join(' and ');
  const needs = (list, i, lines) => {
    const fix = canFinish(i?.id), odd = list.some((j) => !fix.includes(j)), risky = list.some((j) => j.type === 'delist' || j.pressed), ids = list.map((j) => j.id);
    if (odd && list.length === 1) return [el('b', {}, i?.title || 'Deleted item'), lines, !i && button('Dismiss', () => act('cancelJobs', { ids }))];
    return [el('div', { class: 'row' }, el('div', { class: 'grow' }, el('b', {}, i?.title || 'Deleted item'),
      el('div', {}, [...Map.groupBy(list, (j) => j.type)].map(([type, l]) => `${DOING[type]} ${names(l)}`).join('. ')),
      [...Map.groupBy(list.filter((j) => j.error), (j) => j.error)].map(([why, l]) => el('div', { class: 'error' }, list.length > 1 ? `${names(l)}: ${why}` : why))),
    fix.length > 0 && button(fix.length > 1 ? `Fix and list ${fix.length === 2 ? 'both' : `all ${fix.length}`}` : 'Fix and list', () => finishFrom([i.id]), 'primary'),
    fix.length > 0 && button('Try again', async () => { for (const j of fix) await act('retryJob', { id: j.id }); act('runNow'); }),
    button('Dismiss', () => (risky ? clearQueue(list) : act('cancelJobs', { ids })))),
    i && list.length > 1 && el('details', { open: openRows.has(i.id) || odd, ontoggle: (e) => openRows[e.target.open ? 'add' : 'delete'](i.id) }, el('summary', { class: 'muted' }, 'One marketplace at a time'), lines)];
  };
  const waits = by('waiting').length, parts = [
    group('Needs you', by('needs you', 'failed'), (j, i) => [
      j.type !== 'delist' && j.mp !== 'ebay' && !j.pressed && [button(`Finish on ${name(j.mp)}`, () => editor(i, null, { jobs: [j] })), button(`Open ${name(j.mp)}`, () => act('finishJob', { id: j.id }), 'plain')],
      j.type !== 'delist' && j.pressed && [link('Open my listings', state.settings.markets[j.mp].listUrl), button('It isn’t there: list it again', async () => { if (confirm(`Have you checked ${name(j.mp)}? If it is up after all, this lists it twice.`)) { await act('retryJob', { id: j.id, again: true }); act('runNow'); } })],
      j.type !== 'delist' && button('I listed it', () => act('markListed', { id: i.id, mp: j.mp })),
      j.type === 'delist' && link('Open listing', i.links[j.mp]?.url || state.settings.markets[j.mp].listUrl),
      j.type === 'delist' && button('I removed it', async () => { await act('markDelisted', { id: i.id, mp: j.mp }); act('cancelJob', { id: j.id }); }),
      button(j.pressed ? 'Look for it again' : 'Try again', async () => { await act('retryJob', { id: j.id }); act('runNow'); }), drop(j)], needs,
      el('div', { class: 'row', style: 'margin-bottom:10px' }, waiting.length > 0 && button(waiting.length > 1 ? `Go through all ${waiting.length}` : 'Start', () => finishFrom(waiting), 'primary'), el('span', { class: 'muted grow' }, waiting.length > 0 && 'One item at a time, with all of its marketplaces together.'), button('Clear all', () => clearQueue(by('needs you', 'failed'))))),
    group('Waiting', by('waiting', 'running'), (j) => [el('span', { class: 'muted' }, j.status === 'running' ? (doing?.id === j.id ? doing.step : 'Working on it') : j.runAt > Date.now() ? new Date(j.runAt).toLocaleString() : 'Next up'), (j.status === 'waiting' ? waits > 1 : doing?.id === j.id && !doing.sent) && cat.canSkip(j) && skipIt('skipJob', { id: j.id }), j.status === 'waiting' && drop(j)]),
    group('Done', by('done').reverse().slice(0, 50), (j) => el('span', { class: 'muted' }, ago(j.endedAt || j.runAt))),
  ].filter(Boolean);
  return [el('div', { class: 'top' }, el('div', { class: 'heading' }, el('h1', {}, 'Listings'), el('p', { class: 'muted' }, 'Where your items are listed, and what’s queued')), button('Run now', () => act('runNow', {}, 'Working through the queue.')), button('List items', () => go('inventory'), 'primary')),
    el('button', { type: 'button', class: 'bigway', onclick: () => go('bulk') }, icon(ICONS.todo), el('span', { class: 'grow' }, el('b', {}, 'Bulk Listing'), el('span', { class: 'muted' }, 'Add photos of many items and let AI write all the listings')), icon('m9 6 6 6-6 6')),
    coverage(), drafts > 0 && el('div', { class: 'row', style: 'margin-top:12px' }, el('span', { class: 'muted' }, `${plural(drafts, 'item')} ${drafts === 1 ? 'isn’t' : 'aren’t'} listed anywhere yet.`), button('Show them', showDrafts)), !parts.length && el('h2', {}, 'Queue'), ...(parts.length ? parts.flat() : [el('div', { class: 'panel empty' }, 'Nothing queued. Select items in Inventory to list or remove them.')])];
}

// The same page on a phone or the web app, where your computer does the work.
const ASKED = { waiting: ['wait', 'In line on your computer'], running: ['wait', 'Listing now'], done: ['good', 'Listed'], 'needs you': ['bad', 'Needs you'], failed: ['bad', 'Didn’t go up'] };
function viewAsks() {
  const shown = state.asks.filter((a) => !a.stop && a.status !== 'cancelled' && cat.findItem(state, a.itemId)), drafts = state.items.filter((i) => stage(i) === 'draft').length;
  const line = (a) => {
    const i = cat.findItem(state, a.itemId), later = a.status !== 'done' && a.runAt > Date.now(), up = i.markets.includes(a.mp);
    const [tone, text] = later ? ['off', new Date(a.runAt).toLocaleString()] : up ? ASKED.done : ASKED[a.status] || ['wait', a.pc ? 'Getting photos ready' : 'Waiting for your computer'];
    return el('div', { class: 'askline' }, el('div', { class: 'row' }, el('b', { class: 'grow' }, name(a.mp)), el('span', { class: `state ${tone}` }, text)), !up && a.error && el('p', { class: 'error' }, a.error),
      !up && el('div', { class: 'row' }, ['needs you', 'failed'].includes(a.status) && [button('Fix it', () => editor(i), 'primary'), button('Try again', () => queueListing([{ ids: [i.id], mp: a.mp }], Date.now()))], a.status !== 'running' && button(cat.askOpen(a) ? 'Cancel' : 'Dismiss', () => act('askStop', { ids: [a.id] }), 'plain')));
  };
  const group = (title, list) => { const sets = [...Map.groupBy(list, (a) => a.itemId)]; return sets.length > 0 && [el('h2', {}, `${title} (${sets.length})`), ...sets.slice(0, 100).map(([id, all]) => { const i = cat.findItem(state, id); return el('div', { class: 'panel ask' }, el('span', { class: 'shot' }, i.d.photos[0] && photo(i.d.photos[0])), el('div', { class: 'grow' }, el('b', {}, i.title), all.map(line))); })]; };
  const done = (a) => a.status === 'done' || cat.findItem(state, a.itemId).markets.includes(a.mp), bad = (a) => !done(a) && ['needs you', 'failed'].includes(a.status), open = shown.filter((a) => !done(a) && !bad(a));
  const parts = [group('Needs you', shown.filter(bad)), group('On the way', open), group('Listed', shown.filter(done).reverse())].filter(Boolean).flat();
  return [el('div', { class: 'top' }, el('div', { class: 'heading' }, el('h1', {}, 'Listings'), el('p', { class: 'muted' }, 'What you sent to your computer to list')), button('Pick items to list', showDrafts, 'primary')),
    el('button', { type: 'button', class: 'bigway', onclick: () => go('bulk') }, icon(ICONS.todo), el('span', { class: 'grow' }, el('b', {}, 'Bulk Listing'), el('span', { class: 'muted' }, 'Add photos of many items and let AI write all the listings')), icon('m9 6 6 6-6 6')),
    open.some((a) => !a.pc) && el('p', { class: 'muted' }, 'Your computer picks these up within about a minute, while the browser with Flow State is open and signed in to the same account.'),
    drafts > 0 && el('p', { class: 'muted' }, `${plural(drafts, 'item')} ${drafts === 1 ? 'isn’t' : 'aren’t'} listed anywhere yet.`),
    ...(parts.length ? parts : [el('div', { class: 'panel empty' }, 'Nothing sent yet. Pick items from your inventory, or open one and press Post now.')])];
}

// ---------- Automations ----------

const BOLT = 'M13 2 4 14h7l-1 8 9-12h-7Z', AUTO_ART = { ebay: 'm12 3 8 4.500v9L12 21l-8-4.500v-9ZM4 7.500l8 4.500 8-4.500M12 12v9', mercari: 'M5 8h14l1 13H4ZM8.500 11V7a3.500 3.500 0 0 1 7 0v4', depop: 'm8 4-5 3 2 4 2-1v10h10V10l2 1 2-4-5-3c-.600 1.500-2 2.500-4 2.500S8.600 5.500 8 4Z', poshmark: 'M12 7.500V9L3 15.500V18h18v-2.500L12 9M9.500 6A2.500 2.500 0 1 1 12 7.500' };
let autoPane = 'rules', logPage = 0;
const onOff = (...a) => { const c = check(...a), box = c.querySelector('input'); box.classList.add('switch'); box.setAttribute('role', 'switch'); return c; };
const shopMark = (mp) => el('span', { class: `shopmark ${mp}` }, el('span', { class: 'mark', 'aria-hidden': 'true' }, mp === 'ebay' ? [...'ebay'].map((c) => el('i', {}, c)) : name(mp)[0]), el('b', { class: mp === 'ebay' ? 'hush' : '' }, name(mp)));
const RULE = { share: 'Share my closet to followers', follow: 'Follow people who follow me', offer: 'Send offers to people who liked an item', relist: 'Relist older items' };
// Which offers from buyers to take. Only the boxes the chosen rule uses are shown.
function acceptRow(mp, v) {
  const id = `${mp}.accept`, box = (k, before, after, props) => el('label', { class: 'check' }, before, el('input', { name: `${id}.${k}`, type: 'number', value: v[k] ?? '', ...props }), el('span', {}, after));
  const on = onOff(`${id}.on`, 'Accept good offers from buyers', v.on), by = select(`${id}.by`, [['price', 'By my price'], ['profit', 'By profit'], ['amount', 'By exact amount']], v.by);
  const percent = box('percent', 'At least', '% of my price', { min: 5, max: 100 }), profit = box('profit', 'At least', '% profit on what I paid', { min: 0, max: 1000 }), amount = box('amount', '$', '', { min: 0.01, step: 0.01 }), note = el('p', { class: 'muted' });
  const show = () => {
    percent.hidden = by.value !== 'price'; profit.hidden = by.value !== 'profit'; amount.hidden = by.value === 'price';
    amount.lastChild.textContent = by.value === 'profit' ? 'or more if I haven’t entered what I paid' : 'or more';
    amount.querySelector('input').required = by.value === 'amount' && on.querySelector('input').checked;
    note.textContent = { price: 'On a $50 item, 75% takes offers of $37.50 or more.', profit: 'If you paid $20, 50% takes offers of $30 or more, before fees. Leave the $ box empty to skip items with no cost.', amount: 'The same amount counts for every item, so $20 also takes $20 on a $100 item.' }[by.value];
  };
  by.setAttribute('aria-label', 'Accept offers'); by.onchange = show; on.onchange = show; show();
  return el('div', { class: 'arule' }, el('div', { class: 'awhat' }, on, note,
    el('p', { class: 'muted' }, mp === 'depop' ? 'The buyer still has to pay after you accept.' : 'Accepting is a sale you have to honor.', ' Flow State looks every 5 minutes, and never accepts less than you paid. ', mp === 'ebay' ? ['It works through eBay’s official connection.', !keys.ebayRefresh && ' That isn’t connected yet.'] : [`It learns of offers from ${name(mp)}’s emails, so keep those switched on in ${name(mp)}.`, !state.mail.on && ' Gmail isn’t connected yet.'])), el('div', { class: 'afields' }, by, percent, profit, amount, box('cap', '', 'a day at most', { min: 1 })));
}
// History, newest first, a page at a time.
function autoLog() {
  const pages = Math.max(1, Math.ceil(state.log.length / 20)); logPage = Math.min(logPage, pages - 1);
  const turn = (by, label, d) => el('button', { type: 'button', disabled: by < 0 ? !logPage : logPage >= pages - 1, 'aria-label': label, onclick: () => { logPage += by; drawLog(); } }, icon(d));
  return !state.log.length ? el('div', { class: 'panel empty' }, icon(BOLT), 'Nothing has run yet.') : [
    el('div', { class: 'tablewrap autolog' }, el('table', {}, el('tbody', {}, state.log.slice(logPage * 20, (logPage + 1) * 20).map((l) => el('tr', {}, el('td', {}, MARKETS[l.mp] ? shopMark(l.mp) : l.mp || 'In person'), el('td', { class: l.bad ? 'error' : '' }, l.message), el('td', { class: 'muted' }, ago(l.at))))))),
    pages > 1 && el('div', { class: 'row fpages' }, el('span', { class: 'muted grow' }, `Showing ${logPage * 20 + 1} to ${Math.min(state.log.length, (logPage + 1) * 20)} of ${state.log.length}`), turn(-1, 'Newer', 'm15 6-6 6 6 6'), el('span', { class: 'muted' }, `${logPage + 1} of ${pages}`), turn(1, 'Older', 'm9 6 6 6-6 6'))];
}
const drawLog = () => $('autolog')?.replaceChildren(...[autoLog()].flat().filter(Boolean));
function viewAuto() {
  const s = state.settings;
  const f = el('form', { onsubmit: (e) => {
    e.preventDefault();
    const x = f.elements, rules = {};
    for (const [mp, rs] of Object.entries(s.rules)) rules[mp] = Object.fromEntries(Object.entries(rs).map(([r, v]) => [r, Object.fromEntries(Object.keys(v).map((k) => [k, k === 'on' ? x[`${mp}.${r}.on`].checked : x[`${mp}.${r}.${k}`].value]))]));
    act('saveSettings', { settings: { rules, paused: x.paused.checked, browserOk: x.browserOk.checked, autoDelist: Object.fromEntries(MARKET_IDS.filter((m) => MARKETS[m].mode !== 'assist').map((m) => [m, x[`del.${m}`].checked])) } }, 'Automations saved.');
  } },
  el('div', { class: 'panel aline' }, el('div', { class: 'awhat' }, onOff('paused', 'Pause all automations', s.paused), el('p', { class: 'muted' }, 'Temporarily stop all automated actions.'))),
  el('div', { class: 'panel aline' }, icon('M5 5h14v11H5ZM2 19h20'), el('div', { class: 'grow' }, el('h3', {}, 'Browser automation on Poshmark, Mercari and Depop'),
    el('p', { class: 'muted' }, 'These sites have no open seller connection, so Flow State presses the buttons in your signed-in browser. Poshmark’s guidelines don’t allow automated sharing or following, and the other sites restrict bots too. Your account could be limited or closed.')),
    el('div', { class: 'awhat arisk' }, onOff('browserOk', 'I understand the risk', s.browserOk), el('p', { class: 'muted' }, 'Allow browser automation.'))),
  el('div', { class: 'panel aline' }, icon('M3 12V4h8l10 10-8 8ZM7.500 8h.01'), el('div', { class: 'grow' }, el('h3', {}, 'Remove sold items automatically'), el('p', { class: 'muted' }, 'Vinted and Facebook always need you: you’ll get a link to each listing.')),
    el('div', { class: 'ashops' }, MARKET_IDS.filter((m) => MARKETS[m].mode !== 'assist').map((m) => check(`del.${m}`, shopMark(m), s.autoDelist[m])))),
  Object.entries(s.rules).map(([mp, rs]) => el('div', { class: 'panel ashop' }, el('div', { class: 'aface' }, el('h3', {}, shopMark(mp)), AUTO_ART[mp] && icon(AUTO_ART[mp])), el('div', { class: 'arules' }, Object.entries(rs).map(([r, v]) => r === 'accept' ? acceptRow(mp, v) : el('div', { class: 'arule' },
    el('div', { class: 'awhat' }, onOff(`${mp}.${r}.on`, mp !== 'ebay' && r === 'relist' ? 'Queue older items for me to relist' : RULE[r], v.on)),
    el('div', { class: 'afields' }, [['percent', '% off'], ['days', 'days old'], ['cap', 'a day at most']].filter(([k]) => k in v).map(([k, l]) => el('label', { class: 'check' }, el('input', { name: `${mp}.${r}.${k}`, type: 'number', value: v[k] }), el('span', {}, l))))))))),
  el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Save automations')));
  // Both stay on the page, so looking at the history never loses a change you haven't saved.
  const log = el('div', { id: 'autolog' }), tabs = el('div', { id: 'auto-tabs' });
  const pick = (id) => { autoPane = id; f.hidden = id !== 'rules'; log.hidden = id === 'rules'; if (!log.hidden) log.replaceChildren(...[autoLog()].flat().filter(Boolean)); tabs.replaceChildren(segments('Automations', [['rules', [icon(BOLT), 'Automations']], ['history', [icon('M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z'), 'History']]], id, (x) => { logPage = 0; pick(x); tabs.querySelector('[aria-pressed=true]').focus(); })); };
  pick(autoPane);
  return [el('div', { id: 'auto', class: PHONE ? '' : 'glowpage' }, el('div', { class: 'top' }, el('div', { class: 'heading' }, el('h1', {}, 'Automations'), el('p', { class: 'muted' }, 'Set it and let Flow State handle the repetitive tasks for you.'))), tabs, f, log)];
}

// ---------- Finances and Analytics ----------

const dates = ['', '']; let days = '90'; // shared by both pages
const span = () => cat.daysSpan(days, dates);
const moneyReport = () => cat.report(state, ...span());
const moneyGaps = (r) => [r.unpriced && `${r.unpriced} sale${r.unpriced > 1 ? 's have no price and aren’t' : ' has no price and isn’t'} counted in revenue.`, r.uncosted && `${r.uncosted} priced sale${r.uncosted > 1 ? 's have' : ' has'} no item cost, so profit may look too high.`].filter(Boolean).join(' ');
const gapsRow = (r) => (r.unpriced > 0 || r.uncosted > 0) && el('div', { class: 'row', style: 'margin-top:12px' }, el('span', { class: 'muted' }, moneyGaps(r)), r.uncosted > 0 && button('Add costs', () => costDialog('sold')));
/** A list of periods that ends with Pick dates, which shows a first and last day to choose. */
function periodPicker(list, now, dates, change) {
  const range = select('days', [...list, ['dates', 'Pick dates']], now);
  range.setAttribute('aria-label', 'Period'); range.onchange = () => { if (range.value === 'dates' && !dates[0]) dates.fill(today()); change(range.value); render(); };
  const date = (n, label) => el('input', { type: 'date', class: 'date', value: dates[n], max: today(), 'aria-label': label, onchange: (e) => { if (!e.target.value) return; dates[n] = e.target.value; if (dates[0] > dates[1]) dates.fill(e.target.value); render(); } });
  return now === 'dates' ? el('div', { class: 'row' }, range, el('div', { class: 'row dates' }, date(0, 'From'), el('span', { class: 'muted' }, 'to'), date(1, 'To'))) : range;
}
const daysPicker = () => periodPicker([['1', 'Today'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['365', 'Last 12 months'], ['0', 'All time']], days, dates, (v) => { days = v; });

let place = ''; // the state picked on the map
function shippedMap() {
  const p = byPlace(state, ...span()), by = p.states.some((x) => x.revenue) ? 'revenue' : 'sales', most = Math.max(1, ...p.states.map((x) => x[by])), at = p.states.find((x) => x.st === place);
  const pick = (st) => { place = st === place ? '' : st; const y = scrollY; render(); scrollTo(0, y); document.querySelector(`.usmap [data-st="${st}"]`)?.focus({ preventScroll: true }); };
  const sums = (x) => (x.revenue ? `${usd(x.revenue)} · ${x.sales} sold` : `${x.sales} sold`);
  const tile = ([st, [full, col, row]]) => {
    const x = p.states.find((y) => y.st === st), spot = `grid-area:${row} / ${col}`;
    if (!x) return el('span', { style: spot, title: full }, st);
    const share = Math.round(45 + (x[by] / most) * 55); // even the smallest stands out from a state with none
    const b = el('button', { type: 'button', 'aria-pressed': String(st === place), 'aria-label': `${full}: ${sums(x)}`, title: `${full}: ${sums(x)}`, style: `${spot};--share:${share}%`, onclick: () => pick(st) }, st, el('b', {}, x.sales));
    b.dataset.st = st; return b;
  };
  const missing = p.total - p.known;
  return [el('h2', {}, 'Where your sales shipped'), el('section', { class: 'panel' },
    p.states.length > 0 && [el('p', { class: 'muted' }, `Each number is items sold. A stronger color means more ${by === 'revenue' ? 'money' : 'items'}. Pick a state to see its cities.`),
      el('div', { class: 'shipped' }, el('div', { class: 'usmap', role: 'group', 'aria-label': 'Sales by state' }, Object.entries(STATES).map(tile)),
        el('div', { class: 'spots' }, el('div', { class: 'row' }, el('h3', { class: 'grow' }, at ? at.name : 'All states'), at && button('All states', () => pick(at.st), 'plain')), at && el('p', { class: 'muted' }, sums(at)),
          bars((at ? at.cities : p.states).map((x) => [x.name, x[by], sums(x)]))))],
    missing > 0 && el('div', { class: 'row', style: p.states.length ? 'margin-top:14px' : '' }, el('span', { class: 'muted grow' }, `${p.known ? `${p.known} of ${p.total} sales are on the map.` : 'No locations found yet.'} Cities and states come from ${TELLS.map(name).join(' and ')} sale emails. Other marketplaces leave them out.`)),
    el('div', { class: 'row', style: p.states.length || missing ? 'margin-top:14px' : '' }, el('span', { class: 'muted grow' }, !p.typed ? 'Flow State can check your sale emails for you, or you can type in what you shipped to each state. You can do both.' : days === '0' ? `Includes ${plural(p.typed, 'item')} you typed in.` : `The ${plural(p.typed, 'item')} you typed in have no dates, so they only show under All time.`),
      p.typed > 0 && days !== '0' && button('Show all time', () => { days = '0'; render(); }, 'plain'),
      slow('Check automatically', 'Reading emails…', () => withGmail('The map gets cities and states from your shops’ sale emails, so this device needs to read them.', 'insights', async () => { const n = await send('findPlaces'); await refresh(); render(); toast(n ? `Found where ${plural(n, 'sale')} went.` : 'No new locations found in your emails.'); })), button(p.typed ? 'Edit what I typed' : 'Type in states', shippedDialog)))];
}
function shippedDialog() {
  const found = new Map(byPlace({ ...state, shipped: [] }, 0, Infinity).states.map((x) => [x.st, x.sales])), typed = new Map(state.shipped.map((x) => [x.id, x]));
  let edited = false;
  const box = (st, key, label, props) => el('input', { type: 'number', name: `${st}.${key}`, min: 0, value: typed.get(st)?.[key] || '', 'aria-label': `${STATES[st][0]}, ${label}`, ...props });
  const f = el('form', { oninput: () => { edited = true; }, onsubmit: async (e) => {
    e.preventDefault(); const x = f.elements;
    if (!await act('saveShipped', { rows: Object.keys(STATES).map((id) => ({ id, sales: x[`${id}.sales`].value, revenue: x[`${id}.revenue`].value })) }, 'Map saved.')) return;
    closeModal(); days = '0'; await refresh(); render();
  } },
  el('p', { class: 'muted' }, 'Fill in the states you want and leave the rest empty. These are added to what Flow State found by itself, so leave those out. Only this map changes, not your sales or Finances.'),
  el('div', { class: 'typed' }, el('b', {}, 'State'), el('b', {}, 'Items'), el('b', {}, 'Money ($)'),
    Object.entries(STATES).sort((a, b) => a[1][0].localeCompare(b[1][0])).map(([st, [full]]) => [el('span', {}, full, found.has(st) && el('small', { class: 'muted' }, `${found.get(st)} found`)), box(st, 'sales', 'items shipped', { step: 1, inputmode: 'numeric' }), box(st, 'revenue', 'money, optional', { step: 0.01, inputmode: 'decimal', placeholder: 'Optional' })])),
  el('div', { class: 'foot stay' }, el('button', { class: 'primary' }, 'Save'), button('Cancel', () => leaveModal())));
  modal('Where you shipped', f); guard = () => !edited || confirm('Close without saving what you typed?');
}

function viewInsights() {
  const r = moneyReport(), sold = cat.soldPatterns(state, ...span());
  const markets = Object.entries(r.byMarket).sort((a, b) => b[1].revenue - a[1].revenue), months = Object.entries(r.byMonth).sort().slice(-24);
  const month = (m, o) => new Date(`${m}-15T12:00:00`).toLocaleDateString('en-US', o);
  const NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], one = { name: 'Items sold', color: 'var(--accent)' }, many = (n) => n.toLocaleString('en-US');
  const chart = (title, note, body) => el('section', { class: 'panel' }, el('h3', {}, title), note && el('p', { class: 'muted' }, note), el('div', { style: 'margin-top:12px' }, body));
  return [
    el('div', { class: 'top' }, el('div', { class: 'heading' }, el('h1', {}, 'Analytics'), el('p', { class: 'muted' }, 'What sells, and where')), daysPicker()),
    tiles([['Items sold', r.sales], ['Average sale', usd(r.average)], ['Sell-through', `${r.sellThrough}%`], ['Usual time to sell', sold.wait == null ? '–' : plural(sold.wait, 'day')]]),
    r.unpriced > 0 && el('p', { class: 'muted' }, moneyGaps({ unpriced: r.unpriced })),
    !r.sales && el('div', { class: 'panel empty', style: 'margin-top:12px' }, 'No sales in this period.'),
    months.length > 0 && [el('h2', {}, 'Revenue and profit by month'), el('div', { class: 'panel' }, el('p', { class: 'muted' }, 'Profit here is before the expenses you add in Finances.'), columnChart(months.map(([m, v]) => ({ label: month(m, { month: 'short' }), full: month(m, { month: 'long', year: 'numeric' }), values: [v.revenue, v.profit] })), [{ name: 'Revenue', color: 'var(--gray)' }, { name: 'Profit', color: 'var(--accent)' }], { title: 'Revenue and profit by month', show: usd, short: whole }))],
    r.sales > 0 && el('div', { class: 'charts' },
      markets.length > 0 && chart('Revenue by marketplace', '', bars(markets.map(([m, v]) => [name(m), v.revenue, `${usd(v.revenue)} · ${v.sales} sold`]))),
      sold.brands.length > 0 && chart('Best-selling brands', '', bars(sold.brands.map((x) => [x.name, x.sales, `${x.sales} sold · ${usd(x.revenue)}`]))),
      sold.prices.some((x) => x.n) && chart('What people pay', 'Items sold in each price range.', columnChart(sold.prices.map((x) => ({ label: x.label.replace(' to ', '–'), full: x.label, values: [x.n] })), [one], { title: 'Items sold by price', show: many, short: many })),
      chart('Busiest days', 'Items sold on each day of the week.', columnChart(sold.days.map((n, d) => ({ label: NAMES[d].slice(0, 3), full: NAMES[d], values: [n] })), [one], { title: 'Items sold by day of the week', show: many, short: many }))),
    ...shippedMap(),
  ].flat();
}
const PARTS = { cost: ['Cost of items sold', '#d9822b'], fees: ['Marketplace fees', '#3b8fe0'], shipping: ['Postage', '#178a66'], expenses: ['Expenses', '#d6568f'], profit: ['Profit you kept', '#8b5cf6'] };
function moneyCharts(r) {
  if (!r.revenue && !r.expenses) return [];
  const [from, to] = span(), spans = cat.moneyOverTime(state, from, to);
  const date = (t, o) => new Date(t).toLocaleDateString('en-US', o), day = { month: 'short', day: 'numeric' }, byYear = !from && spans.length > 1 && spans[1].to - spans[1].from > 40 * 86400000;
  const short = from && to - from <= 121 * 86400000;
  const points = spans.map((s) => ({ values: [s.revenue, s.profit], label: date(s.from, short ? day : byYear ? { year: 'numeric' } : { month: 'short' }), full: short ? `${date(s.from, day)} to ${date(s.to, day)}` : date(s.from, byYear ? { year: 'numeric' } : { month: 'long', year: 'numeric' }) }));
  const types = Object.entries(r.byExpense).sort((a, b) => b[1] - a[1]);
  return [
    el('h2', {}, 'Revenue and profit over time'), el('div', { class: 'panel' }, columnChart(points, [{ name: 'Revenue', color: 'var(--gray)' }, { name: 'Net profit', color: 'var(--accent)' }], { title: 'Revenue and net profit over time', show: usd, short: whole })),
    r.revenue > 0 && [el('h2', {}, 'Where your sales money went'), el('div', { class: 'panel' }, r.profit < 0 && el('p', {}, `You spent ${usd(-r.profit)} more than you brought in, so this shows only the spending.`), splitBar(Object.entries(PARTS).map(([k, [n, color]]) => ({ name: n, value: r[k], color })), { title: 'Where your sales money went', show: usd }))],
    types.length > 0 && [el('h2', {}, 'Expenses by type'), el('div', { class: 'panel' }, bars(types.map(([k, v]) => [k, v, usd(v)])))],
  ].flat();
}

const shortDate = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const reviewName = (r) => (r.lines.length ? `${shortDate(r.lines[0].d)} to ${shortDate(r.lines.at(-1).d)}` : r.files.map((x) => x.name).join(', '));
function statementsSection() {
  return [el('div', { class: 'row' }, el('h2', { class: 'grow' }, 'Bank statements'), state.reviews.length > 0 && button('Check a statement', () => statementDialog(), 'plain')),
    state.reviews.length ? el('div', { class: 'sales' }, state.reviews.map((r) => { const t = statementTotals(r.lines); return el('div', { class: 'need' }, el('div', { class: 'grow' }, el('b', {}, reviewName(r)), el('div', { class: 'muted' }, r.question ? `You asked: ${r.question}` : 'Overview')), el('span', { class: 'muted' }, `${usd(t.income)} in, ${usd(t.profit)} left`), button('Open', () => reviewDialog(r.id))); }))
      : el('div', { class: 'panel row' }, el('span', { class: 'muted grow' }, 'Upload a statement, and AI sorts it, adds your business spending to Finances, and asks you about any line that isn’t clear.'), button('Check a statement', () => statementDialog(), 'primary'))];
}
function statementDialog(mode = 'overview') {
  const ai = chosenAi(keys), files = el('input', { type: 'file', accept: '.pdf,.csv,.txt', multiple: true, required: true }), said = el('p', { class: 'muted', role: 'status' }), done = new Map();
  const question = el('textarea', { name: 'question', maxLength: 1000, placeholder: 'Find subscriptions I forgot about, and add up what I spent on thrift store stock', 'aria-label': 'What to look for' }), ask = el('fieldset', { hidden: true }, el('legend', {}, 'What should it look for?'), question);
  const go2 = el('button', { class: 'primary' }, 'Check it');
  let working = false, stopped = false;
  const choice = (value, label, hint, checked) => el('label', { class: 'choice' }, el('input', { type: 'radio', name: 'mode', value, checked }), el('span', {}, el('b', {}, label), el('span', { class: 'muted' }, hint)));
  const f = el('form', { onchange: () => { ask.hidden = f.elements.mode.value !== 'ask'; question.required = !ask.hidden; }, onsubmit: async (e) => {
    e.preventDefault();
    if (working) return;
    working = true; go2.disabled = true;
    try {
      const now = chosenAi(await secrets.get()), read = [], list = [...files.files];
      if (!now.key) throw new Error(noAi(now));
      for (const [n, file] of list.entries()) {
        const step = (part) => { said.textContent = `Reading ${file.name}${list.length > 1 ? ` (${n + 1} of ${list.length})` : ''}${part ? `, ${part}` : ''}. This can take a few minutes.`; };
        step();
        const key = `${file.name}|${file.size}|${file.lastModified}`; // a file already read isn't paid for twice if a later one fails
        if (!done.has(key)) done.set(key, await readStatement({ use: f.elements.mode.value === 'subs' ? 'subs' : 'read', ai: now, file, step }));
        if (stopped) return;
        read.push(done.get(key));
      }
      const { lines, doubles } = joinStatements(read);
      if (!lines.length) throw new Error('No transactions were found in that file.');
      said.textContent = `Found ${plural(lines.length, 'transaction')}. Looking them over…`;
      const b = cat.report(state, new Date(`${lines[0].d}T00:00:00`).getTime(), new Date(`${lines.at(-1).d}T23:59:59`).getTime()), asked = f.elements.mode.value === 'ask' ? question.value.trim() : '', onlySubs = f.elements.mode.value === 'subs';
      const out = onlySubs ? { summary: 'Read to look for subscriptions.', findings: [], next: [] } : await reviewStatements({ ai: now, lines, question: asked, books: { itemsSold: b.sales, revenue: b.revenue, marketplaceFees: b.fees, postage: b.shipping, itemCosts: b.cost, expenses: b.expenses } });
      if (stopped) return;
      const id = await send('addReview', { review: { ...out, lines, doubles, question: asked, files: read.map((x) => ({ name: x.name, ok: x.ok, skipped: x.skipped, n: x.lines.length })) } });
      working = false; await refresh();
      const then = () => { if (!onlySubs) return reviewDialog(id); closeModal(); go('subs'); subs.ask(); };
      const plan = planBooks(state, id);
      if (mustAsk(plan)) return booksDialog(id, then);
      if (plan.add.length || plan.already.length) { const r = await act('updateBooks', { id }, booksText); if (r) await refresh(); }
      then();
    } catch (err) { if (!stopped) { toast(err.message, true); said.textContent = ''; } } finally { working = false; go2.disabled = false; }
  } },
  field('Statements', files, 'PDF or CSV from your bank or card. You can choose several.'),
  el('fieldset', { style: 'margin-top:20px' }, el('legend', {}, 'What do you want?'), el('div', { class: 'choices' }, choice('overview', 'Overview', 'Revenue, spending and profit', mode === 'overview'), choice('subs', 'Find subscriptions', 'Then you say which are for the business', mode === 'subs'), choice('ask', 'Look for something', 'You say what to look for', false))), ask,
  el('p', { class: 'muted' }, `The statement goes to ${AIS[ai.id].name} ${viaAi(ai)}, and that account is billed. A PDF is sent whole, including your name and any account number on it. In a CSV, long numbers are removed first. Flow State keeps the sorted list, not the file.`), said,
  el('div', { class: 'foot' }, go2, button('Cancel', leaveModal)));
  modal('Check a bank statement', f);
  guard = () => { if (working && !confirm('Stop checking this statement?')) return false; stopped = true; return true; };
}
const booksText = (r) => (r.added ? `Finances updated: ${plural(r.added, 'expense')}, ${usd(r.amount)}.` : 'Finances was already up to date.') + (r.later ? ` ${plural(r.later, 'line')} left for later.` : '');
const waitingReviews = () => state.reviews.map((r) => ({ r, plan: planBooks(state, r.id) })).filter(({ plan }) => plan.add.length || plan.asks.length);
// Goes through every statement that still has something to add, one at a time.
function updateFinances() {
  const left = waitingReviews();
  if (!state.reviews.length) { statementDialog(); return toast('Upload a bank statement first. Its spending is then added for you.'); }
  if (!left.length) return toast('Finances is up to date with your statements. Upload a new one to add more.');
  const seen = new Set();
  const next = () => { const n = waitingReviews().find(({ r }) => !seen.has(r.id)); if (!n) return closeModal(); seen.add(n.r.id); booksDialog(n.r.id, next); };
  next();
}
const TWICE = {
  Inventory: ['Stock you bought', 'Finances already takes what an item cost off its sale. Adding the shopping trips too would count that money twice.'],
  Fees: ['Marketplace, payment and bank fees', 'Your sales in these dates already have fees taken off.'],
  Postage: ['Postage', 'Your sales in these dates already have postage taken off.'],
};
// Shows what a statement would add, and asks about every line that isn't clear. Nothing changes until you press the button.
function booksDialog(id, then) {
  const r = state.reviews.find((x) => x.id === id), plan = planBooks(state, id), sum = (ns) => ns.reduce((n, i) => n + r.lines[i].a, 0), answers = plan.asks.map((a) => ({ lines: [a.lines[0]], ...(a.g && a.kind === 'what' ? { g: a.g } : {}) }));
  const policy = {}, total = el('div', { class: 'panel', 'aria-live': 'polite' }), twice = {};
  const what = [['', 'Decide later'], ...SPENDING.map((g) => [g, `Business: ${g}`]), ['Sales income', 'Sales income'], ['Other income', 'Other income'], ['Personal', 'Personal'], ['Transfer', 'Transfer between my accounts']];
  // What each answer would do, so the totals below always match what the button does.
  const going = () => {
    const out = new Map(), add = (g, ns) => { const x = out.get(g) || { n: 0, sum: 0 }; x.n += ns.length; x.sum -= sum(ns); out.set(g, x); };
    for (const x of plan.add) add(x.g, [x.n]);
    plan.asks.forEach((a, i) => { if (SPENDING.includes(answers[i].g)) add(answers[i].g, a.lines); });
    return out;
  };
  const draw = () => {
    const all = going();
    for (const g of plan.twice) twice[g].hidden = !all.has(g);
    const list = [...all].filter(([g]) => !plan.twice.includes(g) || policy[g] === 'add'), later = answers.reduce((n, a, i) => n + (!a.g && !a.same && !a.skip ? plan.asks[i].lines.length : 0), 0);
    total.replaceChildren(el('h3', {}, 'What gets added'), ...(list.length ? list.map(([g, x]) => el('div', { class: 'row' }, el('span', { class: 'grow' }, `${g} (${plural(x.n, 'line')})`), el('b', { class: 'num' }, usd(x.sum)))) : [el('p', { class: 'muted' }, 'Nothing yet.')]), ...(later ? [el('p', { class: 'muted' }, `${plural(later, 'line')} left to decide later. You are asked again next time.`)] : []));
  };
  const ask = (a, i) => {
    const l = r.lines[a.lines[0]], n = a.lines.length;
    const s = a.kind === 'same' ? select('a', [['', 'Decide later'], ['same', 'Yes, the same one'], ['add', 'No, add this one too'], ['skip', 'Leave it out']], '') : select('a', what, a.g);
    s.setAttribute('aria-label', `What was ${l.t}?`);
    s.onchange = () => { answers[i] = { lines: [a.lines[0]], ...(a.kind === 'same' ? { same: s.value === 'same', skip: s.value === 'skip', g: s.value === 'add' ? a.g : '' } : { g: s.value }) }; draw(); };
    return el('div', { class: 'ask row' }, el('div', { class: 'grow' }, el('b', {}, l.t), el('div', { class: 'muted' }, `${usd(sum(a.lines))}${n > 1 ? ` in ${n} lines, first on ` : ' on '}${shortDate(l.d)}`), el('div', {}, a.kind === 'same' ? `Is this the ${usd(-l.a)} expense you already have, “${a.note}” on ${shortDate(a.date)}?` : a.q || (l.a > 0 ? 'What was this money for?' : 'Was this for the business?'))), s);
  };
  for (const g of plan.twice) {
    const [title, why] = TWICE[g], was = state.settings.books?.[g]; if (was) policy[g] = was;
    twice[g] = el('fieldset', { class: 'twice' }, el('legend', {}, title), el('p', { class: 'muted' }, why), el('div', { class: 'spans' }, [['skip', 'Leave these out'], ['add', 'Add them anyway']].map(([v, t]) => el('label', {}, el('input', { type: 'radio', name: `twice-${g}`, value: v, checked: was === v, onchange: () => { policy[g] = v; draw(); } }), t))));
  }
  const f = el('form', { onsubmit: async (e) => {
    e.preventDefault();
    const open = plan.twice.find((g) => !twice[g].hidden && !policy[g]);
    if (open) { twice[open].scrollIntoView({ block: 'center' }); return toast(`Choose what to do with ${TWICE[open][0].toLowerCase()}.`, true); }
    if (!await act('updateBooks', { id, answers: { asks: answers, twice: policy } }, booksText)) return;
    await refresh(); render(); then();
  } }, plan.asks.length > 0 && [el('h2', {}, `Please check ${plural(plan.asks.length, 'line')}`), plan.asks.map(ask)], Object.values(twice), total,
  el('p', { class: 'muted' }, 'Payouts from marketplaces are not added, because Flow State already records each sale. You can take a statement back out of Finances at any time.'),
  el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Update finances'), button('Not now', then)));
  modal(`Before Finances updates: ${reviewName(r)}`, f); draw();
  $('dialog').querySelector('h1').focus({ preventScroll: true }); $('dialog').scrollTop = 0;
}
function reviewDialog(id) {
  const r = state.reviews.find((x) => x.id === id);
  if (!r) return;
  const sums = el('div', {}), rows = el('div', {}), stale = el('p', { class: 'muted', hidden: !r.changed }, 'You moved some lines since these notes were written, so amounts in them may differ from the totals above.');
  let show = 'all', count = PAGE;
  const total = () => {
    const t = statementTotals(r.lines), out = LEFT_OUT.filter((g) => t.by[g].n), spent = SPENDING.map((g) => [g, -t.by[g].sum]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    sums.replaceChildren(tiles([['Money from sales', usd(t.by['Sales income'].sum)], ...(t.by['Other income'].n ? [['Other income', usd(t.by['Other income'].sum)]] : []), ['Business spending', usd(t.spent)], ['Profit', usd(t.profit)]]),
      ...(out.length ? [el('p', { class: 'muted' }, `Not counted: ${out.map((g) => `${g} (${plural(t.by[g].n, 'line')}, ${usd(t.by[g].sum)})`).join(', ')}.`)] : []),
      ...(spent.length ? [el('h2', {}, 'Business spending'), el('div', { class: 'panel' }, bars(spent.map(([g, v]) => [g, v, usd(v)])))] : []));
  };
  const table = () => {
    const list = r.lines.map((l, n) => ({ l, n })).filter((x) => show === 'all' || x.l.g === show);
    rows.replaceChildren(list.length ? el('div', { class: 'tablewrap' }, el('table', {}, el('tbody', {}, list.slice(0, count).map(({ l, n }) => {
      const s = select('group', GROUPS.map((g) => [g, g]), l.g); s.setAttribute('aria-label', `Group for ${l.t}`);
      s.onchange = async () => { if (await act('setReviewLine', { id, n, group: s.value })) { l.g = s.value; stale.hidden = false; total(); await refresh(); books(); } else s.value = l.g; };
      return el('tr', {}, el('td', { class: 'muted' }, shortDate(l.d)), el('td', {}, l.t), el('td', { class: 'num' }, usd(l.a)), el('td', {}, s));
    })))) : el('p', { class: 'empty' }, 'No lines in this group.'), ...(list.length > count ? [button(`Show ${Math.min(PAGE, list.length - count)} more`, () => { count += PAGE; table(); }, 'more')] : []));
  };
  const pick = select('show', [['all', 'All groups'], ...GROUPS.filter((g) => r.lines.some((l) => l.g === g)).map((g) => [g, g])], show); pick.setAttribute('aria-label', 'Which group'); pick.onchange = () => { show = pick.value; count = PAGE; table(); };
  const b = r.lines.length ? cat.report(state, new Date(`${r.lines[0].d}T00:00:00`).getTime(), new Date(`${r.lines.at(-1).d}T23:59:59`).getTime()) : null;
  const checks = r.files.map((x) => el('p', { class: x.ok === false || x.skipped ? 'error' : 'muted' }, `${x.name}: ${plural(x.n, 'transaction')}. ${x.ok ? 'Matches the totals printed on the statement.' : x.ok === false ? 'This doesn’t match the totals printed on the statement, so a line may be missing or wrong.' : 'It has no printed totals to check against, so compare a few lines yourself.'}${x.skipped ? ` ${plural(x.skipped, 'line')} could not be read.` : ''}`));
  const booked = el('div', { class: 'panel row' });
  const books = () => {
    const mine = state.expenses.filter((x) => x.from === id), plan = planBooks(state, id), left = plan.add.length + plan.asks.reduce((n, a) => n + a.lines.length, 0);
    booked.replaceChildren(el('span', { class: 'grow' }, mine.length ? `${plural(mine.length, 'expense')} from this statement ${mine.length === 1 ? 'is' : 'are'} in Finances, ${usd(mine.reduce((n, x) => n + x.amount, 0))} in total.` : 'Nothing from this statement has been added to Finances.', left ? ` ${plural(left, 'line')} still waiting.` : ''),
      ...(left ? [button('Update finances', () => booksDialog(id, () => reviewDialog(id)), 'primary')] : []), ...(mine.length ? [button('Take them out', async () => { if (confirm(`Take ${plural(mine.length, 'expense')} from this statement out of Finances?`) && await act('undoBooks', { id }, 'Taken out of Finances.')) { await refresh(); reviewDialog(id); } })] : []));
  };
  total(); table(); books();
  modal(reviewName(r), sums, booked,
    b && el('p', { class: 'muted' }, `Flow State recorded ${usd(b.revenue)} in sales for the same dates. Payouts reach the bank after fees and a few days late, so the two rarely match exactly.`),
    el('h2', {}, r.question ? `You asked: ${r.question}` : 'Overview'), stale, el('p', { class: 'said' }, r.summary),
    r.findings.map((x) => el('div', { class: 'finding' }, el('b', {}, x.title), el('div', {}, x.detail), x.rows.length > 0 && el('details', { class: 'muted' }, el('summary', {}, `See ${plural(x.rows.length, 'line')}`), el('ul', {}, x.rows.map((n) => r.lines[n - 1]).map((l) => el('li', {}, `${shortDate(l.d)}: ${l.t}, ${usd(l.a)}`)))))),
    r.next.length > 0 && [el('h2', {}, 'What you could do next'), el('ul', {}, r.next.map((x) => el('li', {}, x)))],
    el('div', { class: 'row' }, el('h2', { class: 'grow' }, 'Every line'), pick), el('p', { class: 'muted' }, 'Wrong group? Change it here and the totals update, along with its expense in Finances.'), rows,
    checks, r.doubles > 0 && el('p', { class: 'muted' }, `${plural(r.doubles, 'line')} appeared in more than one file and ${r.doubles === 1 ? 'was' : 'were'} counted once.`),
    el('p', { class: 'muted' }, 'AI can sort or read a line wrong. Check it before using it for taxes.'),
    el('div', { class: 'foot' }, button('Close', closeModal, 'primary'), button('Delete', async () => { if (confirm('Delete this statement check? Expenses it already added stay in Finances.') && await act('deleteReview', { id }, 'Deleted.')) closeModal(); }, 'danger push')));
  $('dialog').className = 'wide'; $('dialog').querySelector('h1').focus({ preventScroll: true }); $('dialog').scrollTop = 0;
}

// ---------- Receipts and supplies ----------

const apiece = (n) => (n < 1 ? `${(n * 100).toFixed(1).replace(/\.0$/, '')}¢` : usd(n));
function receiptDialog() {
  const ai = chosenAi(keys), file = el('input', { type: 'file', accept: 'image/*,.pdf', required: true }), said = el('p', { class: 'muted', role: 'status' }), read = el('button', { class: 'primary' }, 'Read it');
  let working = false, stopped = false;
  modal('Add a receipt', el('form', { onsubmit: async (e) => {
    e.preventDefault(); if (working) return;
    working = true; read.disabled = true; said.textContent = 'Reading your receipt…';
    try {
      const now = chosenAi(await secrets.get()); if (!now.key) throw new Error(noAi(now));
      const r = await readReceipt({ ai: now, file: file.files[0], known: supplies(state).map((x) => x.name) });
      working = false; if (!stopped) checkReceipt(r);
    } catch (err) { if (!stopped) { toast(err.message, true); said.textContent = ''; } } finally { working = false; read.disabled = false; }
  } }, field('Receipt', file, 'A photo or PDF. Get the whole receipt in, flat and sharp.'),
  el('p', { class: 'muted' }, `The receipt goes to ${AIS[ai.id].name} ${viaAi(ai)}, and that account is billed. Flow State keeps the lines, not the picture, so keep your receipt.`), said, el('div', { class: 'foot' }, read, button('Cancel', leaveModal))));
  guard = () => { if (working && !confirm('Stop reading this receipt?')) return false; stopped = true; return true; };
}
/** Shows what was read, so nothing lands in Finances unseen. */
function checkReceipt(r) {
  const shop = el('input', { value: r.shop }), date = el('input', { type: 'date', value: r.date, required: true }), total = el('b'), again = el('div');
  const rows = r.lines.map((l) => {
    const keep = el('input', { type: 'checkbox', checked: l.type !== 'Personal', 'aria-label': `Add ${l.name}` }), what = el('input', { value: l.name, required: true, maxLength: 60 }), type = select('type', cat.EXPENSE_TYPES.map((t) => [t, t]), l.type === 'Personal' ? 'Other' : l.type);
    const qty = el('input', { type: 'number', min: 1, step: 1, value: l.qty, required: true }), amount = el('input', { type: 'number', min: 0.01, step: 0.01, value: l.amount, required: true });
    return { keep, value: () => ({ name: what.value.trim(), type: type.value, qty: qty.value, amount: Number(amount.value) }), node: el('div', { class: 'row receipt' }, keep, el('div', { class: 'grow' }, field('Item', what)), field('Type', type), field('How many', qty), field('Paid', amount)) };
  });
  const kept = () => rows.filter((x) => x.keep.checked).map((x) => x.value()), replace = el('input', { type: 'checkbox', checked: true });
  const count = () => {
    const sum = kept().reduce((n, l) => n + l.amount, 0), old = date.value && sameAs(state, { date: date.value, paid: r.paid });
    total.textContent = `${usd(sum)} of ${usd(r.paid)} goes into Finances.`;
    again.replaceChildren(...(old ? [el('label', { class: 'check' }, replace, ` Replace the ${usd(old.amount)} already in Finances (${old.note || old.type}, ${old.date}), so it isn’t counted twice`)] : []));
    again.hidden = !old;
  };
  const f = el('form', { oninput: count, onsubmit: async (e) => { e.preventDefault(); if (await act('addReceipt', { receipt: { shop: shop.value, date: date.value, paid: r.paid, lines: kept(), replace: !again.hidden && replace.checked } }, 'Receipt added.')) { closeModal(); await refresh(); render(); } } },
    !r.ok && el('p', { class: 'error' }, 'The lines didn’t add up to the total, so check them against the receipt.'), el('div', { class: 'row' }, el('div', { class: 'grow' }, field('Shop', shop)), field('Date', date, r.date ? '' : 'Not found on the receipt.')),
    ...rows.map((x) => x.node), el('p', {}, total), el('p', { class: 'muted' }, `Tax, shipping and discounts are shared over the lines. ${SUPPLY} also go in your supplies list. If you already type in what an item cost, untick Inventory lines, or they count twice.`), again,
    el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Add to Finances'), button('Cancel', closeModal)));
  count(); modal('Check your receipt', f);
}
function supplyDialog(x = {}) {
  const f = el('form', { onsubmit: async (e) => { e.preventDefault(); const v = Object.fromEntries(new FormData(f)); if (await act('addExpense', { expense: { ...v, type: SUPPLY, note: [v.shop.trim(), v.supply.trim()].filter(Boolean).join(': ') } }, 'Supply added.')) { closeModal(); await refresh(); render(); } } },
    field('What did you buy?', el('input', { name: 'supply', value: x.name || '', required: true, maxLength: 60, placeholder: 'Poly mailers 10x13', list: 'supplynames' })), el('datalist', { id: 'supplynames' }, supplies(state).map((s) => el('option', { value: s.name }))),
    el('div', { class: 'grid' }, field('How many', el('input', { name: 'qty', type: 'number', min: 1, step: 1, value: x.qty || 1, required: true })), field('Paid in total', el('input', { name: 'amount', type: 'number', min: 0.01, step: 0.01, required: true })), field('Date', el('input', { name: 'date', type: 'date', value: new Date().toLocaleDateString('en-CA'), required: true })), field('Shop', el('input', { name: 'shop', value: x.shop || '' }))),
    el('p', { class: 'muted' }, 'This also goes into Finances as an expense.'), el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Add'), button('Cancel', closeModal)));
  modal('Add a supply', f);
}
function suppliesSection() {
  const list = supplies(state);
  return [el('div', { class: 'row' }, el('h2', { class: 'grow' }, 'Supplies'), button('Add a supply', () => supplyDialog())),
    list.length ? el('div', { class: 'tablewrap supplies' }, el('table', {}, el('thead', {}, el('tr', {}, ['Item', 'Last bought', 'Paid', 'Each', ''].map((h) => el('th', {}, h)))), el('tbody', {}, list.map((x) => el('tr', {}, el('td', {}, x.name, el('div', { class: 'muted' }, `${x.shop ? `${x.shop} · ` : ''}bought ${x.times === 1 ? 'once' : `${x.times} times`}`)), el('td', {}, x.date), el('td', {}, `${usd(x.amount)} for ${x.qty}`), el('td', {}, apiece(x.each), x.was != null && apiece(x.was) !== apiece(x.each) && el('div', { class: 'muted' }, `was ${apiece(x.was)}`)), el('td', {}, button('Bought again', () => supplyDialog(x)))))))) : el('div', { class: 'panel empty' }, 'Labels, mailers, boxes and tape appear here, with when you last bought them and what you paid. Add a receipt or type one in.')];
}

function viewMoney() {
  const r = moneyReport();
  const today = new Date().toLocaleDateString('en-CA');
  const f = el('form', { class: 'row', onsubmit: (e) => { e.preventDefault(); act('addExpense', { expense: Object.fromEntries(new FormData(f)) }, 'Expense added.'); } },
    field('Date', el('input', { type: 'date', name: 'date', value: today, required: true })), field('Type', select('type', cat.EXPENSE_TYPES.map((t) => [t, t]))), field('Amount', el('input', { type: 'number', name: 'amount', min: 0.01, step: 0.01, required: true })), el('div', { class: 'grow' }, field('Note', el('input', { name: 'note' }))), el('button', { class: 'primary', style: 'align-self:end' }, 'Add'));
  return [
    el('div', { class: 'top' }, el('div', { class: 'heading' }, el('h1', {}, 'Finances'), el('p', { class: 'muted' }, 'Sales, fees, expenses and profit')), daysPicker(), button('Add a receipt', receiptDialog), button('Update finances', updateFinances, 'primary'), button('Export sales', () => {
      const q = (v) => { let t = String(v ?? ''); if (/^[=+\-@\t]/.test(t)) t = `'${t}`; return `"${t.replace(/"/g, '""')}"`; };
      const rows = state.sales.filter((s) => s.kind === 'sale' && ['open', 'done'].includes(s.state)).map((s) => [new Date(s.foundAt).toLocaleDateString('en-CA'), name(s.mp), s.sku, s.title, s.price, s.fee, s.shipping, cat.findItem(state, s.itemId)?.d.cost]);
      download('tinyhub-sales.csv', new Blob([`\uFEFF${[['date', 'marketplace', 'sku', 'title', 'sold for', 'fees', 'postage', 'cost'], ...rows].map((x) => x.map(q).join(',')).join('\r\n')}`], { type: 'text/csv' }));
    })),
    tiles([['Revenue', usd(r.revenue)], ['Fees and postage', usd(r.fees + r.shipping)], ['Item costs', usd(r.cost)], ['Expenses', usd(r.expenses)], ['Net profit', usd(r.profit)]]),
    subs.panel(),
    gapsRow(r),
    ...statementsSection(),
    ...moneyCharts(r),
    el('h2', {}, 'Profit and loss'), el('div', { class: 'tablewrap' }, el('table', {}, el('tbody', {}, [['Revenue', r.revenue], ['Marketplace fees', -r.fees], ['Postage', -r.shipping], ['Cost of items sold', -r.cost], ...Object.entries(r.byExpense).map(([k, v]) => [`Expense: ${k}`, -v]), ['Net profit', r.profit]].map(([l, v]) => el('tr', {}, el('td', {}, l), el('td', { class: 'num' }, usd(v || 0))))))),
    el('p', { class: 'muted' }, 'Don’t also add an item’s cost as an Inventory expense, or it counts twice.'),
    ...suppliesSection(),
    el('h2', {}, 'Add an expense'), el('div', { class: 'panel' }, f),
    state.expenses.length > 0 && el('div', { class: 'tablewrap' }, el('table', {}, el('tbody', {}, [...state.expenses].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 200).map((e) => el('tr', {}, el('td', {}, e.date), el('td', {}, e.type), el('td', {}, e.note), el('td', { class: 'num' }, usd(e.amount)), el('td', {}, button('Delete', () => act('deleteExpense', { id: e.id })))))))),
  ].flat();
}

// ---------- Assistant ----------

let answer = null;
const BOT = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 78"><path class="b1" d="M32 14V7"/><circle class="b2" cx="32" cy="5" r="4"/><g class="arm"><rect class="b3" x="9" y="45" width="7" height="16" rx="3.500"/></g><g class="leg"><rect class="b3" x="21" y="60" width="8" height="16" rx="3"/></g><g class="leg other"><rect class="b3" x="35" y="60" width="8" height="16" rx="3"/></g><rect class="b4" x="17" y="42" width="30" height="22" rx="8"/><circle class="b2" cx="32" cy="53" r="3.500"/><rect class="b4" x="10" y="13" width="44" height="28" rx="11"/><rect class="b5" x="16" y="19" width="34" height="16" rx="8"/><g class="eyes"><circle class="b2" cx="28" cy="27" r="3"/><circle class="b2" cx="41" cy="27" r="3"/></g><g class="arm other"><rect class="b3" x="48" y="45" width="7" height="16" rx="3.500"/></g></svg>';
// The little robot that lives at the bottom of the page. It walks in, looks around, says something and goes away for a while. It stops when you leave the page.
function robotHome(lines) {
  const says = el('span', { class: 'botsays', hidden: true }), bot = el('div', { class: 'bot' }, says, toSvg(BOT)), floor = el('div', { class: 'botfloor', 'aria-hidden': 'true' }, bot);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms)), some = (a, b) => a + Math.random() * (b - a);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches, onStage = () => at > 5 && at < 90 && !bot.classList.contains('gone');
  let at = -12, line = 0, busy = false, trip = null, turn = 0; // busy: it is thinking or showing an answer, so it doesn't wander
  const place = (x) => { at = x; bot.style.left = `${x}%`; };
  const walk = async (to, called) => {
    if (busy && !called) return;
    const from = at; bot.classList.toggle('back', to < from); bot.classList.add('walk');
    trip = bot.animate([{ left: `${from}%` }, { left: `${to}%` }], { duration: Math.abs(to - from) * (called ? 60 : 150), fill: 'forwards' });
    if (await trip.finished.then(() => true, () => false)) { place(to); trip.cancel(); bot.classList.remove('walk'); }
  };
  const talk = async () => { if (busy) return; says.textContent = lines[line++ % lines.length]; says.hidden = false; await wait(3500); if (!busy) says.hidden = true; };
  (async () => {
    await wait(300);
    if (still) { place(12); if (!busy) { says.textContent = lines[0]; says.hidden = false; } return; }
    while (floor.isConnected) {
      if (busy) { await wait(300); continue; }
      if (!onStage()) { place(Math.random() < 0.5 ? -12 : 106); bot.classList.remove('gone'); }
      await walk(some(20, 75)); await talk();
      for (let n = Math.floor(some(1, 4)); n > 0 && floor.isConnected; n--) { await walk(some(10, 85)); await wait(some(800, 2500)); if (n === 2) await talk(); }
      if (Math.random() < 0.5) await walk(at < 50 ? -12 : 106); else if (!busy) { bot.classList.add('gone'); await wait(500); }
      for (let left = some(4000, 11000); left > 0 && !busy; left -= 300) await wait(300);
    }
  })();
  // Stops where it is, or hurries in if it was away, and thinks until tell() is called.
  const think = async () => {
    const mine = ++turn; busy = true;
    if (trip?.playState === 'running') { place((bot.offsetLeft / floor.clientWidth) * 100); trip.cancel(); }
    bot.classList.remove('walk', 'tell'); bot.classList.add('think'); says.replaceChildren('Hmm', ...[0, 1, 2].map(() => el('i', {}, '.'))); says.hidden = false;
    if (still) return;
    if (!onStage()) { place(at < 50 ? -12 : 106); bot.classList.remove('gone'); await walk(at < 50 ? 15 : 78, true); }
    if (mine === turn) bot.classList.remove('back');
  };
  const tell = async (words, good) => {
    const mine = ++turn; bot.classList.remove('think'); bot.classList.toggle('tell', good); says.textContent = words; says.hidden = false;
    await wait(9000); if (mine !== turn) return;
    bot.classList.remove('tell'); says.hidden = true; busy = false;
  };
  return Object.assign(floor, { think, tell });
}
function viewAssistant() {
  const { helper, name: mine } = state.settings.me, first = (mine || '').split(' ')[0], hi = first ? `Hi ${first}!` : 'Hi!', iAm = helper ? `I’m ${helper}.` : 'I’m your assistant.';
  const q = el('textarea', { placeholder: 'Ask anything about your items', 'aria-label': 'Your question', value: answer?.q || '' });
  const out = el('div', {}), robot = robotHome([`${hi} ${iAm}`, 'Ask me about your items.', 'Just stretching my legs.', 'I live here.']);
  const draw = () => {
    if (!answer) return;
    const boxes = answer.changes.map((c) => ({ c, box: el('input', { type: 'checkbox', checked: true }), item: cat.findItem(state, c.id) })).filter((x) => x.item);
    out.replaceChildren(el('div', { class: 'panel' }, el('div', { class: 'cardhead' }, icon('M4 5h16v11H9l-5 4Z'), el('h3', {}, `${helper || 'Your assistant'} says`)), el('p', { class: 'said' }, answer.reply), boxes.length > 0 && [el('h2', {}, 'Suggested changes'), boxes.map(({ c, box, item }) => el('label', { class: 'check', style: 'display:flex;margin:8px 0' }, box, el('span', {}, el('b', {}, item.title), el('br'), `${c.field}: ${item.d[c.field] ?? item[c.field] ?? ''} → ${c.value}`))),
      el('p', { class: 'muted' }, 'This changes Flow State only. Live listings are not edited.'),
      slow('Apply ticked changes', 'Applying…', async () => {
        for (const { c, box } of boxes) {
          if (!box.checked) continue;
          if (c.field === 'addLabel' || c.field === 'removeLabel') await send('bulkEdit', { ids: [c.id], change: { [c.field]: c.value } });
          else if (['price', 'cost'].includes(c.field) && !(Number(c.value) > 0)) continue;
          else await send('saveItem', { item: { id: c.id, ...(c.field === 'title' ? { title: c.value } : {}), d: c.field === 'title' ? {} : { [c.field]: c.value } } });
        }
        answer = null; render(); toast('Changes applied.');
      }, 'primary')]));
  };
  draw();
  // The last 10 questions with their answers. They stay on this device.
  const past = el('div', { class: 'panel asked', hidden: true }), readAsked = async () => (await chrome.storage.local.get('asked')).asked || [];
  const drawPast = (list) => {
    past.hidden = !list.length;
    past.replaceChildren(el('div', { class: 'cardhead' }, icon('M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z'), el('h3', { class: 'grow' }, 'Recent questions'), button('Clear', async () => { await chrome.storage.local.remove('asked'); drawPast([]); }, 'plain')),
      ...list.map((x) => el('details', {}, el('summary', {}, el('span', { class: 'grow' }, x.q), el('small', { class: 'muted' }, ago(x.at))), el('p', { class: 'said' }, x.reply), x.changes.length > 0 && el('ul', { class: 'muted' }, x.changes.map((c) => el('li', {}, `Suggested: ${c}`))))));
  };
  const remember = async () => {
    const changes = answer.changes.map((c) => `${cat.findItem(state, c.id)?.title || 'An item'}, ${c.field}: ${c.value}`), list = [{ at: Date.now(), q: answer.q, reply: answer.reply, changes }, ...await readAsked()].slice(0, 10);
    await chrome.storage.local.set({ asked: list }); drawPast(list);
  };
  readAsked().then(drawPast);
  const ideas = ['Which items have been listed longest without a price drop?', 'What sold best in the last 90 days?', 'Which items are missing a cost or a size?', 'Lower the price of my oldest items by 10%'];
  return [el('div', { id: 'assistant', class: PHONE ? '' : 'glowpage' }, el('div', { class: 'top' }, el('div', { class: 'heading' }, el('h1', {}, VIEWS.assistant[0]), el('p', { class: 'muted' }, `${hi} ${iAm} Ask about your inventory, or ask for changes and approve them here.`))),
    el('div', { class: 'panel' }, el('div', { class: 'cardhead' }, icon('M4 5h16v11H9l-5 4Z'), el('h3', {}, helper ? `Ask ${helper}` : 'Ask a question')), q,
    el('div', { class: 'ideas' }, ideas.map((x) => el('button', { type: 'button', onclick: () => { q.value = x; q.focus(); } }, x))),
    el('div', { class: 'foot' }, el('p', { class: 'muted grow' }, `Your item details are sent to ${AIS[chosenAi(keys).id].name} ${viaAi(chosenAi(keys))}.`), slow(helper ? `Ask ${helper}` : 'Ask', 'Thinking…', async () => {
      if (!q.value.trim()) throw new Error('Type a question first.');
      const { byMonth, ...summary } = cat.report(state, Date.now() - 90 * 86400000, Date.now() + 1);
      out.replaceChildren(); robot.think();
      try {
        answer = { q: q.value, ...await assist({ ai: chosenAi(await secrets.get()), name: state.settings.me.helper, question: q.value, items: state.items, summary }) };
      } catch (e) { draw(); robot.tell('Sorry, that didn’t work.', false); throw e; }
      draw(); await remember(); robot.tell(answer.changes.length ? 'Here’s what I’d change!' : 'Here’s what I found!', true); out.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, 'primary'))), out, robot, past)];
}

// ---------- My account ----------

// Each copy of Flow State holds one person's data, so your account is this copy. There is no Flow State server with everyone's accounts.
const PHONE_APP = 'https://tinyhub.us/', OLD_ADDRESS = WEB && location.hostname === 'bigskril.github.io';
// Data stays with the address it was saved under, so a device that has some syncs, then opens the new address with a one-time code.
const moving = () => OLD_ADDRESS && el('div', { class: 'panel row' }, el('div', { class: 'grow' }, el('b', {}, 'Flow State has moved to tinyhub.us'), el('p', { class: 'muted' }, canPair() ? 'Your items come along. Afterwards, add the new page to your home screen and remove the old icon.' : 'Sign in with your account here first, so your items can come along.')),
  canPair() && slow('Move this device', 'Moving…', async () => { const info = await send('syncNow'); if (info?.error || info?.ask) throw new Error(info.error || 'Sync has a question for you first. Open Settings > Phone and PC sync.'); location.assign(`${PHONE_APP}#connect=${await send('makePair')}`); }, 'primary'));
const PC_STEPS = [`Open ${PHONE_APP}download. It saves a ZIP file.`, 'Unzip it into a folder you will keep, like Documents.', 'Open your browser’s extensions page and turn on Developer mode.', 'Choose Load unpacked and pick the unzipped folder that has manifest.json in it.',
  SHARED_AI ? 'Open Flow State and create your account. That turns on AI.' : 'Open Flow State. If I gave you an AI code, paste it in Settings > AI.', 'In My Account, connect your first store.'];
const SHARE = `Flow State helps you run your reselling business. Your copy starts empty and is only yours.

Try it on a phone or computer: open ${PHONE_APP} and sign up. On a phone, add it to your home screen.

To connect your stores, add it to your browser on a PC (Chrome, Brave, Edge or Opera):
${PC_STEPS.map((x, n) => `${n + 1}. ${x}`).join('\n')}`;
const getExtension = () => modal('Get the Flow State extension', el('p', { class: 'muted' }, 'For Chrome, Brave, Edge or Opera on a PC.'), el('ol', {}, PC_STEPS.map((x) => el('li', {}, x))), el('div', { class: 'foot' }, el('a', { class: 'btn', href: `${PHONE_APP}download`, target: '_blank', rel: 'noopener' }, 'Download')));
// Fills the shape from the middle of the picture, small enough to save with your settings.
async function cropPhoto(file, width, height) {
  const m = await createImageBitmap(file), scale = Math.max(width / m.width, height / m.height), w = width / scale, h = height / scale, c = Object.assign(document.createElement('canvas'), { width, height });
  c.getContext('2d').drawImage(m, (m.width - w) / 2, (m.height - h) / 2, w, h, 0, 0, width, height);
  for (let q = 0.85; ; q -= 0.15) { const out = c.toDataURL('image/jpeg', q); if (out.length <= 60000 || q < 0.2) return out; }
}
let editMe = false;
function credits() {
  const out = el('section', { class: 'panel' }, el('h2', {}, 'AI credits'), el('p', { class: 'muted' }, 'Checking…'));
  creditsLeft(keys).then(({ left, most, admin, used }) => out.lastChild.replaceWith(admin ? el('div', {}, el('p', { class: 'left' }, el('b', {}, 'No limit')), el('p', { class: 'muted' }, `You’re the admin. ${used} used this month.`)) : el('div', {}, el('p', { class: 'left' }, el('b', {}, String(left)), ` of ${most} left this month`), el('progress', { value: left, max: most || 1, 'aria-label': 'AI credits left' }), el('p', { class: 'muted' }, 'Most AI buttons use 1 credit. A big job, like a brand search or a long statement, can use a few. Your credits start again on the 1st.'))),
    (err) => { out.lastChild.textContent = err instanceof TypeError ? 'Your credits can’t be checked right now.' : err.message; });
  return out;
}
// Being tried out: only on the test site and in the owner's own Flow State, even if this version goes live.
const tokensOn = () => TEST_SITE || canDevelop(keys);
function tokenPanel() {
  const booked = state.sales.filter((x) => cat.isBooked(x) && x.foundAt > Date.now() - 90 * 86400000), sales = booked.filter(cat.isConfirmed).slice(0, 5000).map((x) => x.id), open = booked.length - sales.length;
  const body = el('div', {}, el('p', { class: 'muted' }, 'Counting…'));
  const show = (n, price, ...extra) => body.replaceChildren(
    el('p', { class: 'left' }, el('b', {}, n.toLocaleString('en-US')), ` ${n === 1 ? 'token' : 'tokens'}, worth ${usd(n / 100)}`),
    el('p', { class: 'muted' }, n >= price ? `Enough for ${plural(Math.floor(n / price), 'AI credit')}.` : `${plural(price - n, 'more sale')} to your next AI credit.`),
    ...(open ? [el('p', { class: 'muted' }, `${plural(open, 'sale')} from the last 90 days ${open === 1 ? 'isn’t' : 'aren’t'} confirmed by the shop, so no token yet.`)] : []), ...extra.filter(Boolean));
  const label = (price) => `Trade ${price} tokens for 1 AI credit`, foot = (...x) => el('div', { class: 'foot' }, ...x);
  const waiting = (text) => show(sales.length, 2, el('p', { class: 'muted' }, text));
  // The test site shares the real server, so practice sales and trades stay in this browser and are never sent.
  const practice = () => {
    const p = { sales: 0, credits: 0, ...JSON.parse(localStorage.practice || '{}') }, n = sales.length + p.sales - p.credits * 2;
    const to = (change) => { localStorage.practice = JSON.stringify({ ...p, ...change }); practice(); };
    show(Math.max(0, n), 2, n >= 2 && foot(button(label(2), () => to({ credits: p.credits + 1 }), 'primary')), el('h3', { style: 'margin-top:18px' }, 'Practice (test site only)'),
      el('p', { class: 'muted' }, `${plural(p.sales, 'made-up sale')}, ${plural(p.credits, 'practice credit')}. None of this is real: it stays in this browser and changes no sales, credits or money.`),
      foot(button('Add 1 sale', () => to({ sales: p.sales + 1 })), button('Add 25 sales', () => to({ sales: p.sales + 25 })), button('Start over', () => to({ sales: 0, credits: 0 }), 'plain')));
  };
  if (TEST_SITE) practice();
  else if (!keys.aiCode) waiting('Sign in to trade your tokens.');
  else tinyTokens(keys, { sales }).then((r) => (r ? show(r.tokens, r.price, r.tokens >= r.price && foot(slow(label(r.price), 'Trading…', async () => { await tinyTokens(keys, { spend: true }); render(); toast('You have 1 more AI credit this month.'); }))) : waiting('Test version: trading starts once this is live.')),
    (err) => { body.replaceChildren(el('p', { class: 'muted' }, err instanceof TypeError ? 'Your tokens can’t be checked right now.' : err.message)); });
  return el('section', { class: 'panel' }, el('h2', {}, 'Tiny Tokens ', el('span', { class: 'chip' }, 'Test')), el('p', { class: 'muted' }, 'Every sale a shop confirms, on its sold page or in its email, earns 1 Tiny Token, worth 1 cent. Trade them for AI credits, which last until the end of the month. When Flow State has paid plans, tokens will pay toward those too. They can’t be cashed out.'), body);
}
// Shown until you have items, and afterwards only if you started this way.
function firstStore() {
  const { store } = state.settings.me;
  if (WEB || (state.items.length && !store)) return null;
  const read = (mp) => slow(store ? 'Read it again' : name(mp), 'Reading your store…', async () => {
    const { fresh, known } = await send('readStore', { mp });
    if (!fresh.length) return toast(known ? 'Nothing new. Everything there is already in your inventory.' : `No listings found on ${name(mp)}.`, !known);
    storeDialog(mp, fresh);
  }, 'btn');
  return el('section', { class: 'panel' }, el('h2', {}, store ? `Your first store: ${name(store)}` : 'Connect your first store'),
    el('p', { class: 'muted' }, store ? 'Read it again to add anything you’ve listed there since.' : 'Pick one and sign in on its own page. Flow State reads what you have for sale and builds your inventory from it. It changes nothing in your store.'),
    el('div', { class: 'foot' }, (store ? [store] : STORES).map(read)));
}
function storeDialog(mp, list) {
  const ticks = list.map((l) => el('input', { type: 'checkbox', checked: true, 'aria-label': l.title }));
  const add = slow('Add to inventory', 'Adding…', async () => {
    const r = await send('addStore', { mp, list: list.filter((_, n) => ticks[n].checked) });
    closeModal(); await refresh(); render(); toast(`${r.added} added${r.matched ? `, ${r.matched} matched to items you had` : ''}. Photos are being copied.`);
  }, 'primary');
  modal(`${plural(list.length, 'listing')} on ${name(mp)}`, el('p', { class: 'muted' }, 'Untick anything that isn’t yours or that you don’t want. Each item gets its title, price, first photo and link. Add costs, descriptions and more photos later.'),
    el('div', { class: 'costs' }, list.map((l, n) => el('label', { class: 'cost' }, ticks[n], el('span', { class: 'name' }, el('b', {}, l.title), el('small', { class: 'muted' }, [l.size && `Size ${l.size}`, l.brand].filter(Boolean).join(' · '))), l.price != null && el('span', {}, usd(l.price))))),
    el('div', { class: 'foot' }, add, button('Cancel', closeModal)));
}
const setMe = async (change, done) => { if (await act('saveSettings', { settings: { me: change } }, done)) { await refresh(); render(); sendProfile(); } };
const onShared = () => !!SHARED_AI && (keys.aiCode || '').startsWith(`${SHARED_AI}#`);
// Whoever runs this Flow State sees who has an account. Sent again only when something changed; if it fails, the next opening tries again.
async function sendProfile() {
  const { name, shop, photo, banner } = state.settings.me; if (!onShared() || !name) return;
  const now = JSON.stringify([keys.aiCode, name, shop, photo, banner]), { profileSent } = await chrome.storage.local.get('profileSent');
  if (profileSent === now) return;
  try { await account(SHARED_AI, 'PUT', '/profile', keys.aiCode.split('#')[1], { name, shop, photo, banner }); await chrome.storage.local.set({ profileSent: now }); } catch { /* Tried again next time. */ }
}

const findAdmin = async () => { if (await checkAdmin().catch(() => {})) { keys = await secrets.get(); renderNav(); } };

// ---------- Connect a phone ----------

const canPair = () => onShared() || (!!SHARED_AI && keys.aiServer === SHARED_AI && syncOn());
const pairButton = (cls) => slow(PHONE ? 'Connect another device' : 'Connect my phone', 'Making a code…', async () => {
  const code = await send('makePair'), shown = `${code.slice(0, 4)}-${code.slice(4)}`, url = `${PHONE_APP}#connect=${code}`; keys = await secrets.get();
  modal(PHONE ? 'Connect another device' : 'Connect your phone', el('p', {}, 'Send yourself this link and open it on the other device. It connects by itself.'),
    el('div', { class: 'foot' }, button('Copy link', () => copyText(url, 'Link copied.'), 'primary')),
    el('p', {}, 'Or open Flow State there and enter this code:'), el('code', { class: 'aicode paircode' }, shown),
    el('p', { class: 'muted' }, 'It works once, for 10 minutes. Don’t share it: whoever uses it sees your items and sales.'), el('div', { class: 'foot' }, button('Copy code', () => copyText(shown, 'Code copied.')), button('Done', closeModal)));
}, cls);
async function connect(text) {
  if (/#[\w-]{43}$/.test(text.trim())) await syncTask('syncOn', { code: text }); // the long code from your own sync server
  else {
    if ((state.items.length || syncOn()) && !confirm('This device already has Flow State data. Connect it anyway? Its items are combined with the other device’s.')) return;
    await send('usePair', { code: text }); keys = await secrets.get(); await refresh();
  }
  render(); toast('Connected. Your items are on their way.');
}
const pairForm = () => el('form', { onsubmit: async (e) => { e.preventDefault(); const b = e.target.querySelector('button'); b.disabled = true; try { await connect(e.target.elements.code.value); } catch (err) { toast(err.message, true); } finally { b.disabled = false; } } },
  field('Code from your other device', el('input', { name: 'code', placeholder: 'K7QM-4XPD', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', required: true })), el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Connect')));
function detailsForm() {
  const { me } = state.settings;
  return el('form', { onsubmit: (e) => { e.preventDefault(); const x = e.target.elements; editMe = false; setMe({ name: x.who.value, shop: x.shop.value }, 'Account saved.'); } },
    el('div', { class: 'grid' }, field('Name', el('input', { name: 'who', value: me.name, maxLength: 60, required: onShared(), autocomplete: 'name' })), field('Shop name', el('input', { name: 'shop', value: me.shop, maxLength: 60, autocomplete: 'off' }))),
    el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Save'), editMe && button('Cancel', () => { editMe = false; render(); })));
}

// ---------- Create an account, or sign in ----------

let signing = false, hasGoogle = null; // signing: the sign-in form instead of the sign-up form
async function signIn(m) {
  if (state.items.length && !onShared() && !confirm('This device already has items. They’ll be added to the account you use now. Continue?')) return;
  const r = await send('logIn', m); if (r.leaving) return; // the web version is on its way to Google
  keys = await secrets.get(); signing = false; await refresh(); render(); sendProfile(); findAdmin();
  toast(r.problem ? `You’re signed in, but sync didn’t start: ${r.problem}` : 'You’re signed in.', !!r.problem);
}
const GOOGLE = [['#4285F4', 'M22.560 12.250c0-.780-.070-1.530-.200-2.250H12v4.260h5.920c-.260 1.370-1.040 2.530-2.210 3.310v2.770h3.570c2.080-1.920 3.280-4.740 3.280-8.090z'], ['#34A853', 'M12 23c2.970 0 5.460-.980 7.280-2.660l-3.570-2.770c-.980.660-2.230 1.060-3.710 1.060-2.860 0-5.290-1.930-6.160-4.530H2.180v2.840C3.990 20.530 7.700 23 12 23z'], ['#FBBC05', 'M5.840 14.090c-.220-.660-.350-1.360-.350-2.090s.130-1.430.350-2.090V7.070H2.180C1.430 8.550 1 10.220 1 12s.430 3.450 1.180 4.930l2.850-2.220.810-.620z'], ['#EA4335', 'M12 5.380c1.620 0 3.060.560 4.210 1.640l3.150-3.150C17.450 2.090 14.970 1 12 1 7.700 1 3.990 3.470 2.180 7.070l3.660 2.840c.870-2.600 3.300-4.530 6.160-4.530z']];
const googleMark = () => { const [svg, ...rest] = GOOGLE.map(([fill, d]) => { const s = icon(d); s.style.cssText = `fill:${fill};stroke:none`; return s; }); for (const s of rest) { s.firstChild.style.fill = s.style.fill; svg.append(s.firstChild); } return svg; };
const FORM = { shop: 'M4 10v10h16V10M3 10l2-6h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0ZM10 20v-5h4v5', email: 'M3 5h18v14H3zM3 7l9 6 9-6', eye: 'M2 12s3.500-7 10-7 10 7 10 7-3.500 7-10 7S2 12 2 12ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z', closed: 'M4 4l16 16M9.900 5.200A10 10 0 0 1 12 5c6.500 0 10 7 10 7a17 17 0 0 1-3 3.800M6.500 6.800C3.600 8.600 2 12 2 12s3.500 7 10 7a10 10 0 0 0 4.500-1M9.900 9.900a3 3 0 0 0 4.200 4.200', arrow: 'M4 12h16M14 6l6 6-6 6' };
const input = (pic, label, props) => el('label', { class: 'inp' }, icon(pic), el('input', { placeholder: ' ', required: true, ...props }), el('span', {}, label)); // the label sits in the box and moves up when you type
const agreeTo = (words) => [words, ' ', link('Terms of Service', 'terms.html'), ' and ', link('Privacy Policy', 'privacy.html'), '.'];
function forgot() {
  modal('Forgot your password?', el('p', {}, 'Ask whoever shared Flow State with you for a reset link. It lets you set a new password right away.'), el('p', { class: 'muted' }, 'If you signed up with Google, use Continue with Google instead.'), el('div', { class: 'foot' }, button('OK', closeModal, 'primary')));
}
function signForm(title = 'h2') {
  const { me } = state.settings, adding = onShared(), making = adding || !signing;
  const turn = (to) => { signing = to; render(); document.querySelector('.signform [aria-pressed=true]')?.focus(); };
  const or = el('p', { class: 'or' }, 'or'), viaGoogle = [slow([googleMark(), 'Continue with Google'], 'Waiting for Google…', () => signIn({ how: 'google' })), el('p', { class: 'muted' }, agreeTo('By using Google you agree to the'))];
  const google = el('div', { class: 'viagoogle', hidden: !hasGoogle }, making ? [viaGoogle, or] : [or, viaGoogle]);
  if (hasGoogle === null) account(SHARED_AI, 'GET', '/login').then((r) => { hasGoogle = !!r.google; google.hidden = !hasGoogle; }, () => {});
  const go = async (e) => {
    e.preventDefault(); const x = e.target.elements, b = e.target.querySelector('button.primary'), was = [...b.childNodes]; b.disabled = true; b.textContent = 'One moment…';
    try { await signIn({ how: making ? 'new' : 'in', email: x.email.value, pass: x.pass.value, name: adding ? me.name : x.who?.value, shop: x.shop?.value }); } catch (err) { toast(err.message, true); } finally { b.disabled = false; b.replaceChildren(...was); }
  };
  const pass = input(ICONS.developer, 'Password', { name: 'pass', type: 'password', autocomplete: making ? 'new-password' : 'current-password', minLength: making ? 8 : null, maxLength: 200 }), box = pass.querySelector('input');
  const eye = el('button', { type: 'button', class: 'eye', 'aria-label': 'Show password', 'aria-pressed': 'false', onclick: () => { const show = box.type === 'password'; box.type = show ? 'text' : 'password'; eye.setAttribute('aria-pressed', String(show)); eye.replaceChildren(icon(show ? FORM.eye : FORM.closed)); } }, icon(FORM.closed));
  const form = el('form', { onsubmit: go },
    making && !adding && [input(ICONS.account, 'Name', { name: 'who', value: me.name, maxLength: 60, autocomplete: 'name' }), input(FORM.shop, 'Shop name (optional)', { name: 'shop', value: me.shop, maxLength: 60, required: false, autocomplete: 'organization' })],
    input(FORM.email, 'Email', { name: 'email', type: 'email', maxLength: 200, autocomplete: 'username' }), el('div', { class: 'passbox' }, pass, eye),
    making ? [el('small', {}, 'At least 8 characters.'), el('label', { class: 'check agree' }, el('input', { type: 'checkbox', name: 'agree', required: true }), el('span', {}, agreeTo('I agree to the')))] : button('Forgot password?', forgot, 'plain forgot'),
    el('button', { class: 'primary' }, adding ? 'Add sign-in' : making ? 'Create Account' : 'Sign In', icon(FORM.arrow)));
  return el('div', { class: 'signform' },
    !adding && [segments('Account', [['new', 'Create Account'], ['in', 'Sign In']], signing ? 'in' : 'new', (id) => turn(id === 'in')), el(title, {}, making ? 'Create Your Account' : 'Welcome Back'), el('p', { class: 'muted lede' }, making ? 'Get started with Flow State in seconds.' : 'Sign in and your items appear by themselves.')],
    making ? [google, form] : [form, google],
    making && el('p', { class: 'muted' }, 'Whoever runs this Flow State sees your profile and credits used, and could technically unlock your items.'),
    !adding && el('p', { class: 'swap' }, making ? 'Already have an account?' : 'New here?', ' ', button(making ? 'Sign In' : 'Create Account', () => turn(making), 'plain')),
    !making && WEB && el('details', {}, el('summary', {}, 'Have a code from your other device?'), pairForm()));
}
// The only screen a new person sees. Anyone who already has items or sync is never stopped by it.
const newHere = () => canJoin(keys) && !state.items.length && !keys.syncKey && !state.settings.me.name;
const FEATURES = [
  ['M4 8h3l2-3h6l2 3h3v11H4zM12 16.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7Z', 'Identify & Value', 'Know what it is and what it’s worth'], [ICONS.finder, 'Inventory Finder', 'Discover brands and items in demand'],
  ['M12 3c.800 5 3 7.200 9 9-6 1.800-8.200 4-9 9-.800-5-3-7.200-9-9 6-1.800 8.200-4 9-9Z', 'AI Listing Generator', 'Create listings from your photos'], ['M4 20v-6h4v6zM10 20V9h4v11zM16 20V4h4v16z', 'Business Tools', 'Track inventory, sales, expenses and more']];
const viewSignUp = () => [
  el('section', { class: 'promo' }, el('p', { class: 'tagline' }, 'The All-in-One Reseller Assistant'), el('p', { class: 'headline' }, 'Run Your Reselling Business ', el('em', {}, 'Smarter.')),
    el('p', { class: 'pitch' }, 'Identify items, find profitable inventory, create listings and manage your business, all in one place.'),
    el('ul', { class: 'features' }, FEATURES.map(([pic, title, text]) => el('li', {}, icon(pic), el('div', {}, el('b', {}, title), el('span', {}, text))))),
    el('ul', { class: 'works', 'aria-label': 'Works with' }, MARKET_IDS.map((mp) => el('li', { class: mp }, name(mp))))),
  el('section', { class: 'signup-card' }, signForm('h1'), TEST_SITE && el('div', { class: 'signform' }, slow('Skip sign-in and try it', 'Opening…', skipSignIn), el('p', { class: 'muted' }, 'Test version only. Uses made-up items on this device, with no account.')))];
async function skipSignIn() {
  await send('addItems', { items: [['Carhartt Detroit Jacket Brown L', 85, 12], ['Levis 501 Jeans Blue 32x32', 40, 8], ['Patagonia Synchilla Fleece Green M', 70, 15], ['Nike Windbreaker Black XL', 35, 6], ['Coach Leather Crossbody Bag Tan', 95, 20], ['Vans Old Skool Shoes Size 10', 30, 7]].map(([title, price, cost], n) => ({ title, sku: `T-${1001 + n}`, d: { price, cost } })) });
  await refresh();
  for (const [n, mp] of ['depop', 'ebay'].entries()) await send('markSold', { id: state.items.find((i) => i.sku === `T-${1001 + n}`).id, mp });
  await send('saveSettings', { settings: { me: { name: 'Tester' } } });
  localStorage.tester = '1'; location.reload();
}
async function endTest() {
  if (!confirm('End the test? Everything you added on this device while testing is deleted, and the sign-in page comes back.')) return;
  await chrome.storage.local.remove(['state', 'secrets', 'aiLog', 'asked']); delete localStorage.tester; location.reload();
}
/** Opened from a reset link made in Developer > People. */
async function resetForm(code) {
  try {
    const { email } = await send('resetPassword', { code });
    modal('New password', el('p', { class: 'muted' }, `For ${email}. Every device signed in to it is signed out.`), el('form', { onsubmit: async (e) => { e.preventDefault(); if (await act('resetPassword', { code, email, pass: e.target.elements.pass.value }, 'Password changed. Sign in with it now.')) { closeModal(); signing = true; render(); } } }, password('pass', 'New password', 'new-password', 'At least 8 characters.'), el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Save password'))));
  } catch (err) { toast(err.message, true); }
}
const watchCall = (method, path = '/watch', body) => account(SHARED_AI, method, path, keys.aiCode.split('#')[1], body);
const thisPhone = async () => (await (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription()) || null;
async function phoneAlerts(on, key) {
  const old = await thisPhone();
  if (!on) { if (old) { await watchCall('DELETE', '/watch/phone', { endpoint: old.endpoint }); await old.unsubscribe(); } return; }
  if (await Notification.requestPermission() !== 'granted') throw new Error('Your phone is blocking alerts from Flow State. Allow notifications for it in your phone’s settings, then try again.');
  const sub = old || await (await navigator.serviceWorker.ready).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }), { endpoint, keys: k } = sub.toJSON();
  if (!(await watchCall('POST', '/watch/phone', { endpoint, ...k })).sent) throw new Error('Alerts were saved, but the first one could not be sent. Turn them off and on again.');
}
const SALE_MAIL = `from:(${Object.values(SENDERS).flat().join(' OR ')}) subject:(sold OR sale)`;
/** Alerts from the shops' own sale emails, which need neither Nifty nor the PC. */
function mailPart(box, does) {
  const change = (method) => () => watchCall(method, '/watch/mail', {}), address = box && `${box.id}@tinyhub.us`, copy = (text) => el('p', {}, el('code', { style: 'overflow-wrap:anywhere' }, text), ' ', button('Copy', () => copyText(text, 'Copied.')));
  return [el('h3', {}, 'Sale emails'),
    el('p', { class: !box?.at ? 'muted' : 'good' }, !box ? 'Off. Gmail can pass the shops’ sale emails to your Flow State server, which then alerts your phone. This needs no Nifty and no PC.' : box.at ? `Working. Last sale email ${ago(box.at)}.` : 'Set up in Gmail, below. No sale email has arrived yet.'),
    box && el('details', { open: !box.at }, el('summary', {}, 'Gmail steps'), el('ol', {},
      el('li', {}, 'On a computer, open Gmail’s settings, then Forwarding and POP/IMAP. Choose Add a forwarding address and paste this one. Keep it private.', copy(address)),
      el('li', {}, box.code ? el('span', {}, 'Gmail’s confirmation code is ', el('b', {}, box.code), '. Enter it there and press Verify.') : 'Gmail sends a confirmation code. Open this page again after a minute and it shows here.'),
      el('li', {}, 'Leave “Disable forwarding” selected. Then create a filter with this under “Has the words”, tick “Forward it to”, and pick the address.', copy(SALE_MAIL)))),
    el('p', { class: 'muted' }, 'With the Nifty checks on too, one sale can alert you twice.'),
    el('div', { class: 'foot' }, box ? does('Remove address', 'One moment…', change('DELETE'), 'The address no longer works. Delete the filter in Gmail too.') : does('Get my address', 'One moment…', change('POST'), 'Address made. Follow the Gmail steps.'))];
}
/** Sale checks on the server, for when the PC is off, and which phones hear about them. */
function watchPanel() {
  const out = el('div', {}, el('p', { class: 'muted' }, 'Checking…'));
  const does = (label, during, fn, done, cls) => slow(label, during, async () => { await fn(); toast(done); render(); }, cls);
  (async () => {
    const r = await watchCall('GET'), sub = WEB && await thisPhone(), mine = !!sub && r.phones.includes(sub.endpoint), can = WEB && 'PushManager' in window && 'Notification' in window;
    const late = r.on && !r.status && Date.now() - r.ok > 30 * 60000;
    out.lastChild.replaceWith(el('div', {},
      el('p', { class: !r.on ? 'muted' : r.status || late ? 'error' : 'good' }, !r.on ? 'Off.' : r.status ? 'Nifty needs you to connect again on your PC.' : late ? `On, but Nifty isn’t answering. ${r.ok ? `The last check that worked was ${ago(r.ok)}. ` : ''}It keeps trying.` : `On. Last checked ${ago(r.ok)}.`),
      el('p', { class: 'muted' }, 'Your Flow State server asks Nifty for new sales every 2 minutes, even with your PC off, and sends an alert to your phone. The server keeps its own Nifty sign-in for this, which can only read. Flow State takes sold items down from other shops when your PC is on, so keep Nifty’s auto-delist on.'),
      (r.shops || []).map((x) => el('div', { class: 'row' }, el('p', { class: x.status ? 'error grow' : 'grow' }, `${name(x.mp)}: ${x.status ? 'stopped. Connect it again on your PC, under Sales.' : `checked with your sign-in. Last worked ${ago(x.ok)}.`}`), does('Turn off', 'One moment…', () => (WEB ? watchCall('DELETE', '/watch/shop', { mp: x.mp }) : send('quietSet', { mp: x.mp, server: false })), `${name(x.mp)} is off. Its sign-in was deleted from the server.`))),
      el('p', {}, r.phones.length ? `Alerts go to ${plural(r.phones.length, 'device')}${mine ? ', this one included' : ''}.` : WEB ? 'No phone gets alerts yet.' : 'No phone gets alerts yet. Open Flow State on your phone, sign in to this account, and turn them on there in Settings > Online sale checks.'),
      el('div', { class: 'foot' },
        !WEB && (!r.on || r.status) && does(r.on ? 'Connect Nifty again' : 'Turn on', 'Waiting for Nifty…', () => send('watchOn'), 'Online sale checks are on.', 'primary'),
        can && (mine ? does('Stop alerts here', 'One moment…', () => phoneAlerts(false), 'Alerts are off on this device.') : does('Send alerts here', 'One moment…', () => phoneAlerts(true, r.key), 'Alerts are on. A first one is on its way.', 'primary')),
        r.on && does('Turn off', 'One moment…', () => watchCall('DELETE', '/watch', {}), 'Online sale checks are off.')),
      WEB && !can && el('p', { class: 'muted' }, 'This browser can’t show alerts. Open Flow State from its home screen icon, or in Chrome.'), WEB && !r.on && el('p', { class: 'muted' }, 'Turn the checks on in Flow State on your PC, under Settings > Online sale checks.'), ...mailPart(r.mail, does)));
  })().catch((err) => { out.lastChild.textContent = err.message; });
  return out;
}
/** How you sign in to this account, once the server has said. */
function signInPanel() {
  const out = el('section', { class: 'panel' }, el('h2', {}, 'Sign-in'), el('p', { class: 'muted' }, 'Checking…'));
  const again = async (done) => { if (WEB) await phoneAlerts(false).catch(() => {}); if (await act('logOut', {}, done)) { signing = true; keys = await secrets.get(); await refresh(); render(); } };
  const leave = button('Sign out', () => confirm('Sign out on this device? What is on it now stays here, but stops updating.') && again('Signed out.'));
  const change = (email) => button('Change password', () => modal('New password', el('p', { class: 'muted' }, 'Your other devices are signed out.'), el('form', { onsubmit: async (e) => { e.preventDefault(); if (await act('newPassword', { email, pass: e.target.elements.pass.value }, 'Password changed.')) closeModal(); } }, password('pass', 'New password', 'new-password', 'At least 8 characters.'), el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Save password')))));
  creditsLeft(keys).then((r) => out.lastChild.replaceWith(el('div', {}, r.email ? [el('p', {}, 'Email: ', el('b', {}, r.email)), !r.password && el('p', { class: 'muted' }, 'You sign in with Google, so you change that password at Google.')] : [el('p', { class: 'muted' }, 'Add a sign-in, so you can open this account on other devices.'), signForm()], el('div', { class: 'foot' }, r.password && change(r.password), leave))),
    (err) => { out.lastChild.replaceWith(el('div', {}, el('p', { class: 'muted' }, err instanceof TypeError ? 'You’re offline.' : err.message), el('div', { class: 'foot' }, err instanceof TypeError ? leave : button('Sign in again', () => again(), 'primary')))); });
  return out;
}
/** For a device that runs on its own keys: it has no account, so it has no email to show. */
const noAccount = () => el('section', { class: 'panel' }, el('h2', {}, 'Sign-in'), el('p', {}, 'This device isn’t signed in to an account, so there’s no email to show.'),
  el('p', { class: 'muted' }, keys.aiServer ? 'It runs as the owner, with your own keys. Emails of everyone with an account, yours too if you made one, are in Developer > People.' : 'It uses your own AI key or code.'),
  keys.aiServer && el('div', { class: 'foot' }, button('Open People', () => openSetting('invites'))), !!SHARED_AI && el('details', { open: signing }, el('summary', {}, 'Sign in or create an account'), signForm()));
const sharePart = () => [
  el('p', { class: 'muted' }, 'Anyone you share it with gets their own empty copy. Their items, photos, sign-ins and keys stay in their browser, and neither of you can see the other’s. If you run the server, you see their name, email, shop name and pictures. Don’t send them your own phone code, sync code or a backup: those hold your data.'),
  el('div', { class: 'foot' }, button('Copy the steps to send', () => copyText(SHARE, 'Steps copied. Paste them in a message.'), 'primary'), button('Copy link', () => copyText(PHONE_APP, 'Link copied. It opens on phones and computers.')))];
function viewAccount() {
  const { me } = state.settings, sold = state.sales.filter((x) => cat.isBooked(x)), selling = state.items.filter((i) => i.status === 'active').length;
  const join = canJoin(keys);
  const picker = (key, width, height, done) => el('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async (e) => { try { await setMe({ [key]: await cropPhoto(e.target.files[0], width, height) }, done); } catch { toast('That picture could not be opened. Try a JPG or PNG.', true); } } });
  const pick = picker('photo', 192, 192, 'Photo saved.'), pickBanner = picker('banner', 1200, 300, 'Banner saved.');
  return [
    el('div', { class: 'top' }, el('h1', {}, 'My Account')),
    el('section', { class: 'panel account' }, pick, pickBanner, me.banner && el('img', { class: 'banner', src: me.banner, alt: 'Your banner' }),
      el('div', { class: 'idcard' }, me.photo ? el('img', { class: 'avatar', src: me.photo, alt: 'Your photo' }) : el('span', { class: 'avatar', 'aria-hidden': 'true' }, (me.name || me.shop || 'T')[0].toUpperCase()),
        el('div', { class: 'grow' }, el('h2', {}, me.name || 'Your name', keys.aiServer && [' ', el('span', { class: 'chip' }, 'Owner')]), el('p', { class: 'muted' }, me.shop || 'Your shop')),
        el('div', { class: 'row' }, me.name && !join && !editMe && button('Edit details', () => { editMe = true; render(); }), button(me.photo ? 'Change photo' : 'Add photo', () => pick.click()), me.photo && button('Remove photo', () => setMe({ photo: '' }, 'Photo removed.'), 'plain'),
          button(me.banner ? 'Change banner' : 'Add banner', () => pickBanner.click()), me.banner && button('Remove banner', () => setMe({ banner: '' }, 'Banner removed.'), 'plain'))),
      join ? signForm() : (!me.name || editMe) && detailsForm()),
    onShared() ? signInPanel() : !join && noAccount(),
    tiles([['For sale', selling], ['Sold', sold.length], ['Total sales', whole(sold.reduce((n, x) => n + (x.price || 0), 0))]]),
    !state.items.length && firstStore(),
    chosenAi(keys).url && credits(),
    tokensOn() && tokenPanel(),
  ];
}

// ---------- Settings ----------

let keys = {}, acct = null, synced = {};
const openGroups = new Map(); // which dropdowns you left open
const setting = (id, title, status, ...body) => el('details', { class: 'panel setting', id: `set-${id}`, open: !!openGroups.get(id), ontoggle: (e) => openGroups.set(id, e.target.open) }, el('summary', {}, el('h3', {}, title), status, icon('m9 6 6 6-6 6')), el('div', {}, ...body));
const light = (tone, text) => el('span', { class: `state ${tone}` }, text);
// Shows the change at once, then saves it.
async function setLook(change) {
  const before = state.settings.look;
  state.settings.look = { ...before, ...change }; applyLook(state.settings.look);
  if (await act('saveSettings', { settings: { look: change } })) return true;
  state.settings.look = before; applyLook(before); return false;
}
const lookText = () => { const mode = shownMode(state.settings.look); return `${easy() ? 'Easy mode, ' : ''}${MODES[mode]}${mode.startsWith('flow') ? '' : `, ${SCHEMES[state.settings.look.scheme][0].toLowerCase()}`}`; };
function appearance() {
  const { scheme } = state.settings.look, mode = shownMode(state.settings.look), modes = Object.entries(MODES).filter(([k]) => shownMode({ mode: k, easy: easy() }) === k);
  const pick = (key) => async (e) => { await setLook({ [key]: e.target.value }); const s = $('look-now'); if (s) s.textContent = lookText(); };
  const flip = async (e) => { await setLook({ easy: e.target.checked }); render(); const s = $('easy'); s?.scrollIntoView({ block: 'center' }); s?.focus({ preventScroll: true }); };
  return [el('label', { class: 'easyset' }, el('span', {}, el('b', {}, 'Easy mode'), el('span', { class: 'muted' }, 'Bigger text, buttons and pictures, stronger contrast and simpler pages. New sales also show in a big banner, so you don’t have to hear anything. Only changes this device.')), el('input', { type: 'checkbox', role: 'switch', class: 'switch', id: 'easy', checked: easy(), onchange: flip })),
    el('fieldset', {}, el('legend', {}, 'Look'), el('div', { class: 'swatches' }, modes.map(([k, l]) => el('label', { class: 'swatch' }, el('input', { type: 'radio', name: 'mode', value: k, checked: k === mode, onchange: pick('mode') }), l)))),
    el('fieldset', { style: 'margin:0' }, el('legend', {}, 'Color scheme'), el('div', { class: 'swatches' }, Object.entries(SCHEMES).map(([k, [l, c]]) => el('label', { class: 'swatch' }, el('input', { type: 'radio', name: 'scheme', value: k, checked: k === scheme, onchange: pick('scheme') }), el('i', { style: `background:${c}` }), l))))];
}
// ---------- Developer: what the AI costs ----------

let aiLog = null, quietShops = {};
const cost = (n) => `$${n.toFixed(n > 0 && n < 0.1 ? 3 : 2)}`;
function developer() {
  const id = chosenAi(keys).id, log = aiLog || { totals: {}, recent: [] }, month = monthOf(Date.now()), used = Object.entries(log.totals), sum = (key) => used.reduce((n, [, t]) => n + key(t), 0);
  const thisMonth = (t) => (t.month === month ? t.monthCost : 0), guess = COUNTS.map((n) => [n, estimate(id, n, state.finds)]), past = guess[0][1].past;
  const table = (heads, rows) => el('div', { class: 'tablewrap' }, el('table', {}, el('thead', {}, el('tr', {}, heads.map((h) => el('th', {}, h)))), el('tbody', {}, rows)));
  return [
    el('p', { class: 'muted' }, `Worked out from the size of each prompt and the prices of Claude and ChatGPT in December 2026. Your bill at ${AIS[id].site} is the final word. A prompt you stop halfway can cost more than shown.`),
    tiles([['This month', cost(sum(thisMonth))], ['In total', cost(sum((t) => t.cost))], ['Prompts', String(sum((t) => t.n))]]),
    el('h3', {}, 'Cost of each section'),
    table(['Section', 'Last prompt', 'Average', 'Prompts', 'This month', 'Total'], Object.entries(USES).map(([k, label]) => { const t = log.totals[k]; return el('tr', { class: t ? '' : 'none' }, el('td', {}, label), ...(t ? [cost(t.last), cost(t.cost / t.n), String(t.n), cost(thisMonth(t)), cost(t.cost)] : ['–', '–', '0', '–', '–']).map((v) => el('td', {}, v))); })),
    el('div', {}, el('h3', {}, 'AI cost estimate for an Inventory Finder search'), el('div', { class: 'estimate' }, guess.map(([n, e]) => el('div', {}, el('span', { class: 'muted' }, `${n} brands`), el('b', {}, cost(e.low) === cost(e.high) ? `≈ ${cost(e.low)}` : `≈ ${cost(e.low)} to ${cost(e.high)}`)))),
      el('p', { class: 'muted' }, `${past ? `For ${AIS[id].name}, going by your last ${past === 1 ? 'search' : `${past} searches`}.` : `A wide guess for ${AIS[id].name} until your first search.`} Each web search costs 1 cent, plus what the AI reads and writes.`)),
    log.recent.length > 0 && el('details', {}, el('summary', {}, `Recent prompts (${log.recent.length})`), table(['When', 'Section', 'AI', 'Tokens read', 'Tokens written', 'Web searches', 'Cost'], log.recent.map((e) => el('tr', {}, [ago(e.at), USES[e.use] || 'Other', AIS[e.ai]?.name, e.in?.toLocaleString() ?? '–', e.out?.toLocaleString() ?? '–', String(e.searches || 0), cost(e.cost)].map((v) => el('td', {}, v)))))),
  ].filter(Boolean);
}

// ---------- Phone and PC sync ----------

const syncOn = () => !!(keys.syncUrl && keys.syncKey);
const showSync = () => $('sync')?.replaceChildren(...syncBody().filter(Boolean));
async function copyText(text, done) { try { await navigator.clipboard.writeText(text); toast(done); } catch { toast('Copying was blocked. Click the page and try again.', true); } }
async function syncTask(type, m = {}) { const info = await send(type, m); keys = await secrets.get(); synced = info || {}; await refresh(); render(); if (info?.error) throw new Error(info.error); }
async function serverFile() {
  if (!keys.syncKey) { await secrets.set({ syncKey: newKey() }); keys = await secrets.get(); }
  const { token } = await keysFor('', keys.syncKey);
  await copyText((await (await fetch(chrome.runtime.getURL('sync-server.js'))).text()).replace('__TOKEN__', token), 'Server file copied. Paste it in Cloudflare.');
}
function syncBody() {
  if (!syncOn()) {
    const start = (busyText, read) => async (e) => { e.preventDefault(); const b = e.target.querySelector('button.primary'); b.disabled = true; b.textContent = busyText; try { await syncTask('syncOn', read(e.target.elements)); toast('Sync is on.'); } catch (err) { toast(err.message, true); } finally { b.disabled = false; b.textContent = 'Turn on sync'; } };
    const intro = el('p', { class: 'muted' }, 'Keeps items, sales, expenses, goals and sourcing lists the same on your phone and PC. Everything is locked before it leaves your device.');
    if (WEB || onShared()) return [intro, canPair() && el('div', { class: 'foot' }, pairButton('primary')), pairForm()];
    return [intro, el('p', { class: 'muted' }, 'This uses your own free Cloudflare account. Save a backup first. The README has the steps.'), el('div', { class: 'foot' }, slow('Copy server file', 'Copying…', serverFile)),
      el('form', { onsubmit: start('Connecting…', (x) => { cleanUrl(x.url.value); if (!keys.syncKey) throw new Error('Copy the server file into Cloudflare first.'); return { url: x.url.value, key: keys.syncKey }; }) }, field('Server address', el('input', { name: 'url', type: 'text', inputmode: 'url', placeholder: 'https://tinyhub-sync.your-name.workers.dev', required: true })), el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Turn on sync')))];
  }
  const s = synced, own = !WEB && keys.syncUrl !== SHARED_AI;
  return [
    el('p', { class: s.error && !s.offline ? 'error' : 'muted' }, s.error ? `${s.error}${s.offline ? ' Changes are kept here and sent later.' : ''}` : s.at ? `Last synced ${ago(s.at)}.${s.left ? ` ${plural(s.left, 'photo')} still to send.` : ''}` : 'First sync is running…'),
    s.noPhotos && el('p', { class: 'error' }, `Photos aren’t syncing: the server has no photo storage.${own ? ' Add the PHOTOS binding in Cloudflare.' : ''}`),
    s.ask && el('div', { class: 'foot' }, slow('Bring them back', 'Working…', () => syncTask('syncBring'), 'primary'), slow('Delete them everywhere', 'Working…', () => syncTask('syncAllow'))),
    el('div', { class: 'foot' }, slow('Sync now', 'Syncing…', () => syncTask('syncNow'), 'primary'),
      canPair() && pairButton(),
      own && slow('Copy sync code', 'Copying…', () => copyText(makeCode(keys.syncUrl, keys.syncKey), 'Sync code copied. Anyone who has it can read your data, so clear it from wherever you paste it.')),
      own && slow('Copy server file', 'Copying…', serverFile),
      slow('Turn off', 'Turning off…', async () => { await syncTask('syncOff'); toast('Sync is off. Your data stays on this device and on your server.'); })),
  ];
}

// ---------- Developer ----------

// Behind a password you choose the first time. Locks again when the page is closed or refreshed.
const DEV_PARTS = ['set-invites', 'set-ebay', 'set-backup', 'set-costs'];
const inDev = (id) => DEV_PARTS.includes(id) && (id !== 'set-backup' || canDevelop(keys)); // everyone needs backups, so without Developer they are in Settings
const pages = () => Object.keys(VIEWS).filter((id) => id !== 'developer' || canDevelop(keys));
// Seven presses in a row show Developer where it is hidden. It only opens this device's own tools: other people's data needs the server token.
let presses = 0, lastPress = 0;
async function aboutPress() {
  presses = Date.now() - lastPress < 2000 ? presses + 1 : 1; lastPress = Date.now();
  if (presses === 1) toast('Flow State runs your reselling business from one place.');
  if (presses < 7) return; presses = 0;
  if (!canDevelop(keys)) { await secrets.set({ devOn: true }); keys = await secrets.get(); toast('Developer is unlocked on this device.'); }
  go('developer');
}
let newPassword = false, invites = null, asked = false, mailed = false;
const today = () => new Date().toLocaleDateString('en-CA');
const devOpen = () => !!keys.devLock && keys.devDay === `${today()}|${keys.devLock.salt}`; // until midnight, and only for this password
const setDev = async (open) => { const { devLock } = await secrets.get(); await secrets.set({ devDay: open ? `${today()}|${devLock.salt}` : '' }); keys = await secrets.get(); };
const devSay = (fn) => async (e) => { e.preventDefault(); const b = e.target.querySelector('button.primary'); b.disabled = true; try { await fn(e.target.elements); keys = await secrets.get(); render(); } catch (err) { toast(err.message, true); } finally { b.disabled = false; } };
const password = (n, label, auto, hint) => field(label, el('input', { name: n, type: 'password', autocomplete: auto, required: true, minLength: auto === 'new-password' ? 8 : null, maxLength: 200 }), hint);
// The second step: a code your own server emails to you. shortcut: like the password it guards this screen, not the browser's files.
const canMail = () => !!(keys.aiAdmin && keys.aiServer);
const mailCode = async () => { await aiServer('POST', '/owner/code', {}); mailed = true; };
const codeForm = (title, then) => el('section', { class: 'panel' }, el('h2', {}, title), el('p', { class: 'muted' }, 'We emailed you a 6-digit code. It works once, for 10 minutes.'),
  el('form', { onsubmit: devSay(async (x) => { await aiServer('POST', '/owner/check', { code: x.code.value.replace(/\s/g, '') }); await then(); mailed = false; }) },
    field('Code', el('input', { name: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', maxLength: 7, required: true })),
    el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Continue'), slow('Send a new code', 'Sending…', async () => { await mailCode(); toast('New code sent.'); }), button('Cancel', () => { mailed = false; render(); }, 'plain'))));
const setMail = async (mail) => { await secrets.set({ devLock: { ...(await secrets.get()).devLock, mail } }); keys = await secrets.get(); render(); toast(mail ? 'Email codes are on for this device.' : 'Email codes are off for this device.'); };
const unlocked = async () => { await setDev(true); asked = true; if (canMail()) await loadInvites().catch((err) => toast(err.message, true)); };
function viewDeveloper() {
  const top = el('div', { class: 'top' }, el('h1', {}, 'Developer'), devOpen() && !newPassword && !mailed && el('div', { class: 'row' }, button('Change password', () => { newPassword = true; render(); }), button('Lock', async () => { await setDev(false); render(); }), keys.devOn && !keys.aiAdmin && !keys.admin && button('Hide Developer', async () => { await setDev(false); await secrets.set({ devOn: false }); keys = await secrets.get(); go('settings'); toast('Developer is hidden on this device.'); })));
  if (!keys.devLock || newPassword) return [top, el('section', { class: 'panel' }, el('h2', {}, keys.devLock ? 'New password' : 'Create a password'),
    el('p', { class: 'muted' }, 'It guards your AI keys, AI codes, eBay connection, backups and AI costs on this device. Flow State can’t tell you what it is later, so save it in your password manager.'),
    el('form', { onsubmit: devSay(async (x) => { if (x.pass.value !== x.again.value) throw new Error('The two passwords are different.'); await secrets.set({ devLock: { ...await makeLock(x.pass.value), mail: !!keys.devLock?.mail } }); await setDev(true); newPassword = false; toast('Password saved.'); if (keys.aiAdmin && keys.aiServer) await loadInvites().catch(() => {}); }) },
      el('div', { class: 'grid' }, password('pass', 'Password', 'new-password', 'At least 8 characters.'), password('again', 'Same password again', 'new-password')),
      el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Save password'), newPassword && button('Cancel', () => { newPassword = false; render(); }))))];
  if (mailed) return [top, devOpen() ? codeForm('Turn on email codes', () => setMail(true)) : codeForm('Enter the code we emailed you', unlocked)];
  if (!devOpen()) return [top, el('section', { class: 'panel' }, el('h2', {}, 'Enter your password'),
    el('form', { onsubmit: devSay(async (x) => { if (!await opens(keys.devLock, x.pass.value)) throw new Error('That password isn’t right.'); await (keys.devLock.mail && canMail() ? mailCode() : unlocked()); }) },
      password('pass', 'Password', 'current-password'), el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Unlock'), button('Forgot it', async () => {
        if (!confirm('Remove the password? This also removes the AI keys, the AI server link and the eBay connection saved on this device. Your items, sales and photos stay.')) return;
        if (keys.ebayRefresh) await send('ebayDisconnect');
        await secrets.set({ devOn: true, devLock: null, claude: '', openai: '', aiAdmin: '', aiServer: '', ebayId: '', ebaySecret: '', ebayRuName: '' }); keys = await secrets.get(); invites = null; render();
      }, 'plain'))))];
  if (!invites && !asked && keys.aiAdmin && keys.aiServer) { asked = true; loadInvites().then(render, (err) => toast(err.message, true)); }
  return [top, canMail() && el('section', { class: 'panel row' }, el('div', { class: 'grow' }, el('b', {}, 'Test version'), el('p', { class: 'muted' }, 'New updates reach this PC and ', link('test.tinyhub.us', 'https://test.tinyhub.us/'), ' first. Everyone else gets them when you press Put to live.')), slow('Put to live', 'Checking…', liveDialog, 'primary')),
    canMail() && el('section', { class: 'panel row' }, el('div', { class: 'grow' }, el('b', {}, 'Code by email'), el('p', { class: 'muted' }, 'Asks for a code sent to your email after the password, on this device.')),
    keys.devLock.mail ? button('Turn off', () => setMail(false)) : slow('Turn on', 'Sending…', async () => { await mailCode(); render(); })), ...settingParts().filter((x) => DEV_PARTS.includes(x.id)).sort((a, b) => DEV_PARTS.indexOf(a.id) - DEV_PARTS.indexOf(b.id))];
}
// Shows what is new in the test version. Nothing goes live until you press the button in here.
async function liveDialog() {
  const call = (method, body) => (canMail() ? aiServer(method, '/live', body) : onShared() ? watchCall(method, '/live', body) : Promise.reject(new Error('Sign in with the admin account in My Account first.')));
  const { changes, sha } = await call('GET');
  for (const [i, c] of changes.entries()) if (typeof c === 'string') changes[i] = { title: c }; // the live server is older than this page
  const fresh = changes.filter((c) => !c.live), old = changes.filter((c) => c.live);
  const undo = (c) => slow('Undo', 'Undoing…', async () => {
    if (!confirm(`Undo “${c.title}”? It comes out of the test version. ${c.live ? 'Press Put to live afterwards to take it out for everyone.' : 'The live version never had it.'}`)) return;
    await call('POST', { undo: c.sha }); toast('Undone on the test version.'); await liveDialog();
  });
  const rows = (list) => el('div', { class: 'sales' }, list.map((c) => el('div', { class: 'need' }, el('span', { class: 'grow' }, c.title), c.undone ? el('span', { class: 'muted' }, 'Undone') : c.sha && undo(c))));
  modal('Put to live', el('p', {}, sha ? `${plural(fresh.length, 'change')} will go to tinyhub.us, for everyone. Undo any you don’t want.` : 'Nothing new: the live version already has everything.'), fresh.length > 0 && rows(fresh),
    old.length > 0 && el('details', { style: 'margin-top:14px' }, el('summary', {}, 'Already live'), rows(old)),
    el('div', { class: 'foot' }, sha && slow('Put to live', 'Publishing…', async () => { await call('POST', { sha }); closeModal(); toast('Done. tinyhub.us updates in a minute or two.'); }, 'primary'), button('Cancel', closeModal)));
}
async function aiServer(method, path, body) {
  const { token } = await keysFor('', keys.aiAdmin); let res;
  try { res = await fetch(keys.aiServer + path, { method, cache: 'no-store', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(30000) }); } catch { throw new Error('Could not reach your AI server. Check the address and your connection.'); }
  const out = await res.json().catch(() => ({}));
  if (!res.ok || !(out.people || out.code || out.ok)) throw new Error(out.error?.message || 'That address isn’t your Flow State AI server.');
  return out;
}
const loadInvites = async () => { invites = await aiServer('GET', '/people'); };
function personRow(p) {
  const change = async (method, body, done, what = '') => { try { await aiServer(method, `/people/${p.id}${what}`, body); await loadInvites(); render(); toast(done); } catch (err) { toast(err.message, true); } };
  const most = el('input', { type: 'number', min: 0, max: 100000, value: p.most, 'aria-label': `Credits a month for ${p.name}` });
  return el('div', { class: 'row person' }, p.banner && el('img', { class: 'banner', src: p.banner, alt: `${p.name}’s banner` }), p.photo ? el('img', { class: 'avatar', src: p.photo, alt: `${p.name}’s photo` }) : el('span', { class: 'avatar', 'aria-hidden': 'true' }, p.name[0].toUpperCase()),
    el('div', { class: 'grow' }, el('b', {}, p.name), ' ', p.admin ? light('good', 'Admin') : p.stopped ? light('bad', 'Stopped') : null, el('br'), p.shop && [el('span', {}, p.shop), el('br')], p.email && [el('span', {}, p.email), el('br')], el('span', { class: 'muted' }, [p.day && `Joined ${new Date(`${p.day}T12:00`).toLocaleDateString()}`, p.tail && `code ends in ${p.tail}`, `${p.used} used this month`, p.admin && 'no limit'].filter(Boolean).join(' · '))),
    !p.admin && el('label', { class: 'row' }, most, 'credits a month'), !p.admin && button('Save', () => change('PATCH', { most: Number(most.value), stopped: p.stopped }, `${p.name}’s limit saved.`)),
    !p.admin && button(p.stopped ? 'Turn on' : 'Stop', () => change('PATCH', { most: p.most, stopped: !p.stopped }, p.stopped ? `${p.name} can use AI again.` : `${p.name}’s AI is off.`)),
    !p.admin && button('Make admin', () => { if (confirm(`Make ${p.name}${p.email ? ` (${p.email})` : ''} the admin? That account gets AI with no credit limit, and can’t be stopped or removed. There is one admin, so this replaces any other.`)) change('POST', {}, `${p.name} is the admin.`, '/admin'); }, 'plain'),
    !!p.password && button('Reset password', async () => {
      try {
        const url = `${PHONE_APP}#reset=${(await aiServer('POST', `/people/${p.id}/reset`, {})).code}`;
        modal('Reset link', el('p', {}, `Send this only to ${p.name}. Anyone who has it can open the account. It works once, for 24 hours.`), el('code', { class: 'aicode' }, url), el('div', { class: 'foot' }, button('Copy link', () => copyText(url, 'Link copied.'), 'primary'), button('Done', closeModal)));
      } catch (err) { toast(err.message, true); }
    }),
    !!p.stopped && button('Remove', () => { if (confirm(`Remove ${p.name}? Their code stops for good and their synced copy on your server is deleted. Their devices keep everything. If new accounts are open, they could join again.`)) change('DELETE', null, `${p.name} removed.`); }, 'plain'));
}
function invitesBody() {
  const file = button('Copy server token', async () => {
    if (!keys.aiAdmin) { await secrets.set({ aiAdmin: newKey() }); keys = await secrets.get(); }
    const { token } = await keysFor('', keys.aiAdmin);
    await copyText(token, 'Server token copied. Save it in Cloudflare as the secret TOKEN.');
  });
  const intro = el('p', { class: 'muted' }, 'Lets people you share Flow State with use AI on your account. Your keys stay in your own Cloudflare account. People get their own code when they create an account in Flow State, and you can stop anyone. Set a monthly spending limit at platform.claude.com or platform.openai.com too: you pay for what they use.');
  if (!keys.aiServer) return [intro, el('p', { class: 'muted' }, 'The README has the Cloudflare steps.'), el('div', { class: 'foot' }, file),
    el('form', { onsubmit: devSay(async (x) => { const url = cleanUrl(x.url.value); if (!keys.aiAdmin) throw new Error('Copy the server token into Cloudflare first.'); const was = keys; keys = { ...keys, aiServer: url }; try { await loadInvites(); } catch (err) { keys = was; throw err; } await secrets.set({ aiServer: url }); toast('AI server connected.'); }) },
      field('Server address', el('input', { name: 'url', type: 'text', inputmode: 'url', placeholder: 'https://tinyhub-ai.your-name.workers.dev', required: true })), el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Connect')))];
  return [intro,
    invites && !invites.claude && !invites.openai && el('p', { class: 'error' }, 'The server has no AI key yet. Add CLAUDE_KEY or OPENAI_KEY as a secret in Cloudflare.'),
    invites?.limits && !invites.google && el('p', { class: 'muted' }, 'Sign in with Google isn’t set up on the server yet. The README has the steps. Google will ask for this address: ', el('code', {}, `${keys.aiServer}/google/back`)),
    invites && !invites.limits && el('p', { class: 'error' }, 'The server is out of date, so people can’t join by themselves yet. In Cloudflare, open the Worker’s Settings > Builds and check that it’s connected to GitHub, then press Refresh.'),
    invites?.limits && el('form', { onsubmit: devSay(async (x) => { await aiServer('PUT', '/limits', { open: x.open.checked, each: Number(x.each.value), total: Number(x.total.value) }); await loadInvites(); toast('Limits saved.'); }) },
      check('open', 'Let new people create an account by themselves', !!invites.limits.open),
      el('div', { class: 'grid' }, field('Credits a month for each new person', el('input', { name: 'each', type: 'number', min: 0, max: 100000, value: invites.limits.each, required: true }), 'People already here keep their own limit.'), field('Credits a month for everyone together', el('input', { name: 'total', type: 'number', min: 0, max: 100000, value: invites.limits.total, required: true }), `${invites.people.reduce((n, p) => n + (p.admin ? 0 : p.used), 0)} used so far this month, not counting the admin.`)),
      el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Save limits'))),
    invites?.limits && el('h3', {}, 'Accounts'),
    invites?.limits && (invites.people.length ? el('div', { class: 'signins people' }, invites.people.map(personRow)) : el('p', { class: 'muted' }, 'Nobody has joined yet.')),
    el('form', { onsubmit: devSay(async (x) => {
      const { code } = await aiServer('POST', '/people', { name: x.who.value, most: Number(x.most.value) }), full = makeCode(keys.aiServer, code);
      modal('AI code', el('p', {}, `Send this to ${x.who.value}. They paste it in Settings > AI. It’s shown only once.`), el('code', { class: 'aicode' }, full), el('div', { class: 'foot' }, button('Copy code', () => copyText(full, 'Code copied.'), 'primary'), button('Done', closeModal)));
      await loadInvites();
    }) }, el('h3', {}, 'Make a code by hand'), el('div', { class: 'grid' }, field('Person’s name', el('input', { name: 'who', maxLength: 60, required: true, autocomplete: 'off' })), field('Credits a month', el('input', { name: 'most', type: 'number', min: 1, max: 100000, value: 200, required: true }), '1 credit is one AI request. A long brand search can use a few.')), el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Make a code'), slow('Refresh', 'Loading…', async () => { await loadInvites(); render(); }), file,
      button('Disconnect', async () => { await secrets.set({ aiServer: '' }); keys = await secrets.get(); invites = null; render(); }, 'plain')))];
}

function openSetting(id) { if (id === 'ai' && canJoin(keys)) return go('account'); openGroups.set(id, true); go(inDev(`set-${id}`) ? 'developer' : 'settings'); $(`set-${id}`)?.scrollIntoView({ block: 'start' }); }
const viewSettings = () => settingParts().filter((x) => (x.id === 'set-backup' ? !inDev(x.id) : !DEV_PARTS.includes(x.id)));
function settingParts() {
  const s = state.settings;
  const saved = (v) => (v ? 'Saved. Leave empty to keep it.' : '');
  const secret = (n, label, v) => field(label, el('input', { name: n, type: 'password', autocomplete: 'off', placeholder: v ? '••••••••' : '' }), saved(v));
  const store = (map) => async (e) => {
    e.preventDefault();
    const v = Object.fromEntries([...new FormData(e.target)].map(([k, x]) => [k, x.trim()]).filter(([, x]) => x));
    await secrets.set(v); keys = await secrets.get(); toast(map); render();
  };
  const mailButtons = [slow(canSignIn(keys) ? (state.mail.on ? 'Sign in again' : 'Sign in with Google') : state.mail.on ? 'Connect again' : 'Connect Gmail', 'Waiting for Google…', async () => { await send('mailConnect'); toast('Gmail connected.'); await refresh(); keys = await secrets.get(); render(); }, state.mail.on ? '' : 'primary'),
    state.mail.on && slow('Test on past emails', 'Reading…', async () => mailResults(await send('mailTry')), 'primary'),
    state.mail.on && button('Disconnect', async () => { if (await act('mailDisconnect', {}, 'Gmail disconnected.')) { await refresh(); keys = await secrets.get(); render(); } })];
  const ownGoogle = [el('p', { class: 'muted' }, 'When Google asks for an authorized redirect URI, use ', el('code', {}, MAIL_ADDRESS), ' ', button('Copy', () => copyText(MAIL_ADDRESS, 'Copied.'), 'plain')),
    el('form', { onsubmit: store('Google keys saved.') }, el('div', { class: 'grid' }, secret('gmailId', 'Client ID', keys.gmailId), secret('gmailSecret', 'Client secret', keys.gmailSecret)), el('div', { class: 'foot' }, el('button', {}, 'Save keys'), !canSignIn(keys) && mailButtons))];
  const saveAi = devSay(async (x) => {
    const own = { claude: x.claude.value.trim() || keys.claude, openai: x.openai.value.trim() || keys.openai }, ownAi = x.payer ? x.payer.value === 'own' : !!keys.ownAi;
    if ((ownAi || !(keys.aiCode || x.aiCode.value.trim())) && (own.claude || own.openai) && !own[x.ai.value]) throw new Error(`Add your ${AIS[x.ai.value].name} key, or pick the AI you have a key for.`);
    let code; if (x.aiCode.value.trim()) try { code = readCode(x.aiCode.value); } catch { throw new Error('That isn’t a full AI code. Copy all of it again.'); }
    await secrets.set({ ai: x.ai.value, ownAi, ...own, ...(code && { aiCode: makeCode(code.url, code.key) }) });
    if (x.helper.value.trim() !== (s.me.helper || '')) { await send('saveSettings', { settings: { me: { helper: x.helper.value } } }); await refresh(); }
    toast('AI settings saved.');
  });
  const save = (read) => (e) => { e.preventDefault(); act('saveSettings', { settings: read(e.target.elements) }, 'Settings saved.'); };
  const perMarket = (read) => Object.fromEntries(MARKET_IDS.map((m) => [m, read(m)]));
  const saleChecks = el('form', { onsubmit: save((x) => ({ auto: x.auto.checked, interval: x.interval.value, markets: perMarket((m) => ({ on: x[`on.${m}`].checked })) })) },
    el('div', { class: 'row' }, check('auto', 'Check for sales automatically, every', s.auto), el('input', { name: 'interval', type: 'number', min: 5, max: 720, value: s.interval, style: 'width:80px', 'aria-label': 'Minutes' }), 'minutes'),
    el('p', { class: 'muted' }, 'Connected Nifty, Gmail and eBay are asked every 30 seconds in the background, without opening anything. Nifty covers eBay, Poshmark, Mercari and Depop. Vinted and Facebook need Gmail.'),
    el('fieldset', { style: 'margin:16px 0' }, el('legend', {}, 'Sites to check'), el('p', { class: 'muted' }, 'Turn off any site whose rules you’re unsure about.'), el('div', { class: 'grid' }, MARKET_IDS.map((m) => check(`on.${m}`, name(m), s.markets[m].on)))),
    el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Save sale checks')));
  const pricing = el('form', { onsubmit: save((x) => ({ pricing: perMarket((m) => ({ percent: x[`pct.${m}`].value, end99: x[`end.${m}`].checked })) })) },
    MARKET_IDS.map((m) => el('details', {}, el('summary', {}, name(m)), el('div', { class: 'grid', style: 'margin:10px 0 16px' }, field('Price difference (%)', el('input', { name: `pct.${m}`, type: 'number', value: s.pricing[m].percent })), check(`end.${m}`, 'End prices in .99', s.pricing[m].end99)))),
    el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Save prices')));
  const signedIn = (m) => { const c = state.checks[m]?.status; return c === 'signin' ? ['bad', 'Sign in again'] : s.markets[m].signedIn || ['ok', 'none'].includes(c) ? ['good', 'Signed in'] : ['off', 'Not checked yet']; };
  const sites = [el('p', { class: 'muted' }, 'Sign in on each site’s own page, in a small window that closes by itself. Your browser keeps you signed in, and Flow State uses that. It never sees your password.'),
    el('div', { class: 'signins' }, MARKET_IDS.map((m) => { const [tone, words] = signedIn(m), closet = m === 'poshmark' && s.markets[m].listUrl.match(/\/closet\/([\w.-]+)/)?.[1];
      return el('div', { class: 'row' }, el('b', { class: 'grow' }, name(m), closet && el('span', { class: 'muted' }, ` ${closet}`)), light(tone, words), slow(tone === 'good' ? 'Check sign-in' : 'Sign in', 'Waiting for you…', async () => { await send('signIn', { mp: m }); toast(`Signed in to ${name(m)}.`); await refresh(); render(); }, tone === 'good' ? '' : 'primary')); })),
    el('details', {}, el('summary', {}, 'Page addresses, if a site moves its pages'), el('form', { onsubmit: save((x) => ({ markets: perMarket((m) => ({ soldUrl: x[`sold.${m}`].value, listUrl: x[`list.${m}`].value })) })) },
      el('div', { class: 'grid', style: 'margin-top:10px' }, MARKET_IDS.flatMap((m) => [field(`${name(m)} sold page`, el('input', { name: `sold.${m}`, type: 'url', value: s.markets[m].soldUrl })), field(`${name(m)} listings page`, el('input', { name: `list.${m}`, type: 'url', value: s.markets[m].listUrl }))])),
      el('div', { class: 'foot' }, el('button', {}, 'Save addresses'))))];
  const e = s.ebay || {};
  const defaults = acct && el('form', { onsubmit: (ev) => { ev.preventDefault(); act('saveSettings', { settings: { ebay: Object.fromEntries(new FormData(defaults)) } }, 'eBay defaults saved.'); } },
    el('div', { class: 'grid' }, [['ship', 'Shipping policy'], ['pay', 'Payment policy'], ['ret', 'Return policy'], ['loc', 'Ships from']].map(([k, l]) => field(l, select(k, [['', 'Choose…'], ...acct[k].map((o) => [o.id, o.name])], e[k] || '')))), el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Save defaults')));
  const zip = el('input', { placeholder: 'ZIP code', 'aria-label': 'ZIP code', style: 'width:110px' });
  const loadAcct = async () => { acct = await send('ebayAccount'); render(); };
  const restore = el('input', { type: 'file', accept: '.json', hidden: true, onchange: async (ev) => {
    try {
      const old = await readBackup(ev.target.files[0], (s) => confirm(`Replace everything in Flow State with this backup of ${s.items.length} items?`));
      if (!old) return;
      await chrome.storage.local.set({ state: cat.upgrade({ ...old, posts: [...state.posts, ...(old.posts || []).filter((p) => !state.posts.some((x) => x.id === p.id))], settings: { ...old.settings, paused: true } }) });
      toast('Backup restored. Automations are paused until you turn them back on.');
    } catch (err) { toast(err.message, true); }
  } });
  return [
    el('div', { class: 'top' }, el('h1', {}, 'Settings')),
    el('h2', {}, 'Marketplaces and sales'),
    setting('checks', 'Sale checks', light(s.paused || (!slowWatch() && !fastWatch()) ? 'off' : 'good', watchText()), saleChecks),
    setting('sites', 'Marketplaces', light(MARKET_IDS.some((m) => signedIn(m)[0] === 'bad') ? 'bad' : MARKET_IDS.some((m) => signedIn(m)[0] === 'good') ? 'good' : 'off', `${MARKET_IDS.filter((m) => signedIn(m)[0] === 'good').length} of ${MARKET_IDS.length} signed in`), ...sites, state.items.length > 0 && firstStore()),
    setting('prices', 'Prices', null, pricing),
    onShared() && setting('watch', 'Online sale checks', el('span', { class: 'muted' }, 'With your PC off'), watchPanel()),
    setting('nifty', 'Nifty', light(!state.nifty.on ? 'off' : state.nifty.status === 'ok' ? 'good' : 'bad', !state.nifty.on ? 'Not connected' : state.nifty.status === 'ok' ? 'Connected' : 'Needs you'), state.nifty.on ? el('p', { class: state.nifty.status === 'ok' ? 'good' : 'error' }, niftyLine()) : el('p', { class: 'muted' }, 'Not connected.'),
      el('p', { class: 'muted' }, 'Keeps Flow State matched to Nifty while you use both. It copies your whole Nifty inventory three times a day, and asks for new sales every 30 seconds. Flow State only reads from Nifty and never changes anything there.'),
      el('div', { class: 'foot' }, slow(state.nifty.on ? 'Connect again' : 'Connect Nifty', 'Waiting for Nifty…', async () => { const r = await send('niftyConnect'); toast(syncText(r)); await refresh(); render(); }, state.nifty.on ? '' : 'primary'),
        state.nifty.on && slow('Sync now', 'Syncing…', async () => { toast(syncText(await send('niftySync'))); await refresh(); render(); }, 'primary'),
        state.nifty.skip?.length > 0 && button(`Bring back ${plural(state.nifty.skip.length, 'deleted item')}`, async () => { if (await act('niftyBringBack', {}, 'They come back with the next sync.')) { await refresh(); render(); } }, 'plain'),
        state.nifty.on && button('Disconnect', async () => { if (await act('niftyDisconnect', {}, 'Nifty disconnected. Your items stay in Flow State.')) { await refresh(); render(); } }))),
    WEB ? setting('gmail', 'Gmail', light(gmailOn() ? 'good' : 'off', gmailOn() ? 'Connected' : 'Not connected'), el('p', { class: 'muted' }, 'Lets this device get shipping labels and fill in your sales map from your shops’ emails, even with your PC off. It only reads email when you press a button.'), el('p', { class: 'muted' }, googleNote),
      el('div', { class: 'foot' }, webGmail('settings'), gmailOn() && button('Disconnect', async () => { if (await act('mailDisconnect', {}, 'Gmail disconnected.')) { keys = await secrets.get(); await refresh(); render(); } }))) : setting('gmail', 'Gmail sale emails', light(!state.mail.on ? 'off' : state.mail.status === 'ok' ? 'good' : 'bad', !state.mail.on ? 'Not connected' : state.mail.status === 'ok' ? 'Connected' : 'Needs you'), el('p', { class: !state.mail.on ? 'muted' : state.mail.status === 'ok' ? 'good' : 'error' }, !state.mail.on ? canSignIn(keys) ? 'Not connected. Sign in with the Google account that gets your sale emails.' : 'Not connected. The README has the one-time Google setup.' : state.mail.status === 'ok' ? 'Watching for new sale emails every 30 seconds.' : state.mail.detail),
      el('p', { class: 'muted' }, 'Catches sales on any marketplace that emails you, without Nifty. Flow State asks only for emails from eBay, Poshmark, Mercari, Depop, Vinted and Facebook, and opens the ones that look like a sale or news about a parcel. It can’t send or delete email, and email text stays on this PC.'),
      canSignIn(keys) && el('p', { class: 'muted' }, googleNote),
      canSignIn(keys) && el('div', { class: 'foot' }, mailButtons),
      canSignIn(keys) ? el('details', { style: 'margin-top:16px' }, el('summary', {}, 'Use my own Google keys instead'), ownGoogle) : ownGoogle),
    el('h2', {}, 'Your data and AI'),
    setting('sync', 'Phone and PC sync', light(!syncOn() ? 'off' : synced.error && !synced.offline ? 'bad' : 'good', !syncOn() ? 'Off' : synced.error && !synced.offline ? 'Needs you' : 'On'), el('div', { id: 'sync' }, syncBody())),
    setting('backup', 'Backup', null, el('p', { class: 'muted' }, 'Everything lives in this browser. Removing the extension deletes it. Backups include items, photos, sales, goals, bank statement checks, subscriptions, sourcing lists, saved finds, settings and posted social posts, but not the videos and photos of social posts, scheduled posts or your keys.'), restore,
      el('div', { class: 'foot' }, slow('Save backup', 'Saving…', async () => {
        download(`tinyhub-backup-${new Date().toLocaleDateString('en-CA')}.json`, await makeBackup({ ...state, posts: posted(state).map((x) => x.post).filter((p, n, all) => finished(p) && all.indexOf(p) === n) }));
      }), button('Restore backup', () => restore.click()), slow('Clear unused photos', 'Clearing…', async () => {
        const { photoBusy = 0 } = await chrome.storage.session.get('photoBusy');
        if (Date.now() - photoBusy < 3 * 60000) throw new Error('Photos are being copied from Nifty right now. Try again when that is done.');
        await refresh();
        const used = new Set([...state.items.flatMap((i) => i.d.photos), ...listPhotos(state), ...await bulkPhotos()]); let n = 0;
        for (const id of await allPhotoIds()) if (!used.has(fullId(id))) { await deletePhoto(id); if (id === fullId(id)) n++; }
        toast(`${n} unused photo${n === 1 ? '' : 's'} cleared.`);
      }))),
    setting('ai', 'AI (Claude or ChatGPT)', light(chosenAi(keys).key ? 'good' : 'off', chosenAi(keys).key ? `Using ${AIS[chosenAi(keys).id].name}${chosenAi(keys).url ? ' with your credits' : ' with your own key'}` : 'Not set up'), el('form', { onsubmit: saveAi },
      el('div', { class: 'row', role: 'radiogroup', 'aria-label': 'Which AI to use', style: 'margin:10px 0' }, 'Write with', Object.entries(AIS).map(([id, a]) => el('label', { class: 'check' }, el('input', { type: 'radio', name: 'ai', value: id, checked: chosenAi(keys).id === id, style: 'padding:0' }), a.name))),
      el('div', { class: 'grid' }, field('Assistant’s name', el('input', { name: 'helper', value: s.me.helper || '', maxLength: 30, placeholder: 'Assistant', autocomplete: 'off' }), 'Call it anything. Change it whenever you like.'), field('AI code', el('input', { name: 'aiCode', type: 'password', autocomplete: 'off', placeholder: keys.aiCode ? '••••••••' : '' }), keys.aiCode ? 'Saved. Leave empty to keep it.' : 'Only if someone shared their AI with you.')),
      el('h3', {}, 'Your own Claude or ChatGPT'), el('p', { class: 'muted' }, 'Optional. Create a key at ', link('platform.claude.com', 'https://platform.claude.com/settings/keys'), ' or ', link('platform.openai.com', 'https://platform.openai.com/api-keys'), ' and paste it here. Flow State then talks straight to that AI, with no server and no credits, and that account is billed for what you use. A Claude or ChatGPT chat plan doesn’t cover it. Keys stay in this browser, unencrypted, so don’t do this on a shared computer.'),
      el('div', { class: 'grid' }, secret('claude', 'Claude API key', keys.claude), secret('openai', 'OpenAI API key (for ChatGPT)', keys.openai)),
      keys.aiCode && el('div', { class: 'row', role: 'radiogroup', 'aria-label': 'What to use', style: 'margin:10px 0' }, 'Use', [['credits', 'My credits'], ['own', 'My own key']].map(([v, t]) => el('label', { class: 'check' }, el('input', { type: 'radio', name: 'payer', value: v, checked: (v === 'own') === !!keys.ownAi, style: 'padding:0' }), t))),
      el('p', { class: 'muted' }, 'Photos, listing text and bank statements are sent only when you use an AI button. With an AI code, they pass through the server of whoever gave it to you.'),
      el('div', { class: 'foot' }, el('button', { class: 'primary' }, 'Save'), keys.aiCode && slow('Copy code for my other device', 'Copying…', () => copyText(keys.aiCode, 'AI code copied. Paste it in Settings > AI on your other device. Keep it private.')), keys.aiCode && button('Stop using the code', async () => { await secrets.set({ aiCode: '' }); keys = await secrets.get(); render(); })))),
    setting('invites', 'People', light(keys.aiServer ? 'good' : 'off', !keys.aiServer ? 'Not set up' : invites ? plural(invites.people.length, 'account') : 'Connected'), ...invitesBody().filter(Boolean)),
    setting('ebay', 'eBay official connection', light(keys.ebayRefresh ? 'good' : 'off', keys.ebayRefresh ? 'Connected' : 'Not connected'), el('p', { class: keys.ebayRefresh ? 'good' : 'muted' }, keys.ebayRefresh ? 'Connected.' : 'Not connected. The README explains how to get free eBay developer keys.'),
      el('p', { class: 'muted' }, 'When eBay asks for an accepted address, use ', el('code', {}, chrome.identity.getRedirectURL()), ' ', button('Copy', async () => { try { await navigator.clipboard.writeText(chrome.identity.getRedirectURL()); toast('Copied.'); } catch { toast('Select the address and press Ctrl+C.', true); } }, 'plain')),
      el('form', { onsubmit: store('eBay keys saved.') }, el('div', { class: 'grid' }, secret('ebayId', 'App ID (Client ID)', keys.ebayId), secret('ebaySecret', 'Cert ID (Client Secret)', keys.ebaySecret), secret('ebayRuName', 'RuName', keys.ebayRuName)),
        el('div', { class: 'foot' }, el('button', {}, 'Save keys'), slow(keys.ebayRefresh ? 'Connect again' : 'Connect eBay', 'Waiting for eBay…', async () => { await send('ebayConnect'); keys = await secrets.get(); await loadAcct(); }, 'primary'),
          keys.ebayRefresh && slow('Import my eBay listings', 'Importing…', async () => { const r = await send('ebayImport'); toast(`${r.added} added, ${r.updated} matched, ${r.known} already linked.`); }), keys.ebayRefresh && slow('Load my policies', 'Loading…', loadAcct), keys.ebayRefresh && button('Disconnect', async () => { await act('ebayDisconnect'); keys = await secrets.get(); render(); }))),
      acct && !acct.loc.length && el('div', { class: 'row' }, 'Add where you ship from: ', zip, slow('Add', 'Adding…', async () => { await send('ebayLocation', { zip: zip.value }); await loadAcct(); })), defaults),
    setting('costs', 'AI costs', null, el('div', { id: 'dev' }, developer())),
    el('h2', {}, 'Accessibility'),
    setting('look', 'Appearance', el('span', { class: 'muted', id: 'look-now' }, lookText()), ...appearance()),
    el('h2', {}, 'About'),
    setting('share', 'Share Flow State', null, ...sharePart()),
    el('p', { class: 'foot' }, button('About this Flow State', aboutPress, 'plain')),
  ].filter((x) => x && (!WEB || !['set-sites', 'set-checks', 'set-nifty', 'set-ebay'].includes(x.id))); // those connections live on the PC
}

// ---------- Page ----------

const VIEWS = { home: ['Dashboard', viewHome], sales: ['Sales', viewSales], todo: ['Listings', viewTodo], bulk: ['Bulk Listing', bulk.view], inventory: ['Inventory', viewInventory], finder: ['Inventory Finder', viewFinder], money: ['Finances', viewMoney], subs: ['Subscriptions', subs.view], social: ['Social Media', social.view], insights: ['Analytics', viewInsights], auto: ['Automations', viewAuto], assistant: ['Assistant', viewAssistant], account: ['My Account', viewAccount], settings: ['Settings', viewSettings], developer: ['Developer', viewDeveloper] };

if (WEB) { for (const k of ['social', 'auto']) delete VIEWS[k]; VIEWS.todo[1] = viewAsks; }
if (PHONE) { VIEWS.write = ['Generate Listing', phone.write]; VIEWS.quick = ['Quick Listing', quick.view]; }

const fastWatch = () => [state.nifty, state.mail].some((x) => x.on && x.status === 'ok');
const ownPage = (mp) => mp === 'ebay' && keys?.ebayRefresh; // checked by itself, not through Nifty or Gmail
const slowWatch = () => state.settings.auto && MARKET_IDS.some((m) => state.settings.markets[m].on && ownPage(m));
function watchText() {
  const s = state.settings, fast = fastWatch();
  if (WEB) return PHONE ? 'Your PC watches for sales' : 'The Flow State extension watches for sales';
  if (s.paused) return 'Automations paused';
  return fast ? 'Watching sales every 30 seconds' : slowWatch() ? `Checking sales every ${s.interval} min` : 'Automatic checks off';
}
// What Flow State is listing or removing right now, on every page.
let doing = null;
const NOW = { list: 'Listing on', relist: 'Relisting on', delist: 'Removing from' };
async function showDoing() {
  doing = WEB ? null : (await chrome.storage.session.get('doing')).doing || null;
  const box = $('doing'); box.hidden = !doing;
  if (doing) box.replaceChildren(el('button', { type: 'button', class: 'plain', onclick: () => go('todo') }, el('b', {}, `${NOW[doing.type]} ${name(doing.mp)}`), el('span', { class: 'what' }, doing.title), el('span', { role: 'status' }, `${doing.step}${doing.of > 1 ? `, ${doing.n} of ${doing.of}` : ''}`), el('progress', { max: doing.of, value: doing.n - 0.5, 'aria-label': 'Progress' })), cat.canSkip(doing) && !doing.sent && skipIt('skipJob', { id: doing.id }));
}
/** Stuck? It goes to the back of the line and is tried once more when the others are done. */
const skipIt = (task, what) => button('Skip', () => act(task, what, 'Skipped. It is tried again after the others.'), 'plain');
const needs = () => ({ sales: openCount(state), social: postsNeedingYou(state), todo: WEB ? new Set(state.asks.filter((a) => !a.stop && ['needs you', 'failed'].includes(a.status) && !cat.findItem(state, a.itemId)?.markets.includes(a.mp)).map((a) => a.itemId)).size : cat.itemsWaiting(state) });
// Pages tucked under another one in the side menu. One drop-down is open at a time, and it follows the page you are on.
const UNDER = { bulk: 'todo', subs: 'money' }; // opened from inside these pages, not from the menu
// The red dot: a sale came in since you last opened Sales. Kept by id, because a sale can be found long after it happened.
const sawSales = () => localStorage.setItem('seenSales', JSON.stringify(state.sales.map((x) => x.id)));
function newSale() { if (!localStorage.getItem('seenSales')) sawSales(); const seen = new Set(JSON.parse(localStorage.getItem('seenSales'))); return state.sales.some((x) => !seen.has(x.id)); }
function saleBanner(ping) {
  document.querySelector('.newsale')?.remove();
  if (ping && easy()) document.body.append(el('button', { type: 'button', class: 'newsale', onclick: () => go('sales') }, icon(ICONS.sales), 'New sale! Press to see it.'));
}
function renderNav() {
  const counts = needs(), ping = newSale();
  const tabButton = (id, cls) => el('button', { type: 'button', class: cls, 'aria-current': (UNDER[tab] || tab) === id ? 'page' : null, onclick: () => go(id) }, ICONS[id] && icon(ICONS[id]), VIEWS[id][0], id === 'sales' && ping && el('span', { class: 'ping' }, el('span', { class: 'hush' }, 'New sale')), counts[id] > 0 && el('span', { class: 'count' }, String(counts[id])));
  if (PHONE) phone.nav(tab, counts, ping); else if (easy()) {
    const rest = pages().filter((id) => ![...EASY_TABS, 'settings'].includes(id) && !UNDER[id]), open = moreOpen ?? rest.includes(UNDER[tab] || tab);
    $('tabs').replaceChildren(...EASY_TABS.filter((id) => VIEWS[id]).map((id) => tabButton(id, '')),
      el('button', { type: 'button', class: 'more', 'aria-expanded': String(open), onclick: () => { moreOpen = !open; renderNav(); $('tabs').querySelector('.more').focus(); } }, icon('M5 12h.01M12 12h.01M19 12h.01'), 'More'),
      ...(open ? rest.map((id) => tabButton(id, '')) : []), tabButton('settings', 'last'));
  } else $('tabs').replaceChildren(...pages().filter((id) => !UNDER[id]).map((id) => tabButton(id, id === 'account' ? 'last' : '')));
  saleBanner(ping);
  $('pulse').textContent = niftyBusy ? 'Syncing Nifty…' : busy ? 'Working…' : watchText();
  document.title = counts.sales + counts.todo + counts.social ? `(${counts.sales + counts.todo + counts.social}) Flow State` : 'Flow State';
}
function render() {
  const first = newHere(); document.documentElement.classList.toggle('signup', first);
  if (first) return void $('view').replaceChildren(...viewSignUp());
  if (tab === 'sales' && !document.hidden) sawSales(); renderNav(); $('view').dataset.page = VIEWS[tab][0]; $('view').style.cssText = `--page:${JSON.stringify(VIEWS[tab][0])};--chars:${VIEWS[tab][0].length}`; $('view').replaceChildren(...VIEWS[tab][1]().flat().filter(Boolean)); if (tab === 'home') subs.popup();
}
// Each page you open is a step in the browser's history, so the mouse and browser Back and Forward buttons work.
let started = false;
function go(id, step = true) { if (id === 'ship') { saleTab = 'ship'; id = 'sales'; } if (id === 'developer' && !canDevelop(keys)) id = 'settings'; const same = tab === id && started; tab = id; if (step) history[same || !started ? 'replaceState' : 'pushState'](null, '', `#${id}`); started = true; render(); scrollTo(0, 0); }
addEventListener('popstate', () => {
  const id = location.hash.slice(1);
  if (!Object.hasOwn(VIEWS, id) || !started) return;
  if ($('dialog').open) { history.pushState(null, '', `#${tab}`); leaveModal(); return; } // Back closes a pop-up first
  if (id !== tab) go(id, false);
});

async function refresh() {
  state = upgradePosts(cat.upgrade((await chrome.storage.local.get('state')).state));
  aiLog = await readLog(); quietShops = (await chrome.storage.local.get('quiet')).quiet || {};
  synced = (await chrome.storage.local.get('syncInfo')).syncInfo || {};
  applyLook(state.settings.look); VIEWS.assistant[0] = state.settings.me.helper || 'Assistant';
  const s = await chrome.storage.session.get(['busy', 'niftyBusy', 'updateReady']);
  if (!WEB) $('update').hidden = !s.updateReady;
  busy = !!s.busy && Date.now() - s.busy < 15 * 60000;
  niftyBusy = !!s.niftyBusy && Date.now() - s.niftyBusy < 5 * 60000;
}
// Redraw when data changes, but never wipe a form or search you're in the middle of.
let stale = false; // changes that arrive while this tab is hidden are drawn once, when you come back
document.addEventListener('visibilitychange', () => { if (!document.hidden && stale) { stale = false; changed(); } });
async function changed() {
  await refresh();
  if (newHere()) return; // keeps what is being typed
  if (document.hidden) { stale = true; renderNav(); return; }
  const typing = $('view').contains(document.activeElement) && document.activeElement.matches('input:not([type=checkbox]), textarea, select');
  if (tab === 'auto' && autoPane === 'history') drawLog();
  if (tab === 'social') { renderNav(); social.refresh(); return; } // the composer stays exactly as you left it
  if (tab === 'inventory' && typing) { renderNav(); refreshTable(); } else if (typing || (tab === 'finder' && document.querySelector('#finder select:focus')) || ['auto', 'settings', 'account', 'assistant', 'bulk'].includes(tab)) renderNav(); else render();
}
let soon = 0; // changes that come together are drawn together
chrome.storage.onChanged.addListener((c) => { if (c.doing) showDoing().then(() => tab === 'todo' && changed());
  if (c.state || c.busy || c.niftyBusy || c.quiet) soon ||= setTimeout(() => { soon = 0; changed(); }, 150);
  if (c.updateReady && !WEB) $('update').hidden = false;
  if (c.syncInfo) { synced = c.syncInfo.newValue || {}; showSync(); }
  if (c.aiLog) { aiLog = c.aiLog.newValue || null; $('dev')?.replaceChildren(...developer()); } });

if (!WEB) await catchUp().catch(() => {});
watchPc();
if (!WEB) $('update').onclick = () => { if (confirm('Update Flow State now? This page closes and opens again, so save what you are typing first.')) act('updateNow'); };
await refresh(); await showDoing();
await startLog(state.finds); aiLog = await readLog();
keys = await secrets.get();
await bulk.load();
if (PHONE) await quick.load();
if (OLD_ADDRESS && newHere()) { location.replace(PHONE_APP + location.hash); await new Promise(() => {}); } // nothing saved here yet
const back = WEB && location.hash.startsWith('#google&') && new URLSearchParams(location.hash.slice(8)); // Google sends the web version back here
const RESET = /^#reset=([0-9a-f]{43})$/, resetting = RESET.exec(location.hash)?.[1];
const pairing = /^#connect=/i.test(location.hash) && cleanPair(location.hash);
go(Object.hasOwn(VIEWS, location.hash.slice(1)) ? location.hash.slice(1) : 'home');
if (TEST_SITE) document.body.append(el('div', { class: 'testbar' }, 'Test version', TESTER ? button('End test', endTest, 'primary') : slow('Put to live', 'Checking…', liveDialog, 'primary')));
sendProfile(); findAdmin();
if (back) { toast('Signing in…'); try {
  const google = webAnswer(back);
  if (google.gmail) { await send('mailConnect', { google }); keys = await secrets.get(); go(google.gmail); toast('Gmail connected. Press the button again.'); } else await signIn({ how: 'google', google });
} catch (err) { toast(err.message, true); } }
// Opened from a Connect my phone link.
async function follow(code) { toast('Connecting…'); try { await connect(code); } catch (err) { toast(err.message, true); } }
if (pairing) follow(pairing);
if (resetting) resetForm(resetting);
addEventListener('hashchange', () => { const reset = RESET.exec(location.hash)?.[1]; if (reset) { go('home'); resetForm(reset); } if (/^#connect=/i.test(location.hash)) { const code = cleanPair(location.hash); go('home'); follow(code); } });
