// Shared helpers for the edge-case harness (tests/*.test.js). Plain node, no packages.
const path = require('path');
const L = require(path.join(__dirname, '../lanternhold/core.js'));
// Seeded random numbers so every run fights the same fights.
function rng(seed) { let x = seed >>> 0 || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }
const COMP = {}; // first companion of each class
for (const m of L.MEMBERS) if (!m.uniq && !COMP[m.cls]) COMP[m.cls] = m.id;
const COMP2 = {}; // a second companion of each class (for two of the same class)
for (const m of L.MEMBERS) if (!m.uniq && COMP[m.cls] !== m.id && !COMP2[m.cls]) COMP2[m.cls] = m.id;
// A hero of class `cls` at `floor` with companions `comps` (ids), all at power level `lv`.
function party(cls, comps, { floor = 51, lv = 60 } = {}) {
  const s = L.newState(); L.startGame(s, 'multi', cls, 'Test', 'unsworn');
  s.levels.you = lv; s.maxFloor = s.maxFloorEver = floor; s.floor = floor; s.autoCast = true; s.autoAdvance = false;
  comps.forEach((id, i) => { if (!s.unlocked.includes(id)) s.unlocked.push(id); s.levels[id] = lv; L.seat(s, id, i + 1); });
  for (const id of s.party) if (id) s.hp[id] = L.maxHpOf(s, id);
  return s;
}
// Runs the fight loop for `sec` seconds in `dt` steps. Returns the events.
function run(s, sec, { dt = 0.1, t0 = 1e12, seed = 7 } = {}) {
  const r = rng(seed), ev = []; let now = s.clock || t0;
  for (let t = 0; t < sec; t += dt) { now += dt * 1000; L.tick(s, dt, now, r, ev); }
  return ev;
}
// Every numeric value inside an object, with its path, so a test can look for NaN or Infinity.
function badNumbers(o, p = '', out = [], seen = new Set()) {
  if (o && typeof o === 'object') { if (seen.has(o)) return out; seen.add(o); for (const k in o) badNumbers(o[k], p ? p + '.' + k : k, out, seen); }
  else if (typeof o === 'number' && !isFinite(o) && o !== Infinity) out.push(p + '=' + o);
  else if (typeof o === 'number' && isNaN(o)) out.push(p + '=NaN');
  return out;
}
// Flat {path: value} of a JSON copy, for diffing state before and after an action.
function flat(o, p = '', out = {}) {
  if (o && typeof o === 'object') { const ks = Object.keys(o); if (!ks.length) out[p] = Array.isArray(o) ? '[]' : '{}'; for (const k of ks) flat(o[k], p ? p + '.' + k : k, out); }
  else out[p] = o;
  return out;
}
// Puts a foe in front of the party that will not die during the test.
function holdFoe(s, now, mod) {
  for (let i = 0; i < 50 && !s.foe; i++) { s.foeGap = 0; L.tick(s, 0.001, now - 5000 + i, rng(3 + i), []); if (s.foe && (s.foe.chest || s.foe.lock || s.foe.goblin || s.foe.wounded || s.foe.cage)) s.foe = null; }
  if (mod) mod(s.foe);
  s.foe.hp = s.foe.max = 1e30; s.abil = {}; s.res = {}; s.minions = []; s.fx = {}; return s.foe;
}
const snap = s => flat(JSON.parse(JSON.stringify(s)));
// Collects failures so one run lists every problem instead of stopping at the first.
function suite(name) {
  const fails = [], oks = [];
  return {
    ok(cond, msg) { if (cond) oks.push(msg); else fails.push(msg); return cond; },
    done() {
      console.log(`${name}: ${oks.length} passed, ${fails.length} failed`);
      for (const f of fails) console.log('  FAIL ' + f);
      return fails.length;
    },
  };
}
module.exports = { holdFoe, L, rng, COMP, COMP2, party, run, badNumbers, snap, suite };
