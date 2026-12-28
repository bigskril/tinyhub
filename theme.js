// Runs before the page is drawn. lib/look.js keeps this copy up to date.
try {
  const look = JSON.parse(localStorage.getItem('look')) || {}, light = look.mode === 'light' || (look.mode === 'auto' && matchMedia('(prefers-color-scheme: light)').matches);
  document.documentElement.dataset.mode = light ? 'light' : ['black', 'pop', 'gallery', 'neon'].includes(look.mode) ? look.mode : 'dark';
  document.documentElement.dataset.scheme = look.scheme || 'purple';
} catch { /* the usual colors */ }
