// The game's foeHp for a normal foe on floor f (core.js baseHp x tough x deepHp), for the Golden Loot Goblin's health and
// the assault cap. v146 made floors past 150 much gentler than the old curve (DEEP_STEP_HP 3.6, then x0.952 a floor to
// 400, x1.02 in the Crystal). Kept equal to core.js by infra/test/goblinhp.test.js: change both together.
const M = Math.max, mn = Math.min;
const deep = f => f <= 150 ? 1 : 3.6 * .952 ** (mn(f, 400) - 150) * 1.02 ** M(0, f - 400);
module.exports = f => 10 * (1.22 ** (f - 1) * 1.03 ** M(0, f - 60) * 1.04 ** M(0, f - 140)) ** .4 * 1.0108 ** (M(0, f - 15) + M(0, f - 40)) * deep(f);
