// node tests/embers.test.js
// v161 (John, 2 Dec 2026, picked "10 Embers per hour"): Hold works and Pip's Gilded Casket cost a flat number of Embers to
// spend. Every Ember earned also lands in s.emberSpend; spending never lowers the Ember power bonus (s.embers). Embers
// to spend are kept through New Playthroughs; finishing the three daily quests adds 10 a day. Before, these were priced
// in hours of income, and a Rekindle (v158) or an NP+ start (v159) made them cheap.
const { L, party, suite, rng } = require('./lib');
const T = suite('embers to spend');
L.setEarly(true);
const fresh = () => { const s = party('rogue', ['vael'], { floor: 160, lv: 300 }); s.np = 1; s.gold = 0; s.embers = 0; s.emberSpend = 0; s.emberSpent = 0; return s; };

// Prices: 10 Embers per hour of the old price; all 13 works 3,840; the Casket 120; Pouch and Coffer stay gold.
const works = L.RENOS.concat(L.DECOS);
const s0 = fresh();
const total = works.reduce((a, x) => a + L.renoCost(s0, x.id), 0) + L.HOLD_BUILD.reduce((a, x) => a + L.holdCost(s0, x.id), 0);
T.ok(total === 3840, `all 13 works cost 3,840 Embers (${total})`);
T.ok(L.renoCost(s0, 'moth') === 60 && L.renoCost(s0, 'garden') === 720 && L.holdCost(s0, 'barracks') === 120 && L.holdCost(s0, 'maproom') === 360, 'single prices match the table');
T.ok(L.crateCost(s0, 'casket') === 120 && L.crateEmbers('casket'), 'the Gilded Casket costs 120 Embers');
T.ok(!L.crateEmbers('pouch') && !L.crateEmbers('coffer') && L.crateCost(s0, 'pouch') === L.priceH(s0, 0.5), 'the Pouch and Coffer still cost gold');

// Rekindle adds to both counts; spending lowers only Embers to spend.
const s = fresh(); s.maxFloor = 150; s.levels.you = 300; s.hxp = 1e12;
const e = L.rekindle(s);
T.ok(e > 0 && s.embers === e && s.emberSpend === e, `a Rekindle adds ${e} to the bonus and to spend`);
s.emberSpend = 1000; s.embers = 500; s.gold = 5e20;
const p0 = L.renoCost(s, 'tower');
T.ok(L.buildReno(s, 'tower') === p0 && s.emberSpend === 1000 - p0 && s.emberSpent === p0, 'a renovation takes Embers to spend and counts them as spent');
T.ok(s.embers === 500 && s.gold === 5e20, 'the Ember bonus and gold are untouched');
T.ok(L.buildReno(s, 'tower') === false && s.emberSpend === 1000 - p0, 'the same renovation cannot be bought twice');
s.emberSpend = 100;
T.ok(L.buildReno(s, 'garden') === false && !(s.reno && s.reno.garden) && s.emberSpend === 100, 'not enough Embers: nothing bought, nothing taken');
s.emberSpend = 200;
T.ok(L.buildHold(s, 'barracks') === 120 && s.emberSpend === 80 && L.holdHas(s, 'barracks'), 'an Act Two building takes 120 Embers');
T.ok(L.buildHold(s, 'forge') === false && s.emberSpend === 80, 'a building you cannot afford is refused');

// Price does not move with income: before and after a Rekindle, and right after an NP+ start.
const s2 = fresh(); s2.pip = { n: 0, spent: 0, opened: 0, avg: { k: 2, t: L.npTier(s2), v: 1e12, at: Date.now(), n: 3600e3 } };
const before = L.renoCost(s2, 'bath'); s2.pip.avg.v = 1; s2.pip.lock = null;
T.ok(L.renoCost(s2, 'bath') === before && before === 360, 'renovation price is the same at any income');

// Pip: the Casket takes Embers, the Coffer gold.
const s3 = fresh(); s3.emberSpend = 130; s3.gold = 1e15; const g0 = s3.gold;
const r1 = L.openCrate(s3, 'casket', rng(4));
T.ok(r1 && r1.em && r1.cost === 120 && s3.emberSpend === 10 && s3.emberSpent === 120 && s3.gold === g0, 'a Gilded Casket takes 120 Embers and no gold');
T.ok(L.openCrate(s3, 'casket', rng(5)) === null && s3.emberSpend === 10, 'a Casket you cannot afford is refused');
const r2 = L.openCrate(s3, 'coffer', rng(6));
T.ok(r2 && !r2.em && s3.gold < g0 && s3.emberSpend === 10, 'a Coffer still takes gold');

// Old saves start with their current Embers to spend; v161 saves keep theirs.
const old = JSON.parse(JSON.stringify(fresh())); delete old.emberSpend; delete old.emberSpent; old.embers = 734.6;
const m1 = L.migrate(old);
T.ok(m1.emberSpend === 734 && m1.emberSpent === 0, `an old save starts with its Embers to spend (${m1.emberSpend})`);
const keep = JSON.parse(JSON.stringify(fresh())); keep.embers = 900; keep.emberSpend = 12; keep.emberSpent = 3000;
const m2 = L.migrate(keep);
T.ok(m2.emberSpend === 12 && m2.emberSpent === 3000, 'a v161 save keeps its own count (no second grant)');

// New Playthrough: the bonus resets, Embers to spend and spent are kept.
const s4 = fresh(); s4.embers = 800; s4.emberSpend = 450; s4.emberSpent = 900; s4.reno = { tower: 1 };
T.ok(L.startNP(s4, 2, Date.now(), true) !== false && s4.np === 2, 'NP+2 starts');
T.ok(s4.embers === 0 && s4.emberSpend === 450 && s4.emberSpent === 900 && s4.reno.tower, 'NP+ resets the bonus but keeps Embers to spend, spent and works');

// Daily quests: +10 to spend once a day when all three are done; never added to the bonus.
const s5 = fresh(); s5.embers = 40; s5.emberSpend = 5; L.questState(s5);
const q = s5.daily.q;
T.ok(Array.isArray(q) && q.length === 3, 'three daily quests');
q[0].have = q[0].n; q[1].have = q[1].n;
T.ok(L.questEmbers(s5) === 0 && s5.emberSpend === 5, 'two of three done: nothing yet');
q[2].have = q[2].n;
T.ok(L.questEmbers(s5) === L.QUEST_EMBERS && s5.emberSpend === 5 + L.QUEST_EMBERS && s5.embers === 40, 'all three done: +10 to spend, bonus unchanged');
T.ok(L.questEmbers(s5) === 0 && s5.emberSpend === 15, 'only once a day');
const s6 = fresh(); L.questState(s6); for (const x of s6.daily.q) x.have = x.n; L.tick(s6, 0.1, Date.now(), rng(1), []);
T.ok(s6.emberSpend === L.QUEST_EMBERS, 'the game loop pays it without a tap (signed-out players too)');

// Junk values never buy anything.
for (const bad of [NaN, -50, undefined, Infinity * 0]) { const z = fresh(); z.emberSpend = bad; T.ok(L.emberLeft(z) === 0 && L.buildReno(z, 'moth') === false, 'junk Embers to spend (' + bad + ') buys nothing'); }
T.ok(!L.canSpendEmbers(fresh(), 0) && !L.canSpendEmbers(fresh(), NaN), 'zero or NaN prices are refused');
process.exit(T.done() ? 1 : 0);
