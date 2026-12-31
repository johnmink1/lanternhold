// node tests/petatk.test.js
// v200 pets: attacks (one per kind, shared cooldown, what they do and where they don't work), pet levels past Grown,
// pet gear (drops, day cap, fits, upgrades, forging, the two Mythic sets), the NP+5 guardian beast, and edited saves.
const { L, rng, suite, party, COMP, holdFoe } = require('./lib');
const T = suite('pet attacks, levels and gear');
const now = Date.UTC(2027, 0, 5, 12), near = (a, b, e) => Math.abs(a - b) <= (e || 1e-6) * Math.max(1, Math.abs(b));
const mk = (k, r, o = {}) => { const s = party('mage', [COMP.tank, COMP.healer, COMP.rogue], { floor: o.floor || 51, lv: 60 }); s.hxp = 5e4; s.autoCast = false; s.clock = now;
  s.pets = { first: 1, eggs: [], nest: [], got: {}, n: 9, gear: [], list: [{ id: 'p1', k, r: r || 'legend', name: 'Pip', g: 1e9, x: o.x || 0 }], walk: 'p1' };
  holdFoe(s, now); s.foe.mods = []; s.foe.shield = 0; s.foe.ward = 0; s.foe.sp = null; s.foe.atk = 0; s.room = null; return s; };
const wear = (s, fg, up, r = 'mythic') => { const p = s.pets.list[0]; s.pets.gear = ['collar', 'harness', 'charm'].map((x, i) => ({ id: 'g' + i, k: fg ? '' : p.k, s: x, r, up: up || 0, fg: fg ? 1 : undefined })); p.w = { collar: 'g0', harness: 'g1', charm: 'g2' }; };
const hit = (s, t = now) => { const h = s.foe.hp, ev = []; const ok = L.petAttack(s, t, rng(1), ev); return { ok, ev, d: s.foe ? h - s.foe.hp : 0 }; };
for (const k of L.PET_KINDS) { const s = mk(k.id); const h = hit(s); T.ok(h.ok && h.ev.some(e => e.type === 'petatk' && e.k === k.id), k.pet + ' attacks');
  T.ok(L.petAtkWhy(s, now + 1000) === 'cd' && !L.petAttack(s, now + 119e3, rng(1), []) && L.petAtkWhy(s, now + 120e3) === '', k.pet + ' waits 120 s');
  T.ok(L.petAtkText(s, s.pets.list[0]).length > 20 && !/NaN|undefined/.test(L.petAtkText(s, s.pets.list[0])), k.pet + ' text'); }
// foe hp is 1e30, so read the damage from the event
const dmg = s => { const e = hit(s).ev.find(x => x.type === 'petatk'); return e.dmg / L.petBase(s); };
T.ok(near(dmg(mk('ember')), 2.1), 'Drakeling: half of 4.2 s at once'); T.ok(near(dmg(mk('shade')), 3.2), 'Owlet: 3.2 s');
{ const s = mk('ember'); hit(s); s.foe.hp = s.foe.max = 1e12; const b = L.petBase(s); let t = now; const h0 = s.foe.hp; const base = JSON.parse(JSON.stringify(s)); base.pets.fx = null; L.registerHero && 0;
  const go = x => { let q = now; const r = rng(4); for (let i = 0; i < 80; i++) { q += 100; x.lantern = 0; L.tick(x, 0.1, q, r, []); } return h0 - x.foe.hp; }; const d = go(s) - go(base); T.ok(d > b * 1.9 && d < b * 2.3, 'the burn adds the other half (' + (d / b).toFixed(2) + ' s)'); }
{ const s = mk('shade'), c = L.critChance(s); hit(s); T.ok(near(L.critChance(s) - c, 0.15), 'Owlet: +15% critical chance'); s.clock = now + 10001; T.ok(near(L.critChance(s), c), 'for 10 s'); }
{ const s = mk('gild'), a = L.lootMult ? L.lootMult(s) : L.lootParts ? L.lootParts(s).total : null; hit(s); T.ok(L.petFx(s, 'gild', now + 14e3) === 0.6 && L.petFx(s, 'gild', now + 15001) === 0, 'Magpie: +60% gear finds for 15 s'); }
{ const s = mk('bloom'); for (const id of s.party) if (id) s.hp[id] = 1; s.dots = { you: { k: 'burn', dps: 1, n: 3 } }; hit(s); T.ok(near(s.hp.you, 1 + 0.3 * L.maxHpOf(s, 'you'), 1e-3) && !Object.keys(s.dots).length, 'Lantern-moth heals 30% and clears burns'); }
{ const run = atk => { const s = mk('stone'); s.foe.atk = 50; if (atk) hit(s); let q = now; const r = rng(9), h0 = s.party.reduce((a, id) => a + (id ? s.hp[id] : 0), 0); const ev = []; for (let i = 0; i < 70; i++) { q += 100; L.tick(s, 0.1, q, r, ev); } return ev.filter(e => e.type === 'foehit').reduce((a, e) => a + e.dmg, 0); };
  const a = run(false), b = run(true); T.ok(a > 0 && near(b / a, 0.7, 0.02), 'Shellback: 30% less damage (' + (b / a).toFixed(2) + ')'); }
{ const s = mk('glow', 'legend', { floor: 50 }); s.foe.boss = true; s.foe.atk = 50; s.lantern = 0; hit(s); let q = now; const r = rng(9), ev = []; for (let i = 0; i < 25; i++) { q += 100; L.tick(s, 0.1, q, r, ev); }
  T.ok(s.lantern < 0.11 && !ev.some(e => e.type === 'foehit' || e.type === 'special'), 'Glow-newt: 2.6 s with no lantern burn and no blows (' + s.lantern.toFixed(2) + ')'); for (let i = 0; i < 40; i++) { q += 100; L.tick(s, 0.1, q, r, ev); } T.ok(s.lantern > 3.5 && ev.some(e => e.type === 'foehit'), 'then the fight goes on'); }
// swapping pets shares the wait; no attack at the world boss, at camp, or from a looks-only pet
{ const s = mk('ember'); s.pets.list.push({ id: 'p2', k: 'shade', r: 'epic', name: 'Hoot', g: 1e9 }); hit(s); L.petWalk(s, 'p2'); T.ok(L.petAtkWhy(s, now + 5000) === 'cd', 'another pet does not get a second attack');
  s.pets.atk = 0; s.foe.world = 1; T.ok(L.petAtkWhy(s, now) === 'world', 'not against the world boss'); s.foe.world = 0; s.pets.list.push({ id: 'p3', k: 'deer', r: 'common', name: 'D', g: 0 }); L.petWalk(s, 'p3'); T.ok(L.petAtkWhy(s, now) === 'none', 'looks-only pets have none');
  L.petWalk(s, 'p1'); s.pets.atk = now + 1e12; T.ok(L.petCdLeft(s, now) === 0, 'a stamp from a wrong clock never locks it'); }
{ const s = mk('ember'); s.autoCast = true; const ev = []; L.tick(s, 0.1, now + 100, rng(2), ev); T.ok(ev.some(e => e.type === 'petatk'), 'Auto skills uses it on a tough foe'); const t = mk('ember'), e2 = []; L.tick(t, 0.1, now + 100, rng(2), e2); T.ok(!e2.some(e => e.type === 'petatk'), 'and not when Auto skills is off'); }
// levels
{ const s = mk('ember', 'common'); const p = s.pets.list[0]; p.g = 0; T.ok(L.petLv(p) === 1, 'a hatchling is pet level 1'); L.petGrow(s, 7200); T.ok(L.petLv(p) === 10 && L.petStage(p) === 2, 'Grown is pet level 10');
  T.ok(near(L.petVal(s, 'pdps') - 0.003, 0.02), 'a Grown pet keeps exactly the bonus it had'); const u = L.petGrow(s, 3600); T.ok(u && L.petLv(Object.assign({}, p, { g: 1e9 })) === 11 && u.lv === 11 && !u.up, 'an hour later, 11');
  s.dust = 1e6; const x = p.x; T.ok(L.petTreat(s, 'p1', now).ok && p.x === x + 1800, 'treats raise a Grown pet'); p.x = 1e15; T.ok(L.petLv(p) === 50 && !L.petTreat(s, 'p1', now).ok && !L.petGrow(s, 60) && near(L.petBonusK(s, p), 1.1), 'pet level stops at 50: +10% bonus');
  T.ok(Math.round(L.PET_LV_S[50] / 3600) === 352, '10 to 50 is 352 hours of fighting'); T.ok(L.petLv({ k: 'deer' }) === 0, 'looks-only pets have no level'); }
{ const s = mk('ember'); L.petGrow(s, 60); T.ok(s.pets.list[0].x === 60 && L.petLv(s.pets.list[0]) === 10, 'a minute counts as a minute'); }
// gear
{ const s = mk('ember'), r = rng(3); let n = 0; for (let i = 0; i < 5000; i++) if (L.petGearFind(s, 'boss', 60, r, [], now)) n++; T.ok(n === 5, 'at most 5 a day (' + n + ')'); T.ok(L.dayLimits(s, now).list.some(x => x.k === 'pgear' && x.used === 5), 'in Today’s limits'); T.ok(L.petGearOf(s).every(g => ['common', 'fine', 'rare'].includes(g.r)), 'floor 60 gives nothing above Rare'); }
for (const f of [1, 51, 101, 151, 231]) T.ok(near(L.pgOdds(f).reduce((a, b) => a + b, 0), 100), 'odds on floor ' + f + ' add up to 100');
{ const s = mk('ember'), r = rng(7), c = {}; let my = 0, n = 0; for (let d = 0; d < 4000; d++) { s.pets.gear = []; for (let i = 0; i < 2000 && L.petGearOf(s).length < 5; i++) { const g = L.petGearFind(s, 'boss', 241, r, [], now + d * 864e5); if (g) { n++; if (g.r === 'mythic') my++; } else if ((s.evd && s.evd.n.pgear) >= 5) break; } }
  T.ok(near(my / n, 0.02, 0.15 / 50), 'about 2% Mythic from floor 231 (' + (my / n * 100).toFixed(2) + '%)'); }
{ const s = mk('ember'); s.pets.gear = [{ id: 'a', k: 'ember', s: 'collar', r: 'mythic', up: 0 }, { id: 'b', k: 'ember', s: 'charm', r: 'mythic', up: 0 }]; let ok = 0; const r = rng(5); for (let i = 0; i < 3000; i++) { const c = JSON.parse(JSON.stringify(s)), g = L.petGearBoss(c, 10, r, []); if (g && g.r === 'mythic' && g.k === 'ember') ok += g.s === 'harness' ? 1 : -1e6; } T.ok(ok > 5, 'a Mythic fills the missing slot'); }
{ const s = mk('ember'); s.pets.gear = [{ id: 'a', k: 'stone', s: 'collar', r: 'rare', up: 0 }, { id: 'b', k: 'ember', s: 'collar', r: 'mythic', up: 0 }, { id: 'c', k: '', fg: 1, s: 'collar', r: 'rare', up: 0 }];
  T.ok(!L.wearPetGear(s, 'p1', 'a'), 'a Shellback’s collar does not fit a Drakeling'); T.ok(!L.wearPetGear(s, 'p1', 'b'), 'a Mythic needs pet level 30'); T.ok(L.wearPetGear(s, 'p1', 'c'), 'forged gear fits');
  s.pets.list.push({ id: 'p2', k: 'stone', r: 'rare', name: 'S', g: 1e9 }); T.ok(L.wearPetGear(s, 'p2', 'c') && !L.pgWorn(s, s.pets.list[0], 'collar'), 'and moves to another pet'); T.ok(L.scrapPetGear(s, 'c') === 0, 'forged or worn gear is never scrapped');
  s.dust = 100; const f = L.forgeOf(s); f.p = 0; T.ok(!L.upPetGear(s, 'c'), 'forged upgrades need parts'); f.p = 50; T.ok(L.upPetGear(s, 'c') && s.dust === 80 && f.p === 47, 'upgrade: 20 Dust and 3 parts'); }
{ const s = mk('ember', 'legend', { x: 1e9 }), f = L.forgeOf(s); s.dust = 1e5; f.own.deep = 1; f.on = 'deep'; f.p = 1000; const g = L.forgePetGear(s, 'pf4'); T.ok(g && g.r === 'mythic' && f.p === 0 && s.dust === 95000 && L.pgWorn(s, s.pets.list[0], 'collar') === g, 'a Longroad piece costs 1,000 parts and 5,000 Dust'); f.p = 1000; T.ok(!L.forgePetGear(s, 'pf4'), 'one of each');
  s.pets.list[0].x = 0; f.p = 1000; T.ok(L.pgForgeWhy(s, 'pf5') === 'lv', 'waits for a pet at pet level 30'); }
{ const s = mk('ember', 'legend', { x: 1e9 }), p = s.pets.list[0]; wear(s, true, 10); T.ok(near(L.petBonusK(s, p), 1.5) && near(L.petAtkNum(s, p).v, 4.2 * 1.75) && near(L.petAtkNum(s, p).cd, 84), 'full Longroad set'); wear(s, false, 10); T.ok(near(L.petBonusK(s, p), 1.4) && near(L.petAtkNum(s, p).v, 4.2 * 1.7) && near(L.petAtkNum(s, p).tw, 0.18), 'full Kilnheart set');
  wear(s, false, 10); s.pets.gear[0].fg = 1; T.ok(L.pgSet(s, p).n === 2 && !L.pgSet(s, p).fg, 'mixed pieces count for their own set'); wear(s, false, 1e9); T.ok(near(L.petBonusK(s, p), 1.4), 'an edited upgrade caps at +10'); }
{ const s = mk('ember'); for (let i = 0; i < 60; i++) L.addPetGear(s, 'stone', 'collar', 'common', 't', []); T.ok(L.petGearOf(s).length === L.PG_MAX && s.dust >= 20, 'a full box turns into Dust'); const e = []; L.addPetGear(s, 'stone', 'charm', 'mythic', 't', e); T.ok(L.petGearOf(s).some(g => g.r === 'mythic'), 'and never loses a better find'); s.pets.gear = 'junk'; s.pets.fx = { k: 'gild', v: 1e9, until: now + 1000 }; T.ok(L.petGearOf(s).length === 0 && L.petFx(s, 'gild', now) <= 1.2, 'junk and edited effects do no harm'); }
// NP+: kept, and the guardian's beast from NP+5
{ const s = mk('ember'); wear(s, true, 3, 'rare'); s.story.seen.act1 = 1; s.np = 0; L.startNP(s, 1, now, true); T.ok(L.petGearOf(s).length === 3 && L.pgWorn(s, s.pets.list[0], 'collar'), 'pet gear stays through NP+'); }
{ const go = (np, atk) => { const s = mk('gild', 'common', { floor: 50 }); s.np = np; s.maxFloor = s.maxFloorEver = 400; s.foe.boss = true; s.foe.gbT = 0; s.lantern = 0; let q = now; const ev = [], r = rng(3); for (let i = 0; i < 160; i++) { q += 100; L.tick(s, 0.1, q, r, ev); if (atk && i === 100) L.petAttack(s, q, r, ev); if (!s.foe || !s.foe.boss) break; } return { l: s.lantern, k: ev.filter(e => e.type === 'gbeast').map(e => e.k).join() }; };
  const a = go(4), b = go(5), c = go(5, true), d = go(10); T.ok(a.k === '', 'no beast at NP+4'); T.ok(b.k === 'warn,bit' && near(b.l - a.l, 4, 0.05), 'NP+5: it takes 4 s (' + (b.l - a.l).toFixed(1) + ')'); T.ok(c.k === 'warn,gone' && near(c.l, a.l, 0.05), 'a pet attack chases it off'); T.ok(near(d.l - a.l, 9, 0.05), 'NP+10: 9 s'); }
// v203 Best gear (Kyvia, 30 Dec 2026: gear is worn per pet, so equipping is messy)
{ const s = mk('ember', 'legend', { x: 2e6 }), P = s.pets, G = (id, o) => Object.assign({ id, k: 'ember', s: 'collar', r: 'rare', up: 0 }, o), ids = () => L.pgBest(s, 'p1').map(g => g.id).sort().join();
  P.list.push({ id: 'p2', k: 'ember', r: 'rare', name: 'B', g: 1e9, x: 2e6, w: { harness: 'h1' } }, { id: 'p3', k: 'stone', r: 'rare', name: 'C', g: 1e9, x: 2e6, w: { charm: 'f1' } }, { id: 'p4', k: 'frost', r: 'common', name: 'I', g: 0 });
  P.gear = [G('c1'), G('c2', { r: 'epic' }), G('c3', { k: 'stone', r: 'mythic' }), G('h1', { s: 'harness' }), G('f1', { k: '', fg: 1, s: 'charm', r: 'mythic' })];
  T.ok(ids() === 'c2,h1', 'best gear: strongest that fits, also off a pet of the same kind, not another kind’s forged piece (' + ids() + ')');
  T.ok(L.wearPetBest(s, 'p1') === 2 && !P.list[1].w.harness && P.list[2].w.charm === 'f1' && ids() === '', 'worn once, then nothing better');
  T.ok(L.pgBest(s, 'p4').length === 0 && L.pgBest(s, 'zz').length === 0, 'none for a festival pet or no pet');
  P.list[0].x = 0; P.gear.push(G('m1', { r: 'mythic' })); T.ok(ids() === '', 'not above its pet level'); P.list[0].x = 2e6;
  P.gear = [G('m1', { r: 'mythic' }), G('m2', { r: 'mythic', s: 'harness' }), G('m3', { r: 'mythic', s: 'charm' }), G('l1', { r: 'legend', up: 10, s: 'harness' })]; P.list[0].w = { collar: 'm1', harness: 'm2', charm: 'm3' };
  T.ok(ids() === '', 'does not break a Mythic set for a slightly bigger number'); }
process.exit(T.done() ? 1 : 0);
