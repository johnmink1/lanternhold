// node tests/wbcap.test.js
// World boss damage limit by Riftfall from Season 2 (John, 2 Jan 2027, Kyvia's ties). Season 1 weekends stay as they were,
// and the game's limit never passes the server's ceiling, whose formula is read from worldboss.js itself.
const fs = require('fs'), path = require('path'), L = require('../lanternhold/core.js'), T = require('./lib').suite('world boss limit');
const src = fs.readFileSync(path.join(__dirname, '../infra/lambda/worldboss.js'), 'utf8'), ceil = +/CEIL = (\d+)/.exec(src)[1];
const fh = new Function('M', 'return ' + /fh = (f => [^;]+);/.exec(src)[1])(Math.max), srv = f => ceil * fh(Math.min(1500, f + 10));
const S1 = '2027-01-29', S2 = '2027-02-05', mk = (np, f) => ({ np, npAt: Date.parse('2026-12-25'), maxFloorEver: f });
const near = (a, b) => Math.abs(a / b - 1) < 1e-9; let low = [], over = [], s1 = [], r0 = [], full = [];
for (let np = 0; np <= 10; np++) for (let f = 1; f <= 600; f++) {
  const s = mk(np, f), base = L.WB_CEIL * L.foeHp(f, false), a = L.wbCap(s, S1), b = L.wbCap(s, S2), at = np + '/' + f;
  if (!near(a, base)) s1.push(at); if (!np && !near(b, base)) r0.push(at); if (b < base * (1 - 1e-9)) low.push(at); if (b > srv(f) * (1 + 1e-9)) over.push(at);
  if (np && np <= 3 && f >= 230 && !near(b, base * L.npFoeHp(s, f))) full.push(at);
}
T.ok(!s1.length, 'Season 1 weekends keep the old limit (' + s1.slice(0, 3) + ')');
T.ok(!r0.length, 'a first playthrough keeps the old limit in Season 2 (' + r0.slice(0, 3) + ')');
T.ok(!low.length, 'the limit never drops (' + low.slice(0, 3) + ')');
T.ok(!over.length, 'the limit never passes the server ceiling (' + over.slice(0, 3) + ')');
T.ok(!full.length, 'Riftfall 1 to 3 get the whole raise from floor 230 (' + full.slice(0, 3) + ')');
const k = mk(3, 346); T.ok(Math.round(L.wbCap(k, S2) / L.wbCap(k, S1)) === 46, 'Riftfall 3, floor 346: about 45.5 times (' + L.wbCap(k, S2) / L.wbCap(k, S1) + ')');
for (const [d, id] of [['2027-01-30T12:00:00Z', S1], ['2027-02-06T12:00:00Z', S2]]) {
  const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Test', 'unsworn'); s.np = 3; s.npAt = Date.parse('2026-12-25'); s.maxFloor = s.maxFloorEver = 346; for (const x of s.party) if (x) s.hp[x] = L.maxHpOf(s, x);
  T.ok(L.startAssault(s, Date.parse(d), 'x') && near(s.wb.cap, L.wbCap(s, id)), 'an assault on ' + d.slice(0, 10) + ' starts with that limit');
}
process.exit(T.done() ? 1 : 0);
