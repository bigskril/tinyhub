// Page colors. The colors themselves are in style.css, one block for each scheme.
export const MODES = { dark: 'Dark', black: 'Blackout', light: 'Light', auto: 'Match my PC', pop: 'Pop', gallery: 'Gallery', neon: 'Neon', flow2: 'Flow State', flow: 'Flow State V1' };
export const SCHEMES = { purple: ['Purple', '#8b5cf6'], blue: ['Blue', '#3b82f6'], teal: ['Teal', '#0d9488'], green: ['Green', '#16a34a'], orange: ['Orange', '#ea580c'], pink: ['Pink', '#ec4899'] };
export const LAYOUTS = { list: 'List', large: 'Large list', cards: 'Cards' };

const has = (o, k, other) => (typeof k === 'string' && Object.hasOwn(o, k) ? k : other);
export const cleanLook = (l = {}) => ({ mode: has(MODES, l.mode, 'dark'), scheme: has(SCHEMES, l.scheme, 'purple'), layout: has(LAYOUTS, l.layout, 'list'), easy: l.easy === true });
// Easy mode uses the plain pages: two of the full looks change the menu, and one of those hides its words.
export const shownMode = ({ mode, easy }) => (!easy ? mode : ['neon', 'flow', 'flow2'].includes(mode) ? 'black' : ['pop', 'gallery'].includes(mode) ? 'light' : mode);

let now = cleanLook();
const pcLight = () => matchMedia('(prefers-color-scheme: light)');
const paint = () => {
  const mode = shownMode(now), root = document.documentElement;
  Object.assign(root.dataset, { mode: mode === 'auto' ? (pcLight().matches ? 'light' : 'dark') : mode, scheme: now.scheme }); root.toggleAttribute('data-easy', now.easy);
};

// theme.js reads the copy in localStorage, so the page opens in your colors instead of flashing dark first.
export function applyLook(look) {
  now = cleanLook(look);
  paint();
  try { localStorage.setItem('look', JSON.stringify(now)); } catch { /* the page still has its colors */ }
}
export const watchPc = () => pcLight().addEventListener('change', paint);
