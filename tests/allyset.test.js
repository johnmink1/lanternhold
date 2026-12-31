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
// v206 (Kyvia, 31 Dec 2026): region-set stats, any class, a party buff at four pieces, and the trade for a region piece.
let u = 0;
const SL = ['head', 'chest', 'legs', 'feet'];
const piece = (o, slot) => L.normItem(Object.assign({ uid: 'a' + u++, cls: 'mage', slot, rar: 'set', ilvl: 320, up: 0, t: 0, en: '' }, o));
const wear = (s, id, o, n = 4) => { s.gear[id] = {}; for (const k of SL.slice(0, n)) { const it = piece(o, k); s.bag.push(it); s.gear[id][k] = it.uid; } L.enchDirty(); };
const team = sets => { const s = party('mage', [COMP.tank, COMP.healer, COMP.rogue, COMP.necro], { floor: 320, lv: 640 }); s.bag = []; s.gear = {}; for (const id in sets) wear(s, id, ...[].concat(sets[id])); return s; };
const A = { aset: 'unsworn' }, R = { rset: 31 };
for (const k of SL) T.ok(JSON.stringify(L.itemStats(piece(A, k))) === JSON.stringify(L.itemStats(piece(R, k))), k + ': same stats as a region piece');
T.ok(L.HERO_CLASSES.every(c => L.usable(c, piece(A, 'chest'))), 'any class can wear a piece');
T.ok(!L.mergeable(piece(A, 'chest'), piece({ aset: 'mercy' }, 'chest')) && L.mergeable(piece(A, 'chest'), piece(A, 'chest')), 'pieces merge only within one alliance set');
const dps = (s, id) => L.memberDps(s, id, 1e12), near = (a, b) => Math.abs(a / b - 1) < 1e-9;
const hit = s => L.soak(s, 'you', 1000, 1e12, () => 0.99);
{ const none = team({}), one = team({ [COMP.tank]: A }), two = team({ [COMP.tank]: A, [COMP.healer]: A }), three = team({ [COMP.tank]: [A, 3] });
  T.ok(near(dps(one, 'you'), dps(none, 'you') * 1.05) && near(hit(one), hit(none) * 0.85), 'four pieces on the tank: the hero deals 5% more and takes 15% less');
  T.ok(near(dps(two, 'you'), dps(one, 'you')) && near(hit(two), hit(one)), 'a second full set adds nothing');
  T.ok(near(dps(three, 'you'), dps(none, 'you')) && near(hit(three), hit(none)), 'three pieces give no party buff');
  const mix = team({}); mix.gear[COMP.tank] = {}; SL.forEach((k, i) => { const it = piece({ aset: i % 2 ? 'mercy' : 'tide' }, k); mix.bag.push(it); mix.gear[COMP.tank][k] = it.uid; });
  T.ok(near(hit(mix), hit(none)), 'two and two from different alliances give no party buff');
  T.ok(L.perkList(one).some(g => g.rows.some(r => r.n === 'Alliance set')) && !L.perkList(none).some(g => g.rows.some(r => r.n === 'Alliance set')), 'the Perks tab lists it');
  const own = team({ you: A }), bare = team({ you: A }); const k = L.buildCard(own).d, plain = L.steadyDps ? L.steadyDps(bare, 'you') : null;
  T.ok(plain == null || Math.abs(k * 1.05 / plain - 1) < 0.02, 'a borrowed hero does not carry the party buff along'); }
{ const h = team({ [COMP.healer]: A }), n = team({ [COMP.healer]: [A, 3] });
  T.ok(L.gearMult(h, COMP.healer, 'heal') / L.gearMult(n, COMP.healer, 'heal') > 1.4, 'four pieces raise a Healer’s healing'); }
for (const i of [31, 34, 38]) for (const side of Object.keys(L.ALLY_SETS)) T.ok(dps(team({ you: { aset: side } }), 'you') < dps(team({ you: { rset: i } }), 'you'), side + ' on the hero stays under ' + L.REGION_SETS[i].name);
{ const s = team({ [COMP.tank]: A }), n0 = s.bag.length; const add = (o, x) => { const it = Object.assign(piece(o, 'head'), x); s.bag.push(it); return it; };
  s.maxFloorEver = 325; add(A, { lk: 1 }); add(A, { up: 1 }); const lo = add(A); s.loadouts = [{ n: 'x', g: { you: { head: lo.uid } } }]; const rift = add(A, { en: 'a0' });
  for (let i = 0; i < 24; i++) add(A, { ilvl: 330 - i });
  T.ok(L.asetSpares(s).length === 24, `worn, locked, upgraded, loadout and tier X pieces are not spares (${L.asetSpares(s).length} of 24)`);
  T.ok(L.asetTrade(s, 31, 'legs', []) === null && s.bag.length === n0 + 28, '24 spares buy nothing and cost nothing');
  const best = add(A, { ilvl: 400 }), extra = add(A, { ilvl: 390 });
  T.ok(L.asetOffers(s).join() === '31', 'only regions whose guardian was reached are on offer');
  T.ok(L.asetTrade(s, 32, 'legs', []) === null && L.asetTrade(s, 5, 'legs', []) === null && L.asetTrade(s, 31, 'main', []) === null, 'no other region, no early region, no weapon');
  const q = L.asetTrade(s, 31, 'legs', []);
  T.ok(q && q.item.rset === 31 && q.item.slot === 'legs' && q.item.ilvl === 320 && q.paid.length === 25, 'the trade gives the piece you chose');
  T.ok(s.bag.includes(best) && !s.bag.includes(extra) && s.bag.includes(lo) && s.bag.includes(rift) && s.bag.length === n0 + 6, 'the lowest item levels are used, the kept pieces stay');
  T.ok(Object.values(s.gear[COMP.tank]).every(id => s.bag.some(x => x.uid === id)), 'worn pieces stay'); }
process.exit(T.done() ? 1 : 0);
