// Default values. "case" = facts from the case PDF (Chain Reaction 2026, Round 2).
// Everything else is a labelled team assumption that the user can change.

export const SCENARIOS = ['Cons', 'Base', 'Opt'];
export const SCENARIO_LABEL = { Cons: 'Conservative', Base: 'Base', Opt: 'Optimistic' };

export function defaultState() {
  return {
    version: 1,
    active: 'Base',
    case: {
      revenue: 1150, // Rs cr FY26
      wastage: 90, // Rs cr, Finance basis (7.8%)
      opsWastagePct: 0.059, // Operations view
      shareReturns: 0.47,
      shareOverprod: 0.22,
      shareDC: 0.18,
      shareTransit: 0.13,
      chGT: 598, chMT: 242, chQC: 173, chHoReCa: 138,
      catCurdRev: 437, catCurdW: 28,
      catPaneerRev: 276, catPaneerW: 22,
      catRTCRev: 184, catRTCW: 19,
      catBakeryRev: 253, catBakeryW: 20,
      trips: 1100,
      tplShare: 0.70,
      emptyReturn: 0.34,
      emLogistics: 62000,
      emPlant: 48000,
      budgetCap: 18,
      paybackLimit: 30,
      horizon: 24,
      emTarget: 0.15,
      fillReq: 0.97,
      retailerData: 0.18,
      paperDist: 0.40,
      loggers: 220,
      evVans: 40,
      forecastErr: 0.38,
      pilotErr: 0.29,
      overrideRate: 0.60,
      pilotKm: 0.06,
      plants: 3, dcs: 9, distributors: 2400, outlets: 140000, farmers: 28000, vcc: 410,
    },
    glob: {
      vc: 0.70, // variable-cost share of wastage value
      gs: 0.20, // distributor freshness bonus share
      logPct: 0.06, // outbound logistics spend as % revenue
      varShare: 0.55, // km-variable share of logistics spend
      partnerShare: 0.50, // fleet partner share of km savings (3PL trips)
      tripRet: 0.50, // company retention of trip consolidation savings
      disc: 0.12,
      cov1: 0.40, // wave 1 share of volume
      w1s: 7, w1f: 12, w2s: 13, w2f: 20,
      l1s: 10, l1f: 15, l2s: 16, l2f: 21,
      qw: 0.25, qws: 4,
      months: 60,
    },
    scen: {
      Cons: { rR: 0.15, rO: 0.20, rD: 0.25, rT: 0.10, km: 0.03, trip: 0.02, lag: 3, impl: 18.0, implLinked: false, run: 3.85, runLinked: false },
      Base: { rR: 0.25, rO: 0.30, rD: 0.35, rT: 0.15, km: 0.06, trip: 0.04, lag: 0, impl: 16.8, implLinked: true, run: 3.5, runLinked: true },
      Opt: { rR: 0.35, rO: 0.40, rD: 0.45, rT: 0.25, km: 0.08, trip: 0.06, lag: 0, impl: 16.8, implLinked: true, run: 3.5, runLinked: true },
    },
    budget: [
      { name: 'Planning platform subscription (demand sensing + replenishment SaaS)', y1: 0.90, y2: 1.80, nature: 'Recurring' },
      { name: 'AI/ML build: order engine, explainability, returns-policy engine', y1: 1.60, y2: 0.80, nature: 'One-time' },
      { name: 'Systems integration and data engineering', y1: 1.40, y2: 0.80, nature: 'One-time' },
      { name: 'Cloud data platform and MLOps', y1: 0.25, y2: 0.40, nature: 'Recurring' },
      { name: 'Distributor app + device subsidy', y1: 0.70, y2: 0.50, nature: 'One-time' },
      { name: 'Batch QR printers on lines + DC FEFO scanners', y1: 0.70, y2: 0.50, nature: 'One-time' },
      { name: '~300 GSM loggers, trip GPS, connectivity', y1: 0.40, y2: 0.45, nature: 'Mixed' },
      { name: 'Change management, training, process redesign, PMO', y1: 1.00, y2: 0.80, nature: 'One-time' },
      { name: 'Fleet-partner transition earnings floor', y1: 0.30, y2: 0.50, nature: 'One-time' },
      { name: 'Incremental internal team', y1: 0.60, y2: 0.80, nature: 'Recurring' },
      { name: 'Contingency (~10%)', y1: 0.80, y2: 0.80, nature: 'Reserve' },
    ],
    runCost: [
      { name: 'Platform subscription', v: 1.80 },
      { name: 'Cloud', v: 0.40 },
      { name: 'Connectivity / devices', v: 0.25 },
      { name: 'Internal team', v: 0.80 },
      { name: 'Model upkeep', v: 0.25 },
    ],
    em: {
      realCurd: 55, realPaneer: 320, realRTC: 200, realBakery: 95, // Rs/kg net realisation (assumption)
      gridEF: 0.727, // tCO2/MWh, CEA v20 FY2023-24
      dieselEF: 2.66, // kgCO2e/L, DESNZ 2026 100% mineral TTW
      loadFactor: 0.8,
      routeCoverage: 0.9,
      reefer: 0.015,
      plantVariable: 0.7,
      evAdd: 110,
      evKmDay: 70, evDieselL: 8.75, evKwhKm: 0.25, evLoss: 1.1,
      scope2Share: 0.55,
      reShare: 0.30,
      eeShare: 0.05,
      volumeGrowth: 0.0, // dispatch volume growth to FY29
      logIntensityDrift: 0.0, // change in logistics intensity from QC mix (+ = worse)
    },
    service: { penaltyPct: 0.10, stockSavingPerPt: 1.0 }, // assumptions: penalty as % of shortfall value; waste avoided (sales value, Rs cr) per point of fill rate given up
    alt: {
      criteria: ['Financial benefit', 'Technical feasibility', 'Time to value', 'Operational simplicity', 'Stakeholder acceptance', 'Sustainability impact', 'Scalability'],
      weights: [25, 15, 15, 10, 15, 10, 10],
      options: ['A. Scale forecast model', 'B. FreshLoop (freshness loop)', 'C. Logistics first', 'D. Circular recovery'],
      scores: [
        [3, 4, 3, 4, 2, 2, 4],
        [5, 4, 4, 3, 3, 3, 5],
        [2, 4, 3, 3, 2, 5, 3],
        [2, 5, 5, 4, 4, 3, 2],
      ],
    },
    pilot: {
      criteria: ['Addressable wastage', 'Data readiness', 'Channel representativeness', 'Commercial feasibility', 'Implementation risk (5 = low)'],
      weights: [30, 20, 15, 20, 15],
      options: ['NCR (Ghaziabad)', 'Jaipur', 'Ludhiana'],
      scores: [
        [5, 5, 5, 2, 3],
        [3, 4, 3, 3, 4],
        [3, 2, 3, 4, 3],
      ],
    },
  };
}
