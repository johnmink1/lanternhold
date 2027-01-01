// node tests/siege.test.js
// Siege of the Hold (John, 1 Jan 2027): the fight is fair at every floor and class, pays nothing by itself, hurts nobody for
// good (Hardcore too), and its gold half is paid once. The calendar and walls are in infra/test/siege.test.js.
const { L, COMP, rng, party, badNumbers, suite } = require('./lib');
const T = suite('siege'), comps = [COMP.healer, COMP.rogue, COMP.mage], T0 = 1e12, ID = '2027-01-29';
const mk = (cls, o) => party(cls, comps, Object.assign({ floor: 60, lv: 110 }, o));
// Plays one defense out: taps a second, and the sgend event.
function play(s, g, tap, seed, each) { const r = rng(seed || 1), ev = []; let now = T0 + (seed || 1) * 1e6, acc = 0, n = 0; s.autoCast = true; if (!L.startSiege(s, now, g, ID, 0)) return null;
  while (s.wb && n++ < 1300) { now += 100; L.tick(s, .1, now, r, ev); acc += (tap || 0) / 10; while (acc >= 1 && s.wb) { acc--; L.strike(s, now + Math.floor(r() * 60), r, ev); } each && each(s, now, n, ev); }
  return Object.assign({ n, ev }, ev.find(e => e.type === 'sgend')); }
{ const pts = {}; for (const cls of ['tank', 'healer', 'rogue', 'mage', 'necro', 'ranger', 'bard']) for (const fl of [20, 340]) pts[cls + fl] = play(mk(cls, { floor: fl, lv: fl * 3 }), 2, 0, 3).pts;
  const v = Object.values(pts); T.ok(Math.min(...v) >= 60 && Math.max(...v) <= 92 && Math.max(...v) - Math.min(...v) <= 18, 'every class and depth scores about the same on auto: ' + JSON.stringify(pts)); }
{ const a = play(mk('mage'), 1, 0, 2), b = play(mk('mage'), 1, 4, 2); T.ok(b.pts > a.pts && b.pts <= 100 && b.ck > 0 && b.ck < b.pts && b.iv.length > 100 && !a.ck, `tapping helps (${a.pts} -> ${b.pts}) and is reported`);
  const s = mk('mage'); T.ok(Math.abs(L.sgRight(s, 2) - .2) < 1e-9 && Math.abs(L.sgRight(s, 0) - .1) < 1e-9, '10% for each of the right class'); const q = mk('mage'); q.party[4] = COMP.mage; T.ok(L.sgRight(q, 2) <= .3 + 1e-9, '30% at most'); }
{ // no healer here: one can cast a normal heal in the same tick the fight ends
  const s = party('tank', [COMP.rogue, COMP.mage], { floor: 60, lv: 110 }), g0 = s.gold, x0 = s.hxp || 0, b0 = s.bag.length, k0 = s.stats.kills, hp = {}; s.hp.you = L.maxHpOf(s, 'you') * .3; for (const id of s.party) if (id) hp[id] = s.hp[id];
  const r = play(s, 0, 0, 4); T.ok(s.bag.length === b0 && s.stats.kills === k0 && (s.hxp || 0) === x0 && !r.ev.some(e => /^(kill|loot|wipe|wbend)$/.test(e.type)), 'no loot, XP or kills'); T.ok(s.gold <= g0, 'no gold'); T.ok(r.ranks >= 4 && r.ev.filter(e => e.type === 'sgrank').length >= 4, r.ranks + ' ranks fell');
  T.ok(!s.wb && Math.abs(s.hp.you - hp.you) < hp.you * .02, 'the party goes home as hurt as it came (no free heal)'); T.ok(!badNumbers(s).length, 'no broken numbers'); }
{ const weak = mk('rogue', { gear: { rar: 'common', ilvl: 1 } }), D0 = L.sgPower(weak); let D1 = 0; play(weak, 0, 0, 5, (s, now, n) => { if (n === 20) { for (const id of s.party) if (id) s.levels[id] *= 2; } if (n === 60) D1 = s.wb.D; }); T.ok(D1 > D0 * 1.5, 'getting stronger after the start sizes the raiders up too');
  const d = mk('rogue'); let low = 1e99; play(d, 0, 0, 5, (s, now, n) => { if (n === 20) s.party[3] = null; if (s.wb) low = Math.min(low, s.wb.D); }); T.ok(low >= L.sgPower(mk('rogue')) * .999, 'getting weaker does not size them down'); }
for (const hc of [0, 1]) { // the whole party falls
  const s = mk('mage'); if (hc) s.hc = L.hcNorm ? L.hcNorm({}) : { n: 0, dead: [], carry: {}, w: 0 }; const un = s.unlocked.length, gear = JSON.stringify(s.gear), fl = s.floor, w = s.stats.wipes; let hit = 0;
  const r = play(s, 2, 0, 6, (q, now, n) => { if (n > 200 && q.foe) { q.foe.atk = 1e15; hit = 1; } });
  T.ok(hit && r.fell && r.pts > 10 && r.n < 1100, (hc ? 'Hardcore: ' : '') + 'a beaten party keeps its ' + r.pts + ' points'); T.ok(s.unlocked.length === un && JSON.stringify(s.gear) === gear && s.floor === fl && s.stats.wipes === w && L.alive(s).length === s.party.filter(Boolean).length, (hc ? 'Hardcore: ' : '') + 'nobody dies, nothing is lost, same floor');
  if (hc) { s.down.moss = T0; s.down[s.party[1]] = T0 + 1e9; T.ok(!L.startSiege(s, T0 + 5e7, 0, ID, 0), 'Hardcore: the gates are no way out of a bad fight');
    delete s.down.moss; s.down = {}; L.startSiege(s, T0 + 6e7, 0, ID, 0); s.down[s.party[1]] = T0 + 6e7 + 1e4; const o = L.migrate(JSON.parse(JSON.stringify(s))); for (let i = 1; i < 30; i++) L.tick(o, .1, T0 + 6e7 + 2e5 + i * 100, rng(3), []); T.ok(!o.wb && o.unlocked.length === un && !o.hc.dead.length, 'Hardcore: closing the game mid-fight kills nobody'); } }
{ const s = mk('mage'); L.startSiege(s, T0, 1, ID, 2); T.ok(!L.startSiege(s, T0 + 1e3, 0, ID, 2) && !L.startAssault(s, T0 + 1e3, 'x'), 'one fight at a time'); const ev = []; s.clock = T0 + 5e3; L.fleeAssault(s, ev); T.ok(ev.length === 1 && ev[0].type === 'sgend' && ev[0].pts === 0 && ev[0].w === 2 && ev[0].g === 1 && !s.wb, 'leaving ends it with the points so far');
  T.ok(!L.startSiege(s, T0, 7, ID, 0), 'there are three gates'); }
{ const s = mk('mage'), g = s.gold, a = L.siegePaid(s, ID, { h: 2, gk: true }); T.ok(a.gold >= 1000 && s.gold === g + a.gold && L.siegePaid(s, ID, { h: 2 }) === null && s.gold === g + a.gold, 'the gold is paid once'); const t = L.checkTitles(s, T0).map(x => x.id); T.ok(t.includes('gk') && L.wearTitle(s, 'gk') && L.titleText(L.TITLE_BY.gk) === 'Looks only' && ['pdps', 'php', 'gold', 'look'].every(k => L.titleVal(s, k) === 0), 'Gatekeeper: earned, worn, looks only'); L.perkList && L.perkList(s);
  const q = mk('mage'); q.siege = 7; T.ok(L.siegePaid(q, ID, { h: 1 }).gold > 0 && L.checkTitles(mk('mage'), T0).every(x => x.id !== 'gk'), 'an edited save does not break it'); for (let i = 0; i < 9; i++) L.siegePaid(q, '2028-0' + (i + 1) + '-01', { h: 0 }); T.ok(Object.keys(q.siege.got).length === 6, 'keeps the last six'); }
process.exit(T.done() ? 1 : 0);
