// node tests/forge.test.js
// v179 the Forge (John, 24 Dec 2026): satchels cap parts, repeat guardians and far floors give less, recipes gate forging,
// finds roll once a minute, every power does something, and saves keep it all through Rekindle and NP+.
const { L, rng, COMP, party, badNumbers, suite } = require('./lib');
const T = suite('forge');
const mk = o => { const s = party('mage', [COMP.tank, COMP.healer, COMP.rogue, COMP.necro], Object.assign({ floor: 100, lv: 600 }, o)); s.gold = 1e18; s.dust = 1e6; return s; };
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
  T.ok(shop.filter(x => x.rar === 'fine').length === 5 && shop.filter(x => x.rar === 'rare').length === 1 && !shop.some(x => /epic|legend/.test(x.rar)), 'the shop has the Fine recipes and one Rare a day');
  T.ok(L.recipeShop(s, now + 1000).map(x => x.id).join() === shop.map(x => x.id).join(), 'the daily Rare does not reroll');
  T.ok(!L.buyRecipe(s, 'mage3', now) && L.forgeWhy(s, 'mage3') === 'recipe' && !L.forgeItem(s, 'mage3'), 'a Legendary recipe cannot be bought or forged unknown');
  f.k.mage3 = 1; f.p = 50; T.ok(L.forgeWhy(s, 'mage3') === 'satchel', 'a Legendary needs a bigger satchel'); f.own.deep = 1; L.wearSatchel(s, 'deep'); T.ok(L.forgeWhy(s, 'mage3') === 'parts', 'then the parts'); f.p = 1000;
  s.dust = 1499; T.ok(L.forgeWhy(s, 'mage3') === 'dust' && !L.forgeItem(s, 'mage3') && f.p === 1000, 'and 1,500 Dust; short of it nothing is spent'); s.dust = 1600;
  const it = L.forgeItem(s, 'mage3'); T.ok(s.dust === 100, 'forging spends the Dust'); T.ok(it && it.lk && it.ilvl === L.temperTo(s) && f.p === 0 && L.gearName(it) === 'Eye of the Storm', 'forging spends the parts and makes a locked, named piece');
  T.ok(L.partsOf(s, it) === 0, 'forged gear does not break down');
}
{ // v197 upgrading forged gear costs gold and parts (John, 30 Dec 2026)
  const s = mk(), f = L.forgeOf(s); f.own.deep = 1; f.on = 'deep';
  for (const [rar, pw] of [['fine', 'wick'], ['rare', 'mage1'], ['epic', 'mage2'], ['legend', 'mage3']]) {
    const it = add(s, { rar, pw, slot: L.RECIPE_BY[pw].slot }), steps = []; f.p = 1000; let left = 1000;
    for (let i = 0; i < 10; i++) { const p = L.upgradeParts(it), g = s.gold, c = L.upgradeCost(it); f.p = p - 0.5; T.ok(!L.upgrade(s, it.uid) && it.up === i && s.gold === g && f.p === p - 0.5, rar + ': one part short spends nothing'); f.p = p; T.ok(L.upgrade(s, it.uid) && f.p === 0 && s.gold === g - c && it.up === i + 1, rar + ' +' + (i + 1) + ' takes ' + p + ' parts and the gold'); steps.push(p); }
    const sum = steps.reduce((a, b) => a + b, 0), k = L.FORGE_COST[rar]; T.ok(sum >= k && sum <= k + 10 && steps.every((x, i) => !i || x >= steps[i - 1]), `${rar}: +1 to +10 takes ${sum} parts (forging took ${k}): ${steps.join(' ')}`);
    T.ok(L.upgradeParts(it) === 0 && !L.upgrade(s, it.uid), rar + ' stops at +10');
  }
  f.p = 0; const it = add(s, { rar: 'epic' }); T.ok(L.upgradeParts(it) === 0 && L.upgrade(s, it.uid) && f.p === 0, 'ordinary gear still takes only gold');
  const w = add(s, { rar: 'fine', pw: 'wick' }); f.p = 50; s.gold = 0; T.ok(!L.upgrade(s, w.uid) && f.p === 50, 'without the gold no parts are spent');
  T.ok(L.SATCHELS.every(b => ['fine', 'rare', 'epic', 'legend'].filter(r => L.FORGE_COST[r] <= b.cap).every(r => Math.ceil(L.FORGE_COST[r] * 10 / 55) <= b.cap)), 'a satchel big enough to forge a piece can hold every upgrade step');
}
{ // every power does something when worn, and nothing breaks
  const cast = (rc, on) => {
    const s = party(rc.cls || 'mage', [], { floor: 100, lv: 600 }), f = L.forgeOf(s); s.gold = 1e18; s.dust = 1e6; f.own.deep = 1; f.on = 'deep'; f.k[rc.id] = 1; f.p = 1000;
    const it = L.forgeItem(s, rc.id, rng(3)); it.en = ''; it.ilvl = 1; T.ok(L.equip(s, 'you', it.uid), rc.id + ' can be worn'); if (!on) delete it.pw;
    const now = 1e12, g0 = L.partsOf(s, add(s, { rar: 'epic' })); s.foe = { hp: 1e12, max: 1e12, atk: 0, name: 'Dummy', sprite: 'rat', boss: true }; s.hp.you = 1; s.res = { you: 100 }; if (rc.k.exec) s.foe.hp = 4e11; if (rc.k.third) s.abil.you = { readyAt: 0, until: 0, n: 2 };
    if (rc.k.raise) { [COMP.tank, COMP.rogue, COMP.necro].forEach((x, i) => { if (!s.unlocked.includes(x)) s.unlocked.push(x); s.levels[x] = 600; L.seat(s, x, i + 1); s.down[x] = 1; }); }
    const lamp = L.lanternTime ? L.lanternTime(s) : 0, gold = L.goldMult(s); L.castAbility(s, 'you', now, []); const a = s.abil.you || {};
    return JSON.stringify([a.until, a.readyAt, Math.round(s.hp.you), (s.minions || []).map(m => [Math.round(m.dps), Math.round(m.hp)]), Math.round(s.res.you), s.fx, Math.round(L.totalDps(s, now + 100)), Math.round(s.foe.hp), Object.keys(s.down).length, Math.round(L.memberDps(s, 'you', now + 9e5)), g0, lamp, gold]);
  };
  const M = Math.random; Math.random = () => 0.5;
  for (const rc of L.RECIPES) if (!rc.k.loot && !rc.k.xp) T.ok(cast(rc, true) !== cast(rc, false), `${rc.name}: ${rc.fx}`);
  Math.random = M; const s = mk(); s.bag.push({ uid: 'q', cls: 'mage', slot: 'neck', rar: 'fine', pw: 'seeker', ilvl: 1, up: 0, t: 0, en: '' }); s.gear.you = { neck: 'q' }; T.ok(L.powParty(s, 'loot') === 0.05, 'Seeker’s Eye counts for the party');
}
{ // the second set of powers does what its card says
  const go = (id, o) => {
    const rc = L.RECIPE_BY[id], M = Math.random; Math.random = () => 0.5; o = o || {};
    const run = on => { const s = party(rc.cls, [COMP.tank, COMP.healer, COMP.rogue].filter(x => x), { floor: 100, lv: 600 }), f = L.forgeOf(s); f.own.deep = 1; f.on = 'deep'; s.dust = 1e6; f.k[id] = 1; f.p = 1000; s.bag = []; s.gear = {};
      const it = L.forgeItem(s, id, rng(3)); it.en = ''; it.ilvl = 1; L.equip(s, 'you', it.uid); if (!on) { delete it.pw; if (it.rar === 'rare') it.rar = 'epic'; }
      s.foe = { hp: (o.hp || 1) * 1e13, max: 1e13, atk: 0, name: 'Dummy', sprite: 'rat', boss: true }; s.minions = []; s.res = { you: 100 }; for (const x of s.party) if (x) s.hp[x] = 1;
      const others = s.party.filter(x => x && x !== 'you'); if (o.down) others.forEach(x => { s.down[x] = 1; });
      let now = 1e12; const hits = []; for (let i = 0; i < (o.casts || 1); i++) { const h = s.foe.hp; L.castAbility(s, 'you', now, []); hits.push(h - s.foe.hp); now += 60e3; s.res.you = 100; }
      const s2 = { s, hits, down: others.filter(x => s.down[x]).length, at: 1e12 + 100 }; return s2; };
    const r = [run(true), run(false)]; Math.random = M; return r; };
  const near = (a, b) => Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b));
  { const [a, b] = go('rogue4', { hp: 0.4 }), [c, d] = go('rogue4'); T.ok(near(a.hits[0], b.hits[0] * 1.4) && near(c.hits[0], d.hits[0]), 'Last Cut: 40% more only below half health'); }
  { const [a, b] = go('rogue6', { casts: 6 }); T.ok(a.hits.every((h, i) => near(h, b.hits[i] * (i % 3 === 2 ? 2 : 1))), 'The Third Shadow: every third Backstab is double'); }
  { const [a, b] = go('healer6', { down: 1 }); T.ok(b.down - a.down === 2, `Bellkeeper’s Scepter lifts two more (${b.down} left down, then ${a.down})`); }
  { const [a, b] = go('paladin6', { down: 1 }); T.ok(b.down - a.down === 1, 'Kept Promise lifts one ally'); }
  { const [a, b] = go('mage4'); T.ok(a.hits[0] > 0 && b.hits[0] === 0, 'First Spark strikes as the storm opens'); }
  { const [a, b] = go('mage6'); T.ok(near(L.memberDps(a.s, 'you', 1e12 + 9e5), L.memberDps(b.s, 'you', 1e12 + 9e5) * 1.5) && near(L.memberDps(a.s, 'you', a.at), L.memberDps(b.s, 'you', b.at)), 'Everburning Coal works only between storms'); }
  { const [a, b] = go('necro6'); T.ok(near(L.memberDps(a.s, 'you', a.at), L.memberDps(b.s, 'you', b.at) * 1.6) && near(L.memberDps(a.s, 'you', a.at + 9e6), L.memberDps(b.s, 'you', b.at + 9e6)), 'the Ledger counts standing skeletons'); }
  for (const id of ['mage6', 'necro6']) { const [a, b] = go(id); T.ok(L.steadyPartyDps(a.s) > L.steadyPartyDps(b.s), id + ' counts for away income'); }
  T.ok(L.RECIPES.length === 53 && ['rare', 'epic', 'legend'].every(r => L.HERO_CLASSES.every(c => L.RECIPES.filter(x => x.cls === c && x.rar === r).length === 2)), 'two recipes per class and rarity');
  T.ok(L.RECIPES.filter(x => x.rar === 'legend').every(x => x.g % 5 === 0 && L.isBossFloor(x.g)) && new Set(L.RECIPES.filter(x => x.g).map(x => x.g)).size === 16, 'sixteen Legendary recipes on sixteen guardian floors');
}
{ // finds: once a minute, only from the right foes, and certain after twice the odds
  const s = mk(), f = L.forgeOf(s), no = () => 0.999, boss = { boss: true }; let now = 1e12; s.floor = 120;
  L.forgeFind(s, boss, no, [], now); L.forgeFind(s, boss, no, [], now + 5000); T.ok(f.mi.rare === 1, 'two guardians in five seconds roll once');
  L.forgeFind(s, {}, no, [], now + 1e6); L.forgeFind(s, { boss: true, world: 1 }, no, [], now + 1e6); T.ok(f.mi.rare === 1, 'plain foes and world bosses do not roll');
  T.ok(L.forgeHunt(s, boss, 120).some(h => h.key === 'legend' && h.recipes[0].id === 'mage3') && !L.forgeHunt(s, boss, 115).some(h => h.key === 'legend'), 'a Legendary recipe drops only from its own guardian');
  T.ok(!L.forgeHunt(s, { chest: 1 }, 120).some(h => h.key !== 'rare' && h.key !== 'runed'), 'chests only give Rare finds');
  f.mi = { rare: 359 }; const ev = []; L.forgeFind(s, boss, no, ev, now + 2e6); T.ok(ev.some(e => e.type === 'recipe'), 'the 360th miss in a row finds a Rare recipe');
  const q = mk({ floor: 60 }), r = rng(4); let n = 0; for (let i = 0; i < 6000; i++) { const e = []; L.forgeFind(q, { chest: 1 }, r, e, 1e12 + i * 60e3); n += e.filter(x => x.type === 'recipe').length; } T.ok(n === 10 && L.forgeHunt(q, { chest: 1 }, 60).length === 0, `a party finds its own ten Rare recipes, then no more (${n})`);
}
{ // the hero's own Luck stat helps recipes only, in chance and in what a miss counts for (John, 1 Jan 2027)
  const no = () => 0.999, boss = { boss: true }, go = (o, lck, rnd) => { const s = mk(); s.floor = 120; s.attr = { lck }; if (o) o(s); L.forgeFind(s, boss, rnd || no, [], 1e12); return s; };
  const near = (a, b) => Math.abs(a - b) < 1e-3, mi = s => s.forge.mi;
  T.ok(mi(go(null, 0)).legend === 1 && near(mi(go(null, 40)).legend, 1.2), '40 points of Luck make a miss count 20% more');
  const rg = party('rogue', [COMP.tank]); rg.attr = { lck: 40 }; T.ok(near(L.recipeLuck(rg), 0.3), 'a Rogue favours Luck, so it counts half again');
  const edge = () => 1.1 / 6000; T.ok(!go(null, 0, edge).forge.k.mage3 && go(null, 40, edge).forge.k.mage3, 'Luck raises the chance itself');
  const sat = L.SATCHELS.find(b => b.odds && b.boss1) || L.SATCHELS.find(b => b.odds); T.ok(mi(go(null, 40))[sat.id] === 1, 'satchels are not recipes: Luck leaves them alone');
  T.ok(near(mi(go(s => { s.items = Object.assign(s.items || {}, { t_loot: 1 }); s.tonics = { t_loot: 9e15 }; s.reno = { garden: 1 }; }, 0)).legend, 1), 'tonics and gear-find bonuses do not count');
  const late = go(s => { L.forgeOf(s).mi = { legend: 11000 }; }, 89); T.ok(!late.forge.k.mage3, 'moving points into Luck does not cash in old misses');
  const f = L.forgeNorm(JSON.parse(JSON.stringify(go(null, 45).forge))); T.ok(near(f.mi.legend, 1.225), 'part misses survive a save');
  rg.party[rg.party.indexOf('you')] = null; T.ok(L.recipeLuck(rg) === 0, 'like every stat, Luck works while the hero is in the party');
}
{ // v181 Forgebound (John, 25 Dec 2026): 2 forged pieces help everything, 3 help the role; Fine and Rare carry Epic stats
  const near2 = (a, b) => Math.abs(a / b - 1) < 1e-9, wear = (s, id, l) => l.forEach(([pw, slot, rar], i) => { const u = 'fs' + id + slot; s.bag.push({ uid: u, cls: L.memberById(id).cls, slot, rar, pw, ilvl: 50, up: 0, t: 0, en: '' }); (s.gear[id] = s.gear[id] || {})[slot === 'ring' ? 'ring' + (i + 1) : slot] = u; });
  const A = [['wick', 'ring', 'fine'], ['hood', 'head', 'fine'], ['miser', 'neck', 'fine']];
  for (const c of L.HERO_CLASSES) {
    const at = n => { const s = L.newState(); L.startGame(s, 'multi', c, 'Test', 'unsworn'); wear(s, 'you', A.slice(0, n)); return ['dps', 'hp', 'heal'].map(k => L.gearMult(s, 'you', k) / (1 + L.gearPctOf(s, 'you', k === 'heal' ? 'dps' : k))); };
    const want = n => ['dps', 'hp', 'heal'].map(k => n < 2 ? 1 : 1 + L.FSET_TWO + (n > 2 && L.FSET_ROLE[c].includes(k) ? L.FSET_THREE : 0));
    T.ok([0, 1, 2, 3].every(n => at(n).every((v, i) => near2(v, want(n)[i]))), `Forgebound steps for the ${c}`);
    const s = L.newState(); L.startGame(s, 'multi', c, 'Test', 'unsworn'); wear(s, 'you', [['wick', 'ring', 'fine'], ['wick', 'neck', 'fine'], ['wick', 'head', 'fine']]); T.ok(L.forgeCount(s, 'you') === 1, `${c}: copies of one recipe count once`);
    T.ok(new Set(L.RECIPES.filter(x => (!x.cls || x.cls === c) && x.rar !== 'legend' && !['main', 'chest', 'robe', 'neck'].includes(x.slot)).map(x => x.slot)).size >= 3, `${c}: three forged pieces fit beside a class set without a Legendary`);
  }
  const p = o => L.gearPct(Object.assign({ cls: 'mage', slot: 'ring', ilvl: 50, up: 2 }, o));
  T.ok(p({ rar: 'fine', pw: 'wick' }) === p({ rar: 'epic' }) && p({ rar: 'rare', pw: 'rogue4' }) === p({ rar: 'epic' }) && p({ rar: 'fine' }) < p({ rar: 'epic' }) && p({ rar: 'legend', pw: 'mage3' }) === p({ rar: 'legend' }), 'only forged Fine and Rare gear is lifted to Epic stats');
  for (const c of L.HERO_CLASSES) for (const x of L.RECIPES) if (!x.cls) T.ok(L.HERO_CLASSES.every(k => L.usable(k, { cls: c, slot: x.slot, rar: x.rar, pw: x.id })), `${x.name} made by a ${c} fits every class`);
  const s = mk(); wear(s, 'you', [['hood', 'head', 'fine']]); T.ok(near2(L.powParty(s, 'xp'), 0.05), 'Apprentice’s Hood gives hero XP');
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
