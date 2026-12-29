// node tests/allyset.test.js
// Kyvia, Discord 28 Dec 2026: alliance Legendary sets had no listed rate on floors 311+, and none ever dropped. The
// guardian's ordinary gear roll replaced the piece. The map's odds are checked against real drops here.
const { L, party, rng, suite, COMP } = require('./lib');
const T = suite('alliance Legendary sets');
L.setEarly && L.setEarly(true);
const at = (f, fx) => { const s = party('mage', [COMP.tank, COMP.healer], { floor: f, lv: 300 }); s.boh = true; if (fx) fx(s); return s; };
const drops = (s, n, seed) => { const c = { aset: 0, rset: 0, any: 0 }, r = rng(seed); for (let i = 0; i < n; i++) { s.bag = []; L.dropGear(s, { boss: true }, r, []); for (const x of s.bag) { c.any++; if (x.aset) c.aset++; if (x.rset != null) c.rset++; } } return c; };
const keeper = s => { s.keeper = { name: 'K', until: Date.now() + 1e9 }; };
const reno = s => { s.reno = { garden: 1 }; };
const lucky = s => { s.stats2 = null; s.tonics = s.tonics || {}; keeper(s); reno(s); };
const row = (s, first, id) => L.regionLoot(s, first).rows.find(x => x.id === id);
const N = 60000;
for (const [n, fx] of [['no bonus', null], ['Keeper and Lantern Garden', lucky]]) {
  const s = at(320, fx), want = row(s, 311, 'aset'), p = want && want.src[0][1], got = drops(s, N, 5), b = L.regionLoot(s, 311).bonus;
  T.ok(p > 0.029, `${n}: the map lists a rate (${p})`);
  T.ok(p && Math.abs(got.aset / N / p - 1) < 0.1, `${n}: real drops match it (${(got.aset / N * 100).toFixed(2)}% against ${(p * 100).toFixed(2)}%)`);
  const all = L.regionLoot(s, 311).rows.filter(x => !x.flat).reduce((a, x) => a + ((x.src.find(y => y[0] === 'Boss') || [0, 0])[1]), 0);
  T.ok(Math.abs(got.any / N / all - 1) < 0.03, `${n}: the whole guardian list adds up (${(got.any / N).toFixed(3)} against ${all.toFixed(3)})`);
  T.ok(Math.abs(1 + b.parts.reduce((a, x) => a + x[1], 0) - b.total) < 1e-9, `${n}: the listed bonuses add up to the total (${b.total.toFixed(3)})`);
}
T.ok(L.regionLoot(at(320, lucky), 311).bonus.total > 1.26, 'the Keeper and Hold works count');
{ // the case that never dropped one: gear finds past +67% made the ordinary roll certain
  const s = at(320); s.keeper = { name: 'K', until: Date.now() + 1e9 }; const real = Math.random, r = rng(9); let n = 0, k = 0;
  // the first roll misses the region set, the second hits the alliance set, every later roll is 0 (all of them "hit")
  for (let i = 0; i < 50; i++) { s.bag = []; let c = 0; L.dropGear(s, { boss: true }, () => [0.99, 0][c++] || 0, []); n++; if (s.bag[0] && s.bag[0].aset) k++; }
  T.ok(k === n, `an alliance piece is never rolled over (${k} of ${n})`); }
T.ok(!row(at(310), 301, 'aset') && drops(at(310), 5000, 3).aset === 0, 'nothing listed or dropped above floor 311');
for (const side of Object.keys(L.ALLY_SETS)) { const s = at(320); s.hero.side = side; const w = row(s, 311, 'aset'); T.ok(w && w.name === L.ALLY_SETS[side].name, `${side}: its own set is listed`); }
{ const s = at(320); s.autoScrap = { on: true, r: L.RARITY.map(x => x.id), up: true }; T.ok(drops(s, 3000, 4).aset > 40, 'auto-scrap never takes a piece'); }
process.exit(T.done() ? 1 : 0);
