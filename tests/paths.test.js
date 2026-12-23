// node tests/paths.test.js
// v177 (John, 23 Dec 2026): each Rekindle can set out on a path, a reward for a harder run, until the next Rekindle.
const { L, party, run, rng, suite, COMP } = require('./lib');
const T = suite('Rekindle paths');
L.setEarly && L.setEarly(true);
const at = (path, f = 151) => { const s = party('mage', [COMP.tank, COMP.healer], { floor: f, lv: 200 }); s.kindling = 100; s.grand = { rekindle: 1 }; s.path = path; s.clock = 1e12; return s; };
const near = (a, b) => Math.abs(a / b - 1) < 1e-9;
const none = at('');
{ // choosing
  T.ok(L.newState().path === undefined || L.pathOf(L.newState()) === null, 'a first run has no path');
  const s = at('ember'), e = L.embersFor(s), plain = L.embersFor(none);
  T.ok(e > plain && Math.abs(e - plain * 1.15) <= 1.2, 'Embers: this run pays 15% more (' + plain + ' to ' + e + ')');
  T.ok(L.rekindle(s, 1, 'greed') === e && s.path === 'greed', 'the old path pays, then the new one starts');
  T.ok(s.gold === 0 && L.rekindle(s, 1, 'hunt') === 0 && s.path === 'greed', 'a Rekindle that pays nothing changes no path');
  for (const bad of ['', undefined, 'nope', 'constructor']) { const q = at('greed'); L.rekindle(q, 1, bad); T.ok(!L.pathOf(q), 'path ' + JSON.stringify(bad) + ' is no path'); }
  const m = L.migrate(JSON.parse(JSON.stringify(at('hunt')))); T.ok(L.pathOf(m) && L.pathOf(m).id === 'hunt', 'a saved path is kept');
  const old = JSON.parse(JSON.stringify(none)); delete old.path; T.ok(L.pathOf(L.migrate(old)) === null, 'an older save has no path');
  const h = at(''); h.hc = { n: 0 }; T.ok(L.rekindle(h, 1, 'hunt') > 0 && h.path === 'hunt', 'Hardcore can pick a path');
  T.ok(!L.NP_KEEP.includes('path'), 'a New Playthrough clears it'); }
{ // Greed: gold, and what must not follow it
  const s = at('greed');
  T.ok(near(L.offlineGoldPerSec(s), 2 * L.offlineGoldPerSec(none)), 'Greed doubles gold while away');
  const kill = p => { const q = at(p); q.foe = null; const f = L.makeFoe(q, rng(5)); q.foe = Object.assign(f, { boss: false, chest: false, elite: false, pack: 0, goblin: 0 }); q.gold = 0; q.bag = []; const ev = []; L.killFoe(q, 1e12, () => 0.99, ev); return ev.find(x => x.type === 'kill').gold; };
  T.ok(near(kill('greed'), 2 * kill('')), 'Greed doubles a kill');
  T.ok(near(L.acctGoldPerSec(s), L.acctGoldPerSec(none)), 'prices do not follow it');
  const smp = p => { const q = at(p); q.pip = undefined; L.samplePipIncome(q, 1e12); return L.pipRate(q); };
  T.ok(near(smp('greed'), smp('')), 'nor does the average income behind prices and quest gold'); }
{ // foes
  const foe = (p, f, i) => { const q = at(p, f); q.foeIdx = i; return L.makeFoe(q, rng(11)); };
  const bossAt = f => { const q = at('', f); for (let i = 0; i < 40; i++) { q.foeIdx = i; if (L.makeFoe(q, rng(11)).boss) return i; } return -1; };
  const bi = bossAt(150); T.ok(bi >= 0, 'floor 150 has a guardian');
  const b0 = foe('', 150, bi), bg = foe('greed', 150, bi), bh = foe('hunt', 150, bi), o0 = foe('', 151, 0), og = foe('greed', 151, 0), oh = foe('hunt', 151, 0);
  T.ok(near(bg.max, b0.max * 1.2) && near(bg.hp, b0.hp * 1.2) && near(bg.atk, b0.atk * 1.25), 'Greed guardians: +20% health, 25% harder hits');
  T.ok(near(bh.max, b0.max) && near(bh.atk, b0.atk), 'the Hunt leaves guardians alone');
  T.ok(!o0.chest && !o0.goblin && near(oh.max, o0.max * 1.15) && near(oh.atk, o0.atk * 1.25), 'Hunt monsters: +15% health, 25% harder hits');
  T.ok(near(og.max, o0.max) && near(og.atk, o0.atk), 'Greed leaves ordinary monsters alone'); }
{ // Embers: lantern and healing
  const s = at('ember'), h = COMP.healer;
  T.ok(near(L.lanternTime(s), L.lanternTime(none) * 0.75), 'Embers: 25% less lantern time');
  T.ok(L.steadyHeal(none, h) > 0 && near(L.steadyHeal(s, h), L.steadyHeal(none, h) * 0.65), 'Embers: 35% weaker healing');
  s.foe = { world: true, hp: 1, max: 1 }; T.ok(near(L.lanternTime(s), L.lanternTime(none)) && near(L.steadyHeal(s, h), L.steadyHeal(none, h)), 'a world boss ignores it');
  const g = at('greed'); g.foe = { world: true, hp: 1, max: 1 }; T.ok(L.pathVal(g, 'gold') === 0, 'and Greed'); }
{ // Hunt: gear
  const finds = p => { const q = at(p), r = rng(3); let n = 0; for (let i = 0; i < 6000; i++) { q.foe = { boss: false, sprite: 'slime', name: 'x', hp: 0, max: 1, atk: 1, mods: [] }; q.bag = []; const ev = []; L.killFoe(q, 1e12, r, ev); n += ev.filter(x => x.type === 'loot' || x.type === 'rset').length; } return n; };
  const a = finds(''), b = finds('hunt'); T.ok(b / a > 1.6 && b / a < 2.4, 'the Hunt finds about twice the gear (' + a + ' to ' + b + ' in 6,000 kills)');
  const src = p => L.regionLoot(at(p), 141).rows; const x = src(''), y = src('hunt');
  T.ok(x.every((r, i) => r.src.every(([, v], j) => r.flat ? y[i].src[j][1] === v : v === 0 || y[i].src[j][1] > v)), 'the map shows the better odds'); }
{ // v176 Christmas Road foes (foe.xm) ignore every path
  for (const p of L.PATHS) { const s = at(p.id); s.foe = { xm: 1, hp: 1, max: 1 }; T.ok(near(L.goldMult(s), L.goldBase(s)) && near(L.lanternTime(s), L.lanternTime(none)) && !L.pathVal(s, 'rolls'), p.name + ': the Christmas Road ignores it'); } }
for (const p of L.PATHS) { const s = at(p.id); const ev = run(s, 120), bad = require('./lib').badNumbers(s); T.ok(ev.length && !bad.length, p.name + ': two minutes of fighting, no bad numbers ' + bad.slice(0, 3)); T.ok(L.perkList(s).some(x => x.id === 'path' && x.name === p.name), p.name + ' shows on the Perks tab'); }
process.exit(T.done() ? 1 : 0);
