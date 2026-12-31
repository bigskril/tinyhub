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
// "60% Cotton, 40% Spandex" on a tag is Depop's Cotton and Elastane / Lycra / Spandex.
const fibers = (d) => words(String(d.aspects?.Material || '').replace(/\d+(\.\d+)?\s*%/g, '')).map((w) => w.trim());
const fabric = (d) => fibers(d).map((w) => MATERIAL.find((m) => plain(m) === plain(w) || m.split(' / ').some((x) => plain(x) === plain(w)))).filter((x, n, all) => x && all.indexOf(x) === n).slice(0, 4).join(', ');
const STYLE = list('Streetwear, Sportswear, Loungewear, Goth, Retro, Trap, Boho, Western, Indie, Skater, Cute, Chic, Rave, Pastel, Bright, Costume, Cosplay, Grunge, Party, Funky, Emo, Minimalist, Preppy, Avant Garde, Punk, Glam, Regency, Casual, Utility, Futuristic, Cottage, Fairy, Kidcore, Y2K, Biker, Gorpcore, Twee, Coquette, Whimsygoth');
const PAYER = { k: 'Shipping payer', options: ['The buyer', 'I’ll pay'], start: 'The buyer', on: 'who pays.*|shipping payer|who will pay.*' };

// The categories Poshmark and Depop offer, read from their own listing forms on December 28, 2026. Without one of these, Poshmark won't open its size box.
const CATS = {
  poshmark: `Women > Accessories|Bags|Dresses|Fragrance|Intimates & Sleepwear|Jackets & Coats|Jeans|Jewelry|Makeup|Pants & Jumpsuits|Shoes|Shorts|Skirts|Sweaters|Swim|Tops|Skincare|Hair|Bath & Body|Global & Traditional Wear|Other
Men > Accessories|Bags|Fragrance|Jackets & Coats|Jeans|Pants|Shirts|Shoes|Shorts|Suits & Blazers|Sweaters|Swim|Underwear & Socks|Grooming|Global & Traditional Wear|Other
Kids > Accessories|Bottoms|Dresses|Jackets & Coats|Matching Sets|One Pieces|Pajamas|Shirts & Tops|Shoes|Swim|Costumes|Bath, Skin & Hair|Toys|Other
Home > Accents|Art|Bath|Bedding|Design|Dining|Games|Holiday|Kitchen|Office|Party Supplies|Storage & Organization|Wall Decor|Other
Pets > Dog|Cat|Bird|Fish|Reptile|Small Pets|Other
Electronics > Cameras, Photo & Video|Computers, Laptops & Parts|Cell Phones & Accessories|Car Audio, Video & GPS|Wearables|Tablets & Accessories|Video Games & Consoles|VR, AR & Accessories|Media|Networking|Headphones|Portable Audio & Video|Other`,
  depop: `Men > Tops > Sweatshirts|Sweaters|Cardigans|Tank tops and camis|T-shirts|Jerseys|Hoodies|Shirts|Polo shirts|Other
Men > Bottoms > Jeans|Sweatpants|Pants|Shorts|Other
Men > Coats and jackets > Coats|Jackets|Vests|Other
Men > Jumpsuits and rompers > Jumpsuits|Rompers|Overalls|Other
Men > Suits > Tailored jackets|Tailored trousers|Suits|Vests|Tuxedos|Other
Men > Footwear > Sneakers|Slides|Sandals|Flip flops|Slippers|Brogues|Oxfords|Loafers|Boots|Boat shoes|Clogs|Mules|Other
Men > Accessories > Bags|Belts|Hats and caps|Gloves|Scarves and wraps|Sunglasses|Wallets and cardholders|Jewelry|Watches|Other
Men > Sleepwear > Pajamas|Robes|Other
Men > Underwear > Boxers and briefs|Undershirts|Socks|Other
Men > Swimwear > Swim briefs and shorts|Other
Men > Costume > Costume
Women > Tops > Sweatshirts|Sweaters|Cardigans|Tank tops and camis|T-shirts|Jerseys|Hoodies|Shirts|Polo shirts|Blouses|Crop tops|Corsets|Bodysuits|Other
Women > Bottoms > Jeans|Sweatpants|Pants|Shorts|Leggings|Skirts|Other
Women > Dresses > Casual dresses|Formal dresses|Wrap dresses|Babydoll dresses|Going out dresses|Prom dresses|Summer dresses|Shift dresses|Shirt dresses|Bodycon dresses|Work dresses|Wedding dresses|Other
Women > Coats and jackets > Coats|Jackets|Vests|Other
Women > Jumpsuits and rompers > Jumpsuits|Rompers|Overalls|Other
Women > Suits > Tailored jackets|Tailored trousers|Suits|Vests|Tuxedos|Other
Women > Footwear > Sneakers|Slides|Sandals|Flip flops|Slippers|Brogues|Oxfords|Loafers|Boots|Boat shoes|Espadrilles|Ballet shoes|Clogs|Pumps|Mules|Other
Women > Accessories > Bags|Belts|Hats and caps|Gloves|Scarves and wraps|Sunglasses|Wallets and cardholders|Jewelry|Watches|Hair accessories|Other
Women > Sleepwear > Pajamas|Robes|Other
Women > Underwear > Bandeaus|Bras|Panties|Shapewear|Undershirts|Socks|Tights|Other
Women > Swimwear > Bikini and tankini sets|Bikini and tankini tops|Bikini and tankini bottoms|Swimsuits|Cover ups|Other
Women > Costume > Costume
Kids > Tops > Sweatshirts|Sweaters|Cardigans|Tank tops and camis|T-shirts|Jerseys|Hoodies|Shirts|Polo shirts|Blouses|Other
Kids > Bottoms > Jeans|Sweatpants|Pants|Shorts|Leggings|Skirts|Other
Kids > Dresses > Casual dresses|Formal dresses|Prom dresses|Summer dresses|Shift dresses|Shirt dresses|Other
Kids > Coats and jackets > Coats|Jackets|Vests|Other
Kids > Jumpsuits and rompers > Jumpsuits|Rompers|Overalls|Other
Kids > Footwear > Sneakers|Slides|Sandals|Flip flops|Slippers|Brogues|Oxfords|Loafers|Boots|Boat shoes|Espadrilles|Ballet shoes|Clogs|Pumps|Mules|Baby shoes|Other
Kids > Accessories > Bags|Belts|Hats and caps|Gloves|Scarves and wraps|Sunglasses|Wallets and cardholders|Jewelry|Watches|Hair accessories|Other
Kids > Sleepwear > Pajamas|Robes|Other
Kids > Swimwear > Bikini and tankini sets|Swimsuits|Swim briefs and shorts|Cover ups|Other
Kids > Onesies and sleepers > Onesies and sleepers
Kids > Clothing bundles > Clothing bundles
Kids > Costume > Costume
Everything else > Beauty > Bath and body|Fragrance|Haircare|Makeup|Nails|Grooming|Skincare|Tools and brushes
Everything else > Face masks and coverings > Face masks and coverings
Everything else > Home > Dinnerware|Home accessories|Soft furnishings and textiles|Storage and organisation|Furniture
Everything else > Tech accessories > Laptop bags and cases|Phone cases
Everything else > Cameras and film > Cameras and film
Everything else > Art > Collectibles|Drawings and illustrations|Mixed media|Paintings|Photography|Prints|Sculptures|Stickers
Everything else > Books and magazines > Books|Magazines
Everything else > Music > CDs and vinyl|Musical instruments
Everything else > Party supplies > Cake decorating|Cards, invitations, gift wrap|Decorations|Party favors|Party hats
Everything else > Sports equipment > Ball sports|Camping and hiking|Skates, skateboards and scooters|Racket sports|Water sports|Cycling|Fitness|Golf|Winter sports
Everything else > Toys > Action figures and playsets|Building sets and blocks|Cars and vehicles|Dolls and accessories|Learning toys|Puzzles and games|Stuffed animals|Trading cards
Everything else > Umbrellas > Umbrellas`,
};
/** Every category path a marketplace offers, such as "Men > Tops > Hoodies". Empty for sites whose list isn't known. */
export const siteCats = (mp) => (CATS[mp] || '').split('\n').filter(Boolean).flatMap((l) => { const at = l.lastIndexOf(' > '); return l.slice(at + 3).split('|').map((x) => `${l.slice(0, at)} > ${x}`); });
export const CAT_GUIDE = `Poshmark categories, as department > categories:\n${CATS.poshmark}\nDepop categories, as department > group > categories:\n${CATS.depop}`;
/** Turns the AI's picks into item details. Anything the site doesn't offer is left out. */
export const pickedCats = (picks) => Object.fromEntries(Object.entries(picks).map(([mp, v]) => [mp, siteCats(mp).find((x) => plain(x) === plain(String(v || '').trim()))]).filter(([, v]) => v).map(([mp, v]) => [mp, { f: { Category: v } }]));
// The item's own category, when it is one of Depop's, and the Poshmark category the same thing sits in.
const depopCat = (d) => siteCats('depop').find((x) => plain(x) === plain(String(d.category || '').trim())) || '';
const SAME_CAT = {
  Men: { Tops: 'Shirts', Bottoms: 'Pants', 'Jumpsuits and rompers': 'Other', Suits: 'Suits & Blazers', Sleepwear: 'Other', Underwear: 'Underwear & Socks', Costume: 'Other' },
  Women: { Tops: 'Tops', Bottoms: 'Pants & Jumpsuits', 'Jumpsuits and rompers': 'Pants & Jumpsuits', Suits: 'Other', Sleepwear: 'Intimates & Sleepwear', Underwear: 'Intimates & Sleepwear', Costume: 'Other', 'Tailored jackets': 'Jackets & Coats', 'Tailored trousers': 'Pants & Jumpsuits' },
  Kids: { Tops: 'Shirts & Tops', 'Jumpsuits and rompers': 'One Pieces', Sleepwear: 'Pajamas', 'Onesies and sleepers': 'One Pieces', 'Clothing bundles': 'Matching Sets', Costume: 'Costumes' },
  all: { 'Coats and jackets': 'Jackets & Coats', Footwear: 'Shoes', Swimwear: 'Swim', Cardigans: 'Sweaters' },
};
function poshCat(d) {
  const own = siteCats('poshmark').find((x) => plain(x) === plain(String(d.category || '').trim())), [who, group, leaf] = depopCat(d).split(' > ');
  if (own || !SAME_CAT[who]) return own || '';
  const has = (x) => x && siteCats('poshmark').includes(`${who} > ${x}`) && `${who} > ${x}`;
  // The narrow name first ("Jeans"), then the group it is in ("Bottoms").
  return (leaf !== 'Other' && (has(SAME_CAT[who][leaf]) || has(SAME_CAT.all[leaf]) || has(leaf))) || has(SAME_CAT[who][group]) || has(SAME_CAT.all[group]) || has(group) || '';
}
// Depop's own limits, in ounces.
const parcel = (d) => (d.weightOz > 0 ? [[8, 'Extra small'], [12, 'Small'], [16, 'Medium'], [32, 'Large'], [160, 'Extra large']].find(([most]) => d.weightOz < most)?.[1] || '' : '');

// Buyers' prices aren't published by Depop and can vary by item. These are what sellers reported in December 2026.
const PARCEL = { 'Extra small': 'under 8oz, about $1.99', Small: 'under 12oz, about $1.99', Medium: 'under 1lb, about $1.99', Large: 'under 2lb, about $3.99', 'Extra large': 'under 10lb, about $5.99' };
// Mercari's own labels and lowest prices since October 19, 2026 (mercari.com/us/help_center/article/169), up to each weight in pounds.
const POUNDS = [0.25, 0.5, 0.75, ...Array.from({ length: 20 }, (_, n) => n + 1)];
const LABELS = {
  'USPS Ground Advantage': [5.39, 5.99, 7.39, 7.99, 13.09, 13.99, 14.99, 15.99, 17.09, 17.99, 19.09, 20.99, 21.99, 25.99, 26.99, 27.99, 28.99, 29.99, 30.99, 31.99, 32.99, 34.99, 35.99],
  'USPS Priority Mail': [6.49, 7.49, 8.49, 8.99, 16.29, 19.99, 22.99, 24.99, 26.99, 29.99, 32.99, 34.99, 37.99, 40.99, 43.99, 46.99, 49.99, 51.99, 54.99, 57.99, 60.99, 63.99, 67.99],
  'UPS SurePost': [7.94, 7.99, 8.04, 8.09, 8.49, 8.69, 8.99, 9.39],
  'UPS Ground': [14.99, 15.09, 15.19, 15.49, 15.99, 16.49, 16.99, 17.29, 17.49, 17.79, 17.99, 18.29, 18.49, 18.79, 18.99, 18.99, 20.99, 22.99, 24.99, 26.99, 28.99, 30.99, 35.99],
  'FedEx Economy': [7.94, 7.99, 8.04, 8.09, 8.49, 8.69, 8.99, 9.39, 10.49, 10.99, 11.49, 11.99, 12.49],
  'FedEx Home': [20.99, 21.19, 21.29, 21.99, 22.19, 22.49, 22.99, 23.39, 23.69, 23.99, 24.49, 24.99, 25.49, 25.99, 26.49, 26.99, 27.49, 27.99, 28.19, 28.49, 28.99, 30.99, 35.99],
};
const labelCost = (d, label) => (d.weightOz > 0 ? LABELS[label]?.[POUNDS.findIndex((lb) => d.weightOz <= lb * 16)] : undefined);
const cheapest = (d) => Object.keys(LABELS).filter((l) => labelCost(d, l)).sort((a, b) => labelCost(d, a) - labelCost(d, b))[0] || '';
const labelNote = (d, label) => { const cost = labelCost(d, label); return cost ? `$${cost.toFixed(2)}` : d.weightOz > 0 && d.weightOz <= 320 && LABELS[label] ? 'too heavy for this one' : ''; };

// shape: the width / height a site crops photos to.
export const SITES = {
  poshmark: { photos: 16, shape: 3 / 4, fields: [{ ...CATEGORY, from: poshCat },
    { k: 'Size type', options: ['Standard', 'Plus', 'Petite', 'Juniors', 'Maternity', 'Big & Tall'], start: 'Standard', on: 'size type' }, SIZE,
    { k: 'Condition', options: ['New With Tags', 'Like New', 'Good', 'Fair'], need: true, from: as('New With Tags', 'Like New', 'Like New', 'Good', 'Fair', 'Fair'), on: 'condition|new with tags' }, BRAND,
    { k: 'Color', many: 2, options: POSH, from: inList(POSH, 2), on: 'colou?rs?( \\(.*\\))?' },
    { k: 'Original price', kind: 'number', soft: true, on: 'original price' },
    { k: 'Style tags', as: 'Style', many: 3, soft: true, on: 'style tags?' }] },
  mercari: { photos: 12, fields: [CATEGORY, BRAND, SIZE,
    { k: 'Condition', options: ['New', 'Like new', 'Good', 'Fair', 'Poor'], need: true, from: as('New', 'New', 'Like new', 'Good', 'Fair', 'Poor'), on: 'condition' },
    { k: 'Shipping method', options: ['Mercari shipping', 'Ship on your own'], start: 'Mercari shipping', on: 'shipping method|delivery method' }, { ...PAYER, when: 'Mercari shipping' },
    { k: 'Shipping label', when: 'Mercari shipping', on: 'shipping label|shipping carrier|carrier', options: Object.keys(LABELS), from: cheapest, note: labelNote, hint: 'Mercari’s labels for this weight, cheapest one picked. Prices can change.' },
    { k: 'Smart pricing?', kind: 'switch', options: ['No', 'Yes'], start: 'No', soft: true, on: 'smart pricing\\??' }] },
  depop: { photos: 8, shape: 1, fields: [{ ...CATEGORY, from: depopCat }, BRAND, SIZE,
    { k: 'Condition', options: ['Brand new', 'Like new', 'Used - Excellent', 'Used - Good', 'Used - Fair'], need: true, from: as('Brand new', 'Like new', 'Used - Excellent', 'Used - Good', 'Used - Fair', 'Used - Fair'), on: 'condition' },
    { k: 'Color', many: 2, options: DEPOP, from: inList(DEPOP, 2), on: 'colou?rs?' },
    { k: 'Material', many: 4, options: MATERIAL, from: fabric, soft: true, on: 'materials?' },
    { k: 'Style', many: 3, options: STYLE, soft: true, on: 'styles?' },
    { k: 'Source', many: 2, options: list('Vintage, Preloved, Reworked / Upcycled, Custom, Handmade, Deadstock, Designer, Repaired'), soft: true, on: 'source' },
    { k: 'Age', options: list('Modern, 00s, 90s, 80s, 70s, 60s, 50s, Antique'), soft: true, on: 'age|era' },
    { k: 'Occasion', many: 3, options: list('Casual, Festival, Gifting, Going out, Outdoors, Party, Relaxation, School, Ski, Special Occasion, Summer, Vacation, Winter, Work, Workout'), says: { Vacation: 'Holiday' }, soft: true, on: 'occasions?' },
    { k: 'Shipping method', options: ['Depop shipping', 'Ship on your own'], start: 'Depop shipping', fine: 'Depop shipping', on: 'shipping method|delivery method' },
    { k: 'Parcel size', when: 'Depop shipping', on: '(parcel|package) size', options: ['Extra small', 'Small', 'Medium', 'Large', 'Extra large'], from: parcel, auto: true, note: (d, o) => PARCEL[o], hint: 'Depop picks this itself from the category, and its pick stands. Yours is only used if Depop leaves it empty.' }, { ...PAYER, when: 'Depop shipping', fine: 'The buyer' },
    { k: 'Shipping price', when: 'Ship on your own', kind: 'number', on: 'shipping (price|cost)' },
    { k: 'Boost your listing?', kind: 'switch', options: ['No', 'Yes'], start: 'No', soft: true, on: 'boost( your| this)?( listing| item)?\\??', hint: 'Depop charges a fee when a boosted item sells' }] },
  vinted: { photos: 20, fields: [CATEGORY, BRAND, SIZE,
    { k: 'Condition', options: ['New with tags', 'New without tags', 'Very good', 'Good', 'Satisfactory'], need: true, from: as('New with tags', 'New without tags', 'Very good', 'Good', 'Satisfactory', 'Satisfactory'), on: 'condition' },
    { k: 'Color', many: 2, from: same('color'), on: 'colou?rs?' }, { k: 'Material', many: 3, from: (d) => fibers(d).slice(0, 3).join(', '), soft: true, on: 'materials?' },
    { k: 'Parcel size', options: ['Small', 'Medium', 'Large'], on: '(parcel|package) size' }] },
  facebook: { photos: 10, fields: [CATEGORY,
    { k: 'Condition', options: ['New', 'Used - Like New', 'Used - Good', 'Used - Fair'], need: true, from: as('New', 'New', 'Used - Like New', 'Used - Good', 'Used - Fair', 'Used - Fair'), on: 'condition' }, { ...BRAND, soft: true },
    { k: 'Color', from: same('color'), soft: true, on: 'colou?r' }, { k: 'Product tags', as: 'Style', kind: 'text', soft: true, on: 'product tags?' },
    { k: 'Delivery', options: ['Local pickup only', 'Shipping only', 'Shipping and local pickup'], soft: true, on: 'delivery( method)?' }] },
};

const WEIGHT = (oz) => [{ k: 'Pounds', kind: 'number', set: Math.floor(oz / 16), on: '(package |item )?(weight )?\\(?(lbs?|pounds?)\\.?\\)?' }, { k: 'Ounces', kind: 'number', set: Math.round((oz % 16) * 10) / 10, on: '(package |item )?(weight )?\\(?(oz|ounces?)\\.?\\)?' }];
// The boxes in an item's own details that more than one site may ask for, once each. "uses" names the sites.
const OWN = ['Category', 'Brand', 'Size', 'Condition', 'Color', 'Material'];
export const SHARED = Object.entries(SITES).reduce((all, [mp, { fields }]) => {
  for (const { when, as: key, ...f } of fields) {
    const k = key || f.k, had = all.find((x) => x.k === k);
    if (OWN.includes(k) || k === 'Shipping price') continue; // Depop sets its own; only asked under Depop when you ship yourself
    if (!had) all.push({ ...f, k, uses: [mp] }); else { had.uses.push(mp); if (f.options && !had.options) Object.assign(had, { options: f.options, many: f.many }); }
  }
  return all;
}, []);
// Each site names its own shipping differently. Words a site doesn't have leave it on its usual choice, which is its own.
Object.assign(SHARED.find((f) => f.k === 'Shipping method'), { options: ['Each marketplace’s own', 'Ship on your own'], start: 'Each marketplace’s own' });
// What was filled in once for every site, in the words this one uses.
const fromAll = (d, f) => {
  const v = String(d.all?.[f.as || f.k] || '').trim();
  if (!v || !f.options) return f.many ? v.split(/\s*,\s*/).slice(0, f.many).join(', ') : v;
  return (f.many ? v.split(/\s*,\s*/) : [v]).map((x) => f.options.find((o) => plain(o) === plain(x))).filter(Boolean).slice(0, f.many || 1).join(', ');
};
export const cleanAll = (all) => Object.fromEntries(SHARED.map(({ k }) => [k, typeof all?.[k] === 'string' ? all[k].trim().slice(0, 300) : '']).filter(([, v]) => v));
export const siteStart = (d, f) => fromAll(d, f) || f.from?.(d) || f.start || '';
export const siteValue = (d, mp, f) => d.sites?.[mp]?.f?.[f.k] ?? siteStart(d, f);
// Some boxes only exist for one way of shipping, and are needed there.
const shipsBy = (d, mp) => siteValue(d, mp, SITES[mp].fields.find((f) => f.k === 'Shipping method'));
export const siteFields = (d, mp) => (SITES[mp]?.fields || []).filter((f) => !f.when || shipsBy(d, mp) === f.when);
export const siteNeeds = (d, mp, f) => !f.auto && (!!f.need || !!f.when || !!d.sites?.[mp]?.need?.includes(f.k));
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
  return (v || f.auto) && { name: f.k, ...(f.auto && { auto: true }), on: f.on, soft: !!f.soft, ...(f.fine === v && { fine: true }), ...more, kind: f.kind || 'pick', values: f.kind === 'path' ? v.split(/\s*>\s*/) : (f.many ? v.split(/\s*,\s*/) : [v]).map((x) => f.says?.[x] || x) };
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
