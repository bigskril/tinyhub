// Decides which emails are sales, and of what. No browser or network calls, so it is testable.
import * as core from './core.js';
import { MARKETS } from './markets.js';
import { buildIndex, matchRow, normalize } from './match.js';

export const SENDERS = {
  ebay: ['ebay.com'], poshmark: ['poshmark.com'], mercari: ['mercari.com'], depop: ['depop.com'], vinted: ['vinted.com'], facebook: ['facebookmail.com'],
};
const DAY = 86400000;

// ---------- Reading an email ----------

const header = (m, name) => (m.payload?.headers || []).filter((h) => h.name.toLowerCase() === name).map((h) => h.value);
const within = (host, domain) => host === domain || host.endsWith(`.${domain}`);

function unpack(data) {
  const raw = atob(String(data || '').replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(raw, (c) => c.charCodeAt(0)));
}

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', hellip: '…', ndash: '–', mdash: '—' };
const decode = (t) => t.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, c) => {
  if (c[0] !== '#') return NAMED[c.toLowerCase()] ?? all;
  const n = /^#x/i.test(c) ? parseInt(c.slice(2), 16) : Number(c.slice(1));
  return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ' ';
});

export function fromHtml(html) {
  const clean = html.replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ');
  const hrefs = [...clean.matchAll(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)].map((m) => decode(m[1] ?? m[2]));
  const alts = [...clean.matchAll(/\balt\s*=\s*"([^"]{8,})"/gi)].map((m) => decode(m[1]));
  const text = decode(clean.replace(/<(br|\/?(p|div|td|tr|table|li|h\d))\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, ''));
  return { text, hrefs, alts };
}

// Depop's code for printing the label at the post office. Only its own address counts, because the picture is shown to you.
const QR = /https:\/\/shipping-labels\.depop\.com\/qr-codes\/[\w-]+\.png/g;

/** Turns Gmail's message into { id, at, mp, subject, snippet, trusted, qr, texts, hrefs }. */
export function parseMail(m) {
  const from = header(m, 'from')[0] || '', host = (from.match(/@([\w.-]+)>?\s*$/)?.[1] || '').toLowerCase();
  const mp = Object.keys(SENDERS).find((k) => SENDERS[k].some((d) => within(host, d))) || null;
  // Anyone can write "from Poshmark" on an email. Gmail's own check, always the top one, says whether it really was.
  const check = header(m, 'authentication-results')[0] || '';
  const signed = check.match(/dmarc=pass[^;]*?header\.from=([\w.-]+)/i)?.[1]?.toLowerCase();
  const trusted = !!mp && /^\s*mx\.google\.com\s*;/i.test(check) && !!signed && SENDERS[mp].some((d) => within(signed, d));
  const texts = [], hrefs = [], qrs = new Set();
  const walk = (p) => {
    if (!p) return;
    if (p.body?.data && !p.filename) {
      const raw = unpack(p.body.data);
      for (const q of raw.matchAll(QR)) qrs.add(q[0]);
      if (p.mimeType === 'text/html') { const h = fromHtml(raw); texts.push(...h.text.split(/\r?\n/), ...h.alts); hrefs.push(...h.hrefs); }
      else if (p.mimeType === 'text/plain') { texts.push(...raw.split(/\r?\n/)); hrefs.push(...(raw.match(/https?:\/\/[^\s<>")\]]+/g) || [])); }
    }
    (p.parts || []).forEach(walk);
  };
  walk(m.payload);
  // Tracking links often carry the real address inside them.
  const inner = hrefs.map((h) => { try { return decodeURIComponent(h); } catch { return h; } });
  const tidy = (t) => t.replace(/[\u200b-\u200f\ufeff\u00ad\u034f]/g, '').replace(/\s+/g, ' ').trim();
  return {
    id: m.id, at: Number(m.internalDate) || Date.now(), mp, trusted, subject: tidy(header(m, 'subject')[0] || ''), snippet: tidy(decode(m.snippet || '')),
    qr: qrs.size === 1 ? [...qrs][0] : '', // two codes could be for two orders, so neither counts
    texts: [...new Set(texts.map(tidy).filter(Boolean))].slice(0, 400), hrefs: [...new Set([...hrefs, ...inner])],
  };
}

// ---------- Is it a sale? ----------

const SALE = /\byou(?:'?ve| have)? (?:just )?(?:made (?:a|an|the|your|another)\b(?: \w+)? sale|sold)\b|\b(?:has|have|just|was|been) sold\b|\bitems? sold\b|\bsold (?:on|for|to)\b|^(?:\W*)sold\b|\bnew (?:sale|order)\b|\byou(?:'?ve| have)? (?:got|received|have) (?:a|an) (?:new )?(?:order|sale)\b|\bcongrat\w*.*\b(?:sold|sale)\b/i;
const OWN = /^.{0,20}?\byou(?:'?ve| have)? (?:just )?(?:made (?:a|an|the|your|another)\b(?: \w+)? sale|sold)\b|^.{0,20}?\byour (?:\w+ )?(?:item|listing)s? (?:has |have |just |was )?(?:been )?sold\b/i;
const NEVER = /\bcancel|\brefund|\bhaven'?t|\bhasn'?t|\bdidn'?t|\bnot (?:yet )?sold|\bunsold/i;
const DOUBT = /\byou (?:liked|saved|bought|purchased)|\bwatch(?:ing|ed)\b|\byour (?:likes|purchase|bundle)|\boffer|\bbid\b|\bsimilar\b|\bprice drop|\bsold out\b|\btips?\b|\bhow to\b|\b(?:weekly|monthly) |\bshipped\b|\bdelivered\b|\breview\b|\bpayout\b|\brelist/i;

/** 'sale', 'maybe' or 'no', from the subject and the preview. */
export function kindOf(mail, titles = []) {
  // An item's own title may contain any of these words, so it is taken out first.
  let subject = ` ${mail.subject.replace(/[’‘`]/g, "'")} `;
  subject = subject.replace(/["“][^"”]{4,}["”]/g, ' ');
  for (const t of titles) subject = subject.split(t).join(' ');
  subject = subject.trim();
  if (NEVER.test(subject)) return 'no';
  if (OWN.test(subject)) return 'sale';
  if (SALE.test(subject)) return DOUBT.test(subject) ? 'maybe' : 'sale';
  const preview = mail.snippet.replace(/[’‘`]/g, "'");
  return !DOUBT.test(subject) && !NEVER.test(preview) && (OWN.test(preview) || (SALE.test(preview) && !DOUBT.test(preview))) ? 'maybe' : 'no';
}

const pieces = (subject) => [subject, ...(subject.match(/["“']([^"”]{6,})["”']/g) || []).map((q) => q.slice(1, -1)), ...subject.split(/\b(?:for|sold|sale|bought|purchased)\b[:!]?|[:!]/i).map((p) => p.trim()).filter((p) => p.length > 5)];

/** Which items the email is about. The subject is trusted over the rest, which may show other listings too. */
export function whichItems(index, mail) {
  const find = (texts, hrefs) => matchRow(index, mail.mp, { texts, hrefs, context: '' });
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

const UNKNOWN = 'An item TinyHub could not identify';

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
    const base = () => ({ id: crypto.randomUUID(), key: `${mp}|mail|${mail.id}|${created.length}`, mp, foundAt: at, orderUrl: null, removed: [], remaining: [], mail: true, why: 'sale email' });
    const add = (sale) => { s.sales.unshift(sale); created.push(sale); };

    if (!groups.length) {
      // Nifty names the item itself within a minute or so.
      if (kind !== 'sale' || (core.niftyFresh(s, now) && core.NIFTY_MARKETS.includes(mp))) continue;
      add({ ...base(), title: UNKNOWN, sku: '', state: 'review', kind: 'review', candidates: [], pageText: said, why: 'the email did not name an item TinyHub knows' });
      continue;
    }
    for (const g of groups) {
      // The same sale, already seen on a sold page, through Nifty or in an earlier email.
      const near = s.sales.filter((x) => x.mp === mp && Math.abs(x.foundAt - at) < 2 * DAY);
      if (near.some((x) => x.state === 'review' && g.items.some((i) => x.candidates?.includes(i.id)))) continue;
      const prior = near.filter((x) => g.items.some((i) => i.id === x.itemId));
      const page = prior.find((x) => !x.mail && !x.paired);
      if (page) { page.paired = true; continue; }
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
