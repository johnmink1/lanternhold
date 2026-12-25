// node tests/descend.test.js
// Descend automatically must stay off while a player farms. Kyvia (Discord 2 Dec 2026, floor 20, NP+2): it switched
// itself back on "every few minutes" while farming a guardian or a mob floor. Cause: a failed guardian or a wipe set a
// 75 s retry timer that always turned Descend back on, even when the player had it off. v160: a farming party rests,
// goes back to the floor it was farming, and Descend stays off. A descending party still retries as before.
const { L, rng, party, holdFoe, suite } = require('./lib');
const T = suite('descend stays off');
const t0 = 1e12;
// Runs `sec` seconds and records whether Descend ever switched on and every floor visited.
function watch(s, sec, now, seed = 9) {
  const r = rng(seed), ev = []; let on = false; const floors = new Set([s.floor]);
  for (let t = 0; t < sec; t += 0.1) { now += 100; L.tick(s, 0.1, now, r, ev); if (s.autoAdvance) on = true; floors.add(s.floor); }
  return { ev, on, floors, now };
}
// A guardian on floor 20 that cannot be killed in time, so the lantern runs out.
function bossFail(auto) {
  const s = party('rogue', ['vael'], { floor: 21, lv: 60 }); s.floor = 20; s.autoAdvance = auto; s.foe = null;
  const f = holdFoe(s, t0); T.ok(f && f.boss, `floor 20 holds a guardian (${auto ? 'Descend on' : 'farming'})`);
  return s;
}
// 1. Farming a guardian floor: the lantern runs out, the party falls back to 19, then returns to 20 with Descend off.
{
  const s = bossFail(false), w = watch(s, L.RETRY_AFTER + 60, t0);
  T.ok(w.ev.some(e => e.type === 'bossfail'), 'the guardian held the stairs');
  T.ok(!w.on, 'Descend never switched itself on while farming the guardian');
  T.ok(w.ev.some(e => e.type === 'retry' && e.farm === 20), 'after resting, the party went back to farm floor 20');
  T.ok(!s.retryAt && !s.retryF, 'no retry left waiting');
}
// 2. Kyvia's exact case: kicked back to 19, she steps back down to 20 herself (Next) and keeps farming. No timer may fire.
{
  const s = bossFail(false); let w = watch(s, 40, t0);
  T.ok(s.floor === 19, `fell back to floor 19 (on ${s.floor})`);
  L.gotoFloor(s, 20); L.stopRetry(s); // what the Next button does
  w = watch(s, L.RETRY_AFTER + 120, w.now);
  T.ok(!w.on, 'Descend stayed off after stepping back down by hand');
}
// 3. A party that was descending still rests and tries again with Descend on (unchanged since v1).
{
  const s = bossFail(true), w = watch(s, L.RETRY_AFTER + 50, t0); // the lantern runs out after about 30 s
  T.ok(w.ev.some(e => e.type === 'bossfail') && w.ev.some(e => e.type === 'retry' && !e.farm), 'descending party retried');
  T.ok(s.autoAdvance, 'Descend is back on for a descending party');
}
// 4. A wipe while farming a mob floor: back to the same floor after resting, Descend off.
{
  const s = party('rogue', ['vael'], { floor: 31, lv: 400 }); s.floor = 31; s.autoAdvance = false; s.foe = null; holdFoe(s, t0);
  const ev = []; L.wipe(s, t0, ev); // the whole party falls
  T.ok(ev.some(e => e.type === 'wipe') && s.floor === 30, `the party fell back to floor 30 (on ${s.floor})`);
  const w = watch(s, L.RETRY_AFTER + 5, t0);
  T.ok(!w.on, 'Descend never switched itself on after a wipe while farming');
  T.ok(w.ev.some(e => e.type === 'retry' && e.farm === 31), `back on farm floor 31 after resting (on ${s.floor})`);
}
// 5. Going to camp while a retry waits leaves the party at camp.
{
  const s = bossFail(false); const w = watch(s, 20, t0);
  L.gotoFloor(s, L.CAMP_FLOOR); L.stopRetry(s);
  const w2 = watch(s, L.RETRY_AFTER + 30, w.now);
  T.ok(s.floor === L.CAMP_FLOOR && !w2.on, 'a waiting retry does not pull the party out of camp');
}
// 6. A descending party beaten again while it rests still goes back down (found 24 Dec 2026 in a first-hour playthrough:
// the second defeat was taken for farming, so Descend stayed off for good in 12 of 20 simulated first hours).
{
  const s = party('rogue', ['vael'], { floor: 31, lv: 400 }); s.floor = 31; s.autoAdvance = true; s.foe = null; holdFoe(s, t0);
  L.wipe(s, t0, []); T.ok(!s.autoAdvance && s.retryAt, 'the party rests after the first defeat');
  L.wipe(s, t0 + 40e3, []); const w = watch(s, L.RETRY_AFTER + 5, t0 + 40e3);
  T.ok(w.on && s.autoAdvance, 'Descend comes back on after a second defeat during the rest');
}
// 7. The same while farming: both defeats leave Descend off and the party returns to its farm floor.
{
  const s = party('rogue', ['vael'], { floor: 31, lv: 400 }); s.floor = 31; s.autoAdvance = false; s.foe = null; holdFoe(s, t0);
  L.wipe(s, t0, []); L.wipe(s, t0 + 40e3, []); const w = watch(s, L.RETRY_AFTER + 5, t0 + 40e3);
  T.ok(!w.on, 'Descend stays off after two defeats while farming');
}
// 8. Three defeats in a row hold the party and remember the floor, so the game can say so; going on clears it.
{
  const s = party('rogue', ['vael'], { floor: 31, lv: 400 }); s.foe = null;
  for (let i = 0; i < L.WIPE_HOLD; i++) { s.floor = 31; s.autoAdvance = true; holdFoe(s, t0); L.wipe(s, t0 + i, []); }
  T.ok(s.heldF === 31 && !s.autoAdvance && !s.retryAt, `held by floor 31 (${s.heldF})`);
  L.wipe(s, t0 + 9, []); T.ok(s.heldF === 31, 'losing again while holding keeps the notice');
  L.stopRetry(s); T.ok(!s.heldF, 'going on clears the hold');
}
process.exit(T.done() ? 1 : 0);
