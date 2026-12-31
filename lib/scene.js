// The Dashboard's banner: a reseller's workroom, drawn in your color. The screen shows your last days of sales, the boxes are your orders to ship, and the window follows the time of day.
export const toSvg = (text) => document.importNode(new DOMParser().parseFromString(text, 'image/svg+xml').documentElement, true);

const TEE = 'M-9 13-25 22-20 39-14 36V84H14V36L20 39 25 22 9 13Q0 21-9 13Z', HOODIE = 'M-10 13-24 19-30 74-20 76-15 42V86H15V42L20 76 30 74 24 19 10 13Q0 27-10 13Z', PANTS = 'M-15 16H15L18 108H4L0 46-4 108H-18Z', COAT = 'M-9 13-24 19-29 80-20 81-16 44-18 106H18L16 44 20 81 29 80 24 19 9 13 0 34Z';
const EXTRA = { [HOODIE]: '<path class="seam" d="M-10 13Q0 34 10 13M-9 62H9L12 76H-12Z"/>', [COAT]: '<path class="seam" d="M0 34V106M-12 72h7M5 72h7"/>', [PANTS]: '<path class="seam" d="M-15 24H15"/>', [TEE]: '<path class="seam" d="M-14 78H14"/>' };
const hung = (x, shape, tone) => `<g transform="translate(${x} 50)"><path class="wire" d="M0-6a3 3 0 1 1 3 3Q0-2 0 3M-15 17 0 5 15 17"/><path class="cloth ${tone}" d="${shape}"/>${EXTRA[shape]}</g>`;
const box = (x, y, w, h) => `<rect class="kraft" x="${x}" y="${y}" width="${w}" height="${h}" rx="2"/><rect class="tape" x="${x + w / 2 - 4}" y="${y}" width="8" height="${h}"/><rect class="label" x="${x + 5}" y="${y + h - 15}" width="14" height="10" rx="1"/>`;
const STACK = [[722, 156, 60, 40], [788, 162, 46, 34], [728, 122, 48, 34], [790, 132, 40, 30]];

/** bars: sales for each day, oldest first. orders: how many are waiting to ship. hour: 0 to 23. */
export function workroom({ bars, orders, hour }) {
  const top = Math.max(...bars, 0), w = 104 / bars.length, night = hour < 6 || hour >= 18;
  const screen = bars.map((v, i) => { const h = top ? Math.max(2, (v / top) * 34) : 2; return `<rect class="${v === top && top ? 'best' : 'bar'}" x="${(478 + i * w).toFixed(1)}" y="${(112 - h).toFixed(1)}" width="${(w - 2.5).toFixed(1)}" height="${h.toFixed(1)}" rx="1"/>`; }).join('');
  return toSvg(`<svg xmlns="http://www.w3.org/2000/svg" class="workroom ${night ? 'night' : 'day'}" viewBox="0 0 850 200" aria-hidden="true">
<rect class="sky" x="24" y="30" width="122" height="96" rx="5"/><circle class="sun" cx="${night ? 112 : 58}" cy="${night ? 56 : 62}" r="${night ? 10 : 13}"/>${night ? '<circle class="sky" cx="107" cy="52" r="9"/>' : ''}<path class="town" d="M24 126V98h14V86h18v16h12V78h20v22h10V90h16v12h14V84h18v42Z"/><path class="frame" d="M85 30v96M24 76h122"/><rect class="frame" x="24" y="30" width="122" height="96" rx="5"/><path class="frame thick" d="M16 129h138"/>
<path class="rail" d="M190 196V44M396 196V44M178 196h24M384 196h24M184 44h218"/>${[[222, TEE, 'c1'], [254, HOODIE, 'c2'], [288, COAT, 'c3'], [324, TEE, 'c4'], [358, PANTS, 'c5']].map((x) => hung(...x)).join('')}<path class="shoe" d="M226 196v-13l10 2q5 7 17 7 5 1 5 4ZM266 196v-13l10 2q5 7 17 7 5 1 5 4Z"/>
<path class="rail" d="M452 146v-3M434 146h30M449 146 436 104l18-32"/><path class="lampshade" d="m444 62 20 8-6 17-28-11Z"/>
<rect class="monitor" x="466" y="52" width="128" height="74" rx="6"/><rect class="glass" x="471" y="57" width="118" height="64" rx="3"/><path class="screenline" d="M478 66h34M478 71h20"/>${screen}<path class="monitor" d="M522 126h16v14h12v6h-40v-6h12Z"/>
<rect class="printer" x="622" y="116" width="54" height="30" rx="5"/><path class="label" d="M634 116V92h30v24Z"/><path class="ink" d="M639 98h20M639 102h12M640 107v6M643 107v6M647 107v6M650 107v6M654 107v6M658 107v6"/><circle class="best" cx="668" cy="138" r="2"/>
<rect class="desk" x="414" y="146" width="284" height="8" rx="2"/><path class="deskleg" d="M424 154h8v42h-8ZM680 154h8v42h-8Z"/><path class="drawers" d="M606 154h66v42h-66Z"/><path class="frame" d="M606 175h66M632 164h14M632 185h14"/>
<path class="shelf" d="M716 74h120v5H716Z"/><path class="cloth c4" d="M726 74v-9h40v9Z"/><path class="cloth c2" d="M728 65v-8h36v8Z"/><path class="cloth c1" d="M727 57v-8h38v8Z"/><path class="pot" d="M794 74 791 58h22l-3 16Z"/><path class="leaf" d="M802 58Q800 40 786 36 784 52 802 58ZM802 58Q804 34 820 30 822 48 802 58ZM802 58Q798 34 803 22 811 36 802 58Z"/>
${STACK.slice(0, Math.min(orders, 4)).map((b) => box(...b)).join('')}<path class="rail" d="M-900 197H850"/></svg>`);
}

/** A small line of how a number went, for the corner of its card. */
export function spark(values) {
  const top = Math.max(...values), low = Math.min(...values, 0);
  if (values.length < 3 || top === low) return '';
  const at = values.map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(1)} ${(36 - ((v - low) / (top - low)) * 32).toFixed(1)}`).join('L');
  return toSvg(`<svg xmlns="http://www.w3.org/2000/svg" class="trendline" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><path class="under" d="M${at}L100 40L0 40Z"/><path class="over" d="M${at}"/></svg>`);
}
