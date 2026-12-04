// node tests/questpack.test.js
// Ambush packs count every monster in them for "defeat N monsters/foes" quests (Kyvia, Discord 4 Dec 2026:
// "Defeat Monsters quests don't tick up when fighting packs of enemies").
const { L, party, COMP, run } = require('./lib');
const T = require('./lib').suite('quest packs');
const s = party('tank', [COMP.rogue, COMP.healer], { floor: 30, lv: 80 });
s.maxFloor = 30;
const mod = Object.keys(L.QDEFS.reduce((o, d) => (d.id.startsWith('mod_') && (o[d.id.slice(4)] = 1), o), {}))[0];
const ids = ['d_kills', 'kill150', 'sweep', 'sneak', 'specials', 'mod_' + mod, 'npmark'];
const fresh = () => { s.daily = { day: L.questDay(), got: 0, q: ids.map(id => ({ id, n: 999, have: 0, a: 21, b: 30 })) }; };
const have = id => s.daily.q.find(q => q.id === id).have;
const npk = (L.NP_MOD_KEYS || [])[0];
const foe = { name: 'Ambush', sprite: 'rat', pack: 3, ambush: 2, sp: { id: 'slam' }, mods: [mod].concat(npk ? [npk] : []), boss: false, chest: false, elite: false, hp: 0, max: 1 };
fresh();
L.qEv(s, 'kill', { foe, f: 28 });
for (const id of ids) { if (id === 'npmark' && !npk) continue; T.ok(have(id) === 3, `${id}: a pack of 3 counts 3 (got ${have(id)})`); }
// A single monster still counts 1.
fresh();
L.qEv(s, 'kill', { foe: Object.assign({}, foe, { pack: 0 }), f: 28 });
for (const id of ids) { if (id === 'npmark' && !npk) continue; T.ok(have(id) === 1, `${id}: a single monster counts 1 (got ${have(id)})`); }
// End to end: a pack killed in a real fight moves the daily "Defeat monsters" quest by its size.
fresh(); run(s, 3, { dt: 0.2, t0: Date.now() });
s.daily.q.forEach(q => { q.have = 0; });
s.foe.pack = 4; s.foe.hp = 1; s.foe.boss = false; s.foe.chest = false;
const ev = run(s, 1, { dt: 0.1, t0: Date.now() + 5000 });
const k = ev.find(e => e.type === 'kill');
T.ok(k && k.foe.pack === 4 && have('d_kills') >= 4, `a real pack kill moves Defeat monsters by 4 (got ${have('d_kills')})`);
process.exit(T.done() ? 1 : 0);
