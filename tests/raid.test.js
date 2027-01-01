// node tests/raid.test.js
// v193 night raids: from NP+3 a warband comes once every 24 hours of real time. Resting companions stand guard; a lost raid
// switches one building's perks off until it is repaired or mends. Also the rank perks that act on gear and expeditions.
const { L, party, suite, rng, badNumbers } = require('./lib');
const T = suite('night raids');
L.setEarly(true);
const H = 3600e3, DAY = L.RAID_EVERY, T0 = 1.8e12;
const comps = [...new Set(L.MEMBERS.filter(m => !m.uniq && !m.player && !m.guest).map(m => m.id))].slice(0, 6);
const mk = (np, hold) => { const s = party('rogue', [], { floor: 200, lv: 5000 }); s.np = np; s.grand = { exp: 1, jobs: 1, jslots: 6 }; s.gold = 1e30; s.dust = 1e9; s.emberSpend = 0; s.hold = hold || { barracks: 1, forge: 1, tower: 1, gate: 1, maproom: 1 };
  for (const id of comps) { if (!s.unlocked.includes(id)) s.unlocked.push(id); s.levels[id] = 5000; } return s; };
const tick = (s, now, r) => { const ev = []; L.raidTick(s, now, r || Math.random, ev); return ev; };
const lose = () => 0.99, win = () => 0;
let U = 0; const dress = (s, id, rar) => { for (const sl of ['main', 'off', 'head', 'neck', 'chest', 'legs', 'feet', 'ring']) { const it = Object.assign(L.rollGear(s, 200, {}, () => 0.5), { uid: 'g' + (++U), rar, slot: sl, ilvl: L.npIlvl(s, 200), up: 0, t: s.np }); delete it.set; delete it.rset; s.bag.push(it); s.gear[id] = s.gear[id] || {}; s.gear[id][sl] = it.uid; } };

{ // the Guide's "What is Gear Rating?" card says what counts: rarity in this order, item level, upgrades, and nothing else
  const g = (o) => L.gearPct(Object.assign({ rar: 'common', ilvl: 0, up: 0 }, o)), near = (a, b) => Math.abs(a - b) < 1e-9;
  const order = [g({}), g({ rar: 'fine' }), g({ rar: 'rare' }), g({ rar: 'set' }), g({ rar: 'set', rset: 0 }), g({ rar: 'epic' }), g({ rar: 'goblin' }), g({ rar: 'legend' }), g({ rar: 'mythic' })];
  T.ok(order.every((v, i) => !i || v > order[i - 1]), 'rarities rank as the Guide lists them');
  T.ok(near(g({ rar: 'set', aset: 'tide' }), order[4]) && near(g({ rar: 'fine', pw: 'x' }), order[5]) && near(g({ rar: 'mythic', wb: 0 }), order[8]), 'alliance, forged and world boss pieces rank as the Guide says');
  T.ok(near(g({ ilvl: 10 }) / g({}), 1.3) && near(g({ up: 1 }) / g({}), 1.2), 'an item level adds 3%, an upgrade 20%');
  const s = mk(3), id = comps[0]; dress(s, id, 'rare'); const a = L.gearRating(s, id);
  for (const p in s.gear[id]) { const it = s.bag.find(x => x.uid === s.gear[id][p]); it.en = 'l9'; } s.levels[id] = 9000;
  T.ok(a > 0 && L.gearRating(s, id) === a, 'enchants and power level change nothing');
  const u = mk(3); delete u.hw; T.ok(near(L.raidOdds(u, []), 0.1), 'an empty wall holds 10% of the time');
  u.np = 4; T.ok(near(L.raidOdds(u, []), 0.06), 'and 4% less a tier later');
}
{ // a broken Barracks sends nobody away, even with more companions than spots
  const s = mk(3, { barracks: 1 }); s.hw = { r: { barracks: 3 }, gd: [], br: {}, at: T0 };
  for (const m of L.MEMBERS) if (L.companions(s).length < L.rosterCap(s) && !m.player && !m.guest && !s.unlocked.includes(m.id)) { s.unlocked.push(m.id); s.levels[m.id] = 50; }
  const n = L.companions(s).length; tick(s, T0, lose); for (let i = 1; i <= 20; i++) L.tick(s, 0.5, T0 + i * 500, Math.random, []);
  T.ok(s.hw.br.barracks && n > L.rosterCap(s) && L.companions(s).length === n, 'a broken Barracks sends nobody away, even over the limit');
}
{ // when it comes
  for (const np of [0, 1, 2]) { const s = mk(np); T.ok(!tick(s, T0).length && !tick(s, T0 + 9 * DAY).length && !L.raidOn(s), 'no raids at NP+' + np); }
  T.ok(!L.raidOn(mk(3, {})), 'no raids with no buildings');
  { const f = mk(3); f.maxFloorEver = L.RAID_FLOOR - 1; T.ok(!L.raidOn(f), 'no raids before floor ' + L.RAID_FLOOR + ' of the playthrough'); }
  const s = mk(3); T.ok(!tick(s, T0, lose).length && s.hw.at === T0 + DAY, 'the first raid is a day off');
  T.ok(!tick(s, T0 + DAY - 1, lose).length, 'not a moment early');
  const e = tick(s, T0 + 30 * DAY, lose); T.ok(e.length === 1 && e[0].type === 'raid' && !e[0].ok, 'a month away is one raid');
  T.ok(s.hw.at === T0 + 31 * DAY && Object.keys(s.hw.br).length === 1, 'the clock starts over and one building is broken');
  T.ok(!tick(s, T0 + 30 * DAY + 1, lose).length, 'nothing more until the next day');
  const c = mk(3); tick(c, T0); tick(c, T0 - 50 * DAY); T.ok(c.hw.at === T0 - 49 * DAY, 'a clock set back does not stop raids for good');
}
{ // damage, repair, mending
  const s = mk(3); tick(s, T0); const [e] = tick(s, T0 + DAY, lose), id = e.hit;
  T.ok(L.holdBroken(s, id) && L.holdOn(s, id) === 0 && L.holdHas(s, id), id + ' is broken, still built');
  s.gold = L.repairCost(s) - 1; T.ok(L.repairHold(s, id) === false && L.holdBroken(s, id), 'no repair without the gold');
  s.gold = L.repairCost(s); T.ok(L.repairHold(s, id) > 0 && s.gold === 0 && L.holdOn(s, id) === 1, 'a repair takes the gold and brings the perks back');
  T.ok(L.repairHold(s, id) === false, 'nothing to repair twice');
  const m = mk(3); tick(m, T0); const h = tick(m, T0 + DAY, lose)[0].hit;
  m.hw.at = T0 + DAY + L.RAID_EVERY; tick(m, T0 + DAY + L.RAID_MEND - H, win); T.ok(L.holdBroken(m, h), 'still broken an hour before it mends');
  const ev = tick(m, T0 + DAY + L.RAID_MEND, win); T.ok(!L.holdBroken(m, h) && ev.some(x => x.type === 'mended' && x.id === h), 'mends itself after two days');
  const a = mk(3); tick(a, T0); a.hw.br = {}; for (const x of L.HOLD_BUILD) a.hw.br[x.id] = T0 + DAY; T.ok(!tick(a, T0 + DAY, lose).length, 'nothing left standing: no raid');
  T.ok(L.repairCost(mk(6)) / L.priceH(mk(6), 1) > L.repairCost(mk(3)) / L.priceH(mk(3), 1), 'repairs cost more at higher tiers');
}
{ // a broken Barracks III gives the extra camp job back
  const s = mk(5); s.grand = { jslots: 5 }; s.hw = { r: { barracks: 3 }, gd: [], br: {}, at: T0 }; s.jobs = {}; const js = L.JOBS.map(j => j.id).slice(0, 6); js.forEach((j, i) => { s.jobs[j] = comps[i]; });
  s.hold = { barracks: 1 }; T.ok(L.jobSlots(s) === 6, 'six jobs at rank III'); const [e] = tick(s, T0, lose);
  T.ok(e.hit === 'barracks' && L.jobSlots(s) === 5 && Object.keys(s.jobs).length === 5 && s.unlocked.includes(e.job), 'the sixth worker goes back to the fire');
}
{ // guards
  const s = mk(3); L.raidTick(s, T0); const o0 = L.raidOdds(s);
  T.ok(L.setGuard(s, comps[0], true) && L.setGuard(s, comps[1], true) && L.setGuard(s, comps[2], true) && !L.setGuard(s, comps[3], true) && L.guardsOf(s).length === 3, 'three guards at most');
  T.ok(!L.setGuard(s, 'you', true) && !L.setGuard(s, 'nobody', true), 'only real resting companions');
  T.ok(L.raidOdds(s) > o0, 'even bare guards help');
  const bare = L.raidOdds(s); dress(s, comps[0], 'rare'); const one = L.raidOdds(s); T.ok(one > bare, 'better gear holds better (' + bare.toFixed(2) + ' to ' + one.toFixed(2) + ')');
  dress(s, comps[1], 'rare'); dress(s, comps[2], 'rare'); T.ok(L.raidOdds(s) > 0.7 && L.raidOdds(s) <= 0.95, 'three in full Rare gear: ' + L.raidOdds(s).toFixed(2));
  let last = 1; for (let np = 3; np <= 10; np++) { s.np = np; for (const it of s.bag) { it.t = np; it.ilvl = L.npIlvl(s, 200); } const p = L.raidOdds(s); T.ok(p < last, 'NP+' + np + ' is harder: ' + p.toFixed(2)); last = p; } s.np = 3;
  L.assignJob(s, comps[0], L.JOBS[0].id); T.ok(!L.onGuard(s, comps[0]), 'a camp job takes a guard off the wall');
  T.ok(L.setGuard(s, comps[0], true) && !L.jobOf(s, comps[0]), 'and standing guard ends the job');
  L.seat(s, comps[1], 1); T.ok(!L.onGuard(s, comps[1]), 'a guard seated in the party is off the wall');
}
{ // a win pays gold and Dust, never Embers
  const s = mk(4); tick(s, T0); const g = s.gold = 0, d = s.dust = 0; const [e] = tick(s, T0 + DAY, win);
  T.ok(e.ok && s.gold === e.gold && e.gold === L.priceH(s, 1 / 6) && s.dust === e.dust && e.dust > 0, 'a win pays ' + e.gold + ' gold and ' + e.dust + ' Dust');
  T.ok(s.emberSpend === 0 && !s.embers && !Object.keys(s.hw.br).length, 'no Embers, nothing broken');
}
{ // expeditions: guards leave, faster gate, same team, one more offer
  const s = mk(5); L.raidTick(s, Date.now()); const x = L.expState(s), o = x.offers[0]; o.min = 0; L.setGuard(s, comps[0], true);
  const now = Date.now(), slow = L.expSend(s, o.id, [comps[0]]); T.ok(slow.ok && !L.onGuard(s, comps[0]), 'an expedition takes a guard off the wall');
  T.ok(s.exp.last.join() === comps[0], 'the last team is remembered');
  const dur = np => { const q = mk(5); if (np) q.hw = { r: { gate: np } }; const w = L.expState(q), of = Object.assign({}, w.offers[0]); w.offers[0].h = 10; w.offers[0].min = 0; L.expSend(q, of.id, [comps[0]]); return q.exp.runs[0].end - Date.now(); };
  T.ok(Math.abs(dur(3) / dur(0) - 0.9) < 0.01 && Math.abs(dur(5) / dur(0) - 0.75) < 0.01, 'Gate III 10% faster, V 25%');
  const m = mk(5); m.hw = { r: { maproom: 4 } }; T.ok(L.expState(m).offers.length === L.EXP_OFFERS + 1, 'Map Room IV: one more job on the board');
}
{ // Forge: temper everyone, cheaper
  const s = mk(5); s.hw = { r: { forge: 2 } }; dress(s, comps[0], 'rare'); dress(s, comps[1], 'rare'); s.bag.forEach(i => { i.ilvl = 100; }); const n = L.temperList(s).length;
  T.ok(n === 16 && L.temperAll(s) === null, 'rank II cannot temper all'); const c1 = L.temperCost(s, s.bag[0]);
  s.hw.r.forge = 4; const c4 = L.temperCost(s, s.bag[0]); s.hw.r.forge = 5; const c5 = L.temperCost(s, s.bag[0]); T.ok(Math.abs(c4 / c1 - .75) < .01 && Math.abs(c5 / c1 - .5) < .01, 'tempering 25% then 50% cheaper');
  s.gold = c5 * 3; const part = L.temperAll(s); T.ok(part.n === 3 && part.left === 13 && s.gold >= 0, 'stops when the gold runs out (' + part.n + ', ' + part.left + ' left)');
  s.gold = 1e30; const r = L.temperAll(s); T.ok(r.n === 13 && r.left === 0 && L.temperAll(s) === null, 'then does the rest, once');
}
{ // Tower: Dust and moving every enchant
  const s = mk(5); L.visitEnchanter(s, Date.now(), 'ench');
  const A = Object.assign(L.rollGear(s, 200, {}, () => 0.5), { uid: 'A', rar: 'epic', slot: 'chest', en: 'a5b4c6' }), B = Object.assign(L.rollGear(s, 200, {}, () => 0.5), { uid: 'B', rar: 'epic', slot: 'chest', en: 'd2' }); s.bag.push(A, B);
  T.ok(L.visiting(s), 'at the Enchanter'); s.hw = { r: { tower: 2 } }; T.ok(L.moveAllPlan(s, 'A', 'B') === null, 'rank II cannot move all');
  s.hw.r.tower = 3; const p = L.moveAllPlan(s, 'A', 'B'), d0 = s.dust, n = p.take.length; T.ok(n >= 2 && n + p.keep.length <= L.sockets(B), n + ' of 3 enchants fit');
  const r = L.moveAllEnch(s, 'A', 'B', [], () => 0.99); T.ok(r.n === n && d0 - s.dust === p.cost && !L.itemOf(s, 'A'), 'moved for ' + p.cost + ' Dust, the spare is used up');
  const after = L.enchList(L.itemOf(s, 'B')).map(e => e.id + e.t); T.ok(p.take.concat(p.keep).every(e => after.includes(e.id + e.t)) && after.length === n + p.keep.length, 'now ' + after.join(' '));
  T.ok(p.take.reduce((a, e) => a + L.enchCostAt(s, e), 0) === p.cost, 'the price is the sum of the single moves');
}
{ // NP+ start: ranks stay, damage and guards go. A live run keeps clean numbers.
  const s = mk(5); s.hw = { r: { forge: 4 }, gd: [comps[0]], br: { forge: 1 }, at: T0 }; s.maxFloor = s.maxFloorEver = 400; s.npAt = 1; if (s.story) { s.story.seen = s.story.seen || {}; (L.STORY || []).forEach(b => { s.story.seen[b.id] = 1; }); }
  const before = s.np; L.startNP(s, before + 1, Date.now(), true); if (L.npTier(s) === before + 1) T.ok(L.holdRank(s, 'forge') === 4 && !L.holdBroken(s, 'forge') && !L.guardsOf(s).length && !s.hw.at, 'a New Playthrough keeps ranks and clears raids'); else T.ok(false, 'startNP did not run');
  const g = mk(3), ev = [], r = rng(5); let now = T0; for (let i = 0; i < 200; i++) { now += H; L.tick(g, 0.1, now, r, ev); } T.ok(ev.filter(e => e.type === 'raid').length === 8 && !badNumbers(g).length, '200 hours in the game loop: ' + ev.filter(e => e.type === 'raid').length + ' raids, no bad numbers');
}
process.exit(T.done() ? 1 : 0);
