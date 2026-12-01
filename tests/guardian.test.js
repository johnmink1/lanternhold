// node tests/guardian.test.js
// Hero XP from guardians: the first clear pays 15x a normal foe; a guardian you already passed this run pays like a
// normal foe, so farming beaten low-floor guardians is no faster than normal play.
// (Chipplin, Discord 1 Dec 2026: re-killing floor 5-50 guardians paid 10-35x normal hero XP an hour.)
const { L, rng, party, run, suite } = require('./lib');
const T = suite('guardian xp');
const now = 1e12;
function killXp(floor, maxFloor) {
  const s = party('rogue', ['vael'], { floor: maxFloor, lv: 600 });
  s.floor = floor; s.maxFloor = maxFloor; s.foeIdx = 0; s.foe = L.makeFoe(s, rng(3)); s.hxp = 0;
  L.killFoe(s, now, rng(5), []); return { xp: s.hxp, boss: !!(s.foe0 || true) };
}
const first = killXp(10, 10).xp, again = killXp(10, 125).xp, normal = killXp(11, 125).xp;
T.ok(first > 0 && again > 0 && normal > 0, `xp paid (first ${first.toFixed(1)}, again ${again.toFixed(1)}, normal ${normal.toFixed(1)})`);
T.ok(first / again > 10, `first clear of a guardian pays far more than a re-kill (${(first / again).toFixed(1)}x)`);
T.ok(again <= normal * 1.05, `a re-killed guardian pays no more than a normal foe one floor deeper (${again.toFixed(1)} vs ${normal.toFixed(1)})`);
// An hour of farming a beaten guardian vs an hour on the next floor.
const hour = f => { const s = party('rogue', ['vael'], { floor: 125, lv: 600 }); s.floor = f; s.foe = null; s.autoAdvance = false; s.hxp = 0; run(s, 3600, { dt: 0.2 }); return s.hxp; };
const g = hour(10), n = hour(11);
T.ok(g <= n * 1.2, `an hour on a beaten guardian floor earns about what normal play does (${Math.round(g)} vs ${Math.round(n)} XP)`);
process.exit(T.done() ? 1 : 0);
