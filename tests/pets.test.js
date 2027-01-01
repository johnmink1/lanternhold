// node tests/pets.test.js
// v162 Hatchery: daily egg cap, first egg, hatch timers, growth stages, bonuses, collection cap, what Rekindle and NP+
// keep, and edited saves that can't push a pet past a Legendary Grown bonus.
const { L, rng, suite } = require('./lib');
const T = suite('pets');
const mk = () => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Test', 'unsworn'); s.hxp = 5e4; s.maxFloor = s.maxFloorEver = 60; s.floor = 60; return s; };
const t0 = Date.UTC(2026, 11, 5, 12);
{ const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Test', 'unsworn');
  T.ok(!L.hatchOpen(s), 'closed before hero level 10');
  const ev = []; L.tick(s, 0.5, t0, rng(1), ev); T.ok(!s.pets || !s.pets.first, 'no first egg before hero level 10'); }
{ const s = mk(), ev = []; L.tick(s, 0.5, t0, rng(1), ev);
  T.ok(s.pets.first && s.pets.eggs.length === 1 && s.pets.eggs[0].k === 'ember' && ev.some(e => e.type === 'egg'), 'first Ember egg arrives once');
  L.tick(s, 0.5, t0 + 500, rng(2), ev); T.ok(s.pets.eggs.length === 1, 'only once'); }
{ const s = mk(); let n = 0; const r = rng(5); for (let i = 0; i < 20000; i++) if (L.eggFind(s, 'boss', 60, r, [], t0)) n++;
  T.ok(n === 3, 'at most 3 found eggs a day (' + n + ')');
  n = 0; for (let i = 0; i < 20000; i++) if (L.eggFind(s, 'boss', 60, r, [], t0 + 864e5)) n++; T.ok(n === 3, 'the cap resets the next UTC day');
  T.ok(s.pets.eggs.every(e => e.r === 'common' || e.r === 'fine'), 'floor 60 rolls only Common and Uncommon eggs');
  const lim = L.dayLimits(s, t0 + 864e5).list.find(x => x.k === 'egg'); T.ok(lim && lim.used === 3 && lim.max === 3, 'Today’s limits shows the egg cap'); }
{ const s = mk(); s.maxFloorEver = 240; const seen = {}; const r = rng(9); for (let d = 0; d < 400; d++) for (let i = 0; i < 400; i++) { const e = L.eggFind(s, 'boss', 240, r, [], t0 + d * 864e5); if (e) { seen[e.r] = 1; s.pets.eggs = []; } }
  T.ok(seen.legend && seen.epic, 'deep floors can roll Epic and Legendary eggs'); }
{ const s = mk(); s.pets = { first: 1, eggs: [], nest: [], list: [], got: {}, n: 0 };
  const e = L.addEgg(s, 'shade', 'epic', 'test', null, t0); const r = L.nestEgg(s, e.id, t0);
  T.ok(r.ok && r.egg.done === t0 + 12 * 36e5, 'an Epic egg warms for 12 hours');
  T.ok(!L.hatchEgg(s, e.id, 'Hoot', t0 + 11 * 36e5), 'can’t hatch early');
  const e2 = L.addEgg(s, 'stone', 'common', 'test', null, t0); T.ok(!L.nestEgg(s, e2.id, t0).ok, 'one nest before Act Two');
  s.maxFloorEver = 151; T.ok(L.nestEgg(s, e2.id, t0).ok, 'a second nest from floor 151');
  const pt = L.hatchEgg(s, e.id, '<b>Hoot</b>', t0 + 12 * 36e5); T.ok(pt && pt.name === 'bHoot/b' && s.pets.walk === pt.id, 'hatches, strips markup, walks first pet');
  const c0 = 0.04 + 0; T.ok(Math.abs(L.petVal(s, 'crit') - 0.02 * 0.4) < 1e-12, 'Hatchling gives 40%');
  L.petGrow(s, 24 * 3600 * 0.35); T.ok(L.petStage(pt) === 1 && Math.abs(L.petVal(s, 'crit') - 0.014) < 1e-12, 'Young gives 70%');
  L.petGrow(s, 24 * 3600 - pt.g); T.ok(L.petStage(pt) === 2 && Math.abs(L.petVal(s, 'crit') - 0.02) < 1e-12 && s.pets.got.shade_epic, 'Grown gives all and logs it');
  T.ok(Math.abs(L.petVal(s, 'pdps') - 0.003) < 1e-12, 'collection +0.3% party damage');
  T.ok(L.petVal(s, 'gold') === 0, 'no gold from pets'); }
{ const s = mk(); s.dust = 1e9; s.pets = { first: 1, eggs: [], nest: [], list: [{ id: 'p1', k: 'ember', r: 'legend', name: 'X', g: 0 }], got: {}, n: 1, walk: 'p1' };
  let ok = 0; for (let i = 0; i < 10; i++) if (L.petTreat(s, 'p1', t0).ok) ok++; T.ok(ok === 6 && s.pets.list[0].g === 6 * 1800, '6 treats a day (' + ok + ')'); }
{ const s = mk(); const d0 = L.partyMult(s);
  s.pets = { first: 1, eggs: [], nest: [], list: [{ id: 'p1', k: 'ember', r: 'legend', name: 'X', g: 1e15 }], walk: 'p1', n: 1, got: {} };
  for (const k of ['ember', 'stone', 'bloom', 'shade', 'gild', 'glow', 'zzz']) for (const r of ['common', 'fine', 'rare', 'epic', 'legend', 'mythic', 'x']) s.pets.got[k + '_' + r] = 1;
  const v = L.petVal(s, 'pdps'); T.ok(Math.abs(v - (0.10 + 0.003 * 30)) < 1e-9, 'an edited save caps at Legendary Grown + 30 pets (' + v + ')');
  T.ok(Math.abs(L.partyMult(s) / d0 - (1 + v)) < 1e-9, 'party damage uses it');
  s.pets.list[0].r = 'mythic'; T.ok(L.petVal(s, 'pdps') <= 0.02 + 0.09 + 1e-9, 'unknown rarity counts as Common');
  s.pets = 'junk'; T.ok(L.petVal(s, 'pdps') === 0 && L.petsOf(s).list.length === 0, 'junk pets data does no harm'); }
{ const s = mk(); s.pets = { first: 1, eggs: [{ id: 'e1', k: 'stone', r: 'rare' }], nest: [], list: [{ id: 'p1', k: 'ember', r: 'rare', name: 'X', g: 10 }], walk: 'p1', n: 2, got: { ember_common: 1 } };
  s.gold = 1e9; s.maxFloor = 120; s.maxFloorEver = 120; s.embers = 0; s.stats.goldEarned = 1e12;
  L.rekindle(s); T.ok(s.pets.list.length === 1 && s.pets.eggs.length === 1, 'Rekindle keeps pets and eggs');
  s.story.seen.act1 = 1; s.np = 0; const ok = L.startNP(s, 1, t0, true); T.ok(ok && s.pets && s.pets.list.length === 1 && s.pets.got.ember_common, 'NP+ keeps pets (' + ok + ')'); }
// Second nest, once earned, stays open (John, 31 Dec 2026)
{ const s = mk(); s.maxFloor = s.maxFloorEver = 150; T.ok(L.petNests(s) === 1, 'floor 150: one nest');
  s.maxFloor = s.maxFloorEver = 151; T.ok(L.petNests(s) === 2, 'floor 151: two nests');
  s.gold = 1e9; s.stats.goldEarned = 1e12; L.rekindle(s); T.ok(L.petNests(s) === 2, 'a Rekindle keeps the second nest');
  T.ok(L.startNP(s, 1, t0, true) && s.maxFloorEver === 1 && L.petNests(s) === 2, 'a New Playthrough keeps the second nest');
  L.petsOf(s).eggs = [{ id: 'a', k: 'ember', r: 'common' }, { id: 'b', k: 'stone', r: 'common' }, { id: 'c', k: 'stone', r: 'common' }]; s.pets.nest = [];
  T.ok(L.nestEgg(s, 'a', t0).ok && L.nestEgg(s, 'b', t0).ok && !L.nestEgg(s, 'c', t0).ok, 'both nests take an egg at NP+1, a third egg waits'); }
{ const s = mk(), ev = []; s.pets = { first: 1, eggs: [], nest: [], list: [{ id: 'p1', k: 'glow', r: 'common', name: 'N', g: 0 }], walk: 'p1', n: 1, got: {} };
  const r = rng(3); let now = t0; for (let i = 0; i < 2 * 3600 * 2 + 200; i++) { now += 500; L.tick(s, 0.5, now, r, ev); }
  T.ok(ev.some(e => e.type === 'petgrow' && e.stage === 2) || s.pets.list[0].g > 0, 'fighting grows the walking pet (' + Math.round(s.pets.list[0].g) + 's)'); }
// v164 release for Dust (John, 5 Dec 2026): same Dust as the egg, Grown bonus and Pet Log find kept, no double pay.
{ const s = mk(); const p = L.petsOf(s);
  p.list.push({ id: 'p1', k: 'ember', r: 'epic', name: 'A', g: 1e9, at: t0 }, { id: 'p2', k: 'stone', r: 'fine', name: 'B', g: 0, at: t0 }); p.got.ember_epic = t0; p.walk = 'p1';
  const cc0 = L.petCollCount(s), d0 = s.dust || 0;
  const n = L.releasePet(s, 'p1');
  T.ok(n === L.scrapEggDust({ r: 'epic' }) && s.dust === d0 + n, 'release pays the egg scrap Dust (' + n + ')');
  T.ok(p.walk === null && !p.list.some(x => x.id === 'p1'), 'released walking pet is gone and stops walking');
  T.ok(L.petCollCount(s) === cc0, 'Grown collection bonus stays');
  T.ok(L.petLog(s).find(x => x.k === 'ember' && x.r === 'epic').have, 'Pet Log keeps the find');
  T.ok(L.releasePet(s, 'p1') === 0 && s.dust === d0 + n, 'releasing twice pays nothing');
  L.releasePet(s, 'p2'); T.ok(L.petLog(s).find(x => x.k === 'stone' && x.r === 'fine').have && !L.petLog(s).find(x => x.k === 'stone' && x.r === 'fine').grown, 'an ungrown release is found but not grown'); }
// Kyvia, 30 Dec 2026: a found egg counted as an owned pet in the Pet Log, so needed eggs got scrapped.
{ const s = mk(), p = L.petsOf(s), at = (k, r) => L.petLog(s).find(x => x.k === k && x.r === r);
  p.eggs.push({ id: 'e1', k: 'gild', r: 'rare' }); p.nest.push({ id: 'e2', k: 'glow', r: 'fine', done: t0 }); p.list.push({ id: 'p1', k: 'bloom', r: 'fine', name: 'B', g: 0 }); p.got.shade_common = t0;
  T.ok(!at('gild', 'rare').have && at('gild', 'rare').egg && !at('glow', 'fine').have && at('glow', 'fine').egg, 'an egg in the basket or a nest is not an owned pet');
  T.ok(at('bloom', 'fine').have && !at('bloom', 'fine').egg, 'a hatched pet is');
  T.ok([['gild', 'rare'], ['bloom', 'fine'], ['shade', 'common'], ['frost', 'common']].map(([k, r]) => L.eggNeed(s, { k, r })).join() === 'need,have,grown,', 'eggs say whether the Pet Log still needs them');
  L.hatchEgg(s, 'e2', 'Neo', t0 + 1); T.ok(at('glow', 'fine').have && !at('glow', 'fine').egg, 'hatching counts it'); }
// Kyvia, 25 Dec 2026: the Longest Night's Frost egg was lost for good when the festival was claimed with a full basket or
// below hero level 10 (after a New Playthrough). It waits now, comes once, and saves that already lost it get it back.
{ const now = Date.UTC(2026, 11, 25, 12), frost = s => [...s.pets.eggs, ...s.pets.nest, ...s.pets.list].filter(x => x.k === 'frost').length;
  const ready = s => { L.festState(s, now); s.stats.bossKills += 25; s.stats.chests += 10; s.stats.kills += 3000; return s; };
  const full = s => { L.petsOf(s).first = 1; while (s.pets.eggs.length < L.PET_EGGS_MAX) L.addEgg(s, 'ember', 'common', 't', null, now); return s; };
  { const s = ready(mk()), r = L.festClaim(s, now); T.ok(r.egg && r.egg.k === 'frost' && !r.waits && frost(s) === 1, 'a claim with room gives the Frost egg');
    L.scrapEgg(s, r.egg.id); L.tick(s, 0.5, now, rng(1), []); T.ok(frost(s) === 0, 'scrapping it does not bring another');
    s.story.seen.act1 = 1; L.startNP(s, 1, now, true); T.ok(!L.festClaim(s, now), 'a New Playthrough does not let the festival be claimed twice'); }
  { const s = full(ready(mk())), r = L.festClaim(s, now); T.ok(!r.egg && r.waits.id === 'frost' && frost(s) === 0, 'a full basket: the egg waits');
    L.tick(s, 0.5, now, rng(1), []); T.ok(frost(s) === 0 && s.pets.eggs.length === L.PET_EGGS_MAX, 'still waits, never over the cap');
    L.scrapEgg(s, s.pets.eggs[0].id); const ev = []; L.tick(s, 0.5, now, rng(1), ev); T.ok(frost(s) === 1 && ev.some(e => e.type === 'egg' && e.egg.src === 'gift'), 'arrives once there is room'); }
  { const s = mk(); s.hxp = 0; ready(s); const r = L.festClaim(s, now); T.ok(!r.egg && r.waits, 'below hero level 10: the egg waits');
    s.hxp = 5e4; L.petsOf(s).first = 1; L.tick(s, 0.5, now, rng(1), []); T.ok(frost(s) === 1, 'arrives when the Hatchery opens'); }
  { const s = mk(); L.petsOf(s).first = 1; s.feats.fest_night = now; L.tick(s, 0.5, now + 30 * 864e5, rng(1), []); T.ok(frost(s) === 1, 'an old save that lost it gets it back, also after the festival'); }
  { const s = mk(); L.petsOf(s).first = 1; s.feats.fest_night = now; s.pets.list.push({ id: 'p9', k: 'frost', r: 'common', name: 'F', g: 0 }); L.tick(s, 0.5, now, rng(1), []); T.ok(frost(s) === 1, 'a save with the Frost Owlet gets no second one'); }
  { const s = mk(); L.petsOf(s).first = 1; L.tick(s, 0.5, now, rng(1), []); T.ok(frost(s) === 0, 'no egg without finishing the festival'); } }
process.exit(T.done() ? 1 : 0);
