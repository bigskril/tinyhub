// Runs before the page is drawn. lib/look.js keeps this copy up to date.
try {
  const look = JSON.parse(localStorage.getItem('look')) || { mode: 'flow2' }, easy = look.easy === true, light = look.mode === 'light' || (easy && ['pop', 'gallery'].includes(look.mode)) || (look.mode === 'auto' && matchMedia('(prefers-color-scheme: light)').matches);
  document.documentElement.dataset.mode = light ? 'light' : easy && ['neon', 'flow', 'flow2'].includes(look.mode) ? 'black' : ['black', 'pop', 'gallery', 'neon', 'flow', 'flow2'].includes(look.mode) ? look.mode : 'dark';
  document.documentElement.dataset.scheme = look.scheme || 'purple';
  document.documentElement.toggleAttribute('data-easy', easy);
} catch { /* the usual colors */ }
