// node tests/pierce.test.js
// Skeletons break Ironclad with their Necromancer's Piercing (Kyvia, Discord 4 Dec 2026: with 90% Piercing her
// Necro still killed Ironclad foes slower than any other mark, because skeletons used no Piercing).
const { L, party, COMP } = require('./lib');
const T = require('./lib').suite('piercing');
const s = party('necro', [COMP.tank, COMP.healer], { floor: 30, lv: 60 });
const now = 1e12;
s.foe = { name: 'Plate', sprite: 'rat', hp: 1e9, max: 1e9, mods: ['iron'], atk: 0, boss: false, chest: false, elite: false, pack: 0 };
const skel = () => L.totalDps(s, now) - s.party.reduce((a, id) => a + (id ? L.memberDps(s, id, now) : 0), 0);
s.minions = [{ dps: 100, hp: 10, max: 10, until: now + 60000, by: 'you' }];
T.ok(L.pierceOf(s, 'you') === 0 && Math.abs(skel() - 100 * L.NP_IRON) < 1e-6, `no Piercing: skeletons deal 10% (${skel().toFixed(1)})`);
// Give the Necro Piercing gear (enchant m, up to the 90% cap).
s.bag.push({ uid: 'pc1', cls: 'necro', slot: 'ring', rar: 'mythic', ilvl: 30, up: 0, t: 0, en: 'm9m9m9m9m9' });
s.gear.you = s.gear.you || {}; s.gear.you.ring = 'pc1';
Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 600); // gear stats are cached for 500 ms
const pc = L.pierceOf(s, 'you');
T.ok(pc >= 0.89, `the Necro has 90% Piercing (${pc})`);
const want = 100 * (L.NP_IRON + (1 - L.NP_IRON) * pc);
T.ok(Math.abs(skel() - want) < 1e-6, `skeletons use the Necro's Piercing: ${skel().toFixed(1)} of 100 (want ${want.toFixed(1)})`);
s.minions[0].by = 'nobody';
T.ok(Math.abs(skel() - 100 * L.NP_IRON) < 1e-6, 'a skeleton with no known owner deals 10% (no crash)');
s.minions[0].by = 'you'; s.foe.mods = [];
T.ok(Math.abs(skel() - 100) < 1e-6, 'no Ironclad: skeletons deal full damage');
process.exit(T.done() ? 1 : 0);
