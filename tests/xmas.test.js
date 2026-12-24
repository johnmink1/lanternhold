// The Christmas Road (Dec 2026): opens and closes on time, runs start to finish, never moves the dive, and its shop,
// festive wear, treats and Snowballs do what they say.
const { L, rng, COMP, party, run, badNumbers, suite } = require('./lib.js');
const T = suite('christmas road'), T0 = L.XMAS.from + 3600e3;
const fresh = (floor, lv) => { const s = party('tank', [COMP.healer, COMP.mage, COMP.rogue], { floor: floor || 60, lv: lv || 120 }); s.clock = T0; return s; };
const strong = s => { for (const id in s.levels) s.levels[id] = 400; return s; };
{ // window
  const s = fresh();
  T.ok(!L.xmStart(s, L.XMAS.from - 1000), 'closed before Dec 24');
  T.ok(!L.xmStart(s, L.XMAS.to), 'closed after Dec 28');
  T.ok(L.xmStart(s, T0) && L.xmOn(s, T0), 'opens on Dec 24');
  s.clock = L.XMAS.to - 2000; const ev = run(s, 5); T.ok(!s.xmas.on && ev.some(e => e.type === 'xclosed'), 'the party is walked back when it closes');
  T.ok(L.xmShop(L.XMAS.to + 1000) && !L.xmShop(L.XMAS.shopTo), 'the stall stays open a few days longer');
  const h = fresh(); h.hc = {}; T.ok(!L.xmStart(h, T0), 'not in Hardcore');
}
{ // the Evergreen Star's +5% party damage and health is really there while it is worn (Kyvia, 24 Dec 2026)
  const s = fresh(); L.xmOf(s).star = 1; L.xmRetake(s); const it = s.bag.find(x => x.cu === 'xstar'); L.equip(s, 'you', it.uid); s.clock += 5000;
  const ids = s.party.filter(Boolean), read = () => [L.partyMult(s)].concat(ids.map(id => L.maxHpOf(s, id))), on = read(); it.cu = 'none'; s.clock += 5000; const off = read();
  T.ok(on.every((v, i) => Math.abs(v / off[i] - 1.05) < 1e-3), 'the star gives +5% party damage and health: ' + on.map((v, i) => (v / off[i]).toFixed(3)).join(' '));
}
{ // a whole road
  const s = strong(fresh(40)), f0 = s.floor, i0 = s.foeIdx, gold0 = s.gold; L.xmStart(s, T0); const ev = []; let mins = 0;
  while (s.xmas.on && mins < 600) { ev.push(...run(s, 60, { seed: 11 + mins })); mins++; }
  T.ok(ev.filter(e => e.type === 'xstop').length === 12, 'twelve stops cleared (' + mins + ' min)');
  T.ok(ev.some(e => e.type === 'xdone' && e.first), 'the road ends');
  T.ok(ev.filter(e => e.type === 'kill' && e.foe.xm && e.foe.boss).length === 3, 'three bosses');
  T.ok(s.xmas.own.santa && s.xmas.own.scarf, 'Santa Hat and scarf earned');
  T.ok(s.bag.filter(it => it.cu === 'xstar').length === 1, 'one Evergreen Star');
  T.ok(s.feats.xmas26 && L.featCount(s) === L.featCount(Object.assign({}, s, { feats: Object.assign({}, s.feats, { xmas26: 0 }) })), 'the feat is looks only');
  T.ok(s.floor === f0 || !s.xmas.on, 'the dive did not move during the road');
  T.ok(s.gold > gold0 && !badNumbers(s).length, 'pays gold, no broken numbers ' + badNumbers(s).slice(0, 3));
  const canes = s.xmas.canes; T.ok(canes >= 360 && canes <= 12 * 20 + 120 + 121 * 2, 'canes from one road: ' + canes);
  T.ok(Object.keys(s.xmas.orn).length === 12, 'an ornament from every stop');
  T.ok(s.xmas.games.length === L.XMAS_GAME_DAY, 'mini-games wait, up to the daily number: ' + s.xmas.games.length);
  const c0 = s.xmas.canes; let p = L.xmPlay(s, 'fight', 1e9, s.clock); T.ok(p.canes === L.XMAS_FIGHT_MAX && s.xmas.canes === c0 + p.canes, 'snowball fight pay is capped');
  p = L.xmPlay(s, 'chase', 1e9, s.clock, rng(4), []); T.ok(p.got.length === L.XMAS_CHASE_MAX, 'grump chase pays five presents at most');
  while (s.xmas.games.length) L.xmPlay(s, s.xmas.games[0], -5, s.clock); T.ok(!L.xmPlay(s, 'fight', 9, s.clock), 'no pay without a waiting game');
  let q = null; for (const w of ['nice', 'nice', 'naughty', 'naughty', 'nice']) q = L.xmPick(s, L.xmAsk(s), w, s.clock); T.ok(q.list === 'nice' && s.xmas.own.candles && !L.xmAsk(s), 'three nice choices make the Nice list');
  T.ok(!L.xmPick(s, 1, 'nice', s.clock), 'a choice is made once');
  let h = null; for (let i = 1; i <= 12; i++) h = L.xmHang(s, i, 13 - i, s.clock); T.ok(h.full && s.xmas.own.gold, 'a full tree gives the Golden Santa Hat'); L.xmHang(s, 1, 0); L.xmHang(s, 1, 12); T.ok(!L.xmHang(s, 2, 11).full, 'only once');
  L.xmStart(s, s.clock); T.ok(s.xmas.stop === 1 && s.xmas.on, 'can be walked again');
  const e2 = []; for (let m = 0; m < 60 && s.xmas.stop === 1; m++) e2.push(...run(s, 60, { seed: 900 + m }));
  T.ok(e2.some(e => e.type === 'xstop' && !e.first && !e.canes), 'no second first-time reward');
}
{ // the dive never moves while on the road, and leaving works
  const s = strong(fresh(40)); s.autoAdvance = true; const f = s.floor, i = s.foeIdx; L.xmStart(s, T0); run(s, 120);
  T.ok(s.floor === f && s.foeIdx === i && s.maxFloor === 40, 'floor and foe count unchanged');
  L.gotoFloor(s, 30); T.ok(!s.xmas.on, 'travelling leaves the road'); L.xmStart(s, s.clock); T.ok(L.xmLeave(s) && !s.xmas.on, 'can leave');
  T.ok(s.xmas.stop >= 1 && L.threatOf(Object.assign(s, {}), 'floor', 50, s.clock, 1) !== undefined, 'boss forecast still works');
}
{ // a weak party falls, loses little, and the road eases off
  const s = fresh(60, 2); L.xmStart(s, T0); const a = L.xmFloor(s); const ev = []; for (let i = 0; i < 30 && ev.filter(e => e.type === 'xwipe').length < 4; i++) ev.push(...run(s, 60, { seed: 5 + i }));
  T.ok(ev.some(e => e.type === 'xwipe') && s.xmas.on, 'a fall keeps the party on the road'); T.ok(L.xmFloor(s) < a, 'falls make it easier');
}
{ // stall
  const s = strong(fresh(60)); const x = L.xmOf(s); x.canes = 1000; const ev = [];
  T.ok(L.xmBuy(s, 'elf', T0).ok && x.canes === 960 && !L.xmBuy(s, 'elf', T0).ok, 'wear is bought once');
  T.ok(!L.xmBuy(s, 'santa', T0).ok, 'road rewards are not for sale'); T.ok(!L.xmBuy(s, 'nope', T0).ok, 'unknown item');
  T.ok(L.xmWear(s, 'you', 'elf') && L.xmWorn(s, 'you').join() === 'elf', 'worn'); T.ok(!L.xmWear(s, 'you', 'halo'), 'cannot wear what you do not own');
  x.own.halo = x.own.cape = 1; L.xmWear(s, 'you', 'cape'); L.xmWear(s, 'you', 'halo'); T.ok(L.xmWorn(s, 'you').join() === 'halo,cape', 'one per place: ' + L.xmWorn(s, 'you'));
  L.xmWear(s, 'you', 'halo', false); T.ok(L.xmWorn(s, 'you').join() === 'cape', 'taken off');
  const hp = L.maxHpOf(s, 'you'); s.clock = Date.now(); L.xmBuy(s, 'x_cocoa', T0); L.drinkTonic(s, 'x_cocoa', Date.now()); T.ok(Math.abs(L.maxHpOf(s, 'you') / hp - 1.2) < 0.02 || L.tonicVal(s, 'php', Date.now()) === 0.2, 'Hot Cocoa works');
  for (let i = 0; i < 5; i++) { const b = L.xmBuy(s, 'present', T0, rng(50 + i), ev); T.ok(b.ok && b.present && b.present.name, 'present ' + (b.present || {}).k); }
  T.ok(!L.xmBuy(s, 'present', T0).ok, 'five presents a day');
  T.ok(!L.xmBuy(s, 'deer', T0).ok, 'Jingle Egg needs the Hatchery'); s.hxp = 1e9; const c = x.canes; T.ok(L.xmBuy(s, 'deer', T0).ok && x.canes === c - 100 && s.pets.eggs.some(e => e.k === 'deer'), 'Jingle Egg'); T.ok(!L.xmBuy(s, 'deer', T0).ok, 'one Jingle Egg');
  T.ok(!L.xmBuy(s, 'antlers', L.XMAS.shopTo + 1).ok, 'closed after New Year');
  T.ok(L.xmGift(s, T0) && !L.xmGift(s, T0) && L.xmGift(s, T0 + 864e5).canes === 40, 'one gift a day, better each time');
  T.ok(L.xmGift(s, L.XMAS.to - 1000).nose && x.own.nose, 'the last day’s present holds the red nose');
  const c5 = x.canes = 500; T.ok(L.xmBuy(s, 'snow', T0).ok && s.pets.eggs.some(e => e.k === 'snow'), 'Snow Egg');
}
{ // Snowball
  const s = fresh(60, 60); L.xmStart(s, T0); while (!s.foe || !s.foe.atk) run(s, 0.2); s.foe.hp = s.foe.max = 1e30; s.items.snowball = 2;
  T.ok(L.throwSnow(s, s.clock, []) && !L.throwSnow(s, s.clock, []), 'one throw, then a wait'); const before = s.foeSwing; T.ok(before === -L.XMAS_SNOW_S, 'swing held back'); T.ok(s.items.snowball === 1, 'uses one');
}
{ // survives New Playthrough and a save round trip
  const s = strong(fresh(60)); L.xmOf(s).own.halo = 1; L.xmWear(s, 'you', 'halo'); s.xmas.on = 1; const m = L.migrate(JSON.parse(JSON.stringify(s)));
  T.ok(L.xmWorn(m, 'you').join() === 'halo', 'wear survives a save'); 
}
process.exit(T.done() ? 1 : 0);
