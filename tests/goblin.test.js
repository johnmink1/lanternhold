// node tests/goblin.test.js
// Loot Goblin keeps its wounds: one that runs off with an item comes back with the share of health it had left,
// so every try counts (John, 1 Dec 2026: "pretty impossible to kill"). The first goblin still starts at full health.
const { L, rng, party, COMP, run } = require('./lib');
const T = require('./lib').suite('loot goblin');
const s = party('tank', [COMP.rogue, COMP.healer], { floor: 30, lv: 35 });
s.bag.push({ uid: 'loot1', cls: 'tank', slot: 'ring', rar: 'rare', ilvl: 10, up: 0, t: 0 });
s.foe = L.goblinFoe(s, false); s.foeGap = 0;
T.ok(s.foe.hp === s.foe.max, 'a new goblin starts at full health');
const ev = run(s, 30, { dt: 0.2 });
const fled = ev.find(e => e.type === 'goblinflee');
T.ok(fled && fled.item && s.goblin, 'idle damage alone does not kill it: it flees with an item');
const left = s.goblin && s.goblin.hp;
T.ok(left > 0 && left < 0.9, `it keeps its wounds (${Math.round(left * 100)}% health left)`);
T.ok(fled && Math.abs(fled.left - left) < 1e-9, 'the flee event carries the health left for the toast');
// Saved and loaded, the wound stays.
const g = JSON.parse(JSON.stringify(s.goblin));
s.floor = s.goblin.floor; const foe = L.goblinFoe(s, true);
T.ok(Math.abs(foe.hp / foe.max - left) < 1e-9, 'it comes back with that share of its new health');
s.foe = foe; s.foeGap = 0; for (const id of s.party) if (id) s.hp[id] = L.maxHpOf(s, id);
const ev2 = run(s, 30, { dt: 0.2, t0: 2e12 });
T.ok(ev2.some(e => e.type === 'goblinkill' && e.item && e.item.uid === 'loot1'), 'the second try kills it and wins the item back');
// A goblin that gets away twice keeps the lower health.
const s2 = party('tank', [COMP.rogue], { floor: 30, lv: 20 });
s2.bag.push({ uid: 'loot2', cls: 'tank', slot: 'ring', rar: 'rare', ilvl: 10, up: 0, t: 0 });
s2.goblin = { item: s2.bag.pop(), floor: 30, at: 0, hp: 0.3 };
s2.foe = L.goblinFoe(s2, true); s2.foe.hp = s2.foe.max * 0.6; s2.foe.flee = 99; L.tick(s2, 0.1, 1e12, rng(1), []);
T.ok(s2.goblin && Math.abs(s2.goblin.hp - 0.3) < 1e-9, 'health left never goes back up');
T.ok(g.hp > 0, 'health left is saved with the goblin');
process.exit(T.done() ? 1 : 0);
