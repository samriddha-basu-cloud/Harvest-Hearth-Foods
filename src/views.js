import { icon } from './icons.js';
import { h, win, field, table, lcd, setText, num, cr, pct, mo, int, getPath, setPath, badge, download } from './ui.js';
import { chart, PAL, SC_COLOR, gridOpts, arcBorder } from './charts.js';
import { SCENARIOS, SCENARIO_LABEL, labelFor, defaultState } from './defaults.js';
import { simulate, resolveScenario, runRate, goalSeek, GOAL_LEVERS, monteCarlo, diffState } from './model.js';

// ---------------------------------------------------------------- helpers
const led = (ok) => h('span', { class: 'led ' + (ok ? 'led-on' : 'led-off'), 'aria-label': ok ? 'pass' : 'fail' });
const grid = (cls, ...kids) => h('div', { class: 'grid ' + cls }, ...kids);
const canvasBox = (id, hgt = 280, label = '') => h('div', { class: 'chart-box', style: { height: hgt + 'px' } }, h('canvas', { id, role: 'img', 'aria-label': label }));
const p = (...k) => h('p', {}, ...k);
const narrow = () => window.innerWidth < 700;
// Waterfall/bridge options that flip to horizontal bars on small screens
function bridgeOpts(valueTitle, fmt, extra = {}) {
  const n = narrow();
  const valAxis = gridOpts({ beginAtZero: true, title: { display: true, text: valueTitle }, ...(extra.val || {}) });
  const catAxis = gridOpts({ ticks: { autoSkip: false, ...(n ? {} : { maxRotation: 50, minRotation: 0 }) } });
  return {
    indexAxis: n ? 'y' : 'x',
    plugins: { legend: { display: false }, barLabels: { show: true, fmt }, ...(extra.plugins || {}) },
    scales: n ? { x: valAxis, y: catAxis } : { x: catAxis, y: valAxis },
  };
}

function cellInput(state, path, unit, onChange, opts = {}) {
  const raw = getPath(state, path);
  const view = unit === 'pct' ? +(raw * 100).toFixed(4) : raw;
  const i = h('input', { type: 'number', id: 'f-' + path.replace(/\./g, '-'), class: 'inp inp-cell', value: view, step: opts.step ?? (unit === 'pct' ? 0.5 : unit === 'int' ? 1 : 0.05), min: opts.min ?? 0, max: opts.max, 'aria-label': opts.label || path, disabled: opts.disabled });
  const commit = () => {
    const x = parseFloat(i.value);
    if (!isFinite(x)) return;
    setPath(state, path, unit === 'pct' ? x / 100 : x);
    onChange(path);
  };
  i.addEventListener('input', commit);
  return h('span', { class: 'cell-wrap' }, i, unit === 'pct' ? h('span', { class: 'f-unit' }, '%') : null);
}

function scenarioPicker(ctx) {
  return h('div', { class: 'radio-row', role: 'radiogroup', 'aria-label': 'Active scenario' },
    h('span', { class: 'rr-label' }, 'Active scenario:'),
    SCENARIOS.map((k) => h('label', { class: 'radio' },
      h('input', { type: 'radio', name: 'scen-' + Math.random().toString(36).slice(2, 7), value: k, checked: ctx.state.active === k, onchange: () => { ctx.state.active = k; ctx.rebuild(); } }),
      h('span', { class: 'swatch', style: { background: SC_COLOR[k] } }), SCENARIO_LABEL[k])));
}

const levers = [
  ['rR', 'Returns wastage reduction', 'pct', 0, 60],
  ['rO', 'Overproduction reduction', 'pct', 0, 70],
  ['rD', 'DC ageing / expiry reduction', 'pct', 0, 80],
  ['rT', 'Transit / cold-chain reduction', 'pct', 0, 60],
  ['km', 'Outbound km reduction', 'pct', 0, 20],
  ['trip', 'Trip reduction (consolidation)', 'pct', 0, 20],
  ['lag', 'Adoption delay', 'mo', 0, 24],
];

// =====================================================================
export const VIEWS = [];

// ---------------------------------------------------------------- DASHBOARD
VIEWS.push({
  id: 'dash', title: 'Dashboard', icon: 'dashboard',
  build(ctx) {
    const s = ctx.state, a = s.active;
    return [
      win('Board summary: FreshLoop investment case', { icon: 'chart', help: 'Live results for the active scenario. Every number recalculates as you change any input on any tab. PDF case values are the defaults; anything marked ASSUMPTION is ours to challenge.' },
        scenarioPicker(ctx),
        grid('lcd-grid',
          lcd('PAYBACK', 'k-pay', 'guardrail ≤ ' + s.case.paybackLimit + ' mo'),
          lcd('NPV 5-YR', 'k-npv', '@ discount rate'),
          lcd('RUN-RATE / YR', 'k-rr', 'cashable benefit'),
          lcd('5-YR NET CASH', 'k-net5', 'after all costs'),
          lcd('ROI', 'k-roi', '5-yr net ÷ spend'),
          lcd('PEAK EXPOSURE', 'k-peak', ''),
          lcd('WASTAGE CUT', 'k-wcut', ''),
          lcd('CO2 INTENSITY', 'k-em', 'vs FY26 baseline'))),
      grid('two',
        win('Cumulative net cash: all scenarios (₹ cr)', { icon: 'cash', help: 'Benefits minus every programme and run cost, month by month. Where a line crosses zero is the payback month. The dashed red line is the payback guardrail. Pin a reference to compare your edits against a saved version.' },
          canvasBox('c-dash-cum', 300, 'Cumulative cash chart'),
          h('div', { class: 'btn-row' },
            h('button', { class: 'btn', onclick: () => ctx.pin() }, 'Pin current as reference'),
            ctx.ref ? h('button', { class: 'btn', onclick: () => ctx.unpin() }, 'Unpin') : null,
            h('span', { class: 'muted', id: 'dash-ref' }))),
        win('Guardrail check', { icon: 'flag' }, h('ul', { class: 'checks', id: 'dash-checks' }), h('div', { id: 'dash-warn', class: 'warn-box' }),
          h('div', { class: 'changes-line' }, h('span', { id: 'dash-changes' }), ' ', h('button', { class: 'btn btn-sm', onclick: () => ctx.go('report') }, 'View change log →')))),
      grid('two',
        win('Quick tune: ' + SCENARIO_LABEL[a] + ' scenario', { icon: 'sliders', help: 'The most powerful levers for the active scenario. The full set lives under Assumptions.' },
          ...levers.map(([k, l, u, mn, mx]) => field(s, `scen.${a}.${k}`, { label: l, unit: u, min: mn, max: mx, slider: true }, ctx.onChange)),
          field(s, 'glob.vc', { label: 'Variable-cost share of wastage value', unit: 'pct', min: 40, max: 95, slider: true, note: 'Converts avoided waste (sales value) to cash saved.' }, ctx.onChange)),
        win('Scenario comparison', { icon: 'scale' }, h('div', { id: 'dash-compare' }))),
    ];
  },
  update(ctx, R) {
    const s = ctx.state, A = R.scen[s.active].sim, lim = s.case.paybackLimit;
    setText('k-pay', A.payback === null ? 'never' : num(A.payback, 1) + ' mo', A.payback !== null && A.payback <= lim ? 'ok' : 'bad');
    setText('k-npv', cr(A.npv), A.npv >= 0 ? 'ok' : 'bad');
    setText('k-rr', cr(A.rr.cashable));
    setText('k-net5', cr(A.net5), A.net5 >= 0 ? 'ok' : 'bad');
    setText('k-roi', num(A.roi, 2) + '×', A.roi >= 1 ? 'ok' : 'bad');
    setText('k-peak', cr(A.peak)); setText('k-peak-sub', A.peakM ? 'at month ' + A.peakM : '');
    setText('k-wcut', pct(A.rr.wastagePct)); setText('k-wcut-sub', pct(s.case.wastage / s.case.revenue) + ' → ' + pct(A.rr.newWastageRate) + ' of revenue');
    setText('k-em', '-' + pct(R.em.reduction), R.em.met ? 'ok' : 'bad'); setText('k-em-sub', 'target -' + pct(s.case.emTarget, 0) + ' by FY29');
    const N = s.glob.months;
    chart('c-dash-cum', {
      type: 'line',
      data: {
        labels: Array.from({ length: N }, (_, i) => i + 1),
        datasets: [...SCENARIOS.map((k) => ({ label: SCENARIO_LABEL[k], data: R.scen[k].sim.cum, borderColor: SC_COLOR[k], backgroundColor: SC_COLOR[k], borderWidth: k === s.active ? 4 : 2, pointRadius: 0, tension: 0.15 })),
          ...(ctx.ref ? [{ label: 'Reference: ' + ctx.ref.label, data: ctx.ref.cum.slice(0, N), borderColor: PAL.grey, backgroundColor: PAL.grey, borderDash: [6, 4], borderWidth: 2, pointRadius: 0 }] : [])],
      },
      options: {
        interaction: { mode: 'index', intersect: false },
        scales: { x: gridOpts({ title: { display: true, text: 'Month from approval' }, ticks: { maxTicksLimit: 12 } }), y: gridOpts({ title: { display: true, text: '₹ cr' } }) },
        plugins: { guides: { lines: [{ axis: 'x', value: lim - 1, label: lim + '-mo guardrail' }, { axis: 'y', value: 0, color: PAL.black, dash: [2, 2] }] }, tooltip: { callbacks: { title: (i) => 'Month ' + i[0].label, label: (i) => i.dataset.label + ': ' + cr(i.raw, 2) } } },
      },
    });
    const ul = document.getElementById('dash-checks'); ul.innerHTML = '';
    R.checks.forEach((c) => ul.append(h('li', {}, led(c.ok), h('b', {}, c.label), h('span', { class: 'muted' }, ' ' + c.detail))));
    const wb = document.getElementById('dash-warn'); wb.innerHTML = '';
    if (R.warnings.length) wb.append(h('b', {}, 'Input warnings'), h('ul', {}, R.warnings.map((w) => h('li', {}, w))));
    const cmp = document.getElementById('dash-compare'); cmp.innerHTML = '';
    const rows = [
      ['24-month spend', (k) => cr(R.scen[k].s.impl, 2)],
      ['Wastage cut', (k) => pct(R.scen[k].sim.rr.wastagePct)],
      ['Run-rate cashable / yr', (k) => cr(R.scen[k].sim.rr.cashable)],
      ['Steady-state net / yr', (k) => cr(R.scen[k].sim.rr.net)],
      ['Benefits in months 1-24', (k) => cr(R.scen[k].sim.ben24)],
      ['Cumulative cash @ m24', (k) => cr(R.scen[k].sim.cum24)],
      ['Payback', (k) => mo(R.scen[k].sim.payback)],
      ['NPV (5-yr)', (k) => cr(R.scen[k].sim.npv)],
      ['ROI (5-yr)', (k) => num(R.scen[k].sim.roi, 2) + '×'],
      ['Meets payback guardrail', (k) => { const pb = R.scen[k].sim.payback; return pb !== null && pb <= lim ? 'YES' : 'NO'; }],
    ];
    const ref = ctx.ref;
    const refCol = ref ? [cr(ref.k.impl, 2), pct(ref.k.cut), cr(ref.k.rr), cr(ref.k.net), cr(ref.k.ben24), cr(ref.k.cum24), mo(ref.k.payback), cr(ref.k.npv), num(ref.k.roi, 2) + '×', ref.k.payback !== null && ref.k.payback <= lim ? 'YES' : 'NO'] : null;
    cmp.append(table(['Metric', ...SCENARIOS.map((k) => SCENARIO_LABEL[k]), ...(ref ? ['Reference'] : [])], rows.map(([l, f], i) => [l, ...SCENARIOS.map(f), ...(ref ? [refCol[i]] : [])]), { cls: 'tbl-num' }));
    if (ref) {
      const dPay = A.payback !== null && ref.k.payback !== null ? A.payback - ref.k.payback : null;
      setText('dash-ref', `${SCENARIO_LABEL[s.active]} vs reference: payback ${dPay === null ? 'n/a' : (dPay > 0 ? '+' : '') + num(dPay, 1) + ' mo'}, NPV ${(A.npv - ref.k.npv >= 0 ? '+' : '') + cr(A.npv - ref.k.npv)}`);
    }
    const nCh = diffState(s, defaultState()).length;
    setText('dash-changes', nCh ? `${nCh} input${nCh > 1 ? 's' : ''} changed from the PDF / default values.` : 'All inputs are at the PDF / default values.');
  },
});

// ---------------------------------------------------------------- CASE DATA
VIEWS.push({
  id: 'case', title: 'Case Data', icon: 'folder',
  build(ctx) {
    const s = ctx.state, f = (k, l, u, o = {}) => field(s, 'case.' + k, { label: l, unit: u, src: 'pdf', min: 0, max: 1e7, ...o }, ctx.onChange);
    return [
      win('Case facts: Harvest Hearth Foods (from the PDF)', { icon: 'folder', help: 'All values default to the case PDF. Change any of them to stress-test the plan; every tab recalculates.' },
        p('NCR-based fresh-food company: curd and buttermilk, paneer and cheese, ready-to-cook, bakery. Shelf life 5–45 days. Network: ', h('b', { id: 'case-net' }), '.'),
        h('button', { class: 'btn', onclick: () => { ctx.resetSection('case'); } }, 'Reset case data to PDF')),
      grid('two',
        win('Financials and wastage', { icon: 'wallet' },
          f('revenue', 'FY26 revenue', 'cr', { step: 10 }),
          f('wastage', 'Annual wastage (Finance basis)', 'cr', { step: 1 }),
          f('opsWastagePct', 'Wastage reported by Operations', 'pct', { max: 20 }),
          h('div', { class: 'sub-h' }, 'Where wastage originates (Exhibit 3)'),
          f('shareReturns', 'Distributor / retailer returns', 'pct', { slider: true, max: 100 }),
          f('shareOverprod', 'Overproduction at plants', 'pct', { slider: true, max: 100 }),
          f('shareDC', 'Ageing / expiry inside DCs', 'pct', { slider: true, max: 100 }),
          f('shareTransit', 'Transit damage / cold-chain breaches', 'pct', { slider: true, max: 100 }),
          h('div', { id: 'share-sum', class: 'calc-line' })),
        win('Wastage by source (₹ cr)', { icon: 'pie' }, canvasBox('c-case-src', 300, 'Wastage by source'))),
      grid('two',
        win('Category revenue and wastage (Exhibit 2)', { icon: 'package' },
          grid('pair', f('catCurdRev', 'Curd & buttermilk revenue', 'cr', { step: 1 }), f('catCurdW', 'Curd & buttermilk wastage', 'cr', { step: 0.5 })),
          grid('pair', f('catPaneerRev', 'Paneer & cheese revenue', 'cr', { step: 1 }), f('catPaneerW', 'Paneer & cheese wastage', 'cr', { step: 0.5 })),
          grid('pair', f('catRTCRev', 'Ready-to-cook revenue', 'cr', { step: 1 }), f('catRTCW', 'Ready-to-cook wastage', 'cr', { step: 0.5 })),
          grid('pair', f('catBakeryRev', 'Bakery revenue', 'cr', { step: 1 }), f('catBakeryW', 'Bakery wastage', 'cr', { step: 0.5 }))),
        win('Wastage rate by category', { icon: 'chart' }, canvasBox('c-case-cat', 300, 'Wastage rate by category'))),
      grid('two',
        win('Channels (Exhibit 1)', { icon: 'layers' },
          f('chGT', 'General trade (credit, returns guarantee)', 'cr', { step: 1 }),
          f('chMT', 'Modern trade (97% fill rate, penalties)', 'cr', { step: 1 }),
          f('chQC', 'Quick commerce (daily, ~3× in 2 yrs)', 'cr', { step: 1 }),
          f('chHoReCa', 'Institutional / HoReCa (contract)', 'cr', { step: 1 }),
          f('fillReq', 'Required MT + QC fill rate', 'pct', { max: 100 })),
        win('Revenue by channel', { icon: 'pie' }, canvasBox('c-case-ch', 280, 'Revenue by channel'))),
      grid('two',
        win('Logistics and emissions (Exhibit 4)', { icon: 'truck' },
          f('trips', 'Outbound trips per day', 'int', { step: 10 }),
          f('tplShare', 'Trips on third-party fleets', 'pct', { slider: true, max: 100 }),
          f('emptyReturn', 'Empty return trips', 'pct', { max: 100 }),
          f('emLogistics', 'Outbound logistics emissions (tCO₂e/yr)', 'int', { step: 500 }),
          f('emPlant', 'Plant emissions, Scope 1+2 (tCO₂e/yr)', 'int', { step: 500 }),
          f('evVans', 'Electric vans in NCR trial', 'int')),
        win('Guardrails and data gaps', { icon: 'gate' },
          f('budgetCap', 'Investment ceiling (24 months, capex + opex)', 'cr', { step: 0.5 }),
          f('paybackLimit', 'Maximum payback', 'mo', { max: 60 }),
          f('emTarget', 'Emissions-intensity reduction target (FY29)', 'pct', { max: 50 }),
          f('retailerData', 'Outlets with retailer-level data', 'pct', { max: 100 }),
          f('paperDist', 'Distributors on paper / basic software', 'pct', { max: 100 }),
          f('loggers', 'Vehicles with temperature loggers', 'int'),
          h('div', { class: 'sub-h' }, 'Pilot evidence'),
          f('forecastErr', 'Forecast error before pilot', 'pct', { max: 100 }),
          f('pilotErr', 'Forecast error after Jaipur pilot', 'pct', { max: 100 }),
          f('overrideRate', 'Planner override rate in pilot', 'pct', { max: 100 }),
          f('pilotKm', 'Km saved in Ghaziabad route pilot', 'pct', { max: 30 }))),
    ];
  },
  update(ctx, R) {
    const c = ctx.state.case;
    setText('case-net', `${c.plants} plants, ${c.dcs} DCs, ~${int(c.distributors)} distributors, ~${int(c.outlets)} outlets, ~${int(c.farmers)} farmers via ${c.vcc} collection centres`);
    const ss = R.shareSum;
    const el = document.getElementById('share-sum');
    el.textContent = 'Shares add up to ' + pct(ss) + (Math.abs(ss - 1) > 0.001 ? ', which should be 100%' : ' (OK)');
    el.dataset.state = Math.abs(ss - 1) > 0.001 ? 'bad' : 'ok';
    const src = ['Returns', 'Overproduction', 'DC expiry', 'Transit'];
    const vals = [c.shareReturns, c.shareOverprod, c.shareDC, c.shareTransit].map((x) => x * c.wastage);
    chart('c-case-src', { type: 'bar', data: { labels: src, datasets: [{ data: vals, backgroundColor: [PAL.navy, PAL.teal, PAL.olive, PAL.maroon] }] }, options: { plugins: { legend: { display: false }, barLabels: { show: true, fmt: (v) => num(v, 1) } }, scales: { y: gridOpts({ beginAtZero: true, title: { display: true, text: '₹ cr' } }), x: gridOpts() } } });
    const cats = [['Curd', c.catCurdRev, c.catCurdW], ['Paneer', c.catPaneerRev, c.catPaneerW], ['RTC', c.catRTCRev, c.catRTCW], ['Bakery', c.catBakeryRev, c.catBakeryW]];
    chart('c-case-cat', { type: 'bar', data: { labels: cats.map((x) => x[0]), datasets: [{ label: 'Wastage % of revenue', data: cats.map((x) => (x[1] ? (x[2] / x[1]) * 100 : 0)), backgroundColor: PAL.teal }] }, options: { plugins: { legend: { display: false }, barLabels: { show: true, fmt: (v) => num(v, 1) + '%' } }, scales: { y: gridOpts({ beginAtZero: true, title: { display: true, text: '% of category revenue' } }), x: gridOpts() } } });
    chart('c-case-ch', { type: 'doughnut', data: { labels: ['General trade', 'Modern trade', 'Quick commerce', 'HoReCa'], datasets: [{ data: [c.chGT, c.chMT, c.chQC, c.chHoReCa], backgroundColor: [PAL.navy, PAL.teal, PAL.purple, PAL.olive], borderColor: arcBorder() }] }, options: { plugins: { legend: { position: 'right' }, tooltip: { callbacks: { label: (i) => i.label + ': ' + cr(i.raw, 0) } } } } });
  },
});

// ---------------------------------------------------------------- ASSUMPTIONS
VIEWS.push({
  id: 'asm', title: 'Assumptions', icon: 'sliders',
  build(ctx) {
    const s = ctx.state, g = (k, l, u, o = {}) => field(s, 'glob.' + k, { label: l, unit: u, ...o }, ctx.onChange);
    const sc = (k) => s.scen[k];
    const leverRows = levers.map(([k, l, u, mn, mx]) => [l, ...SCENARIOS.map((x) => cellInput(s, `scen.${x}.${k}`, u === 'mo' ? 'int' : u, ctx.onChange, { label: l + ' ' + x, min: mn, max: mx }))]);
    const linkCell = (x, key, label) => {
      const linked = sc(x)[key + 'Linked'];
      const cb = h('input', { type: 'checkbox', checked: linked, 'aria-label': 'Link ' + label + ' to budget' , onchange: (e) => { s.scen[x][key + 'Linked'] = e.target.checked; ctx.rebuild(); } });
      return h('span', { class: 'link-cell' }, cellInput(s, `scen.${x}.${key}`, 'num', ctx.onChange, { disabled: linked, label: label + ' ' + x, step: 0.1 }), h('label', { class: 'mini' }, cb, 'link'));
    };
    leverRows.push(['24-month spend (₹ cr)', ...SCENARIOS.map((x) => linkCell(x, 'impl', 'spend'))]);
    leverRows.push(['Run cost / yr after m24 (₹ cr)', ...SCENARIOS.map((x) => linkCell(x, 'run', 'run cost'))]);
    return [
      win('Scenario levers (run-rate effect at full adoption)', { icon: 'sliders', help: '"link" ties spend and run cost to the Budget tab. Untick it to type your own figure (the Conservative case assumes the full ceiling is spent).' },
        table(['Lever', ...SCENARIOS.map((k) => SCENARIO_LABEL[k])], leverRows, { cls: 'tbl-inputs' }),
        h('div', { class: 'btn-row' },
          h('button', { class: 'btn', onclick: () => ctx.resetSection('scen') }, 'Reset scenarios'),
          h('button', { class: 'btn', onclick: () => { s.scen.Base = { ...s.scen.Base, ...pick(s.scen[s.active]) }; ctx.rebuild(); } }, 'Copy active → Base'))),
      grid('two',
        win('Cash conversion and gain-shares', { icon: 'wallet' },
          g('vc', 'Variable-cost share of wastage value', 'pct', { slider: true, min: 40, max: 95, note: 'The ₹90 cr is treated as sales value. Product not made saves cost, not revenue.' }),
          g('gs', 'Distributor freshness bonus (share of returns saving)', 'pct', { slider: true, max: 60 }),
          g('logPct', 'Outbound logistics spend, % of revenue', 'pct', { slider: true, min: 1, max: 15, note: h('span', { id: 'asm-log' }) }),
          g('varShare', 'Km-variable share of logistics spend', 'pct', { slider: true, max: 100 }),
          g('partnerShare', 'Fleet partner share of km savings (3PL)', 'pct', { slider: true, max: 100, note: h('span', { id: 'asm-ret' }) }),
          g('tripRet', 'Company retention of trip-consolidation savings', 'pct', { slider: true, max: 100 }),
          g('disc', 'Discount rate (annual)', 'pct', { slider: true, max: 25 }),
          g('months', 'Model horizon', 'mo', { min: 36, max: 120, step: 12 })),
        win('Rollout timing', { icon: 'clock', help: 'Benefits ramp linearly from go-live to full effect. Wave 1 (NCR) carries the coverage share; wave 2 the rest. DC-ageing quick win: FEFO day-labels in all DCs from the start month.' },
          g('cov1', 'Wave 1 (NCR) share of volume', 'pct', { slider: true, max: 100 }),
          grid('pair', g('w1s', 'Wave 1 go-live', 'mo', { max: 60 }), g('w1f', 'Wave 1 full effect', 'mo', { max: 60 })),
          grid('pair', g('w2s', 'Wave 2 go-live', 'mo', { max: 60 }), g('w2f', 'Wave 2 full effect', 'mo', { max: 60 })),
          grid('pair', g('l1s', 'Logistics W1 go-live', 'mo', { max: 60 }), g('l1f', 'Logistics W1 full', 'mo', { max: 60 })),
          grid('pair', g('l2s', 'Logistics W2 go-live', 'mo', { max: 60 }), g('l2f', 'Logistics W2 full', 'mo', { max: 60 })),
          grid('pair', g('qw', 'Quick win share of DC benefit', 'pct', { max: 100 }), g('qws', 'Quick win start', 'mo', { max: 24 })),
          h('div', { id: 'gantt', class: 'gantt' }))),
    ];
  },
  update(ctx, R) {
    const s = ctx.state;
    setText('asm-log', '= ' + cr(s.case.revenue * s.glob.logPct, 1) + ' a year (not in the case).');
    setText('asm-ret', 'Company keeps ' + pct(R.kmRet) + ' of km savings (own fleet 100% + 3PL share).');
    const g = s.glob, lag = s.scen[s.active].lag || 0, G = document.getElementById('gantt');
    const M = 24;
    const bars = [
      ['Quick win: FEFO day-labels', g.qws + lag, M, PAL.olive],
      ['Wave 1 NCR (wastage)', g.w1s + lag, g.w1f + lag, PAL.navy],
      ['Wave 2 Jaipur + Ludhiana', g.w2s + lag, g.w2f + lag, PAL.teal],
      ['Logistics W1', g.l1s + lag, g.l1f + lag, PAL.purple],
      ['Logistics W2', g.l2s + lag, g.l2f + lag, PAL.maroon],
    ];
    G.innerHTML = '';
    G.append(h('div', { class: 'g-head' }, h('span', {}, 'Months 1–24 (' + SCENARIO_LABEL[s.active] + ', delay ' + lag + ')'), h('span', { class: 'g-gate' }, 'Dashed line: month-9 gate')));
    bars.forEach(([l, a, b, c]) => {
      const left = ((Math.max(1, a) - 1) / M) * 100, width = Math.max(2, ((Math.min(M, b) - Math.max(1, a) + 1) / M) * 100);
      G.append(h('div', { class: 'g-row' }, h('span', { class: 'g-lab' }, l), h('span', { class: 'g-track' }, a <= M ? h('span', { class: 'g-bar', style: { left: left + '%', width: Math.min(width, 100 - left) + '%', background: c }, title: `m${a} → full m${b}` }) : h('span', { class: 'muted' }, ' after m24'), h('span', { class: 'g-gate-line', style: { left: (8 / M) * 100 + '%' } }))));
    });
  },
});
const pick = (o) => ({ rR: o.rR, rO: o.rO, rD: o.rD, rT: o.rT, km: o.km, trip: o.trip, lag: o.lag });

// ---------------------------------------------------------------- BUDGET
VIEWS.push({
  id: 'budget', title: 'Budget', icon: 'wallet',
  build(ctx) {
    const s = ctx.state;
    const rows = s.budget.map((b, i) => {
      const name = h('input', { class: 'inp inp-text', value: b.name, 'aria-label': 'Budget line name', oninput: (e) => { b.name = e.target.value; ctx.onChange('budget'); } });
      const nat = h('select', { class: 'inp', 'aria-label': 'Nature', onchange: (e) => { b.nature = e.target.value; ctx.onChange('budget'); } }, ['One-time', 'Recurring', 'Mixed', 'Reserve'].map((n) => h('option', { selected: b.nature === n }, n)));
      return [name, cellInput(s, `budget.${i}.y1`, 'num', ctx.onChange, { step: 0.05, label: 'Months 1-12' }), cellInput(s, `budget.${i}.y2`, 'num', ctx.onChange, { step: 0.05, label: 'Months 13-24' }), h('span', { id: 'bt-' + i, class: 'num-out' }), nat,
        h('button', { class: 'btn btn-x', title: 'Delete line', 'aria-label': 'Delete line', onclick: () => { s.budget.splice(i, 1); ctx.rebuild(); } }, icon('x', { size: 14 }))];
    });
    const runRows = s.runCost.map((r, i) => [h('input', { class: 'inp inp-text', value: r.name, 'aria-label': 'Run cost name', oninput: (e) => { r.name = e.target.value; } }), cellInput(s, `runCost.${i}.v`, 'num', ctx.onChange, { step: 0.05 }),
      h('button', { class: 'btn btn-x', 'aria-label': 'Delete', onclick: () => { s.runCost.splice(i, 1); ctx.rebuild(); } }, icon('x', { size: 14 }))]);
    return [
      win('24-month investment allocation (₹ cr)', { icon: 'wallet', help: 'Edit, add or delete lines. Base and Optimistic spend are linked to this total unless you unlink them under Assumptions. All costs are planning assumptions pending vendor quotes.' },
        h('div', { id: 'bud-status', class: 'status-strip' }),
        table(['Component', 'M1–12', 'M13–24', 'Total', 'Nature', ''], rows, { cls: 'tbl-inputs tbl-budget', foot: ['TOTAL', h('b', { id: 'bud-y1' }), h('b', { id: 'bud-y2' }), h('b', { id: 'bud-tot' }), h('span', { id: 'bud-res' }), ''] }),
        h('div', { class: 'btn-row' },
          h('button', { class: 'btn', onclick: () => { s.budget.push({ name: 'New line', y1: 0, y2: 0, nature: 'One-time' }); ctx.rebuild(); } }, '+ Add line'),
          h('button', { class: 'btn', onclick: () => ctx.resetSection('budget') }, 'Reset budget'))),
      grid('two',
        win('Spend by nature', { icon: 'pie' }, canvasBox('c-bud-nat', 260, 'Spend by nature')),
        win('Run cost per year after month 24 (₹ cr)', { icon: 'calendar' },
          table(['Item', '₹ cr / yr', ''], runRows, { cls: 'tbl-inputs', foot: ['TOTAL', h('b', { id: 'run-tot' }), ''] }),
          h('button', { class: 'btn', onclick: () => { s.runCost.push({ name: 'New item', v: 0 }); ctx.rebuild(); } }, '+ Add item'))),
    ];
  },
  update(ctx, R) {
    const s = ctx.state, bt = R.bt;
    s.budget.forEach((b, i) => setText('bt-' + i, num((+b.y1 || 0) + (+b.y2 || 0), 2)));
    setText('bud-y1', num(bt.y1, 2)); setText('bud-y2', num(bt.y2, 2)); setText('bud-tot', num(bt.total, 2));
    setText('bud-res', 'reserve ' + num(bt.reserve, 2), bt.reserve >= 0 ? 'ok' : 'bad');
    setText('run-tot', num(bt.run, 2));
    const st = document.getElementById('bud-status'); st.innerHTML = '';
    st.append(led(bt.total <= s.case.budgetCap + 1e-9), ` Committed ${cr(bt.total, 2)} of the ${cr(s.case.budgetCap, 1)} ceiling — ${bt.total <= s.case.budgetCap + 1e-9 ? 'within budget' : 'OVER BUDGET by ' + cr(-bt.reserve, 2)}. Tranche 1 (months 1–12): ${cr(bt.y1, 2)}; tranche 2 (on month-9 evidence): ${cr(bt.y2, 2)}.`);
    const nat = Object.entries(bt.byNature);
    chart('c-bud-nat', { type: 'doughnut', data: { labels: nat.map((x) => x[0]), datasets: [{ data: nat.map((x) => x[1]), backgroundColor: [PAL.navy, PAL.teal, PAL.olive, PAL.maroon, PAL.purple], borderColor: arcBorder() }] }, options: { plugins: { legend: { position: 'right' }, tooltip: { callbacks: { label: (i) => i.label + ': ' + cr(i.raw, 2) } } } } });
  },
});

// ---------------------------------------------------------------- CASH FLOW
VIEWS.push({
  id: 'cash', title: 'Cash Flow', icon: 'cash',
  build(ctx) {
    return [
      win('Cash flow engine', { icon: 'cash', help: 'Monthly benefit = run-rate × realisation ÷ 12. Payback = first month cumulative net cash ≥ 0, interpolated. NPV discounts monthly net cash at (1+r)^(m/12), no terminal value.' }, scenarioPicker(ctx)),
      grid('two',
        win('From wastage to cash: run-rate bridge (₹ cr / yr)', { icon: 'bridge' }, canvasBox('c-cash-bridge', narrow() ? 340 : 300, 'Benefit bridge')),
        win('Monthly benefit vs cost (₹ cr)', { icon: 'chart' }, canvasBox('c-cash-month', 300, 'Monthly benefit and cost'))),
      win('Year-wise cash flow', { icon: 'calendar' }, h('div', { id: 'cash-years' }),
        h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: () => exportMonthly(ctx) }, 'Export monthly CSV (all scenarios)'))),
      win('Month-by-month detail', { icon: 'list' }, h('details', {}, h('summary', {}, 'Show the monthly table'), h('div', { id: 'cash-months' }))),
    ];
  },
  update(ctx, R) {
    const s = ctx.state, A = R.scen[s.active].sim, rr = A.rr, sc = R.scen[s.active].s;
    const steps = [
      ['Waste avoided', rr.grossTotal, 'total'],
      ['Non-cash (1−VC)', -(rr.grossTotal - rr.cashW), 'delta'],
      ['Distributor bonus', -rr.bonus, 'delta'],
      ['Logistics', rr.log, 'delta'],
      ['Cashable', rr.cashable, 'total'],
      ['Run cost', -sc.run, 'delta'],
      ['Net / yr', rr.net, 'total'],
    ];
    let run = 0; const data = [], colors = [], lv = [];
    steps.forEach(([, v, t]) => {
      if (t === 'total') { data.push([0, v]); run = v; colors.push(PAL.navy); lv.push(v); } else { data.push([run, run + v]); run += v; colors.push(v >= 0 ? PAL.green : PAL.red); lv.push(v); }
    });
    chart('c-cash-bridge', { type: 'bar', data: { labels: steps.map((x) => x[0]), datasets: [{ data, backgroundColor: colors, labelValues: lv }] }, options: bridgeOpts('₹ cr / yr', (v) => num(v, 1), { plugins: { tooltip: { callbacks: { label: (i) => cr(lv[i.dataIndex], 2) } } } }) });
    chart('c-cash-month', {
      data: {
        labels: A.months,
        datasets: [
          { type: 'bar', label: 'Benefit', data: A.ben, backgroundColor: PAL.teal, borderWidth: 0 },
          { type: 'bar', label: 'Programme / run cost', data: A.cost.map((x) => -x), backgroundColor: PAL.maroon, borderWidth: 0 },
          { type: 'line', label: 'Cumulative (right axis)', data: A.cum, borderColor: PAL.navy, pointRadius: 0, borderWidth: 3, yAxisID: 'y2' },
        ],
      },
      options: { interaction: { mode: 'index', intersect: false }, scales: { x: gridOpts({ stacked: true, ticks: { maxTicksLimit: 12 } }), y: gridOpts({ stacked: true, title: { display: true, text: '₹ cr / month' } }), y2: gridOpts({ position: 'right', grid: { display: false }, title: { display: true, text: 'cumulative ₹ cr' } }) }, plugins: { tooltip: { callbacks: { label: (i) => i.dataset.label + ': ' + cr(i.raw, 2) } } } },
    });
    const yrs = document.getElementById('cash-years'); yrs.innerHTML = '';
    yrs.append(table(['₹ cr', ...A.years.map((y) => 'Year ' + y.year)], [
      ['Benefits', ...A.years.map((y) => num(y.ben, 2))],
      ['Programme / run cost', ...A.years.map((y) => num(-y.cost, 2))],
      { _cls: 'bold', cells: ['Net cash', ...A.years.map((y) => num(y.net, 2))] },
      ['Cumulative', ...A.years.map((y) => num(y.cum, 2))],
    ], { cls: 'tbl-num' }));
    const mm = document.getElementById('cash-months'); mm.innerHTML = '';
    mm.append(table(['Month', 'Core real.', 'DC real.', 'Logistics real.', 'Benefit', 'Cost', 'Net', 'Cumulative', 'PV'],
      A.months.map((m, i) => [m, pct(A.core[i], 0), pct(A.dc[i], 0), pct(A.log[i], 0), num(A.ben[i], 3), num(A.cost[i], 3), num(A.net[i], 3), num(A.cum[i], 2), num(A.pv[i], 3)]), { cls: 'tbl-num tbl-small' }));
  },
});
function exportMonthly(ctx) {
  const R = ctx.results();
  const lines = ['scenario,month,benefit,cost,net,cumulative'];
  SCENARIOS.forEach((k) => { const sm = R.scen[k].sim; sm.months.forEach((m, i) => lines.push([SCENARIO_LABEL[k], m, sm.ben[i].toFixed(4), sm.cost[i].toFixed(4), sm.net[i].toFixed(4), sm.cum[i].toFixed(4)].join(','))); });
  download('freshloop_monthly_cashflow.csv', lines.join('\n'), 'text/csv');
}

// ---------------------------------------------------------------- SENSITIVITY
VIEWS.push({
  id: 'sens', title: 'Sensitivity', icon: 'activity',
  build() {
    return [
      grid('two',
        win('What moves payback? (one change at a time vs Base)', { icon: 'activity', help: 'Each bar re-runs the full monthly model with one input changed. Bars past the dashed line breach the payback guardrail.' }, canvasBox('c-sens', 380, 'Sensitivity tornado')),
        win('Break-even and reading', { icon: 'target' }, h('div', { id: 'sens-be' }), h('div', { id: 'sens-tbl' }))),
      win('Stress grid: payback (months) by lever performance × adoption delay', { icon: 'grid', help: 'Rows scale every wastage lever of the Base scenario; columns add delay to its rollout. Green = inside the guardrail, red = breach.' }, h('div', { id: 'sens-grid', class: 'heat-wrap' })),
    ];
  },
  update(ctx, R) {
    const lim = ctx.state.case.paybackLimit, H = ctx.state.glob.months;
    const rows = [...R.sens, { label: 'Base', payback: R.scen.Base.sim.payback, net5: R.scen.Base.sim.net5 }].map((r) => ({ ...r, v: r.payback ?? H + 1 })).sort((a, b) => b.v - a.v);
    chart('c-sens', { type: 'bar', data: { labels: rows.map((r) => (narrow() && r.label.length > 22 ? r.label.slice(0, 21) + '…' : r.label)), datasets: [{ data: rows.map((r) => r.v), backgroundColor: rows.map((r) => (r.label === 'Base' ? PAL.navy : r.v > lim ? PAL.red : PAL.teal)) }] }, options: { indexAxis: 'y', plugins: { legend: { display: false }, barLabels: { show: true, fmt: (v) => (v > H ? '>' + H : num(v, 1)) }, guides: { lines: [{ axis: 'x', value: lim, label: lim + ' mo', pos: 'bottom' }] } }, scales: { x: gridOpts({ beginAtZero: true, suggestedMax: lim + 8, title: { display: true, text: 'Payback, months' } }), y: gridOpts({ ticks: { autoSkip: false } }) } } });
    const be = document.getElementById('sens-be'); be.innerHTML = '';
    be.append(h('div', { class: 'lcd-inline' }, R.be.mult === null ? 'no break-even' : '× ' + num(R.be.mult, 2)),
      p(R.be.mult === null ? 'Even tripling the levers does not meet the guardrail. Check costs and timing.' : `Wastage levers can fall to ${pct(R.be.mult, 0)} of their Base values (total wastage cut ${pct(R.be.wastagePct)}) and payback still meets ${lim} months.`));
    const t = document.getElementById('sens-tbl'); t.innerHTML = '';
    t.append(table(['Case', 'Payback', '5-yr net'], rows.map((r) => ({ _cls: r.payback === null || r.payback > lim ? 'bad-row' : '', cells: [r.label, mo(r.payback), cr(r.net5)] })), { cls: 'tbl-num tbl-small' }));
    const mults = [0.5, 0.6, 0.7, 0.8, 0.9, 1.0, 1.1, 1.2, 1.3], delays = [0, 2, 4, 6, 9, 12];
    const base = resolveScenario(ctx.state, 'Base');
    const g = document.getElementById('sens-grid'); g.innerHTML = '';
    const tb = h('table', { class: 'tbl heat' }, h('thead', {}, h('tr', {}, h('th', {}, 'Levers ↓ / Delay →'), delays.map((d) => h('th', {}, '+' + d + ' mo')))),
      h('tbody', {}, mults.map((m) => h('tr', {}, h('th', {}, '× ' + m.toFixed(1)), delays.map((d) => {
        const pb = simulate(ctx.state, { ...base, rR: base.rR * m, rO: base.rO * m, rD: base.rD * m, rT: base.rT * m, lag: (base.lag || 0) + d }).payback;
        const ok = pb !== null && pb <= lim;
        const tone = pb === null ? 'h-none' : ok ? (pb <= lim - 6 ? 'h-good' : 'h-ok') : pb <= lim + 6 ? 'h-warn' : 'h-bad';
        return h('td', { class: tone }, pb === null ? '>' + H : num(pb, 1));
      })))));
    g.append(tb);
  },
});

// ---------------------------------------------------------------- EMISSIONS
VIEWS.push({
  id: 'emis', title: 'Emissions', icon: 'leaf',
  build(ctx) {
    const s = ctx.state, e = (k, l, u, o = {}) => field(s, 'em.' + k, { label: l, unit: u, ...o }, ctx.onChange);
    return [
      win('Emissions intensity: tCO₂e per tonne dispatched (plants + outbound logistics)', { icon: 'leaf', help: 'The case gives emissions but not dispatch tonnage, so tonnage is estimated from category revenue ÷ assumed realisation per kg. At constant volume, the % reduction needed does not depend on that estimate. Logistics levers use the ACTIVE scenario\'s km and trip assumptions.' },
        scenarioPicker(ctx),
        grid('lcd-grid',
          lcd('BASELINE', 'e-i0', 'tCO₂e / t'), lcd('FY29 PROJECTED', 'e-i29', 'tCO₂e / t'), lcd('REDUCTION', 'e-red', ''), lcd('TONNES (EST.)', 'e-t', 'dispatched / yr'))),
      grid('two',
        win('Intensity bridge, FY26 → FY29 (% points of baseline)', { icon: 'bridge' }, canvasBox('c-em-bridge', narrow() ? 400 : 320, 'Emissions bridge'), h('div', { id: 'em-tbl' })),
        win('Tonnage estimate (the case gives none)', { icon: 'scale' },
          e('realCurd', 'Curd & buttermilk realisation (₹/kg)', 'num', { min: 10, max: 500, step: 1 }),
          e('realPaneer', 'Paneer & cheese realisation (₹/kg)', 'num', { min: 50, max: 1000, step: 5 }),
          e('realRTC', 'Ready-to-cook realisation (₹/kg)', 'num', { min: 50, max: 1000, step: 5 }),
          e('realBakery', 'Bakery realisation (₹/kg)', 'num', { min: 20, max: 500, step: 1 }),
          h('div', { id: 'em-tons' }))),
      grid('three',
        win('Emission factors', { icon: 'factory' },
          e('gridEF', 'Grid electricity (tCO₂/MWh)', 'num', { src: 'ext', step: 0.001, max: 2, note: 'CEA CO₂ Baseline Database v20, FY2023-24' }),
          e('dieselEF', 'Diesel (kgCO₂e / litre)', 'num', { src: 'ext', step: 0.01, max: 5, note: 'DESNZ 2026, 100% mineral, tank-to-wheel' })),
        win('FreshLoop logistics levers', { icon: 'truck' },
          e('loadFactor', 'Emissions saved per trip removed', 'pct', { max: 100, note: 'Fewer trips, but remaining trucks carry more' }),
          e('routeCoverage', 'Network covered by routing', 'pct', { max: 100 }),
          e('reefer', 'Cold-chain efficiency saving', 'pct', { max: 10, step: 0.1 }),
          e('plantVariable', 'Variable share of plant energy', 'pct', { max: 100 }),
          e('evAdd', 'Extra EV vans in NCR (if heat test passes)', 'int', { max: 1000, step: 10 }),
          e('evKmDay', 'EV km per day', 'num', { max: 300, step: 5 }),
          e('evDieselL', 'Diesel van litres per day (replaced)', 'num', { max: 50, step: 0.25 }),
          e('evKwhKm', 'EV kWh per km (with reefer)', 'num', { max: 1, step: 0.01 })),
        win('Plant energy and growth', { icon: 'sun' },
          e('scope2Share', 'Scope 2 share of plant emissions', 'pct', { slider: true, max: 100 }),
          e('reShare', 'Renewable share of plant electricity (PPA)', 'pct', { slider: true, max: 100 }),
          e('eeShare', 'Plant energy-efficiency saving', 'pct', { slider: true, max: 30 }),
          e('volumeGrowth', 'Dispatch volume growth to FY29', 'pct', { min: -20, max: 100, note: 'Scales emissions and tonnes together: intensity-neutral' }),
          e('logIntensityDrift', 'Logistics intensity drift (QC small drops)', 'pct', { min: -20, max: 50, note: 'Positive = worse per tonne' }))),
    ];
  },
  update(ctx, R) {
    const E = R.em, c = ctx.state.case;
    setText('e-i0', num(E.I0, 3)); setText('e-i29', num(E.I29, 3));
    setText('e-red', '-' + pct(E.reduction), E.met ? 'ok' : 'bad'); setText('e-red-sub', 'target -' + pct(c.emTarget, 0) + (E.met ? ' MET' : ' MISSED'));
    setText('e-t', int(E.T));
    const labels = ['FY26', ...E.levers.map((l) => l.short), 'Growth/drift', 'FY29'];
    let run = 100; const data = [[0, 100]], col = [PAL.navy], lv = [100];
    E.levers.forEach((l) => { const d = (l.t / E.E) * 100; data.push([run - d, run]); run -= d; col.push(l.group === 'FreshLoop' ? PAL.teal : PAL.yellow); lv.push(-d); });
    const end = (E.I29 / E.I0) * 100; const drift = end - run;
    data.push([Math.min(run, end), Math.max(run, end)]); col.push(drift > 0 ? PAL.red : PAL.green); lv.push(drift);
    data.push([0, end]); col.push(PAL.navy); lv.push(end);
    const tgt = 100 * (1 - c.emTarget);
    const lo = Math.max(0, Math.floor(Math.min(end, tgt) / 10) * 10 - 10);
    chart('c-em-bridge', { type: 'bar', data: { labels, datasets: [{ data, backgroundColor: col, labelValues: lv }] }, options: bridgeOpts('% of FY26 intensity', (v) => num(v, 1), { val: { beginAtZero: false, min: lo, max: 103 }, plugins: { guides: { lines: [{ axis: narrow() ? 'x' : 'y', value: tgt, label: 'target ' + num(tgt, 0), pos: 'bottom' }] }, tooltip: { callbacks: { label: (i) => num(lv[i.dataIndex], 2) + ' pts' } } } }) });
    const t = document.getElementById('em-tbl'); t.innerHTML = '';
    t.append(table(['Lever', 'Group', 'tCO₂e', '% pts'], [...E.levers.map((l) => [l.label, l.group, int(l.t), num((l.t / E.E) * 100, 1)]), { _cls: 'bold', cells: ['FreshLoop subtotal', '', int(E.fl), num((E.fl / E.E) * 100, 1)] }, { _cls: 'bold', cells: ['Plant energy subtotal', 'separate approval', int(E.pl), num((E.pl / E.E) * 100, 1)] }], { cls: 'tbl-num tbl-small' }),
      p(h('small', {}, `EV saving ${num(E.evPerDay, 1)} kgCO₂e per van per day. Cutting returns and DC waste lowers emissions and dispatched tonnes together, so it barely moves this metric; filling empty backhauls saves cost but not outbound emissions, so neither is claimed.`)));
    const tn = document.getElementById('em-tons'); tn.innerHTML = '';
    tn.append(table(['Category', 'Tonnes'], [['Curd & buttermilk', int(E.tonnes.curd)], ['Paneer & cheese', int(E.tonnes.paneer)], ['Ready-to-cook', int(E.tonnes.rtc)], ['Bakery', int(E.tonnes.bakery)], { _cls: 'bold', cells: ['Total (replace with ERP)', int(E.T)] }], { cls: 'tbl-num tbl-small' }),
      p(h('small', {}, `Needed at constant volume: ${int(E.needAbs)} tCO₂e (${pct(c.emTarget, 0)} of ${int(E.E)}).`)));
  },
});

// ---------------------------------------------------------------- WASTAGE & SERVICE
VIEWS.push({
  id: 'waste', title: 'Wastage & Service', icon: 'package',
  build(ctx) {
    const s = ctx.state;
    return [
      win('Wastage bridge: today → run-rate (₹ cr / yr, sales value)', { icon: 'package' }, scenarioPicker(ctx), canvasBox('c-w-bridge', 300, 'Wastage bridge')),
      grid('two',
        win('Finance 7.8% vs Operations 5.9%: reconciliation', { icon: 'table', help: 'Distributor returns are settled later through credit notes, so the Operations figure misses part of them at period close. The model uses the Finance figure because payback is judged on the P&L.' },
          h('div', { id: 'w-recon' })),
        win('Is the 97% fill rate worth trading? (per 1 point of miss)', { icon: 'layers', help: 'MT + QC revenue × 1% = sales at risk per point. Lost contribution = sales × (1 − variable-cost share). Penalty terms are not in the case: a labelled assumption.' },
          field(s, 'service.penaltyPct', { label: 'Stock-out penalty, % of shortfall value', unit: 'pct', max: 50, slider: true }, ctx.onChange),
          field(s, 'service.stockSavingPerPt', { label: 'Waste avoided per point given up (₹ cr, sales value)', unit: 'cr', max: 20, step: 0.1, slider: true }, ctx.onChange),
          h('div', { id: 'w-svc' }))),
    ];
  },
  update(ctx, R) {
    const c = ctx.state.case, rr = R.scen[ctx.state.active].sim.rr;
    const steps = [['Today', c.wastage, 't'], ['Returns', -rr.gross.R], ['Overproduction', -rr.gross.O], ['DC expiry', -rr.gross.D], ['Transit', -rr.gross.T], ['Run-rate', c.wastage - rr.grossTotal, 't']];
    let run = 0; const d = [], col = [], lv = [];
    steps.forEach(([, v, t]) => { if (t) { d.push([0, v]); run = v; col.push(PAL.navy); } else { d.push([run + v, run]); run += v; col.push(PAL.teal); } lv.push(v); });
    chart('c-w-bridge', { type: 'bar', data: { labels: steps.map((x) => x[0]), datasets: [{ data: d, backgroundColor: col, labelValues: lv }] }, options: bridgeOpts('₹ cr / yr', (v) => num(v, 1)) });
    const r = R.recon, el = document.getElementById('w-recon'); el.innerHTML = '';
    el.append(table(['Item', 'Value'], [
      ['Finance wastage', cr(r.fin, 1) + ' (' + pct(r.finPct) + ')'],
      ['Operations wastage', cr(r.ops, 1) + ' (' + pct(c.opsWastagePct) + ')'],
      { _cls: 'bold', cells: ['Gap (credit-note timing)', cr(r.gap, 1)] },
      ['Returns wastage (Finance basis)', cr(r.ret, 1)],
      ['Gap as share of returns value', pct(r.gapShareOfReturns, 0)],
    ], { cls: 'tbl-num' }),
    p(h('b', {}, 'Common rule: single wastage ledger. '), 'Record each write-off or return at the physical event (batch scan + reason code), accrue the credit note in the same month, report at invoice value and at variable cost, with monthly Finance–Ops sign-off.'));
    const sv = R.service, el2 = document.getElementById('w-svc'); el2.innerHTML = '';
    el2.append(table(['Per 1 point of MT + QC fill-rate miss', '₹ cr'], [
      ['MT + QC revenue base', cr(sv.mtqc, 0)],
      ['Sales at risk', cr(sv.lostRev, 2)],
      ['Lost contribution', cr(sv.lostContribution, 2)],
      ['Penalties', cr(sv.penalty, 2)],
      { _cls: 'bold', cells: ['Cash cost of the miss', cr(sv.cost, 2)] },
      { _cls: 'bold', cells: ['Cash saved from less stock', cr(sv.saving, 2)] },
    ], { cls: 'tbl-num' }),
    h('div', { class: 'verdict ' + (sv.worthIt ? 'v-bad' : 'v-ok') }, sv.worthIt ? 'Under these inputs, trading fill rate saves money. Revisit the hard constraint with Sales.' : 'Keep 97% as a hard constraint: a miss costs more than the stock it saves. Cut stock in general trade, where the returns are.'));
  },
});

// ---------------------------------------------------------------- STRATEGY
function matrixWin(ctx, key, title, icon, help) {
  const m = ctx.state[key];
  const head = ['Criterion', 'Weight %', ...m.options];
  const rows = m.criteria.map((cName, ci) => [cName, cellInput(ctx.state, `${key}.weights.${ci}`, 'int', ctx.onChange, { max: 100, step: 5, label: cName + ' weight' }),
    ...m.options.map((o, oi) => cellInput(ctx.state, `${key}.scores.${oi}.${ci}`, 'int', ctx.onChange, { min: 1, max: 5, step: 1, label: o + ' ' + cName }))]);
  return win(title, { icon, help },
    table(head, rows, { cls: 'tbl-inputs tbl-matrix', foot: ['Weighted score', h('span', { id: key + '-wsum' }), ...m.options.map((_, i) => h('b', { id: `${key}-ws-${i}` }))] }),
    canvasBox('c-' + key, 200, title), h('div', { id: key + '-verdict', class: 'verdict' }));
}
function matrixUpdate(ctx, key, scores) {
  const m = ctx.state[key];
  const wsum = m.weights.reduce((a, b) => a + +b, 0);
  setText(key + '-wsum', wsum + '%', wsum === 100 ? 'ok' : 'bad');
  const best = scores.indexOf(Math.max(...scores));
  scores.forEach((v, i) => { const el = document.getElementById(`${key}-ws-${i}`); if (el) { el.textContent = num(v, 2); el.dataset.state = i === best ? 'ok' : ''; } });
  chart('c-' + key, { type: 'bar', data: { labels: m.options, datasets: [{ data: scores, backgroundColor: scores.map((_, i) => (i === best ? PAL.navy : PAL.silver)) }] }, options: { indexAxis: 'y', plugins: { legend: { display: false }, barLabels: { show: true, fmt: (v) => num(v, 2) } }, scales: { x: gridOpts({ min: 0, max: 5 }), y: gridOpts() } } });
  setText(key + '-verdict', 'Winner: ' + m.options[best] + (wsum !== 100 ? ' (weights add to ' + wsum + '%; scores are normalised)' : ''));
}
VIEWS.push({
  id: 'strat', title: 'Strategy', icon: 'compass',
  build(ctx) {
    return [
      grid('two',
        win('Choices: one primary, one supporting area', { icon: 'compass' },
          h('div', { class: 'choice c-primary' }, h('b', {}, 'PRIMARY · Area 1: Intelligent Demand & Inventory Management'), p('Shelf-life-aware orders, production and allocation, plus Returns Guarantee 2.0. Attacks returns + overproduction + DC expiry: ', h('b', { id: 'st-pool' }), ' of wastage.')),
          h('div', { class: 'choice c-support' }, h('b', {}, 'SUPPORTING · Area 2: Low-Carbon Logistics & Transportation'), p('Load consolidation, routing with locked delivery windows, cold-chain alerts. Transit wastage plus ', h('b', { id: 'st-emis' }), ' of emissions.')),
          h('div', { class: 'sub-h' }, 'Deliberately NOT in the first 24 months'),
          h('ul', { class: 'x-list' },
            h('li', {}, h('b', {}, '3 Circular: '), 'only a no-AI near-expiry routing and FSSAI-compliant donation SOP'),
            h('li', {}, h('b', {}, '4 Sourcing: '), 'milk intake is not a cited wastage source'),
            h('li', {}, h('b', {}, '5 Climate-resilient network: '), 'heat handled through weather features and alerts, not network redesign'),
            h('li', {}, h('b', {}, '6 Performance platform: '), 'only the MRV needed for proof'),
            h('li', {}, h('b', {}, 'EV fleet scale-out: '), 'untested in summer heat or outside NCR'))),
        win('Why forecasts alone failed', { icon: 'search' },
          p('Jaipur pilot: forecast error ', h('b', { id: 'st-err' }), ', yet wastage barely moved. Planners overrode ', h('b', { id: 'st-ovr' }), ' of a black box, and no distributor order quantity changed.'),
          p('With a full returns guarantee, over-ordering costs a retailer nothing, so a better forecast does not change the order. ', h('b', {}, 'Partial-credit returns'), ' coordinate the channel better than full credit (Pasternack, 1985, Marketing Science 4(2)).'),
          p('Ghaziabad route pilot: ', h('b', { id: 'st-km' }), ' fewer km, but per-trip pay meant partners lost income. The fix is a new tariff, not a better solver.'))),
      matrixWin(ctx, 'alt', 'Strategic alternatives: weighted scoring (1–5)', 'trophy', 'Change weights or scores; the ranking updates live.'),
      matrixWin(ctx, 'pilot', 'Pilot region selection (1–5)', 'map', 'Scores are team judgements from case evidence. The regional wastage split is not in the case; the 90-day diagnostic validates it.'),
    ];
  },
  update(ctx, R) {
    const c = ctx.state.case;
    setText('st-pool', pct(c.shareReturns + c.shareOverprod + c.shareDC, 0) + ' (' + cr(c.wastage * (c.shareReturns + c.shareOverprod + c.shareDC), 0) + ')');
    setText('st-emis', pct(c.emLogistics / (c.emLogistics + c.emPlant), 0));
    setText('st-err', pct(c.forecastErr, 0) + ' → ' + pct(c.pilotErr, 0)); setText('st-ovr', pct(c.overrideRate, 0)); setText('st-km', '~' + pct(c.pilotKm, 0));
    matrixUpdate(ctx, 'alt', R.alt); matrixUpdate(ctx, 'pilot', R.pilot);
  },
});

// ---------------------------------------------------------------- AI & PEOPLE
VIEWS.push({
  id: 'ai', title: 'AI & People', icon: 'cpu',
  build() {
    const stages = [
      ['DATA', 'Distributor app, ERP, MT/QC portals (18% of outlets), FEFO scans, GPS, loggers, IMD weather, festival and promo calendars', 'Confidence score 0–1 per node'],
      ['PREDICT', 'LightGBM quantile demand sensing (P10/P50/P90) by SKU × distributor × day', 'Sell-through and returns estimator for the 82% of outlets without data'],
      ['OPTIMISE', 'Shelf-life-aware suggested orders (newsvendor + MILP)', 'Production lot sizing, FEFO allocation, VRP and load building'],
      ['EXPLAIN', 'Plain-language drivers (SHAP): “Diwali +28%, heat +9%”', 'Range and confidence on every line'],
      ['APPROVE', 'Auto / recommend / approve decision rights', 'Override reason captured'],
      ['EXECUTE', 'Distributor app · ERP · WMS · TMS', 'Proposed integration points'],
    ];
    return [
      win('FreshLoop decision loop', { icon: 'cpu', help: 'A decision loop, not a dashboard: predictions feed optimisers, people approve by exception, and every override feeds retraining.' },
        h('div', { class: 'flow' }, stages.map(([t, a, b], i) => h('div', { class: 'flow-step' + (i === 1 || i === 2 ? ' dark' : '') }, h('div', { class: 'fs-t' }, t), h('div', {}, a), h('div', { class: 'fs-b' }, b)))),
        h('div', { class: 'flow-back' }, 'Feedback loop: override reasons, forecast value-add vs planner, sell-through and returns actuals → monthly retraining under a model-risk board'),
        grid('three',
          h('div', { class: 'note-card' }, h('b', {}, 'When data is thin'), p('Confidence < 0.5: rules-based min–max with a shelf-life cap and a wider range; the planner decides. Never auto-executed.')),
          h('div', { class: 'note-card' }, h('b', {}, 'Why AI, not rules'), p('~600k SKU × distributor order decisions a day with non-linear drivers. Rules stay where they work: FEFO, returns caps, donation SOP.')),
          h('div', { class: 'note-card' }, h('b', {}, 'Where GenAI fits'), p('Only to phrase explanations and answer “why?” from the decision log (RAG). Numbers come from optimisation, never from an LLM.')))),
      win('Models', { icon: 'layers' }, table(['Model', 'Type', 'Output', 'Why this choice', 'Human point'], [
        ['M1 LightGBM quantile', 'Predictive', 'P10/P50/P90 demand', 'Sparse, mixed features; SHAP-explainable; TFT deferred', 'Planner sets new-SKU launch curves'],
        ['M2 Sell-through / returns estimator', 'Predictive', 'Sell-through for unseen outlets', 'Learns from the 18% panel', 'Low confidence → rules fallback'],
        ['M3 Shelf-life-aware order optimiser', 'Prescriptive', 'Suggested order', 'Newsvendor Cu/(Cu+Co) with expiry cost + MILP', 'Edit with reason code'],
        ['M4 Production & allocation MILP', 'Prescriptive', 'Lot sizes, FEFO allocation', 'Hard 97% MT/QC constraint', 'Plant head approves > 15% change'],
        ['M5 VRP + load building; anomaly detection', 'Prescriptive / anomaly', 'Routes with locked windows; excursion alerts', 'Proven OR; risk score for unlogged trips', 'Dispatcher override'],
        ['GenAI explainer', 'Generative', 'Plain-language “why”', 'Builds trust; never sets numbers', 'Read-only'],
      ])),
      grid('two',
        win('Decision rights', { icon: 'key' }, table(['Decision', 'Automated', 'Recommended', 'Needs approval'], [
          ['Suggested order', 'Confidence ≥ 0.8 and within ±10%', 'Rest, ranked by ₹ at risk', '—'],
          ['Production plan', '—', 'Daily plan with range', '> 15% change'],
          ['MT/QC allocation', '—', 'Freshness-tiered', 'Any cut below 97% fill'],
          ['Near-expiry stock', 'Rules at 70% of life used', 'DC transfers', 'Write-off > ₹1 lakh'],
          ['Routes and loads', 'Load building in windows', 'Route changes', 'New delivery windows'],
        ], { cls: 'tbl-small' })),
        win('Stakeholders: why they will change', { icon: 'users' }, table(['Who', 'What changes', 'Incentive / KPI'], [
          ['Distributors', 'Returns Guarantee 2.0: 100% credit up to suggested order +10%, 50% above', 'Freshness bonus; 7-day credit; return rate'],
          ['Planners', 'Exception review with drivers and ranges', 'Forecast value-add; overrides < 20%'],
          ['Sales', 'Targets on sell-through and availability', '30% of variable pay on sell-through minus returns'],
          ['Fleet partners', 'Tariff: per trip + per km + utilisation; 6-month earnings floor', '50:50 km share; first call on QC growth'],
          ['Drivers', 'Vernacular app, one-tap temperature alarm', 'Monthly cold-chain bonus'],
          ['DC staff', 'Day-labels, then QR + FEFO scanning', 'Team aged-stock bonus'],
          ['Plants', 'Daily plan with range, 48h freeze', 'Overproduction %, plan adherence'],
        ], { cls: 'tbl-small' }))),
    ];
  },
  update() {},
});

// ---------------------------------------------------------------- ROADMAP
VIEWS.push({
  id: 'road', title: 'Roadmap & Risk', icon: 'map',
  build() {
    return [
      win('Focused rollout with stop-loss gates', { icon: 'map', help: 'Phase budgets come live from the Budget tab: 0–90 days = 3/12 of months 1–12 spend; months 4–12 = 9/12; months 13–24 = all of year-2 spend.' },
        h('div', { class: 'phases' },
          h('div', { class: 'phase' }, h('div', { class: 'ph-h' }, 'H1 QUICK WINS · 0–3 MONTHS · ', h('span', { id: 'ph1' })), h('b', {}, 'Diagnose, shadow, quick wins'), h('ul', {}, h('li', {}, 'Data audit and confidence scores; single wastage ledger agreed with Finance'), h('li', {}, 'Pilot region confirmed (see Strategy tab)'), h('li', {}, 'Minimum viable model in shadow mode'), h('li', {}, 'Distributor council co-designs Returns Guarantee 2.0'), h('li', {}, 'Quick win: FEFO day-labels in all 9 DCs')), h('div', { class: 'gate' }, 'Gate: baseline signed off')),
          h('div', { class: 'phase dark' }, h('div', { class: 'ph-h' }, 'H2 CORE BUILD · 4–12 MONTHS · ', h('span', { id: 'ph2' })), h('b', {}, 'NCR wave live and proven'), h('ul', {}, h('li', {}, 'Suggested orders live; treatment vs control distributors'), h('li', {}, 'New fleet tariff and loggers on NCR lanes'), h('li', {}, 'Planner exception workflow; sales incentive switch'), h('li', {}, 'Batch QR and FEFO scanning in NCR DCs')), h('div', { class: 'gate' }, 'Month-9 gate: returns −15% vs control, overrides < 25%, fill ≥ 97%')),
          h('div', { class: 'phase' }, h('div', { class: 'ph-h' }, 'H3 SCALE · 13–24 MONTHS · ', h('span', { id: 'ph3' })), h('b', {}, 'Scale and embed'), h('ul', {}, h('li', {}, 'Jaipur and Ludhiana live by month 20'), h('li', {}, 'Routing and consolidation network-wide by month 21'), h('li', {}, 'Model ownership moves to the internal team'), h('li', {}, 'Audited wastage and emissions MRV; BAU handover')), h('div', { class: 'gate' }, 'Month-18 gate: run-rate ≥ 75% of base')))),
      win('Risk register', { icon: 'alert' }, table(['Risk', 'L', 'I', 'Mitigation', 'Trigger → fallback'], [
        ['Distributors reject the returns reform', 'M', 'H', 'Opt-in, no-worse-off rule, council, bonus', 'Acceptance < 50% → keep full credit, suggested orders only'],
        ['Planner overrides stay high', 'M', 'H', 'Explanations, exception queue, value-add scoring', 'Overrides > 35% at m9 → consensus mode, retrain'],
        ['Fleet partners resist the tariff', 'M', 'M', 'Earnings floor, gain-share, QC volume', '< 50% sign-up → own fleet only'],
        ['Fill rate dips below 97%', 'L', 'H', 'Hard constraint; P97+ buffers', 'Any week < 97% → raise service quantile'],
        ['Integration delays', 'M', 'M', 'Diagnostic first; flat-file fallback', '> 6 weeks late → batch interface'],
        ['Sparse data outside NCR', 'M', 'M', 'Confidence scores; app/QR first', 'Delay wave 2 a quarter'],
        ['Summer heat spikes cold-chain loss', 'H', 'M', 'Weather features; loggers on risky lanes', 'Pre-cooling SOP'],
        ['Emissions target missed', 'M', 'M', 'Plant energy plan; buffers', 'Projection < 13% at m18 → raise RE share'],
        ['Cost overrun', 'L', 'M', 'Contingency + reserve; tranches', '> ceiling → descope wave-2 hardware'],
        ['Model drift', 'M', 'L', 'Monitoring, monthly retrain', 'Error +5 pts → rollback'],
      ], { cls: 'tbl-small' })),
    ];
  },
  update(ctx, R) {
    setText('ph1', cr(R.bt.y1 * 3 / 12, 2)); setText('ph2', cr(R.bt.y1 * 9 / 12, 2)); setText('ph3', cr(R.bt.y2, 2));
  },
});

// ---------------------------------------------------------------- HELP
VIEWS.push({
  id: 'help', title: 'Help', icon: 'help',
  build() {
    return [
      grid('two',
        win('How to use FreshLoop', { icon: 'help' },
          h('ol', {},
            h('li', {}, 'Every input starts at the case PDF value (', badge('pdf'), ') or a labelled team assumption (', badge('asm'), '). External factors are marked ', badge('ext'), '.'),
            h('li', {}, 'Change anything: numbers, sliders, budget lines, matrix scores. Every tab recalculates instantly.'),
            h('li', {}, 'Pick the active scenario on the Dashboard, Cash Flow, Emissions or Wastage tabs.'),
            h('li', {}, 'Use the toolbar: Save keeps your setup in this browser; Share copies a link with your inputs; Export and Import move inputs as JSON; Reset returns everything to the PDF defaults (and can be undone).'),
            h('li', {}, 'Shortcuts: Ctrl/Cmd+K search, Ctrl/Cmd+Z undo, Ctrl+Y redo, Alt+1 … Alt+9 switch tabs.'))),
        win('Method notes', { icon: 'ruler' },
          h('ul', {},
            h('li', {}, 'The ₹90 cr wastage is treated as sales value; avoided waste is converted to cash at the variable-cost share. Revenue is never counted as profit.'),
            h('li', {}, 'Payback = first month cumulative net cash ≥ 0 (interpolated). NPV = Σ net / (1+r)^(m/12), no terminal value. ROI = horizon net cash ÷ 24-month spend.'),
            h('li', {}, 'Excluded upside: stock-out penalties avoided, paid backhaul, sustainability-linked loan step-down, carrying cost, better salvage.'),
            h('li', {}, 'At default inputs, results match the companion Excel model to the second decimal.')))),
      win('Sources', { icon: 'book' }, h('ul', {},
        h('li', {}, 'Chain Reaction 2026 Round 2 case brief: Harvest Hearth Foods (fictional company; illustrative figures).'),
        h('li', {}, 'CEA, CO₂ Baseline Database for the Indian Power Sector v20: weighted average 0.727 tCO₂/MWh (FY2023-24).'),
        h('li', {}, 'UK DESNZ Greenhouse Gas Conversion Factors 2026: diesel, 100% mineral, 2.66 kgCO₂e/L (TTW).'),
        h('li', {}, 'Pasternack, B.A. (1985). Optimal pricing and return policies for perishable commodities. Marketing Science 4(2), 166–176.'),
        h('li', {}, 'ISO 14083:2023: quantification of transport-chain GHG emissions.'),
        h('li', {}, 'FSSAI (Recovery and Distribution of Surplus Food) Regulations, 2019.'),
        h('li', {}, 'Vendor costs and lever effects are team assumptions, not quotes or benchmarks.'))),
    ];
  },
  update() {},
});

// ---------------------------------------------------------------- RISK LAB
const METRICS = { payback: 'Payback (months) ≤', npv: 'NPV (₹ cr) =', net5: 'Horizon net cash (₹ cr) =', rr: 'Run-rate cashable (₹ cr/yr) =' };
const fmtLever = (lever, v) => { const f = GOAL_LEVERS[lever].fmt; return f === 'pct' ? pct(v) : f === 'cr' ? cr(v, 2) : f === 'mo' ? num(v, 0) + ' months' : '× ' + num(v, 3); };
function selectEl(state, path, options, onChange, label) {
  const cur = getPath(state, path);
  return h('select', { class: 'inp', 'aria-label': label, id: 'f-' + path.replace(/\./g, '-'), onchange: (e) => { setPath(state, path, e.target.value); onChange(path); } },
    Object.entries(options).map(([k, l]) => h('option', { value: k, selected: k === cur }, l)));
}
VIEWS.push({
  id: 'risk', title: 'Risk Lab', icon: 'shuffle',
  build(ctx) {
    const s = ctx.state, f = (k, l, u, o = {}) => field(s, 'risk.' + k, { label: l, unit: u, src: 'set', ...o }, ctx.onChange);
    return [
      grid('two',
        win('Goal seek: what has to be true?', { icon: 'target', help: 'Pick a target and one lever. The solver re-runs the full monthly model to find the value of that lever that just hits the target, holding everything else constant.' },
          h('div', { class: 'goal-row' },
            h('label', {}, 'Scenario ', selectEl(s, 'goal.scen', Object.fromEntries(SCENARIOS.map((k) => [k, SCENARIO_LABEL[k]])), ctx.onChange, 'Goal scenario')),
            h('label', {}, 'Target ', selectEl(s, 'goal.metric', METRICS, ctx.onChange, 'Goal metric')),
            h('label', {}, cellInput(s, 'goal.target', 'num', ctx.onChange, { step: 1, min: -1000, label: 'Target value' }))),
          h('div', { class: 'goal-row' }, h('label', {}, 'by changing ', selectEl(s, 'goal.lever', Object.fromEntries(Object.entries(GOAL_LEVERS).map(([k, v]) => [k, v.label])), ctx.onChange, 'Goal lever'))),
          h('div', { id: 'goal-out', class: 'goal-out' }),
          h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-primary', id: 'goal-apply', onclick: () => ctx.applyGoal() }, 'Apply this value to the scenario'))),
        win('Stage-gate simulator: what if the month-9 gate fails?', { icon: 'gate', help: 'Gate passes: the plan as modelled. Gate fails: wave 2 never launches, year-2 spend falls to the recurring lines × the share kept, and only wave-1 benefits continue. This is the CFO\'s downside protection.' },
          field(s, 'gate.keepShare', { label: 'Recurring year-2 spend kept if the gate fails', unit: 'pct', max: 100, slider: true }, ctx.onChange),
          h('div', { id: 'gate-out' }), canvasBox('c-gate', 220, 'Gate pass vs fail'))),
      win('Monte Carlo: how likely is the payback guardrail?', { icon: 'shuffle', help: 'Each run draws every wastage and logistics lever from a triangular distribution (Conservative = low, Base = most likely, Optimistic = high), plus delay, overspend and the variable-cost share. Correlation makes good and bad outcomes cluster, as they do in real programmes.' },
        grid('three',
          h('div', {}, f('runs', 'Number of runs', 'int', { min: 100, max: 20000, step: 100 }), f('seed', 'Random seed', 'int', { min: 1, max: 99999 })),
          h('div', {}, f('rho', 'Correlation between levers (0–0.99)', 'num', { min: 0, max: 0.99, step: 0.05, slider: true }), f('lagMax', 'Worst-case delay', 'mo', { max: 24 })),
          h('div', {}, f('vcLow', 'Variable-cost share: low', 'pct', { min: 30, max: 100 }), f('vcHigh', 'Variable-cost share: high', 'pct', { min: 30, max: 100 }),
            h('label', { class: 'mini' }, h('input', { type: 'checkbox', checked: s.risk.spendToCap, onchange: (e) => { s.risk.spendToCap = e.target.checked; ctx.onChange('risk'); } }), ' Allow overspend up to the ₹ ceiling'))),
        h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-primary', onclick: () => ctx.runMC() }, 'Run simulation'), h('span', { id: 'mc-stale', class: 'muted' })),
        h('div', { id: 'mc-out' }),
        grid('two', canvasBox('c-mc-pay', 240, 'Payback distribution'), canvasBox('c-mc-npv', 240, 'NPV distribution'))),
    ];
  },
  update(ctx, R) {
    const s = ctx.state, g = s.goal;
    const res = goalSeek(s, { scen: g.scen, lever: g.lever, metric: g.metric, target: +g.target });
    ctx.goalResult = res;
    const go = document.getElementById('goal-out'); go.innerHTML = '';
    if (!res.ok) { go.append(h('div', { class: 'verdict v-bad' }, res.reason)); document.getElementById('goal-apply').disabled = true; }
    else {
      document.getElementById('goal-apply').disabled = false;
      const verb = g.metric === 'payback' ? (res.direction > 0 ? 'at most' : 'at least') : 'exactly';
      go.append(h('div', { class: 'lcd-inline' }, fmtLever(g.lever, res.value)),
        p(`${GOAL_LEVERS[g.lever].label} must be ${verb} `, h('b', {}, fmtLever(g.lever, res.value)), ` (today: ${fmtLever(g.lever, res.current)}) for ${SCENARIO_LABEL[g.scen]} to hit ${METRICS[g.metric].replace(/[≤=]/, '').trim().toLowerCase()} ${g.metric === 'payback' ? '≤ ' + g.target + ' months' : '= ' + g.target}.`),
        p(h('small', { class: 'muted' }, 'Gap to today: ' + fmtLever(g.lever, res.current) + ' → ' + fmtLever(g.lever, res.value) + '. Press Apply to write it into the scenario (Ctrl+Z undoes).')));
    }
    // stage gate
    const sc = resolveScenario(s, s.active);
    const pass = R.scen[s.active].sim, fail = simulate(s, sc, { gateFail: true });
    const spend = (sim) => sum24(sim.cost);
    const go2 = document.getElementById('gate-out'); go2.innerHTML = '';
    go2.append(table(['(' + SCENARIO_LABEL[s.active] + ')', 'Gate passes', 'Gate fails'], [
      ['Spend months 1–24', cr(spend(pass), 2), cr(spend(fail), 2)],
      ['Peak cash exposure', cr(pass.peak), cr(fail.peak)],
      ['Payback', mo(pass.payback), mo(fail.payback)],
      ['NPV', cr(pass.npv), cr(fail.npv)],
      ['Horizon net cash', cr(pass.net5), cr(fail.net5)],
    ], { cls: 'tbl-num tbl-small' }));
    chart('c-gate', { type: 'line', data: { labels: pass.months, datasets: [{ label: 'Gate passes', data: pass.cum, borderColor: PAL.navy, pointRadius: 0, borderWidth: 3 }, { label: 'Gate fails (wave 1 only)', data: fail.cum, borderColor: PAL.maroon, borderDash: [6, 4], pointRadius: 0, borderWidth: 2 }] }, options: { interaction: { mode: 'index', intersect: false }, scales: { x: gridOpts({ ticks: { maxTicksLimit: 10 } }), y: gridOpts() }, plugins: { guides: { lines: [{ axis: 'x', value: s.gate.month - 1, label: 'gate m' + s.gate.month, color: PAL.grey }, { axis: 'y', value: 0, color: PAL.black, dash: [2, 2] }] }, tooltip: { callbacks: { label: (i) => i.dataset.label + ': ' + cr(i.raw, 2) } } } } });
    // Monte Carlo (runs once automatically on first visit)
    ctx.ensureMC();
    const mc = ctx.mc;
    const stale = document.getElementById('mc-stale');
    const out = document.getElementById('mc-out'); out.innerHTML = '';
    if (!mc) { stale.textContent = 'Not run yet.'; return; }
    stale.textContent = ctx.mcStale() ? 'Inputs changed since this run: press Run again.' : `Last run: ${mc.n.toLocaleString()} scenarios.`;
    const lim = s.case.paybackLimit;
    out.append(h('div', { class: 'grid lcd-grid' },
      tile('P(PAYBACK ≤ ' + lim + ')', pct(mc.pMeet, 0), mc.pMeet >= 0.7 ? 'ok' : 'bad', 'share of runs inside guardrail'),
      tile('PAYBACK P50', num(mc.pay.p50, 1) + ' mo', mc.pay.p50 <= lim ? 'ok' : 'bad', `P10 ${num(mc.pay.p10, 1)} · P90 ${num(mc.pay.p90, 1)}`),
      tile('NPV P50', cr(mc.npv.p50), mc.npv.p50 >= 0 ? 'ok' : 'bad', `P10 ${cr(mc.npv.p10)} · P90 ${cr(mc.npv.p90)}`),
      tile('P(NPV < 0)', pct(mc.pNeg, 1), mc.pNeg <= 0.1 ? 'ok' : 'bad', `wastage cut P50 ${pct(mc.cut.p50, 0)}`)));
    const H = s.glob.months;
    chart('c-mc-pay', { type: 'bar', data: { labels: mc.payHist.edges.map((e) => num(e, 0)), datasets: [{ label: 'Runs', data: mc.payHist.counts, backgroundColor: mc.payHist.edges.map((e) => (e + mc.payHist.w / 2 <= lim ? PAL.teal : PAL.maroon)), barPercentage: 1, categoryPercentage: 0.95 }] }, options: { plugins: { legend: { display: false }, title: { display: true, text: 'Payback (months)' + (mc.pNever ? `; ${pct(mc.pNever, 1)} never pay back within ${H}` : '') } }, scales: { x: gridOpts({ ticks: { maxTicksLimit: 12 } }), y: gridOpts({ title: { display: true, text: 'runs' } }) } } });
    chart('c-mc-npv', { type: 'bar', data: { labels: mc.npvHist.edges.map((e) => num(e, 0)), datasets: [{ label: 'Runs', data: mc.npvHist.counts, backgroundColor: mc.npvHist.edges.map((e) => (e + mc.npvHist.w / 2 >= 0 ? PAL.navy : PAL.red)), barPercentage: 1, categoryPercentage: 0.95 }] }, options: { plugins: { legend: { display: false }, title: { display: true, text: 'NPV (₹ cr)' } }, scales: { x: gridOpts({ ticks: { maxTicksLimit: 12 } }), y: gridOpts({ title: { display: true, text: 'runs' } }) } } });
  },
});
const sum24 = (arr) => arr.slice(0, 24).reduce((a, b) => a + b, 0);
function tile(label, value, state, sub) {
  return h('div', { class: 'lcd-tile' }, h('div', { class: 'lcd-label' }, label), h('div', { class: 'lcd', 'data-state': state }, value), h('div', { class: 'lcd-sub' }, sub));
}

// ---------------------------------------------------------------- REPORT
VIEWS.push({
  id: 'report', title: 'Board Report', icon: 'report',
  build(ctx) {
    return [
      win('Board report: live one-pager', { icon: 'report', help: 'A printable summary that rebuilds from the current inputs. Print it or save as PDF from the print dialog, or copy it as text for an email or a doc.' },
        h('div', { class: 'btn-row no-print' },
          h('button', { class: 'btn btn-primary', onclick: () => ctx.printReport() }, 'Print / save as PDF'),
          h('button', { class: 'btn', onclick: () => ctx.copyReport() }, 'Copy as text')),
        h('article', { id: 'report', class: 'report' })),
      win('Change log: inputs that differ from the PDF / defaults', { icon: 'edit', cls: 'no-print', help: 'Every input you have changed, with its original value. Revert any line on its own, or reset everything from the toolbar.' }, h('div', { id: 'changes' })),
    ];
  },
  update(ctx, R) {
    const s = ctx.state, lim = s.case.paybackLimit, A = R.scen[s.active].sim, sc = R.scen[s.active].s;
    const okPay = A.payback !== null && A.payback <= lim;
    const el = document.getElementById('report'); el.innerHTML = '';
    const sec = (t, ...k) => h('section', { class: 'rep-sec' }, h('h3', {}, t), ...k);
    el.append(
      h('header', { class: 'rep-head' }, h('div', {}, h('div', { class: 'rep-kicker' }, 'HARVEST HEARTH FOODS · BOARD INVESTMENT PROPOSAL · TEAM RANGERS'), h('h2', {}, 'FreshLoop: make the shelf pull, not the plant push')), h('div', { class: 'rep-date' }, new Date().toLocaleString())),
      h('p', { class: 'rep-lead' }, `Recommendation: approve ${cr(sc.impl, 2)} (ceiling ${cr(s.case.budgetCap, 1)}) in two tranches, ${cr(R.bt.y1 * sc.impl / (R.bt.total || 1), 2)} now and ${cr(R.bt.y2 * sc.impl / (R.bt.total || 1), 2)} on month-${s.gate.month} evidence. In the ${SCENARIO_LABEL[s.active].toLowerCase()} case wastage falls ${pct(A.rr.wastagePct)} (${pct(s.case.wastage / s.case.revenue)} → ${pct(A.rr.newWastageRate)} of revenue), the plan returns ${cr(A.rr.cashable)} a year at run-rate and pays back in ${mo(A.payback)}${okPay ? ', inside' : ', OUTSIDE'} the ${lim}-month guardrail.`),
      sec('Scenarios', table(['', ...SCENARIOS.map((k) => SCENARIO_LABEL[k])], [
        ['24-month spend', ...SCENARIOS.map((k) => cr(R.scen[k].s.impl, 2))],
        ['Wastage cut', ...SCENARIOS.map((k) => pct(R.scen[k].sim.rr.wastagePct))],
        ['Run-rate cashable / yr', ...SCENARIOS.map((k) => cr(R.scen[k].sim.rr.cashable))],
        ['Payback', ...SCENARIOS.map((k) => mo(R.scen[k].sim.payback))],
        ['NPV @ ' + pct(s.glob.disc, 0), ...SCENARIOS.map((k) => cr(R.scen[k].sim.npv))],
        ['Peak exposure', ...SCENARIOS.map((k) => cr(R.scen[k].sim.peak))],
      ], { cls: 'tbl-num' })),
      sec('Guardrails', h('ul', { class: 'checks' }, R.checks.map((c) => h('li', {}, h('span', { class: 'led ' + (c.ok ? 'led-on' : 'led-off') }), h('b', {}, c.label), ' ', h('span', { class: 'muted' }, c.detail))))),
      sec('Risk', p(`Break-even: wastage levers can fall to ${R.be.mult === null ? 'n/a' : pct(R.be.mult, 0)} of Base and still meet ${lim} months.`),
        ctx.mc ? p(`Monte Carlo (${ctx.mc.n.toLocaleString()} runs${ctx.mcStale() ? ', inputs changed since' : ''}): ${pct(ctx.mc.pMeet, 0)} chance of meeting the guardrail; payback P10–P90 ${num(ctx.mc.pay.p10, 1)}–${num(ctx.mc.pay.p90, 1)} months; NPV P50 ${cr(ctx.mc.npv.p50)}.`) : p(h('i', {}, 'Run the Monte Carlo in the Risk Lab to add a probability statement.')),
        (() => { const f = simulate(s, sc, { gateFail: true }); return p(`If the month-${s.gate.month} gate fails, wave 2 is not funded: peak exposure ${cr(f.peak)}, payback ${mo(f.payback)}.`); })()),
      sec('Emissions', p(`Intensity ${num(R.em.I0, 3)} → ${num(R.em.I29, 3)} tCO₂e/t (−${pct(R.em.reduction)} vs −${pct(s.case.emTarget, 0)} target; ${R.em.met ? 'met' : 'missed'}). FreshLoop contributes ${pct(R.em.fl / R.em.E)} and the plant energy programme ${pct(R.em.pl / R.em.E)}.`)),
      sec('Key assumptions', table(['Assumption', 'Value'], [
        ['Variable-cost share of wastage value', pct(s.glob.vc, 0)], ['Distributor freshness bonus', pct(s.glob.gs, 0)], ['Logistics spend', pct(s.glob.logPct, 1) + ' of revenue'],
        ['Returns / overproduction / DC / transit cut (' + SCENARIO_LABEL[s.active] + ')', [sc.rR, sc.rO, sc.rD, sc.rT].map((x) => pct(x, 0)).join(' / ')],
        ['Wave 1 coverage; go-live', pct(s.glob.cov1, 0) + '; month ' + s.glob.w1s], ['Discount rate', pct(s.glob.disc, 0)],
      ], { cls: 'tbl-small' })),
    );
    const diffs = diffState(s, defaultState());
    const ch = document.getElementById('changes'); ch.innerHTML = '';
    if (!diffs.length) { ch.append(p('No changes: every input is at its PDF / default value.')); return; }
    const fmtV = (v) => (typeof v === 'number' ? String(+v.toFixed(4)) : String(v).slice(0, 40));
    ch.append(table(['Input', 'Default', 'Now', ''], diffs.map((d) => [labelFor(d.path), fmtV(d.from), fmtV(d.to), h('button', { class: 'btn btn-sm', onclick: () => ctx.revert(d.path) }, 'Revert')]), { cls: 'tbl-small' }));
    el.append(sec(`Changed from the PDF / defaults (${diffs.length})`, h('ul', { class: 'rep-changes' }, diffs.slice(0, 20).map((d) => h('li', {}, `${labelFor(d.path)}: ${fmtV(d.from)} → ${fmtV(d.to)}`)), diffs.length > 20 ? h('li', {}, `…and ${diffs.length - 20} more`) : null)));
  },
});

// order of tabs
export const ORDER = ['dash', 'case', 'asm', 'budget', 'cash', 'sens', 'risk', 'emis', 'waste', 'strat', 'ai', 'road', 'report', 'help'];
VIEWS.sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));
