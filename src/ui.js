// Small DOM + formatting helpers shared by every view.
import { icon } from './icons.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

// ---------- number formatting
const nf = (d) => new Intl.NumberFormat('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });
export const num = (v, d = 1) => (v === null || v === undefined || !isFinite(v) ? '-' : nf(d).format(v));
export const cr = (v, d = 1) => (v === null || !isFinite(v) ? '-' : (v < 0 ? '-' : '') + '₹' + num(Math.abs(v), d) + ' cr');
export const pct = (v, d = 1) => (v === null || !isFinite(v) ? '-' : num(v * 100, d) + '%');
export const mo = (v) => (v === null || v === undefined ? '> horizon' : num(v, 1) + ' mo');
export const int = (v) => num(v, 0);

// ---------- state path access
export function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}
export function setPath(obj, path, val) {
  const ks = path.split('.');
  let o = obj;
  for (let i = 0; i < ks.length - 1; i++) o = o[ks[i]];
  o[ks.at(-1)] = val;
}

// ---------- window chrome
export function win(title, { icon: ic = 'window', cls = '', id, help } = {}, ...body) {
  const helpBtn = help ? h('button', { class: 'tb-btn', title: 'What is this?', 'aria-label': 'Help', onclick: (e) => { const p = e.target.closest('.window').querySelector('.win-help'); p.hidden = !p.hidden; } }, '?') : null;
  return h('section', { class: 'window ' + cls, id },
    h('div', { class: 'title-bar' },
      h('span', { class: 'title-text' }, h('span', { class: 'title-icon' }, icon(ic, { size: 15 })), title),
      h('span', { class: 'title-btns' }, helpBtn, h('button', { class: 'tb-btn', 'aria-label': 'Minimise', title: 'Minimise', onclick: (e) => e.target.closest('.window').classList.toggle('min') }, icon('minus', { size: 12 })))),
    help ? h('div', { class: 'win-help', hidden: true }, help) : null,
    h('div', { class: 'win-body' }, ...body));
}

export const badge = (src) => {
  const map = { pdf: ['PDF', 'b-pdf', 'Case fact from the PDF'], asm: ['ASSUMPTION', 'b-asm', 'Team assumption: change it'], calc: ['CALC', 'b-calc', 'Calculated'], ext: ['SOURCE', 'b-ext', 'External benchmark'], set: ['SETTING', 'b-calc', 'Simulation setting'] };
  const [t, c, title] = map[src] || map.asm;
  return h('span', { class: 'badge ' + c, title }, t);
};

// ---------- input field: number (+ optional slider)
// unit: 'pct' (stored as fraction), 'cr', 'int', 'mo', 'num'
export function field(state, path, opts, onChange) {
  const { label, unit = 'num', min = 0, max = 100, step, slider = false, src = 'asm', note, disabled } = opts;
  const raw = getPath(state, path);
  const toView = (v) => (unit === 'pct' ? +(v * 100).toFixed(4) : v);
  const fromView = (v) => (unit === 'pct' ? v / 100 : v);
  const st = step ?? (unit === 'pct' ? 0.5 : unit === 'int' || unit === 'mo' ? 1 : 0.05);
  const suffix = { pct: '%', cr: '₹ cr', mo: 'month', int: '', num: '' }[unit] ?? unit;
  const id = 'f-' + path.replace(/\./g, '-');
  const numIn = h('input', { type: 'number', id, class: 'inp', value: toView(raw), step: st, min: unit === 'pct' ? min : min, max: unit === 'pct' ? max : max, 'data-path': path, disabled });
  const rng = slider ? h('input', { type: 'range', class: 'rng', value: toView(raw), step: st, min, max, 'aria-label': label, disabled }) : null;
  const commit = (v) => {
    let x = parseFloat(v);
    if (!isFinite(x)) return;
    numIn.value = x; if (rng) rng.value = x;
    setPath(state, path, fromView(x));
    onChange(path);
  };
  numIn.addEventListener('change', () => commit(numIn.value));
  numIn.addEventListener('input', () => { if (numIn.value !== '' && isFinite(+numIn.value)) commit(numIn.value); });
  if (rng) rng.addEventListener('input', () => commit(rng.value));
  return h('div', { class: 'field' + (slider ? ' has-slider' : '') },
    h('label', { for: id, class: 'f-label' }, label, ' ', badge(src)),
    h('div', { class: 'f-ctrl' }, rng, h('span', { class: 'f-num' }, numIn, suffix ? h('span', { class: 'f-unit' }, suffix) : null)),
    note ? h('div', { class: 'f-note' }, note) : null);
}

export function table(headers, rows, { cls = '', foot } = {}) {
  return h('div', { class: 'table-wrap' },
    h('table', { class: 'tbl ' + cls },
      h('thead', {}, h('tr', {}, headers.map((x) => h('th', {}, x)))),
      h('tbody', {}, rows.map((r) => h('tr', { class: r._cls || '' }, (r.cells || r).map((c) => (c instanceof Node ? h('td', {}, c) : h('td', {}, c)))))),
      foot ? h('tfoot', {}, h('tr', {}, foot.map((x) => h('td', {}, x)))) : null));
}

export function lcd(label, id, sub) {
  return h('div', { class: 'lcd-tile' },
    h('div', { class: 'lcd-label' }, label),
    h('div', { class: 'lcd', id }, '----'),
    sub ? h('div', { class: 'lcd-sub', id: id + '-sub' }, sub) : null);
}

export function setText(id, text, cls) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = text;
  if (cls !== undefined) el.dataset.state = cls;
}

export function download(name, text, type = 'text/plain') {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.append(a); a.click(); a.remove();
}

export function toast(msg) {
  const t = h('div', { class: 'toast window', role: 'status' },
    h('div', { class: 'title-bar' }, h('span', { class: 'title-text' }, h('span', { class: 'title-icon' }, icon('info', { size: 15 })), 'FreshLoop')),
    h('div', { class: 'win-body' }, msg));
  document.body.append(t);
  setTimeout(() => t.remove(), 2600);
}
