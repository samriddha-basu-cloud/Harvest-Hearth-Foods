// Case-competition views: Market Analysis, FRESH Framework + time horizons, Judges' Q&A,
// NCR pilot sample-size calculator, and the SIOM hero banner on the dashboard.
import { VIEWS, ORDER } from './views.js';
import { h, win, field, table, setText, num, cr, pct, mo, badge } from './ui.js';
import { chart, PAL, SC_COLOR, gridOpts, arcBorder } from './charts.js';
import { SCENARIO_LABEL } from './defaults.js';
import { simulate, resolveScenario, budgetTotals } from './model.js';
import { icon } from './icons.js';

const grid = (cls, ...kids) => h('div', { class: 'grid ' + cls }, ...kids);
const canvasBox = (id, hgt = 280, label = '') => h('div', { class: 'chart-box', style: { height: hgt + 'px' } }, h('canvas', { id, role: 'img', 'aria-label': label }));
const p = (...k) => h('p', {}, ...k);
const src = (t) => h('div', { class: 'src-line' }, t);
const tag = (t, cls = '') => h('span', { class: 'tag ' + cls }, t);

// ---------------------------------------------------------------- shared calcs
export function pillars(rr, state) {
  const g = state.glob, vc = rr.vc;
  const F = rr.gross.O * vc;
  const R = rr.gross.R * vc * (1 - g.gs);
  const E = rr.gross.D * vc;
  const S = rr.gross.T * vc + rr.log;
  return { F, R, E, S, total: F + R + E + S };
}
// Inverse standard normal (Acklam)
function qnorm(p) {
  const a = [-39.6968302866538, 220.946098424521, -275.928510446969, 138.357751867269, -30.6647980661472, 2.50662827745924];
  const b = [-54.4760987982241, 161.585836858041, -155.698979859887, 66.8013118877197, -13.2806815528857];
  const c = [-0.00778489400243029, -0.322396458041136, -2.40075827716184, -2.54973253934373, 4.37466414146497, 2.93816398269878];
  const d = [0.00778469570904146, 0.32246712907004, 2.445134137143, 3.75440866190742];
  const pl = 0.02425;
  if (p < pl) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > 1 - pl) return -qnorm(1 - p);
  const q = p - 0.5, r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}
export function pilotSize(x) {
  const delta = x.base * x.rel;
  const za = qnorm(1 - x.alpha / 2), zb = qnorm(x.power);
  const nRaw = (2 * (za + zb) ** 2 * x.sd ** 2 * (1 - x.r2)) / (delta ** 2);
  const de = 1 + (x.m - 1) * x.icc;
  const n = Math.ceil(nRaw * de);
  const nAtt = Math.ceil(n / (1 - x.attr));
  return { delta, za, zb, nRaw, de, n, nAtt, ok: x.planned >= nAtt, feasible: 2 * x.planned <= x.pool };
}
export function downside(state) {
  const bt = budgetTotals(state);
  const cons = resolveScenario(state, 'Cons'), base = resolveScenario(state, 'Base');
  const rows = [
    ['Conservative, unmanaged', cons, {}],
    ['Conservative, reserve and contingency held', { ...cons, impl: bt.total, run: bt.run }, {}],
    ['Conservative, held spend, no slip', { ...cons, impl: bt.total, run: bt.run, lag: 0 }, {}],
    ['Conservative, gate fails (no wave 2)', cons, { gateFail: true }],
    ['Base, gate fails (no wave 2)', base, { gateFail: true }],
  ];
  return rows.map(([l, s, o]) => {
    const sim = simulate(state, s, o);
    const spend = o.gateFail ? sim.cost.slice(0, 24).reduce((a, b) => a + b, 0) : s.impl;
    return { label: l, spend, payback: sim.payback, peak: sim.peak, net5: sim.net5, npv: sim.npv };
  });
}

// ---------------------------------------------------------------- MARKET ANALYSIS
const MARKET_STATS = [
  ['247.9 MT', 'India milk output 2024-25; world #1, +3.6% YoY', 'DAHD, Basic Animal Husbandry Statistics 2025'],
  ['₹18.97 tn', 'Indian dairy industry 2024; 12.35% CAGR to 2033', 'IMARC Group, Jan 2025'],
  ['₹64k → ₹2 lakh cr', 'Quick-commerce gross order value, FY25 → FY28', 'CareEdge Advisory, Jul 2025'],
  ['4.85%', "of India's reefer-vehicle requirement in place", 'Grant Thornton Bharat, 2026'],
  ['₹1.53 tn', 'Annual post-harvest food loss in India', 'NABCONS 2022 via ICRIER'],
];
VIEWS.push({
  id: 'market', title: 'Market', icon: 'globe',
  build(ctx) {
    const s = ctx.state;
    return [
      win('Market at a glance: why act now', { icon: 'globe', help: 'External market facts with their sources. These frame the case; the model itself runs on case data only.' },
        h('div', { class: 'stat-row' }, MARKET_STATS.map(([v, l, so]) => h('div', { class: 'stat-card' }, h('div', { class: 'stat-v' }, v), h('div', { class: 'stat-l' }, l), h('div', { class: 'stat-s' }, so))))),
      grid('two',
        win('Growth multiplies waste: the cost of standing still', { icon: 'activity', help: 'Projects revenue at the growth rate you choose. Without FreshLoop wastage stays at today\'s Finance rate; with FreshLoop it falls to the run-rate of the active scenario.' },
          field(s, 'market.growth', { label: 'Harvest Hearth revenue growth per year', unit: 'pct', min: 0, max: 25, slider: true, note: 'Assumption. Dairy market CAGR is 12.35% (IMARC); QC is growing ~3× in two years.' }, ctx.onChange),
          field(s, 'market.years', { label: 'Years ahead', unit: 'int', min: 1, max: 6, step: 1, slider: true, src: 'set' }, ctx.onChange),
          canvasBox('c-mk-grow', 240, 'Wastage with and without FreshLoop'),
          h('div', { id: 'mk-grow', class: 'calc-line' })),
        win('Channel mix and what each channel needs', { icon: 'pie' },
          canvasBox('c-mk-ch', 200, 'Channel mix'),
          h('div', { id: 'mk-ch' }))),
      grid('two',
        win('Category economics: where shelf life bites', { icon: 'package' }, canvasBox('c-mk-cat', 230, 'Wastage rate by category'), h('div', { id: 'mk-cat', class: 'muted small' })),
        win('Competitive position', { icon: 'trophy' },
          table(['Segment', 'How they win', 'Implication for Harvest Hearth'], [
            ['Co-operatives and national brands', 'Milk procurement scale, price, reach', 'Do not compete on price; compete on freshness reliability'],
            ['Premium and D2C challengers', 'Freshness stories in paneer and RTC', 'Prove freshness at shelf with batch QR and day-labels'],
            ['Quick-commerce private labels', 'Data, speed, platform placement', 'Be the most reliable 97% fill supplier; share demand data'],
            [h('b', {}, 'Harvest Hearth (with FreshLoop)'), h('b', {}, 'Reliable freshness at lower wastage cost'), h('b', {}, 'Margin freed to reinvest in QC growth')],
          ], { cls: 'tbl-small' }))),
      win('PESTEL scan: what shapes the next three years', { icon: 'layers' },
        table(['Factor', 'Trend', 'So what for FreshLoop'], [
          ['Political', 'Food-loss reduction on the policy agenda; FSSAI surplus-food rules (2019) enable donation', 'Near-expiry donation SOP in H1; audited wastage ledger'],
          ['Economic', 'Dairy value-added segments growing double digits; lenders tie loans to ESG targets', 'Growth makes the wastage problem bigger every year; FY29 emissions covenant'],
          ['Social', 'Urban consumers shift to quick commerce and smaller, daily baskets', 'Daily replenishment and freshness-tiered allocation to QC'],
          ['Technological', 'Probabilistic forecasting, cloud planning SaaS, cheap GSM loggers and QR', 'Buy the platform, build the shelf-life layer; loggers on risky lanes'],
          ['Environmental', 'Hotter summers stress the cold chain; Scope 1-3 disclosure expectations rise', 'Weather features in models; summer EV test before scale'],
          ['Legal', 'FSSAI labelling and expiry rules; contract terms with distributors', 'Returns Guarantee 2.0 as a contract addendum with notice and opt-in'],
        ], { cls: 'tbl-small' })),
      win('Market sources', { icon: 'book' }, h('ul', { class: 'src-list' },
        h('li', {}, 'Department of Animal Husbandry and Dairying, Basic Animal Husbandry Statistics 2025 (Nov 2025)'),
        h('li', {}, 'IMARC Group via ResearchAndMarkets, India Dairy Market report (Jan 2025)'),
        h('li', {}, 'CareEdge Advisory, Quick-commerce in India (Jul 2025)'),
        h('li', {}, 'Grant Thornton Bharat, India cold chain report (2026)'),
        h('li', {}, 'NABCONS (2022) study on post-harvest losses, cited by ICRIER; UNEP Food Waste Index Report 2024'),
        h('li', {}, 'Harvest Hearth Foods is a fictional company; company figures come from the case brief.'))),
    ];
  },
  update(ctx, R) {
    const s = ctx.state, c = s.case, A = R.scen[s.active].sim;
    const g = s.market.growth, n = Math.round(s.market.years);
    const yrs = Array.from({ length: n + 1 }, (_, i) => i);
    const rev = yrs.map((i) => c.revenue * (1 + g) ** i);
    const rate0 = c.wastage / c.revenue, rate1 = A.rr.newWastageRate;
    const sq = rev.map((r) => r * rate0), fl = rev.map((r) => r * rate1);
    chart('c-mk-grow', {
      type: 'bar',
      data: { labels: yrs.map((i) => 'FY' + (26 + i)), datasets: [{ label: 'Status quo (' + pct(rate0) + ')', data: sq, backgroundColor: PAL.silver }, { label: 'With FreshLoop (' + pct(rate1) + ')', data: fl, backgroundColor: SC_COLOR.Base }] },
      options: { scales: { x: gridOpts({}), y: gridOpts({ beginAtZero: true, title: { display: true, text: 'Wastage, ₹ cr / yr' } }) }, plugins: { tooltip: { callbacks: { label: (i) => i.dataset.label + ': ' + cr(i.raw) } } } },
    });
    const gap = sq[n] - fl[n];
    const el = document.getElementById('mk-grow'); el.innerHTML = '';
    el.append(`By FY${26 + n}, revenue ${cr(rev[n], 0)}: status-quo wastage ${cr(sq[n], 0)} vs ${cr(fl[n], 0)} with FreshLoop at full run-rate, `, h('b', {}, cr(gap, 0) + ' a year avoided'), ` (sales value). Every ₹100 cr of new sales brings ${cr(100 * rate0, 1)} of new wastage at today's rate.`);
    const ch = [['General trade', c.chGT, 'Credit, full returns', 'High'], ['Modern trade', c.chMT, '97% fill, penalties', 'Medium'], ['Quick commerce', c.chQC, 'Daily, small drops, ~3× growth', 'Medium'], ['HoReCa', c.chHoReCa, 'Contract volumes', 'Low']];
    chart('c-mk-ch', {
      type: 'doughnut',
      data: { labels: ch.map((x) => x[0]), datasets: [{ data: ch.map((x) => x[1]), backgroundColor: [SC_COLOR.Base, PAL.maroon, PAL.green, PAL.grey], borderColor: arcBorder() }] },
      options: { cutout: '58%', plugins: { legend: { position: 'right' }, tooltip: { callbacks: { label: (i) => i.label + ': ' + cr(i.raw, 0) + ' (' + pct(i.raw / c.revenue, 0) + ')' } } } },
    });
    const t = document.getElementById('mk-ch'); t.innerHTML = '';
    t.append(table(['Channel', 'Revenue', 'Terms', 'Wastage risk'], ch.map((x) => [x[0], cr(x[1], 0) + ' (' + pct(x[1] / c.revenue, 0) + ')', x[2], x[3]]), { cls: 'tbl-small' }));
    const cats = [['Curd & buttermilk', c.catCurdW, c.catCurdRev], ['Paneer & cheese', c.catPaneerW, c.catPaneerRev], ['Ready-to-cook', c.catRTCW, c.catRTCRev], ['Bakery', c.catBakeryW, c.catBakeryRev]];
    chart('c-mk-cat', {
      type: 'bar',
      data: { labels: cats.map((x) => x[0]), datasets: [{ label: 'Wastage rate', data: cats.map((x) => x[1] / x[2] * 100), backgroundColor: cats.map((x, i) => (i === 2 ? SC_COLOR.Base : PAL.maroon)) }] },
      options: { plugins: { legend: { display: false }, barLabels: { show: true, fmt: (v) => num(v, 1) + '%' } }, scales: { x: gridOpts({}), y: gridOpts({ beginAtZero: true, title: { display: true, text: '% of category revenue' } }) } },
    });
    setText('mk-cat', `Ready-to-cook has the highest rate but the smallest pool (${cr(c.catRTCW, 0)}). FreshLoop prioritises by decision type (returns, overproduction, DC) rather than category; categories set shelf-life parameters in the optimiser.`);
  },
});

// ---------------------------------------------------------------- FRESH FRAMEWORK + TIME HORIZONS
const INITIATIVES = [
  ['FEFO day-labels in all 9 DCs', 'E', 'H1', '1-3', 'No', 'DC Heads', 'Aged stock %', 'q1'],
  ['Single wastage ledger agreed with Finance', 'H', 'H1', '1-2', 'No', 'CFO', 'Ledger signed', 'q1'],
  ['Distributor council co-designs Returns Guarantee 2.0', 'R', 'H1', '1-5', 'No', 'Sales Director', 'Council agreement', 'q1'],
  ['Near-expiry and FSSAI donation SOP', 'E', 'H1', '2-3', 'No', 'Sustainability lead', 'Tonnes recovered', 'q1'],
  ['Data audit, confidence scores; model in shadow mode', 'F', 'H1', '1-3', 'Yes', 'Head of Planning', 'Backtest WAPE', 'q2'],
  ['Suggested orders live in NCR (treatment vs control)', 'R', 'H2', '7-12', 'Yes', 'Sales Director', 'Returns −15% vs control', 'q2'],
  ['Shelf-life-aware production and allocation plan', 'F', 'H2', '7-12', 'Yes', 'Plant Heads', 'Overproduction %', 'q2'],
  ['New fleet tariff + loggers on risky lanes', 'S', 'H2', '6-12', 'Partly', 'Logistics Head', 'Tariff sign-up', 'q2'],
  ['Batch QR on lines + FEFO scanning in NCR DCs', 'E', 'H2', '6-12', 'No', 'CIO / DC Heads', 'Scan rate > 95%', 'q3'],
  ['Planner workbench with explanations; sales incentive switch', 'H', 'H2', '6-12', 'Yes', 'Head of Planning', 'Overrides < 20%', 'q2'],
  ['Jaipur and Ludhiana roll-out', 'F', 'H3', '13-20', 'Yes', 'COO', 'Run-rate ≥ 75% of base', 'q3'],
  ['Network routing and load consolidation', 'S', 'H3', '16-21', 'Yes', 'Logistics Head', 'Km / trip, fill', 'q3'],
  ['Internal team owns models; audited MRV', 'H', 'H3', '18-24', 'Partly', 'CIO / CFO', 'Assurance opinion', 'q4'],
  ['EV scale-out, plant solar PPA, agentic execution', 'S', 'Beyond 24', '24+', 'Partly', 'Board', 'Summer test passed', 'q4'],
];
const PILLAR = { F: 'Forecast with ranges', R: 'Returns reform', E: 'Execute fresh', S: 'Ship smarter', H: 'Human in the loop' };
VIEWS.push({
  id: 'fresh', title: 'Framework', icon: 'grid',
  build(ctx) {
    const pill = (k, desc) => h('div', { class: 'pillar' + (k === 'H' ? ' pillar-h' : '') }, h('div', { class: 'pl-top' }, h('span', { class: 'pl-letter' }, k), h('b', {}, PILLAR[k])), h('div', { class: 'pl-desc' }, desc), h('div', { class: 'pl-val', id: 'pl-' + k }));
    return [
      win('FRESH: the framework behind FreshLoop', { icon: 'grid', help: 'Four value pillars and one governance pillar. Pillar values are the live run-rate cashable benefit of the active scenario; they add up to the dashboard run-rate.' },
        h('div', { class: 'pillars' },
          pill('F', 'LightGBM quantile demand (P10/P50/P90) feeds a lot-sizing plan for plants'),
          pill('R', 'Suggested orders, Returns Guarantee 2.0 and sell-through incentives'),
          pill('E', 'FEFO day-labels, batch QR and freshness-tiered allocation to MT and QC'),
          pill('S', 'Load consolidation, locked-window routing, cold-chain alerts, new fleet tariff'),
          pill('H', 'Explanations, decision rights, override scoring and stage gates')),
        h('div', { class: 'calc-line', id: 'pl-sum' }),
        canvasBox('c-fresh', 170, 'Pillar values')),
      win('Time-frame classification of solutions', { icon: 'calendar', help: 'Every initiative classified by horizon. H1 quick wins need little or no AI and start saving money inside 90 days.' },
        h('div', { class: 'horizons' },
          ['H1', 'H2', 'H3', 'B'].map((k) => h('div', { class: 'hz hz-' + k }, h('div', { class: 'hz-h', id: 'hz-h-' + k }), h('div', { class: 'hz-b', id: 'hz-b-' + k }), h('ul', { id: 'hz-l-' + k })))),
        table(['Initiative', 'Pillar', 'Horizon', 'Months', 'Needs AI', 'Owner', 'KPI'], INITIATIVES.map((r) => [r[0], tag(r[1], 'tag-p'), tag(r[2], 'tag-' + r[2].slice(0, 2)), r[3], r[4], r[5], r[6]]), { cls: 'tbl-small' })),
      grid('two',
        win('Impact vs effort', { icon: 'target' },
          h('div', { class: 'ie-grid' },
            [['q2', 'Big bets', 'High impact · high effort'], ['q1', 'Quick wins', 'High impact · low effort'], ['q4', 'Later / optional', 'Lower impact · high effort'], ['q3', 'Enablers', 'Lower impact · moderate effort']].map(([q, t, sub]) =>
              h('div', { class: 'ie-q ie-' + q }, h('div', { class: 'ie-t' }, t), h('div', { class: 'ie-s' }, sub), h('div', { class: 'ie-chips' }, INITIATIVES.filter((r) => r[7] === q).map((r) => h('span', { class: 'chip', title: r[0] }, r[1] + ' · ' + r[0].split(/[;(]/)[0].slice(0, 34))))))),
          p(h('span', { class: 'muted small' }, 'Placement is a team judgement; impact = share of the ₹90 cr pool addressed, effort = cost, change and integration.'))),
        win('Decision loop and AI boundaries', { icon: 'cpu' },
          h('ol', { class: 'loop' },
            h('li', {}, h('b', {}, 'Data + confidence score'), ' — every input scored; low confidence falls back to rules'),
            h('li', {}, h('b', {}, 'Predict'), ' — LightGBM quantiles (predictive AI)'),
            h('li', {}, h('b', {}, 'Optimise'), ' — newsvendor + MILP / VRP with the 97% fill rate as a hard constraint (prescriptive)'),
            h('li', {}, h('b', {}, 'Explain'), ' — SHAP drivers; GenAI only phrases the reason, never sets a number'),
            h('li', {}, h('b', {}, 'Approve by exception'), ' — planners, distributors and dispatchers can edit with a reason code'),
            h('li', {}, h('b', {}, 'Execute and learn'), ' — ERP, distributor app, TMS; overrides and actuals retrain monthly')),
          h('div', { class: 'note-box' }, h('b', {}, 'Buy the platform, build the edge. '), 'A proven demand-planning and replenishment SaaS (Blue Yonder-class, chosen by RFQ) does the heavy lifting. We build only about a quarter: the shelf-life optimiser, the returns engine and the explanations.'))),
    ];
  },
  update(ctx, R) {
    const s = ctx.state, A = R.scen[s.active].sim, P = pillars(A.rr, s);
    [['F', P.F], ['R', P.R], ['E', P.E], ['S', P.S]].forEach(([k, v]) => setText('pl-' + k, cr(v) + ' / yr'));
    setText('pl-H', 'Enabler: makes the other four happen');
    setText('pl-sum', `F + R + E + S = ${cr(P.total, 2)} a year, which ties to the ${SCENARIO_LABEL[s.active]} run-rate cashable benefit of ${cr(A.rr.cashable, 2)}.`);
    chart('c-fresh', {
      type: 'bar',
      data: { labels: ['F Forecast', 'R Returns', 'E Execute', 'S Ship'], datasets: [{ data: [P.F, P.R, P.E, P.S], backgroundColor: [PAL.maroon, SC_COLOR.Base, PAL.maroon, PAL.grey] }] },
      options: { indexAxis: 'y', plugins: { legend: { display: false }, barLabels: { show: true, fmt: (v) => '₹' + num(v, 1) + ' cr' } }, scales: { x: gridOpts({ beginAtZero: true, grace: '12%', title: { display: true, text: '₹ cr / yr at run-rate' } }), y: gridOpts({}) } },
    });
    const bt = R.bt;
    const H = { H1: ['H1 · QUICK WINS', '0-3 months', bt.y1 * 3 / 12], H2: ['H2 · CORE BUILD', '4-12 months', bt.y1 * 9 / 12], H3: ['H3 · SCALE', '13-24 months', bt.y2], B: ['BEYOND 24', 'separately funded', null] };
    Object.entries(H).forEach(([k, [t, m, b]]) => {
      setText('hz-h-' + k, t);
      setText('hz-b-' + k, m + (b !== null ? ' · ' + cr(b, 2) : ''));
      const ul = document.getElementById('hz-l-' + k); ul.innerHTML = '';
      INITIATIVES.filter((r) => (k === 'B' ? r[2] === 'Beyond 24' : r[2] === k)).forEach((r) => ul.append(h('li', {}, h('b', {}, r[1] + ' '), r[0])));
    });
  },
});

// ---------------------------------------------------------------- JUDGES' Q&A
const FEEDBACK = [
  ['Monthly cash-flow build-up behind the 24.4-month payback', 'Month-by-month benefit, cost and cumulative chart', 'Deck slide 7 · Cash Flow tab · Excel CashFlow'],
  ['Downside protection for the 41-month conservative case', 'Managed-downside table below; reserve, slip and gate levers', 'Deck slides 7, A6 · this tab · Risk Lab'],
  ['Separate FreshLoop from plant-energy emissions', 'FreshLoop 6.0 pts vs plant plan 10.5 pts, separately funded', 'Deck slides 8, A7 · Emissions tab'],
  ['Emissions buffer too thin (16,547 vs 16,500 t)', 'Plant RE 35% + EE 6% gives 16.5% vs 15%: 1.5-pt (~1,690 t) buffer', 'Deck slide 8 · Excel Emissions'],
  ['WAPE, bias, FVA and adoption targets', 'Gate-linked targets for m6 / m12 / m24 with owners', 'Deck slides 5, A3 · this tab'],
  ['Cold-start handling', 'Analogue SKUs, launch curves, P40 cap for new distributors', 'Deck slides 5, A4'],
  ['Pilot treatment/control design and sample size', '270 vs 270 by beat, DiD, power calculation', 'Deck slides 9, A4 · Roadmap tab calculator'],
  ['Returns Guarantee 2.0 disputes and exceptions', 'Exceptions list, 48h / 72h / 7-day dispute clock, regional panel', 'Deck slide 6 · this tab'],
  ['Dependencies, vendor selection, integration ownership', 'Dependency dates, RFQ criteria, CIO + SI accountable', 'Deck slides 5, A9'],
  ['Governance accountability and stop/go', 'Named KPI owners, 30-day fix plan, Board stop-or-redirect', 'Deck slides 9, A8 · this tab'],
  ['Phase budgets did not tie to tranche 1 (8.70 vs 8.65)', 'H1 ₹2.16 + H2 ₹6.49 = ₹8.65 cr exactly', 'Deck slide 9 · Framework tab'],
  ['₹18 cr headline vs ₹16.8 cr committed', 'Always stated as ₹16.8 cr committed + ₹1.2 cr Board reserve = ₹18 cr ceiling', 'Every slide and tab'],
];
VIEWS.push({
  id: 'qa', title: "Judges' Q&A", icon: 'help',
  build(ctx) {
    const qa = (q, id) => h('details', { class: 'qa' }, h('summary', {}, q), h('div', { class: 'qa-a', id }));
    return [
      win('Round 2 feedback: what we changed and where to find it', { icon: 'check', help: 'Every improvement the judges asked for, the response, and where it now lives. Nothing in the core strategy changed.' },
        table(['Judge asked for', 'Our response', 'Where'], FEEDBACK, { cls: 'tbl-small' })),
      win('Likely judge questions (answers use live model numbers)', { icon: 'users' },
        qa('Q1. The conservative case misses the 30-month guardrail. Why should the Board still approve?', 'qa1'),
        qa('Q2. How do you estimate sell-through for the 82% of outlets with no data?', 'qa2'),
        qa('Q3. What if distributors reject Returns Guarantee 2.0?', 'qa3'),
        qa('Q4. Who funds the emissions points FreshLoop does not deliver?', 'qa4'),
        qa('Q5. Why build anything rather than implement an existing planning platform?', 'qa5')),
      win('Downside protection: the levers the Board keeps', { icon: 'scale', help: 'Conservative case variants recalculated live. Gate failure means wave 2 is not funded; year-2 spend shrinks to recurring lines.' }, h('div', { id: 'qa-down' })),
      grid('two',
        win('Returns Guarantee 2.0: rules and disputes', { icon: 'book' },
          h('ul', { class: 'rules' },
            h('li', {}, h('b', {}, 'Credit: '), '100% up to the suggested order + 10%; 50% above it.'),
            h('li', {}, h('b', {}, 'Always 100%: '), 'quality or cold-chain damage (batch QR + logger), recalls, company launches and promotions (first 8 weeks), force majeure.'),
            h('li', {}, h('b', {}, 'Dispute clock: '), 'claim in app with photo and batch QR within 48 h → automatic check in 72 h → regional panel (Sales, Finance, distributor-council member) within 7 days; quarterly true-up.'),
            h('li', {}, h('b', {}, 'Contract: '), 'addendum with 90-day notice; opt-in first in NCR; 6-month no-worse-off top-up.'),
            h('li', {}, h('b', {}, 'Upside: '), 'freshness bonus = ', h('span', { id: 'qa-gs' }), ' of the returns saving; credit notes in 7 days.'))),
        win('AI validation and adoption targets', { icon: 'ruler' },
          table(['KPI', 'Baseline', 'M6', 'M12', 'M24', 'Owner'], [
            ['WAPE (SKU × distributor × week)', h('span', { id: 'qa-wape' }), '≤ 29%', '≤ 25%', '≤ 22%', 'Head of Planning'],
            ['Bias by channel', 'n/a', '±5%', '±3%', '±3%', 'Data lead'],
            ['P10-P90 coverage', 'n/a', '75-85%', '78-82%', '78-82%', 'Data lead'],
            ['Forecast value-add vs naive', 'n/a', '+9 pts', 'overrides ≥ 0', 'same', 'Head of Planning'],
            ['Override rate', h('span', { id: 'qa-ovr' }), '< 35%', '< 20%', '< 15%', 'COO'],
            ['Suggested-order acceptance', '0%', '> 50%', '> 70%', '> 75%', 'Sales Director'],
            ['MT + QC fill rate', '97%', '≥ 97%', '≥ 97%', '≥ 97%', 'COO'],
          ], { cls: 'tbl-small' }))),
      win('Governance and accountability', { icon: 'flag' },
        grid('three',
          h('div', { class: 'gov' }, h('b', {}, 'Who owns what'), p('COO owns the programme. CFO co-owns the benefit ledger. CIO owns integration with the chosen SI partner. Sales Director owns Returns Guarantee 2.0. Each KPI has one named owner.')),
          h('div', { class: 'gov' }, h('b', {}, 'Rhythm'), p('Monthly steering (COO chair). Fortnightly model-risk review approves releases. Finance reconciles the ledger monthly. Quarterly Board review. Distributor council quarterly.')),
          h('div', { class: 'gov' }, h('b', {}, 'Missed KPI → stop/go'), p('A missed gate KPI triggers a 30-day remediation plan. Two consecutive misses go to the Board as a stop-or-redirect decision. Tranche 2 and the reserve are released only by Board resolution.'))),
        table(['Critical dependency', 'Due', 'Owner'], [['ERP data extract signed', 'Week 4', 'CIO'], ['Platform RFQ → vendor chosen', 'Week 10', 'CIO / Procurement'], ['SI kick-off and integration plan', 'Month 3', 'CIO'], ['Council agrees Guarantee 2.0', 'Month 5', 'Sales Director'], ['App live with 90% of NCR distributors', 'Month 6', 'Sales Ops'], ['Fleet tariff signed', 'Month 9', 'Logistics Head']], { cls: 'tbl-small' })),
    ];
  },
  update(ctx, R) {
    const s = ctx.state, c = s.case, sc = R.scen;
    const D = downside(s);
    const el = document.getElementById('qa-down'); el.innerHTML = '';
    el.append(table(['Case', '24-month spend', 'Payback', 'Peak cash at risk', '5-yr net', 'NPV'], D.map((d) => [d.label, cr(d.spend, 1), mo(d.payback), cr(d.peak, 1), cr(d.net5, 1), cr(d.npv, 1)]), { cls: 'tbl-num tbl-small' }));
    el.append(p(h('span', { class: 'muted small' }, 'Conservative stacks every downside at once (levers at 60% of base, a 3-month slip, the full ceiling spent). Run the Monte Carlo on the Risk Lab tab to see how rare that is.')));
    const fill = (id, ...kids) => { const x = document.getElementById(id); x.innerHTML = ''; x.append(...kids); };
    const cons = sc.Cons.sim, base = sc.Base.sim;
    const mcLine = ctx.mc ? `In the Monte Carlo, ${pct(ctx.mc.pMeet, 0)} of runs pay back within ${c.paybackLimit} months.` : 'Run the Monte Carlo (Risk Lab) to see the share of outcomes inside 30 months; with defaults it is about 76%, P90 32 months.';
    fill('qa1', p(`Base pays back in ${mo(base.payback)} with NPV ${cr(base.npv)}. Conservative takes ${mo(cons.payback)} but keeps a positive NPV of ${cr(cons.npv)}, and it needs every downside to happen together. ${mcLine}`), p(`The Board keeps three levers: hold the ₹${num(s.case.budgetCap - R.bt.total, 1)} cr reserve (${mo(D[1].payback)}), start shadow mode early to remove the slip (${mo(D[2].payback)}), and the month-${s.gate.month} gate, which stops wave 2 if NCR fails and caps cash at risk at ${cr(D[3].peak, 1)}.`));
    fill('qa2', p(`Only ${pct(c.retailerData, 0)} of outlets share data. Model M2 learns sell-through from that panel plus distributor invoices, returns and outlet attributes, then estimates the rest with a confidence score. A 2% outlet audit each month checks the estimates. Low-confidence outlets get wider ranges and rule-based orders, never an aggressive cut.`), p('Data coverage grows through the distributor app, MT/QC portal feeds and WhatsApp ordering for paper-based distributors.'));
    const noRG = simulate(s, { ...resolveScenario(s, 'Base'), rR: s.scen.Base.rR * 0.4 });
    fill('qa3', p('Adoption is opt-in first in NCR, with a no-worse-off top-up for six months, faster credit and a freshness bonus. Genuine quality problems are always fully credited, and disputes have a clock and a neutral panel.'), p(`Fallback: if acceptance stays below 50%, run suggested orders without the credit change. With the returns cut at 40% of base, payback becomes ${mo(noRG.payback)}; still inside the guardrail because overproduction, DC and logistics savings do not depend on the reform.`));
    fill('qa4', p(`FreshLoop delivers ${pct(R.em.fl / R.em.E)} through consolidation, routing, cold-chain efficiency and avoided overproduction. The rest comes from a plant energy plan (${pct(s.em.reShare, 0)} renewable electricity through a third-party solar PPA, ${pct(s.em.eeShare, 0)} efficiency): ${pct(R.em.pl / R.em.E)}. Total −${pct(R.em.reduction)} vs −${pct(c.emTarget, 0)}.`), p('The plant plan is a separate Board paper. A RESCO or open-access PPA needs no upfront capex, efficiency comes from maintenance capex, and the owner is the Head of Manufacturing with the Sustainability lead. No FreshLoop money is used.'));
    fill('qa5', p('We do implement an existing platform: about three quarters of the capability (demand sensing, replenishment, load building) is bought as SaaS, chosen by RFQ. Off-the-shelf tools do not model Harvest Hearth\'s returns contract, shelf-life by channel or the distributor incentive, which is where the Jaipur pilot failed.'), p('So we build only that layer: the shelf-life order optimiser, the returns engine and the explanations. It is about ₹2.4 cr of the budget and becomes internal IP.'));
    setText('qa-gs', pct(s.glob.gs, 0));
    setText('qa-wape', pct(c.forecastErr, 0));
    setText('qa-ovr', pct(c.overrideRate, 0));
  },
});

// ---------------------------------------------------------------- PILOT CALCULATOR (added to the Roadmap tab)
const road = VIEWS.find((v) => v.id === 'road');
if (road) {
  const ob = road.build, ou = road.update;
  road.build = (ctx) => {
    const s = ctx.state, f = (k, label, unit, o = {}) => field(s, 'exp.' + k, { label, unit, ...o }, ctx.onChange);
    return [...ob(ctx),
      win('NCR pilot design: treatment vs control sample size', { icon: 'users', help: 'Two-arm comparison of distributor return rates with a baseline covariate (difference-in-differences), randomised by sales beat. Matches the Pilot design sheet in the Excel model.' },
        grid('two',
          h('div', {},
            f('base', 'Baseline return rate (% of invoice)', 'pct', { min: 0.5, max: 10, step: 0.1, src: 'pdf', note: '₹42.3 cr returns ÷ ₹1,150 cr revenue' }),
            f('sd', 'Std deviation across distributors', 'pct', { min: 0.5, max: 6, step: 0.1 }),
            f('rel', 'Reduction to detect (month-9 gate)', 'pct', { min: 5, max: 40, step: 1, slider: true }),
            f('power', 'Power', 'pct', { min: 60, max: 95, step: 1, src: 'set' }),
            f('alpha', 'Significance (two-sided)', 'pct', { min: 1, max: 10, step: 0.5, src: 'set' })),
          h('div', {},
            f('r2', 'Variance explained by baseline (R²)', 'pct', { min: 0, max: 90, step: 5 }),
            f('m', 'Distributors per beat (cluster)', 'int', { min: 1, max: 30, step: 1 }),
            f('icc', 'Intra-cluster correlation', 'num', { min: 0, max: 0.5, step: 0.01 }),
            f('attr', 'Attrition / opt-out', 'pct', { min: 0, max: 50, step: 1 }),
            f('planned', 'Planned distributors per arm', 'int', { min: 20, max: 600, step: 10 }),
            f('pool', 'NCR distributors available', 'int', { min: 100, max: 2400, step: 10, note: 'Assumption: ~40% of ~2,400' }))),
        h('div', { id: 'exp-out' })),
    ];
  };
  road.update = (ctx, R) => {
    ou(ctx, R);
    const x = ctx.state.exp, r = pilotSize(x);
    const el = document.getElementById('exp-out'); if (!el) return;
    el.innerHTML = '';
    el.append(h('div', { class: 'stat-row' },
      h('div', { class: 'stat-card' }, h('div', { class: 'stat-v' }, num(r.n, 0)), h('div', { class: 'stat-l' }, 'needed per arm incl. design effect ' + num(r.de, 2))),
      h('div', { class: 'stat-card' }, h('div', { class: 'stat-v' }, num(r.nAtt, 0)), h('div', { class: 'stat-l' }, 'needed after ' + pct(x.attr, 0) + ' attrition')),
      h('div', { class: 'stat-card' + (r.ok ? ' ok' : ' bad') }, h('div', { class: 'stat-v' }, num(x.planned, 0)), h('div', { class: 'stat-l' }, r.ok ? 'planned per arm: adequately powered' : 'planned per arm: UNDER-POWERED')),
      h('div', { class: 'stat-card' + (r.feasible ? '' : ' bad') }, h('div', { class: 'stat-v' }, pct(2 * x.planned / x.pool, 0)), h('div', { class: 'stat-l' }, 'of NCR distributors in the pilot'))));
    el.append(p(h('span', { class: 'muted small' }, `Detects ${pct(x.base, 1)} → ${pct(x.base - r.delta, 2)} (δ ${num(r.delta * 100, 2)} pp). n = 2(z${'α/2'} + zβ)² σ² (1 − R²) / δ² = ${num(r.nRaw, 0)}, × design effect 1 + (m − 1) × ICC. Randomise by beat, stratify on size, channel mix and 12-week baseline returns; estimate with difference-in-differences and beat-clustered standard errors; CFO signs the metrics before go-live.`)));
  };
}

// ---------------------------------------------------------------- DASHBOARD HERO (SIOM banner)
const dash = VIEWS.find((v) => v.id === 'dash');
if (dash) {
  const ob = dash.build, ou = dash.update;
  dash.build = (ctx) => [
    h('section', { class: 'hero' },
      h('div', { class: 'hero-l' },
        h('img', { class: 'hero-logo', src: '/siom-logo-white.png', alt: 'Symbiosis Institute of Operations Management, Nashik' }),
        h('div', { class: 'hero-k' }, 'CHAIN REACTION 2026 · ROUND 2 · TEAM RANGERS'),
        h('h1', {}, 'FreshLoop: make the shelf pull, not the plant push'),
        h('p', { id: 'hero-ask' }),
        h('div', { class: 'hero-team' }, h('b', {}, 'Team Rangers'), ' · Girish Pandey (Team Leader) · Souraj Roy · Samriddha Basu')),
      h('div', { class: 'hero-r', id: 'hero-kpis' })),
    ...ob(ctx),
  ];
  dash.update = (ctx, R) => {
    ou(ctx, R);
    const s = ctx.state, A = R.scen[s.active].sim;
    setText('hero-ask', `Approve ${cr(R.bt.total, 1)} committed in two tranches (${cr(R.bt.y1, 2)} now, ${cr(R.bt.y2, 2)} on month-${s.gate.month} evidence) within the ${cr(s.case.budgetCap, 0)} ceiling, with ${cr(s.case.budgetCap - R.bt.total, 1)} held by the Board.`);
    const k = document.getElementById('hero-kpis'); k.innerHTML = '';
    [[cr(A.rr.grossTotal, 1), 'wastage avoided / yr'], [mo(A.payback), 'payback (' + SCENARIO_LABEL[s.active] + ')'], [cr(A.npv, 1), '5-yr NPV'], ['−' + pct(R.em.reduction, 1), 'emissions intensity FY29']].forEach(([v, l]) => k.append(h('div', { class: 'hero-kpi' }, h('b', {}, v), h('span', {}, l))));
  };
}

// ---------------------------------------------------------------- order
ORDER.splice(0, ORDER.length, 'dash', 'market', 'case', 'strat', 'fresh', 'asm', 'budget', 'cash', 'sens', 'risk', 'emis', 'waste', 'ai', 'road', 'qa', 'report', 'help');
VIEWS.sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));
