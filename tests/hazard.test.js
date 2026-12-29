// node tests/hazard.test.js
// v188 hazard rooms (John, 28 Dec 2026): a floor can carry a rule; the Paladin's aura (v189) and warded gear soften it.
const { L, COMP, party, run, holdFoe, badNumbers, suite, rng } = require('./lib');
const T = suite('hazard rooms');
const near = (a, b) => Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b));
const mk = (k, cls = 'mage', comps = []) => { const s = party(cls, comps, { floor: 151, lv: 200 }); s.maxFloor = s.maxFloorEver = 160; s.room = { f: 151, k }; return s; };
const NOW = 1e12;
{ // where rooms happen
  const roll = (f, r, o = {}) => { const s = party('mage', [], { floor: f }); Object.assign(s, { room: null, foeIdx: 0 }, o); L.rollRoom(s, NOW, () => r, []); return s.room.k; };
  T.ok(!roll(L.HAZ_FLOOR - 1, 0) && roll(L.HAZ_FLOOR, 0) === 'burn', 'start at floor ' + L.HAZ_FLOOR);
  T.ok(!roll(50, 0) && !roll(55, 0), 'never on a guardian floor'); T.ok(!roll(51, 0.99), 'most floors are calm'); T.ok(!roll(51, 0, { foeIdx: 3 }), 'never appear half way through a floor');
  T.ok(!roll(51, 0, { wb: { until: NOW + 1e5 } }), 'never in a world boss fight');
  const s = party('mage', [], { floor: 51 }); let n = 0; const r = rng(5); for (let i = 0; i < 20000; i++) { s.room = null; L.rollRoom(s, NOW, r, []); if (s.room.k) n++; } T.ok(Math.abs(n / 20000 - L.HAZ_CHANCE) < 0.01, 'about ' + L.HAZ_CHANCE * 100 + '% of floors');
  for (let i = 0; i < 40; i++) { const q = party('mage', [], { floor: 51 }); q.maxFloor = 60; q.floor = 51; q.retryAt = 1; q.retryF = 53; q.autoAdvance = false; run(q, 0.2, { seed: i + 1 }); if (q.floor === 53 && q.room.k) T.ok(false, 'travel fished a room'); }
}
{ // direct ability strikes are cut too, not only the steady damage (Codex review)
  const bare = L.hazDepth(151), hit = k => { const q = mk(k, 'rogue'); q.res = { you: 1e9 }; q.abil = {}; q.traits = {}; const ev = []; if (!L.castAbility(q, 'you', NOW, ev)) return NaN; return ev.find(e => e.type === 'ability').dmg; };
  const g = hit('gloom'), n = hit(''); T.ok(near(g, n * (1 - 0.2 * bare)), 'smothering cuts a Rogue strike: ' + g / n);
}
{ // each effect, bare and protected
  const bare = L.hazDepth(151);
  let s = mk('gloom'), c = mk(''); T.ok(near(L.memberDps(s, 'you', NOW), L.memberDps(c, 'you', NOW) * (1 - 0.2 * bare)), 'smothering cuts damage');
  for (const h of L.HAZARDS) { // John, 28 Dec 2026: auras are the Paladin's only
    s = mk(h.id, 'mage', [COMP.tank, COMP.healer, COMP.rogue, COMP.necro]); T.ok(L.hazAura(s) === 0 && s.party.every(id => !id || L.hazProt(s, id, h.id) === 0), h.id + ': no other class has an aura');
    s = mk(h.id, 'paladin', [COMP.rogue]); T.ok(s.party.every(id => !id || near(L.hazProt(s, id, h.id), L.HAZ_AURA)), h.id + ': a Paladin shields the whole party');
    s.down.you = NOW + 1e4; T.ok(L.hazAura(s) === 0, h.id + ': the aura ends when the Paladin falls');
  }
  s = mk('wither', 'healer'); c = mk('', 'healer'); T.ok(near(L.healPerSec(s, 'you'), L.healPerSec(c, 'you') * (1 - 0.4 * bare)), 'withering cuts healing');
  s = mk('drain'); c = mk(''); T.ok(near(L.resRegen(s, 'you'), L.resRegen(c, 'you') * (1 - 0.5 * bare)), 'draining slows mana');
  s = mk('crush'); T.ok(near(L.hazCut(s, 'you', 'crush'), 0.25 * bare) && L.hazCut(s, 'you', 'burn') === 0, 'crushing only crushes');
}
{ // v191 pet auras (John, 29 Dec 2026): Epic pets up, small, for the whole party
  const pet = (r, g, k = 'ember') => { const s = mk('burn', 'mage', [COMP.rogue]); s.pets = { first: 1, eggs: [], nest: [], got: {}, n: 1, walk: 'p1', list: [{ id: 'p1', k, r, name: 'P', g }] }; return s; }, G = 1e7;
  for (const r of ['common', 'fine', 'rare']) T.ok(L.petAura(pet(r, G)) === 0, r + ' pets have no aura');
  for (const k of L.PET_KINDS) for (const [r, v] of [['epic', 0.08], ['legend', 0.12]]) { const s = pet(r, G, k.id); T.ok(near(L.petAura(s), v) && L.HAZARDS.every(h => s.party.every(id => !id || near(L.hazProt(s, id, h.id), v))), r + ' ' + k.pet + ' shields the whole party from every hazard'); }
  T.ok(near(L.petAura(pet('epic', 0)), 0.032) && near(L.petAura(pet('epic', 24 * 3600 * 0.5)), 0.056), 'it grows with the pet');
  let s = pet('legend', G); s.pets.walk = null; T.ok(L.petAura(s) === 0, 'a resting pet shields no one'); s = pet('legend', G); s.pets.off = 1; T.ok(L.petAura(s) === 0, 'off in the Ember Ring');
  T.ok(L.petAura(pet('epic', G, 'deer')) === 0, 'looks-only pets have none'); T.ok(L.petAura(mk('burn')) === 0, 'no pets, no error');
  s = pet('legend', G); T.ok(near(L.hazCut(s, 'you', 'burn'), 0.012 * L.hazDepth(151) * 0.88), 'the burn drops by the aura');
  const ps = pet('epic', G).pets, b = Object.assign(mk('burn', 'paladin'), { pets: ps }); T.ok(near(L.hazProt(b, 'you', 'burn'), 0.33), 'it adds to a Paladin');
}
{ // v192 (John, 29 Dec 2026): from NP+4 rooms come more often and hit harder, more with each tier
  const at = (k, np) => { const s = mk(k); s.np = np; return s; }, B = {}; for (const h of L.HAZARDS) B[h.id] = L.hazFull(mk(h.id), h);
  for (const n of [0, 1, 2, 3]) T.ok(L.hazChance(n) === L.HAZ_CHANCE && L.HAZARDS.every(h => near(L.hazFull(at(h.id, n), h), B[h.id])), 'NP+' + n + ' is unchanged');
  T.ok(near(L.hazChance(4), 0.35) && near(L.hazHit(4), 1.5), 'NP+4: 35% of floors, 50% harder'); T.ok(near(L.hazChance(10), 0.65) && near(L.hazHit(10), 2.1), 'NP+10: 65% of floors, 110% harder');
  for (let n = 4; n < 10; n++) T.ok(L.hazChance(n + 1) > L.hazChance(n) && L.hazHit(n + 1) > L.hazHit(n), 'NP+' + (n + 1) + ' is harder than NP+' + n);
  { const s = at('', 4), r = rng(11); let n = 0; for (let i = 0; i < 20000; i++) { s.floor = 151; s.foeIdx = 0; s.room = null; L.rollRoom(s, NOW, r, []); if (s.room.k) n++; } T.ok(Math.abs(n / 20000 - 0.35) < 0.012, 'rolled at NP+4: ' + n / 20000); }
  for (const h of L.HAZARDS) { const s = at(h.id, 10); s.floor = s.room.f = 401; const v = L.hazFull(s, h); T.ok(v > B[h.id] && (h.id === 'crush' || v <= L.HAZ_MAX), h.id + ' never shuts anything off at NP+10, floor 401 (' + v.toFixed(3) + ')'); }
  { const s = at('burn', 10); s.floor = s.room.f = 401; s.maxFloor = s.maxFloorEver = 401; T.ok(L.healPerSec(at('wither', 10), 'you') >= 0 && L.memberDps(at('gloom', 10), 'you', NOW) > 0 && L.resRegen(at('drain', 10), 'you') > 0 && !badNumbers(s).length, 'no zero or negative numbers'); }
}
{ // a furnace alone can't kill
  const s = mk('burn'); holdFoe(s, NOW, f => { f.atk = 0; f.mods = []; f.sp = null; }); s.room = { f: 151, k: 'burn' }; const mx = L.maxHpOf(s, 'you'); s.hp.you = mx; s.clock = NOW;
  run(s, 10); const a = s.hp.you; T.ok(a < mx && a > mx * 0.8, 'the furnace burns a mage ' + Math.round((1 - a / mx) * 100) + '% in 10 s');
  run(s, 400); T.ok(!s.down.you && s.hp.you >= mx * L.HAZ_LOW * 0.99, 'and stops at ' + L.HAZ_LOW * 100 + '% health');
}
{ // warded gear
  const s = mk('gloom'); const it = L.makeWard(s, 151, 'gloom', () => 0.3); T.ok(it.slot === 'ring' && it.wr === 'gloom' && /^Lamplit /.test(L.gearName(it)), 'a warded ring: ' + L.gearName(it));
  it.cls = 'mage'; it.ilvl = 10; s.bag.push(it); s.gear.you = { ring1: it.uid }; T.ok(near(L.hazProt(s, 'you', 'gloom'), L.HAZ_RING), 'protects its wearer');
  for (let i = 0; i < 5; i++) { const x = Object.assign({}, it, { uid: 'w' + i, up: 10 }); s.bag.push(x); s.gear.you['ring' + (i + 1)] = x.uid; } const q = L.migrate(JSON.parse(JSON.stringify(s))); T.ok(near(L.hazProt(q, 'you', 'gloom'), L.HAZ_CAP), 'protection is capped'); T.ok(q.bag.every(x => x.wr === 'gloom') && q.room.k === 'gloom', 'wards and the room survive a save');
  const a = L.makeWard(s, 151, 'burn', () => 0.3), b = Object.assign({}, a, { uid: 'zz', wr: 'crush' }), p = Object.assign({}, a, { uid: 'yy' }); delete p.wr;
  T.ok(!L.mergeable(a, b) && L.mergeable(a, p), 'two different wards never merge, a plain copy does');
  s.autoScrap = { on: true, r: ['rare', 'epic'], up: true }; T.ok(L.packFind(s, a, [], { f: 151 }) === 'kept', 'auto-scrap leaves wards alone');
}
{ // a New Playthrough: warded gear resets, Mythics stay (v187)
  const s = mk('burn'); s.maxFloor = s.maxFloorEver = 401; s.bag = [L.makeWard(s, 151, 'burn', () => 0.3), { uid: 'my', cls: 'mage', slot: 'main', rar: 'mythic', wb: 1, up: 2, ilvl: 300, en: '' }];
  T.ok(L.startNP(s, 1, Date.now(), true) && s.bag.length === 1 && s.bag[0].uid === 'my' && !(s.room && s.room.k), 'a New Playthrough drops wards and the room, keeps Mythics');
}
{ // pay, clearing and the daily cap
  // both rooms are paid on copies of one save, since a new hero and companions roll random gold bonuses
  const base = mk(''); base.hxp = 0; base.gold = 0; holdFoe(base, NOW, null); Object.assign(base.foe, { chest: false, elite: false, pack: 0, cid: null, boss: false, rescue: null }); const js = JSON.stringify(base);
  const pay = k => { const s = JSON.parse(js); s.room = { f: 151, k }; const g = s.gold, x = s.hxp; L.killFoe(s, NOW, () => 0.5, []); return [s.gold - g, s.hxp - x]; };
  const [g0, x0] = pay(''), [g1, x1] = pay('drain'); T.ok(near(g1, g0 * 1.3) && near(x1, x0 * 1.3), 'rooms pay 30% more (' + [g0, g1, x0, x1] + ')');
  const s = mk('burn'); let got = 0; for (let i = 0; i < 30; i++) { const ev = []; L.hazardClear(s, NOW, () => 0.05, ev); got = s.bag.filter(x => x.wr).length; } T.ok(got === L.EV_DAY.ward, 'at most ' + L.EV_DAY.ward + ' warded finds a day');
}
{ // long run, no broken numbers, both modes of play
  for (const adv of [true, false]) { const s = party('mage', [COMP.tank, COMP.healer, COMP.rogue, COMP.necro], { floor: 51, lv: 400 }); s.hxp = 0; s.maxFloor = s.maxFloorEver = 90; s.autoAdvance = adv; const ev = run(s, 1500); T.ok(ev.some(e => e.type === 'room') && ev.some(e => e.type === 'roomclear'), 'rooms turn up and end (descend ' + adv + ')'); T.ok(!badNumbers(s).length, 'no broken numbers'); }
}
process.exit(T.done() ? 1 : 0);
