// node tests/holdprice.test.js
// Hold works (renovations, decorations, Act Two buildings) are kept forever, so they are priced off the best daily
// income of the last week, not today's. A Rekindle drops income to almost nothing, and the next day's price lock
// followed it, so all 8 works cost about a seventh of their price right after one (Chipplin, 2 Dec 2026; John:
// "chip can keep it but lets patch it"). Crates, reforges and other repeat buys still follow today's income.
const { L, party, suite } = require('./lib');
const T = suite('hold works price');
const DAY = 864e5, d0 = Date.UTC(2026, 11, 1, 12);
const s = party('rogue', ['vael'], { floor: 151, lv: 600 });
s.np = 1;
const t = L.npTier(s);
const at = (ms, v) => { s.clock = ms; s.pip = s.pip || { n: 0, spent: 0, opened: 0 }; s.pip.avg = { k: 2, t, v, at: ms, n: 3600e3 }; return L.pipRate(s); };
const HIGH = 1e8, LOW = 1.4e7;
at(d0, HIGH);
T.ok(L.holdRate(s) === HIGH, 'day 1: works priced at today’s income');
const reno1 = L.renoCost(s, 'tower'), crate1 = L.crateCost(s, 'pouch');
// The day after a Rekindle: the steady average has fallen to a seventh.
T.ok(at(d0 + DAY, LOW) === LOW, 'day 2: today’s locked income follows the Rekindle down');
T.ok(L.renoCost(s, 'tower') === reno1, `day 2: a renovation still costs the day-1 price (${L.renoCost(s, 'tower')} vs ${reno1})`);
T.ok(L.holdCost(s, 'forge') === L.emberPrice(18) && L.emberPrice(18) === 180, 'day 2: Act Two buildings cost a flat 180 Embers (v161)');
T.ok(L.crateCost(s, 'pouch') < crate1 / 5, 'day 2: Pip crates still follow today’s income');
// A week later the old best has aged out.
T.ok(at(d0 + 7 * DAY, LOW) === LOW && L.holdRate(s) === LOW, 'day 8: the day-1 best has aged out of the week');
T.ok(s.pip.best.length <= 2 * L.PIP_BEST_DAYS, `history keeps at most ${L.PIP_BEST_DAYS} days (${s.pip.best.length})`);
// A higher day raises the price; a new NP+ tier starts its own history.
at(d0 + 8 * DAY, 3 * LOW); at(d0 + 9 * DAY, LOW);
T.ok(L.holdRate(s) === 3 * LOW, 'the best day of the week sets the price');
s.np = 2; const t2 = L.npTier(s); s.pip.avg = { k: 2, t: t2, v: LOW / 2, at: s.clock, n: 3600e3 }; s.pip.lock = null;
T.ok(L.holdRate(s) === 3 * LOW, 'a new NP+ tier still pays the week’s best from the last tier (NP+ start exploit, 2 Dec)');
T.ok(L.renoCost(s, 'tower') === 240 && L.renoCost(s, 'tower') === reno1, 'a renovation right after an NP+ start costs the same 240 Embers (v161)');
T.ok(L.crateCost(s, 'pouch') === Math.round(Math.max(3600, LOW / 2 * 3600) * 0.5), 'Pip crates still follow the new tier’s income');
const at2 = (ms, v) => { s.clock = ms; s.pip.avg = { k: 2, t: t2, v, at: ms, n: 3600e3 }; s.pip.lock = null; return L.pipRate(s); };
at2(d0 + 10 * DAY, LOW / 2); T.ok(s.pip.best.some(x => x.t === t) && s.pip.best.some(x => x.t === t2), 'history keeps both tiers inside the week');
at2(d0 + 17 * DAY, LOW / 2); T.ok(L.holdRate(s) === LOW / 2 && !s.pip.best.some(x => x.t === t), 'the last tier’s best ages out after a week');
// v186: the Forge store follows the week's best of this tier only (Kyvia, 27 Dec 2026).
{
  const f = party('rogue', ['vael'], { floor: 151, lv: 600 }); f.np = 2; const t2 = L.npTier(f), fine = L.RECIPES.find(x => x.rar === 'fine').id, rare = L.RECIPES.find(x => x.rar === 'rare').id;
  const day = (n, tier, v) => { f.clock = d0 + n * DAY; f.pip = f.pip || { n: 0, spent: 0, opened: 0 }; f.pip.avg = { k: 2, t: tier, v, at: f.clock, n: 3600e3 }; f.pip.lock = null; return L.pipRate(f); };
  day(0, t2, HIGH); const top = L.recipePrice(f, fine);
  T.ok(top === HIGH * 3600 && L.recipePrice(f, rare) === top * 8, 'Forge store: a Fine recipe costs an hour of income, a Rare one eight');
  day(1, t2, LOW); T.ok(L.recipePrice(f, fine) === top && L.satchelPrice(f, 'miner') === top * 4, 'Forge store: a Rekindle does not lower prices');
  f.np = 3; day(2, L.npTier(f), LOW / 100);
  T.ok(L.recipePrice(f, fine) === Math.max(3600, LOW / 100 * 3600), `Forge store: a New Playthrough starts its own prices (${L.recipePrice(f, fine)}, was ${top})`);
  day(3, L.npTier(f), LOW); day(4, L.npTier(f), LOW / 10); T.ok(L.recipePrice(f, fine) === LOW * 3600, 'Forge store: and they follow the best day of the new playthrough');
}
// Old saves and junk.
s.np = 1; s.pip.best = [null, { d: 'x', t, v: NaN }, 5]; s.pip.lock = null; s.pip.avg = { k: 2, t, v: LOW, at: s.clock, n: 3600e3 };
const r = L.holdRate(s);
T.ok(isFinite(r) && r === LOW, `junk history is ignored (${r})`);
delete s.pip.best; T.ok(L.holdRate(s) === L.pipRate(s), 'a save with no history prices at today’s income');
T.ok(isFinite(L.renoCost(s, 'statue')) && L.renoCost(s, 'statue') >= 1, 'renovation cost is a real number');
process.exit(T.done() ? 1 : 0);
