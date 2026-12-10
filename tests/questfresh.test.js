// node tests/questfresh.test.js
// Gear quests count only gear from near your deepest floor (qFresh: power level >= npIlvl(deepest - 20)). Kyvia (Discord,
// 6 Dec 2026) merged Rare pairs for "Merge 2 pairs of Rare or better gear" and nothing counted: she was at floor 187 on
// NP+2 (needs power level 200) merging pieces from floor ~150 (power level ~180). The rule stays; the quest text now
// names the item level a piece needs, and that number is exactly the one the check uses.
const { L, suite } = require('./lib');
const T = suite('quest fresh gear');
const mk = () => { const s = L.newState(); L.startGame(s, 'multi', 'necro', 'Test', 'unsworn'); s.np = 2; s.npAt = Date.parse('2026-11-30T00:00:00Z'); s.maxFloor = s.maxFloorEver = s.floor = 187; L.questState(s); return s; };
const pair = (s, ilvl) => { const base = L.rollGear(s, 187, {}, Math.random); const a = Object.assign({}, base, { uid: 'a' + ilvl, rar: 'rare', cls: 'necro', slot: 'main', up: 0, ilvl }); delete a.set; delete a.jset; delete a.rset; delete a.lk; const b = Object.assign({}, a, { uid: 'b' + ilvl }); s.bag.push(a, b); return [a, b]; };
{ const s = mk(); s.daily.q = [{ id: 'mergerare', n: 2, have: 0 }];
  const need = L.qFreshLv(s); T.ok(need === 200, 'floor 187 on NP+2 needs item level 200 (' + need + ')');
  const txt = L.questState(s)[0].text; T.ok(/Merge 2 pairs of Rare or better gear \(item level 200\+\)/.test(txt), 'quest text names it: ' + txt);
  let [a, b] = pair(s, 181); L.mergeItems(s, a.uid, b.uid, () => 0.99, []); T.ok(s.daily.q[0].have === 0, 'a pair from floor ~150 (item level 181) does not count');
  [a, b] = pair(s, 200); L.mergeItems(s, a.uid, b.uid, () => 0.99, []); T.ok(s.daily.q[0].have === 1, 'a pair at item level 200 counts');
  T.ok(L.bountyText({ id: 'salvage', n: 10 }, s) === 'Scrap 10 pieces of deep gear for Dust (item level 200+)', 'bounties show it too');
  T.ok(L.bountyText({ id: 'kill', n: 10 }, s).indexOf('level') < 0, 'quests with no gear rule are unchanged'); }
{ const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Test', 'unsworn'); s.maxFloor = 60; L.questState(s); T.ok(L.bountyText({ id: 'merge', n: 3 }, s) === 'Merge gear from the deep 3 times (found on floor 40 or deeper)', 'before NP+ it names the floor: ' + L.bountyText({ id: 'merge', n: 3 }, s)); }
process.exit(T.done() ? 1 : 0);
