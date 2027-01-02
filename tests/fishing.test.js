// node tests/fishing.test.js
// v191 Fishing: the idle line and time away, the basket, casts a day, pools by floor and fishing level, land chance, Luck,
// the tackle shop, pole enchants, meals, the Mythic set, gear on the line, what Rekindle and NP+ keep, edited saves.
const { L, rng, suite, badNumbers } = require('./lib');
const T = suite('fishing'), H = 36e5;
// Pools have weather since v209, and rain speeds the line up: start at the first hour from now with 12 clear hours at the first pool.
let t0 = Date.now(); while ([0, 3, 6, 9, 12].some(h => L.fishSky('cis', t0 + h * H).w !== 'clear')) t0 += H;
const mk = (floor = 60) => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Test', 'unsworn'); s.hxp = 5e4; s.maxFloor = s.maxFloorEver = floor; s.floor = floor; return s; };
const open = (floor, x) => { const s = mk(floor); L.fishTick(s, t0, rng(1), []); if (x) s.fish.x = x; return s; };
const xpFor = lv => { let x = 0; for (let i = 1; i < lv; i++) x += L.fishNeed(i); return x; };
// tables
T.ok(L.FISH.length === 130 && new Set(L.FISH.map(f => f.id)).size === 130 && new Set(L.FISH.map(f => f.n)).size === 130, '130 fish, every id and name its own');
T.ok(L.FISH.every(f => f.a > 0 && f.b > f.a && L.FISH_FIL[f.m] && /^#[0-9a-f]{6}$/.test(f.c) && /^#[0-9a-f]{6}$/.test(f.c2)), 'every fish has sizes, a meal and colors');
T.ok(L.FISH_SHORE.every((p, i, a) => !i || p.f > a[i - 1].f && p.lv > a[i - 1].lv), 'pools go deeper and need more fishing levels in order');
// opening, idle line, away
{ const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Test', 'unsworn'); T.ok(!L.fishOpen(s) && L.fishTick(s, t0, rng(1), []) === 0 && !s.fish, 'closed before hero level 5'); }
{ const s = mk(), ev = []; L.tick(s, 0.5, t0, rng(1), ev); T.ok(s.fish && s.fish.at === t0 && ev.some(e => e.type === 'fishopen'), 'opens from tick with a notice');
  const n = L.fishTick(s, t0 + 2 * H, rng(2), []); T.ok(n === 12, 'two hours is 12 bites at 10 minutes (' + n + ')');
  T.ok(L.fishTick(s, t0 + 2 * H, rng(2), []) === 0, 'the same time pays once');
  s.fish.at = t0 + 9 * H; L.fishTick(s, t0 + 3 * H, rng(2), []); T.ok(s.fish.at === t0 + 3 * H, 'a clock set back pays nothing'); }
{ const s = open(), ev = []; L.fishTick(s, t0 + 90 * 24 * H, rng(3), ev); T.ok(s.stats.fishBites <= 24 * 6 && s.fish.bag.length === 30 && ev.filter(e => e.type === 'fishfull').length === 1, 'a long time away: at most a day of bites, stops at a full basket, one notice (' + s.stats.fishBites + ')');
  const b = s.stats.fishBites; L.fishTick(s, t0 + 91 * 24 * H, rng(3), []); T.ok(s.stats.fishBites === b, 'a full basket stops the line');
  L.cleanFish(s, 'all'); L.fishTick(s, t0 + 91 * 24 * H + 1000, rng(3), []); T.ok(s.stats.fishBites === b, 'making room does not pay the waiting time'); }
// pools and chance
{ const s = open(20), P = id => L.FISH_POOLS.find(p => p.id === id);
  T.ok(L.poolWhy(s, P('cis')) === '' && L.poolWhy(s, P('mos')) === 'lv' && L.poolWhy(s, P('fun')) === 'floor' && !L.setPool(s, 'mos', t0), 'a pool needs its floor and its fishing level');
  s.fish.x = xpFor(5); T.ok(L.setPool(s, 'mos', t0) && s.fish.pool === 'mos', 'fishing level 5 opens the second pool');
  const c5 = L.fishChance(s, 'cis', 0); s.fish.x = xpFor(20); const c20 = L.fishChance(s, 'cis', 0);
  T.ok(Math.abs(c20 - c5 - 0.18) < 1e-9, 'fishing levels raise the chance to land a fish (' + c5.toFixed(2) + ' to ' + c20.toFixed(2) + ')');
  T.ok(L.fishChance(s, 'cis', 4) < c20 && L.fishChance(s, 'cis', 0, 2) <= 0.97, 'rarer fish are harder, and nothing is certain'); }
{ const s = open(), a = L.fishStats(s).luck; s.attr = { lck: 50 }; const b = L.fishStats(s).luck; T.ok(b > a + 0.1 && L.fishOdds(b)[4] > L.fishOdds(a)[4], 'the hero’s Luck stat brings rarer fish (' + b.toFixed(2) + ')'); }
// sizes
{ const s = open(300, xpFor(60)); const r = rng(8); let ok = true, tro = 0, n = 0; const now0 = t0; for (const p of L.FISH_SHORE) { let t0 = now0; while (L.fishSky(p.id, t0).w !== 'clear') t0 += H; /* a storm makes fish bigger */ L.setPool(s, p.id, t0); for (let i = 0; i < 300; i++) { s.fish.bag = []; s.fish.hand = null; L.fishCast(s, t0); const o = L.fishReel(s, 2, t0, r, []); for (const c of o.got) { n++; if (c.sp.pool !== p.id || c.len < c.sp.a - 0.06 || c.len > c.sp.b + 0.06 || !(c.w > 0)) ok = false; if (c.g === 3) tro++; } } }
  T.ok(ok && n > 2000, 'length stays in the kind’s range, weight above 0, only the pool’s fish (' + n + ')'); T.ok(tro / n > 0.005 && tro / n < 0.12, 'trophies are rare (' + (tro / n * 100).toFixed(1) + '%)'); T.ok(L.fishKinds(s) > 60, 'the log fills'); T.ok(!badNumbers(s.fish).length, 'no broken numbers'); }
// casts by hand
{ const s = open(); let n = 0; for (let i = 0; i < 50; i++) { s.fish.bag = []; if (L.fishCast(s, t0).ok) { n++; L.fishReel(s, 1, t0, rng(i + 1), []); } } T.ok(n === L.FISH_CASTS, '30 casts a day (' + n + ')');
  T.ok(L.fishReel(s, 2, t0, rng(1), []) === null, 'no reel without a cast'); T.ok(L.castsLeft(s, t0 + 24 * H) === 30, 'they come back the next day');
  const q = open(); L.fishCast(q, t0); T.ok(!L.fishReel(q, 0, t0, rng(4), []).got.length, 'a miss lands nothing'); }
// shop
{ const s = open(60, xpFor(9)), f = s.fish; T.ok(!L.fishBuy(s, 'pole', 'cane').ok, 'no Scales, no pole'); f.sc = 1e6;
  T.ok(L.fishBuy(s, 'pole', 'cane').ok && f.pole === 'cane' && f.sc === 1e6 - 700 && !L.fishBuy(s, 'pole', 'cane').ok, 'buys a pole once and uses it'); T.ok(!L.fishBuy(s, 'pole', 'lamp').ok, 'fishing level gates poles');
  T.ok(!L.fishBuy(s, 'gear', 'hat4').ok && !L.fishBuy(s, 'lure', 'bread', 5).ok && !L.fishBuy(s, 'gear', 'nope').ok, 'found gear, bread and unknown ids are not sold');
  T.ok(L.fishBuy(s, 'lure', 'spin', 999).n === 20 && !L.fishBuy(s, 'lure', 'grub', 1).ok, 'the tackle box limits lures'); T.ok(L.fishBuy(s, 'box').ok && L.fishBox(s).fish === 45, 'a bigger tackle box');
  T.ok(L.fishStats(s).spd > 0.44, 'pole and lure add up'); f.lures.spin = 1; f.at = t0; L.fishTick(s, t0 + H, rng(5), []); T.ok(!f.lures.spin && L.fishLure(s).id === 'bread', 'lures run out and bread takes over');
  T.ok(L.fishBuy(s, 'gear', 'net1').ok && f.gear.net === 'net1' && L.fishWear(s, 'gear', 'net1') && !f.gear.net, 'gear goes on and comes off'); }
// enchants
{ const s = open(60), f = s.fish; s.dust = 1e7; let c = 0; for (let i = 0; i < 9; i++) if (L.enchPole(s, 'willow', 0, 'fort').ok) c++; T.ok(c === 5 && Math.abs(L.fishStats(s).luck - 0.3) < 1e-9 && s.dust < 1e7, 'five tiers, paid in Dust');
  T.ok(!L.enchPole(s, 'willow', 1, 'swift').ok && !L.enchPole(s, 'lamp', 0, 'swift').ok, 'one slot on a plain pole, none on a pole you don’t own');
  f.poles.storm = []; T.ok(L.enchPole(s, 'storm', 0, 'swift').ok && !L.enchPole(s, 'storm', 1, 'swift').ok && L.enchPole(s, 'storm', 1, 'sure').ok, 'two different ones on an Epic pole'); }
// cooking and meals
{ const s = open(), f = s.fish, now = Date.now(); T.ok(new Set(L.DISHES.map(r => r.id)).size === L.DISHES.length && L.DISHES.every(r => (r.w ? L.HAZ_BY[r.w] : r.k.length && r.k.every(m => L.FISH_FIL[m])) && Object.keys(r.need).every(m => (L.FISH_FIL[m] || L.INGR[m]) && r.need[m] > 0) && r.lv <= L.COOK_MAX), L.DISHES.length + ' recipes, each its own');
  T.ok(!L.cookStart(s, 'd0').ok, 'no fillets, no dish'); f.fil = { d: 100 }; T.ok(!L.cookStart(s, 'd2').ok && L.cookStart(s, 'd0').ok && f.fil.d === 96, 'cooking level gates recipes; fillets are used when it goes on the fire');
  const a = L.cookDone(s, 2); L.cookStart(s, 'd0'); const b = L.cookDone(s, 1); L.cookStart(s, 'd0'); const c = L.cookDone(s, 0); L.cookStart(s, 'd0'); const q = L.cookDone(s, null);
  T.ok(a.n === 3 && b.n === 2 && c.n === 1 && q.n === 2 && f.pan.d0 === 8 && a.xp > b.xp && b.xp > c.xp, 'gold 3 servings, green 2, singed 1, quick 2'); T.ok(L.cookDone(s, 2) === null, 'nothing on the fire, nothing cooked');
  L.cookStart(s, 'd0'); L.cookStart(s, 'd0'); T.ok(f.pan.d0 === 9 && f.stove === 'd0', 'a dish left on the fire is singed'); L.cookDone(s, 1);
  f.cx = 0; const d0 = L.partyMult(s); T.ok(L.eatMeal(s, 'd0', now).ok && Math.abs(L.partyMult(s) / d0 - 1.02) < 1e-9, 'a plain chowder gives +2% damage'); let n = 1; while (L.eatMeal(s, 'd0', now).ok) n++; T.ok(n === 4 && f.pan.d0 === 7, 'a meal stops at 2 hours (' + n + ') and the rest stay in the pantry');
  f.cx = 1e9; T.ok(L.cookLv(s) === L.COOK_MAX && Math.abs(L.partyMult(s) / d0 - 1.0258) < 1e-9, 'cooking level 30 makes it 29% stronger'); T.ok(L.fishVal(s, 'gold') === 0, 'no gold bonus from meals');
  f.pan = { long: 1 }; L.eatMeal(s, 'long', now); T.ok(['pdps', 'php', 'pheal', 'loot'].every(k => Math.abs(L.fishVal(s, k) - 0.0387) < 1e-9) && !L.eatMeal(s, 'long', now).ok, 'The Long Table gives all five, once per serving'); T.ok(L.perkList(s, now), 'the Perks tab takes a meal with several bonuses');
  f.fil.d = 999; f.pan = { d0: 30 }; T.ok(/pantry/.test(L.cookWhy(s, 'd0')), 'a full pantry stops cooking'); f.meal.until = now + 1e12; T.ok(L.fishVal(s, 'pdps') === 0, 'an edited endless meal does nothing');
  f.meal = { m: 'd', r: 4, until: now + 1e6 }; f.stove = 'zz'; f.pan = { zz: 9 }; T.ok(L.fishVal(s, 'pdps') === 0 && L.servings(s) === 0 && L.cookDone(s, 2) === null, 'unknown dishes do nothing'); }
// Mythic set
{ const s = open(300, xpFor(30)), f = s.fish; f.sc = 1e9; T.ok(!L.fishBuy(s, 'pole', 'tide').ok, 'Scales can’t buy Tidecaller'); f.pr = 5 * L.PEARL_COST; const luck = L.fishStats(s).luck;
  for (const g of ['hat5', 'vest5', 'boots5', 'net5']) L.fishBuy(s, 'gear', g); T.ok(L.fishBuy(s, 'pole', 'tide').ok && f.pr === 0 && f.sc === 1e9 && L.fishSetN(s) === 5, 'five pieces for pearls only');
  T.ok(L.fishBox(s).fish === 70 && Math.abs(L.fishStats(s).luck - luck - 0.55 - 0.4 - 0.2) < 1e-9, '2 and 3 piece bonuses'); f.meal = { id: 'h3', until: Date.now() + 1e6 }; T.ok(Math.abs(L.fishVal(s, 'php') - 0.09) < 1e-9, '5 pieces: meals half again as strong');
  delete f.own.hat5; T.ok(L.fishSetN(s) === 4, 'a piece you don’t own does not count'); }
{ const s = open(300, xpFor(30)); for (let i = 0; i < 7; i++) s.fish.log['cis' + i] = [1, 1, 1]; s.fish.pr = 0; const r = rng(4), ev = []; for (let d = 0; d < 900 && !s.fish.log.cis7; d++) { s.fish.bag = []; s.fish.hand = null; s.fish.pr = 0; L.fishCast(s, t0); L.fishReel(s, 2, t0, r, ev); } T.ok(s.fish.pr === 1 + L.PEARL_POOL && ev.some(e => e.type === 'fishpool'), 'a Legendary fish holds a pearl and a finished pool gives 3 (' + s.fish.pr + ')'); }
// gear on the line
{ const s = open(); let n = 0; const r = rng(6), ev = []; for (let i = 0; i < 6000; i++) { s.fish.bag = []; s.fish.hand = null; L.fishCast(s, t0); L.fishReel(s, 2, t0, r, ev); } n = ev.filter(e => e.type === 'fishloot').length;
  T.ok(n === L.EV_DAY.fgear, 'at most 6 pieces of gear a day (' + n + ')'); T.ok(L.dayLimits(s, t0).list.some(x => x.k === 'fgear' && x.used === 6), 'Today’s limits shows it'); T.ok(L.FISH_GEAR.filter(g => g.find && s.fish.own[g.id]).length > 0, 'Legendary fishing gear turns up'); }
// the fishmonger: whole for gold, or cleaned, never both
{ const s = open(), f = s.fish, bag = () => [['cis0', 5, 0.1], ['cis5', 10, 0.4], ['cis7', 47, 40], ['zzz', 1, 1]]; f.bag = bag(); const g = s.gold, d = s.dust || 0, r = L.cleanFish(s, 'common'); T.ok(r.n === 2 && f.bag.length === 2, 'Clean Commons leaves the rest (and clears a broken entry)');
  L.cleanFish(s, 'all'); T.ok(!f.bag.length && f.sc > 400 && f.fil.h === 1 && f.fil.d === 50 && s.gold === g && (s.dust || 0) === d, 'cleaning pays Scales and fillets, never gold or Dust');
  const sc = f.sc, fl = f.fil.l, e0 = s.stats.goldEarned || 0; f.gd = null; f.bag = [['cis5', 10, 0.4]]; const v = L.fishGold(s, f.bag[0], t0), q = L.sellFish(s, 'all', t0); T.ok(q.n === 1 && q.gold === v && s.gold === g + v && s.stats.goldEarned === e0 + v && f.sc === sc && f.fil.l === fl, 'a whole fish pays gold only (' + v + ')');
  f.bag = Array(300).fill(0).map(() => ['cis5', 10, 0.4]); const g1 = s.gold, k = L.sellFish(s, 'all', t0); T.ok(k.kept > 0 && f.bag.length === k.kept && s.gold + v - g1 <= L.FISH_GOLD_DAY * L.fishRate(s) + 300, 'he stops at 20 minutes of income a day and the rest stay in the basket (' + k.n + ' sold)');
  T.ok(L.sellFish(s, 'all', t0 + 24 * H).n > 0, 'his purse is full again the next day'); T.ok(L.dayLimits(s, t0 + 24 * H).list.some(x => x.k === 'fgold' && x.used <= x.max && x.used >= 15), 'Today’s limits shows it'); }
{ const s = open(300, xpFor(60)), w = L.fishWish(s, t0), days = new Set(); T.ok(w === L.fishWish(s, t0) && w.r < 3, 'one wanted fish a day (' + w.n + ')'); for (let i = 0; i < 30; i++) days.add(L.fishWish(s, t0 + i * 24 * H).id); T.ok(days.size > 5, 'it changes (' + days.size + ' in 30 days)');
  L.fishWish(s, t0); const o = L.FISH.find(x => x.r === w.r && x.id !== w.id), mid = x => [x.id, (x.a + x.b) / 2, 1]; T.ok(Math.abs(L.fishGold(s, mid(w), t0) / L.fishGold(s, mid(o), t0) - 3) < 0.05, 'he pays three times for it'); }
{ const s = open(); s.fish.auto = 1; for (const x of L.FISH) s.fish.log[x.id] = [1, 1e3, 1e4]; L.fishTick(s, t0 + 20 * H, rng(9), []); T.ok(s.fish.sc > 0 && s.fish.bag.every(e => L.FISH_BY[e[0]].r > 0 || L.fishGrade(L.FISH_BY[e[0]], e[1]) === 3), 'the switch cleans Commons as they land'); }
// kept, junk
{ const s = open(120, xpFor(20)), x0 = s.fish.x; s.fish.log.cis0 = [3, 6, 0.1]; s.gold = 1e9; s.stats.goldEarned = 1e12; L.rekindle(s); T.ok(s.fish.x === x0, 'Rekindle keeps fishing'); s.story.seen.act1 = 1; T.ok(L.startNP(s, 1, t0, true) && s.fish.x === x0 && s.fish.log.cis0 && L.fishOpen(s) && L.poolWhy(s, L.FISH_POOLS[4]) === '' && L.setPool(s, 'arc', t0), 'NP+ keeps it, and pools once reached stay found'); }
{ const s = mk(); for (const j of ['junk', 5, [], { at: 1, bag: 'x', log: 3, poles: [], lures: { grub: -5 }, box: 99, fil: { d: 'x', h: -4 }, pan: 7, cx: 'q', gd: { d: L.pipDay ? '' : '', s: -1e9 }, stove: 5, wish: 3, x: 'NaN', sc: -5, pole: 'zz', pool: 'zz', gear: { hat: 'vest5' }, own: { vest5: 1 } }]) { s.fish = j; L.fishTick(s, t0, rng(1), []); L.fishTick(s, t0 + H, rng(1), []); L.cookDone(s, 2); L.cleanFish(s, 'all'); L.sellFish(s, 'all', t0); const st = L.fishStats(s); T.ok(Object.values(st).every(isFinite) && isFinite(L.partyMult(s)) && isFinite(s.gold) && L.filletsOf(s, 'h') >= 0, 'junk fishing data does no harm'); }
  s.fish = { at: 1, poles: { willow: [['fort', 999]] }, log: {} }; T.ok(L.fishStats(s).luck <= 0.31, 'an edited enchant tier is capped'); for (let i = 0; i < 500; i++) s.fish.log['q' + i] = [1, 1, 1]; T.ok(L.fishVal(s, 'xp') === 0, 'unknown fish add nothing'); }
// v195 pantry upgrades and auto-eat
{ const s = open(), f = L.fishOf(s), now = Date.now(), S30 = 1800; let x = 0; for (let i = 1; i < 8; i++) x += L.cookNeed(i); f.sc = 1e6;
  T.ok(L.pantry(s).hold === 30 && !L.pantryUp(s).ok && f.sc === 1e6, 'the pantry needs cooking level 8 first'); f.cx = x; f.sc = 100; T.ok(!L.pantryUp(s).ok, 'and the Scales'); f.sc = 1e6; T.ok(L.pantryUp(s).ok && f.sc === 1e6 - 400 && L.pantry(s).hold === 36 && !L.pantryUp(s).ok, 'then holds 36');
  f.cx = 1e9; while (L.pantryUp(s).ok); T.ok(L.pantry(s).hold === 60 && f.sc === 1e6 - 27400, 'up to 60'); f.pan = { d0: 59 }; T.ok(!/pantry/.test(L.cookWhy(s, 'd0')), '59 of 60 still cooks'); let n = 0; while (L.eatMeal(s, 'd0', now).ok) n++; T.ok(n === 16 && L.fishMeal(s, now), 'and lets you eat 8 hours ahead (' + n + ')');
  for (const j of [-3, 99, 'x', {}, NaN]) { f.shelf = j; T.ok(L.PANTRIES.includes(L.pantry(s)), 'a broken shelf is still a pantry'); } f.shelf = 0; T.ok(!L.fishMeal(s, now), 'an 8 hour meal needs the big pantry');
  // auto-eat
  f.pan = { d0: 2, d2: 1, long: 1 }; f.meal = null; T.ok(!L.autoEat(s, now) && !L.fishMeal(s, now), 'nothing eats itself without auto-eat'); s.autoeat = true; f.noauto = 1; T.ok(!L.autoEat(s, now), 'or when it is switched off'); f.noauto = 0; s.awayQ = 60; T.ok(!L.autoEat(s, now), 'or before time away is settled'); s.awayQ = 0;
  const ev = []; T.ok(L.autoEat(s, now, ev).id === 'd0' && !L.autoEat(s, now, ev) && f.pan.d0 === 1 && ev.length === 1 && ev[0].left === 3, 'eats the plainest dish, one at a time'); f.meal = { id: 'long', until: now - 1 }; T.ok(L.autoEat(s, now).id === 'long' && !f.pan.long, 'the dish you ate last comes first');
  // away: 1 serving on the go, 2 in the pantry, 8 of 10 hours paid
  const sum = l => Math.round(l.reduce((a, q) => a + q[1], 0)), fed = l => Math.round(l.reduce((a, q) => a + (q[0] ? q[1] : 0), 0)), T0 = now - 10 * H; f.pan = { d0: 2 }; f.meal = { id: 'd0', until: T0 + H / 2 };
  s.autoeat = false; let l = L.awayMeals(s, 36000, 28800, now); T.ok(sum(l) === 28800 && fed(l) === S30 && f.pan.d0 === 2, 'away without auto-eat: only the meal you left on counts'); s.autoeat = true; l = L.awayMeals(s, 36000, 28800, now); T.ok(sum(l) === 28800 && fed(l) === 3 * S30 && !f.pan.d0, 'with it the pantry is eaten first');
  f.pan = { d0: 50 }; f.meal = null; l = L.awayMeals(s, 36000, 28800, now); T.ok(fed(l) === 28800 && f.pan.d0 === 34, 'nothing is eaten after the party stops'); f.pan = { d0: 50 }; f.meal = null; L.awayMeals(s, 600, 600, now); T.ok(f.pan.d0 === 49 && Math.abs(L.fishMeal(s, now).left - 12e5) < 5, 'the serving open when you return goes on');
  T.ok(L.awayMeals(L.newState(), 100, 100, now)[0][1] === 100, 'no fishing yet, no trouble');
  f.pan = {}; f.meal = null; const g0 = L.awayGold(s, 28800, 28800, now), base = L.offlineEarnPerSec(s) * 28800; T.ok(g0 > 0 && Math.abs(g0 / base - 1) < 1e-9, 'hungry away pay is what it was'); f.pan = { d3: 50 }; const g1 = L.awayGold(s, 28800, 28800, now); T.ok(g1 >= g0 && g1 <= g0 * 1.08, 'fed away pay is a little more (' + (g1 / g0).toFixed(4) + ')');
  f.pan = { d0: 3 }; f.meal = null; s.fish.at = now; const e2 = []; L.tick(s, 0.1, now, rng(1), e2); T.ok(e2.some(e => e.type === 'fishate') && f.pan.d0 === 2, 'the game loop runs it'); s.story.seen.act1 = 1; f.shelf = 2; s.gold = 1e9; T.ok(L.startNP(s, 1, now, true) && s.autoeat && s.fish.shelf === 2, 'NP+ keeps both'); T.ok(L.migrate(JSON.parse(JSON.stringify(s))).autoeat === true, 'and so does a reload'); }
// v196: hungry parties from NP+4
{ const s = open(151), at = (np, meal) => { s.np = np; s.npAt = Date.now(); s.fish.cx = 0; s.fish.meal = meal ? { id: 'l0', until: Date.now() + 1e6 } : null; const r = [L.hunger(s), L.partyMult(s), L.maxHpOf(s, 'you')]; return r; };
  T.ok(at(3)[0] === 0 && at(0)[0] === 0, 'nothing up to NP+3'); const a = at(4), b = at(4, 1); T.ok(Math.abs(a[0] - 0.1) < 1e-9 && Math.abs(a[1] / b[1] - 0.9) < 1e-9 && Math.abs(a[2] / b[2] - 0.9) < 1e-9, 'NP+4 with no meal: 10% less damage and health; any meal cancels it');
  T.ok(Math.abs(at(10)[0] - 0.22) < 1e-9 && at(10, 1)[0] === 0, 'NP+10: 22%'); s.fish.meal = { id: 'l0', until: Date.now() - 1 }; T.ok(L.hunger(s) > 0, 'it comes back when the meal ends'); }
// v196 with the v195 pantry: auto-eat ends the hunger, an 8 hour meal holds, and away gold is cut for the unfed hours only (l0 has no fight bonus)
{ const s = open(151), f = L.fishOf(s), now = Date.now(), away = (h, n, np = 4) => { s.np = np; s.npAt = now; s.floor = s.maxFloor = 151; f.pan = n ? { l0: n } : {}; f.meal = h ? { id: 'l0', until: now - 8 * H + h * H } : null; return L.awayGold(s, 8 * 3600, 8 * 3600, now); };
  f.shelf = 4; const none = away(0, 0), all = away(8, 0), two = away(2, 0); T.ok(none > 0 && Math.abs(none / all - 0.9) < 1e-6, 'NP+4, eight hours away unfed: 10% less gold (' + (none / all).toFixed(4) + ')');
  T.ok(Math.abs(two - (all * 2 + none * 6) / 8) < all * 1e-6, 'a two hour meal: only the other six hours are cut'); T.ok(Math.abs(away(0, 0, 3) / away(8, 0, 3) - 1) < 1e-9, 'no cut up to NP+3');
  T.ok(Math.abs(away(0, 16) / all - 0.9) < 1e-6, 'a full pantry alone does not feed anyone'); s.autoeat = true; T.ok(Math.abs(away(0, 16) / all - 1) < 1e-6 && !f.pan.l0, 'auto-eat with 16 servings: no cut all night'); T.ok(Math.abs(away(0, 8) - (all + none) / 2) < all * 1e-6, 'with 8 servings: half the night');
  s.np = 4; f.pan = { l0: 1 }; f.meal = null; s.awayQ = 0; T.ok(L.hunger(s) > 0 && L.autoEat(s, now) && L.hunger(s) === 0, 'auto-eat ends the hunger in play'); f.pan = {}; f.meal = { id: 'l0', until: now + 7.9 * H }; T.ok(L.hunger(s) === 0, 'so does a meal eaten 8 hours ahead'); }
// Borrowed heroes (Codex on PR #233): the host's hunger cuts them once, capped or not, and the owner's own hunger is not on the card
for (const big of [0.5, 10]) { const s = open(151), id = 'p:t' + big, set = on => { s.fish.meal = on ? { id: 'l0', until: Date.now() + 1e6 } : null; s.clock = (s.clock || 0) + 1; }; s.np = 4; s.npAt = Date.now(); set(true);
  const own = L.buildCard(s); s.guests = [{ id, name: 'Pal', cls: 'healer', level: 50, bp: { d: own.d * big, h: own.h * big, hl: 100, pc: 0, t: 0 } }]; L.registerHero(s); s.levels[id] = 50;
  const read = () => [L.steadyDps(s, id), L.memberDps(s, id, Date.now()), L.maxHpOf(s, id), L.steadyHeal(s, id), L.guestK(s, id)], fed = read(); set(false); const hun = read(), card = L.buildCard(s);
  T.ok([0, 1, 2].every(i => fed[i] > 0 && Math.abs(hun[i] / fed[i] - 0.9) < 1e-9), 'a borrowed hero ' + big + 'x yours is hungry too: 10% less damage and health (' + hun.map((x, i) => (x / fed[i]).toFixed(3)) + ')'); T.ok(Math.abs(hun[3] / fed[3] - 1) < 1e-9 && Math.abs(hun[4] - fed[4]) < 1e-9, 'healing and the cap stay as they are');
  T.ok(Math.abs(card.d / own.d - 1) < 1e-9 && Math.abs(card.h / own.h - 1) < 1e-9, 'your card is the same fed or hungry'); s.np = 3; set(true); const f3 = read(); set(false); T.ok(read().every((x, i) => Math.abs(x / f3[i] - 1) < 1e-9), 'nothing changes up to NP+3'); }
process.exit(T.done() ? 1 : 0);
