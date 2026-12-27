// What each marketplace asks for when you list there. Field names follow Nifty's, so details copied from Nifty land in the right box.
// on: the wording beside that box on the site. soft: worth having, but posting doesn't stop when the site won't take it.
const words = (v) => String(v || '').split(/\s*(?:,|\/|&|\band\b)\s*/i).filter(Boolean);
const plain = (v) => v.toLowerCase().replace('grey', 'gray');
const inList = (list, max) => (d) => words(d.color).map((w) => list.find((x) => plain(x) === plain(w) || (/^multi/i.test(w) && /^multi/i.test(x)))).filter((x, n, all) => x && all.indexOf(x) === n).slice(0, max).join(', ');
const as = (...names) => (d) => names[['New with tags', 'New without tags', 'Like new', 'Good', 'Fair', 'Poor'].indexOf(d.condition)] || '';
const same = (k) => (d) => d[k] || '';
const list = (t) => t.split(', ');

const CATEGORY = { k: 'Category', kind: 'path', need: true, on: 'category|categories|select (a )?category' };
const BRAND = { k: 'Brand', from: same('brand'), on: 'brand|designer' };
const SIZE = { k: 'Size', from: same('size'), on: 'size|select (a )?size' };
const POSH = list('Red, Pink, Orange, Yellow, Green, Blue, Purple, Gold, Silver, Black, Gray, White, Cream, Brown, Tan');
const DEPOP = list('Black, Blue, Brown, Burgundy, Cream, Gold, Grey, Green, Khaki, Multi, Navy, Orange, Pink, Purple, Red, Silver, Tan, White, Yellow');
const MATERIAL = list('Acrylic, Canvas, Cashmere, Corduroy, Cotton, Cotton - Organic, Cotton - Recycled, Crochet, Denim, Elastane / Lycra / Spandex, Embellished, Faux fur, Faux leather, Fleece, Hemp, Jersey, Knitted, Lace, Leather, Linen, Lyocell, Modal, Nylon, Polyester, Polyester - Recycled, Rayon, Rubber, Silk, Suede, Tweed, Velvet, Viscose, Wool');
const STYLE = list('Streetwear, Sportswear, Loungewear, Goth, Retro, Trap, Boho, Western, Indie, Skater, Cute, Chic, Rave, Pastel, Bright, Costume, Cosplay, Grunge, Party, Funky, Emo, Minimalist, Preppy, Avant Garde, Punk, Glam, Regency, Casual, Utility, Futuristic, Cottage, Fairy, Kidcore, Y2K, Biker, Gorpcore, Twee, Coquette, Whimsygoth');
const PAYER = { k: 'Shipping payer', options: ['The buyer', 'I’ll pay'], start: 'The buyer', on: 'who pays.*|shipping payer|who will pay.*' };

export const SITES = {
  poshmark: { photos: 16, fields: [CATEGORY,
    { k: 'Size type', options: ['Standard', 'Plus', 'Petite', 'Juniors', 'Maternity', 'Big & Tall'], start: 'Standard', on: 'size type' }, SIZE,
    { k: 'Condition', options: ['New With Tags', 'Like New', 'Good', 'Fair'], need: true, from: as('New With Tags', 'Like New', 'Like New', 'Good', 'Fair', 'Fair'), on: 'condition|new with tags' }, BRAND,
    { k: 'Color', many: 2, options: POSH, from: inList(POSH, 2), on: 'colou?rs?( \\(.*\\))?' },
    { k: 'Original price', kind: 'number', soft: true, on: 'original price' },
    { k: 'Style tags', many: 3, soft: true, on: 'style tags?' }] },
  mercari: { photos: 12, fields: [CATEGORY, BRAND, SIZE,
    { k: 'Condition', options: ['New', 'Like new', 'Good', 'Fair', 'Poor'], need: true, from: as('New', 'New', 'Like new', 'Good', 'Fair', 'Poor'), on: 'condition' },
    { k: 'Shipping method', options: ['Mercari shipping', 'Ship on your own'], start: 'Mercari shipping', on: 'shipping method|delivery method' }, { ...PAYER, when: 'Mercari shipping' },
    { k: 'Shipping label', when: 'Mercari shipping', on: 'shipping label|shipping carrier|carrier', hint: 'For example: USPS Ground Advantage' },
    { k: 'Smart pricing?', kind: 'switch', options: ['No', 'Yes'], start: 'No', soft: true, on: 'smart pricing\\??' }] },
  depop: { photos: 8, fields: [CATEGORY, BRAND, SIZE,
    { k: 'Condition', options: ['Brand new', 'Like new', 'Used - Excellent', 'Used - Good', 'Used - Fair'], need: true, from: as('Brand new', 'Like new', 'Used - Excellent', 'Used - Good', 'Used - Fair', 'Used - Fair'), on: 'condition' },
    { k: 'Color', many: 2, options: DEPOP, from: inList(DEPOP, 2), on: 'colou?rs?' },
    { k: 'Material', many: 4, options: MATERIAL, soft: true, on: 'materials?' },
    { k: 'Style', many: 3, options: STYLE, soft: true, on: 'styles?' },
    { k: 'Source', many: 2, options: list('Vintage, Preloved, Reworked / Upcycled, Custom, Handmade, Deadstock, Designer, Repaired'), soft: true, on: 'source' },
    { k: 'Age', options: list('Modern, 00s, 90s, 80s, 70s, 60s, 50s, Antique'), soft: true, on: 'age|era' },
    { k: 'Occasion', many: 3, options: list('Casual, Festival, Gifting, Going out, Outdoors, Party, Relaxation, School, Ski, Special Occasion, Summer, Vacation, Winter, Work, Workout'), says: { Vacation: 'Holiday' }, soft: true, on: 'occasions?' },
    { k: 'Shipping method', options: ['Depop shipping', 'Ship on your own'], start: 'Depop shipping', fine: 'Depop shipping', on: 'shipping method|delivery method' },
    { k: 'Parcel size', when: 'Depop shipping', on: '(parcel|package) size', options: ['Extra small', 'Small', 'Medium', 'Large', 'Extra large'], hint: 'Extra small: under 8oz. Small: under 12oz. Medium: under 1lb. Large: under 2lb. Extra large: under 10lb.' }, { ...PAYER, when: 'Depop shipping', fine: 'The buyer' },
    { k: 'Shipping price', when: 'Ship on your own', kind: 'number', on: 'shipping (price|cost)' },
    { k: 'Boost your listing?', kind: 'switch', options: ['No', 'Yes'], start: 'No', soft: true, on: 'boost( your| this)?( listing| item)?\\??', hint: 'Depop charges a fee when a boosted item sells' }] },
  vinted: { photos: 20, fields: [CATEGORY, BRAND, SIZE,
    { k: 'Condition', options: ['New with tags', 'New without tags', 'Very good', 'Good', 'Satisfactory'], need: true, from: as('New with tags', 'New without tags', 'Very good', 'Good', 'Satisfactory', 'Satisfactory'), on: 'condition' },
    { k: 'Color', many: 2, from: same('color'), on: 'colou?rs?' }, { k: 'Material', many: 3, soft: true, on: 'materials?' },
    { k: 'Parcel size', options: ['Small', 'Medium', 'Large'], on: '(parcel|package) size' }] },
  facebook: { photos: 10, fields: [CATEGORY,
    { k: 'Condition', options: ['New', 'Used - Like New', 'Used - Good', 'Used - Fair'], need: true, from: as('New', 'New', 'Used - Like New', 'Used - Good', 'Used - Fair', 'Used - Fair'), on: 'condition' }, { ...BRAND, soft: true },
    { k: 'Color', from: same('color'), soft: true, on: 'colou?r' }, { k: 'Product tags', kind: 'text', soft: true, on: 'product tags?' },
    { k: 'Delivery', options: ['Local pickup only', 'Shipping only', 'Shipping and local pickup'], soft: true, on: 'delivery( method)?' }] },
};

const WEIGHT = (oz) => [{ k: 'Pounds', kind: 'number', set: Math.floor(oz / 16), on: '(package |item )?(weight )?\\(?(lbs?|pounds?)\\.?\\)?' }, { k: 'Ounces', kind: 'number', set: Math.round((oz % 16) * 10) / 10, on: '(package |item )?(weight )?\\(?(oz|ounces?)\\.?\\)?' }];
export const siteStart = (d, f) => f.from?.(d) || f.start || '';
export const siteValue = (d, mp, f) => d.sites?.[mp]?.f?.[f.k] ?? siteStart(d, f);
// Some boxes only exist for one way of shipping, and are needed there.
const shipsBy = (d, mp) => siteValue(d, mp, SITES[mp].fields.find((f) => f.k === 'Shipping method'));
export const siteFields = (d, mp) => (SITES[mp]?.fields || []).filter((f) => !f.when || shipsBy(d, mp) === f.when);
export const siteNeeds = (d, mp, f) => !!f.need || !!f.when || !!d.sites?.[mp]?.need?.includes(f.k);
/** The boxes a marketplace needs that are still empty. */
export const siteGaps = (d, mp) => [...siteFields(d, mp).filter((f) => siteNeeds(d, mp, f) && !siteValue(d, mp, f)).map((f) => (f.k === 'Category' ? 'a category' : `a ${f.k.toLowerCase()}`)), ...(byWeight(d, mp) && !(d.weightOz > 0) ? ['a weight'] : [])];
const byWeight = (d, mp) => mp === 'mercari' && shipsBy(d, mp) === 'Mercari shipping';

/** Keeps only boxes that exist. Text that matches the item's own details isn't stored, so it follows later edits. */
export function cleanSites(sites, d) {
  const out = {};
  for (const [mp, { fields }] of Object.entries(SITES)) {
    const s = sites?.[mp];
    if (!s) continue;
    const f = {};
    for (const x of fields) { const v = s.f?.[x.k]; if (typeof v === 'string' && v.trim() !== siteStart(d, x)) f[x.k] = v.trim().slice(0, 300); }
    const need = fields.map((x) => x.k).filter((k) => s.need?.includes(k)), cat = String(s.cat || '').slice(0, 60);
    if (Object.keys(f).length || need.length || cat) out[mp] = { f, ...(need.length && { need }), ...(cat && { cat }) };
  }
  return out;
}

// Other wordings of the same size. "28/6" on a tag is a 28 inch waist and a US 6; "34/32" is a waist and a leg length.
const SAME = [['XXL', '2XL'], ['XXXL', '3XL'], ['XXXXL', '4XL'], ['XXS', '2XS'], ['One size', 'OS', 'O/S', 'OSFA']];
export function sizeTries(v) {
  const m = v.match(/^w?(\d{2})\s*(?:\/|x)\s*l?(\d{1,2})$/i);
  if (m && +m[1] > 20) return [`${m[1]}"`, ...(+m[2] <= 20 ? [m[2]] : []), m[1]];
  return (SAME.find((s) => s.some((x) => x.toLowerCase() === v.toLowerCase())) || []).filter((x) => x.toLowerCase() !== v.toLowerCase());
}

/** What to choose on the site's own form, in order. */
export const sitePicks = (d, mp) => [...siteFields(d, mp), ...(byWeight(d, mp) && d.weightOz > 0 ? WEIGHT(d.weightOz) : [])].map((f) => {
  const v = String(f.set ?? siteValue(d, mp, f)).trim();
  if (f.k === 'Size type') return null; // a row of tabs inside the size menu
  const more = f.k === 'Size' && v ? { tries: sizeTries(v), ...(mp === 'poshmark' && { tab: siteValue(d, mp, SITES.poshmark.fields[1]) }) } : {};
  if (f.k === 'Brand') more.search = true;
  return v && { name: f.k, on: f.on, soft: !!f.soft, ...(f.fine === v && { fine: true }), ...more, kind: f.kind || 'pick', values: f.kind === 'path' ? v.split(/\s*>\s*/) : (f.many ? v.split(/\s*,\s*/) : [v]).map((x) => f.says?.[x] || x) };
}).filter(Boolean);

/** Reads one marketplace listing as Nifty describes it. */
export function siteFromNifty(mp, l) {
  const f = {};
  for (const x of SITES[mp]?.fields || []) {
    const a = l.attributes?.find((y) => y.attributeName === x.k);
    const v = x.k === 'Category' ? l.category && [...(l.category.namePath || []), l.category.name].join(' > ')
      : a?.members ? a.members.map((m) => m.name).filter(Boolean).slice(0, x.many || 1).join(', ') : a?.inputs?.[0]?.value;
    if (v != null && v !== '') f[x.k] = String(v).replace(/^I'll/, 'I’ll').replace(x.k === 'Shipping label' ? /\s+-\s+\$.*$/ : /$^/, '');
  }
  return { f, cat: l.category?.id || '' };
}
