// node infra/test/v177.test.js — v177: a Rekindle on the Path of Embers pays 15% more, and the save check allows that.
const assert = require('assert'), SC = require('../lambda/savecheck.js'), L = require('../../lanternhold/core.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok  ' + m); };
const T0 = Date.parse('2026-12-28T10:00:00Z');
ok(1 + L.pathById('ember').ember === SC.PATH_EMBER, 'the game and the save check use the same bonus');
for (const np of [0, 2, 5]) {
  const base = () => ({ gold: 1e6, hxp: 5e6, maxFloorEver: 400, wbTok: 0, created: 1, np, stats: { goldEarned: 1e9, playTime: 3600, rekindles: 10 }, bag: [],
    reno: {}, curios: {}, hold: {}, relics: { heart: 4 }, embers: 2000, emberSpend: 500, emberSpent: 0 });
  const g = L.newState(); L.startGame(g, 'multi', 'mage', 'Test', 'unsworn'); Object.assign(g, { maxFloor: 400, maxFloorEver: 400, relics: { heart: 4 }, np, path: 'ember' });
  const pay = L.embersFor(g), ck = SC.check(null, base(), T0, { dv: 'd1' }).ck;
  const after = add => { const x = base(); x.stats.playTime += 3600; x.stats.rekindles++; x.embers += add; x.emberSpend += add; return SC.check(ck, x, T0 + 3600e3, { dv: 'd1' }); };
  ok(pay > SC.emberMax(4) * (1 + np), 'NP+' + np + ': floor 400 on the path pays ' + pay + ', more than the old limit');
  ok(after(pay).ok, 'NP+' + np + ': that Rekindle passes');
  const c = after(Math.ceil(SC.emberMax(4) * (1 + np) * SC.PATH_EMBER) + 500); ok(!c.ok && c.flags.some(f => f.k === 'ember'), 'NP+' + np + ': 500 above the new limit is still held');
}
console.log('all ' + n + ' v177 checks passed');
