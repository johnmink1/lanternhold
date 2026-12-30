// node tests/holdranks.test.js
// v193 (John, 29 Dec 2026, picked "Building ranks and night raids"): the five Hold buildings go to rank V. Rank r opens at
// NP+r and costs 2^(r-1) times the building's own price in Embers to spend. Ranks live in s.hw, never in s.hold (save check).
const { L, party, suite } = require('./lib');
const T = suite('building ranks');
L.setEarly(true);
const mk = (np, hold) => { const s = party('rogue', ['vael', 'moss'], { floor: 200, lv: 300 }); s.np = np; s.maxFloorEver = 200; s.emberSpend = 1e6; s.emberSpent = 0; s.hold = hold || { barracks: 1, forge: 1, tower: 1, gate: 1, maproom: 1 }; return s; };
const ids = L.HOLD_BUILD.map(x => x.id), setR = (s, r) => { s.hw = s.hw || {}; s.hw.r = {}; for (const i of ids) s.hw.r[i] = r; };

{ // prices and gates
  const s = mk(1); T.ok(ids.every(i => L.holdRank(s, i) === 1 && !L.holdRankOpen(s, i)), 'built is rank I, and rank II is shut at NP+1');
  T.ok(L.rankHold(s, 'forge') === false && s.emberSpend === 1e6, 'a shut rank takes no Embers');
  s.np = 5; let spent = 0;
  for (const i of ids) for (let r = 2; r <= 5; r++) { const c = L.holdRankCost(s, i); T.ok(L.rankHold(s, i) === c && L.holdRank(s, i) === r, i + ' rank ' + r + ' for ' + c); spent += c; }
  T.ok(spent === 34200 && s.emberSpend === 1e6 - 34200 && s.emberSpent === 34200, 'all five to rank V cost 34,200 (' + spent + ')');
  T.ok(L.rankHold(s, 'gate') === false && s.emberSpend === 1e6 - 34200, 'rank V is the last');
  for (let np = 2; np <= 5; np++) { const q = mk(np); while (L.rankHold(q, 'gate')); T.ok(L.holdRank(q, 'gate') === np, 'NP+' + np + ' stops at rank ' + np); }
  const q = mk(3, { forge: 1 }); T.ok(L.rankHold(q, 'gate') === false && L.holdRank(q, 'gate') === 0, 'an unbuilt building has no ranks');
  q.emberSpend = 1; T.ok(L.rankHold(q, 'forge') === false && L.holdRank(q, 'forge') === 1, 'not enough Embers: refused');
  T.ok(Object.values(s.hold).every(v => v === 1), 's.hold keeps its shape');
}
{ // rank I is exactly what it was before v193, for every perk
  const s = mk(5), bare = mk(5, {});
  T.ok(L.fireCap(s) - L.fireCap(bare) === 2 && L.expRuns(s) - L.expRuns(bare) === 1 && L.jobSlots(s) === L.jobSlots(bare), 'rank I: +2 spots, +1 expedition, same jobs');
  T.ok(Math.abs(L.renoVal(s, 'hp') - L.renoVal(bare, 'hp') - 0.03) < 1e-9, 'rank I Forge: +3% health');
  const want = { cap: [2, 4, 4, 6, 6], runs: [1, 2, 2, 3, 3], hp: [.03, .05, .05, .05, .05], job: [0, 0, 1, 1, 1] };
  s.grand = bare.grand = { jslots: 6 };
  for (let r = 1; r <= 5; r++) { setR(s, r);
    T.ok(L.fireCap(s) - L.fireCap(bare) === want.cap[r - 1] && L.expRuns(s) - L.expRuns(bare) === want.runs[r - 1] && L.jobSlots(s) - L.jobSlots(bare) === want.job[r - 1] && Math.abs(L.renoVal(s, 'hp') - L.renoVal(bare, 'hp') - want.hp[r - 1]) < 1e-9, 'rank ' + r + ' numbers'); }
  T.ok(L.jobSlots(s) <= L.JOBS.length, 'never more jobs than there are posts');
  const lo = mk(5); lo.levels.you = 1; lo.hxp = 0; lo.grand = {}; setR(lo, 5); if (!L.jobSlots(mk(5, {}))) T.ok(L.jobSlots(lo) === 0, 'no camp jobs before they open');
}
{ // broken: every perk off, rank kept
  const s = mk(5), bare = mk(5, {}); setR(s, 5); s.hw.br = {}; for (const i of ids) s.hw.br[i] = Date.now();
  T.ok(L.fireCap(s) === L.fireCap(bare) && L.expRuns(s) === L.expRuns(bare) && L.renoVal(s, 'hp') === L.renoVal(bare, 'hp') && ids.every(i => L.holdOn(s, i) === 0 && L.holdRank(s, i) === 5), 'broken buildings give nothing but keep their rank');
  s.np = 5; s.hw.r.gate = 2; T.ok(L.rankHold(s, 'gate') === false, 'a broken building cannot rise');
}
{ // kept through NP+, junk is harmless
  T.ok(L.NP_KEEP.includes('hw'), 'ranks are on the keep list');
  for (const hw of [undefined, null, 5, 'x', {}, { r: null, gd: 7, br: null }, { r: { forge: 99 } }, { r: { forge: -3 } }]) { const s = mk(3); s.hw = hw; s.gold = 0;
    let ok = true; try { L.raidTick(s, Date.now(), Math.random, []); L.guardsOf(s); const r = L.holdRank(s, 'forge'); ok = r >= 1 && r <= 5; } catch (e) { ok = false; } T.ok(ok, 'survives s.hw = ' + JSON.stringify(hw)); }
}
process.exit(T.done() ? 1 : 0);
