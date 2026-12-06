import '@fontsource/vt323';
import '@fontsource/press-start-2p';
import './style.css';
import { defaultState, SCENARIOS, SCENARIO_LABEL } from './defaults.js';
import { budgetTotals, allScenarios, sensitivity, breakEven, emissions, reconciliation, weighted, serviceTradeoff, checkShares, kmRetention } from './model.js';
import { VIEWS } from './views.js';
import { destroyAll } from './charts.js';
import { h, $, cr, pct, num, download, toast } from './ui.js';

const STORE = 'freshloop-sim-97';
let state = loadInitial();
let current = location.hash.startsWith('#tab=') ? location.hash.slice(5) : 'dash';
if (!VIEWS.find((v) => v.id === current)) current = 'dash';
let R = null;

// ---------------------------------------------------------------- state
function deepMerge(base, over) {
  if (Array.isArray(base)) return Array.isArray(over) ? over : base;
  if (typeof base !== 'object' || base === null) return over ?? base;
  const out = { ...base };
  for (const k of Object.keys(over || {})) out[k] = k in base ? deepMerge(base[k], over[k]) : over[k];
  return out;
}
function decodeShare(str) {
  try { return JSON.parse(decodeURIComponent(escape(atob(str)))); } catch { return null; }
}
function loadInitial() {
  const m = location.hash.match(/s=([^&]+)/);
  if (m) {
    const s = decodeShare(m[1]);
    if (s) { history.replaceState(null, '', location.pathname); return deepMerge(defaultState(), s); }
  }
  try { const saved = JSON.parse(localStorage.getItem(STORE + ':auto')); if (saved) return deepMerge(defaultState(), saved); } catch { /* ignore */ }
  return defaultState();
}
let saveTimer;
function autosave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { try { localStorage.setItem(STORE + ':auto', JSON.stringify(state)); } catch { /* quota */ } }, 300);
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
  R = {
    bt, scen, em, service, checks, warnings,
    sens: sensitivity(s), be: breakEven(s, 'Base'), recon: reconciliation(s),
    alt: weighted(s.alt), pilot: weighted(s.pilot), kmRet: kmRetention(s), shareSum: ss,
  };
  return R;
}

// ---------------------------------------------------------------- render
const ctx = {
  get state() { return state; },
  onChange: () => { refresh(); autosave(); },
  rebuild: () => { show(current); autosave(); },
  results: () => R,
  resetSection: (key) => { state[key] = defaultState()[key]; show(current); autosave(); toast('Reset ' + key + ' to defaults.'); },
};

function refresh() {
  compute();
  const v = VIEWS.find((x) => x.id === current);
  v.update(ctx, R);
  updateStatus();
}

function show(id) {
  current = id;
  destroyAll();
  const view = VIEWS.find((v) => v.id === id);
  const host = $('#view');
  host.innerHTML = '';
  host.append(...view.build(ctx));
  document.querySelectorAll('.tab').forEach((t) => t.setAttribute('aria-selected', t.dataset.id === id ? 'true' : 'false'));
  const sel = $('#tab-select'); if (sel) sel.value = id;
  $('#task-current').textContent = view.icon + ' ' + view.title;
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
}

// ---------------------------------------------------------------- toolbar actions
const actions = {
  save() {
    const name = prompt('Save scenario as:', 'My scenario ' + new Date().toLocaleDateString());
    if (!name) return;
    const all = JSON.parse(localStorage.getItem(STORE + ':slots') || '{}');
    all[name] = state; localStorage.setItem(STORE + ':slots', JSON.stringify(all));
    toast('Saved "' + name + '" to this browser.');
  },
  open() {
    const all = JSON.parse(localStorage.getItem(STORE + ':slots') || '{}');
    const names = Object.keys(all);
    openDialog('Open saved scenario', names.length ? h('ul', { class: 'slot-list' }, names.map((n) => h('li', {},
      h('button', { class: 'btn', onclick: () => { state = deepMerge(defaultState(), all[n]); closeDialog(); show(current); autosave(); toast('Loaded "' + n + '".'); } }, '📂 ' + n),
      h('button', { class: 'btn btn-x', 'aria-label': 'Delete ' + n, onclick: (e) => { delete all[n]; localStorage.setItem(STORE + ':slots', JSON.stringify(all)); e.target.closest('li').remove(); } }, '✕')))) : h('p', {}, 'No saved scenarios yet. Use 💾 Save first.'));
  },
  reset() {
    if (!confirm('Reset ALL inputs to the case PDF defaults and team assumptions?')) return;
    state = defaultState(); show(current); autosave(); toast('Everything reset to PDF defaults.');
  },
  share() {
    const enc = btoa(unescape(encodeURIComponent(JSON.stringify(state))));
    const url = location.origin + location.pathname + '#s=' + enc;
    navigator.clipboard?.writeText(url).then(() => toast('Share link copied to clipboard.'), () => openDialog('Share link', h('textarea', { class: 'inp share-txt', readonly: true }, url)));
    if (!navigator.clipboard) openDialog('Share link', h('textarea', { class: 'inp share-txt', readonly: true }, url));
  },
  exportJson() { download('freshloop_inputs.json', JSON.stringify(state, null, 2), 'application/json'); },
  importJson() {
    const inp = h('input', { type: 'file', accept: 'application/json,.json' });
    inp.onchange = async () => {
      try { const s = JSON.parse(await inp.files[0].text()); state = deepMerge(defaultState(), s); show(current); autosave(); toast('Inputs imported.'); } catch { toast('That file is not a valid FreshLoop JSON.'); }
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
};

// ---------------------------------------------------------------- dialogs
function openDialog(title, body) {
  closeDialog();
  const d = h('div', { class: 'modal-back', id: 'modal', onclick: (e) => { if (e.target.id === 'modal') closeDialog(); } },
    h('div', { class: 'window modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'title-bar' }, h('span', { class: 'title-text' }, h('span', { class: 'title-icon' }, '🗔'), title), h('span', { class: 'title-btns' }, h('button', { class: 'tb-btn', 'aria-label': 'Close', onclick: closeDialog }, '×'))),
      h('div', { class: 'win-body' }, body, h('div', { class: 'btn-row right' }, h('button', { class: 'btn', onclick: closeDialog }, 'OK')))));
  document.body.append(d);
}
function closeDialog() { $('#modal')?.remove(); }

// ---------------------------------------------------------------- shell
function buildShell() {
  const app = $('#app');
  const tools = [
    ['💾', 'Save', actions.save], ['📂', 'Open', actions.open], ['🔗', 'Share', actions.share],
    ['⬇', 'Export JSON', actions.exportJson], ['⬆', 'Import JSON', actions.importJson], ['📄', 'Summary CSV', actions.exportSummary],
    ['🖨', 'Print', actions.print], ['↺', 'Reset to PDF', actions.reset],
  ];
  app.append(
    h('div', { class: 'desktop' },
      h('div', { class: 'window main-window' },
        h('div', { class: 'title-bar big' },
          h('span', { class: 'title-text' }, h('span', { class: 'title-icon' }, '🥛'), 'FreshLoop Simulator 97 — Harvest Hearth Foods'),
          h('span', { class: 'title-btns' }, h('button', { class: 'tb-btn', 'aria-label': 'Help', onclick: () => show('help') }, '?'))),
        h('div', { class: 'marquee', 'aria-hidden': 'true' }, h('span', {}, '★ CHAIN REACTION 2026 · ROUND 2 ★ Cut ₹90 cr wastage without losing the shelf ★ ₹18 cr budget · 30-month payback · 97% fill rate · −15% emissions intensity by FY29 ★ Every value is live: change it and watch the numbers move ★')),
        h('div', { class: 'toolbar', role: 'toolbar', 'aria-label': 'File actions' }, tools.map(([i, l, f]) => h('button', { class: 'btn tool', onclick: f, title: l }, h('span', { 'aria-hidden': 'true' }, i), h('span', { class: 'tool-l' }, l)))),
        h('div', { class: 'tabs', role: 'tablist' }, VIEWS.map((v, i) => h('button', { class: 'tab', role: 'tab', 'data-id': v.id, title: `${v.title} (Alt+${i + 1})`, onclick: () => show(v.id) }, h('span', { 'aria-hidden': 'true' }, v.icon), ' ', v.title))),
        h('label', { class: 'tab-select-wrap' }, 'Go to: ', h('select', { id: 'tab-select', class: 'inp', onchange: (e) => show(e.target.value) }, VIEWS.map((v) => h('option', { value: v.id }, v.icon + ' ' + v.title)))),
        h('main', { id: 'view', class: 'view', tabindex: '-1' }),
        h('div', { class: 'status-bar' }, h('span', { id: 'status-l', class: 'sb-cell grow' }), h('span', { id: 'status-r', class: 'sb-cell' }), h('span', { class: 'sb-cell hide-sm', id: 'hits' }))),
      h('p', { class: 'best-viewed' }, 'Best viewed at 800×600 or higher · Made with ♥ and 256 colours · Harvest Hearth Foods is a fictional company')),
    h('div', { class: 'taskbar' },
      h('button', { class: 'btn start', id: 'start-btn', 'aria-haspopup': 'true', 'aria-expanded': 'false', onclick: toggleStart }, h('span', { class: 'start-logo', 'aria-hidden': 'true' }, '◆'), h('b', {}, 'Start')),
      h('span', { class: 'task-btn', id: 'task-current' }),
      h('span', { class: 'tray' }, h('span', { 'aria-hidden': 'true' }, '🔊'), h('span', { id: 'clock' }))),
    h('div', { class: 'start-menu window', id: 'start-menu', hidden: true },
      h('div', { class: 'sm-side' }, h('span', {}, 'FreshLoop', h('b', {}, '97'))),
      h('div', { class: 'sm-items' },
        VIEWS.map((v) => h('button', { class: 'sm-item', onclick: () => { toggleStart(); show(v.id); } }, h('span', { class: 'sm-ic' }, v.icon), v.title)),
        h('hr'),
        h('button', { class: 'sm-item', onclick: () => { toggleStart(); actions.reset(); } }, h('span', { class: 'sm-ic' }, '↺'), 'Reset to PDF defaults'))),
  );
  // visitor counter (per browser) for the authentic 90s feel
  const n = (+localStorage.getItem(STORE + ':hits') || 0) + 1;
  localStorage.setItem(STORE + ':hits', n);
  $('#hits').textContent = 'Visitor #' + String(n).padStart(6, '0');
  const tick = () => { $('#clock').textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); };
  tick(); setInterval(tick, 15000);
  document.addEventListener('keydown', (e) => {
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
show(current);
window.addEventListener('hashchange', () => {
  const id = location.hash.startsWith('#tab=') ? location.hash.slice(5) : null;
  if (id && id !== current && VIEWS.find((v) => v.id === id)) show(id);
});
