// node tests/forge.test.js
// v179 the Forge (John, 24 Dec 2026): satchels cap parts, repeat guardians and far floors give less, recipes gate forging,
// finds roll once a minute, every power does something, and saves keep it all through Rekindle and NP+.
const { L, rng, COMP, party, badNumbers, suite } = require('./lib');
const T = suite('forge');
const mk = o => { const s = party('mage', [COMP.tank, COMP.healer, COMP.rogue, COMP.necro], Object.assign({ floor: 100, lv: 600 }, o)); s.gold = 1e18; return s; };
const add = (s, o) => { const it = Object.assign({ uid: 'x' + s.bag.length + Math.random(), cls: 'mage', slot: 'ring', rar: 'common', ilvl: 100, up: 0, t: 0, en: '', fp: 1 }, o); s.bag.push(it); return it; };
{ // parts
  const s = mk(), f = L.forgeOf(s);
  T.ok(L.satchelOf(s).id === 'worn' && f.p === 0, 'everyone starts with the empty Worn Pouch');
  T.ok(L.partsOf(s, add(s, { rar: 'rare' })) === 10, 'a Rare from floor 100 gives 10 parts');
  T.ok(L.partsOf(s, add(s, { rar: 'rare', fp: 3 })) === 2, 'the same from a repeat guardian gives a fifth');
  T.ok(L.partsOf(s, add(s, { rar: 'rare', fp: undefined })) === 0.5, 'bought or old gear gives very little');
  for (const o of [{ lk: 1 }, { rar: 'set', set: 'vigil' }, { rar: 'epic', rset: 1 }, { cu: 'die' }, { rar: 'rare', pw: 'mage1' }]) T.ok(L.breakDown(s, add(s, o).uid) === 0, 'cannot break down ' + JSON.stringify(o));
  s.bag = []; for (let i = 0; i < 20; i++) add(s, { rar: 'epic', cls: 'paladin', slot: 'chest' });
  const r = L.breakMany(s, ['epic']); T.ok(f.p === 50 && s.bag.length === 20 - r.n && r.n === 3, `breaking down stops at the cap (${f.p} parts from ${r.n}, ${s.bag.length} pieces kept)`);
  s.autoScrap = { on: true, r: ['common'], up: true, pt: true }; const d0 = s.dust || 0; L.packFind(s, add({ bag: [] }, {}), []); T.ok((s.dust || 0) > d0 && f.p === 50, 'auto-scrap gives Dust again once the satchel is full');
  f.p = 0; const d1 = s.dust; L.packFind(s, add({ bag: [] }, {}), []); T.ok(f.p === 2 && s.dust === d1, 'auto-scrap gives parts while there is room');
}
{ // satchels
  const s = mk(), f = L.forgeOf(s);
  T.ok(!L.buySatchel(s, 'deep') && L.buySatchel(s, 'miner') && f.on === 'miner' && !L.buySatchel(s, 'miner'), 'only the Miner’s Satchel is for sale, once');
  f.p = 120; T.ok(!L.wearSatchel(s, 'worn'), 'a satchel too small for the parts cannot be worn'); f.p = 10; T.ok(L.wearSatchel(s, 'worn'), 'a smaller one can once they fit');
  T.ok(L.sellSatchel(s, 'miner') === 0 && L.sellSatchel(s, 'worn') === 0, 'shop satchels do not sell back'); f.own.runed = 1; f.on = 'runed'; T.ok(!L.sellSatchel(s, 'runed'), 'the worn one cannot be sold'); f.on = 'worn'; T.ok(L.sellSatchel(s, 'runed') > 0 && !f.own.runed, 'a found one sells');
}
{ // recipes and forging
  const s = mk(), f = L.forgeOf(s), now = 1e12, shop = L.recipeShop(s, now);
  T.ok(shop.filter(x => x.rar === 'fine').length === 4 && shop.filter(x => x.rar === 'rare').length === 1 && !shop.some(x => /epic|legend/.test(x.rar)), 'the shop has the Fine recipes and one Rare a day');
  T.ok(L.recipeShop(s, now + 1000).map(x => x.id).join() === shop.map(x => x.id).join(), 'the daily Rare does not reroll');
  T.ok(!L.buyRecipe(s, 'mage3', now) && L.forgeWhy(s, 'mage3') === 'recipe' && !L.forgeItem(s, 'mage3'), 'a Legendary recipe cannot be bought or forged unknown');
  f.k.mage3 = 1; f.p = 50; T.ok(L.forgeWhy(s, 'mage3') === 'satchel', 'a Legendary needs a bigger satchel'); f.own.deep = 1; L.wearSatchel(s, 'deep'); T.ok(L.forgeWhy(s, 'mage3') === 'parts', 'then the parts'); f.p = 1000;
  const it = L.forgeItem(s, 'mage3'); T.ok(it && it.lk && it.ilvl === L.temperTo(s) && f.p === 0 && L.gearName(it) === 'Eye of the Storm', 'forging spends the parts and makes a locked, named piece');
  T.ok(L.partsOf(s, it) === 0, 'forged gear does not break down');
}
{ // every power does something when worn, and nothing breaks
  const cast = (rc, on) => {
    const s = party(rc.cls || 'mage', [], { floor: 100, lv: 600 }), f = L.forgeOf(s); s.gold = 1e18; f.own.deep = 1; f.on = 'deep'; f.k[rc.id] = 1; f.p = 1000;
    const it = L.forgeItem(s, rc.id, rng(3)); it.en = ''; it.ilvl = 1; T.ok(L.equip(s, 'you', it.uid), rc.id + ' can be worn'); if (!on) delete it.pw;
    const now = 1e12, g0 = L.partsOf(s, add(s, { rar: 'epic' })); s.foe = { hp: 1e12, max: 1e12, atk: 0, name: 'Dummy', sprite: 'rat', boss: true }; s.hp.you = 1; s.res = { you: 100 };
    const lamp = L.lanternTime ? L.lanternTime(s) : 0, gold = L.goldMult(s); L.castAbility(s, 'you', now, []); const a = s.abil.you || {};
    return JSON.stringify([a.until, a.readyAt, Math.round(s.hp.you), (s.minions || []).map(m => Math.round(m.dps)), s.fx, Math.round(L.totalDps(s, now + 100)), Math.round(1e12 - s.foe.hp), g0, lamp, gold]);
  };
  const M = Math.random; Math.random = () => 0.5;
  for (const rc of L.RECIPES) if (rc.id !== 'seeker') T.ok(cast(rc, true) !== cast(rc, false), `${rc.name}: ${rc.fx}`);
  Math.random = M; const s = mk(); s.bag.push({ uid: 'q', cls: 'mage', slot: 'neck', rar: 'fine', pw: 'seeker', ilvl: 1, up: 0, t: 0, en: '' }); s.gear.you = { neck: 'q' }; T.ok(L.powParty(s, 'loot') === 0.05, 'Seeker’s Eye counts for the party');
}
{ // finds: once a minute, only from the right foes, and certain after twice the odds
  const s = mk(), f = L.forgeOf(s), no = () => 0.999, boss = { boss: true }; let now = 1e12; s.floor = 120;
  L.forgeFind(s, boss, no, [], now); L.forgeFind(s, boss, no, [], now + 5000); T.ok(f.mi.rare === 1, 'two guardians in five seconds roll once');
  L.forgeFind(s, {}, no, [], now + 1e6); L.forgeFind(s, { boss: true, world: 1 }, no, [], now + 1e6); T.ok(f.mi.rare === 1, 'plain foes and world bosses do not roll');
  T.ok(L.forgeHunt(s, boss, 120).some(h => h.key === 'legend' && h.recipes[0].id === 'mage3') && !L.forgeHunt(s, boss, 115).some(h => h.key === 'legend'), 'a Legendary recipe drops only from its own guardian');
  T.ok(!L.forgeHunt(s, { chest: 1 }, 120).some(h => h.key !== 'rare' && h.key !== 'runed'), 'chests only give Rare finds');
  f.mi = { rare: 359 }; const ev = []; L.forgeFind(s, boss, no, ev, now + 2e6); T.ok(ev.some(e => e.type === 'recipe'), 'the 360th miss in a row finds a Rare recipe');
  const q = mk({ floor: 60 }), r = rng(4); let n = 0; for (let i = 0; i < 6000; i++) { const e = []; L.forgeFind(q, { chest: 1 }, r, e, 1e12 + i * 60e3); n += e.filter(x => x.type === 'recipe').length; } T.ok(n === 5 && L.forgeHunt(q, { chest: 1 }, 60).length === 0, `a party finds its own five Rare recipes, then no more (${n})`);
}
{ // saves
  const s = mk(), f = L.forgeOf(s); Object.assign(f, { p: 33.5, on: 'runed', g: 90 }); f.own.runed = 1; f.k.rogue3 = 5; s.bag.push({ uid: 'z', cls: 'rogue', slot: 'main', ty: 'dagger', rar: 'legend', pw: 'rogue3', ilvl: 9, up: 0, t: 0, en: '', lk: 1 });
  const t = L.migrate(JSON.parse(JSON.stringify(s))); T.ok(JSON.stringify(t.forge) === JSON.stringify(L.forgeNorm(f)) && t.forge.p === 33.5 && t.bag.find(x => x.uid === 'z').pw === 'rogue3', 'a save keeps parts, satchels, recipes and forged gear');
  const o = L.migrate(JSON.parse(JSON.stringify(Object.assign({}, s, { forge: undefined })))); T.ok(o.forge.on === 'worn' && o.forge.p === 0, 'an older save starts with the pouch');
  T.ok(L.forgeNorm({ p: 1e9, on: 'deep', own: {}, k: { nope: 1 } }).p === 50, 'a tampered save is held to the satchel it owns');
  s.hxp = 1e12; s.maxFloor = 120; L.rekindle(s); T.ok(s.forge.k.rogue3 && s.forge.own.runed && s.forge.g === 0, 'a Rekindle keeps them, and guardians count as new again');
  T.ok(L.startNP(s, 1, Date.now(), true) && s.forge.k.rogue3 && s.forge.on === 'runed', 'NP+ keeps them too'); T.ok(!badNumbers(s).length, 'no broken numbers');
}
process.exit(T.done() ? 1 : 0);
