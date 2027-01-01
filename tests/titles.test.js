// node tests/titles.test.js
// v183 Titles (John, 25 Dec 2026): 100 titles plus 10 hidden, one worn at a time for a small bonus.
const { L, COMP, party, badNumbers, suite } = require('./lib');
const T = suite('titles'), near = (a, b) => Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b));
const comps = [COMP.healer, COMP.rogue, COMP.mage, COMP.necro], mk = o => party('tank', comps, Object.assign({ floor: 51, lv: 200 }, o));
const NOON = new Date(2026, 5, 10, 12).getTime(), wear = (s, id) => { s.ttl = { got: { [id]: 1 }, on: id }; return s; };
const vis = L.TITLES.filter(t => !t.hidden), hid = L.TITLES.filter(t => t.hidden);
T.ok(vis.length === 106 && hid.length === 10, '106 titles and 10 hidden');
T.ok(new Set(L.TITLES.map(t => t.id)).size === 116 && new Set(L.TITLES.map(t => t.name.toLowerCase())).size === 116, 'every id and name is unique');
T.ok(L.TITLES.every(t => /^[a-z0-9]{1,8}$/.test(t.id) && (L.TITLE_FX[t.k] || t.k === 'look') && t.t >= 1 && t.t <= 4 && t.n > 0 && (t.hidden || L.TITLE_CATS.some(c => c[0] === t.c))), 'ids fit the server rule; kinds, tiers and goals are real');
T.ok(Object.values(L.TITLE_FX).every(f => f.u === 's' ? f.v[3] <= 3 : f.v.every((v, i) => v <= 0.2 && (!i || v > f.v[i - 1]))), 'bonuses stay small and grow by tier');
{ // goals that name a total match what the game holds
  const n = id => L.TITLE_BY[id].n;
  T.ok(n('cu') === L.CURIOS.length && n('bx3') < L.CREATURES.length && n('rc2') < L.RECIPES.length && n('sc') <= L.SATCHELS.length && n('lo') < L.LORE.length && n('lg') <= Object.keys(L.UNIQ).length && n('d400') <= L.STORY_END && n('wb2') < L.SKILL_FULL && n('pl') <= L.PET_KINDS.length * L.PET_RAR.length && n('np5') <= L.NP_MAX, 'no goal is out of reach');
}
{ // a new hero has none; floors and kills hand them out once
  const s = L.newState(); L.startGame(s, 'multi', 'tank', 'New', 'unsworn');
  T.ok(L.checkTitles(s, NOON).length === 0, 'a new hero starts with no titles (' + Object.keys(s.ttl.got) + ')');
  T.ok(!badNumbers(L.TITLES.map(t => L.titleProg(s, t))).length, 'progress works on a new save');
  s.maxFloorEver = 50; s.stats.kills = 1000; const g = L.checkTitles(s, NOON).map(t => t.id).sort().join();
  T.ok(g === 'd10,d25,d50,k1', 'floor 50 and 1,000 foes give four titles: ' + g); T.ok(!L.checkTitles(s, NOON).length, 'and only once');
  s.maxFloorEver = 1; L.checkTitles(s, NOON); T.ok(s.ttl.got.d50, 'an earned title is never taken back');
}
{ // wearing
  const s = mk(); L.checkTitles(s, NOON);
  T.ok(!L.wearTitle(s, 'np5') && !L.titleOn(s), 'a title you have not earned can not be worn'); T.ok(L.wearTitle(s, 'd50') && L.titleOn(s).id === 'd50', 'an earned one can');
  T.ok(L.wearTitle(s, 'd25') && L.titleVal(s, 'pdps') === 0 && L.titleVal(s, 'php') === 0.02, 'only the worn title counts'); T.ok(L.wearTitle(s, '') && !L.titleOn(s), 'and it comes off');
  s.ttl.on = 'np5'; T.ok(L.titleVal(s, 'pdps') === 0, 'an edited save wearing an unearned title gets nothing');
  s.ttl.on = 'gone'; s.ttl.got.gone = 1; T.ok(!L.titleOn(s), 'an unknown title does nothing');
}
{ // each kind does what its text says, once
  const read = { pdps: s => L.memberDps(s, COMP.rogue, 1e12), php: s => L.maxHpOf(s, COMP.rogue), pheal: s => L.healPerSec(s, COMP.healer), crit: s => L.critChance(s), tap: s => L.clickDamage(s, 1e12), lamp: s => L.lanternTime(s), gold: s => L.goldMult(s), xp: s => L.xpBonus(s).total, away: s => L.offlineGoldPerSec(s) };
  for (const k in L.TITLE_FX) {
    const t = L.TITLES.filter(x => x.k === k).sort((a, b) => b.t - a.t)[0], v = L.TITLE_FX[k].v[t.t - 1]; if (!read[k]) continue;
    const a = read[k](mk()), b = read[k](wear(mk(), t.id)), add = k === 'crit' || k === 'lamp';
    T.ok(near(b, add ? a + v : k === 'xp' ? a + v : a * (1 + v)), `${t.name}: ${L.titleText(t)} (${a} -> ${b})`);
  }
}
{ // guardian damage: hits only guardians
  const hit = (boss, on) => { const s = mk(); if (on) wear(s, 'b4'); s.foe = { hp: 1e12, max: 1e12, atk: 0, name: 'D', sprite: 'rat', boss }; L.damageFoe(s, 1000, 1e12, () => 0.5, [], 'tap'); return 1e12 - s.foe.hp; };
  T.ok(Math.abs(hit(true, true) / hit(true, false) - 1.08) < 1e-3 && near(hit(false, true), hit(false, false)), 'Crownsplitter: +8% to guardians, nothing to other foes');
}
{ // Perks lists it
  const g = L.perkList(wear(mk(), 'k5')).find(x => x.id === 'title'); T.ok(g && g.rows.length === 1 && g.rows[0].v === 0.05, 'Perks shows the worn title'); T.ok(!L.perkList(mk()).some(x => x.id === 'title'), 'and nothing without one');
}
{ // kept through a save, a Rekindle and NP+
  const s = wear(mk({ floor: 120 }), 'd50'); s.hxp = 1e9; T.ok(L.rekindle(s) > 0 && L.titleOn(s).id === 'd50', 'kept through a Rekindle');
  const m = L.migrate(JSON.parse(JSON.stringify(s))); T.ok(L.titleOn(m) && L.titleOn(m).id === 'd50', 'kept through a save');
  T.ok(L.startNP(m, 1, 1e12, true) && L.titleOn(m) && m.ttl.got.d50, 'kept through NP+');
}
{ // hidden titles: the moments they look for
  const kill = (f, mod) => { const s = mk({ floor: f }); s.foe = { hp: 1, max: 1, atk: 0, name: 'G', sprite: 'rat', boss: true }; s.lantern = 0; if (mod) mod(s); L.damageFoe(s, 1e30, 1e12, () => 0.5, [], 'tap'); L.checkTitles(s, NOON); return s.ttl.got; };
  const arm = s => { s.gear.you = { main: 'u1' }; s.bag.push({ uid: 'u1', slot: 'main', rar: 'common', name: 'Stick', ilvl: 1, up: 0 }); };
  const plain = kill(50, arm); T.ok(!plain.x3 && !plain.x4 && !plain.x9, 'an ordinary guardian kill gives none of them');
  T.ok(kill(50, s => { arm(s); s.lantern = L.lanternTime(s) - 0.5; }).x3, 'last second of lantern light'); T.ok(kill(50).x4 && !kill(25).x4, 'no gear on, past floor 25 only');
  T.ok(kill(50, s => { arm(s); for (const id of comps) s.down[id] = 2e12; }).x9, 'last one standing');
  const c = (d, id) => { const s = mk(); L.checkTitles(s, d.getTime()); return !!s.ttl.got[id]; };
  T.ok(c(new Date(2027, 2, 3, 3, 30), 'x2') && !c(new Date(2027, 2, 3, 4, 1), 'x2'), 'small hours'); T.ok(c(new Date(2027, 0, 1, 12), 'x8') && !c(new Date(2027, 0, 2, 12), 'x8'), 'New Year\u2019s Day');
}
{ // Captain of the Company (Kyvia, 30 Dec 2026): companions you have met stay counted after you let them go
  const ten = L.MEMBERS.slice(0, L.LORE_COUNT).map(m => m.id), t = L.TITLE_BY.cm, cut = s => { s.unlocked = ['you']; s.party = ['you', null, null, null, null]; s.gone = {}; s.hires = {}; s.story.seen = {}; if (s.hall) s.hall.bench = []; };
  const s = mk(); cut(s); const base = L.titleProg(s, t); T.ok(base === 0, 'nobody met yet (' + base + ')');
  ten.forEach((id, i) => { s.unlocked = ['you', id]; L.checkTitles(s, NOON); T.ok(L.titleProg(s, t) === i + 1, 'one at a time, ' + id + ' is number ' + (i + 1)); });
  T.ok(s.ttl.got.cm, 'the title comes with the tenth, never having had all ten at once');
  L.checkFeats(s); T.ok(s.feats.hall, 'and so does the Full Roster feat');
  const h = mk(); cut(h); h.unlocked = ['you', 'ashe']; h.hires = { ashe: { rar: 'legendary', kind: 'sign', at: 1, until: 0, m: null } }; L.checkTitles(h, NOON); L.npcRelease(h, 'ashe', 'sent', NOON);
  T.ok(!h.unlocked.includes('ashe') && L.titleProg(h, t) === 1, 'a hired Legendary sent back still counts');
  const v = mk(); cut(v); v.story.seen[L.STORY.find(b => b.join === 'brann').id] = 1; T.ok(L.titleProg(v, t) === 1, 'meeting one in the story counts without hiring');
  T.ok(L.startNP(h, 1, 1e12, true) && L.titleProg(h, t) >= 1 && h.ttl.met.ashe, 'kept through NP+');
}
process.exit(T.done() ? 1 : 0);
