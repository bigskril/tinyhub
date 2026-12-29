// Buyers' offers on shops with no official connection. The email says who offers what, your rule decides,
// and the shop's own page is checked again before Accept is pressed.
import { whichItems } from './mail-sync.js';
import { buildIndex } from './match.js';
import { takesOffer, priceFor } from './catalog.js';

const DAY = 86400000;
export const OFFER_PAGE = { poshmark: 'https://poshmark.com/offers/my_offers?pageName=OFFERS', depop: 'https://www.depop.com/sellinghub/offers/' };
const SUBJECT = {
  poshmark: /\boffer on (?:your )?["“]?(?<title>.+?)["”]? from @(?<buyer>[\w.-]+)/i,
  depop: /^@(?<buyer>[\w.-]+) (?:has )?(?:made|sent) you an? (?:new |counter ?)?offer\b/i,
};
const AMOUNT = { poshmark: /\bNew (?:Counter ?)?Offer:?[\s|]*\$([\d,]+(?:\.\d+)?)/i, depop: /\boffer of (?:US)?\s*\$([\d,]+(?:\.\d+)?)/i };
const number = (m) => (m ? Number(m[1].replace(/,/g, '')) : null);

export const worthReading = (mail) => mail.trusted && !!SUBJECT[mail.mp]?.test(mail.subject);

/** { id, mp, at, buyer, title, offer, price, url } from an offer email, or null. Depop's emails don't name the item. */
export function readOffer(mail) {
  const said = worthReading(mail) && mail.subject.match(SUBJECT[mail.mp]).groups, text = mail.texts.join(' '), offer = said && number(text.match(AMOUNT[mail.mp]));
  if (!offer) return null;
  const id = mail.mp === 'poshmark' && mail.hrefs.map((h) => h.match(/\/offers\/([0-9a-f]{24})\b/)?.[1]).find(Boolean);
  return { id: mail.id, mp: mail.mp, at: mail.at, buyer: said.buyer.replace(/\.$/, ''), title: said.title || '', offer, price: number(text.match(/\bListing Price:?[\s|]*\$([\d,]+(?:\.\d+)?)/i)), url: id ? `https://poshmark.com/offers/${id}` : OFFER_PAGE[mail.mp] };
}

/** Keeps new offers until the next look, only where your rule is on. */
export function applyMails(s, mails, now = Date.now()) {
  s.offers = s.offers.filter((o) => now - o.at < 2 * DAY);
  for (const m of mails) {
    const o = readOffer(m);
    if (o && now - o.at < DAY && s.settings.rules[o.mp].accept?.on && !s.offers.some((x) => x.id === o.id)) s.offers.push({ ...o, tries: 0, done: false });
  }
}
export const waiting = (s, mp, now = Date.now()) => s.offers.filter((o) => o.mp === mp && !o.done && now - o.at < DAY);

/** An offer accepted elsewhere is a sale, even before its sale email arrives. On Depop the buyer still has to buy. */
export const promised = (s, itemId, now = Date.now()) => now - (s.accepted[itemId] || 0) < 2 * DAY;

/** The item an offer is for, and why it can't be accepted ('' when it can). */
export function judge(s, o, page = {}, now = Date.now()) {
  const title = page.title || o.title, groups = title || page.url ? whichItems(buildIndex(s.items), { mp: o.mp, subject: title, texts: [title], hrefs: page.url ? [page.url] : [] }) : [];
  const item = groups.length === 1 && groups[0].sure && groups[0].items.length === 1 ? groups[0].items[0] : null;
  let why = '';
  if (groups.length && !item) why = 'Flow State can’t tell which item it is for';
  else if (item && (item.status !== 'active' || s.sales.some((x) => x.state === 'review' && x.candidates?.includes(item.id)))) why = 'the item may have sold already';
  else if (item && promised(s, item.id, now)) why = 'you just accepted another offer on it';
  else if (!takesOffer(s.settings.rules[o.mp].accept, { offer: o.offer, price: page.price ?? o.price ?? (item ? priceFor(s, item, o.mp) : null), cost: item?.d.cost ?? null })) why = 'it is below your rule';
  return { item, title: item?.title || title || 'an item', why };
}

// Runs inside the shop's page, so it can't use anything from outside itself. First it finds the offer; only with `press` does it accept.
export async function offerPage({ mp, title, buyer, offer, press }) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const label = (e) => (e.innerText || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
  const until = async (fn, ms) => { for (const end = Date.now() + ms; ;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await sleep(250); } };
  const buttons = (re, root = document) => [...root.querySelectorAll('button, a, [role="button"]')].filter((e) => shown(e) && !e.disabled && re.test(label(e)));
  const dollars = (t) => [...t.matchAll(/\$\s?([\d,]+(?:\.\d+)?)/g)].map((m) => Number(m[1].replace(/,/g, '')));
  const who = new RegExp(`(^|[^\\w.-])@?${buyer.replace(/[.-]/g, '\\$&')}(?![\\w-])`, 'i'), ACCEPT = /^accept( offer)?$/i;
  const stop = () => {
    if (/verify (that )?you('| a)?re (a )?human|are you a (human|robot)|unusual traffic|press (&|and) hold|security check/i.test(document.body.innerText.slice(0, 3000))) return { ok: false, blocked: true, why: 'the site asked for a human check' };
    if (document.querySelector('input[type="password"]') || /\/login\b/.test(location.pathname)) return { ok: false, why: 'you need to sign in to the site' };
    return null;
  };
  const before = (box, b) => { const w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT), out = []; for (let t; (t = w.nextNode()) && !(b.compareDocumentPosition(t) & (Node.DOCUMENT_POSITION_FOLLOWING | Node.DOCUMENT_POSITION_CONTAINED_BY));) out.push(t.data); return out.join('\n'); };
  // The Accept button that belongs to this buyer and this amount, never one next to it.
  const mine = () => {
    const hits = buttons(ACCEPT).filter((b) => {
      let box = b; while (box !== document.body && !who.test(box.innerText)) box = box.parentElement;
      if (!who.test(box.innerText) || buttons(ACCEPT, box).length !== 1 || !dollars(box.innerText).includes(offer)) return false;
      if (mp !== 'poshmark') { const t = before(box, b); return who.test(t) && dollars(t).at(-1) === offer; } // with two offers on the page, the amount right before the button is the one it takes
      const last = [...document.body.innerText.matchAll(/^(.*)\boffered\s+\$([\d,]+(?:\.\d+)?)/gim)].at(-1); // the page lists every earlier offer too
      return !!last && !/\byou\b/i.test(last[1]) && Number(last[2].replace(/,/g, '')) === offer;
    });
    return hits.length === 1 ? hits[0] : null;
  };
  // Buttons are there, but not surely for this offer: worth telling you, unlike an offer that is simply over.
  const none = () => (buttons(ACCEPT).length && who.test(document.body.innerText) ? { ok: false, why: 'its Accept button could not be told apart' } : gone);
  const gone = { ok: false, gone: true, why: 'it isn’t waiting for an answer any more' };

  if (press) {
    const b = mine(); if (!b) return none();
    b.click();
    const dialog = () => [...document.querySelectorAll('[role="dialog"], dialog[open], .modal, [data-test="modal-container"]')].filter(shown).at(-1);
    const sure = await until(() => { const d = dialog(); return d && buttons(/^(yes(,.*)?|accept( offer)?|confirm( offer)?)$/i, d)[0]; }, 4000);
    if (sure) sure.click();
    return await until(() => !dialog() && !mine(), 12000) ? { ok: true } : { ok: false, unsure: true };
  }

  if (mp === 'poshmark') {
    // Each click loads a new page, which would end this function without an answer. So it answers first, and is run again there.
    const on = (e) => { setTimeout(() => e.click(), 100); return { ok: false, next: true }; };
    if (/\/my_offers/.test(location.pathname)) {
      const flat = (t) => t.toLowerCase().replace(/[^a-z0-9]/g, ''), tile = await until(() => stop() || buttons(/./).find((e) => /active offer/i.test(label(e)) && flat(label(e)).includes(flat(title))), 10000);
      if (!tile) return gone;
      return tile.why ? tile : on(tile);
    }
    if (/\/active_offers/.test(location.pathname)) {
      const row = await until(() => stop() || buttons(who).find((e) => dollars(label(e)).includes(offer)), 10000);
      return !row ? gone : row.why ? row : on(row);
    }
    const at = await until(() => stop() || (/\/offers\/[0-9a-f]{24}/.test(location.pathname) && /\boffered\s+\$/i.test(document.body.innerText) && { ok: true }), 12000);
    if (!at) return { ok: false, why: 'the offer page didn’t open' };
    if (!at.ok) return at;
    return await until(mine, 3000) ? { ok: true } : none();
  }

  // Depop's list doesn't say who made each offer, so each one is opened until the buyer is found.
  const reviews = () => buttons(/^review$/i);
  const first = await until(() => stop() || (reviews().length && { ok: true }), 10000);
  if (!first) return gone;
  if (!first.ok) return first;
  for (let n = 0; n < 40; n++) {
    let had = -1; // more load as you scroll
    while (!reviews()[n] && reviews().length > had) { had = reviews().length; scrollTo(0, document.body.scrollHeight); await until(() => reviews().length > had, 2500); }
    const b = reviews()[n]; if (!b) return gone;
    let card = b; while (card !== document.body && !card.querySelector('a[href*="/products/"]')) card = card.parentElement;
    const product = card !== document.body && buttons(/^review$/i, card).length === 1 && card.querySelector('a[href*="/products/"]');
    const found = product ? { url: product.href, title: (product.getAttribute('aria-label') || '').replace(/^view product:\s*/i, ''), price: Math.max(0, ...dollars(card.innerText)) || null } : null;
    b.click();
    if (!await until(() => /\/offers\/\d+/.test(location.pathname) && /active offers/i.test(document.body.innerText), 8000)) return { ok: false, why: 'the offer page didn’t open' };
    await until(() => who.test(document.body.innerText), 1500);
    if (mine()) return found ? { ok: true, ...found } : { ok: false, why: 'Flow State can’t tell which item it is for' };
    history.back();
    if (!await until(() => !/\/offers\/\d+/.test(location.pathname) && reviews().length, 8000)) return { ok: false, why: 'the list of offers didn’t come back' };
  }
  return gone;
}
