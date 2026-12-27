// Decides which of your items a piece of page text refers to.
// Works on plain text and links rather than page layout, so redesigns rarely break it.

import { listingId } from './markets.js';

export function normalize(text) {
  return String(text || '')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['\u2019\u2018`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export const cleanSku = (sku) => String(sku || '').trim().toUpperCase().replace(/\s*-\s*/g, '-');

const MIN_TITLE = 12;        // shorter titles are too generic to trust alone
const MIN_TRUNCATED = 25;    // characters needed before trusting a cut-off title
const FUZZY = 0.75;          // share of title words that must appear
const FUZZY_WORDS = 5;

// Words that carry no identity, so "Size L" alone can't create a fuzzy match.
const NOISE = new Set(['size', 'the', 'and', 'with', 'in', 'of', 'a', 'to', 'for', 's', 'excellent', 'good', 'fair']);

const words = (norm) => [...new Set(norm.split(' ').filter((w) => w && !NOISE.has(w)))];

export function buildIndex(items) {
  return items.map((item) => {
    const norm = normalize(item.title);
    return { item, norm, words: words(norm), sku: cleanSku(item.sku) };
  });
}

// Coded SKUs like A-0442 are distinctive. "1", "0005" or "CLOSET" only count beside an SKU label.
function hasSku(rawUpper, sku) {
  if (!sku || !rawUpper.includes(sku)) return false; // the quick look rules out nearly every item
  const esc = sku.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const distinctive = /[A-Z]/.test(sku) && /\d/.test(sku) && sku.length >= 5;
  const re = distinctive
    ? new RegExp(`(^|[^A-Z0-9-])${esc}(?![A-Z0-9-])`)
    : new RegExp(`(?:SKU|CUSTOM LABEL)[^A-Z0-9]{1,8}(?:SKU[^A-Z0-9]{1,4})?${esc}(?![A-Z0-9-])`);
  return re.test(rawUpper);
}

function titleMatches(index, texts) {
  const hits = new Set();
  for (const raw of texts) {
    const norm = normalize(raw);
    if (norm.length < MIN_TITLE) continue;
    const padded = ` ${norm} `;
    let found = index.filter((e) => e.norm.length >= MIN_TITLE && padded.includes(` ${e.norm} `));
    // "Cross Stud Earrings" also sits inside "Small Cross Stud Earrings": keep the longest.
    found = found.filter((e) => !found.some((o) => o !== e && o.norm !== e.norm && ` ${o.norm} `.includes(` ${e.norm} `)));
    if (!found.length && /(\u2026|\.\.\.)\s*$/.test(raw) && norm.length >= MIN_TRUNCATED) {
      found = index.filter((e) => e.norm.startsWith(norm));
    }
    found.forEach((e) => hits.add(e));
  }
  return [...hits];
}

function fuzzyMatches(index, texts) {
  let best = 0, out = [];
  for (const raw of texts) {
    const have = new Set(normalize(raw).split(' '));
    if (have.size < FUZZY_WORDS) continue;
    for (const e of index) {
      if (e.words.length < FUZZY_WORDS) continue;
      const score = e.words.filter((w) => have.has(w)).length / e.words.length;
      if (score < FUZZY || score < best) continue;
      if (score > best) { best = score; out = []; }
      if (!out.includes(e)) out.push(e);
    }
  }
  return out;
}

/**
 * row: { texts: string[], hrefs: string[], context: string }
 * Returns groups: { items, sure, why }. One group per thing recognized in the row.
 */
export function matchRow(index, mp, row) {
  const ids = new Set(row.hrefs.map((h) => listingId(mp, h)).filter(Boolean));
  const upper = row.texts.join('\n').toUpperCase().replace(/\s*-\s*/g, '-');

  const exact = new Map();
  for (const e of index) {
    const linked = e.item.links?.[mp]?.id;
    if (linked && ids.has(linked)) exact.set(e, 'listing link');
    else if (hasSku(upper, e.sku)) exact.set(e, 'SKU');
  }
  // The same SKU on two items proves nothing by itself.
  const skuCount = {};
  for (const [e, why] of exact) if (why === 'SKU') skuCount[e.sku] = (skuCount[e.sku] || 0) + 1;

  const groups = [];
  const covered = new Set();
  const grouped = new Set();
  for (const [e, why] of exact) {
    covered.add(e.norm);
    if (why === 'SKU' && skuCount[e.sku] > 1) {
      if (grouped.has(e.sku)) continue;
      grouped.add(e.sku);
      groups.push({ items: [...exact.keys()].filter((x) => x.sku === e.sku).map((x) => x.item), sure: false, why: 'shared SKU' });
    } else groups.push({ items: [e.item], sure: true, why });
  }

  const byTitle = new Map();
  for (const e of titleMatches(index, row.texts)) {
    if (exact.has(e) || covered.has(e.norm)) continue;
    byTitle.set(e.norm, [...(byTitle.get(e.norm) || []), e.item]);
  }
  for (const items of byTitle.values()) {
    groups.push({ items, sure: items.length === 1, why: items.length === 1 ? 'title' : 'same title on several items' });
  }

  if (!groups.length) {
    const near = fuzzyMatches(index, row.texts);
    if (near.length && near.length <= 5) groups.push({ items: near.map((e) => e.item), sure: false, why: 'similar title' });
  }
  return groups;
}

const ORDER_PATH = /(?:order|sale|sold|transaction|trans|receipt|inbox|purchase|item_status)[^?#]*?([0-9a-f]{6,}|\d{2}-\d{5}-\d{5})/i;
const ORDER_QUERY = /[?&](?:order_?id|transaction_?id|purchaseorderid)=([\w-]{5,})/i;

// Finds the order number so two sales of the same title stay separate.
export function orderRef(mp, row) {
  for (const h of row.hrefs) {
    if (listingId(mp, h)) continue;
    // Depop's sold page links each sale to its message thread instead of an order page.
    const m = h.match(ORDER_QUERY) || h.match(ORDER_PATH) || (mp === 'depop' && h.match(/\/messages\/([\w-]{4,})/i));
    if (m) return { id: m[1].toLowerCase(), url: h };
  }
  const ebay = mp === 'ebay' && row.context.match(/\b\d{2}-\d{5}-\d{5}\b/);
  return ebay ? { id: ebay[0], url: null } : null;
}

export const looksSold = (ctx) => /(^|\n)\s*sold\b/i.test(ctx) || /mark as available/i.test(ctx);
export const looksCancelled = (ctx) => /\b(cancell?ed|refunded)\b/i.test(ctx);
