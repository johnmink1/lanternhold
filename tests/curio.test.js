// node tests/curio.test.js
// A Curio can be taken again from Pip for free, so getting rid of one must never pay: no gold, no Dust, no
// enchant to move, no quest progress (Kyvia, Discord 1 Dec 2026: salvage + "take it again" was endless gold).
const { L, party, suite } = require('./lib');
const T = suite('curio');
const s = party('mage', ['vael'], { floor: 151, lv: 200 });
s.np = 1; s.npTier = 1; if (!L.npPlus(s)) { s.maxFloorEver = 400; }
const id = L.CURIOS[0].id;
L.curiosOf(s)[id] = Date.now();
T.ok(L.npPlus(s), 'test save is in NP+');
let g0 = s.gold = 0, d0 = s.dust = 0;
const spare = L.rollGear(s, 151, null, () => 0.5); s.bag.push(spare);
for (let i = 0; i < 5; i++) {
  const it = L.retakeCurio(s, id); T.ok(!!it, `retake ${i + 1} gives the curio back`); if (!it) break;
  T.ok(L.salvageValue(it) === 0 && L.dustValue(it) === 0, `retake ${i + 1}: salvage value 0 and Dust 0`);
  if (L.enchList(it).length) T.ok(L.disenchant(s, it.uid, 0, spare.uid, 0) === null, `retake ${i + 1}: its enchant can't be moved off`);
  it.lk = 0; i % 2 ? L.smelt(s, it.uid) : L.salvage(s, it.uid);
  T.ok(!s.bag.includes(it), `retake ${i + 1}: discarded`);
}
T.ok(s.gold === g0 && s.dust === d0, `no gold or Dust from 5 retakes (gold ${s.gold}, dust ${s.dust})`);
T.ok(L.salvageValue(spare) > 0, 'ordinary gear still salvages for gold');
process.exit(T.done() ? 1 : 0);
