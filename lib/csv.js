import { MARKETS, marketFromName, listingId, listingUrl } from './markets.js';

export function parseCsv(text, mark = ',') {
  const rows = [];
  let row = [], cell = '', quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === mark) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

const HEADERS = {
  sku: ['sku', 'custom label', 'custom label (sku)', 'item sku'],
  title: ['title', 'item title', 'name', 'item name', 'listing title'],
  markets: ['marketplaces', 'marketplace', 'platforms', 'platform', 'listed on'],
  qty: ['qty', 'quantity', 'available quantity'],
  status: ['status'],
  soldOn: ['sold on'],
  links: ['links', 'urls', 'url'],
};

export function itemsFromCsv(text) {
  const rows = parseCsv(text);
  if (!rows.length) throw new Error('The file is empty.');
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = {};
  for (const [key, names] of Object.entries(HEADERS)) col[key] = head.findIndex((h) => names.includes(h));
  if (col.title < 0) throw new Error('No "title" column found in the first row.');
  const get = (r, key) => (col[key] >= 0 ? (r[col[key]] || '').trim() : '');

  const items = [];
  let skipped = 0;
  for (const r of rows.slice(1)) {
    const title = get(r, 'title');
    if (!title) { skipped++; continue; }
    const markets = new Set(get(r, 'markets').split(/[|;,]/).map(marketFromName).filter(Boolean));
    const links = {};
    for (const url of get(r, 'links').split(/[|\s]+/).filter(Boolean)) {
      for (const mp of Object.keys(MARKETS)) {
        const host = MARKETS[mp].hosts[0];
        const id = url.includes(host) && listingId(mp, url);
        if (id) { links[mp] = { id, url: listingUrl(mp, id) }; markets.add(mp); }
      }
    }
    const qty = parseInt(get(r, 'qty'), 10);
    items.push({
      sku: get(r, 'sku'), title, markets: [...markets], links,
      qty: Number.isFinite(qty) && qty >= 0 ? qty : null,
      status: /^sold$/i.test(get(r, 'status')) ? 'sold' : 'active',
      soldOn: marketFromName(get(r, 'soldOn')),
    });
  }
  return { items, skipped };
}

// What was copied from a spreadsheet, as rows for the bulk add table. A row of headings decides which column is which.
export const BULK = { title: ['Title', ...HEADERS.title], sku: ['SKU', ...HEADERS.sku], brand: ['Brand'], size: ['Size'], price: ['Price', 'list price', 'listing price', 'asking price'], cost: ['Cost', 'cogs', 'paid', 'what you paid', 'purchase price', 'cost of goods'], qty: ['Quantity', ...HEADERS.qty] };
const clean = { price: (v) => v.replace(/[^\d.]/g, ''), qty: (v) => v.replace(/\D/g, '') };
clean.cost = clean.price;
export function rowsFromPaste(text, start = 'title') {
  // An odd number of quote marks means they are inches or part of a title, not spreadsheet quoting.
  const quoted = (text.match(/"/g) || []).length % 2 === 0;
  const rows = quoted ? parseCsv(text, '\t') : text.split(/\r?\n/).filter((l) => l.trim()).map((l) => l.split('\t'));
  if (!rows.length) return [];
  const keys = Object.keys(BULK), head = rows[0].map((h) => keys.find((k) => BULK[k].some((n) => n.toLowerCase() === h.trim().toLowerCase())));
  const named = head.includes('title') || (rows.length > 1 && head.filter(Boolean).length > 1);
  const cols = named ? head : keys.slice(keys.indexOf(start));
  return rows.slice(named ? 1 : 0).map((r) => Object.fromEntries(r.map((v, n) => [cols[n], v.trim().replace(/\s+/g, ' ')]).filter(([k]) => k).map(([k, v]) => [k, clean[k] ? clean[k](v) : v])));
}

// Titles starting with = + - @ would run as formulas in Excel, so prefix those.
const safe = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function itemsToCsv(items) {
  const lines = [['sku', 'title', 'marketplaces', 'qty', 'status', 'sold on', 'links']];
  for (const i of items) {
    lines.push([i.sku, i.title, i.markets.map((m) => MARKETS[m].name).join('|'), i.qty, i.status,
      i.soldOn ? MARKETS[i.soldOn]?.name || i.soldOn : '', Object.values(i.links || {}).map((l) => l.url).join('|')]);
  }
  return '\uFEFF' + lines.map((l) => l.map(safe).join(',')).join('\r\n');
}
