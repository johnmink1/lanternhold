// node tests/relicraise.test.js
// v209 (John, 1 Jan 2027, picked "Build it, keep half"): raise a found relic with Dust, once a day, twice on a day with
// three Expedition wins. Rekindle keeps raises, a New Playthrough keeps half.
const { L, party, suite, rng, badNumbers } = require('./lib');
const T = suite('raising relics');
L.setEarly(true);
const D0 = Date.UTC(2027, 0, 5, 10), DAY = 864e5;
const mk = (floor = 60) => { const s = party('rogue', ['vael'], { floor, lv: 300 }); s.dust = 1e9; s.hxp = 1e12; for (const r of L.RELICS) s.relics[r.id] = 1; return s; };

{ const s = mk(), c = L.raiseCost(s, 'lens');
  T.ok(c === Math.round(10 * (10 + 72)), `first raise at floor 60 costs ${c} Dust`);
  T.ok(L.raiseRelic(s, 'lens', D0) === c && s.dust === 1e9 - c && L.relicLv(s, 'lens') === 2 && s.relics.lens === 1, 'a raise takes the Dust and adds a level, apart from the found ones');
  T.ok(L.raiseWhy(s, 'crown', D0) === 'day' && !L.raiseRelic(s, 'crown', D0) && s.dust === 1e9 - c, 'a second raise the same day is refused and costs nothing');
  s.evd.n.expw = 2; T.ok(L.raiseWhy(s, 'crown', D0) === 'day', 'two Expedition wins are not enough');
  s.evd.n.expw = 3; T.ok(L.raiseRelic(s, 'crown', D0) > 0 && L.raiseWhy(s, 'crown', D0) === 'day', 'three wins give one more, and only one');
  T.ok(L.raiseWhy(s, 'crown', D0 + DAY) === 'ok' && L.raisesToday(s, D0 + DAY).max === 1, 'the next day starts at one raise'); }

{ const s = mk(); delete s.relics.dice; T.ok(L.raiseWhy(s, 'dice', D0) === 'none', 'a relic has to be found first');
  T.ok(L.raiseWhy(s, 'heart', D0) === 'never', 'Ember Heart is never raised');
  s.dust = L.raiseCost(s, 'lens') - 1; T.ok(L.raiseWhy(s, 'lens', D0) === 'dust', 'one Dust short is refused');
  T.ok(L.raiseWhy(s, 'nope', D0) === 'none' && !L.raiseRelic(s, 'nope', D0), 'an unknown relic is refused'); }

for (const [f, cap] of [[60, 10], [200, 15], [300, 20], [350, 25], [450, 25]]) {
  const s = mk(f); let d = D0, n = 0, l = 0; while (L.raiseRelic(s, 'lens', d += DAY)) n++; while (L.raiseRelic(s, 'lamp', d += DAY)) l++;
  T.ok(n === cap && l === 5 && L.raiseWhy(s, 'lens', d + DAY) === 'cap', `floor ${f}: the Lens stops at ${n}, the Lamp at ${l}`); }
{ const s = mk(350); s.relics.anchor = 3; T.ok(L.raiseRelic(s, 'anchor', D0) && L.raiseWhy(s, 'anchor', D0 + DAY) === 'full', 'a relic whose effect is at its limit takes no more Dust'); }

{ const a = mk(), b = mk(); b.relUp = { crown: 10 }; const k = L.steadyDps(b, 'you') / L.steadyDps(a, 'you');
  T.ok(Math.abs(k - 1.44 / 1.04) < 1e-6, `ten Circlet raises are real damage (x${k.toFixed(3)})`); }

{ const s = mk(150); s.relUp = { lens: 5, crown: 4, lamp: 1 }; const e = L.rekindle(s);
  T.ok(e > 0 && s.relUp.lens === 5 && s.relUp.crown === 4 && s.dust > 0, 'a Rekindle keeps every raise');
  T.ok(L.startNP(s, 1, Date.now(), true) && JSON.stringify(s.relUp) === '{"lens":3,"crown":2,"lamp":1}' && !Object.keys(s.relics).length && L.relicLv(s, 'lens') === 3, 'a New Playthrough keeps half, rounded up, and they still count');
  T.ok(!badNumbers(s).length, 'no broken numbers');
  const o = JSON.parse(JSON.stringify(mk())); delete o.relUp; T.ok(L.relicLv(o, 'lens') === 1 && L.raiseRelic(o, 'lens', D0) > 0, 'a save from before v209 works'); }

{ const s = mk(), o = { id: 'x', k: 'scout', d: 'hard', reg: 1, f: 20, h: 1, min: 10 }; L.expState(s, D0);
  T.ok(L.expReward(s, o, []).dust === Math.round(34 * 1.8 * 2.5), 'Expeditions pay three times the Dust');
  for (let i = 0; i < 3; i++) { s.exp.runs.push({ o, team: [], at: D0 - 9e6, end: D0 - 1, ok: i < 3, fell: [], p: 1 }); L.expClaim(s, s.exp.runs.length - 1, D0, rng(3 + i), []); }
  T.ok(L.raisesToday(s, D0).wins === 3 && L.raisesToday(s, D0).max === 2, 'three wins brought home open the second raise');
  T.ok(L.dayLimits(s, D0).list.some(x => x.k === 'raise' && x.max === 2), 'Today’s limits lists it'); }
process.exit(T.done() ? 1 : 0);
