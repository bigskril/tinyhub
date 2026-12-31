// Runs in the background: watches for sales, works through jobs, and runs the automations you switched on.
import { MARKETS, MARKET_IDS, marketFromUrl, isPage, listingId, listingUrl } from './lib/markets.js';
import * as core from './lib/core.js';
import * as cat from './lib/catalog.js';
import * as statements from './lib/statements.js';
import * as ebay from './lib/ebay.js';
import * as nifty from './lib/nifty.js';
import * as sync from './lib/nifty-sync.js';
import * as gmail from './lib/gmail.js';
import * as mail from './lib/mail-sync.js';
import { extractPage } from './lib/extract.js';
import { fillForm, followSteps, repeatClicks, pageGone, pressList, listedYet } from './lib/pages.js';
import { SITES, siteGaps, sitePicks } from './lib/forms.js';
import { normalize } from './lib/match.js';
import * as quiet from './lib/quiet.js';
import * as receipts from './lib/receipts.js';
import { DELIST, LIST, OFFER, SHARE, FOLLOW, editPage } from './lib/recipes.js';
import { toBase64, addFile, getPhoto, hasPhoto, allPhotoIds, getThumb, deletePhoto, copiesOf } from './lib/photos.js';
import * as cloud from './lib/cloud.js';
import { ownerIsAdmin } from './lib/owner.js';
import { SHARED_AI } from './lib/ai.js';
import { print } from './lib/lock.js';
import { deviceSync, photosOf } from './lib/device-sync.js';
import * as subs from './lib/subscriptions.js';
import * as social from './lib/social.js';
import * as finder from './lib/finder.js';
import * as value from './lib/value.js';
import * as ship from './lib/shipping.js';
import * as offers from './lib/offers.js';
import * as places from './lib/places.js';
import * as store from './lib/store.js';
import { readListings } from './lib/store-page.js';
import { readCards, readPhotos, readDepop, readTikTok } from './lib/finder-page.js';
import { postLink, readPostPage, grabVideo, grabPhotos, videoPiece, OWN_PAGE, ownPosts } from './lib/post-stats.js';
import { getVideo, putVideo, dropVideo, deleteVideo, allVideoKeys, base64 } from './lib/video.js';
import { preparePhoto } from './lib/slides.js';
import { findUpload, addChunk, fillPost, pressPost, saysPosted } from './lib/post-page.js';

const APP = chrome.runtime.getURL('app.html');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- Saved data ----------

const saved = async () => (await chrome.storage.local.get('state')).state, ready = (state) => social.upgradePosts(cat.upgrade(state));
const load = async () => ready(await saved());

// One change at a time, so background work can't overwrite something you just clicked.
let queue = Promise.resolve();
function change(fn) {
  const run = queue.then(async () => {
    const was = await saved(), before = JSON.stringify(was), state = ready(was), result = await fn(state);
    if (JSON.stringify(state) !== before) await chrome.storage.local.set({ state }); // saving makes every open page redraw and sync
    await badge(state);
    return result;
  });
  queue = run.catch(() => {});
  return run;
}

async function badge(state) {
  const n = core.openCount(state) + social.postsNeedingYou(state) + cat.itemsWaiting(state);
  await chrome.action.setBadgeBackgroundColor({ color: '#7c3aed' });
  await chrome.action.setBadgeText({ text: n ? String(n) : '' });
}

const note = (mp, message, bad) => change((s) => cat.log(s, mp, message, bad));

// ---------- The helper window ----------

// Every page Flow State works on opens in one minimized window, never beside your own tabs.
// It has to open at full size first: a window that starts out minimized gives its pages no size at all.
const HELPER = chrome.runtime.getURL('helper.html');
let making = null;
async function helper() {
  const { helpWin } = await chrome.storage.session.get('helpWin');
  if (helpWin && await chrome.windows.get(helpWin).catch(() => null)) return helpWin;
  return making ||= (async () => {
    const all = await chrome.windows.getAll({ windowTypes: ['normal'] });
    if (!all.length) throw new Error('Open a browser window so Flow State can work.');
    const [left] = await chrome.tabs.query({ url: HELPER }); // the browser brought it back after a restart
    let id = left?.windowId;
    if (id) await chrome.windows.update(id, { state: 'minimized' }).catch(() => {}); // it comes back at full size
    else try {
      const front = all.find((w) => w.focused);
      id = (await chrome.windows.create({ url: HELPER, width: 1280, height: 900, focused: false })).id;
      await chrome.windows.update(id, { state: 'minimized' });
      if (front) await chrome.windows.update(front.id, { focused: true });
    } catch { return all[0].id; } // no second window possible: a background tab, as before
    await chrome.storage.session.set({ helpWin: id });
    return id;
  })().finally(() => { making = null; });
}
// Listing and removing share one small pinned tab in the window you already have open. It goes from shop to shop, and closes when the queue is done.
async function front() {
  const { helpWin } = await chrome.storage.session.get('helpWin'), all = (await chrome.windows.getAll({ windowTypes: ['normal'] })).filter((w) => w.id !== helpWin && !w.incognito);
  if (!all.length) throw new Error('Open a browser window so Flow State can work.');
  return (all.find((w) => w.focused) || all[0]).id;
}
async function openPinned(url) {
  const { pinTab } = await chrome.storage.session.get('pinTab');
  let tab = pinTab && await chrome.tabs.get(pinTab).catch(() => null);
  if (tab) {
    // Emptied first, so a form can never be mistaken for the one before it. A page that won't leave is closed instead.
    await chrome.tabs.update(tab.id, { url: 'about:blank' }).catch(() => {});
    let clear = false;
    for (let i = 0; i < 60 && !clear; i++) { if (i) await sleep(50); clear = (await chrome.tabs.get(tab.id).catch(() => null))?.url === 'about:blank'; }
    if (!clear) { await closePinned(); tab = null; }
  }
  if (!tab) {
    tab = await chrome.tabs.create({ url: 'about:blank', active: false, pinned: true, windowId: await front() });
    await chrome.storage.session.set({ pinTab: tab.id });
  }
  await chrome.tabs.update(tab.id, { url, muted: true });
  return tab;
}
async function closePinned() {
  const { pinTab } = await chrome.storage.session.get('pinTab');
  if (pinTab) await chrome.tabs.remove(pinTab).catch(() => {});
  await chrome.storage.session.remove('pinTab');
}
// Always a background tab: making it the active one in a minimized window takes its size away.
async function openQuiet(url) {
  const windowId = await helper(), hidden = (await chrome.windows.get(windowId)).state === 'minimized';
  const tab = await chrome.tabs.create({ url: 'about:blank', active: false, windowId });
  await chrome.tabs.update(tab.id, { url, muted: true });
  if (hidden && (await chrome.windows.get(windowId)).state !== 'minimized') await putAway(); // Opera can bring a window up when it gets a new tab
  return tab;
}
async function bringUp(tabId) {
  await chrome.tabs.update(tabId, { active: true, muted: false });
  await chrome.windows.update((await chrome.tabs.get(tabId)).windowId, { state: 'normal', focused: true });
}
// Tab numbers are reused after a restart, so a saved one only counts inside this session's helper window.
async function ours(tabId) {
  const { helpWin } = await chrome.storage.session.get('helpWin'), tab = tabId && await chrome.tabs.get(tabId).catch(() => null);
  return !!tab && !!helpWin && tab.windowId === helpWin;
}
const shut = async (tabId) => { if (await ours(tabId)) await chrome.tabs.remove(tabId).catch(() => {}); };
async function putAway() {
  const { helpWin } = await chrome.storage.session.get('helpWin');
  if (helpWin) await chrome.windows.update(helpWin, { state: 'minimized' }).catch(() => {});
}

// Closes the helper window once nothing in it is needed, so it never comes up by itself or returns when the browser starts.
// The browser's own start page (GX Corner) doesn't count. The last window stays: closing it would close the browser.
async function closeHelper() {
  for (const { windowId } of await chrome.tabs.query({ url: HELPER })) {
    const tabs = await chrome.tabs.query({ windowId });
    if (!tabs.every((t) => t.url === HELPER || /^(chrome|opera|browser):/.test(t.url))) continue;
    if ((await chrome.windows.getAll({ windowTypes: ['normal'] })).length > 1) await chrome.windows.remove(windowId).catch(() => {});
  }
}

// ---------- Tabs ----------
async function waitForLoad(tabId, first = 1000) {
  for (let i = 0; i < 260; i++) {
    await sleep(i ? 150 : first);
    const tab = await chrome.tabs.get(tabId);
    if (tab.status === 'complete' && tab.url !== 'about:blank') return;
  }
}

async function inPage(tabId, func, ...args) {
  // Long page tasks outlive the browser's idle limit for background workers, so keep this one awake.
  const awake = setInterval(() => chrome.runtime.getPlatformInfo(), 20000);
  try {
    const [r] = await chrome.scripting.executeScript({ target: { tabId }, func, args });
    if (r?.result === undefined || r.result === null) throw new Error('The page moved on before the task finished.');
    return r.result;
  } finally { clearInterval(awake); }
}

async function withPinned(url, work) {
  const tab = await openPinned(url);
  await waitForLoad(tab.id, 100); // it was emptied first, so the page before can't be mistaken for this one
  return work(tab.id);
}
// Opens a page out of sight, runs the work, and always closes it.
async function withTab(url, work) {
  const tab = await openQuiet(url);
  await chrome.storage.session.set({ workTab: tab.id });
  try {
    await waitForLoad(tab.id);
    return await work(tab.id);
  } finally {
    await chrome.tabs.remove(tab.id).catch(() => {});
    await chrome.storage.session.remove('workTab');
  }
}

async function closeLeftoverTab() {
  const { workTab } = await chrome.storage.session.get('workTab');
  if (workTab) await chrome.tabs.remove(workTab).catch(() => {});
  await closePinned();
  await chrome.storage.session.remove(['workTab', 'busy', 'doing']);
}

// ---------- Sales ----------

async function recordSold(mp, page) {
  const result = await change((s) => {
    const r = core.applySoldPage(s, mp, page);
    if (['ok', 'none'].includes(r.status)) ship.applyPage(s, mp, page);
    for (const sale of r.created) {
      const row = page.rows.find((x) => x.money && sale.orderUrl && x.hrefs.includes(sale.orderUrl));
      if (row) Object.assign(sale, row.money);
    }
    cat.queueDelists(s, r.created);
    return r;
  });
  await alertSales(result.created);
  return result;
}

const problem = (mp, detail) => change((s) => { s.checks[mp] = { ...s.checks[mp], at: Date.now(), status: 'error', detail }; });

async function checkMarket(mp) {
  const { settings } = await load();
  try {
    if (mp === 'ebay' && await ebay.connected()) {
      const rows = ebay.orderRows(await ebay.orders(Date.now() - 30 * 86400000));
      await recordSold('ebay', { url: settings.markets.ebay.soldUrl, textLength: 999, hasPassword: false, robotCheck: false, rows });
    } else {
      await withTab(settings.markets[mp].soldUrl, async (id) => recordSold(mp, await inPage(id, extractPage)));
    }
  } catch (e) { await problem(mp, e.message); }
}

// Sales come from Nifty, Gmail and eBay's own connection. A marketplace page is never opened to look for them.
async function checkSales() {
  if ((await load()).settings.markets.ebay.on && await ebay.connected()) await checkMarket('ebay');
  await chrome.storage.local.set({ lastCheck: Date.now() });
}

// Only when you press Test quiet checks. Asks with this browser's own sign-in, which never leaves it.
const SERVER_SHOPS = ['poshmark', 'mercari'];
const quietNow = async () => (await chrome.storage.local.get('quiet')).quiet || {};
const saveQuiet = async (mp, patch) => { const all = await quietNow(); all[mp] = patch && { ...all[mp], ...patch }; if (!patch) delete all[mp]; await chrome.storage.local.set({ quiet: all }); };
const askShop = async (url) => { const r = await fetch(url, { credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(30000) }); return { url: r.url, status: r.status, raw: await r.text() }; };
const quietTest = () => alone(async () => {
  const s = await load(), out = [];
  for (const mp of MARKET_IDS.filter((m) => s.settings.markets[m].on)) {
    const { soldUrl } = s.settings.markets[mp], found = { mp, page: null, data: [], why: '' };
    out.push(found);
    try {
      found.page = quiet.judge(s, mp, await askShop(soldUrl), soldUrl);
      if (quiet.proven(found.page)) { found.ready = true; await saveQuiet(mp, { url: soldUrl, status: '', seen: [] }); continue; }
      if (['signin', 'blocked'].includes(found.page.state)) continue; // a refusal is an answer: it is not asked again
      const urls = await withTab(soldUrl, async (id) => { await sleep(5000); return inPage(id, () => performance.getEntriesByType('resource').filter((e) => ['fetch', 'xmlhttprequest'].includes(e.initiatorType)).map((e) => e.name)); });
      for (const url of quiet.worthAsking(mp, urls)) {
        await sleep(400);
        const r = await askShop(url).then((a) => quiet.judge(s, mp, a)).catch(() => null);
        if (r) found.data.push(r);
        if (quiet.proven(r)) { found.ready = true; await saveQuiet(mp, { url, status: '', seen: [] }); break; }
        if ([403, 429].includes(r?.status)) break;
      }
      found.data.sort((a, b) => b.sold - a.sold);
    } catch (e) { found.why = e.message; }
  }
  return out;
});

/** Every 3 minutes for each shop you turned on, or 15 where sale emails work. Stops by itself when a shop refuses, signs you out or changes its page. */
async function watchQuiet() {
  for (const [mp, w] of Object.entries(await quietNow())) {
    const s = await load();
    if (!w.on || w.status || !s.settings.markets[mp].on) continue;
    if (w.server && Date.now() - (w.told || 0) > 3 * 60000) { await saveQuiet(mp, { told: Date.now() }); await tellServer(mp).catch(() => {}); }
    if (Date.now() - (w.at || 0) < quiet.waitFor(s, mp, w)) continue;
    await saveQuiet(mp, { at: Date.now() });
    let got; try { got = await askShop(w.url); } catch { continue; } // offline: the next look tries again
    if (got.status >= 500) continue;
    const r = quiet.look(s, mp, quiet.judge(s, mp, got, w.url === s.settings.markets[mp].soldUrl ? w.url : null), got.raw, w.seen);
    if (r.bad) {
      const bad = r.bad === 'signin' || r.bad === 'blocked' ? 5 : (w.bad || 0) + 1; // a blank or odd answer may pass
      await saveQuiet(mp, { bad, seen: [], ...(bad >= 5 && { status: r.bad }) });
      if (bad >= 5) await chrome.notifications.create(`quiet-${mp}`, { type: 'basic', iconUrl: 'icons/128.png', title: `${MARKETS[mp].name} checks stopped`, message: 'Open Sales in Flow State to see why.' });
      continue;
    }
    if (r.sales.length) await recordSold(mp, { url: s.settings.markets[mp].soldUrl, textLength: 999, rows: r.sales.map((id) => ({ texts: [], hrefs: [listingUrl(mp, id)], context: 'Sold' })) });
    await saveQuiet(mp, { bad: 0, ok: Date.now(), seen: r.seen });
  }
}
// The server needs to know which listings to look for, sent again only when they change, and that this browser is looking, so it stays away.
async function tellServer(mp, extra) {
  const s = await load(), { sold, live } = quiet.idsOf(s, mp), title = new Map(s.items.map((i) => [i.links[mp]?.id, i.title.slice(0, 80)])), listed = Object.fromEntries(live.slice(0, 3000).map((id) => [id, title.get(id)]));
  const sign = JSON.stringify([listed, sold]), { quietSent = {} } = await chrome.storage.session.get('quietSent');
  const { token } = await onServer(), put = (body) => cloud.account(SHARED_AI, 'PUT', '/watch/shop', token, body);
  if (!extra && quietSent[mp] === sign) return put({ mp, here: true });
  await put({ mp, live: listed, sold: sold.slice(0, 200), ...extra });
  if (!extra) await put({ mp, here: true });
  await chrome.storage.session.set({ quietSent: { ...quietSent, [mp]: sign } });
}
async function quietSet({ mp, on, server }) {
  const w = (await quietNow())[mp];
  if (!w) throw new Error('Set up frequent checks first.');
  if (server) {
    if (!SERVER_SHOPS.includes(mp)) throw new Error('This shop can only be checked from this browser.');
    // Only this shop's own cookies, and only after the browser asked you.
    const jar = await chrome.cookies.getAll({ url: w.url }), cookies = jar.map((c) => `${c.name}=${c.value}`).join('; ');
    if (!cookies) throw new Error(`Sign in to ${MARKETS[mp].name} in this browser first.`);
    await tellServer(mp, { url: w.url, cookies });
    return saveQuiet(mp, { server: true });
  }
  if (w.server && (server === false || !on)) await cloud.account(SHARED_AI, 'DELETE', '/watch/shop', (await onServer()).token, { mp });
  await saveQuiet(mp, server === false ? { server: false } : { on, server: on && !!w.server, status: '', bad: 0, at: 0, seen: [] });
}

// Waits its turn, so two things never open pages at once.
async function alone(fn) {
  for (let i = 0; working && i < 90; i++) await sleep(1000);
  if (working) throw new Error('Flow State is still busy with something else. Try again in a few minutes.');
  working = true;
  const awake = keepAwake();
  await chrome.storage.session.set({ busy: Date.now() });
  try { return await fn(); } finally { working = false; clearInterval(awake); await chrome.storage.session.remove('busy'); }
}

// ---------- Tracking numbers ----------

// Some marketplaces show the number only on the order's own page. Those are opened only when you press Look now.
/** Reads one carrier page that is open, and moves its parcel along. null: the page never showed that parcel. */
async function readCarrier(tabId, no) {
  let text = '', st = '';
  for (let i = 0; i < 12 && !st; i++) { await sleep(1500); text = await inPage(tabId, () => document.body?.innerText || ' '); st = ship.carrierSays(text, no); }
  if (!st && !text.toUpperCase().replace(/[\s-]/g, '').includes(no)) return null;
  return change((s) => ship.applyCarrier(s, no, st));
}
const findTracking = () => alone(async () => {
  const lost = (s) => ship.untracked(s).filter((x) => !ship.orderPage(x)), stop = new Map();
  let s = await load(), found = 0, moved = 0;
  if (s.nifty.on && lost(s).some((x) => x.mp === 'depop')) try { const orders = await nifty.latestOrders(); await change((now) => sync.linkOrders(now, orders)); s = await load(); } catch { /* The sold page can still tell. */ }
  for (const mp of new Set(lost(s).map((x) => x.mp))) if (s.settings.markets[mp].on && s.checks[mp]?.status !== 'blocked') await checkMarket(mp);
  for (const x of ship.untracked(await load()).filter((x) => ship.orderPage(x)).slice(0, 15)) {
    if (stop.has(x.mp)) continue;
    const url = ship.orderPage(x);
    try {
      const page = await withTab(url, (id) => inPage(id, extractPage, 12000)), [status, why] = core.classify(page, url);
      if (['signin', 'blocked'].includes(status)) { stop.set(x.mp, `${MARKETS[x.mp].name}: ${why}`); await change((now) => { now.checks[x.mp] = { ...now.checks[x.mp], at: Date.now(), status, detail: why }; }); continue; }
      const track = status === 'ok' && ship.trackingOn(page);
      if (track) found += await change((now) => ship.addTracking(now, x.id, track));
    } catch { /* The next order may still open. */ }
  }
  for (const x of ship.undelivered(await load()).slice(0, 25)) {
    const { carrier, no } = x.ship;
    if (stop.has(carrier)) continue;
    try { const n = await withTab(ship.trackUrl(x.ship), (id) => readCarrier(id, no)); if (n == null) stop.set(carrier, `${ship.CARRIERS[carrier][0]} didn’t show the parcel here. Choose Track on the order instead, and Flow State reads that page.`); else moved += n; } catch { /* The next one may still open. */ }
  }
  return { found, moved, left: ship.untracked(await load()).length, why: [...stop.values()].join(' ') };
});

// ---------- Signing in to marketplaces ----------

// You sign in on the site's own page. Flow State only sees whether that page still asks for it, never what you type.
// The browser keeps the sign-in, like any other site you use.
async function signInState() { // runs in the page
  const vinted = /(^|\.)vinted\.com$/.test(location.hostname), out = vinted && !!document.querySelector('[data-testid="header--login-button"]');
  let member = '';
  if (vinted && !out) member = document.querySelector('header a[href*="/member/"]')?.pathname.match(/\/member\/(\d+)/)?.[1] || await fetch('/api/v2/users/current').then((r) => r.json()).then((r) => String(r.user?.id || '')).catch(() => '');
  const closet = document.querySelector('header a[href*="/closet/"], nav a[href*="/closet/"]');
  return { out, member, url: location.href, textLength: document.body?.innerText.length || 0, hasPassword: !!document.querySelector('input[type="password"]'), closet: closet?.pathname.match(/^\/closet\/([\w.-]+)/)?.[1] || '' };
}
let signing = null;
async function signIn(mp) {
  if (!MARKETS[mp]) throw new Error('Unknown marketplace.');
  if (signing) { await chrome.windows.update(signing, { focused: true }).catch(() => {}); throw new Error('Finish the sign-in window that is already open first.'); }
  const { soldUrl, signIn: door, home } = MARKETS[mp], target = home || soldUrl, awake = keepAwake(); // your sold page, because only you can open it
  const good = (p) => marketFromUrl(p.url) === mp && !p.out && core.classify(p, home ? null : target)[0] === 'ok' && (mp !== 'poshmark' || !!p.closet);
  let seen = null;
  try {
    const win = await chrome.windows.create({ url: door || target, type: 'popup', width: 560, height: 800, focused: true });
    signing = win.id;
    for (let i = 0, twice = 0; i < 300 && twice < 2; i++) { // ten minutes
      await sleep(2000);
      const [tab] = await chrome.tabs.query({ windowId: win.id });
      if (!tab) break; // you closed it
      const p = tab.status === 'complete' ? await inPage(tab.id, signInState).catch(() => null) : null;
      twice = p && good(p) ? twice + 1 : 0;
      if (twice) seen = p;
    }
    if (seen) await chrome.windows.remove(win.id).catch(() => {});
  } finally { signing = null; clearInterval(awake); }
  // Some sites land on their home page after signing in, so look once more before saying it failed.
  if (!seen) { const p = await alone(() => withTab(target, async (id) => { await sleep(4000); return inPage(id, signInState); })); if (good(p)) seen = p; }
  if (!seen) throw new Error(`${MARKETS[mp].name} still asks you to sign in.`);
  await change((s) => {
    Object.assign(s.settings.markets[mp], { signedIn: Date.now(), ...(seen.closet && { listUrl: `https://poshmark.com/closet/${seen.closet}` }), ...(/^\d+$/.test(seen.member) && { listUrl: `https://www.vinted.com/member/${seen.member}` }) });
    if (s.checks[mp]?.status === 'signin') Object.assign(s.checks[mp], { status: 'none', detail: '' });
  });
  return { closet: seen.closet };
}

// ---------- Your first store ----------

// Signs you in, then reads what you have for sale. The window stays in view, because pages that load as you scroll stop when hidden.
async function readStore(mp) {
  if (!store.STORES.includes(mp)) throw new Error('Flow State can’t read this store yet.');
  let list = [];
  if (mp === 'ebay' && await ebay.connected()) list = (await ebay.activeListings()).map((l) => ({ ...l, url: listingUrl('ebay', l.id) }));
  else {
    await signIn(mp);
    const { listUrl } = (await load()).settings.markets[mp];
    if (mp === 'vinted' && !/\/member\/\d+/.test(listUrl)) throw new Error('You’re signed in, but Flow State couldn’t find your Vinted profile page.');
    const page = (n) => { const u = new URL(listUrl); if (mp === 'poshmark') u.searchParams.set('availability', 'available'); if (mp === 'ebay') { u.searchParams.set('limit', '200'); u.searchParams.set('offset', String(n * 200)); } return u.href; };
    list = await alone(async () => {
      const win = await chrome.windows.create({ url: page(0), type: 'popup', width: 1100, height: 850, focused: true });
      try {
        const [tab] = await chrome.tabs.query({ windowId: win.id }), all = new Map();
        for (let n = 0; n < (mp === 'ebay' ? 10 : 1); n++) {
          if (n) await chrome.tabs.update(tab.id, { url: page(n) });
          await waitForLoad(tab.id);
          const p = await inPage(tab.id, signInState), [status, why] = core.classify(p, listUrl);
          if (status !== 'ok' && !(status === 'empty' && !n)) { if (n) break; throw new Error(why); }
          const before = all.size;
          for (const l of await inPage(tab.id, readListings, MARKETS[mp].listing.source)) all.set(listingId(mp, l.url), l);
          if (all.size === before) break;
        }
        return [...all.values()];
      } finally { await chrome.windows.remove(win.id).catch(() => {}); }
    });
  }
  return store.freshListings(await load(), mp, list);
}
// shortcut: photos still to copy are forgotten if the browser closes meanwhile. Reading the store again doesn't fetch them; add them in the item.
async function storePhotos(photos) {
  const awake = keepAwake();
  try {
    for (let n = 0; n < photos.length; n += 5) {
      const got = await inBatches(photos.slice(n, n + 5), async ({ id, img }) => {
        const file = await nifty.getImage(store.largePhoto(img)).catch(() => nifty.getImage(img)).catch(() => null);
        try { return file && { id, photo: await addFile(file) }; } catch { return null; }
      });
      await change((s) => { for (const g of got.filter(Boolean)) { const i = cat.findItem(s, g.id); if (i && !i.d.photos.length) i.d.photos = [g.photo]; } });
    }
  } finally { clearInterval(awake); }
}

// ---------- The fast watch: every 30 seconds, no pages opened ----------

const keepAwake = () => setInterval(() => chrome.runtime.getPlatformInfo(), 20000);

async function takeRows(rows, patch = {}) {
  const r = await change((s) => {
    const out = sync.applyRows(s, rows);
    Object.assign(s.nifty, { status: 'ok', detail: '', okAt: Date.now() }, patch);
    cat.queueDelists(s, out.created);
    return out;
  });
  await alertSales(r.created);
  return r;
}

async function niftyFailed(e) {
  const before = (await load()).nifty.status;
  await change((s) => Object.assign(s.nifty, { status: e.signin ? 'signin' : 'error', detail: e.message, triedAt: Date.now() }));
  await chrome.storage.session.set({ niftyWait: Date.now() + 5 * 60000 });
  if (e.signin && before !== 'signin') await chrome.notifications.create('nifty', { type: 'basic', iconUrl: 'icons/128.png', title: 'Nifty needs you', message: 'Flow State can’t read Nifty any more. Connect it again in Settings.', priority: 2, requireInteraction: true });
}

// Reads the whole Nifty inventory. Listing links and descriptions follow in the background.
let syncing = null;
const syncNifty = () => (syncing ||= (async () => {
  const awake = keepAwake();
  await chrome.storage.session.set({ niftyBusy: Date.now() });
  try {
    const { rows, complete } = await nifty.allItems();
    const r = await takeRows(rows, { fullAt: Date.now(), triedAt: Date.now(), total: rows.length });
    const ids = new Set(rows.map((x) => x.id));
    const gone = complete ? (await load()).items.filter((i) => i.nifty && i.status === 'active' && !ids.has(i.nifty.id)).length : 0;
    await change((s) => {
      s.nifty.gone = gone;
      cat.log(s, 'Nifty', `Synced ${rows.length} items: ${r.added} added, ${r.updated} updated${r.created.length ? `, ${r.created.length} sold` : ''}`);
    });
    readDetails().catch(() => {}).then(copyPhotos).catch(() => {});
    if (r.created.length) tick({ rules: false }).catch(() => {});
    return { total: rows.length, added: r.added, updated: r.updated, sold: r.created.length };
  } catch (e) { await niftyFailed(e); throw e; } finally { clearInterval(awake); await chrome.storage.session.remove('niftyBusy'); syncing = null; }
})());

let detailing = false;
const triedDetails = new Set(); // so one unreadable item can't hold up the rest
async function readDetails() {
  if (detailing) return;
  detailing = true;
  const awake = keepAwake();
  try {
    for (;;) {
      const todo = sync.needDetails(await load()).map((i) => ({ item: i.id, id: i.nifty.id, sig: i.nifty.sig })).filter((t) => !triedDetails.has(t.id + t.sig)).slice(0, 4);
      if (!todo.length) return;
      const got = await Promise.allSettled(todo.map((t) => nifty.details(t.id)));
      if (got.every((g) => g.status === 'rejected')) return; // Nifty is busy: the next minute tries again
      todo.forEach((t) => triedDetails.add(t.id + t.sig));
      await change((s) => todo.forEach((t, n) => { if (got[n].value) sync.applyDetails(s, t.item, got[n].value, t.sig); }));
    }
  } finally { clearInterval(awake); detailing = false; }
}

async function watchNifty(state, now = Date.now()) {
  if (now - (state.nifty.fullAt || 0) >= sync.FULL_EVERY && now - (state.nifty.triedAt || 0) > 15 * 60000) { await syncNifty(); return; }
  let found = 0;
  // Newest sales first. Usually nothing has changed and this is a single small request.
  for (let page = 0; page < 8; page++) {
    const rows = await nifty.latestSold(page), news = sync.changedRows(await load(), rows);
    if (news.length) found += (await takeRows(news)).created.length;
    if (rows.length < nifty.SOLD_PAGE || news.length < rows.length) break;
  }
  if (now - (state.nifty.okAt || 0) > 4 * 60000) await change((s) => Object.assign(s.nifty, { status: 'ok', detail: '', okAt: now }));
  await chrome.storage.session.set({ niftyAt: now });
  if (found) tick({ rules: false }).catch(() => {});

  const { ordersAt = 0 } = await chrome.storage.session.get('ordersAt');
  const latest = await load();
  if ((sync.needMoney(latest) || sync.needNames(latest)) && now - ordersAt > 5 * 60000) {
    await chrome.storage.session.set({ ordersAt: now });
    const orders = await nifty.latestOrders();
    const queued = await change((s) => { const n = cat.queueDelists(s, sync.nameSales(s, orders)); sync.applyOrders(s, orders); return n; });
    if (queued) tick({ rules: false }).catch(() => {});
  }
  readDetails().catch(() => {}).then(copyPhotos).catch(() => {});
}

// Copies photos one item at a time and with pauses, so the sale watch always comes first.
let copying = false;
async function copyPhotos() {
  if (copying) return;
  copying = true;
  const awake = keepAwake();
  let batch = [], why = '';
  // The reason for a failure is saved with the results, so Inventory can show it.
  const flush = async () => { const b = batch, note = why; batch = []; why = ''; if (b.length) await change((s) => { b.forEach((x) => sync.applyPhotos(s, x)); s.nifty.photoNote = note; }); };
  try {
    for (;;) {
      const s = await load(), { photoWait = 0 } = await chrome.storage.session.get('photoWait');
      if (s.settings.paused || !s.nifty.on || s.nifty.status === 'signin' || Date.now() < photoWait) return;
      const i = sync.needPhotos(s).find((x) => !batch.some((b) => b.item === x.id));
      if (!i) return;
      await chrome.storage.session.set({ photoBusy: Date.now() });
      const got = { item: i.id, kind: sync.photoKind(i), ids: [], whole: true };
      batch.push(got);
      let links;
      try { links = await nifty.photoLinks(i.nifty.id, got.kind === 'cover' ? 1 : 24); }
      catch (e) { got.whole = false; why = e.message; await chrome.storage.session.set({ photoWait: Date.now() + (/slow down/.test(e.message) ? 10 : 2) * 60000 }); return; }
      got.ids = (await inBatches(links, async (l) => {
        const id = `n-${i.nifty.id.slice(0, 13)}-${l.id}`;
        try { if (!await hasPhoto(id)) await addFile(await nifty.getImage(l.url), id); return id; } catch (e) { got.whole = false; why = e.message; return null; }
      }, 4)).filter(Boolean);
      if (got.ids.length) await getThumb(got.ids[0]);
      if (batch.length >= 5) await flush();
      await sleep(300);
    }
  } finally { await flush().catch(() => {}); clearInterval(awake); await chrome.storage.session.remove('photoBusy'); copying = false; }
}

// eBay's official connection can be asked every minute. Nothing is saved unless the orders changed.
async function watchEbay() {
  const rows = ebay.orderRows(await ebay.orders(Date.now() - 2 * 86400000));
  const now = JSON.stringify(rows.map((r) => [r.hrefs, r.context]));
  const { ebayOrders } = await chrome.storage.session.get('ebayOrders');
  if (now === ebayOrders) return;
  const { settings } = await load();
  const r = await recordSold('ebay', { url: settings.markets.ebay.soldUrl, textLength: 999, hasPassword: false, robotCheck: false, rows });
  await chrome.storage.session.set({ ebayOrders: now });
  if (r.created.length) tick({ rules: false }).catch(() => {});
}

let watching = false;
async function watch() {
  if (watching) return;
  watching = true;
  try {
    const state = await load();
    if (state.settings.paused) return;
    const { niftyWait = 0 } = await chrome.storage.session.get('niftyWait');
    if (state.nifty.on && state.nifty.status !== 'signin' && Date.now() > niftyWait) try { await watchNifty(state); } catch (e) { if (!syncing) await niftyFailed(e); }
    await watchQuiet().catch(() => {});
    if (state.settings.auto && state.settings.markets.ebay.on && await ebay.connected()) try { await watchEbay(); } catch (e) { await problem('ebay', e.message); }
  } finally { watching = false; }
}

// ---------- Sale emails: every 30 seconds ----------

const inBatches = async (list, fn, size = 5) => { const out = []; for (let i = 0; i < list.length; i += size) out.push(...await Promise.all(list.slice(i, i + size).map(fn))); return out; };
// Looks at sender, subject and preview. Only likely sales and shipping news are opened in full.
const readMails = (ids, items) => inBatches(ids, async (id) => {
  const top = mail.parseMail(await gmail.peek(id));
  return mail.worthReading(top, items) || ship.worthReading(top) || offers.worthReading(top) ? mail.parseMail(await gmail.read(id)) : top;
});

let mailing = false;
async function watchMail() {
  if (mailing) return;
  mailing = true;
  const awake = keepAwake();
  try {
    const state = await load(), m = state.mail, now = Date.now();
    const { mailWait = 0 } = await chrome.storage.session.get('mailWait');
    if (state.settings.paused || !m.on || m.status === 'signin' || now < mailWait) return;
    try {
      const seen = new Set(m.seen), since = Math.max(m.since || 0, Math.min(m.okAt || now, now) - 86400000);
      const ids = (await gmail.list(since)).filter((id) => !seen.has(id));
      if (!ids.length) {
        if (m.status !== 'ok' || now - (m.okAt || 0) > 4 * 60000) await change((s) => Object.assign(s.mail, { status: 'ok', detail: '', okAt: now }));
        return;
      }
      const mails = await readMails(ids, state.items);
      const created = await change((s) => {
        const made = mail.applyMails(s, mails);
        ship.applyMails(s, mails);
        places.applyPlaces(s, mails);
        offers.applyMails(s, mails);
        Object.assign(s.mail, { status: 'ok', detail: '', okAt: now });
        cat.queueDelists(s, made);
        return made;
      });
      await alertSales(created);
      if (created.length) tick({ rules: false }).catch(() => {});
    } catch (e) {
      await change((s) => Object.assign(s.mail, { status: e.signin ? 'signin' : 'error', detail: e.message }));
      await chrome.storage.session.set({ mailWait: Date.now() + 3 * 60000 });
      if (e.signin) await chrome.notifications.create('gmail', { type: 'basic', iconUrl: 'icons/128.png', title: 'Gmail needs you', message: 'Flow State can’t read your sale emails any more. Connect Gmail again in Settings.', priority: 2, requireInteraction: true });
    }
  } finally { clearInterval(awake); mailing = false; }
}

// Shows what Flow State would have made of the last 60 days, and changes nothing.
async function tryPastMails() {
  const awake = keepAwake();
  try {
    const state = await load(), ids = new Set(), take = async (...a) => { for (const id of await gmail.list(...a)) ids.add(id); };
    for (const [mp, from] of Object.entries(mail.SENDERS)) {
      await take(Date.now() - 60 * 86400000, 60, from);
      for (const k of mail.knownSales(state, mp)) await take(k.from, 30, from, k.to);
    }
    return mail.tryMails(state, await readMails([...ids], state.items));
  } finally { clearInterval(awake); }
}

// Looks again at older emails for the labels and QR codes of orders still to ship. Emails already read are otherwise skipped.
async function findLabels() {
  const awake = keepAwake();
  try {
    const wants = ship.noLabel(await load());
    if (!wants.length) return 0;
    const ids = await gmail.list(Math.min(...wants.map((x) => x.foundAt)) - 86400000, 300, [...mail.SENDERS.depop, ...mail.SENDERS.poshmark, ...mail.SENDERS.ebay], 0, 'subject:(sale OR sold OR ship OR label)');
    const mails = await readMails(ids, (await load()).items);
    return await change((s) => { ship.applyMails(s, mails); return wants.length - ship.noLabel(s).length; });
  } finally { clearInterval(awake); }
}

// Reads the sale emails of sales whose city and state aren't known yet. Changes nothing else.
async function findPlaces() {
  const awake = keepAwake();
  try {
    const state = await load(), since = places.oldestUnknown(state);
    if (!since) return 0;
    const ids = await gmail.list(since - 86400000, 1500, places.TELLS.flatMap((mp) => mail.SENDERS[mp]), 0, 'subject:(sale OR sold OR label) -category:promotions');
    const mails = await readMails(ids, state.items);
    return await change((s) => places.applyPlaces(s, mails));
  } finally { clearInterval(awake); }
}

async function alertSales(sales) {
  const show = (id, title, message) => chrome.notifications.create(id, { type: 'basic', iconUrl: 'icons/128.png', title, message, priority: 2, requireInteraction: true });
  if (sales.length > 3) return show('many', `${sales.length} sales to look at`, 'Open Flow State to see them.');
  for (const s of sales) {
    const where = MARKETS[s.mp]?.name || 'another marketplace';
    const title = s.kind === 'double' ? `Sold twice! Also sold on ${where}` : s.kind === 'review' ? `Possible sale on ${where}` : `Sold on ${where}`;
    await show(s.id, title, `${s.title}${s.kind === 'sale' && s.remaining.length ? `\nStill listed on: ${s.remaining.map((m) => MARKETS[m].name).join(', ')}` : ''}`);
  }
}

// ---------- Jobs ----------

class NeedsYou extends Error {}

function assertAutomation(state, mp) {
  if (!cat.canAutomate(state, mp)) throw new NeedsYou(`${MARKETS[mp].name} steps need you, or turn on browser automation in Settings.`);
}

async function delist(state, item, job) {
  const { mp } = job;
  if (mp === 'ebay' && await ebay.connected()) return ebay.end(item);
  if (!DELIST[mp]) throw new NeedsYou(`Remove this one on ${MARKETS[mp].name} yourself.`);
  assertAutomation(state, mp);
  const id = job.linkId || item.links[mp]?.id;
  if (!id) throw new NeedsYou('No listing link is saved, so it has to be removed by hand.');
  // The address contains the listing's own id, so the steps can only touch that listing.
  const r = await withPinned(editPage(mp, id), async (tab) => {
    if (listingId(mp, (await chrome.tabs.get(tab)).url) !== id) return { ok: false, why: 'The site did not open that listing.' };
    return inPage(tab, followSteps, DELIST[mp]);
  });
  if (!r.ok) throw new NeedsYou(r.why);
  // Pressing the button isn't proof. Look at the listing again before calling it removed.
  const now = await withPinned(listingUrl(mp, id), async (tab) => inPage(tab, pageGone, listingId(mp, (await chrome.tabs.get(tab)).url) !== id));
  if (now !== 'gone') throw new NeedsYou(now === 'stuck' ? `${MARKETS[mp].name} asked for a sign-in or a human check, so Flow State couldn’t see whether the listing is gone. Please check it.` : 'The listing may still be up. Please check it.');
}

async function doJob(job, next) {
  const began = Date.now();
  const state = await load();
  const item = cat.findItem(state, job.itemId);
  if (!item) return;
  const { mp } = job;

  if (job.type === 'delist') {
    if (!job.linkId && !item.markets.includes(mp)) return;
    if (job.saleId && item.status !== 'sold') return; // the sale was undone meanwhile
    await delist(state, item, job);
    await change((s) => {
      const now = cat.findItem(s, item.id);
      // After a relist the item already points at its new listing: leave that alone.
      if (!job.linkId || now?.links[mp]?.id === job.linkId) cat.markDelisted(s, item.id, mp);
      cat.log(s, mp, `Removed ${item.title}`);
    });
    return;
  }

  if (item.status === 'sold') throw new NeedsYou('This item has sold, so it was not listed.');
  // A phone can't look up eBay's categories, so its requests get the one eBay suggests first.
  if (job.ask && mp === 'ebay' && !item.d.ebayCategory && await ebay.connected()) {
    const [first] = await ebay.suggestCategories(item.title).catch(() => []);
    if (first) { item.d.ebayCategory = first.id; await change((s) => { const i = cat.findItem(s, item.id); if (i) i.d.ebayCategory ||= first.id; }); }
  }
  const gaps = (job.press ? cat.gaps : cat.missing)(state, item, mp);
  if (gaps.length) throw new NeedsYou(`Add ${gaps.join(', ')} first.`);

  if (mp === 'ebay' && await ebay.connected()) {
    if (job.type === 'relist') { await ebay.end(item); await change((s) => cat.markDelisted(s, item.id, mp)); }
    const id = await ebay.publish(state, item);
    await change((s) => {
      cat.markListed(s, item.id, mp, { id, url: listingUrl(mp, id) });
      cat.log(s, mp, `${job.type === 'relist' ? 'Relisted' : 'Listed'} ${item.title}`);
    });
    return;
  }
  if (mp === 'ebay') throw new NeedsYou('Connect eBay in Settings first. Until then, list this one on eBay yourself.');
  if (!job.press) throw new NeedsYou('Ready to list. Press Finish to check it and list it.');
  if (job.type === 'list' && item.markets.includes(mp)) return; // it went up some other way meanwhile
  const { id, note, later } = await listOn(state, item, job, next);
  await change((s) => {
    const oldId = job.type === 'relist' && cat.findItem(s, item.id)?.links[mp]?.id;
    cat.markListed(s, item.id, mp, id && { id, url: listingUrl(mp, id) });
    if (oldId && oldId !== id) cat.addJob(s, 'delist', mp, item.id, Date.now(), { linkId: oldId });
    cat.log(s, mp, `${job.type === 'relist' ? 'Relisted' : 'Listed'} ${item.title} in ${Math.round((Date.now() - began) / 1000)} seconds.${id || later ? '' : ' Its link wasn’t shown, so open your listings page there once to add it.'}${note ? ` Not filled in: ${note}.` : ''}`);
  });
}

// Photos made ready for a shop. Kept for a little while, so the next item's can be done before its turn.
const shots = new Map();
function shot(id, shape = 0) {
  const k = `${id}|${shape}`;
  if (!shots.has(k)) {
    const made = toBase64(id, 1600, shape); shots.set(k, made); made.catch(() => shots.delete(k));
    if (shots.size > 40) shots.delete(shots.keys().next().value);
  }
  return shots.get(k);
}
const shotsFor = (item, mp) => Promise.all(item.d.photos.slice(0, SITES[mp].photos).map((p) => shot(p, SITES[mp].shape)));
const warm = (item, mp) => { if (item && SITES[mp]) shotsFor(item, mp).catch(() => {}); }; // a photo that can't be read is reported when its turn comes
const formFor = async (state, item, mp, press) => {
  const d = item.d, photos = await shotsFor(item, mp), lead = normalize(d.description).startsWith(normalize(item.title));
  // Depop has no title box, so the title leads the description, unless it is there already.
  const description = MARKETS[mp].titleMax || lead ? d.description : [item.title, d.description].filter(Boolean).join('\n\n');
  return { title: MARKETS[mp].titleMax ? item.title : '', description, price: cat.priceFor(state, item, mp), photos, press, picks: sitePicks(d, mp), choose: [siteGaps(d, mp).includes('a category') && 'Category first: other boxes, such as size, can stay closed until then', d.weightOz && `Weight: ${d.weightOz} oz`].filter(Boolean) };
};
const setJob = (id, patch) => change((s) => { const j = s.jobs.find((x) => x.id === id); if (j) Object.assign(j, patch); });
// Remembers what a form is for, so the listing is recognised when you publish it yourself.
async function watchForm(tabId, itemId, mp, oldId) {
  const { fills = {} } = await chrome.storage.session.get('fills');
  await chrome.storage.session.set({ fills: { ...fills, [tabId]: { itemId, mp, oldId } } });
}

// Looks for the item on your own listings page there. Returns its listing number when there is exactly one new match.
const myListings = (state, mp) => withPinned(state.settings.markets[mp].listUrl, (tab) => inPage(tab, extractPage));
async function findListed(state, item, mp, oldId, page) {
  page ||= await myListings(state, mp);
  const known = new Set([oldId, ...state.items.map((i) => i.links[mp]?.id)]), title = normalize(item.title);
  const ids = new Set(page.rows.filter((r) => r.texts.some((x) => normalize(x).startsWith(title))).flatMap((r) => r.hrefs.map((h) => listingId(mp, h))).filter((id) => id && !known.has(id)));
  return ids.size === 1 ? [...ids][0] : null;
}

// Listings that went up without showing their number. One look at your listings page finds them all, after the last item.
const unlinked = [];
async function linkUp() {
  for (const [mp, list] of Map.groupBy(unlinked.splice(0), (x) => x.mp)) {
    let left = list.map((x) => x.id);
    for (let n = 0; n < 2 && left.length; n++) {
      if (n) await sleep(5000); // a new listing can take a moment to show up
      await tell('Saving the links');
      const page = await myListings(await load(), mp).catch(() => null), still = [];
      for (const itemId of page ? left : []) {
        const state = await load(), item = cat.findItem(state, itemId), id = item && !item.links[mp] && await findListed(state, item, mp, null, page);
        if (id) await change((s) => { const i = cat.findItem(s, itemId); if (i?.markets.includes(mp)) i.links[mp] = { id, url: listingUrl(mp, id) }; });
        else if (item && !item.links[mp]) still.push(itemId);
      }
      if (page) left = still;
    }
    if (left.length) await note(mp, `${left.length} new ${left.length === 1 ? 'listing is' : 'listings are'} up without a link here. Open your listings page there once to add ${left.length === 1 ? 'it' : 'them'}.`);
  }
}

// Fills the site's form out of sight and presses List only when every box was read back. Anything else waits for you under Needs you.
async function listOn(state, item, job, next) {
  const { mp } = job, name = MARKETS[mp].name, oldId = job.type === 'relist' ? item.links[mp]?.id : null;
  if (job.pressed) {
    const id = await findListed(state, item, mp, oldId);
    if (id) return { id };
    throw new NeedsYou(`List was already pressed on ${name}, and Flow State can’t find the listing. Check ${name} before listing it again.`);
  }
  const yours = (why) => { throw new NeedsYou(why); };
  const form = formFor(state, item, mp, true); // the photos are made ready while the page loads
  form.catch(() => {});
  return withPinned(MARKETS[mp].newUrl, async (tab) => {
    await tell('Filling in the form');
    const data = await form;
    if (next) warm(cat.findItem(state, next.itemId), next.mp);
    const r = await inPage(tab, fillForm, data);
    if (r.problem) yours(r.problem);
    if (r.todo.length) yours(`Filled in, except: ${r.todo.join(', ')}. What Flow State saw: ${r.seen.join('; ').replace(/\.$/, '')}.${r.todo.includes('brand') ? ` To fix the brand, press Finish on ${name} and change Brand under ${name}.` : ''}`);
    // Saved before pressing, so a crash can never lead to two listings of the same item.
    await setJob(job.id, { pressed: true });
    await tell('Pressing List');
    const p = await inPage(tab, pressList, LIST[mp]).catch(() => ({ ok: true })); // the page moving on means it was pressed
    if (!p.ok) { await setJob(job.id, { pressed: false }); yours(p.why); }
    await tell('Checking that it’s up');
    let said = false, bad = '';
    for (const at = Date.now(); Date.now() - at < 50000;) {
      await sleep(200);
      const url = (await chrome.tabs.get(tab)).url, id = listingId(mp, url);
      if (id && id !== oldId && !/\/edit|\/create|\/new\b/.test(new URL(url).pathname)) return { id, note: r.skipped.join(', ') };
      const now = await inPage(tab, listedYet).catch(() => ({}));
      said ||= !!now.yes; bad = now.bad || '';
      if (said || !isPage(url, MARKETS[mp].newUrl)) break;
      if (bad && Date.now() - at > 10000) break;
    }
    if (said && job.type === 'list') { unlinked.push({ id: item.id, mp }); return { note: r.skipped.join(', '), later: true }; }
    let id = await findListed(state, item, mp, oldId).catch(() => null);
    for (let n = 0; n < 2 && !id && !said; n++) { await sleep(n ? 10000 : 4000); id = await findListed(state, item, mp, oldId).catch(() => null); } // a new listing can take a moment to show up
    if (id || said) return { id, note: r.skipped.join(', ') };
    yours(`List was pressed, but ${name} didn’t confirm it.${bad ? ` The page says: ${bad}` : ''} Check ${name} before trying again.`);
  });
}

// What the pinned tab is busy with, shown in Flow State while it works.
let doing = null, did = 0, askedFor = false;
const tell = (step) => chrome.storage.session.set({ doing: { ...doing, step } });

// One job at a time, because they share the pinned tab.
async function runJobs(until, type) {
  try { await workThrough(until, type); if (unlinked.length) await linkUp().catch(() => {}); } finally { doing = null; await closePinned(); await chrome.storage.session.remove('doing'); }
  if (askedFor) { askedFor = false; syncDevices(); } // your phone is waiting to hear
}
async function workThrough(until, type) {
  for (;;) {
    const state = await load();
    if (state.settings.paused || Date.now() > until) return;
    const job = await change((s) => { const j = cat.nextJob(s, Date.now(), type); if (j) j.status = 'running'; return j && { ...j }; });
    if (!job) { did = 0; return; }
    const rest = state.jobs.filter((j) => j.id !== job.id && j.status === 'waiting' && j.runAt <= Date.now()), after = rest.length;
    askedFor ||= !!job.ask;
    doing = { id: job.id, mp: job.mp, type: job.type, title: cat.findItem(state, job.itemId)?.title || 'Item', n: ++did, of: did + after };
    await tell(job.type === 'delist' ? 'Removing it' : 'Opening the page');
    try { await doJob(job, cat.nextJob({ jobs: rest.filter((j) => j.type !== 'delist') })); await change((s) => cat.endJob(s, job.id)); }
    catch (e) {
      const needsYou = e instanceof NeedsYou;
      // One notice per marketplace, so listing in bulk never fills the screen with them.
      if (needsYou && job.press && job.type !== 'delist') await chrome.notifications.create(`list-${job.mp}`, { type: 'basic', iconUrl: 'icons/128.png', title: `${MARKETS[job.mp].name} listing needs you`, message: `${cat.findItem(state, job.itemId)?.title || 'Item'}\n${e.message}`.slice(0, 300), priority: 2, requireInteraction: true }).catch(() => {});
      await change((s) => {
        cat.endJob(s, job.id, e.message, { retry: !!e.retry, needsYou });
        cat.log(s, job.mp, `${job.type}: ${e.message}`, !needsYou);
      });
    }
  }
}

// Fills a new-listing page in front of you, and leaves it for you to check and publish.
async function openFilled(id, mp, relist) {
  const state = await load(), item = cat.findItem(state, id);
  if (!item) throw new Error('That item no longer exists.');
  if (item.status === 'sold') throw new Error('This item has already sold.');
  if (!SITES[mp]) throw new Error('Connect eBay in Settings first.');
  const data = await formFor(state, item, mp, false), tab = await chrome.tabs.create({ url: MARKETS[mp].newUrl, active: false, windowId: await front() }); // yours: it stays open
  await watchForm(tab.id, id, mp, relist ? item.links[mp]?.id : null);
  await bringUp(tab.id);
  await waitForLoad(tab.id);
  const r = await inPage(tab.id, fillForm, data);
  if (r.problem) throw new Error(r.problem);
  return r;
}
// The page Flow State left open for this job, or a freshly filled one when it is gone.
async function finishJob(id) {
  const job = (await load()).jobs.find((j) => j.id === id);
  if (!job) return;
  if (await ours(job.tab)) return bringUp(job.tab);
  return openFilled(job.itemId, job.mp, job.type === 'relist');
}

// ---------- Automations ----------

async function runRules() {
  const state = await load();
  if (state.settings.paused) return;
  for (const [mp, rules] of Object.entries(state.settings.rules)) {
    if (!cat.canAutomate(state, mp) || state.checks[mp]?.status === 'blocked') continue;
    if (mp === 'ebay' && !await ebay.connected()) continue;
    const attempt = async (name, fn) => {
      const left = rules[name]?.on ? cat.allowance(state, mp, name) : 0;
      if (left) try { await fn(left); } catch (e) { await note(mp, `${name}: ${e.message}`, true); }
      if (left) await runJobs(Date.now() + 3 * 60000, 'delist'); // a sale found meanwhile comes first
    };
    await attempt('accept', (left) => (mp === 'ebay' ? acceptOffers(left) : acceptMailed(mp, left)));
    await attempt('relist', (left) => change((s) => {
      const due = cat.relistDue(s, mp).filter((i) => !s.jobs.some((j) => j.type === 'relist' && j.mp === mp && j.itemId === i.id && j.status !== 'done')).slice(0, left);
      for (const i of due) cat.addJob(s, 'relist', mp, i.id);
      if (due.length) cat.spend(s, mp, 'relist', due.length);
    }));
    await attempt('offer', (left) => sendOffers(state, mp, rules.offer.percent, left));
    if (mp === 'poshmark') {
      await attempt('share', (left) => repeat(mp, 'share', state.settings.markets[mp].listUrl, SHARE, Math.min(left, 25)));
      await attempt('follow', (left) => repeat(mp, 'follow', followersPage(state), FOLLOW, Math.min(left, 10)));
    }
  }
}

function followersPage(state) {
  const name = state.settings.markets.poshmark.listUrl.match(/\/closet\/([\w.-]+)/)?.[1];
  if (!name) throw new Error('Sign in to Poshmark under Settings > Marketplaces first, so Flow State knows your closet.');
  return `https://poshmark.com/user/${name}/followers`;
}

async function repeat(mp, rule, url, recipe, max) {
  if (rule === 'share' && !/\/closet\/[\w.-]+/.test(url)) throw new Error('Sign in to Poshmark under Settings > Marketplaces first, so Flow State knows your closet.');
  const r = await withTab(url, (tab) => inPage(tab, repeatClicks, { ...recipe, max }));
  await change((s) => {
    cat.spend(s, mp, rule, r.n);
    if (r.blocked) s.checks[mp] = { ...s.checks[mp], at: Date.now(), status: 'blocked', detail: 'The site asked for a human check. Flow State is staying away until you open the site yourself.' };
    cat.log(s, mp, `${rule}: ${r.n} done. ${r.why || ''}`.trim(), !!r.why);
  });
}

// Accepting is a sale, so everything is checked again right before each one.
async function acceptOffers(left) {
  const taken = new Set(), usd = (n) => `$${n.toFixed(2)}`;
  for (const o of (await ebay.waitingOffers()).sort((a, b) => b.offer - a.offer)) {
    if (taken.size >= left) return;
    if (taken.has(o.itemId) || o.qty !== 1) continue; // eBay doesn't say if an offer for several is each or in total
    const s = await load(), item = s.items.find((i) => i.links.ebay?.id === o.itemId), key = `accept.${o.id}`;
    const rule = s.settings.rules.ebay.accept; if (s.settings.paused || !rule.on) return;
    if (s.offered?.[key]) continue; // eBay already refused this one
    if (item && (item.status !== 'active' || s.sales.some((x) => x.state === 'review' && x.candidates?.includes(item.id)) || offers.promised(s, item.id))) continue; // sold, or maybe sold, somewhere else
    if (!cat.takesOffer(rule, { offer: o.offer, price: o.price ?? (item ? cat.priceFor(s, item, 'ebay') : null), cost: item?.d.cost ?? null })) continue;
    const title = item?.title || o.title || `listing ${o.itemId}`;
    let failed = null;
    try { await ebay.acceptOffer(o); taken.add(o.itemId); } catch (e) { if (e.retry) throw e; failed = e.message; }
    await change((now) => {
      if (failed) { now.offered ||= {}; now.offered[key] = Date.now(); } else { cat.spend(now, 'ebay', 'accept', 1); if (item) now.accepted[item.id] = Date.now(); }
      cat.log(now, 'ebay', failed ? `Offer of ${usd(o.offer)} not accepted for ${title}: ${failed}` : `Accepted ${usd(o.offer)} for ${title}`, !!failed);
    });
    if (!failed) await chrome.notifications.create(`accept-${o.id}`, { type: 'basic', iconUrl: 'icons/128.png', title: `eBay offer accepted: ${usd(o.offer)}`, message: title }).catch(() => {});
  }
}

// Poshmark and Depop: offers come from their emails, and one page is opened only for an offer that may fit your rule.
async function acceptMailed(mp, left) {
  const shop = MARKETS[mp].name, tell = (title, message) => chrome.notifications.create(`accept-${Date.now()}`, { type: 'basic', iconUrl: 'icons/128.png', title, message }).catch(() => {});
  for (const { id } of offers.waiting(await load(), mp)) {
    if (left <= 0) return;
    const s = await load(), o = s.offers.find((x) => x.id === id), rule = s.settings.rules[mp].accept;
    if (s.settings.paused || !rule.on || !s.settings.browserOk) return;
    const what = `${shop} offer of $${o.offer.toFixed(2)} from @${o.buyer}`;
    // Depop's email doesn't name the item, so only an exact amount can be judged before looking.
    let said = mp === 'depop' && rule.by !== 'amount' ? { title: 'an item', why: '' } : offers.judge(s, o), r = said.why && { no: said.why }, pressed = false;
    if (!r) try {
      r = await withTab(o.url, async (tab) => {
        let at = await inPage(tab, offers.offerPage, o);
        for (let n = 0; at.next && n < 4; n++) { await waitForLoad(tab); at = await inPage(tab, offers.offerPage, o); }
        if (!at.ok) return { why: 'the offer page didn’t open', ...at };
        const now = await load(); said = offers.judge(now, o, at); // a sale may have come in meanwhile
        if (said.why || now.settings.paused || !now.settings.rules[mp].accept.on) return { no: said.why || 'you switched this off' };
        await change((x) => { x.offers.find((y) => y.id === id).done = true; }); // never pressed twice, whatever happens next
        pressed = true;
        return inPage(tab, offers.offerPage, { ...o, press: true });
      });
    } catch (e) { r = pressed ? { unsure: true } : { why: e.message }; }
    const took = r.ok || r.unsure, giveUp = !took && !r.no && !r.gone && o.tries >= 1;
    if (took) left--;
    await change((x) => {
      const mine = x.offers.find((y) => y.id === id); mine.tries++; mine.done ||= took || !!r.no || !!r.gone || giveUp;
      if (took) { cat.spend(x, mp, 'accept', 1); if (said.item && mp !== 'depop') x.accepted[said.item.id] = Date.now(); }
      if (r.blocked) x.checks[mp] = { ...x.checks[mp], at: Date.now(), status: 'blocked', detail: 'The site asked for a human check. Flow State is staying away until you open the site yourself.' };
      cat.log(x, mp, r.ok ? `Accepted $${o.offer.toFixed(2)} from @${o.buyer} for ${said.title}` : r.unsure ? `Pressed Accept on the ${what} for ${said.title}, but couldn’t see if it worked. Please check.` : `${what} not accepted: ${r.no || r.why}`, !!(r.unsure || (!r.ok && !r.no && !r.gone)));
    });
    if (r.ok) await tell(`${shop} offer accepted: $${o.offer.toFixed(2)}`, mp === 'depop' ? `${said.title}. The buyer still has to pay.` : said.title);
    else if (r.unsure) await tell(`Check your ${shop} offers`, `Flow State pressed Accept on @${o.buyer}’s offer, but couldn’t see if it worked.`);
    else if (giveUp) await tell(`Answer an offer on ${shop}`, `@${o.buyer} offered $${o.offer.toFixed(2)}. Flow State couldn’t accept it: ${r.why}.`);
    if (r.blocked) return;
  }
}

async function sendOffers(state, mp, percent, left) {
  const last = state.offered ||= {};
  const rested = (i) => Date.now() - (last[`${mp}.${i.id}`] || 0) > 7 * 86400000; // at most weekly per item
  let items = state.items.filter((i) => i.status === 'active' && i.links[mp] && rested(i));
  if (mp === 'ebay') { const ok = new Set(await ebay.eligibleForOffers()); items = items.filter((i) => ok.has(i.links.ebay.id)); }
  for (const i of items.slice(0, Math.min(left, 5))) {
    const price = cat.priceFor(state, i, mp);
    const offer = price && Math.floor(price * (100 - percent)) / 100;
    if (mp !== 'ebay' && !offer) continue;
    // Never offer below what you paid.
    if (offer && i.d.cost != null && offer <= i.d.cost) continue;
    let failed = '';
    if (mp === 'ebay') await ebay.sendOffer(i.links.ebay.id, percent);
    else {
      const r = await withTab(i.links[mp].url, (tab) => inPage(tab, followSteps, OFFER[mp](Math.floor(offer))));
      if (!r.ok) failed = r.why;
    }
    await change((s) => {
      s.offered ||= {}; s.offered[`${mp}.${i.id}`] = Date.now();
      cat.spend(s, mp, 'offer', 1);
      cat.log(s, mp, failed ? `Offer not sent for ${i.title}: ${failed}` : `Offered ${percent}% off ${i.title}`, !!failed);
    });
    if (failed) return; // the same missing button would stop the rest too
  }
}

// ---------- Social posts ----------

const PIECE = 4 * 1024 * 1024;

async function postTo(post, id, front = false) {
  const p = social.PLATFORMS[id], plan = social.planFor(post, id);
  const set = (patch) => change((s) => social.setTarget(s, post.id, id, patch));
  const wrong = social.problems(post);
  if (wrong.length) throw new Error(wrong.join(' '));
  const photos = social.goesAs(post, id) === 'photos', kind = photos ? 'image' : 'video', where = plan.where || 'input[type="file"]', url = plan.url || p.url;
  const parts = await Promise.all((photos ? post.photos.slice(0, p.photos) : [post.videoId]).map(getVideo));
  if (parts.some((b) => !b)) throw new Error(`The ${photos ? 'photos are' : 'video is'} no longer saved in Flow State. Make a new post.`);

  const tab = await openQuiet(url);
  await set({ tab: tab.id });
  if (front) await bringUp(tab.id);
  await waitForLoad(tab.id);
  // Some sites hold back while a page is hidden. Before anything is pressed it is safe to start again in front of you.
  const again = async (why) => {
    if (front || /human check|sign in|no longer saved/i.test(why)) throw new Error(why);
    await chrome.tabs.remove(tab.id).catch(() => {});
    return postTo(post, id, true);
  };
  let failed = '';
  const need = (r) => { if (r.problem) { failed = r.problem; throw new Error(r.problem); } return r; };
  let filled;
  try {
  need(await inPage(tab.id, findUpload, plan.before, kind, where));
  for (const [n, b] of parts.entries()) for (let at = 0; at < b.size; at += PIECE) need(await inPage(tab.id, addChunk, await base64(b.slice(at, at + PIECE)), !n && !at, n));
  const name = post.video?.name || 'video.mp4';
  const type = parts[0].type || (/\.mov$/i.test(name) ? 'video/quicktime' : /\.webm$/i.test(name) ? 'video/webm' : 'video/mp4');
  filled = need(await inPage(tab.id, fillPost, { steps: plan.steps, kind, where, files: photos ? parts.map((b, n) => ({ name: `photo-${n + 1}.jpg`, type: 'image/jpeg' })) : [{ name, type }], press: post.press }));
  } catch (e) { if (failed) return again(failed); throw e; }
  const { todo, seen } = filled;
  if (todo.length) return again(`Filled in, but set these yourself on the ${p.name} page, then post it: ${todo.join(', ')}. What Flow State saw: ${seen.join('; ')}.`);
  if (!post.press) throw new Error(`Filled in. Check it on the ${p.name} page and post it.`);

  // Saved before pressing, so a crash can never lead to the same post going out twice.
  await set({ pressed: true });
  const r = await inPage(tab.id, pressPost, { post: plan.post, uploaded: plan.uploaded, success: plan.success });
  if (!r.ok) { await set({ pressed: false }); return again(`${r.why} Finish it on the ${p.name} page.`); }
  for (let i = 0; i < 60; i++) {
    await sleep(2000);
    const now = await chrome.tabs.get(tab.id).catch(() => null);
    if (!now) break;
    const yes = (plan.successUrl && now.url?.includes(plan.successUrl)) || (await inPage(tab.id, saysPosted, plan.success, r.before).catch(() => ({}))).yes;
    if (yes) { await sleep(15000); await chrome.tabs.remove(tab.id).catch(() => {}); if (front) await putAway(); return; }
    if (i === 20 && !front) await bringUp(tab.id).catch(() => {}); // still going: let the site finish in view
  }
  throw new Error(`Post was pressed, but ${p.name} didn’t confirm it. Check your profile before trying again.`);
}

let posting = false;
async function runPosts() {
  if (posting) return;
  posting = true;
  const awake = setInterval(() => chrome.runtime.getPlatformInfo(), 20000);
  try {
    await change(social.recover);
    for (;;) {
      const next = await change((s) => { const n = social.takeNext(s); return n && { ...n, post: structuredClone(social.findPost(s, n.postId)) }; });
      if (!next) break;
      const { post, id } = next, name = social.PLATFORMS[id].name;
      let error = '';
      try { await postTo(post, id); } catch (e) { error = /No tab with id/.test(e.message) ? 'The tab was closed before this finished.' : e.message; }
      await change((s) => {
        social.setTarget(s, post.id, id, error ? { status: 'needs you', error } : { status: 'posted', error: '' });
        cat.log(s, name, error || 'Posted', false);
      });
      if (error) await chrome.notifications.create(`post-${post.id}-${id}`, { type: 'basic', iconUrl: 'icons/128.png', title: `${name} post needs you`, message: error, priority: 2, requireInteraction: true });
      await tidyVideos();
    }
  } finally { clearInterval(awake); posting = false; }
  await planPosts();
}

// Wakes up at the next post's exact time.
async function planPosts() {
  const at = social.nextTime(await load());
  if (at == null) { await chrome.alarms.clear('post'); return; }
  if (at <= Date.now()) runPosts().catch(() => {}); else await chrome.alarms.create('post', { when: at });
}
// The newest videos stay so you can post them again. Older ones go, and their small cover stays for the history.
async function tidyVideos() { for (const id of await change((s) => social.trimVideos(s))) await dropVideo(id); }
async function forgetMedia(ids) { const { posts } = await load(), used = new Set(posts.flatMap(social.mediaOf)); for (const id of ids) if (!used.has(id)) await deleteVideo(id); }
async function editTarget(postId, fn) { await change(fn); await tidyVideos(); await planPosts(); }

// Once per start: clears videos, photos and sounds nothing points to, and notes which posts no longer have theirs.
async function sweepVideos() {
  const keys = new Set(await allVideoKeys()), { posts } = await load();
  const used = new Set(posts.flatMap(social.mediaOf)), lost = (p) => !p.gone && social.finished(p) && social.mediaOf(p).some((id) => !keys.has(id));
  for (const k of keys) if (!used.has(k.replace(/^cover-/, ''))) await dropVideo(k);
  if (posts.some(lost)) await change((s) => { for (const p of s.posts) if (lost(p)) p.gone = true; });
}

// Reads the post that is open in this tab. With `video`, its video, or its photos and sound, are copied into Flow State too.
async function readHere(tab, want, video) {
  if (!want.key) {
    const now = postLink((await chrome.tabs.get(tab)).url);
    if (now.id !== want.id || !now.key) throw new Error('That short link didn’t open a post. Open it yourself, then copy the link from the address bar.');
    want = now;
  }
  const r = await inPage(tab, readPostPage, want.id, want.key);
  if (r.problem && (!video || /human check|sign in/.test(r.problem))) throw new Error(r.problem);
  const out = { ...want, ...(r.problem ? { caption: '' } : r) };
  if (video) try {
    const pull = async (size) => { const parts = []; for (let at = 0; at < size; at += PIECE) parts.push(Uint8Array.from(atob(await inPage(tab, videoPiece, at, PIECE)), (c) => c.charCodeAt(0))); return new Blob(parts); };
    const shots = await inPage(tab, grabPhotos, want.id, want.key);
    if (!shots.problem) {
      const all = await pull(shots.size), saved = []; let at = 0;
      try {
        for (const [n, size] of shots.sizes.entries()) {
          const b = all.slice(at, at + size, n < shots.photos ? '' : shots.soundType); at += size;
          if (n < shots.photos) { const p = await preparePhoto(b); saved.push(await putVideo(p.blob, p.small)); } else { saved.push(await putVideo(b)); out.audio = { id: saved.at(-1), name: 'Sound from the post' }; }
        }
      } catch (e) { delete out.audio; await Promise.all(saved.map(deleteVideo)); throw e; }
      out.photos = saved.slice(0, shots.photos); out.sound = shots.sound; out.clips = shots.clips;
    } else {
      const got = await inPage(tab, grabVideo, want.id, want.key);
      if (got.problem) throw new Error(/^No video/.test(got.problem) && !/^No photos/.test(shots.problem) ? shots.problem : got.problem.replace('No video was', 'No video or photos were'));
      out.videoId = await putVideo(new Blob([await pull(got.size)], { type: 'video/mp4' }));
      out.video = { name: `${want.id}-${want.key}.mp4` }; out.sound = got.sound;
    }
  } catch (e) { out.videoWhy = e.message; }
  if (r.problem && out.videoWhy) throw new Error(r.problem);
  return out;
}
// Background tabs take turns with sale checks, so a sold item never waits long.
let readingPost = false;
async function readPost(url, video) { const want = postLink(url); return turn(() => withTab(want.url, (tab) => readHere(tab, want, video))); }
async function turn(work) {
  for (let i = 0; working; i++) {
    if (i > 90) throw new Error('Flow State is busy with sales. Try again in a few minutes.');
    await chrome.runtime.getPlatformInfo(); // keeps this background worker awake
    await sleep(2000);
  }
  working = readingPost = true;
  try { return await work(); } finally { working = readingPost = false; }
}

// Pictures for one brand from Poshmark: what sold, and every photo of a few listings, where the tags usually are.
async function brandPhotos(brand, item) {
  await tick(); // a whole list of brands must never hold up a sale check or a removal
  return turn(() => withTab(finder.poshSearch([brand, item].filter(Boolean).join(' '), true), async (tab) => {
    const cards = async () => { const { cards: all = [], problem } = await inPage(tab, readCards); if (problem) throw new Error(problem); return all.filter((c) => finder.named(c.title, brand)); };
    const next = async (sold) => { await chrome.tabs.update(tab, { url: finder.poshSearch(brand, sold) }); await waitForLoad(tab); return cards(); };
    let found = await cards();
    if (!found.length && item) found = await next(true);
    if (!found.length) found = (await next(false)).map((c) => ({ ...c, live: true }));
    return { found: found.slice(0, 8), photos: found.length ? (await inPage(tab, readPhotos, found.slice(0, 4).map((c) => c.url))).photos : [] };
  }));
}
// What Depop, Poshmark and TikTok show right now for a Finder search. One that can't be read says why, and the others still count.
async function readMarket(options) {
  await tick();
  const list = finder.marketPages(options), got = [];
  if (!list.length) return got;
  return turn(() => withTab(list[0].url, async (tab) => {
    for (const [n, p] of list.entries()) try {
      if (n) { await chrome.tabs.update(tab, { url: p.url }); await waitForLoad(tab); }
      const r = await inPage(tab, { depop: readDepop, poshmark: readCards, tiktok: readTikTok }[p.place]);
      got.push({ ...p, ...r });
    } catch (e) { got.push({ ...p, problem: e.message }); }
    return got;
  }));
}
// Sold listings like one item, for its price. The wider search is only opened when the first finds too few.
async function soldLike({ searches, brand }) {
  await tick();
  const list = [...new Set(searches.filter(Boolean))];
  if (!list.length) return [];
  return turn(() => withTab(finder.poshSearch(list[0], true), async (tab) => {
    const hits = new Map();
    for (const [n, q] of list.entries()) {
      if (n) { await chrome.tabs.update(tab, { url: finder.poshSearch(q, true) }); await waitForLoad(tab); }
      const { cards = [], problem } = await inPage(tab, readCards);
      if (problem) throw new Error(problem);
      for (const c of value.alike(cards, q, brand)) hits.set(c.url, c);
      if (hits.size >= 4) break;
    }
    return [...hits.values()].slice(0, 24);
  }));
}
// Deletes pictures that nothing uses any more.
async function dropPictures(before) {
  const s = await load(), used = new Set([...finder.listPhotos(s), ...s.items.flatMap((i) => i.d.photos)]);
  for (const id of before) if (!used.has(id)) await Promise.all([id, ...copiesOf(id)].map(deletePhoto)).catch(() => {});
}
const listEdit = async (fn) => { let before; const r = await change((s) => { before = finder.listPhotos(s); return fn(s); }); await dropPictures(before); return r; };

// Finds the link of a post Flow State just made, by looking through the newest posts on your own page.
async function findLink(post, id) {
  const known = new Set((await load()).posts.map((p) => p.targets[id]?.key).filter(Boolean));
  return withTab(OWN_PAGE[id], async (tab) => {
    const open = async (url) => { await chrome.tabs.update(tab, { url }); await waitForLoad(tab); };
    const need = (r) => { if (r.problem) throw new Error(r.problem); return r; };
    const photos = social.goesAs(post, id) === 'photos';
    let r = need(await inPage(tab, ownPosts, id, false, 12000, photos));
    if (r.go) { await open(r.go); r = need(await inPage(tab, ownPosts, id, true, 12000, photos)); }
    for (const url of r.links) {
      let want;
      try { want = postLink(url); } catch { continue; }
      if (!want.key || known.has(want.key)) continue;
      await open(want.url);
      const read = await readHere(tab, want).catch((e) => { if (/human check|sign in/.test(e.message)) throw e; return null; });
      if (read && social.isSamePost(post, id, read)) return read;
    }
    return null;
  });
}

// One post at a time, and only those made with Flow State. Posts you brought in are read when you ask.
async function watchPosts() {
  const state = await load(), next = social.nextReading(state);
  if (!next || working || posting || cat.nextJob(state)) return;
  working = readingPost = true;
  const awake = keepAwake(), { postId, id, kind } = next, post = social.findPost(state, postId);
  const mark = (fn) => change((s) => { const t = social.findPost(s, postId)?.targets[id]; if (t) { t.triedAt = Date.now(); fn(t, s); } });
  try {
    if (kind === 'read') {
      const want = postLink(post.targets[id].url), read = await withTab(want.url, (tab) => readHere(tab, want));
      await mark((t) => social.addReading(t, read.stats));
    } else {
      const read = await findLink(post, id);
      await mark((t, s) => { t.tries = (t.tries || 0) + 1; if (read) social.editPosted(s, postId, id, { link: { id, key: read.key, url: read.url }, stats: read.stats }); });
    }
  } catch (e) {
    await mark((t, s) => {
      if (kind === 'find') t.tries = (t.tries || 0) + 1;
      if (/human check|sign in/.test(e.message)) s.settings.social.wait[id] = Date.now() + 86400000; // stay away for a day
      cat.log(s, social.PLATFORMS[id].name, `Post numbers: ${e.message}`, true);
    });
  } finally { clearInterval(awake); working = readingPost = false; }
}

// ---------- Updating itself ----------

// The files on this PC can be newer than the copy the browser is running. Reloading picks them up, but it also closes
// Flow State's own pages and forgets half-filled forms, so it waits until nothing is going on.
let asks = 0; // requests from the app page still being worked on
async function canReload() {
  if (asks || working || posting || syncing || detailing || copying || watching || mailing || readingPost || reading.size) return false;
  const { fills = {}, helpWin } = await chrome.storage.session.get(['fills', 'helpWin']);
  if (Object.keys(fills).length) return false;
  return !helpWin || (await chrome.tabs.query({ windowId: helpWin })).every((t) => t.url === HELPER);
}
const tidyHelper = async () => { if (!asks && !working && !posting && !readingPost && !making) await closeHelper(); };
async function reloadNow(version, reopen) {
  await queue; // let the last save finish
  await chrome.storage.local.set({ update: { version, reopen } });
  chrome.runtime.reload();
}
async function selfUpdate() {
  const { version } = await (await fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' })).json();
  if (version === chrome.runtime.getManifest().version) return;
  const { updateReady } = await chrome.storage.session.get('updateReady');
  if (updateReady !== version) await chrome.storage.session.set({ updateReady: version }); // the app page shows a button
  const { update } = await chrome.storage.local.get('update');
  if (update?.version === version) return; // tried once already: never reload in circles
  if (!(await chrome.tabs.query({ url: `${APP}*` })).length && await canReload()) await reloadNow(version, false);
}

// ---------- The clock ----------

let working = false;
async function tick({ sales = false, rules = true } = {}) {
  if (working) return { busy: true };
  working = true;
  try {
    const state = await load(), { settings } = state, now = Date.now();
    const { lastCheck = 0 } = await chrome.storage.local.get('lastCheck');
    const { rulesAt = 0 } = await chrome.storage.session.get('rulesAt');
    const checkDue = sales || (settings.auto && !settings.paused && now - lastCheck >= settings.interval * 60000);
    const rulesDue = rules && !settings.paused && now - rulesAt >= 5 * 60000;
    if (!checkDue && !rulesDue && (settings.paused || !cat.nextJob(state))) return {};
    await closeLeftoverTab();
    await chrome.storage.session.set({ busy: now, ...(rulesDue && { rulesAt: now }) });
    if (checkDue) await checkSales();
    await runJobs(Date.now() + 3 * 60000);
    if (rulesDue) { await runRules(); await runJobs(Date.now() + 3 * 60000); } // what was queued meanwhile doesn't wait for the next round
  } finally {
    working = false;
    await chrome.storage.session.remove('busy');
  }
  const left = await load();
  if (!left.settings.paused && cat.nextJob(left)) setTimeout(() => tick({ rules: false }), 0); // a long batch, or something queued meanwhile, goes straight on
  return {};
}

// Adds payments that came due to your expenses, and tells you what renews in 10 and in 5 days.
async function watchSubs() {
  const s = await load();
  if (!subs.bookRenewals(s) && !subs.untold(s).length) return; // nothing new, so nothing is saved
  const list = await change((now) => { subs.bookRenewals(now); return subs.untold(now).map((r) => ({ id: r.sub.id, name: r.sub.name, amount: r.sub.amount, left: r.left })); });
  if (list.length) await chrome.notifications.create('subs', { type: 'basic', iconUrl: 'icons/128.png', title: list.length === 1 ? `${list[0].name} renews ${subs.inDays(list[0].left)}` : `${list.length} subscriptions renew soon`, message: list.map((r) => `${r.name}: $${r.amount.toFixed(2)} ${subs.inDays(r.left)}`).join('\n'), priority: 1 });
}

async function startUp() {
  ownerIsAdmin().catch(() => {}); // offline: the next start tries again
  await chrome.storage.local.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' });
  await closeLeftoverTab();
  await closeHelper().catch(() => {});
  if ((await chrome.tabs.query({ url: HELPER })).length) await helper().catch(() => {}); // the browser brought the window back: out of sight again
  // A job cut off by a restart may have half-finished. Removing is safe to repeat; listing is for you to check.
  await change((s) => {
    for (const j of s.jobs) if (j.status === 'running') {
      if (j.type === 'delist') j.status = 'waiting';
      else Object.assign(j, { status: 'needs you', error: 'The browser closed during this step. Check whether the listing went up.' });
    }
  });
  if (!posting) await change(social.recover);
  await sweepVideos().catch(() => {});
  await planPosts();
  await chrome.alarms.create('tick', { delayInMinutes: 1, periodInMinutes: 1 });
  await chrome.alarms.create('between', { delayInMinutes: 1.5, periodInMinutes: 1 }); // sales are looked for twice a minute
}
chrome.runtime.onInstalled.addListener(({ reason }) => { startUp(); if (reason === 'install') openApp(); else reopen().catch(() => {}); });
async function reopen() {
  const { update } = await chrome.storage.local.get('update');
  if (update?.reopen) { await chrome.storage.local.set({ update: { ...update, reopen: false } }); await openApp(); }
}
chrome.runtime.onStartup.addListener(startUp);
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'post') return runPosts(); if (a.name === 'between') return Promise.all([watch(), watchMail(), tidyHelper()]); if (a.name === 'tick') return Promise.all([runPosts(), watchSubs().catch(() => {}), syncDevices(), watch(), watchMail(), tick()]).finally(() => watchPosts().catch(() => {}).then(tidyHelper).catch(() => {}).then(selfUpdate).catch(() => {})); });

async function openApp() {
  const [tab] = await chrome.tabs.query({ url: `${APP}*` });
  if (!tab) return chrome.tabs.create({ url: APP });
  await chrome.tabs.update(tab.id, { active: true });
  await chrome.windows.update(tab.windowId, { focused: true });
}
chrome.action.onClicked.addListener(openApp);
chrome.notifications.onClicked.addListener((id) => { chrome.notifications.clear(id); openApp(); });

// Learns from pages you open yourself: sold pages, your listings, and a listing you just published.
const reading = new Set();
chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  const parcel = info.status === 'complete' && !reading.has(tabId) && tab.url && ship.trackPage(tab.url);
  if (parcel && ship.undelivered(await load()).some((x) => x.ship.no === parcel.no) && tabId !== (await chrome.storage.session.get('workTab')).workTab) {
    reading.add(tabId);
    try { await readCarrier(tabId, parcel.no); } catch { /* You closed it. */ } finally { reading.delete(tabId); }
    return;
  }
  const mp = tab.url && marketFromUrl(tab.url);
  if (!mp) return;
  const { fills = {}, workTab, pinTab, helpWin } = await chrome.storage.session.get(['fills', 'workTab', 'pinTab', 'helpWin']);
  if (tabId === workTab || tabId === pinTab) return;

  const fill = fills[tabId];
  const id = fill && fill.mp === mp && listingId(mp, tab.url);
  if (id && id !== fill.oldId && !/\/edit|\/create|\/new\b/.test(new URL(tab.url).pathname)) {
    delete fills[tabId];
    await chrome.storage.session.set({ fills });
    await change((s) => {
      cat.markListed(s, fill.itemId, mp, { id, url: listingUrl(mp, id) });
      if (fill.oldId) cat.addJob(s, 'delist', mp, fill.itemId, Date.now(), { linkId: fill.oldId });
      for (const j of s.jobs) if (j.itemId === fill.itemId && j.mp === mp && j.type !== 'delist' && j.status === 'needs you') Object.assign(j, { status: 'done', error: '' });
    });
    if (tab.windowId === helpWin) { await sleep(2500); await chrome.tabs.remove(tabId).catch(() => {}); await putAway(); await openApp(); return; } // done here, back to Flow State
  }

  if (info.status !== 'complete' || reading.has(tabId) || tab.windowId === helpWin) return;
  const { settings } = await load();
  const sold = isPage(tab.url, settings.markets[mp].soldUrl), list = isPage(tab.url, settings.markets[mp].listUrl);
  if (!sold && !list) return;
  reading.add(tabId);
  try {
    const page = await inPage(tabId, extractPage);
    if (sold) await recordSold(mp, page); else await change((s) => core.learnLinks(s, mp, page.rows));
  } catch { /* The tab closed or moved on. */ } finally { reading.delete(tabId); }
});
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const { fills = {} } = await chrome.storage.session.get('fills');
  if (fills[tabId]) { delete fills[tabId]; await chrome.storage.session.set({ fills }); }
});

// ---------- Phone and PC sync ----------

async function forgetPhotos(ids) {
  const { bulk, quick } = await chrome.storage.local.get(['bulk', 'quick']), kept = new Set([...[...(bulk?.rows || []), ...(quick ? [quick.now, ...quick.rows] : [])].flatMap((r) => r.photos), ...photosOf(await load())]);
  for (const id of ids) if (!kept.has(id)) await Promise.all([id, ...copiesOf(id)].map(deletePhoto)).catch(() => {}); // and its smaller copies
}
const WEB = !!globalThis.WEB;
const devices = deviceSync({
  load, change, phone: WEB, photos: { ids: allPhotoIds, get: getPhoto, drop: forgetPhotos },
  store: { get: async (k) => (await chrome.storage.local.get(k))[k], set: (v) => chrome.storage.local.set(v), remove: (k) => chrome.storage.local.remove(k) },
});
async function syncDevices() {
  const cfg = await cloud.config(), info = cfg && await devices.run(cfg);
  if (info?.asks) tick({ rules: false }); // your phone asked for something to be listed
  if (cfg && cfg.url !== SHARED_AI && !info.error && !(await chrome.storage.local.get('syncHome')).syncHome) await startSync().catch(() => {}); // not signed in, or no connection: the next sync tries again
  return info;
}
// The server new people join also keeps their synced data. You sign in to it as its owner, or with your account.
async function onServer() {
  const s = await ebay.secrets.get(), [url, code] = (s.aiCode || '').split('#');
  const token = url === SHARED_AI ? code : s.aiAdmin && s.aiServer === SHARED_AI ? (await cloud.keysFor('', s.aiAdmin)).token : ''; // the owner's token is for no account, so a sign-in comes first
  if (!SHARED_AI || !token) throw new Error('Create your account in My Account first.');
  return { s, token };
}
/** Every device signed in to an account shares one key and one space, so items appear by themselves. Your own sync server, if you have one, stays as it is: the account's space then only says where it is. */
async function startSync() {
  const { s, token } = await onServer(), here = s.syncUrl === SHARED_AI;
  if (!s.aiCode) return;
  const { key } = await cloud.account(SHARED_AI, 'POST', '/key', token, { key: (here && s.syncKey) || cloud.newKey() });
  await cloud.account(SHARED_AI, 'POST', '/sync', token, { token: (await cloud.keysFor('', key)).token });
  const cfg = await cloud.keysFor(SHARED_AI, key, s.aiCode);
  if (s.syncUrl && !here) { await cloud.keepHome(cfg, { url: s.syncUrl, key: s.syncKey }); await chrome.storage.local.set({ syncHome: true }); return; }
  const to = await cloud.findHome(cfg) || { url: SHARED_AI, key };
  if (s.syncUrl !== to.url || s.syncKey !== to.key) await Promise.race([joinSync({ ...to, over: true }), sleep(20000)]); // items go first. Photos can take longer and carry on by themselves
}
/** how: 'in', 'new' or 'google'. Signed in already without a login: this account gets one. */
async function logIn({ how, email = '', pass = '', name = '', shop = '', google }) {
  const { aiCode = '', claude, openai } = await ebay.secrets.get(), token = aiCode.startsWith(`${SHARED_AI}#`) ? aiCode.split('#')[1] : '';
  const proof = how === 'google' ? google || await gmail.whoAmI(SHARED_AI) : { email, name, pass: await print(pass, `tinyhub-login|${email.trim().toLowerCase()}`) };
  if (!proof) return { leaving: true };
  const r = await cloud.account(SHARED_AI, 'POST', { in: '/login', new: '/login/new', google: '/login/google' }[how], token, proof);
  await ebay.secrets.set({ aiCode: `${SHARED_AI}#${r.code}`, ...(!aiCode && (claude || openai) && { ownAi: true }) }); // a device with its own key keeps using it
  await change((s) => { const { me } = s.settings; cat.saveSettings(s, { me: { name: r.name || me.name, shop: r.shop || shop || me.shop, photo: r.photo || me.photo, banner: r.banner || me.banner } }); });
  try { await startSync(); return {}; } catch (e) { return { problem: e.message }; }
}
async function logOut() {
  const s = await ebay.secrets.get();
  await ebay.secrets.set({ aiCode: '', admin: false, devOn: false });
  if (s.syncUrl === SHARED_AI) await devices.inLine(async () => { await ebay.secrets.set({ syncUrl: '', syncKey: '' }); await devices.forget(); });
}
async function makePair() {
  let { s, token } = await onServer();
  if (!s.syncUrl || !s.syncKey) { await startSync(); s = await ebay.secrets.get(); }
  return cloud.leavePair(SHARED_AI, token, { url: s.syncUrl, key: s.syncKey, aiCode: s.aiCode || '', name: (await load()).settings.me.name });
}
async function usePair(code) {
  const p = await cloud.takePair(SHARED_AI, code);
  if (p.aiCode) await ebay.secrets.set({ aiCode: p.aiCode });
  await Promise.race([joinSync({ url: p.url, key: p.key, over: true }), sleep(20000)]);
  return { name: p.name };
}
async function joinSync({ code, url, key, over = !!code }) {
  const to = code ? cloud.readCode(code) : { url: cloud.cleanUrl(url), key };
  const { top } = await cloud.readRows(await cloud.keysFor(to.url, to.key, (await ebay.secrets.get()).aiCode), 0);
  if (code && !top) throw new Error('There is nothing on the sync server yet. Turn sync on on your PC first and let it finish.');
  await devices.inLine(async () => { await devices.forget(); await ebay.secrets.set({ syncUrl: to.url, syncKey: to.key }); if (over) await chrome.storage.local.set({ syncTake: true }); });
  return syncDevices();
}
// A phone has no background timer, so it syncs while Flow State is open and as you leave it.
if (WEB) {
  let timer;
  chrome.storage.onChanged.addListener((c) => { if (c.state) { clearTimeout(timer); timer = setTimeout(syncDevices, 3000); } });
  addEventListener('online', syncDevices);
  document.addEventListener('visibilitychange', syncDevices);
  let turn = 0;
  setInterval(async () => { if (!document.hidden && (++turn % 4 === 0 || (await load()).asks.some(cat.askOpen))) syncDevices(); }, 15000); // more often while you wait for a listing
  syncDevices();
}

// ---------- Requests from the app page ----------

const EDITS = {
  importItems: (s, m) => { const r = core.importItems(s, m.items); cat.upgrade(s); return r; },
  saveItem: (s, m) => cat.saveItem(s, m.item),
  niftyBringBack: (s) => { s.nifty.skip = []; },
  duplicateItem: (s, m) => cat.duplicateItem(s, m.id),
  mergeItems: (s, m) => cat.mergeItems(s, m.keep, m.drop),
  relistItem: (s, m) => core.relistItem(s, m.id),
  markSold: (s, m) => {
    const sale = core.markSold(s, m.id, m.mp);
    if (!sale) return;
    cat.saveSaleMoney(s, sale.id, m.money || {});
    cat.queueDelists(s, [sale]);
  },
  markListed: (s, m) => { cat.markListed(s, m.id, m.mp); for (const j of s.jobs) if (j.itemId === m.id && j.mp === m.mp && j.type !== 'delist' && ['waiting', 'needs you', 'failed'].includes(j.status)) { shut(j.tab); Object.assign(j, { status: 'done', error: '', endedAt: Date.now() }); } },
  markDelisted: (s, m) => cat.markDelisted(s, m.id, m.mp),
  confirmSale: (s, m) => { core.confirmSale(s, m.saleId, m.itemId); cat.queueDelists(s, s.sales.filter((x) => x.id === m.saleId)); },
  toggleRemoved: (s, m) => {
    const sale = s.sales.find((x) => x.id === m.saleId);
    if (m.on && sale?.itemId) cat.markDelisted(s, sale.itemId, m.mp); else core.toggleRemoved(s, m.saleId, m.mp, false);
  },
  finishSale: (s, m) => core.finishSale(s, m.saleId),
  setShip: (s, m) => { for (const id of m.ids) ship.setShip(s, id, m); },
  dismissSale: (s, m) => { core.dismissSale(s, m.saleId); for (const j of s.jobs) if (j.saleId === m.saleId && j.status === 'waiting') j.status = 'cancelled'; },
  saveSaleMoney: (s, m) => cat.saveSaleMoney(s, m.saleId, m.money),
  bulkEdit: (s, m) => cat.bulkEdit(s, m.ids, m.change),
  // A listing job that stopped is taken up again rather than doubled, so one that was already pressed is looked for first.
  addJobs: (s, m) => { for (const id of m.ids) for (const mp of m.markets) {
    const runAt = m.runAt || Date.now(), old = m.job !== 'delist' && s.jobs.find((j) => j.type === m.job && j.mp === mp && j.itemId === id && ['needs you', 'failed'].includes(j.status));
    if (old) shut(old.tab);
    const j = old || cat.addJob(s, m.job, mp, id, runAt);
    if (j.status !== 'running') Object.assign(j, { status: 'waiting', tries: 0, error: '', runAt, press: !!m.press });
  } },
  retryJob: (s, m) => { const j = s.jobs.find((x) => x.id === m.id); if (j) shut(j.tab); if (j) Object.assign(j, { status: 'waiting', tries: 0, runAt: Date.now(), error: '', ...(m.again && { pressed: false }), ...(m.press && { press: true }) }); },
  cancelJob: (s, m) => { const j = s.jobs.find((x) => x.id === m.id); if (j && j.status !== 'running') { shut(j.tab); j.status = 'cancelled'; } },
  cancelJobs: (s, m) => { for (const j of s.jobs) if (m.ids.includes(j.id) && ['needs you', 'failed'].includes(j.status)) { shut(j.tab); j.status = 'cancelled'; } },
  askList: (s, m) => cat.askList(s, m.ids, m.markets, m.runAt),
  askStop: (s, m) => { for (const a of s.asks) if (m.ids.includes(a.id)) a.stop = true; },
  addItems: (s, m) => cat.addItems(s, m.items),
  addPosted: (s, m) => social.addPosted(s, m.posts),
  socialAuto: (s, m) => { s.settings.social.dailyPages = !!m.on; s.settings.social.wait = {}; },
  editPosted: (s, m) => social.editPosted(s, m.id, m.target, m.edit),
  saveShipped: (s, m) => places.saveShipped(s, m.rows),
  saveGoal: (s, m) => cat.saveGoal(s, m.goal),
  deleteGoal: (s, m) => cat.deleteGoal(s, m.id),
  addReview: (s, m) => statements.addReview(s, m.review),
  setReviewLine: (s, m) => statements.setReviewLine(s, m.id, m.n, m.group),
  updateBooks: (s, m) => statements.updateBooks(s, m.id, m.answers),
  undoBooks: (s, m) => statements.undoBooks(s, m.id),
  addFind: (s, m) => finder.addFind(s, m.find),
  addToList: (s, m) => finder.addToList(s, m),
  renameList: (s, m) => finder.renameList(s, m.id, m.name, m.color),
  deleteReview: (s, m) => statements.deleteReview(s, m.id),
  saveSub: (s, m) => subs.saveSub(s, m.sub),
  endSub: (s, m) => subs.endSub(s, m.id, m.on),
  deleteSub: (s, m) => subs.deleteSub(s, m.id),
  answerFound: (s, m) => subs.answerFound(s, m.list),
  askAgain: (s) => { s.notSubs = []; },
  seenReminders: (s, m) => subs.seenReminders(s, m.ids),
  addExpense: (s, m) => cat.addExpense(s, m.expense),
  addReceipt: (s, m) => receipts.addReceipt(s, m.receipt),
  deleteExpense: (s, m) => { cat.deleteExpense(s, m.id); statements.forgetExpense(s, m.id); },
  saveSettings: (s, m) => { cat.saveSettings(s, m.settings); if (m.settings.ebay) s.settings.ebay = { ...s.settings.ebay, ...m.settings.ebay }; },
};

const TASKS = {
  updateNow: async () => {
    if (!await canReload()) throw new Error('Flow State is in the middle of something, or a form is still open. Try again when it is done.');
    const { updateReady } = await chrome.storage.session.get('updateReady');
    await reloadNow(updateReady, true);
  },
  syncOn: (m) => joinSync(m),
  syncNow: () => syncDevices(),
  warm: async (m) => { const item = cat.findItem(await load(), m.id); for (const mp of m.markets) warm(item, mp); }, // you are about to list it
  makePair: () => makePair(),
  logIn: (m) => logIn(m),
  logOut: () => logOut(),
  newPassword: async (m) => { const { token } = await onServer(); await cloud.account(SHARED_AI, 'PUT', '/password', token, { pass: await print(m.pass, `tinyhub-login|${m.email}`) }); },
  resetPassword: async ({ code, email, pass }) => cloud.account(SHARED_AI, 'POST', '/reset', '', { code, ...(pass && { pass: await print(pass, `tinyhub-login|${email}`) }) }),
  usePair: (m) => usePair(m.code),
  syncOff: () => devices.inLine(async () => { await ebay.secrets.set({ syncUrl: '' }); await devices.forget(); }),
  syncAllow: async () => { await chrome.storage.local.set({ syncAllow: true }); return syncDevices(); },
  syncBring: async () => { await devices.inLine(devices.forget); return syncDevices(); },
  checkNow: async () => {
    const { settings: s, nifty: n, mail: m } = await load();
    if (s.paused) throw new Error('Automations are paused. Turn them back on to check for sales.');
    if (!n.on && !m.on && !await ebay.connected()) throw new Error('Connect Nifty or Gmail in Settings first, so Flow State can check for sales.');
    await chrome.storage.session.remove(['niftyWait', 'mailWait']); watch().catch(() => {}); watchMail().catch(() => {}); (async () => { for (let i = 0; readingPost && i < 60; i++) await sleep(2000); await tick({ sales: true, rules: false }); })();
  },
  niftyConnect: async () => {
    await nifty.connect();
    await chrome.storage.session.remove('niftyWait');
    await change((s) => Object.assign(s.nifty, { on: true, since: s.nifty.since || Date.now(), status: 'ok', detail: '' }));
    return syncNifty();
  },
  watchOn: async () => { const { token } = await onServer(), t = await nifty.signIn(); await cloud.account(SHARED_AI, 'PUT', '/watch', token, { client: t.client, refresh: t.refresh_token }); },
  niftySync: async () => { await chrome.storage.session.remove('photoWait'); return syncNifty(); },
  niftyDisconnect: async () => { await nifty.disconnect(); await change((s) => Object.assign(s.nifty, { on: false, status: '', detail: '' })); },
  mailConnect: async (m) => {
    if (await gmail.connect(m) || globalThis.WEB) return; // the web version reads email when you ask. Watching for sales stays with the PC, so no sale is counted twice
    await chrome.storage.session.remove('mailWait');
    await change((s) => Object.assign(s.mail, { on: true, since: s.mail.since || Date.now(), status: 'ok', detail: '' }));
    watchMail().catch(() => {});
  },
  mailTry: () => tryPastMails(),
  findPlaces: () => findPlaces(),
  findTracking: () => findTracking(),
  signIn: (m) => signIn(m.mp),
  readStore: (m) => readStore(m.mp),
  addStore: async (m) => { const { photos, ...r } = await change((s) => store.addListings(s, m.mp, m.list)); storePhotos(photos).catch(() => {}); return r; },
  findLabels: () => findLabels(),
  mailDisconnect: async () => { await gmail.disconnect(); await change((s) => Object.assign(s.mail, { on: false, status: '', detail: '', since: 0 })); },
  deleteItems: async (m) => {
    const { n, photos } = await change((s) => cat.deleteItems(s, m.ids));
    await forgetPhotos(photos);
    return n;
  },
  runNow: async () => { tick({ rules: false }); },
  quietTest,
  quietSet,
  brandPhotos: (m) => brandPhotos(m.brand, m.item),
  readMarket: (m) => readMarket(m.options),
  soldLike: (m) => soldLike(m),
  saveLook: (m) => listEdit((s) => value.saveLook(s, m.look)),
  noteLook: (m) => listEdit((s) => value.noteLook(s, m.look)),
  usedLook: (m) => listEdit((s) => value.usedLook(s, m.id)),
  dropLook: (m) => listEdit((s) => value.dropLook(s, m.id)),
  editBrand: (m) => listEdit((s) => finder.editBrand(s, m.where, m.id, m.edit)),
  dropBrand: (m) => listEdit((s) => finder.dropBrand(s, m.id, m.brand)),
  dropList: (m) => listEdit((s) => finder.dropList(s, m.id)),
  openFilled: (m) => openFilled(m.id, m.mp, m.relist),
  finishJob: (m) => finishJob(m.id),
  showPost: async (m) => {
    const { tab } = social.findPost(await load(), m.id)?.targets[m.target] || {};
    if (!await ours(tab)) throw new Error('That page is closed. Press Try again to fill it once more.');
    await bringUp(tab);
  },
  siteCategories: (m) => nifty.categories(m.mp, m.q),
  siteFields: (m) => nifty.categoryFields(m.mp, m.id),
  savePost: async (m) => {
    const { id, old } = await change((s) => {
      const before = m.post.id ? social.mediaOf(social.findPost(s, m.post.id)) : [];
      return { id: social.savePost(s, m.post), old: before };
    });
    await forgetMedia(old);
    await planPosts();
    return id;
  },
  retryPost: (m) => editTarget(m.id, (s) => social.retryTarget(s, m.id, m.target)),
  readPost: (m) => readPost(m.url, m.video),
  // Copies the video or photos of a post that is already here, from its own page.
  fetchVideo: async (m) => {
    const { url } = social.findPost(await load(), m.id)?.targets[m.target] || {};
    if (!url) throw new Error('This post has no link yet.');
    const got = await readPost(url, true);
    if (got.videoWhy) throw new Error(got.videoWhy);
    const old = await change((s) => { const p = social.findPost(s, m.id), was = social.mediaOf(p); if (p) Object.assign(p, { videoId: got.videoId || '', video: got.video || null, photos: got.photos || [], sound: got.audio || null, gone: false, keptAt: Date.now() }); return was; });
    await forgetMedia(old); await tidyVideos();
    return { videoId: got.videoId, photos: got.photos?.length || 0, sound: got.sound };
  },
  updatePost: async (m) => {
    const { url } = social.findPost(await load(), m.id)?.targets[m.target] || {};
    if (!url) throw new Error('This post has no link yet.');
    const { stats } = await readPost(url);
    await change((s) => social.editPosted(s, m.id, m.target, { stats }));
  },
  settlePost: (m) => editTarget(m.id, (s) => { const x = social.findPost(s, m.id)?.targets[m.target]; if (x?.status !== 'needs you') return; shut(x.tab); social.setTarget(s, m.id, m.target, { status: m.posted ? 'posted' : 'skipped', error: '' }); }),
  deletePost: async (m) => {
    const media = await change((s) => {
      const p = social.findPost(s, m.id);
      if (p && Object.values(p.targets).some((t) => t.status === 'running')) throw new Error('This is being posted right now. Try again in a moment.');
      s.posts = s.posts.filter((x) => x !== p);
      return social.mediaOf(p);
    });
    await forgetMedia(media);
    await planPosts();
  },
  ebayConnect: async () => { await ebay.connect(); },
  ebayDisconnect: () => ebay.disconnect(),
  ebayAccount: () => ebay.account(),
  ebayLocation: (m) => ebay.addLocation(m.zip),
  ebayCategories: (m) => ebay.suggestCategories(m.q),
  ebayAspects: (m) => ebay.requiredAspects(m.id),
  ebayImport: async () => {
    const list = await ebay.activeListings();
    return change((s) => {
      const byLink = new Map(s.items.filter((i) => i.links.ebay).map((i) => [i.links.ebay.id, i]));
      const fresh = list.filter((l) => !byLink.has(l.id));
      const r = core.importItems(s, fresh.map((l) => ({ sku: l.sku, title: l.title, qty: l.qty, markets: ['ebay'], links: { ebay: { id: l.id, url: listingUrl('ebay', l.id) } } })));
      cat.upgrade(s);
      for (const l of list) { const i = s.items.find((x) => x.links.ebay?.id === l.id); if (i && i.d.price == null) i.d.price = l.price; }
      return { ...r, known: byLink.size };
    });
  },
};

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id === chrome.runtime.id && sender.tab && msg?.type === 'nap') { setTimeout(reply, Math.min(+msg.ms || 0, 5000)); return true; }
  if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(APP)) return;
  const run = Object.hasOwn(TASKS, msg.type) ? TASKS[msg.type](msg)
    : Object.hasOwn(EDITS, msg.type) ? change((s) => EDITS[msg.type](s, msg)) : Promise.reject(new Error('Unknown request.'));
  asks++; // counted after it starts, so updateNow doesn't wait for itself
  run.then((data) => reply({ ok: true, data }), (e) => reply({ ok: false, error: e.message })).finally(() => { asks--; });
  return true;
});
