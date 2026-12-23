// node tests/weekly.test.js
// v175 weekly goals (John, 23 Dec 2026): three solo goals a week, paid once, unclaimed ones paid when the week turns.
const { L, party, suite, COMP } = require('./lib');
const T = suite('Weekly goals');
const mk = (f = 60) => { const s = party('mage', [COMP.tank], { floor: f, lv: 60 }); s.maxFloor = s.maxFloorEver = f; return s; };
const real = Date.now, set = t => { Date.now = () => t; }, MON = Date.parse('2026-12-21T00:00:00Z'), DAY = 864e5;
T.ok(L.weekNo(MON) === L.weekNo(MON + 7 * DAY - 1) && L.weekNo(MON - 1) === L.weekNo(MON) - 1 && L.weekStart(L.weekNo(MON)) === MON, 'a week runs Monday to Sunday UTC');
set(MON + DAY);
{ const s = mk(200); s.grand = { rekindle: 1, exp: 1 }; const wk = L.weekState(s, Date.now()); T.ok(wk.q.length === 3 && new Set(wk.q.map(q => q.id)).size === 3, 'three different goals (' + wk.q.map(q => L.weekText(q)).join(' | ') + ')');
  T.ok(L.claimWeek(s, 0, Date.now()) === null, 'nothing to claim yet');
  const g = s.gold, k = s.kindling || 0; wk.q.forEach(q => { q.have = q.n; });
  const a = L.claimWeek(s, 0, Date.now()); T.ok(a && s.gold === g + a.gold && !a.kindling && L.claimWeek(s, 0, Date.now()) === null, 'a goal pays once');
  L.claimWeek(s, 1, Date.now()); const c = L.claimWeek(s, 2, Date.now()); T.ok(c.kindling === L.WEEK_KIND && s.kindling === k + L.WEEK_KIND, 'the third also pays ' + L.WEEK_KIND + ' Kindling');
  const ids = wk.q.map(q => q.id); s.weekly = JSON.parse(JSON.stringify(s.weekly)); T.ok(L.weekState(s, Date.now()).q[0].got, 'survives a save');
  set(MON + 8 * DAY); const w2 = L.weekState(s, Date.now()); T.ok(w2.q.every(q => !q.got && q.have === 0 && !ids.includes(q.id)) && !w2.paid, 'next week brings new goals'); }
{ set(MON + DAY); const s = mk(), wk = L.weekState(s, Date.now()); wk.q.forEach(q => { q.have = q.n; }); const k = s.kindling || 0; set(MON + 8 * DAY);
  T.ok(L.weekState(s, Date.now()).paid.length === 3 && s.kindling === k + L.WEEK_KIND, 'unclaimed goals are paid when the week turns'); }
{ // every goal can really move, over many weeks, and only ones the hero can do are offered
  const seen = {}; for (const f of [5, 12, 60, 200]) for (let w = 0; w < 12; w++) { set(MON + w * 7 * DAY + DAY); const s = mk(f); s.stats.rekindles = 0; for (const q of L.weekState(s, Date.now()).q) { seen[q.id] = 1; if (q.id === 'w_rekindle') T.ok(f >= 75, 'Rekindle goal only from floor 75'); } }
  T.ok(['w_kills', 'w_guard', 'w_elite', 'w_bounty', 'w_upgrade', 'w_floors'].every(x => seen[x]), 'the lists rotate (' + Object.keys(seen) + ')');
  set(MON + DAY); const s = mk(200); s.grand = { rekindle: 1, exp: 1 }; L.weekState(s, Date.now());
  const foe = { hp: 1, max: 1, pack: 3 }, ev = { w_kills: ['kill', { foe, f: 200 }, 3], w_guard: ['kill', { foe: { boss: 1 }, f: 200 }, 1], w_elite: ['kill', { foe: { elite: 1 }, f: 200 }, 1], w_bounty: ['bounty', {}, 1], w_upgrade: ['upgrade', { it: { ilvl: 200 } }, 1], w_exp: ['expwin', {}, 1], w_floors: ['floor', { f: 200 }, 1], w_rekindle: ['rekindle', {}, 1] };
  for (const d of [].concat(...L.WGOALS)) { s.weekly.q = [{ id: d.id, n: 50, have: 0 }]; L.qEv(s, ev[d.id][0], ev[d.id][1]); T.ok(s.weekly.q[0].have === ev[d.id][2], d.id + ' counts (' + s.weekly.q[0].have + ')'); } }
{ const s = mk(3); T.ok(L.weekState(s, Date.now()).locked, 'opens at floor 5 with the bounty board'); }
Date.now = real;
process.exit(T.done() ? 1 : 0);
