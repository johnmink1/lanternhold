// node infra/test/v174.test.js — v174: NP+ Rekindles pay x(1 + tier) Embers, and the save check allows that.
const assert = require('assert'), SC = require('../lambda/savecheck.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok  ' + m); };
const T0 = Date.parse('2026-12-10T10:00:00Z');
const base = np => ({ gold: 1e6, hxp: 5e6, maxFloorEver: 300, wbTok: 0, created: 1, np, stats: { goldEarned: 1e9, playTime: 3600, rekindles: 10 }, bag: new Array(50),
  reno: {}, curios: {}, hold: {}, relics: { heart: 4 }, embers: 2000, emberSpend: 500, emberSpent: 0 });
const step = (ck, s, t, f) => { const x = JSON.parse(JSON.stringify(s)); x.bag = new Array(50); x.stats.playTime += (t - T0) / 1000; f && f(x); return SC.check(ck, x, t, { dv: 'd1' }); };
for (const np of [0, 2, 5]) {
  const ck0 = SC.check(null, base(np), T0, { dv: 'd1' }).ck, mx = SC.emberMax(4) * (1 + np);
  let c = step(ck0, base(np), T0 + 3600e3, x => { x.stats.rekindles = 11; x.embers += mx; x.emberSpend += mx; });
  ok(c.ok, 'NP+' + np + ': one Rekindle paying ' + mx + ' Embers passes');
  c = step(ck0, base(np), T0 + 3600e3, x => { x.stats.rekindles = 11; x.embers += mx + 500; x.emberSpend += mx + 500; });
  ok(!c.ok && c.flags.some(f => f.k === 'ember'), 'NP+' + np + ': 500 more than that is still held');
}
console.log('all ' + n + ' v174 checks passed');
