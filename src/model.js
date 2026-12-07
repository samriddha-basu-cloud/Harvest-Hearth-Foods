// FreshLoop calculation engine. Pure functions, no DOM.
// Mirrors HarvestHearth_FreshLoop_Financial_Model.xlsx formula-for-formula.

import { SCENARIOS } from './defaults.js';

export const sum = (a) => a.reduce((x, y) => x + y, 0);

export function budgetTotals(state) {
  const y1 = sum(state.budget.map((b) => +b.y1 || 0));
  const y2 = sum(state.budget.map((b) => +b.y2 || 0));
  const byNature = {};
  state.budget.forEach((b) => { byNature[b.nature] = (byNature[b.nature] || 0) + (+b.y1 || 0) + (+b.y2 || 0); });
  const run = sum(state.runCost.map((r) => +r.v || 0));
  return { y1, y2, total: y1 + y2, reserve: state.case.budgetCap - (y1 + y2), byNature, run };
}

// Resolve a scenario's linked fields (impl/run linked to budget sheet)
export function resolveScenario(state, key, overrides = {}) {
  const bt = budgetTotals(state);
  const s = { ...state.scen[key] };
  if (s.implLinked) s.impl = bt.total;
  if (s.runLinked) s.run = bt.run;
  return { ...s, ...overrides };
}

export function logisticsSpend(state) {
  return state.case.revenue * state.glob.logPct;
}
export function kmRetention(state) {
  return (1 - state.case.tplShare) + state.case.tplShare * (1 - state.glob.partnerShare);
}

// Run-rate (full adoption) benefits for one parameter set
export function runRate(state, s, vcOverride) {
  const c = state.case, g = state.glob;
  const vc = vcOverride ?? s.vc ?? g.vc;
  const base = {
    R: c.wastage * c.shareReturns,
    O: c.wastage * c.shareOverprod,
    D: c.wastage * c.shareDC,
    T: c.wastage * c.shareTransit,
  };
  const gross = { R: base.R * s.rR, O: base.O * s.rO, D: base.D * s.rD, T: base.T * s.rT };
  const grossTotal = gross.R + gross.O + gross.D + gross.T;
  const cashW = grossTotal * vc;
  const bonus = gross.R * vc * g.gs;
  const LOG = logisticsSpend(state);
  const logKm = LOG * g.varShare * s.km * kmRetention(state);
  const logTrip = LOG * (1 - g.varShare) * s.trip * g.tripRet;
  const logGross = LOG * (g.varShare * s.km + (1 - g.varShare) * s.trip);
  const core = c.wastage * vc * (c.shareReturns * s.rR * (1 - g.gs) + c.shareOverprod * s.rO + c.shareTransit * s.rT);
  const dc = c.wastage * vc * c.shareDC * s.rD;
  const log = logKm + logTrip;
  const cashable = cashW - bonus + log;
  return {
    base, gross, grossTotal, cashW, bonus, logKm, logTrip, logGross, LOG, core, dc, log, cashable,
    net: cashable - s.run,
    wastagePct: grossTotal / c.wastage,
    newWastageRate: (c.wastage - grossTotal) / c.revenue,
    vc,
  };
}

const ramp = (m, s, f, lag) => (m < s + lag ? 0 : Math.min(1, (m - s - lag + 1) / (f - s + 1)));

// Monthly simulation (months 1..N)
export function simulate(state, s, opts = {}) {
  const g = state.glob;
  const bt = budgetTotals(state);
  const N = opts.months || g.months || 60;
  const rr = runRate(state, s, opts.vc);
  const lag = s.lag || 0;
  // Stage gate failed: wave 2 never goes live; year-2 spend shrinks to recurring lines x keepShare
  const gateFail = !!opts.gateFail;
  const recurringY2 = sum(state.budget.filter((b) => b.nature === 'Recurring').map((b) => +b.y2 || 0)) * (state.gate?.keepShare ?? 1);
  const y2 = gateFail ? recurringY2 : bt.y2;
  const w2 = gateFail ? 0 : 1;
  const months = [], core = [], dcR = [], logR = [], ben = [], cost = [], net = [], cum = [], pv = [];
  let c = 0, pay = null, npv = 0, peak = 0, peakM = 0;
  for (let m = 1; m <= N; m++) {
    const cr = g.cov1 * ramp(m, g.w1s, g.w1f, lag) + w2 * (1 - g.cov1) * ramp(m, g.w2s, g.w2f, lag);
    const dr = Math.max(cr, m >= g.qws + lag ? g.qw : 0);
    const lr = g.cov1 * ramp(m, g.l1s, g.l1f, lag) + w2 * (1 - g.cov1) * ramp(m, g.l2s, g.l2f, lag);
    const b = (rr.core * cr + rr.dc * dr + rr.log * lr) / 12;
    const scale = bt.total > 0 ? s.impl / bt.total : 0;
    const runAfter = gateFail ? s.run * g.cov1 + (s.run - s.run * g.cov1) * 0.5 : s.run; // wave-1-only run cost (assumption: half the scale cost saved)
    const k = m <= 12 ? (bt.y1 * scale) / 12 : m <= 24 ? (y2 * scale) / 12 : runAfter / 12;
    const n = b - k;
    const prev = c;
    c += n;
    if (pay === null && m > 1 && c >= 0 && prev < 0) pay = m - 1 + -prev / n;
    const p = n / Math.pow(1 + g.disc, m / 12);
    npv += p;
    if (c < peak) { peak = c; peakM = m; }
    months.push(m); core.push(cr); dcR.push(dr); logR.push(lr); ben.push(b); cost.push(k); net.push(n); cum.push(c); pv.push(p);
  }
  if (pay === null && peak >= 0) pay = 0; // never under water
  const at = (m) => (m <= N ? cum[m - 1] : null);
  const net5 = cum[N - 1];
  const years = [];
  for (let y = 0; y < Math.ceil(N / 12); y++) {
    const sl = (arr) => sum(arr.slice(y * 12, y * 12 + 12));
    years.push({ year: y + 1, ben: sl(ben), cost: sl(cost), net: sl(net), cum: cum[Math.min(N, (y + 1) * 12) - 1] });
  }
  return {
    rr, months, core, dc: dcR, log: logR, ben, cost, net, cum, pv,
    payback: pay, npv, net5, roi: s.impl > 0 ? net5 / s.impl : 0,
    peak, peakM, cum24: at(24), cum36: at(36), ben24: sum(ben.slice(0, 24)), years,
  };
}

export function allScenarios(state) {
  const out = {};
  for (const k of SCENARIOS) {
    const s = resolveScenario(state, k);
    out[k] = { s, sim: simulate(state, s) };
  }
  return out;
}

// One-at-a-time sensitivity around the Base scenario
export function sensitivity(state) {
  const base = resolveScenario(state, 'Base');
  const mult = (m) => ({ ...base, rR: base.rR * m, rO: base.rO * m, rD: base.rD * m, rT: base.rT * m });
  const cases = [
    { label: 'Wastage levers x 0.7', s: mult(0.7) },
    { label: 'Wastage levers x 1.2', s: mult(1.2) },
    { label: 'Variable-cost share 60%', s: base, vc: 0.6 },
    { label: 'Variable-cost share 80%', s: base, vc: 0.8 },
    { label: 'Adoption delayed 3 months', s: { ...base, lag: (base.lag || 0) + 3 } },
    { label: 'Adoption delayed 6 months', s: { ...base, lag: (base.lag || 0) + 6 } },
    { label: `Spend = full Rs ${state.case.budgetCap} cr ceiling`, s: { ...base, impl: state.case.budgetCap } },
    { label: 'No logistics savings', s: { ...base, km: 0, trip: 0 } },
    { label: 'Returns reform fails (returns lever 8%)', s: { ...base, rR: 0.08 } },
  ];
  return cases.map((c) => {
    const sim = simulate(state, c.s, { vc: c.vc });
    return { label: c.label, payback: sim.payback, net5: sim.net5, npv: sim.npv };
  });
}

// Smallest multiplier on all wastage levers that still meets the payback limit (bisection)
export function breakEven(state, key = 'Base') {
  const s0 = resolveScenario(state, key);
  const limit = state.case.paybackLimit;
  const pb = (m) => simulate(state, { ...s0, rR: s0.rR * m, rO: s0.rO * m, rD: s0.rD * m, rT: s0.rT * m }).payback;
  const ok = (m) => { const p = pb(m); return p !== null && p <= limit; };
  if (!ok(3)) return { mult: null };
  if (ok(0)) return { mult: 0 };
  let lo = 0, hi = 3;
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (ok(mid)) hi = mid; else lo = mid; }
  const rr = runRate(state, { ...s0, rR: s0.rR * hi, rO: s0.rO * hi, rD: s0.rD * hi, rT: s0.rT * hi });
  return { mult: hi, wastagePct: rr.wastagePct };
}

// Emissions intensity bridge (FY29, plants + outbound logistics, per tonne dispatched)
export function emissions(state, key = 'Base') {
  const c = state.case, e = state.em;
  const s = resolveScenario(state, key);
  const tonnes = {
    curd: (c.catCurdRev * 1e7) / (e.realCurd * 1000),
    paneer: (c.catPaneerRev * 1e7) / (e.realPaneer * 1000),
    rtc: (c.catRTCRev * 1e7) / (e.realRTC * 1000),
    bakery: (c.catBakeryRev * 1e7) / (e.realBakery * 1000),
  };
  const T = tonnes.curd + tonnes.paneer + tonnes.rtc + tonnes.bakery;
  const E = c.emLogistics + c.emPlant;
  const I0 = T > 0 ? E / T : 0;
  const L = c.emLogistics, P = c.emPlant;
  const cons = L * s.trip * e.loadFactor;
  const route = (L - cons) * s.km * e.routeCoverage;
  const reefer = (L - cons - route) * e.reefer;
  const over = s.rO * (c.wastage * c.shareOverprod / c.revenue) * P * e.plantVariable;
  const evPerDay = e.evDieselL * e.dieselEF - e.evKwhKm * e.evKmDay * e.evLoss * e.gridEF; // kg/van/day
  const ev = (e.evAdd * 365 * evPerDay) / 1000;
  const re = P * e.scope2Share * e.reShare;
  const ee = (P - re) * e.eeShare;
  const levers = [
    { key: 'cons', label: 'Load consolidation', short: 'Consolidation', t: cons, group: 'FreshLoop' },
    { key: 'route', label: 'Route optimisation', short: 'Routing', t: route, group: 'FreshLoop' },
    { key: 'reefer', label: 'Cold-chain efficiency', short: 'Cold chain', t: reefer, group: 'FreshLoop' },
    { key: 'over', label: 'Avoided overproduction', short: 'Overproduction', t: over, group: 'FreshLoop' },
    { key: 'ev', label: `EV +${e.evAdd} vans (NCR)`, short: 'EV vans', t: ev, group: 'FreshLoop' },
    { key: 're', label: 'Plant renewable electricity', short: 'Plant RE', t: re, group: 'Plant energy' },
    { key: 'ee', label: 'Plant energy efficiency', short: 'Plant EE', t: ee, group: 'Plant energy' },
  ];
  const fl = sum(levers.filter((l) => l.group === 'FreshLoop').map((l) => l.t));
  const pl = sum(levers.filter((l) => l.group === 'Plant energy').map((l) => l.t));
  // Growth: volume growth scales emissions and tonnes equally (intensity-neutral);
  // logistics intensity drift (e.g. QC small drops) adds to logistics emissions per tonne.
  const g = 1 + e.volumeGrowth;
  const E29 = (E - fl - pl) * g + L * g * e.logIntensityDrift;
  const T29 = T * g;
  const I29 = T29 > 0 ? E29 / T29 : 0;
  const reduction = I0 > 0 ? 1 - I29 / I0 : 0;
  return {
    tonnes, T, E, I0, target: I0 * (1 - c.emTarget), needAbs: E * c.emTarget,
    levers, fl, pl, E29, T29, I29, reduction, met: reduction >= c.emTarget - 1e-9, evPerDay,
    soldBasis: { // per tonne SOLD (excludes dispatched-then-returned tonnes, approximated by returns share of wastage)
      before: E / (T * (1 - (c.wastage * c.shareReturns) / c.revenue)),
    },
  };
}

export function reconciliation(state) {
  const c = state.case;
  const ops = c.opsWastagePct * c.revenue;
  const gap = c.wastage - ops;
  const ret = c.wastage * c.shareReturns;
  return { fin: c.wastage, finPct: c.wastage / c.revenue, ops, gap, ret, gapShareOfReturns: ret ? gap / ret : 0 };
}

export function weighted(matrix) {
  const wsum = sum(matrix.weights.map(Number)) || 1;
  return matrix.scores.map((row) => sum(row.map((v, i) => (+v) * (+matrix.weights[i]))) / wsum);
}

export function serviceTradeoff(state) {
  const c = state.case, sv = state.service, vc = state.glob.vc;
  const mtqc = c.chMT + c.chQC;
  const lostRev = mtqc * 0.01; // sales at risk per 1 point of fill-rate miss
  const lostContribution = lostRev * (1 - vc);
  const penalty = lostRev * sv.penaltyPct;
  const cost = lostContribution + penalty;
  const saving = sv.stockSavingPerPt * vc; // cash value of waste avoided by holding 1 pt less service
  return { mtqc, lostRev, lostContribution, penalty, cost, saving, worthIt: saving > cost };
}

export function checkShares(state) {
  const c = state.case;
  return c.shareReturns + c.shareOverprod + c.shareDC + c.shareTransit;
}

// ---------------------------------------------------------------- goal seek
export const GOAL_LEVERS = {
  mult: { label: 'All wastage levers (× multiplier)', lo: 0, hi: 3, fmt: 'x' },
  rR: { label: 'Returns reduction', lo: 0, hi: 1, fmt: 'pct' },
  vc: { label: 'Variable-cost share', lo: 0.2, hi: 1, fmt: 'pct' },
  impl: { label: '24-month spend (₹ cr)', lo: 0.5, hi: 60, fmt: 'cr' },
  lag: { label: 'Adoption delay (months)', lo: 0, hi: 36, fmt: 'mo' },
  cov1: { label: 'Wave 1 share of volume', lo: 0, hi: 1, fmt: 'pct' },
};
function applyLever(state, s, lever, x) {
  const st = lever === 'cov1' ? { ...state, glob: { ...state.glob, cov1: x } } : state;
  let sc = s, vc;
  if (lever === 'mult') sc = { ...s, rR: s.rR * x, rO: s.rO * x, rD: s.rD * x, rT: s.rT * x };
  else if (lever === 'rR') sc = { ...s, rR: x };
  else if (lever === 'impl') sc = { ...s, impl: x };
  else if (lever === 'lag') sc = { ...s, lag: x };
  else if (lever === 'vc') vc = x;
  return { st, sc, vc };
}
function metricOf(sim, metric, H) {
  if (metric === 'payback') return sim.payback ?? H + 100;
  if (metric === 'npv') return sim.npv;
  if (metric === 'net5') return sim.net5;
  return sim.rr.cashable;
}
// Finds the lever value at which the metric hits the target (payback: the boundary value that just meets it)
export function goalSeek(state, { scen = 'Base', lever = 'mult', metric = 'payback', target = 30 }) {
  const s0 = resolveScenario(state, scen);
  const L = GOAL_LEVERS[lever];
  const H = state.glob.months;
  const f = (x) => { const { st, sc, vc } = applyLever(state, s0, lever, x); return metricOf(simulate(st, sc, { vc }), metric, H) - target; };
  const current = lever === 'mult' ? 1 : lever === 'vc' ? state.glob.vc : lever === 'cov1' ? state.glob.cov1 : s0[lever];
  let lo = L.lo, hi = L.hi;
  const flo = f(lo), fhi = f(hi);
  if (Math.sign(flo) === Math.sign(fhi)) return { ok: false, current, reason: 'The target cannot be reached anywhere in the lever range.' };
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2, fm = f(mid);
    if (Math.sign(fm) === Math.sign(flo)) lo = mid; else hi = mid;
  }
  let x = (lo + hi) / 2;
  if (lever === 'lag') x = Math.floor(x);
  // for payback, pick the side that actually meets the target
  if (metric === 'payback') {
    const meets = (v) => f(v) <= 1e-9;
    x = meets(lo) ? lo : hi;
    if (lever === 'lag') { x = Math.floor(x); while (x > 0 && !meets(x)) x--; }
  }
  return { ok: true, value: x, current, direction: Math.sign(fhi - flo) };
}

// ---------------------------------------------------------------- Monte Carlo
function mulberry32(a) { return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function normal(rand) { let u = 0, v = 0; while (u === 0) u = rand(); while (v === 0) v = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
function Phi(z) { // standard normal CDF (Abramowitz-Stegun 7.1.26)
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return 0.5 * (1 + Math.sign(z) * y);
}
function tri(u, a, m, b) { // inverse CDF of triangular(a, mode m, b)
  if (b <= a) return a;
  const fc = (m - a) / (b - a);
  return u < fc ? a + Math.sqrt(u * (b - a) * (m - a)) : b - Math.sqrt((1 - u) * (b - a) * (b - m));
}
export function quantile(sorted, q) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}
// Levers drawn from triangular(Conservative, Base, Optimistic); correlation via a shared normal factor.
export function monteCarlo(state) {
  const r = state.risk, H = state.glob.months, lim = state.case.paybackLimit;
  const C = resolveScenario(state, 'Cons'), B = resolveScenario(state, 'Base'), O = resolveScenario(state, 'Opt');
  const rand = mulberry32(Math.round(r.seed) || 1);
  const rho = Math.max(0, Math.min(0.99, r.rho));
  const keys = ['rR', 'rO', 'rD', 'rT', 'km', 'trip'];
  const pay = [], npv = [], cut = [];
  let meets = 0, neg = 0, never = 0;
  const n = Math.max(50, Math.min(20000, Math.round(r.runs)));
  for (let i = 0; i < n; i++) {
    const z0 = normal(rand);
    const draw = () => Phi(rho * z0 + Math.sqrt(1 - rho * rho) * normal(rand));
    const s = { ...B };
    keys.forEach((k) => { const lo = Math.min(C[k], O[k]), hi = Math.max(C[k], O[k]); s[k] = tri(draw(), lo, Math.min(Math.max(B[k], lo), hi), hi); });
    const uBad = 1 - draw(); // bad luck correlates with delay and overspend
    s.lag = Math.round(tri(uBad, 0, 0, r.lagMax));
    s.impl = r.spendToCap ? B.impl + (state.case.budgetCap - B.impl) * tri(uBad, 0, 0, 1) : B.impl;
    const vc = tri(draw(), r.vcLow, state.glob.vc, r.vcHigh);
    const sim = simulate(state, s, { vc });
    const p = sim.payback;
    if (p === null) never++;
    pay.push(p === null ? H + 1 : p);
    npv.push(sim.npv);
    cut.push(sim.rr.wastagePct);
    if (p !== null && p <= lim) meets++;
    if (sim.npv < 0) neg++;
  }
  const sp = [...pay].sort((a, b) => a - b), sn = [...npv].sort((a, b) => a - b), sc = [...cut].sort((a, b) => a - b);
  const bins = (arr, lo, hi, k) => { const w = (hi - lo) / k || 1; const c = new Array(k).fill(0); arr.forEach((v) => { c[Math.min(k - 1, Math.max(0, Math.floor((v - lo) / w)))]++; }); return { counts: c, edges: Array.from({ length: k }, (_, i) => lo + i * w), w }; };
  return {
    n, pMeet: meets / n, pNeg: neg / n, pNever: never / n,
    pay: { p10: quantile(sp, 0.1), p50: quantile(sp, 0.5), p90: quantile(sp, 0.9), mean: sum(pay) / n },
    npv: { p10: quantile(sn, 0.1), p50: quantile(sn, 0.5), p90: quantile(sn, 0.9), mean: sum(npv) / n },
    cut: { p10: quantile(sc, 0.1), p50: quantile(sc, 0.5), p90: quantile(sc, 0.9) },
    payHist: bins(pay, Math.floor(sp[0]), Math.ceil(sp[n - 1]) + 1, 24),
    npvHist: bins(npv, Math.floor(sn[0]), Math.ceil(sn[n - 1]) + 1, 24),
    at: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------- change log vs defaults
export function diffState(state, def, prefix = '', out = []) {
  for (const k of Object.keys(def)) {
    if (['active', 'version', 'risk', 'goal'].includes(k) && !prefix) continue;
    const path = prefix ? prefix + '.' + k : k;
    const a = state?.[k], d = def[k];
    if (Array.isArray(d)) {
      if (k === 'budget' || k === 'runCost') {
        if (JSON.stringify(a) !== JSON.stringify(d)) out.push({ path, kind: 'array', from: d.length + ' lines', to: (a || []).length + ' lines', whole: true });
      } else if (JSON.stringify(a) !== JSON.stringify(d)) out.push({ path, kind: 'array', from: JSON.stringify(d), to: JSON.stringify(a), whole: true });
    } else if (d && typeof d === 'object') diffState(a, d, path, out);
    else if (typeof d === 'number' ? Math.abs((+a) - d) > 1e-9 : a !== d) out.push({ path, from: d, to: a });
  }
  return out;
}
