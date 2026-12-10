import '@fontsource/vt323';
import '@fontsource/press-start-2p';
import './style.css';
import { defaultState, SCENARIOS, SCENARIO_LABEL, labelFor, tabFor } from './defaults.js';
import {
  budgetTotals, allScenarios, sensitivity, breakEven, emissions, reconciliation, weighted, serviceTradeoff, checkShares, kmRetention,
  monteCarlo,
} from './model.js';
import { VIEWS } from './views.js';
import './views2.js';
import { destroyAll, applyChartTheme } from './charts.js';
import { h, $, cr, pct, num, download, toast, getPath, setPath } from './ui.js';
import { icon } from './icons.js';

const STORE = 'freshloop-sim-97';
const THEMES = { 'glass-siom': 'SIOM (case comp)', glass: 'Glass (light)', 'glass-dark': 'Glass (dark)', retro: 'Retro 97' };
const THEME_KEY = STORE + ':theme2';
const DEFAULT_THEME = 'glass-siom';
let theme = localStorage.getItem(THEME_KEY) || DEFAULT_THEME;
if (!THEMES[theme]) theme = DEFAULT_THEME;

let state = loadInitial();
let current = location.hash.startsWith('#tab=') ? location.hash.slice(5) : 'dash';
if (!VIEWS.find((v) => v.id === current)) current = 'dash';
let R = null;
let ref = loadJSON(STORE + ':ref');
let mc = null, mcKey = null;

// ---------------------------------------------------------------- state + persistence
function deepMerge(base, over) {
  if (Array.isArray(base)) return Array.isArray(over) ? over : base;
  if (typeof base !== 'object' || base === null) return over ?? base;
  const out = { ...base };
  for (const k of Object.keys(over || {})) out[k] = k in base ? deepMerge(base[k], over[k]) : over[k];
  return out;
}
function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }
function decodeShare(str) { try { return JSON.parse(decodeURIComponent(escape(atob(str)))); } catch { return null; } }
function loadInitial() {
  const m = location.hash.match(/s=([^&]+)/);
  if (m) {
    const s = decodeShare(m[1]);
    if (s) { history.replaceState(null, '', location.pathname); return deepMerge(defaultState(), s); }
  }
  const saved = loadJSON(STORE + ':auto');
  return saved ? deepMerge(defaultState(), saved) : defaultState();
}
let saveTimer;
function autosave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { try { localStorage.setItem(STORE + ':auto', JSON.stringify(state)); } catch { /* quota */ } }, 300);
}

// ---------------------------------------------------------------- undo / redo
const undo = { past: [], future: [], last: JSON.stringify(state), timer: null };
function recordHistory() {
  clearTimeout(undo.timer);
  undo.timer = setTimeout(() => {
    const now = JSON.stringify(state);
    if (now === undo.last) return;
    undo.past.push(undo.last);
    if (undo.past.length > 100) undo.past.shift();
    undo.future = [];
    undo.last = now;
    updateUndoButtons();
  }, 350);
}
function stepHistory(dir) {
  clearTimeout(undo.timer);
  const now = JSON.stringify(state);
  if (now !== undo.last) { undo.past.push(undo.last); undo.last = now; undo.future = []; }
  const from = dir < 0 ? undo.past : undo.future, to = dir < 0 ? undo.future : undo.past;
  if (!from.length) { toast(dir < 0 ? 'Nothing to undo.' : 'Nothing to redo.'); return; }
  to.push(undo.last);
  undo.last = from.pop();
  state = deepMerge(defaultState(), JSON.parse(undo.last));
  show(current); autosave(); updateUndoButtons();
}
function updateUndoButtons() {
  const u = $('#btn-undo'), r = $('#btn-redo');
  if (u) u.disabled = !undo.past.length && JSON.stringify(state) === undo.last;
  if (r) r.disabled = !undo.future.length;
}
function replaceState(next, msg) { // whole-state replacement that stays undoable
  clearTimeout(undo.timer);
  const cur = JSON.stringify(state);
  if (cur !== undo.last) undo.past.push(undo.last);
  undo.past.push(cur); undo.future = [];
  state = next; undo.last = JSON.stringify(state);
  show(current); autosave(); updateUndoButtons();
  if (msg) toast(msg);
}

// ---------------------------------------------------------------- compute
function compute() {
  const s = state;
  const bt = budgetTotals(s);
  const scen = allScenarios(s);
  const A = scen[s.active].sim;
  const em = emissions(s, s.active);
  const service = serviceTradeoff(s);
  const lim = s.case.paybackLimit;
  const checks = [
    { ok: bt.total <= s.case.budgetCap + 1e-9, label: 'Budget', detail: `${cr(bt.total, 2)} committed vs ${cr(s.case.budgetCap, 1)} ceiling` },
    { ok: A.payback !== null && A.payback <= lim, label: 'Payback', detail: `${A.payback === null ? 'not reached' : num(A.payback, 1) + ' months'} vs ${lim} (${SCENARIO_LABEL[s.active]})` },
    { ok: SCENARIOS.every((k) => scen[k].s.impl <= s.case.budgetCap + 1e-9), label: 'Spend in all scenarios', detail: SCENARIOS.map((k) => SCENARIO_LABEL[k][0] + ' ' + num(scen[k].s.impl, 1)).join(' · ') },
    { ok: !service.worthIt, label: 'Fill rate ' + pct(s.case.fillReq, 0), detail: 'held as a hard constraint; a miss costs ' + cr(service.cost, 2) + '/pt' },
    { ok: em.met, label: 'Emissions −' + pct(s.case.emTarget, 0), detail: `−${pct(em.reduction)} projected (FreshLoop ${pct(em.fl / em.E)} + plant ${pct(em.pl / em.E)})` },
    { ok: A.npv > 0, label: 'Value creation', detail: 'NPV ' + cr(A.npv, 1) },
  ];
  const warnings = [];
  const ss = checkShares(s);
  if (Math.abs(ss - 1) > 0.001) warnings.push(`Wastage source shares add to ${pct(ss)}, not 100%.`);
  const g = s.glob;
  [['w1s', 'w1f', 'Wave 1'], ['w2s', 'w2f', 'Wave 2'], ['l1s', 'l1f', 'Logistics W1'], ['l2s', 'l2f', 'Logistics W2']].forEach(([a, b, l]) => { if (g[b] < g[a]) warnings.push(`${l}: full-effect month is before go-live.`); });
  const catSum = s.case.catCurdRev + s.case.catPaneerRev + s.case.catRTCRev + s.case.catBakeryRev;
  if (Math.abs(catSum - s.case.revenue) > s.case.revenue * 0.01) warnings.push(`Category revenues sum to ${cr(catSum, 0)} vs revenue ${cr(s.case.revenue, 0)}.`);
  const chSum = s.case.chGT + s.case.chMT + s.case.chQC + s.case.chHoReCa;
  if (Math.abs(chSum - s.case.revenue) > s.case.revenue * 0.01) warnings.push(`Channel revenues sum to ${cr(chSum, 0)} vs revenue ${cr(s.case.revenue, 0)}.`);
  if (s.alt.weights.reduce((a, b) => a + +b, 0) !== 100) warnings.push('Strategy weights do not add to 100% (scores are normalised).');
  if (s.risk.vcLow > s.glob.vc || s.risk.vcHigh < s.glob.vc) warnings.push('Monte Carlo variable-cost range does not contain the base value.');
  R = {
    bt, scen, em, service, checks, warnings,
    sens: sensitivity(s), be: breakEven(s, 'Base'), recon: reconciliation(s),
    alt: weighted(s.alt), pilot: weighted(s.pilot), kmRet: kmRetention(s), shareSum: ss,
  };
  return R;
}
const modelKey = () => { const { goal, active, ...rest } = state; return JSON.stringify(rest); };

// ---------------------------------------------------------------- view context
const ctx = {
  get state() { return state; },
  get ref() { return ref; },
  get mc() { return mc; },
  goalResult: null,
  onChange: () => { refresh(); autosave(); recordHistory(); },
  rebuild: () => { show(current); autosave(); recordHistory(); },
  results: () => R,
  go: (id) => show(id),
  resetSection: (key) => replaceState({ ...state, [key]: defaultState()[key] }, 'Reset ' + key + ' to defaults (Ctrl+Z to undo).'),
  revert: (path) => {
    const next = JSON.parse(JSON.stringify(state));
    setPath(next, path, JSON.parse(JSON.stringify(getPath(defaultState(), path))));
    replaceState(next, 'Reverted ' + labelFor(path) + '.');
  },
  pin: () => {
    compute();
    const A = R.scen[state.active].sim, sc = R.scen[state.active].s;
    const label = prompt('Name this reference:', `${SCENARIO_LABEL[state.active]} @ ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
    if (label === null) return;
    ref = { label: label || 'Reference', cum: A.cum, k: { impl: sc.impl, cut: A.rr.wastagePct, rr: A.rr.cashable, net: A.rr.net, ben24: A.ben24, cum24: A.cum24, payback: A.payback, npv: A.npv, roi: A.roi } };
    localStorage.setItem(STORE + ':ref', JSON.stringify(ref));
    show(current); toast('Pinned "' + ref.label + '". Change inputs to compare.');
  },
  unpin: () => { ref = null; localStorage.removeItem(STORE + ':ref'); show(current); },
  applyGoal: () => {
    const res = ctx.goalResult, g = state.goal;
    if (!res?.ok) return;
    const next = JSON.parse(JSON.stringify(state));
    const sc = next.scen[g.scen];
    if (g.lever === 'mult') ['rR', 'rO', 'rD', 'rT'].forEach((k) => { sc[k] = +(sc[k] * res.value).toFixed(4); });
    else if (g.lever === 'vc') next.glob.vc = +res.value.toFixed(4);
    else if (g.lever === 'cov1') next.glob.cov1 = +res.value.toFixed(4);
    else if (g.lever === 'impl') { sc.impl = +res.value.toFixed(3); sc.implLinked = false; }
    else sc[g.lever] = g.lever === 'lag' ? res.value : +res.value.toFixed(4);
    replaceState(next, 'Applied goal-seek result (Ctrl+Z to undo).');
  },
  runMC: () => {
    const t0 = performance.now();
    mc = monteCarlo(state); mcKey = modelKey();
    refresh();
    toast(`Ran ${mc.n.toLocaleString()} scenarios in ${Math.round(performance.now() - t0)} ms.`);
  },
  mcStale: () => !!mc && mcKey !== modelKey(),
  ensureMC: () => { if (!mc) { mc = monteCarlo(state); mcKey = modelKey(); } },
  printReport: () => {
    document.body.classList.add('print-report');
    window.addEventListener('afterprint', () => document.body.classList.remove('print-report'), { once: true });
    window.print();
    setTimeout(() => document.body.classList.remove('print-report'), 1500);
  },
  copyReport: () => {
    const el = $('#report');
    const txt = el ? el.innerText : '';
    if (navigator.clipboard) navigator.clipboard.writeText(txt).then(() => toast('Report copied as text.'), () => download('freshloop_report.txt', txt));
    else download('freshloop_report.txt', txt);
  },
};

function refresh() {
  compute();
  const v = VIEWS.find((x) => x.id === current);
  v.update(ctx, R);
  updateStatus();
  updateUndoButtons();
}

function show(id) {
  current = id;
  destroyAll();
  const view = VIEWS.find((v) => v.id === id);
  const host = $('#view');
  host.innerHTML = '';
  host.append(...view.build(ctx));
  document.querySelectorAll('.tab').forEach((t) => t.setAttribute('aria-selected', t.dataset.id === id ? 'true' : 'false'));
  document.querySelectorAll('.dock-item').forEach((t) => t.classList.toggle('active', t.dataset.id === id));
  const sel = $('#tab-select'); if (sel) sel.value = id;
  $('#task-current').replaceChildren(icon(view.icon, { size: 14 }) || '', ' ' + view.title);
  $('#mb-view').textContent = view.title;
  history.replaceState(null, '', '#tab=' + id);
  refresh();
}

function updateStatus() {
  const A = R.scen[state.active].sim;
  const fails = R.checks.filter((c) => !c.ok).length;
  $('#status-l').textContent = `${SCENARIO_LABEL[state.active]} · payback ${A.payback === null ? 'n/a' : num(A.payback, 1) + ' mo'} · NPV ${cr(A.npv, 1)} · spend ${cr(R.scen[state.active].s.impl, 1)}`;
  const r = $('#status-r');
  r.textContent = fails ? `${fails} guardrail${fails > 1 ? 's' : ''} failing` : 'All guardrails OK';
  r.dataset.state = fails ? 'bad' : 'ok';
  const chip = $('#mb-scen');
  chip.textContent = `${SCENARIO_LABEL[state.active]} · ${A.payback === null ? 'no payback' : num(A.payback, 1) + ' mo'}`;
  chip.dataset.state = fails ? 'bad' : 'ok';
}

// ---------------------------------------------------------------- theme
function applyTheme(t, rebuild = true) {
  theme = THEMES[t] ? t : DEFAULT_THEME;
  document.documentElement.dataset.theme = theme;
  localStorage.setItem(THEME_KEY, theme);
  applyChartTheme(theme);
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.content = theme === 'retro' ? '#008080' : theme === 'glass-dark' ? '#1c1c2e' : theme === 'glass-siom' ? '#C4161C' : '#dfe7f5';
  const tt = $('#app-title');
  if (tt) tt.textContent = theme === 'retro' ? 'FreshLoop Simulator 97 — Harvest Hearth Foods' : 'FreshLoop — Harvest Hearth Foods';
  document.querySelectorAll('.theme-select').forEach((s) => { s.value = theme; });
  if (rebuild && $('#view')) show(current);
}

// ---------------------------------------------------------------- toolbar actions
const actions = {
  save() {
    const name = prompt('Save scenario as:', 'My scenario ' + new Date().toLocaleDateString());
    if (!name) return;
    const all = loadJSON(STORE + ':slots') || {};
    all[name] = state; localStorage.setItem(STORE + ':slots', JSON.stringify(all));
    toast('Saved "' + name + '" to this browser.');
  },
  open() {
    const all = loadJSON(STORE + ':slots') || {};
    const names = Object.keys(all);
    openDialog('Open saved scenario', names.length ? h('ul', { class: 'slot-list' }, names.map((n) => h('li', {},
      h('button', { class: 'btn', onclick: () => { closeDialog(); replaceState(deepMerge(defaultState(), all[n]), 'Loaded "' + n + '".'); } }, icon('folderOpen'), n),
      h('button', { class: 'btn btn-x', 'aria-label': 'Delete ' + n, onclick: (e) => { delete all[n]; localStorage.setItem(STORE + ':slots', JSON.stringify(all)); e.target.closest('li').remove(); } }, icon('x', { size: 14 }))))) : h('p', {}, 'No saved scenarios yet. Use Save first.'));
  },
  reset() {
    if (!confirm('Reset ALL inputs to the case PDF defaults and team assumptions? (You can undo this.)')) return;
    replaceState(defaultState(), 'Everything reset to PDF defaults. Ctrl+Z to undo.');
  },
  share() {
    const enc = btoa(unescape(encodeURIComponent(JSON.stringify(state))));
    const url = location.origin + location.pathname + '#s=' + enc;
    const fallback = () => openDialog('Share link', h('textarea', { class: 'inp share-txt', readonly: true }, url));
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(() => toast('Share link copied to clipboard.'), fallback); else fallback();
  },
  exportJson() { download('freshloop_inputs.json', JSON.stringify(state, null, 2), 'application/json'); },
  importJson() {
    const inp = h('input', { type: 'file', accept: 'application/json,.json' });
    inp.onchange = async () => {
      try { const s = JSON.parse(await inp.files[0].text()); replaceState(deepMerge(defaultState(), s), 'Inputs imported.'); } catch { toast('That file is not a valid FreshLoop JSON.'); }
    };
    inp.click();
  },
  exportSummary() {
    compute();
    const lines = ['metric,' + SCENARIOS.map((k) => SCENARIO_LABEL[k]).join(',')];
    const row = (n, f) => lines.push(n + ',' + SCENARIOS.map((k) => f(R.scen[k])).join(','));
    row('spend_24m_cr', (x) => x.s.impl.toFixed(2)); row('wastage_cut_pct', (x) => (x.sim.rr.wastagePct * 100).toFixed(2)); row('runrate_cashable_cr', (x) => x.sim.rr.cashable.toFixed(2));
    row('payback_months', (x) => (x.sim.payback ?? '').toString()); row('npv_cr', (x) => x.sim.npv.toFixed(2)); row('net_cash_horizon_cr', (x) => x.sim.net5.toFixed(2)); row('roi_x', (x) => x.sim.roi.toFixed(2));
    download('freshloop_summary.csv', lines.join('\n'), 'text/csv');
  },
  print() { window.print(); },
  undo() { stepHistory(-1); },
  redo() { stepHistory(1); },
};

// ---------------------------------------------------------------- dialogs
function openDialog(title, body) {
  closeDialog();
  const d = h('div', { class: 'modal-back', id: 'modal', onclick: (e) => { if (e.target.id === 'modal') closeDialog(); } },
    h('div', { class: 'window modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'title-bar' }, h('span', { class: 'title-text' }, h('span', { class: 'title-icon' }, icon('window', { size: 15 })), title), h('span', { class: 'title-btns' }, h('button', { class: 'tb-btn', 'aria-label': 'Close', onclick: closeDialog }, icon('x', { size: 12 })))),
      h('div', { class: 'win-body' }, body, h('div', { class: 'btn-row right' }, h('button', { class: 'btn', onclick: closeDialog }, 'OK')))));
  document.body.append(d);
}
function closeDialog() { $('#modal')?.remove(); }

// ---------------------------------------------------------------- command palette (Ctrl/⌘ + K)
function paletteEntries() {
  const out = [];
  VIEWS.forEach((v) => out.push({ kind: 'Go to', label: v.title, icon: v.icon, run: () => show(v.id) }));
  [['Save scenario', 'save', actions.save], ['Open saved scenario', 'folderOpen', actions.open], ['Copy share link', 'link', actions.share], ['Export inputs JSON', 'download', actions.exportJson],
    ['Import inputs JSON', 'upload', actions.importJson], ['Export summary CSV', 'table', actions.exportSummary], ['Undo', 'undo', actions.undo], ['Redo', 'redo', actions.redo],
    ['Pin current as reference', 'pin', () => { show('dash'); ctx.pin(); }], ['Run Monte Carlo', 'shuffle', () => { show('risk'); ctx.runMC(); }], ['Print board report', 'printer', () => { show('report'); ctx.printReport(); }], ['Download Excel model', 'table', () => { const a = document.createElement('a'); a.href = '/HarvestHearth_FreshLoop_Financial_Model.xlsx'; a.download = ''; a.click(); }],
    ['Reset everything to PDF defaults', 'reset', actions.reset]].forEach(([l, i, f]) => out.push({ kind: 'Action', label: l, icon: i, run: f }));
  Object.entries(THEMES).forEach(([k, l]) => out.push({ kind: 'Theme', label: 'Theme: ' + l, icon: 'palette', run: () => applyTheme(k) }));
  SCENARIOS.forEach((k) => out.push({ kind: 'Scenario', label: 'Make ' + SCENARIO_LABEL[k] + ' active', icon: 'scale', run: () => { state.active = k; show(current); } }));
  const walk = (o, pre) => Object.entries(o).forEach(([k, v]) => {
    const p = pre ? pre + '.' + k : k;
    if (typeof v === 'number') out.push({ kind: 'Input', label: labelFor(p), icon: 'edit', path: p, run: () => focusInput(p) });
    else if (v && typeof v === 'object' && !Array.isArray(v)) walk(v, p);
  });
  walk({ case: state.case, glob: state.glob, scen: state.scen, em: state.em, service: state.service, gate: state.gate, risk: state.risk, market: state.market, exp: state.exp }, '');
  return out;
}
function focusInput(path) {
  show(tabFor(path));
  requestAnimationFrame(() => {
    const el = document.getElementById('f-' + path.replace(/\./g, '-'));
    if (!el) { toast('That value is shown on the ' + tabFor(path) + ' tab.'); return; }
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.focus({ preventScroll: true }); el.select?.();
    const box = el.closest('.field') || el.closest('td') || el;
    box.classList.add('flash'); setTimeout(() => box.classList.remove('flash'), 1600);
  });
}
function openPalette() {
  closeDialog();
  const all = paletteEntries();
  let sel = 0, list = [];
  const input = h('input', { class: 'inp pal-input', type: 'search', placeholder: 'Search tabs, actions and every input (try "returns", "discount", "dark")', 'aria-label': 'Search' });
  const ul = h('ul', { class: 'pal-list', role: 'listbox' });
  const render = () => {
    const terms = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    list = all.filter((e) => terms.every((t) => (e.label + ' ' + e.kind).toLowerCase().includes(t))).slice(0, 60);
    sel = Math.min(sel, Math.max(0, list.length - 1));
    ul.innerHTML = '';
    list.forEach((e, i) => ul.append(h('li', { class: 'pal-item' + (i === sel ? ' sel' : ''), role: 'option', 'aria-selected': i === sel ? 'true' : 'false', onclick: () => { closeDialog(); e.run(); }, onmousemove: () => { if (sel !== i) { sel = i; render(); } } },
      h('span', { class: 'pal-ic' }, icon(e.icon)), h('span', { class: 'pal-l' }, e.label), e.path ? h('span', { class: 'pal-v' }, String(+(+getPath(state, e.path)).toFixed(4))) : null, h('span', { class: 'pal-k' }, e.kind))));
    if (!list.length) ul.append(h('li', { class: 'pal-empty' }, 'No matches.'));
    ul.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
  };
  input.addEventListener('input', () => { sel = 0; render(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { sel = Math.min(list.length - 1, sel + 1); render(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); render(); e.preventDefault(); }
    if (e.key === 'Enter' && list[sel]) { const it = list[sel]; closeDialog(); it.run(); }
  });
  const d = h('div', { class: 'modal-back pal-back', id: 'modal', onclick: (e) => { if (e.target.id === 'modal') closeDialog(); } },
    h('div', { class: 'window modal palette', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Search' },
      h('div', { class: 'win-body' }, input, ul, h('div', { class: 'pal-foot' }, '↑↓ move · Enter open · Esc close'))));
  document.body.append(d);
  render();
  input.focus();
}

// ---------------------------------------------------------------- shell
function buildShell() {
  const app = $('#app');
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  const kmod = isMac ? '⌘' : 'Ctrl+';
  const tools = [
    ['undo', 'Undo', actions.undo, 'btn-undo', kmod + 'Z'], ['redo', 'Redo', actions.redo, 'btn-redo', isMac ? '⇧⌘Z' : 'Ctrl+Y'],
    ['save', 'Save', actions.save], ['folderOpen', 'Open', actions.open], ['link', 'Share', actions.share],
    ['download', 'Export', actions.exportJson, null, 'Export inputs as JSON'], ['upload', 'Import', actions.importJson, null, 'Import inputs JSON'], ['table', 'CSV', actions.exportSummary, null, 'Summary CSV'],
    ['printer', 'Print', actions.print], ['reset', 'Reset', actions.reset, null, 'Reset to PDF defaults'],
  ];
  const themeSelect = () => h('select', { class: 'inp theme-select', 'aria-label': 'Theme', onchange: (e) => applyTheme(e.target.value) }, Object.entries(THEMES).map(([k, l]) => h('option', { value: k, selected: k === theme }, l)));
  app.append(
    h('header', { class: 'menubar' },
      h('span', { class: 'mb-app' }, h('img', { class: 'mb-siom', src: '/siom-logo.png', alt: 'SIOM Nashik' }), icon('logo', { size: 15, cls: 'mb-logo' }), h('b', {}, 'FreshLoop'), h('span', { class: 'mb-team' }, 'Team Rangers · Chain Reaction 2026')),
      h('span', { class: 'mb-view', id: 'mb-view' }),
      h('button', { class: 'mb-search', onclick: openPalette, 'aria-label': 'Search' }, icon('search', { size: 13 }), 'Search ', h('kbd', {}, kmod + 'K')),
      h('span', { class: 'mb-right' }, h('span', { class: 'mb-chip', id: 'mb-scen' }), themeSelect(), h('span', { class: 'mb-clock', id: 'mb-clock' }))),
    h('div', { class: 'desktop' },
      h('div', { class: 'window main-window' },
        h('div', { class: 'title-bar big' },
          h('span', { class: 'title-text' }, h('span', { class: 'title-icon' }, icon('logo', { size: 16 })), h('span', { id: 'app-title' }, 'FreshLoop — Harvest Hearth Foods')),
          h('span', { class: 'title-btns' }, h('button', { class: 'tb-btn', 'aria-label': 'Help', onclick: () => show('help') }, '?'))),
        h('div', { class: 'marquee', 'aria-hidden': 'true' }, h('span', {}, 'CHAIN REACTION 2026 · ROUND 2  ///  Cut ₹90 cr wastage without losing the shelf  ///  ₹18 cr budget · 30-month payback · 97% fill rate · −15% emissions intensity by FY29  ///  Every value is live: change it and watch the numbers move')),
        h('div', { class: 'toolbar', role: 'toolbar', 'aria-label': 'File actions' },
          tools.map(([i, l, f, id, tip]) => h('button', { class: 'btn tool', onclick: f, title: tip ? l + ' (' + tip + ')' : l, 'aria-label': l, id }, icon(i, { cls: 'tool-i' }), h('span', { class: 'tool-l' }, l))),
          h('button', { class: 'btn tool tool-search', onclick: openPalette, title: 'Search everything (' + kmod + 'K)', 'aria-label': 'Find' }, icon('search', { cls: 'tool-i' }), h('span', { class: 'tool-l' }, 'Find')),
          h('label', { class: 'theme-wrap' }, h('span', { class: 'tool-l' }, 'Theme '), themeSelect())),
        h('div', { class: 'tabs', role: 'tablist' }, VIEWS.map((v, i) => h('button', { class: 'tab', role: 'tab', 'data-id': v.id, title: v.title + (i < 9 ? ` (Alt+${i + 1})` : ''), onclick: () => show(v.id) }, icon(v.icon, { size: 14 }), v.title))),
        h('label', { class: 'tab-select-wrap' }, 'Go to: ', h('select', { id: 'tab-select', class: 'inp', onchange: (e) => show(e.target.value) }, VIEWS.map((v) => h('option', { value: v.id }, v.title)))),
        h('main', { id: 'view', class: 'view', tabindex: '-1' }),
        h('div', { class: 'status-bar' }, h('span', { id: 'status-l', class: 'sb-cell grow' }), h('span', { id: 'status-r', class: 'sb-cell' }), h('span', { class: 'sb-cell hide-sm', id: 'hits' }))),
      h('p', { class: 'best-viewed' }, h('span', { class: 'retro-only' }, 'Best viewed at 800×600 or higher · '), 'Team Rangers, SIOM Nashik: Girish Pandey (Team Leader) · Souraj Roy · Samriddha Basu · Harvest Hearth Foods is a fictional company · Chain Reaction 2026')),
    h('nav', { class: 'taskbar', 'aria-label': 'Sections' },
      h('button', { class: 'btn start', id: 'start-btn', 'aria-haspopup': 'true', 'aria-expanded': 'false', onclick: toggleStart }, h('span', { class: 'start-logo', 'aria-hidden': 'true' }), h('b', {}, 'Start')),
      h('span', { class: 'task-btn', id: 'task-current' }),
      h('span', { class: 'dock-items' }, VIEWS.map((v) => h('button', { class: 'dock-item', 'data-id': v.id, 'aria-label': v.title, onclick: () => show(v.id) }, icon(v.icon, { size: 20, cls: 'dock-ic' }), h('span', { class: 'dock-tip' }, v.title)))),
      h('span', { class: 'tray' }, h('span', { id: 'clock' }))),
    h('div', { class: 'start-menu window', id: 'start-menu', hidden: true },
      h('div', { class: 'sm-side' }, h('span', {}, 'FreshLoop', h('b', {}, '97'))),
      h('div', { class: 'sm-items' },
        VIEWS.map((v) => h('button', { class: 'sm-item', onclick: () => { toggleStart(); show(v.id); } }, icon(v.icon, { cls: 'sm-ic' }), v.title)),
        h('hr'),
        h('button', { class: 'sm-item', onclick: () => { toggleStart(); applyTheme('glass-siom'); } }, icon('palette', { cls: 'sm-ic' }), 'Switch to SIOM theme'),
        h('button', { class: 'sm-item', onclick: () => { toggleStart(); actions.reset(); } }, icon('reset', { cls: 'sm-ic' }), 'Reset to PDF defaults'))),
  );
  const n = (+localStorage.getItem(STORE + ':hits') || 0) + 1;
  localStorage.setItem(STORE + ':hits', n);
  $('#hits').textContent = 'Visitor #' + String(n).padStart(6, '0');
  const tick = () => {
    const d = new Date();
    $('#clock').textContent = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    $('#mb-clock').textContent = d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }) + '  ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };
  tick(); setInterval(tick, 15000);
  document.addEventListener('keydown', (e) => {
    const mod = e.metaKey || e.ctrlKey;
    const inText = e.target.matches?.('.inp-text, textarea, .pal-input');
    if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); return; }
    if (mod && !inText && e.key.toLowerCase() === 'z') { e.preventDefault(); stepHistory(e.shiftKey ? 1 : -1); return; }
    if (mod && !inText && e.key.toLowerCase() === 'y') { e.preventDefault(); stepHistory(1); return; }
    if (e.altKey && /^[1-9]$/.test(e.key)) { const v = VIEWS[+e.key - 1]; if (v) { e.preventDefault(); show(v.id); } }
    if (e.key === 'Escape') { closeDialog(); if (!$('#start-menu').hidden) toggleStart(); }
  });
  document.addEventListener('click', (e) => { const m = $('#start-menu'); if (!m.hidden && !m.contains(e.target) && !$('#start-btn').contains(e.target)) toggleStart(); });
}
function toggleStart() {
  const m = $('#start-menu'), b = $('#start-btn');
  m.hidden = !m.hidden; b.setAttribute('aria-expanded', String(!m.hidden)); b.classList.toggle('pressed', !m.hidden);
}

buildShell();
applyTheme(theme, false);
show(current);
window.addEventListener('hashchange', () => {
  const id = location.hash.startsWith('#tab=') ? location.hash.slice(5) : null;
  if (id && id !== current && VIEWS.find((v) => v.id === id)) show(id);
});
