// Decides which emails are sales, and of what. No browser or network calls, so it is testable.
import * as core from './core.js';
import { MARKETS } from './markets.js';
import { buildIndex, matchRow, normalize } from './match.js';
import { SENDERS, kindOf } from './sale-words.js';
export { SENDERS, kindOf };

const DAY = 86400000;

// ---------- Reading an email ----------

const header = (m, name) => (m.payload?.headers || []).filter((h) => h.name.toLowerCase() === name).map((h) => h.value);
const within = (host, domain) => host === domain || host.endsWith(`.${domain}`);

function unpack(data) {
  const raw = atob(String(data || '').replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(raw, (c) => c.charCodeAt(0)));
}

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', hellip: '…', ndash: '–', mdash: '—' };
export const decode = (t) => t.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, c) => {
  if (c[0] !== '#') return NAMED[c.toLowerCase()] ?? all;
  const n = /^#x/i.test(c) ? parseInt(c.slice(2), 16) : Number(c.slice(1));
  return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ' ';
});

export function fromHtml(html) {
  const clean = html.replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ');
  const hrefs = [...clean.matchAll(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)].map((m) => decode(m[1] ?? m[2]));
  const alts = [...clean.matchAll(/\balt\s*=\s*"([^"]{8,})"/gi)].map((m) => decode(m[1]));
  // Twice: Depop sends an apostrophe as &amp;#39;
  const text = decode(decode(clean.replace(/<(br|\/?(p|div|td|tr|table|li|h\d))\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, '')));
  return { text, hrefs, alts };
}

// Depop's code for printing the label at the post office. Only its own address counts, because the picture is shown to you.
const QR = /https:\/\/shipping-labels\.depop\.com\/qr-codes\/[\w-]+\.png/g;

const DEPOP_LABEL = /<a\b[^>]*\bhref\s*=\s*"([^"]+)"[^>]*>((?:(?!<\/a>)[\s\S])*)<\/a>/gi;
const depopLink = (url) => { try { const u = new URL(url); return u.protocol === 'https:' && within(u.hostname, 'depop.com'); } catch { return false; } };

// ---------- What sold, and for how much ----------

const MONEY = /^[-−–]?\s?\$\s?([\d,]+\.\d{2})$/;
const cash = (t) => { const m = MONEY.exec(t || ''); return m ? Number(m[1].replace(/,/g, '')) : null; };
/** The amount beside a label: on its line, or on one of the two lines under it. */
function amount(lines, label) {
  const at = lines.findIndex((l) => label.test(l));
  if (at < 0) return null;
  const own = cash(lines[at].match(/[-−–]?\s?\$\s?[\d,]+\.\d{2}$/)?.[0]);
  return own ?? lines.slice(at + 1, at + 3).map(cash).find((n) => n != null) ?? null;
}
const cents = (n) => Math.round(n * 100) / 100;
/** { title, size, price, fee } as the shop's own sale email gives them. What it doesn't say stays empty. For a bundle only the amounts count. */
export function soldIn(mp, subject, lines) {
  const size = lines.map((l, n) => /^size:?$/i.test(l) ? lines[n + 1] : l.match(/^size:\s*(.+)$/i)?.[1]).find(Boolean)?.slice(0, 20) || '';
  if (mp === 'depop') {
    const from = lines.findIndex((l) => /^sale details$/i.test(l)), to = lines.findIndex((l, n) => n > from && /^payment details$/i.test(l));
    if (from < 0 || to < 0) return null;
    const named = [...new Set(lines.slice(from + 1, to).filter((l, n, all) => l.length > 5 && !/^(size|quantity|qty|colou?r|brand|condition|sku)\s*(:|$)/i.test(l) && !/^size:?$/i.test(all[n - 1] || '') && cash(l) == null))];
    const pay = lines.slice(to), fees = [/^payment processing fee/i, /^boosting fee/i, /^(depop|selling) fee/i].map((l) => amount(pay, l)).filter((n) => n != null);
    return { title: named.length === 1 ? named[0] : '', size, price: amount(pay, /^item price/i), fee: fees.length ? cents(fees.reduce((a, b) => a + b, 0)) : null };
  }
  if (mp === 'ebay') return { title: subject.match(/^you made the sale for (.{6,})$/i)?.[1] || '', size: '', price: amount(lines, /^sold:/i), fee: null };
  if (mp === 'poshmark') {
    const title = subject.match(/^["“]?(.{6,}?)["”]? just sold to @\S+ on poshmark/i)?.[1] || '', at = title ? lines.findIndex((l) => l === title) : -1;
    const price = at < 0 ? null : lines.slice(at + 1, at + 8).map(cash).find((n) => n != null) ?? null, kept = amount(lines, /^your earnings/i);
    return { title, size, price, fee: price != null && kept != null && kept < price ? cents(price - kept) : null };
  }
  return null;
}

/** Turns Gmail's message into { id, at, mp, subject, snippet, trusted, qr, label, sold, texts, hrefs }. */
export function parseMail(m) {
  const from = header(m, 'from')[0] || '', host = (from.match(/@([\w.-]+)>?\s*$/)?.[1] || '').toLowerCase();
  const mp = Object.keys(SENDERS).find((k) => SENDERS[k].some((d) => within(host, d))) || null;
  // Anyone can write "from Poshmark" on an email. Gmail's own check, always the top one, says whether it really was.
  const check = header(m, 'authentication-results')[0] || '';
  const signed = check.match(/dmarc=pass[^;]*?header\.from=([\w.-]+)/i)?.[1]?.toLowerCase();
  const trusted = !!mp && /^\s*mx\.google\.com\s*;/i.test(check) && !!signed && SENDERS[mp].some((d) => within(signed, d));
  const texts = [], hrefs = [], qrs = new Set(), labels = new Map();
  const walk = (p) => {
    if (!p) return;
    if (['ebay', 'poshmark'].includes(mp) && /label.*\.pdf$/i.test(p.filename || '') && p.body?.attachmentId) labels.set(p.partId || p.filename, { file: p.body.attachmentId });
    if (p.body?.data && !p.filename) {
      const raw = unpack(p.body.data);
      for (const q of raw.matchAll(QR)) qrs.add(q[0]);
      if (mp === 'depop' && p.mimeType === 'text/html') for (const [, url, words] of raw.matchAll(DEPOP_LABEL)) if (/download\s+shipping\s+label/i.test(words.replace(/<[^>]+>/g, ' ')) && depopLink(decode(url))) labels.set(url, { url: decode(url) });
      if (p.mimeType === 'text/html') { const h = fromHtml(raw); texts.push(...h.text.split(/\r?\n/), ...h.alts); hrefs.push(...h.hrefs); }
      else if (p.mimeType === 'text/plain') { texts.push(...raw.split(/\r?\n/)); hrefs.push(...(raw.match(/https?:\/\/[^\s<>")\]]+/g) || [])); }
    }
    (p.parts || []).forEach(walk);
  };
  walk(m.payload);
  // Tracking links often carry the real address inside them.
  const inner = hrefs.map((h) => { try { return decodeURIComponent(h); } catch { return h; } });
  const tidy = (t) => t.replace(/[\u200b-\u200f\ufeff\u00ad\u034f]/g, '').replace(/\s+/g, ' ').trim();
  const subject = tidy(header(m, 'subject')[0] || ''), lines = texts.map(tidy).filter(Boolean);
  return {
    id: m.id, at: Number(m.internalDate) || Date.now(), mp, trusted, subject, snippet: tidy(decode(m.snippet || '')),
    qr: qrs.size === 1 ? [...qrs][0] : '', // two codes could be for two orders, so neither counts
    label: labels.size === 1 ? [...labels.values()][0] : null,
    sold: soldIn(mp, subject, lines), texts: [...new Set(lines)].slice(0, 400), hrefs: [...new Set([...hrefs, ...inner])],
  };
}

// ---------- Is it a sale? ----------


const pieces = (subject) => [subject, ...(subject.match(/["“']([^"”]{6,})["”']/g) || []).map((q) => q.slice(1, -1)), ...subject.split(/\b(?:for|sold|sale|bought|purchased)\b[:!]?|[:!]/i).map((p) => p.trim()).filter((p) => p.length > 5)];

/** Several items fit the name. The size, and then the price, may leave just one. */
function narrow(items, { mp, at, sold: { size, price } }) {
  const only = (list, test) => { const fit = list.filter(test); return fit.length ? fit : list; }, same = (a, b) => !!a && normalize(a) === normalize(b);
  let left = only(items, (i) => (i.status === 'sold' ? i.soldOn === mp && i.soldAt > at - 3 * DAY : i.markets.includes(mp)));
  if (left.length > 1) left = only(left, (i) => same(i.d?.size, size));
  return left.length > 1 && price != null ? only(left, (i) => (i.d?.prices?.[mp] ?? i.d?.price) === price) : left;
}

/** Which items the email is about. The subject is trusted over the rest, which may show other listings too. */
export function whichItems(index, mail) {
  const find = (texts, hrefs) => matchRow(index, mail.mp, { texts, hrefs, context: '' });
  // The shop's own line for the item beats anything else in the email.
  const own = mail.sold?.title ? find([mail.sold.title], []) : [];
  if (own.length) {
    const near = own.some((g) => g.why === 'similar title'), left = narrow([...new Set(own.flatMap((g) => g.items))], mail);
    const proof = left.length > 1 ? find(mail.texts, mail.hrefs).filter((g) => g.sure && g.why !== 'title' && left.includes(g.items[0])) : [];
    if (proof.length === 1) return proof;
    return [{ items: left, sure: left.length === 1 && !near, why: near ? 'similar title' : left.length === 1 ? 'title' : 'same title on several items' }];
  }
  const top = find(pieces(mail.subject), []), sureTop = top.filter((g) => g.sure);
  if (sureTop.length === 1) return sureTop;
  let all = find(mail.texts, mail.hrefs);
  // Plain emails wrap long lines, which can cut a title in half.
  if (!all.some((g) => g.sure)) { const joined = find([mail.texts.join(' ')], []).filter((g) => g.sure); if (joined.length) all = joined; }
  const seen = new Set(), groups = [];
  for (const g of [...sureTop, ...all, ...top]) { const key = g.items.map((i) => i.id).sort().join(); if (!seen.has(key)) { seen.add(key); groups.push(g); } }
  const sure = groups.filter((g) => g.sure);
  // Several items: a bundle, or just other listings shown underneath. You decide.
  return sure.length === 1 ? sure : (sure.length ? sure : groups).map((g) => ({ ...g, sure: false, why: sure.length ? 'the email names several items' : g.why }));
}

/** Is this worth opening in full? Uses only the subject and preview. */
export const worthReading = (mail, items) => !!mail.mp && kindOf(mail, items.map((i) => i.title).filter((t) => t.length > 5 && mail.subject.includes(t))) !== 'no';

// ---------- Booking ----------

const UNKNOWN = 'An item Flow State could not identify';

/** Gives sales the price and fee their email shows. Amounts you typed or Nifty knows are never replaced. Returns how many changed. */
export function applyMoney(s, mails) {
  let n = 0;
  for (const mail of mails) {
    if (!mail.trusted || mail.sold?.price == null || kindOf(mail) === 'no') continue;
    const near = s.sales.filter((x) => x.mp === mail.mp && x.price == null && x.state !== 'dismissed' && Math.abs(x.foundAt - mail.at) < 2 * DAY);
    if (!near.length) continue;
    const ids = new Set(near.map((x) => x.itemId)), g = whichItems(buildIndex(s.items.filter((i) => ids.has(i.id))), mail);
    const hits = near.filter((x) => x.key?.startsWith(`${mail.mp}|mail|${mail.id}|`) || (g.length === 1 && g[0].sure && x.itemId === g[0].items[0].id));
    if (hits.length !== 1) continue;
    Object.assign(hits[0], { price: mail.sold.price, ...(mail.sold.fee != null && { fee: mail.sold.fee }), rough: true }); n++; // rough: eBay or Nifty may still know the fees and postage
  }
  return n;
}
/** Sales whose price may still be in an older email. Each is looked up once. */
export const noPrice = (s, now = Date.now()) => s.sales.filter((x) => x.price == null && !x.looked && SENDERS[x.mp] && ['ebay', 'poshmark', 'depop'].includes(x.mp) && x.state !== 'dismissed' && now - x.foundAt > 3600000 && now - x.foundAt < 90 * DAY);

/** Applies fully read emails. Returns the new sales and questions. */
export function applyMails(s, mails, now = Date.now()) {
  s.mail.seen ||= [];
  const done = new Set(s.mail.seen), created = [], titles = s.items.map((i) => i.title).filter((t) => t.length > 5);
  let index; // built once, and only if there is a sale to match
  for (const mail of [...mails].sort((a, b) => a.at - b.at)) {
    if (done.has(mail.id)) continue;
    done.add(mail.id);
    if (!mail.mp || mail.at < (s.mail.since || 0)) continue;
    const kind = kindOf(mail, titles.filter((t) => mail.subject.includes(t)));
    if (kind === 'no') continue;
    const { mp } = mail, said = mp === 'ebay' ? '' : mail.subject.slice(0, 160), at = Math.min(now, mail.at), groups = whichItems(index ||= buildIndex(s.items), mail);
    const base = () => ({ id: crypto.randomUUID(), key: `${mp}|mail|${mail.id}|${created.length}`, mp, foundAt: at, orderUrl: null, removed: [], remaining: [], mail: true, confirmed: mail.trusted && kind === 'sale', why: 'sale email' });
    const add = (sale) => { s.sales.unshift(sale); created.push(sale); };

    if (!groups.length) {
      // Nifty names the item itself within a minute or so.
      if (kind !== 'sale' || (core.niftyFresh(s, now) && core.NIFTY_MARKETS.includes(mp))) continue;
      add({ ...base(), title: mail.sold?.title || UNKNOWN, ...(mail.sold?.title && { named: true, size: mail.sold.size }), sku: '', state: 'review', kind: 'review', candidates: [], pageText: said, why: mail.sold?.title ? 'nothing in your inventory has this name' : 'the email did not name an item Flow State knows' });
      continue;
    }
    for (const g of groups) {
      // The same sale, already seen on a sold page, through Nifty or in an earlier email.
      const near = s.sales.filter((x) => x.mp === mp && Math.abs(x.foundAt - at) < 2 * DAY);
      if (near.some((x) => x.state === 'review' && g.items.some((i) => x.candidates?.includes(i.id)))) continue;
      const prior = near.filter((x) => g.items.some((i) => i.id === x.itemId));
      const page = prior.find((x) => !x.mail && !x.paired);
      if (page) { page.paired = true; if (mail.trusted && kind === 'sale') page.confirmed = true; continue; }
      const live = g.items.filter((i) => i.status === 'active' && !(i.listedAt?.[mp] > mail.at)); // relisted after this email: old news
      // A second email about an item that is still in stock: another sale, or only a reminder? You decide.
      const sure = g.sure && kind === 'sale' && mail.trusted && !(prior.length && live.length);
      if (!live.length) {
        if (prior.length) continue;
        const item = g.items[0];
        if (!sure || item.status !== 'sold' || !item.soldOn || item.soldOn === mp) continue;
        const sale = { ...base(), title: item.title, sku: item.sku };
        core.book(item, sale, at); add(sale); // sold twice
        continue;
      }
      const sale = { ...base(), title: live[0].title, sku: live[0].sku };
      if (sure) {
        core.book(live[0], sale, at);
        // A sold page may already have raised this one without knowing the item.
        const blank = near.find((x) => x.state === 'review' && !x.mail && !x.candidates?.length);
        if (blank) { blank.state = 'dismissed'; sale.paired = true; }
      } else Object.assign(sale, { state: 'review', kind: 'review', candidates: live.map((i) => i.id), pageText: said,
        why: !mail.trusted ? 'Gmail could not confirm who sent the email' : kind === 'maybe' ? 'the email may not be about a sale' : g.sure ? 'another email already reported a sale of this item' : g.why });
      add(sale);
    }
  }
  applyMoney(s, mails);
  s.mail.seen = [...done].slice(-3000);
  return created;
}

// ---------- Trying it on past emails ----------

// Marketplaces send so many other emails that the newest ones may cover only a day or two. So the test also looks around sales Nifty knows about.
const BEFORE = 6 * 3600000, AFTER = 2 * 3600000;
export const knownSales = (s, mp, now = Date.now()) => s.items
  .filter((i) => i.nifty && i.status === 'sold' && i.soldOn === mp && i.soldAt > now - 60 * DAY && i.soldAt <= now)
  .sort((a, b) => b.soldAt - a.soldAt).slice(0, 8).map((i) => ({ id: i.id, title: i.title, at: i.soldAt, from: i.soldAt - BEFORE, to: i.soldAt + AFTER }));

/** What would have happened, changing nothing. Emails that aren't sales are only counted by subject. */
export function tryMails(s, mails) {
  const index = buildIndex(s.items), out = {}, found = new Set();
  for (const mp of Object.keys(MARKETS)) if (knownSales(s, mp).length) out[mp] = { sales: [], other: {} };
  for (const mail of mails) {
    if (!mail.mp) continue;
    const m = out[mail.mp] ||= { sales: [], other: {} };
    const kind = kindOf(mail, s.items.map((i) => i.title).filter((t) => t.length > 5 && mail.subject.includes(t)));
    if (kind === 'no') { m.other[mail.subject] = (m.other[mail.subject] || 0) + 1; continue; }
    const groups = whichItems(index, mail), one = groups.length === 1 && groups[0].sure ? groups[0].items[0] : null;
    if (one) found.add(`${mail.mp}|${one.id}`);
    const sold = one && s.sales.find((x) => x.itemId === one.id && x.mp === mail.mp && !x.mail && x.why === 'Nifty');
    const at = sold?.foundAt || (one?.soldOn === mail.mp && one.nifty && one.soldAt) || null;
    m.sales.push({ at: mail.at, subject: mail.subject, item: one?.title || '', kind, trusted: mail.trusted, minutes: at && Math.abs(mail.at - at) < DAY ? Math.round((mail.at - at) / 60000) : null });
  }
  return Object.keys(MARKETS).filter((mp) => out[mp]).map((mp) => ({
    mp, sales: out[mp].sales.sort((a, b) => b.at - a.at), other: Object.entries(out[mp].other).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([subject, n]) => ({ subject, n })),
    known: knownSales(s, mp).length,
    // A sale without an email, and what did arrive around then: that shows whether the wording or the mailbox is the problem.
    missed: knownSales(s, mp).filter((k) => !found.has(`${mp}|${k.id}`)).map((k) => ({ title: k.title, at: k.at, near: [...new Set(mails.filter((m) => m.mp === mp && m.at >= k.from && m.at <= k.to).map((m) => m.subject))].slice(0, 12) })),
  }));
}
