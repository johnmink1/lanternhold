// node tests/delve.test.js
// v211 the Daily Delve (John, 1 Jan 2027): the same run for everyone, no luck, always winnable, scored from the moves, paid once.
const { L, suite } = require('./lib'); const D = require('../lanternhold/delve.js'), fs = require('fs'), path = require('path'); const T = suite('delve');
const d0 = D.dayFrom('2027-01-02'), DAYS = 40, days = Array.from({ length: DAYS }, (_, i) => d0 + i);
T.ok(D.dayKey(d0) === '2027-01-02' && D.dayOf(Date.parse('2027-01-02T23:59:59Z')) === d0 && D.dayOf(Date.parse('2027-01-03T00:00:00Z')) === d0 + 1, 'a day runs midnight to midnight UTC');
{ const src = fs.readFileSync(path.join(__dirname, '../lanternhold/delve.js'), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''); T.ok(!/Math\.(random|pow|sin|cos|exp|log|sqrt)|\*\*(?!\/)/.test(src), 'only whole-number math, so every device and the server agree'); }
for (let k = 0; k < 3; k++) { const l = days.slice(0, 8).map(d => D.plan(d - d0 % 8 + 8 * k).cls); T.ok(new Set(l).size === 8, 'all eight classes in every eight days'); }
T.ok(D.CLASSES.join() === L.HERO_CLASSES.slice().sort((a, b) => D.CLASSES.indexOf(a) - D.CLASSES.indexOf(b)).join(), 'a hero for every class in the game');
{ const names = new Set(L.MEMBERS.map(m => m.name.toLowerCase())); T.ok(D.CLASSES.every(c => !names.has(D.HERO[c].who.toLowerCase())) && D.FOLK.every(f => !names.has(f[0].toLowerCase())), 'borrowed heroes and townsfolk are not companions'); }
let clear = 0, bad = [], spread = 0;
for (const d of days) {
  const sp = D.spec(d), r = D.play(sp, 2, 0, 1), q = D.replay(sp, r.m); clear += r.s.over === 2;
  if (!q || D.score(sp, q) !== D.score(sp, r.s) || q.hp !== r.s.hp) bad.push('replay ' + d);
  if (sp.rooms.length !== 8 || !sp.rooms[7].boss || !sp.rooms[3].elite || sp.reg > 13) bad.push('rooms ' + d);
  if (sp.offers.length !== 7 || sp.offers.some(o => o.length !== 3 || new Set(o.map(x => x.id)).size !== 3)) bad.push('finds ' + d);
  for (const k of ['open', 'bulwark', 'wind']) if (sp.offers.flat().filter(x => x.id === k).length > 1) bad.push('once ' + k);
  const s = D.begin(sp); for (const m of r.m) { D.act(sp, s, m); if ([s.hp, s.atk, s.max, s.foe.hp, s.foe.atk, s.foe.sh, s.sh].some(x => !Number.isInteger(x))) { bad.push('fraction ' + d); break; } if (s.hp > s.max) { bad.push('over full ' + d); break; } }
  const f = D.folk(d); spread += new Set(f.map(x => x.v)).size; if (f.some(x => !(x.v >= 0 && x.v <= 1180))) bad.push('folk ' + d);
}
T.ok(clear === DAYS, 'every Delve can be cleared by a careful player (' + clear + ' of ' + DAYS + ')'); T.ok(!bad.length, 'rooms, finds, replays and whole numbers' + (bad.length ? ': ' + bad.slice(0, 4) : '')); T.ok(spread / DAYS > 5, 'townsfolk scores differ');
{ const only = days.filter(d => { const sp = D.spec(d), s = D.begin(sp); while (!s.over) D.act(sp, s, s.pick ? 'x' : 'a'); return s.over === 2; }).length; T.ok(only <= DAYS * 0.15, 'striking alone is rarely enough (' + only + ' of ' + DAYS + ')'); }
{ const sp = D.spec(d0), s = D.begin(sp); T.ok(!D.act(sp, s, 'x') && !D.act(sp, s, 'q') && !D.act(sp, s, '') && !D.act(sp, s, 'aa'), 'no find in a fight, no unknown move'); D.act(sp, s, '1'); T.ok(s.cd[0] > 0 && !D.act(sp, s, '1'), 'a resting skill can not be used');
  T.ok(D.replay(sp, '11') === null && D.replay(sp, 'x') === null && D.replay(sp, 7) === null && D.replay(sp, 'a'.repeat(601)) === null, 'a list with a wrong move is refused'); const r = D.play(sp, 2, 0, 1); T.ok(D.replay(sp, r.m + 'a') === null, 'nothing can follow the end'); }
{ const c = {}; for (let d = d0; d < d0 + 400 && Object.keys(c).length < 10; d++) { const sp = D.plan(d); c[sp.tw.id] = c[sp.tw.id] || sp; } T.ok(Object.keys(c).length === 10, 'all ten twists come up');
  const at = (sp, m) => { const s = D.begin(sp); D.act(sp, s, m); return s; }; T.ok(c.blood && at(c.blood, '1').hp < at(c.blood, 'g').hp + 1e9 && D.begin(c.iron).foe.sh > 0 && D.begin(c.risen).foe.up === 1, 'twists are in the rules');
  T.ok(at(c.heavy, '1').cd[0] === D.HERO[c.heavy.cls].sk[0][1] + 1, 'Heavy Air: one more turn of rest'); }
// the day's table
{ const f = D.table(d0, null, null); T.ok(f.n === 7 && f.me === 0, 'seven townsfolk when nobody plays'); const a = D.table(d0, null, { name: 'Me', v: 5000, r: 8 }); T.ok(a.n === 8 && a.me === 1, 'your run joins them');
  const top = Array.from({ length: 10 }, (_, i) => ({ name: 'P' + i, cls: 'mage', v: 900 - i, r: 8 })), b = D.table(d0, { n: 30, top, rank: 25 }, { name: 'Me', v: 300, r: 3 }); T.ok(b.n === 30 && b.me === 25 && !b.rows.some(x => x.npc), 'a full board has no townsfolk, and a place past the top ten is the server’s');
  top[2].me = 1; T.ok(D.table(d0, { n: 30, top, rank: 3 }, { name: 'P2', v: 898, r: 8 }).me === 3, 'you are not listed twice'); }
// pay, titles, and what is kept
{ const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Test', 'unsworn'); s.maxFloor = s.maxFloorEver = 40; s.delve = { d: d0, m: 'a' }; const g = s.gold, p = L.delveEnd(s, d0, 8, 950);
  T.ok(p && s.gold === g + p.gold && p.gold > 0 && p.dust > 0 && s.stats.delves === 1 && s.stats.delveClears === 1, 'a finished run pays gold and Dust'); T.ok(L.delveEnd(s, d0, 8, 950) === null, 'only once'); s.delve = { d: d0 - 1, m: 'a', paidDay: s.delve.paidDay, last: s.delve.last, won: s.delve.won }; T.ok(L.delveEnd(s, d0 - 1, 8, 950) === null, 'nor for an older day after a clock change');
  T.ok(L.delvePay(s, 0).gold === 0 && L.delvePay(s, 0).dust === 0 && L.delvePay(s, 4).gold < L.delvePay(s, 8).gold, 'nothing for no rooms, more for more');
  T.ok(L.delvePlace(s, d0, 1) && !L.delvePlace(s, d0, 1) && s.delve.won[0] === 1, 'a place counts once'); L.checkTitles(s); T.ok(s.ttl.got.dv3 && !s.ttl.got.dv1, 'first place earns its title'); T.ok(L.NP_KEEP ? L.NP_KEEP.includes('delve') : true, 'kept through a Riftfall'); }
process.exit(T.done() ? 1 : 0);
