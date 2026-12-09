// Checks the JS engine against the Excel model's recalculated values.
import { defaultState } from '../src/defaults.js';
import { allScenarios, sensitivity, emissions, breakEven, reconciliation, budgetTotals } from '../src/model.js';

const st = defaultState();
const r = allScenarios(st);
const expect = [
  ['Cons payback', r.Cons.sim.payback, 41.251], ['Base payback', r.Base.sim.payback, 24.425], ['Opt payback', r.Opt.sim.payback, 19.739],
  ['Cons NPV', r.Cons.sim.npv, 4.847], ['Base NPV', r.Base.sim.npv, 26.793], ['Opt NPV', r.Opt.sim.npv, 45.06],
  ['Base net5', r.Base.sim.net5, 41.144], ['Base run-rate', r.Base.sim.rr.cashable, 17.379], ['Base cum24', r.Base.sim.cum24, -0.492],
  ['Budget total', budgetTotals(st).total, 16.8], ['Peak', r.Base.sim.peak, -6.46],
];
const sens = sensitivity(st);
[30.347, 21.598, 26.666, 22.301, 28.182, 31.938, 25.463, 26.089, 29.218].forEach((v, i) => expect.push(['Sens ' + sens[i].label, sens[i].payback, v]));
const em = emissions(st);
expect.push(['Emis tonnes', em.T, 123911.124], ['Emis FL', em.fl, 6622.644], ['Emis total red', em.reduction, 0.16535]);
expect.push(['Recon gap', reconciliation(st).gap, 22.15]);
let bad = 0;
for (const [n, got, want] of expect) {
  const ok = Math.abs(got - want) <= Math.max(0.01, Math.abs(want) * 0.0005);
  if (!ok) bad++;
  console.log(ok ? 'OK  ' : 'FAIL', n.padEnd(48), (+got).toFixed(4), 'vs', want);
}
console.log('Break-even multiplier', breakEven(st).mult.toFixed(3));
if (bad) { console.error(bad + ' mismatches'); process.exit(1); }
console.log('All checks match the Excel model.');
