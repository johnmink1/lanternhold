// node tests/npembers.test.js
// v174 (John, 9 Dec 2026, picked "Embers only" for Kyvia's NP+2 feedback): NP+ Rekindles pay x(1 + tier) Embers.
const { L, party, suite } = require('./lib');
const T = suite('NP+ Rekindle Embers');
const at = (np, f) => { const s = party('necro', [], { floor: f, lv: 200 }); s.np = np; s.maxFloor = f; return s; };
const e0 = L.embersFor(at(0, 250));
T.ok(e0 > 0, 'Normal floor 250 pays ' + e0);
for (const np of [1, 2, 5, 10]) { const e = L.embersFor(at(np, 250)); T.ok(Math.abs(e - e0 * (1 + np)) <= 1 + np, 'NP+' + np + ' floor 250 pays ' + e + ' (x' + (1 + np) + ')'); }
T.ok(L.embersFor(at(2, 60)) === 0, 'still nothing before the Rekindle floor');
{ const s = at(2, 250); s.embers = 2000; s.emberSpend = 0; s.emberSpent = 0; s.grand = { rekindle: 1 }; const e = L.embersFor(s); L.rekindle(s);
  T.ok(s.embers === 2000 + e && s.emberSpend === e, 'a Rekindle adds them to the bonus and to spend');
  const gain = (1 + 0.04 * (2000 + e)) / (1 + 0.04 * 2000) - 1; T.ok(gain > 0.09 && Math.abs(gain - 3 * ((1 + 0.04 * (2000 + e / 3)) / (1 + 0.04 * 2000) - 1)) < 0.01, 'at 2,000 Embers one NP+2 Rekindle now adds ' + (gain * 100).toFixed(1) + '% (was ' + ((1 + 0.04 * (2000 + e / 3)) / (1 + 0.04 * 2000) * 100 - 100).toFixed(1) + '%)'); }
process.exit(T.done() ? 1 : 0);
