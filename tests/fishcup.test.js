// node tests/fishcup.test.js
// v209 Marlow's Cup: its dates, which fish count, the score, the townsfolk, the table with real players, prizes paid once.
const { L, rng, suite, badNumbers } = require('./lib');
const T = suite('fishcup'), D = Date.parse, M = '2027-01', IN = D('2027-01-16T12:00:00Z'), AFTER = D('2027-01-22T02:00:00Z');
const mk = (name = 'Test') => { const s = L.newState(); L.startGame(s, 'multi', 'mage', name, 'unsworn'); s.hxp = 5e4; s.maxFloor = s.maxFloorEver = 60; L.fishTick(s, IN, rng(1), []); return s; };
const put = (s, e) => { s.fish.cup = { [M]: { e } }; return s; };
// dates
{ const a = L.cupAt(D('2027-01-01T00:00:00Z')), b = L.cupAt(D('2027-01-15T00:00:00Z')), c = L.cupAt(D('2027-01-21T23:59:59Z')), d = L.cupAt(D('2027-01-22T00:00:00Z')), e = L.cupAt(D('2027-12-25T00:00:00Z'));
  T.ok(a.m === M && !a.live && b.live && c.live && !d.live && d.m === '2027-02' && e.m === '2028-01', 'the 15th to the 21st, UTC, and the next one after that, over the new year too');
  T.ok(!L.cupFinal(M, D('2027-01-22T00:30:00Z')) && L.cupFinal(M, AFTER), 'results wait for late saves'); }
// what counts
{ const s = mk(), r = rng(5); for (let i = 0; i < 30; i++) { s.fish.bag = []; L.fishCast(s, IN); L.fishReel(s, 2, IN, r, []); }
  const c = s.fish.cup[M]; T.ok(c.e.length === 5 && c.e.every((e, i) => !i || L.cupPts(e) <= L.cupPts(c.e[i - 1])) && L.cupScore(s, M) > 500, 'hand casts enter, the best five stay, best first (' + L.cupScore(s, M) + ')');
  const a = mk(); a.fish.at = IN - 864e5; L.fishTick(a, IN, r, []); T.ok(a.stats.fish > 0 && !a.fish.cup, 'the idle line does not enter');
  const b = mk(), t = D('2027-01-10T12:00:00Z'); for (let i = 0; i < 9; i++) { L.fishCast(b, t); L.fishReel(b, 2, t, r, []); } T.ok(!b.fish.cup, 'nor do casts outside the Cup');
  let add = 0; const q = mk(), r2 = rng(9); for (let i = 0; i < 25; i++) { q.fish.bag = []; L.fishCast(q, IN); const o = L.fishReel(q, 2, IN, r2, []); o.got.forEach(g => add += g.cup); } T.ok(add === L.cupScore(q, M), 'the points shown with each catch add up to the score'); }
{ const small = L.cupPts(['cis7', 24, 1]), big = L.cupPts(['cis7', 48, 1]); T.ok(small === 450 && big === 900 && L.cupPts(['tid7', 120, 1]) === 900 && L.cupPts(['cis0', 7, 1]) === 100, 'rarity times size for its kind, the same in every pool'); T.ok(L.cupPts(['nope', 5, 1]) === 0, 'an unknown fish is worth nothing'); }
// townsfolk
{ const a = L.cupFolk(M, IN), b = L.cupFolk(M, IN), z = L.cupFolk(M, AFTER), o = L.cupFolk('2027-02', D('2027-03-01')); T.ok(JSON.stringify(a) === JSON.stringify(b) && JSON.stringify(z) !== JSON.stringify(o), 'the same for every player, different every month');
  T.ok(a.every((p, i) => p.v <= z[i].v) && L.cupFolk(M, L.cupOf(M).start).every(p => !p.v), 'they start at 0 and only go up'); T.ok(z.every(p => p.e.length === 5 && p.e.every(e => L.FISH_BY[e[0]])), 'they land real fish'); }
// table
const srv = vs => ({ n: vs.length, top: vs.slice(0, 10).map((v, i) => ({ name: 'P' + i, cls: 'tank', v, e: [] })), v: vs });
{ const s = put(mk(), [['cis7', 48, 1], ['cis7', 48, 1], ['cis7', 48, 1], ['cis7', 48, 1], ['cis7', 48, 1]]); let t = L.cupTable(s, M, null, AFTER); T.ok(t.me === 1 && t.n === 8 && t.rows.filter(p => p.npc).length === 7 && !t.rows.some(p => p.name === L.CUP_FOLK[0].n), 'alone: seven townsfolk, the strongest left out');
  t = L.cupTable(s, M, srv([5000, 4800, 400]), AFTER); T.ok(t.me === 3 && t.n === 8 && t.rows.filter(p => p.npc).length === 4, 'real players take townsfolk places');
  t = L.cupTable(s, M, srv([9, 8, 7, 6, 5, 4, 3, 2]), AFTER); T.ok(t.n === 9 && !t.rows.some(p => p.npc), 'a full field has none');
  const me = srv([4500, 300]); me.top[0].name = 'Test'; t = L.cupTable(s, M, me, AFTER); T.ok(t.n === 8 && t.rows.filter(p => p.name === 'Test').length === 1, 'you are listed once when the server has you too');
  const ren = srv([4500, 300]); ren.top[0] = { name: 'Old name', cls: 'mage', v: 4500, e: s.fish.cup[M].e }; t = L.cupTable(s, M, ren, AFTER); T.ok(t.rows.filter(p => p.v === 4500).length === 1, 'also after a rename');
  const many = []; for (let i = 0; i < 20; i++) many.push(5000 - i * 10); many.push(4500); t = L.cupTable(s, M, srv(many), AFTER); T.ok(t.me === 21 && t.n === 21, 'a place outside the top ten is right (' + t.me + ' of ' + t.n + ')');
  T.ok(L.cupTable({}, M, srv([10]), AFTER).me === 0, 'works with no hero'); }
// prizes
{ const s = put(mk(), Array(5).fill(['cis7', 48, 1])), f = s.fish; T.ok(!L.cupClaim(s, M, null, IN).ok && !L.cupOwed(s, IN).length, 'nothing to collect while it runs'); T.ok(L.cupOwed(s, AFTER)[0] === M, 'then it is owed');
  const p0 = f.pr, c0 = f.sc, r = L.cupClaim(s, M, null, AFTER); T.ok(r.ok && r.place === 1 && f.pr === p0 + 15 && f.sc === c0 + 60 * L.fishLv(s) && f.won[0] === 1, 'first pays pearls and Scales'); T.ok(!L.cupClaim(s, M, null, AFTER).ok && f.pr === p0 + 15 && !L.cupOwed(s, AFTER).length, 'once');
  const g = L.checkTitles(s, AFTER).map(t => t.id); T.ok(g.includes('fc1') && g.includes('fc2'), 'and both Cup titles'); T.ok(!badNumbers(s.fish).length, 'no broken numbers'); }
{ const s = put(mk(), [['cis0', 3, 0.01]]), r = L.cupClaim(s, M, null, AFTER); T.ok(r.ok && r.place > 3 && !r.prize && !s.fish.won, 'one small fish: a place, no prize'); const q = put(mk(), Array(5).fill(['cis0', 3, 0.01])), x = L.cupClaim(q, M, null, AFTER); T.ok(x.place > 3 && x.prize.pr === 2, 'five fish: the small prize'); }
{ const s = mk(); for (const bad of [null, 7, [], 'x', { [M]: null }, { [M]: { e: 5 } }, { [M]: { e: [null, 3, ['x']] } }]) { s.fish.cup = bad; L.cupOwed(s, AFTER); L.cupTable(s, M, null, AFTER); L.cupClaim(s, M, null, AFTER); L.fishCast(s, IN); L.fishReel(s, 2, IN, rng(3), []); } T.ok(!badNumbers(s.fish).length, 'an edited save does not break it');
  s.fish.cup = { '2026-09': { e: [] }, '2026-10': { e: [] }, '2026-11': { e: [] }, '2026-12': { e: [] } }; s.fish.hand = null; s.fish.bag = []; const r = rng(2); for (let i = 0; i < 5; i++) { L.fishCast(s, IN); L.fishReel(s, 2, IN, r, []); } T.ok(Object.keys(s.fish.cup).join() === '2026-11,2026-12,2027-01', 'keeps three months'); }
process.exit(T.done() ? 1 : 0);
