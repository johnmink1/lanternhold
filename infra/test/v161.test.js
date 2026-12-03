// node infra/test/v161.test.js — v161 Embers to spend in the save check (infra/lambda/savecheck.js).
// Honest Rekindles and Ember buys pass; edited Embers, a spent count that goes down and works with no Embers spent are held.
const assert = require('assert'), SC = require('../lambda/savecheck.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok  ' + m); };
const T0 = Date.parse('2026-12-05T10:00:00Z');
const base = () => ({ gold: 1e6, hxp: 5e6, maxFloorEver: 200, wbTok: 0, created: 1, np: 1, stats: { goldEarned: 1e9, playTime: 3600, rekindles: 10 }, bag: new Array(50),
  reno: {}, curios: {}, hold: {}, relics: { heart: 4 }, embers: 300, emberSpend: 300, emberSpent: 0 });
const step = (ck, s, t, f) => { const x = JSON.parse(JSON.stringify(s)); x.bag = new Array(50); x.stats.playTime += (t - T0) / 1000; f && f(x); return SC.check(ck, x, t, { dv: 'd1' }); };
const first = SC.check(null, base(), T0, { dv: 'd1' }), ck0 = first.ck;
ok(first.ok && ck0.pts[0].es === 300 && ck0.pts[0].ex === 0, 'a v161 save stores Embers to spend and spent on its point');
ok(SC.emberMax(0) === 145 && SC.emberMax(4) === 175, 'most Embers one Rekindle pays: 145 at floor 400, +5% a Heart level');

// Honest: one Rekindle at floor 200 (48 Embers), then a Watchtower (240 Embers).
let c = step(ck0, base(), T0 + 3600e3, x => { x.stats.rekindles = 11; x.embers = 348; x.emberSpend = 348; });
ok(c.ok, 'a Rekindle adds the same Embers to the bonus and to spend');
c = step(c.ck, base(), T0 + 3700e3, x => { x.stats.rekindles = 11; x.embers = 348; x.emberSpend = 108; x.emberSpent = 240; x.reno = { tower: 1 }; });
ok(c.ok, 'a Watchtower paid with 240 Embers passes');
const ck1 = c.ck;
// Daily quests: +10 a day.
c = step(ck1, base(), T0 + 3800e3, x => { x.stats.rekindles = 11; x.embers = 348; x.emberSpend = 118; x.emberSpent = 240; x.reno = { tower: 1 }; });
ok(c.ok, 'the daily quest +10 passes');

// Cheats.
c = step(ck1, base(), T0 + 3800e3, x => { x.stats.rekindles = 11; x.embers = 348; x.emberSpend = 5108; x.emberSpent = 240; x.reno = { tower: 1 }; });
ok(!c.ok && c.flags.some(f => f.k === 'ember'), 'editing Embers to spend up by 5,000 is held');
c = step(ck1, base(), T0 + 3800e3, x => { x.stats.rekindles = 11; x.embers = 348; x.emberSpend = 348; x.emberSpent = 0; x.reno = { tower: 1 }; });
ok(!c.ok && c.flags.some(f => f.k === 'ember'), 'Embers spent going back down is held');
c = step(ck1, base(), T0 + 3800e3, x => { x.stats.rekindles = 11; x.embers = 5348; x.emberSpend = 5108; x.emberSpent = 240; x.reno = { tower: 1 }; });
ok(!c.ok && c.flags.some(f => f.k === 'ember'), 'editing the Ember bonus up with no Rekindle is held');
c = step(ck1, base(), T0 + 3800e3, x => { x.stats.rekindles = 11; x.embers = 348; x.emberSpend = 108; x.emberSpent = 240; x.reno = { tower: 1, garden: 1 }; x.hold = { maproom: 1 }; });
ok(!c.ok && c.flags.some(f => f.k === 'buy'), 'a Lantern Garden and Map Room with no Embers spent are held');
c = step(ck1, base(), T0 + 3800e3, x => { x.stats.rekindles = 11; x.embers = 348; x.emberSpend = 0; x.emberSpent = 348; x.reno = { tower: 1 }; x.curios = { die: 1 }; });
ok(c.ok, 'a Curio from a Gilded Casket (120 Embers spent) is not flagged as unpaid');

// New Playthrough: the bonus resets to 0, Embers to spend carry over.
c = step(ck1, Object.assign(base(), { np: 2 }), T0 + 3800e3, x => { x.stats.rekindles = 11; x.embers = 0; x.emberSpend = 108; x.emberSpent = 240; x.reno = { tower: 1 }; });
ok(!c.flags.some(f => f.k === 'ember' || f.k === 'buy'), 'an NP+ start (bonus back to 0, to spend kept) raises no Ember flag');

// Old client, first v161 save: no Ember point yet, nothing flagged for Embers or gold buys.
const old = base(); delete old.emberSpend; delete old.emberSpent;
const o = SC.check(null, old, T0, { dv: 'd1' });
ok(o.ok && o.ck.pts[0].es == null, 'an old-client save has no Ember point');
c = step(o.ck, base(), T0 + 600e3, x => { x.emberSpend = 60; x.emberSpent = 240; x.reno = { tower: 1 }; });
ok(!c.flags.some(f => f.k === 'buy' || f.k === 'ember'), 'the first v161 save after an old one is not checked for buys');
console.log('all ' + n + ' v161 checks passed');
