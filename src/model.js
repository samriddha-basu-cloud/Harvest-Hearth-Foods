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
  const months = [], core = [], dcR = [], logR = [], ben = [], cost = [], net = [], cum = [], pv = [];
  let c = 0, pay = null, npv = 0, peak = 0, peakM = 0;
  for (let m = 1; m <= N; m++) {
    const cr = g.cov1 * ramp(m, g.w1s, g.w1f, lag) + (1 - g.cov1) * ramp(m, g.w2s, g.w2f, lag);
    const dr = Math.max(cr, m >= g.qws + lag ? g.qw : 0);
    const lr = g.cov1 * ramp(m, g.l1s, g.l1f, lag) + (1 - g.cov1) * ramp(m, g.l2s, g.l2f, lag);
    const b = (rr.core * cr + rr.dc * dr + rr.log * lr) / 12;
    const scale = bt.total > 0 ? s.impl / bt.total : 0;
    const k = m <= 12 ? (bt.y1 * scale) / 12 : m <= 24 ? (bt.y2 * scale) / 12 : s.run / 12;
    const n = b - k;
    const prev = c;
    c += n;
    if (pay === null && m > 1 && c >= 0 && prev < 0) pay = m - 1 + -prev / n;
    const p = n / Math.pow(1 + g.disc, m / 12);
    npv += p;
    if (c < peak) { peak = c; peakM = m; }
    months.push(m); core.push(cr); dcR.push(dr); logR.push(lr); ben.push(b); cost.push(k); net.push(n); cum.push(c); pv.push(p);
  }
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
