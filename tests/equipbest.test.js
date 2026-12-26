// node tests/equipbest.test.js
// Kyvia, Discord 25 Dec 2026: Equip best offered far weaker gear for strong worn pieces. Worn gear that needs more power
// levels than its wearer has (after a Rekindle, or tempered past them) was left out of the comparison.
const { L, suite } = require('./lib');
const T = suite('Equip best');
const mk = (cls, lv) => { const s = L.newState(); L.startGame(s, 'multi', cls || 'necro', 'Test', 'unsworn'); s.maxFloor = s.maxFloorEver = s.floor = 60; s.levels.you = lv || 100; s.gold = 1e30; s.embers = 0; return s; };
const add = (s, uid, slot, ilvl, x) => { const it = Object.assign({ uid, cls: s.hero.cls, slot, rar: 'epic', ilvl, up: 0, t: 0 }, x || {}); s.bag.push(it); return it; };
const best = s => Object.keys(L.betterFor(s, 'you')).length;
{ const s = mk(); add(s, 'strong', 'main', 60, { up: 5 }); add(s, 'weak', 'main', 1, { rar: 'common' });
  T.ok(L.equip(s, 'you', 'strong', 'main'), 'the strong piece goes on');
  s.levels.you = 1;
  T.ok(best(s) === 0, 'after a Rekindle nothing weaker is suggested');
  T.ok(L.equipBest(s, 'you') === 0 && s.gear.you.main === 'strong', 'Equip best leaves the strong piece on'); }
{ const s = mk(); const it = add(s, 'strong', 'main', 60); add(s, 'weak', 'main', 40);
  L.equip(s, 'you', 'strong', 'main'); s.maxFloor = 200;
  T.ok(L.temper(s, 'strong') && L.reqLevel(it) > 100, 'tempered past its wearer');
  T.ok(L.equipBest(s, 'you') === 0 && s.gear.you.main === 'strong', 'Equip best keeps the tempered piece'); }
{ const s = mk(null, 1); add(s, 'high', 'main', 60); add(s, 'low', 'main', 1);
  L.equipBest(s, 'you');
  T.ok(s.gear.you.main === 'low', 'a pack piece above their power level is still not put on'); }
{ const s = mk(); add(s, 'old', 'main', 20); add(s, 'new', 'main', 60);
  L.equip(s, 'you', 'old', 'main'); s.levels.you = 90;
  T.ok(L.equipBest(s, 'you') === 1 && s.gear.you.main === 'new', 'a real upgrade is still put on'); }
{ const s = mk(); add(s, 'over', 'main', 20, { rar: 'common' }); add(s, 'better', 'main', 15, { up: 5 });
  L.equip(s, 'you', 'over', 'main'); s.levels.you = 25;
  T.ok(L.equipBest(s, 'you') === 1 && s.gear.you.main === 'better', 'a stronger piece still replaces a worn one above their power level'); }
{ const s = mk('tank'); add(s, 'chest', 'chest', 60, { up: 3 }); add(s, 'legs', 'legs', 60, { up: 3 }); add(s, 'c1', 'chest', 1); add(s, 'l1', 'legs', 1); add(s, 'r1', 'ring', 60); add(s, 'r2', 'ring', 1);
  L.equip(s, 'you', 'chest'); L.equip(s, 'you', 'legs'); L.equip(s, 'you', 'r1'); s.levels.you = 1;
  T.ok(L.equipBest(s, 'you') === 0 && s.gear.you.chest === 'chest' && s.gear.you.legs === 'legs' && s.gear.you.ring1 === 'r1', 'body, legs and ring stay too'); }
{ const s = mk(); add(s, 'strong', 'main', 60); add(s, 'weak', 'main', 1); L.equip(s, 'you', 'strong', 'main'); L.toggleLock(s, 'strong'); s.levels.you = 1;
  T.ok(best(s) === 0, 'a locked slot still holds'); }
process.exit(T.done() ? 1 : 0);
