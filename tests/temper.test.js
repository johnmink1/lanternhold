// node tests/temper.test.js
// v173 Temper (Kyvia, Discord 9 Dec 2026; John picked it 9 Dec): the Armorer raises a piece to the item level gear drops
// at on your deepest floor, keeping rarity, set, enchants, affix and upgrades. Never above a fresh drop.
const { L, suite } = require('./lib');
const T = suite('Armorer Temper');
const mk = (np, fl) => { const s = L.newState(); L.startGame(s, 'multi', 'necro', 'Test', 'unsworn'); s.np = np; s.maxFloor = s.floor = fl; s.gold = 1e30; return s; };
const piece = (s, ilvl, extra) => { const it = Object.assign(L.rollGear(s, 50, {}, () => 0.5), { uid: 'p' + ilvl + Math.random(), rar: 'set', rset: 3, slot: 'chest', up: 4, ilvl, en: 'a5b5c5', aff: { j: 'smith', v: 0.2 } }, extra || {}); s.bag.push(it); return it; };
{ const s = mk(2, 200), it = piece(s, 150), to = L.npIlvl(s, 200);
  T.ok(to === 240, 'NP+2 floor 200 tempers to item level 240 (' + to + ')');
  T.ok(L.canTemper(s, it), 'an item level 150 set piece can be tempered');
  const pct0 = L.gearPct(it), r = L.temper(s, it.uid);
  T.ok(r && it.ilvl === 240 && r.was === 150, 'it is now item level 240');
  T.ok(it.en === 'a5b5c5' && it.up === 4 && it.rset === 3 && it.rar === 'set' && it.aff && it.aff.j === 'smith', 'enchants, upgrades, set, rarity and affix stay');
  T.ok(it.t === 2, 'it now counts as an NP+2 piece');
  T.ok(L.gearPct(it) > pct0 * 1.15, 'it is stronger (' + (L.gearPct(it) / pct0).toFixed(2) + 'x)');
  T.ok(!L.canTemper(s, it), 'it cannot be tempered again at the same depth');
  s.maxFloor = 210; T.ok(L.canTemper(s, it) === (L.npIlvl(s, 210) - 240 >= L.TEMPER_GAP), 'deeper floors open another temper'); }
{ const s = mk(2, 200), it = piece(s, 237); T.ok(!L.canTemper(s, it), 'a gain under ' + L.TEMPER_GAP + ' item levels is refused'); }
{ const s = mk(0, 120), cu = piece(s, 50, { cu: 'x' }), gob = piece(s, 50, { gob: 1, rar: 'goblin' }), gg = piece(s, 50, { wb: L.GG });
  T.ok(!L.canTemper(s, cu) && !L.canTemper(s, gob) && L.canTemper(s, gg), 'curios and goblin sacks are left out; Gilded rings can be tempered (v187)'); }
{ const s = mk(2, 200), far = piece(s, 10), near = piece(s, 200);
  const cf = L.temperCost(s, far), cn = L.temperCost(s, near), hr = L.priceH(s, 1);
  T.ok(cf > cn, 'a longer climb costs more (' + cf + ' vs ' + cn + ')');
  T.ok(cf <= L.priceH(s, L.TEMPER_H) && cn >= L.priceH(s, L.TEMPER_MIN_H), 'cost stays between ' + L.TEMPER_MIN_H + ' and ' + L.TEMPER_H + ' hours of income');
  s.gold = cf - 1; T.ok(L.temper(s, far.uid) === null && far.ilvl === 10, 'no temper without the gold');
  s.gold = cf; T.ok(L.temper(s, far.uid) && s.gold === 0, 'gold is taken'); }
process.exit(T.done() ? 1 : 0);
