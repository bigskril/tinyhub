// One line over time, with a tooltip for mouse, touch and arrow keys, and a table underneath.
import { el } from './ui.js';

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, props = {}, ...children) => {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(props)) node.setAttribute(k, v);
  node.append(...children);
  return node;
};

// A round number for the top of the axis, split into four or five even steps.
export function axisStep(max) {
  const rough = Math.max(max, 1) / 4, unit = 10 ** Math.floor(Math.log10(rough));
  return [1, 2, 2.5, 5, 10].find((m) => m * unit >= rough) * unit;
}

const HEIGHT = 240, TOP = 14, BOTTOM = 30, LEFT = 58, RIGHT = 14;

// points: [{ label, full, value }]. label goes on the axis, full in the tooltip and table. show turns a value into text, short does the same for the axis.
export function lineChart(points, { title, show, short }) {
  const step = axisStep(Math.max(...points.map((p) => p.value))), top = Math.max(step, Math.ceil(Math.max(...points.map((p) => p.value)) / step) * step);
  const box = el('div', { class: 'chart' }), tip = el('div', { class: 'tip', hidden: true });
  let at = -1;

  const draw = () => {
    const width = box.clientWidth;
    if (!width) return;
    const x = (i) => LEFT + (points.length > 1 ? (i / (points.length - 1)) * (width - LEFT - RIGHT) : (width - LEFT - RIGHT) / 2);
    const floor = HEIGHT - BOTTOM, y = (v) => floor - (v / top) * (floor - TOP);
    // Curves are flat at every point, so the line never dips below zero or above a real value.
    const line = points.map((p, i) => {
      if (!i) return `M${x(0)} ${y(p.value)}`;
      const mid = (x(i - 1) + x(i)) / 2;
      return `C${mid} ${y(points[i - 1].value)} ${mid} ${y(p.value)} ${x(i)} ${y(p.value)}`;
    }).join('');
    const every = Math.ceil(points.length / Math.max(2, Math.floor((width - LEFT) / 80)));
    const root = svg('svg', { width, height: HEIGHT, role: 'img', tabindex: 0, 'aria-label': `${title}. Use the arrow keys to read each point, or open the table below.` });
    const fade = svg('linearGradient', { id: 'chart-fade', x1: 0, y1: 0, x2: 0, y2: 1 }, svg('stop', { offset: 0, style: 'stop-color:var(--accent)', 'stop-opacity': 0.38 }), svg('stop', { offset: 1, style: 'stop-color:var(--accent)', 'stop-opacity': 0 }));
    root.append(svg('defs', {}, fade));
    for (let v = 0; v <= top + step / 2; v += step) root.append(svg('line', { class: 'gridline', x1: LEFT, x2: width - RIGHT, y1: y(v), y2: y(v) }), svg('text', { x: LEFT - 10, y: y(v) + 4, 'text-anchor': 'end' }, short(v)));
    points.forEach((p, i) => { if ((points.length - 1 - i) % every === 0) root.append(svg('text', { x: x(i), y: HEIGHT - 8, 'text-anchor': i === points.length - 1 && points.length > 1 ? 'end' : i ? 'middle' : 'start' }, p.label)); });
    root.append(svg('path', { d: `${line}L${x(points.length - 1)} ${floor}L${x(0)} ${floor}Z`, fill: 'url(#chart-fade)' }), svg('path', { class: 'line', d: line }));
    const rule = svg('line', { class: 'rule', y1: TOP, y2: floor }), dot = svg('circle', { class: 'dot', r: 5 });
    const mark = (i) => {
      at = i;
      const on = i >= 0;
      tip.hidden = !on; rule.style.display = dot.style.display = on ? '' : 'none';
      if (!on) return;
      rule.setAttribute('x1', x(i)); rule.setAttribute('x2', x(i)); dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(points[i].value));
      tip.replaceChildren(el('b', {}, show(points[i].value)), el('span', {}, points[i].full));
      tip.style.left = `${Math.min(Math.max(x(i), 60), width - 60)}px`; tip.style.top = `${Math.max(y(points[i].value) - 62, 0)}px`;
    };
    root.append(rule, dot); mark(-1);
    root.onpointermove = (e) => { const r = root.getBoundingClientRect(), px = (e.clientX - r.left) * (width / r.width); mark(Math.min(points.length - 1, Math.max(0, Math.round(((px - LEFT) / (width - LEFT - RIGHT)) * (points.length - 1))))); };
    root.onpointerleave = () => mark(-1); root.onblur = () => mark(-1);
    root.onkeydown = (e) => {
      const to = { ArrowRight: at + 1, ArrowLeft: at < 0 ? points.length - 1 : at - 1, Home: 0, End: points.length - 1 }[e.key];
      if (to == null) return;
      e.preventDefault(); mark(Math.min(points.length - 1, Math.max(0, to)));
    };
    box.replaceChildren(root, tip);
  };
  let was = 0;
  new ResizeObserver(() => { if (box.clientWidth !== was) { was = box.clientWidth; draw(); } }).observe(box);
  return el('div', {}, box, el('details', { class: 'astable' }, el('summary', {}, 'Show as a table'), el('table', {}, el('tbody', {}, points.map((p) => el('tr', {}, el('td', {}, p.full), el('td', { class: 'num' }, show(p.value))))))));
}

// Columns side by side for each stretch of time, above or below zero. points: [{ label, full, values }], series: [{ name, color }].
export function columnChart(points, series, { title, show, short }) {
  const all = points.flatMap((p) => p.values), hi = Math.max(0, ...all), lo = Math.min(0, ...all);
  const step = axisStep(Math.max(hi, -lo)), top = Math.max(lo < 0 ? 0 : step, Math.ceil(hi / step) * step), low = Math.floor(lo / step) * step;
  const box = el('div', { class: 'chart' }), tip = el('div', { class: 'tip', hidden: true });
  const key = (s) => el('span', { class: 'key' }, el('i', { style: `background:${s.color}` }), s.name);
  let at = -1;

  const draw = () => {
    const width = box.clientWidth;
    if (!width) return;
    const slot = (width - LEFT - RIGHT) / points.length, floor = HEIGHT - BOTTOM, y = (v) => floor - ((v - low) / (top - low)) * (floor - TOP);
    const wide = Math.min(24, Math.max(2, (slot * 0.7 - 2 * (series.length - 1)) / series.length)), x = (i) => LEFT + slot * (i + 0.5);
    const every = Math.ceil(points.length / Math.max(2, Math.floor((width - LEFT) / 74)));
    const root = svg('svg', { width, height: HEIGHT, role: 'img', tabindex: 0, 'aria-label': `${title}. Use the arrow keys to read each one, or open the table below.` });
    const band = svg('rect', { class: 'band', y: TOP, height: floor - TOP, width: slot, rx: 6 });
    root.append(band);
    for (let v = low; v <= top + step / 2; v += step) root.append(svg('line', { class: Math.abs(v) < step / 2 ? 'gridline zero' : 'gridline', x1: LEFT, x2: width - RIGHT, y1: y(v), y2: y(v) }), svg('text', { x: LEFT - 10, y: y(v) + 4, 'text-anchor': 'end' }, short(v)));
    points.forEach((p, i) => {
      if ((points.length - 1 - i) % every === 0) root.append(svg('text', { x: x(i), y: HEIGHT - 8, 'text-anchor': 'middle' }, p.label));
      p.values.forEach((v, n) => {
        if (!v) return;
        const left = x(i) - (series.length * (wide + 2) - 2) / 2 + n * (wide + 2), base = y(0), end = y(v), r = Math.min(4, wide / 2, Math.abs(end - base)), d = v > 0 ? 1 : -1;
        root.append(svg('path', { style: `fill:${series[n].color}`, d: `M${left} ${base}V${end + d * r}Q${left} ${end} ${left + r} ${end}H${left + wide - r}Q${left + wide} ${end} ${left + wide} ${end + d * r}V${base}Z` }));
      });
    });
    const mark = (i) => {
      at = i;
      const on = i >= 0;
      tip.hidden = !on; band.style.display = on ? '' : 'none';
      if (!on) return;
      band.setAttribute('x', x(i) - slot / 2);
      tip.replaceChildren(el('span', {}, points[i].full), ...series.map((s, n) => el('div', { class: 'line' }, key(s), el('b', {}, show(points[i].values[n])))));
      const half = tip.offsetWidth / 2 + 4;
      tip.style.left = `${Math.min(Math.max(x(i), half), width - half)}px`; tip.style.top = '0px';
    };
    mark(-1);
    root.onpointermove = (e) => { const r = root.getBoundingClientRect(), i = Math.floor(((e.clientX - r.left) * (width / r.width) - LEFT) / slot); mark(i >= 0 && i < points.length ? i : -1); };
    root.onpointerleave = () => mark(-1); root.onblur = () => mark(-1);
    root.onkeydown = (e) => {
      const to = { ArrowRight: at + 1, ArrowLeft: at < 0 ? points.length - 1 : at - 1, Home: 0, End: points.length - 1 }[e.key];
      if (to == null) return;
      e.preventDefault(); mark(Math.min(points.length - 1, Math.max(0, to)));
    };
    box.replaceChildren(root, tip);
  };
  let was = 0;
  new ResizeObserver(() => { if (box.clientWidth !== was) { was = box.clientWidth; draw(); } }).observe(box);
  return el('div', {}, series.length > 1 && el('div', { class: 'legend' }, series.map(key)), box, el('details', { class: 'astable' }, el('summary', {}, 'Show as a table'),
    el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, ''), series.map((s) => el('th', { class: 'num' }, s.name)))), el('tbody', {}, points.map((p) => el('tr', {}, el('td', {}, p.full), p.values.map((v) => el('td', { class: 'num' }, show(v)))))))));
}

// One whole split into parts. parts: [{ name, value, color }]. Hover or tab to a part for its amount.
export function splitBar(parts, { title, show }) {
  const list = parts.filter((p) => p.value > 0), total = list.reduce((n, p) => n + p.value, 0);
  const share = (p) => { const n = (p.value / total) * 100; return n < 1 ? 'under 1%' : `${Math.round(n)}%`; };
  const tip = el('div', { class: 'tip', hidden: true }), box = el('div', { class: 'splitwrap' });
  const on = (p) => (e) => {
    tip.replaceChildren(el('b', {}, show(p.value)), el('span', {}, `${p.name}, ${share(p)}`)); tip.hidden = false;
    const half = tip.offsetWidth / 2, mid = e.currentTarget.offsetLeft + e.currentTarget.offsetWidth / 2;
    tip.style.left = `${Math.min(Math.max(mid, half), box.clientWidth - half)}px`;
  };
  const off = () => { tip.hidden = true; };
  box.append(el('div', { class: 'split', role: 'group', 'aria-label': title }, list.map((p) => el('div', { tabIndex: 0, role: 'img', 'aria-label': `${p.name}: ${show(p.value)}, ${share(p)}`, style: `flex:${p.value} 1 0;background:${p.color}`, onpointerenter: on(p), onpointerleave: off, onfocus: on(p), onblur: off }, p.value / total >= 0.08 && share(p)))), tip);
  return el('div', {}, box, el('div', { class: 'legend' }, list.map((p) => el('span', { class: 'key' }, el('i', { style: `background:${p.color}` }), p.value / total >= 0.08 ? p.name : `${p.name} ${share(p)}`))));
}

// Plain bars, longest value fills the row. rows: [[label, value, text]]
export function bars(rows) {
  const max = Math.max(1, ...rows.map((x) => x[1]));
  return rows.map(([l, v, t]) => el('div', { class: 'bar' }, el('span', {}, l), el('span', {}, el('i', { style: `width:${Math.max(0, v / max) * 100}%` })), el('span', { class: 'num' }, t)));
}