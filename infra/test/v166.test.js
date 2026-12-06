// node infra/test/v166.test.js — v166 hero Ascension in the save check (infra/lambda/savecheck.js).
// An honest Ascension (floor reached, Embers spent) passes and survives NP+; a rarity edited into a save, Ascending with
// no Embers spent or below the floor, and the rarity going down are held.
const assert = require('assert'), SC = require('../lambda/savecheck.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok  ' + m); };
const T0 = Date.parse('2026-12-07T10:00:00Z');
const base = () => ({ gold: 1e6, hxp: 5e6, maxFloorEver: 120, wbTok: 0, created: 1, np: 1, stats: { goldEarned: 1e9, playTime: 3600, rekindles: 10 }, bag: new Array(50),
  reno: {}, curios: {}, hold: {}, relics: { heart: 4 }, embers: 300, emberSpend: 300, emberSpent: 0, heroRar: 'rare' });
const step = (ck, t, f) => { const x = base(); x.stats.playTime += (t - T0) / 1000; f && f(x); return SC.check(ck, x, t, { dv: 'd1' }); };
const ck0 = SC.check(null, base(), T0, { dv: 'd1' }).ck;
ok(ck0.pts[0].hr === 0, 'a Rare hero stores rank 0');
let c = step(ck0, T0 + 600e3, x => { x.heroRar = 'epic'; x.emberSpend = 100; x.emberSpent = 200; });
ok(c.ok, 'Ascending to Epic at floor 120 for 200 Embers passes');
const ck1 = c.ck;
c = step(ck1, T0 + 700e3, x => { x.heroRar = 'epic'; x.emberSpend = 100; x.emberSpent = 200; x.np = 2; x.maxFloorEver = 1; });
ok(!c.flags.some(f => f.k === 'ascend'), 'an Epic hero keeps its rank through a new NP+ tier at floor 1');
c = step(ck0, T0 + 600e3, x => { x.heroRar = 'legendary'; });
ok(!c.ok && c.flags.some(f => f.k === 'ascend'), 'Legendary edited into a save with no Embers spent is held');
const ck90 = SC.check(null, Object.assign(base(), { maxFloorEver: 90 }), T0, { dv: 'd1' }).ck;
c = step(ck90, T0 + 600e3, x => { x.heroRar = 'epic'; x.maxFloorEver = 90; x.emberSpend = 100; x.emberSpent = 200; });
ok(!c.ok && c.flags.some(f => f.k === 'ascend'), 'Ascending below floor 100 is held');
c = step(ck1, T0 + 700e3, x => { x.heroRar = 'legendary'; x.emberSpend = 100; x.emberSpent = 200; x.maxFloorEver = 210; });
ok(!c.ok && c.flags.some(f => f.k === 'ascend'), 'Ascending to Legendary with no new Embers spent is held');
c = step(ck1, T0 + 700e3, x => { x.heroRar = 'rare'; x.emberSpend = 100; x.emberSpent = 200; });
ok(!c.ok && c.flags.some(f => f.k === 'ascend'), 'the rarity going down is held');
const old = Object.assign(base(), { heroRar: undefined });
ok(SC.check(ck0, old, T0 + 60e3, { dv: 'd1' }).ok, 'a save from before v166 (no heroRar) passes as Rare');
console.log(n + ' passed');
