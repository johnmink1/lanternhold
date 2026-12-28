// node tests/npmythic.test.js
// v187 (Kyvia, 28 Dec 2026; John picked "Keep both"): Mythics with their upgrades, boss shards and Gilded shards go along
// into a New Playthrough. Everything else worn or packed still resets.
const { L, party, suite, badNumbers } = require('./lib');
const T = suite('NP+ keeps Mythics and shards');
const mk = (cls, np) => { const s = party(cls, ['vael'], { floor: 401, lv: 900 }); s.np = np; s.maxFloor = s.maxFloorEver = 401; s.shards = [3, 40, 0, 7, 12]; s.wbTok = 55; s.gear = s.gear || {}; s.gear.you = {}; s.bag = [];
  const add = o => { const it = Object.assign({ uid: 'u' + s.bag.length, cls, ilvl: 380, up: 0, t: np, en: 'a9c9' }, o); s.bag.push(it); return it; };
  s.gear.you.main = add({ slot: 'main', rar: 'mythic', wb: 1, up: 10 }).uid; add({ slot: 'neck', rar: 'mythic', wb: 2, up: 3 }); add({ slot: 'ring', rar: 'mythic', wb: 4, gr: 0, up: 5 });
  add({ slot: 'head', rar: 'epic', up: 5 }); add({ slot: 'neck', rar: 'epic', cu: 'x' }); add({ slot: 'chest', rar: 'legend', pw: 'rogue3' }); return s; };
for (const [cls, np] of [['rogue', 0], ['mage', 3], ['tank', 9]]) {
  const s = mk(cls, np), old = s.bag[0]; T.ok(L.startNP(s, np + 1, Date.now(), true), `${cls}: NP+${np + 1} starts`);
  const m = s.bag.filter(i => i.rar === 'mythic');
  T.ok(m.length === 3 && s.bag.length === 3, `${cls}: the three Mythics come along and nothing else (${s.bag.map(i => i.rar)})`);
  T.ok(m[0].up === 10 && m[1].up === 3 && m[2].up === 5 && m[2].gr === 0 && m.every(i => i.en === 'a9c9' && i.lk), `${cls}: upgrades and enchantments stay, and they are locked`);
  T.ok(m.every(i => i.ilvl === L.npIlvl(s, 1) && i.t === np + 1) && old.ilvl === 380, `${cls}: item level drops to floor 1 (${m[0].ilvl})`);
  T.ok(!s.gear.you || !Object.values(s.gear.you).some(u => s.bag.some(i => i.uid === u && i.rar !== 'mythic')), `${cls}: no old gear is worn`);
  T.ok(s.shards.join() === '3,40,0,7,12' && s.wbTok === 55, `${cls}: shards and Rift tokens stay (${s.shards})`);
  s.levels.you = 5; T.ok(L.canWear(s, 'you', m[0]), `${cls}: it can be worn in the new tier`);
  s.maxFloor = s.maxFloorEver = 60; s.gold = 1e15; T.ok(L.canTemper(s, m[0]) && L.canTemper(s, m[2]), `${cls}: the boss piece and the Gilded ring can be tempered`);
  L.temper(s, m[0].uid); T.ok(m[0].ilvl === L.temperTo(s) && m[0].up === 10, `${cls}: tempering raises it to today's drops (${m[0].ilvl})`);
  T.ok(!badNumbers(s).length, `${cls}: no broken numbers`);
}
{ const s = mk('rogue', 0); s.bag = s.bag.filter(i => i.rar !== 'mythic'); delete s.shards; T.ok(L.startNP(s, 1, Date.now(), true) && !s.bag.length, 'a hero without Mythics starts empty'); T.ok(L.shardsOf(s).every(x => !x), 'and without shards'); }
{ const s = mk('rogue', 0); L.startNP(s, 1, Date.now(), true); const r = JSON.parse(JSON.stringify(s)); L.startNP(s, 1, Date.now(), true); T.ok(s.bag.length === r.bag.length, 'a second start on the same tier copies nothing'); }
process.exit(T.done() ? 1 : 0);
