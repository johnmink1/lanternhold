// node tests/headstart.test.js
// v175 (John, 23 Dec 2026, Kyvia's Discord ask): a Rekindle can begin deeper for Kindling, without paying Embers for
// floors nobody climbed; and the power jumps go on past power level 1,000.
const { L, party, run, suite, COMP } = require('./lib');
const SC = require('../infra/lambda/savecheck.js');
const T = suite('Head start');
L.setEarly && L.setEarly(true);
const at = (f, best = f, kind = 100) => { const s = party('mage', [COMP.tank, COMP.healer], { floor: f, lv: 200 }); s.maxFloor = f; s.maxFloorEver = best; s.grand = { rekindle: 1 }; s.kindling = kind; return s; };
{ const s = at(300), full = L.embersFor(s), k = L.skillPointsFor(s);
  T.ok(JSON.stringify(L.headStarts(s)) === '[1,71,151]', 'best floor 300 offers 1, 71 and 151 (' + L.headStarts(s) + ')');
  const got = L.rekindle(s, 151);
  T.ok(got === full && s.floor === 151 && s.maxFloor === 151 && s.maxFloorEver === 300, 'it starts at floor 151 and the record stays');
  T.ok(s.kindling === 100 + k - 15, 'it costs 15 Kindling (' + s.kindling + ')');
  T.ok(s.levels.you === 1 && s.gold === 0, 'power level and gold still reset');
  T.ok(L.embersFor(s) === 0 && L.skillPointsFor(s) === 0 && L.rekindle(s, 151) === 0, 'Rekindling again at once pays nothing');
  s.maxFloor = 171; T.ok(L.embersFor(s) > 0 && L.embersFor(s) < 15, '20 floors on pays only those floors (' + L.embersFor(s) + ')');
  s.maxFloor = L.headGoal(s) - 1; const near = L.embersFor(s); s.maxFloor++; const n = at(s.maxFloor, 300);
  T.ok(near < L.embersFor(s) && L.embersFor(s) === L.embersFor(n) && L.skillPointsFor(s) === L.skillPointsFor(n), 'from floor ' + s.maxFloor + ' it pays the same as a run from floor 1');
  L.rekindle(s); T.ok(s.floor === 1 && s.headAt === 1 && L.headFull(s), 'the next plain Rekindle starts at floor 1'); }
{ const s = at(80, 300, 0); L.rekindle(s, 151); T.ok(s.floor === 1 && s.kindling === 2, 'too little Kindling: floor 1, nothing charged'); }
{ const s = at(150, 300); L.rekindle(s, 201); T.ok(s.floor === 1, 'a floor that is not offered is refused'); }
{ const s = at(300); s.hc = { n: 0 }; T.ok(L.headStarts(s).length === 1, 'Hardcore always starts at floor 1'); }
for (let b = 1; b <= 420; b++) { const s = at(b); for (const f of L.headStarts(s)) if (!(f === 1 || (f % 10 === 1 && f <= b / 2 + 1))) T.ok(false, 'best ' + b + ' offers floor ' + f); }
{ const s = at(300); s.embers = 3000; L.rekindle(s, 151); const ev = run(s, 60); T.ok(s.maxFloor >= 151 && s.maxFloorEver === 300 && ev.length, 'the fight runs from the head start'); }
{ // the server's save check must not hold it: play an hour, Rekindle with a head start
  const sv = s => ({ ...JSON.parse(JSON.stringify(s)), bag: [] }), t0 = Date.parse('2026-12-23T10:00:00Z'), s = at(300); s.created = 1; s.stats.playTime = 1000;
  const ck = SC.check(null, sv(s), t0, { dv: 'd' }).ck; L.rekindle(s, 151); s.stats.playTime += 60;
  const c = SC.check(ck, sv(s), t0 + 60e3, { dv: 'd' }); T.ok(c.ok, 'the server save check accepts it (' + JSON.stringify(c.flags) + ')'); }
{ const s = at(100), d = v => { s.levels.you = v; return L.steadyDps(s, 'you'); };
  for (const v of [900, 1000, 1500, 2900]) { const x = d(v + 100) / d(v); T.ok(x > 1.5 && x < 1.7, 'power level ' + v + ' to ' + (v + 100) + ' is x' + x.toFixed(2)); }
  T.ok(L.nextMilestone ? L.nextMilestone(1180) === 1200 : L.MILESTONES.includes(1200), 'the next jump after 1,180 is 1,200'); }
process.exit(T.done() ? 1 : 0);
