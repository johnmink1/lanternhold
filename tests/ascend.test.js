// node tests/ascend.test.js
// v166 rarity ladder + hero Ascension (John, 6 Dec 2026; Kyvia, Discord: Legendary hires out-scale your own hero ~5.5x).
// Each hire rarity has its own power, cost and growth; Epic is ~5x a Rare for the same gold. Your hero starts Rare and
// can Ascend to Epic (floor 100, 200 Embers) and Legendary (floor 200, 800 Embers); its power level is rebased at equal
// gold, gear checks use the Rare-price level (wearLv), and old saves' Epic hires are rebased once.
const { L, suite } = require('./lib');
const T = suite('ascend');
const r = Math.pow(1.07, 0.4), gold = (L0, cm) => cm * (Math.pow(r, L0) - 1);
const mk = () => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Test', 'unsworn'); s.levels.you = 556; s.maxFloor = s.maxFloorEver = 120; return s; };
{ const s = mk();
  T.ok(L.heroRar(s) === 'rare', 'a new hero is Rare');
  T.ok(/floor 100/.test(L.ascendWhy(Object.assign(mk(), { maxFloorEver: 90 }))), 'Epic needs floor 100');
  s.emberSpend = 150; T.ok(/200 Embers/.test(L.ascendWhy(s)), 'Epic needs 200 Embers: ' + L.ascendWhy(s));
  s.emberSpend = 250; const p0 = L.scale(s, 'you'), w0 = L.wearLv(s, 'you');
  T.ok(L.ascend(s) && L.heroRar(s) === 'epic', 'Ascends to Epic');
  T.ok(s.emberSpend === 50 && s.emberSpent === 200, 'spent 200 Embers');
  T.ok(s.levels.you < 556 && Math.abs(gold(s.levels.you, 11.5) - gold(556, 1)) / gold(556, 1) < 0.03, 'power level rebased at equal gold: ' + s.levels.you);
  const x = L.scale(s, 'you') / p0; T.ok(x > 3.5 && x < 7, 'about 5x stronger for the same gold: ' + x.toFixed(2));
  T.ok(Math.abs(L.wearLv(s, 'you') - w0) <= 1, 'gear level unchanged: ' + L.wearLv(s, 'you') + ' vs ' + w0);
  const it = { ilvl: Math.floor(w0 / 1.5), up: 0 }; T.ok(L.canWear(s, 'you', it), 'can still wear gear at its old power level');
  T.ok(L.trainCost(s, 'you', 1) > 10 * 8 * Math.pow(r, s.levels.you), 'training costs 11.5x per level');
  T.ok(/floor 200/.test(L.ascendWhy(s)), 'Legendary needs floor 200');
  s.maxFloorEver = 210; s.emberSpend = 800; T.ok(L.ascend(s) && L.heroRar(s) === 'legendary' && !L.ascendNext(s) && L.ascendWhy(s) === null, 'Ascends to Legendary, the top');
  const y = L.scale(s, 'you') / p0; T.ok(y > 10 && y < 30, 'Legendary hero 13-22x for the same gold: ' + y.toFixed(1));
  T.ok(!L.ascend(s), 'no tier past Legendary');
  const t = L.migrate(JSON.parse(JSON.stringify(s))); T.ok(t.heroRar === 'legendary' && t.levels.you === s.levels.you, 'Ascension survives a reload'); }
{ // old save: an Epic hire at power level 300 is rebased once, keeping its wage; a second load does not rebase again
  const s = mk(); const id = 'nepic1'; s.hires = s.hires || {};
  s.hires[id] = { rar: 'epic', kind: 'sign', at: 1, until: 0, m: { id, name: 'Tamsin', cls: 'tank', side: 'radiant', rar: 'epic', hue: 0 } };
  s.levels[id] = 300; s.unlocked.push(id); const o = JSON.parse(JSON.stringify(s)); delete o.ladV; delete o.heroRar;
  const w0 = L.npcWageAt('epic', 300, 0, 0) / 11.5;
  const a = L.migrate(o); T.ok(a.levels[id] < 300 && a.levels[id] > 150 && a.ladV === 1, 'old Epic hire rebased: ' + a.levels[id]);
  T.ok(a.heroRar === 'rare', 'old saves start Rare');
  T.ok(Math.abs(L.npcWageAt('epic', a.levels[id], 0, 0) / w0 - 1) < 0.05, 'Epic wage about the same after the rebase');
  const b = L.migrate(JSON.parse(JSON.stringify(a))); T.ok(b.levels[id] === a.levels[id], 'second load does not rebase again');
  const rare = Math.pow(300 * 32 * 1, 0.4), ep = L.scale(b, id); T.ok(ep / rare > 3, 'it comes out stronger: ' + (ep / rare).toFixed(2) + 'x'); }
{ const s = mk(); s.heroRar = 'epic'; T.ok(L.NP_KEEP ? L.NP_KEEP.includes('heroRar') : true, 'NP+ keeps Ascension');
  const c = L.npcRar('common'), u = L.npcRar('uncommon'); T.ok(c.g[0] < 2 && u.g[0] < 2, 'Common/Uncommon grow less per milestone'); }
process.exit(T.done() ? 1 : 0);
