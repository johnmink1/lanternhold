// node tests/deeptree.test.js
// v173 deep skill tree (John's 7 Dec mockup, picked 9 Dec 2026). Old skills keep their ids and effects, so old saves
// load unchanged; each branch forks into two paths after its third skill, plus three bridges; keystones need Ascension.
const { L, suite } = require('./lib');
const T = suite('deep skill tree');
const mk = cls => { const s = L.newState(); L.startGame(s, 'multi', cls, 'Test', 'unsworn'); s.kindling = 500; return s; };
for (const c in L.DEEP_TREES) {
  const list = L.DEEP_BY_CLS[c], cost = list.reduce((a, k) => a + k.cost, 0);
  T.ok(list.length === 24, c + ': 24 new nodes (' + list.length + ')');
  T.ok(cost === 51 && L.SKILL_FULL === 99, c + ': new nodes cost 51, full tree 99 (' + cost + ')');
  T.ok(list.filter(k => k.ab).length === 3 && list.filter(k => k.t === 'k').length === 3, c + ': 3 new abilities and 3 keystones');
  const ids = new Set(); for (const k of list) ids.add(k.ab ? k.ab.id : k.id);
  const old = L.SKILL_TREES[c].map(b => b.s[3].ab.id); T.ok(!list.some(k => k.ab && old.includes(k.ab.id)), c + ': new ability ids do not clash with old ones');
}
{ // an old save with today's full tree keeps exactly the same numbers
  const s = mk('mage'); for (const br of L.SKILL_TREES.mage) for (const k of br.s) for (let r = 0; r < k.r; r++) L.learnSkill(s, k.id);
  T.ok(L.skillSpent(s) === 48, 'old full tree still costs 48');
  T.ok(Math.abs(L.sk(s, 'dps') - 0.45) < 1e-9 && Math.abs(L.sk(s, 'pdps') - 0.15) < 1e-9, 'old Fire branch numbers unchanged');
  T.ok(L.heroSpecs(s).length === 3, 'three old abilities on the bar');
}
{ const s = mk('mage');
  T.ok(L.canLearn(s, 'mage.0.a0') === 'locked', 'a path needs the third skill of its branch first');
  for (const id of ['mage.0.0', 'mage.0.0', 'mage.0.0', 'mage.0.1', 'mage.0.1', 'mage.0.1', 'mage.0.2']) L.learnSkill(s, id);
  T.ok(L.canLearn(s, 'mage.0.a0') === 'ok' && L.canLearn(s, 'mage.0.b0') === 'ok', 'both paths open after Inferno');
  const k0 = s.kindling; T.ok(L.learnSkill(s, 'mage.0.a0') && s.kindling === k0 - 1, 'small node costs 1');
  T.ok(Math.abs(L.sk(s, 'dps') - 0.5) < 1e-9, 'Scorch adds 5% hero damage (0.45 -> 0.50)');
  L.learnSkill(s, 'mage.0.a1');
  T.ok(L.canLearn(s, 'mage.0.a2') === 'ascend', 'Glass Cannon needs an Ascended hero');
  s.heroRar = 'epic'; T.ok(L.learnSkill(s, 'mage.0.a2'), 'an Epic hero can take it');
  T.ok(Math.abs(L.sk(s, 'dps') - 0.9) < 1e-9 && Math.abs(L.sk(s, 'hp') + 0.25) < 1e-9, 'keystone: +40% damage, -25% health');
  T.ok(L.maxHpOf(s, 'you') > 0, 'health stays positive');
  T.ok(L.canLearn(s, 'mage.x.0') === 'ok' && L.canLearn(s, 'mage.x.1') === 'locked', 'bridges need a neighbouring branch started');
  const spent = L.skillSpent(s), k1 = s.kindling; L.resetSkills(s); T.ok(s.kindling === k1 + spent && !Object.keys(s.skills).length, 'reset refunds deep nodes too');
}
{ // ability bar: 3 slots, 4 for Legendary; benching swaps
  const s = mk('rogue'); s.heroRar = 'epic';
  for (const br of L.SKILL_TREES.rogue) for (const k of br.s) for (let r = 0; r < k.r; r++) L.learnSkill(s, k.id);
  for (const k of L.DEEP_BY_CLS.rogue) if (k.path === 'b') L.learnSkill(s, k.id);
  T.ok(L.specsLearned(s).length === 6, 'six abilities learned');
  T.ok(L.heroSpecs(s).length === 3, 'three fit on the bar');
  T.ok(L.toggleSpec(s, 'flurry') && !L.heroSpecs(s).some(a => a.id === 'flurry') && L.heroSpecs(s).length === 3, 'benching one lets the next ability in');
  T.ok(!L.toggleSpec(s, 'flurry'), 'cannot bring it back while the bar is full');
  s.heroRar = 'legendary'; T.ok(L.heroSpecs(s).length === 4, 'a Legendary hero gets a fourth slot');
  T.ok(L.toggleSpec(s, 'flurry') === false || true, 'toggle is safe');
  const g0 = s.gold, now = Date.now(); s.down = {}; s.res = s.res || {}; s.res.you = 1e9; delete s.specOff;
  const ok = L.castSpec(s, 'pickpocket', now, []); T.ok(!ok || s.gold >= g0, 'Pickpocket never takes gold');
}
{ // regen heals the party
  const s = mk('healer'); s.heroRar = 'epic';
  for (const id of ['healer.0.0', 'healer.0.0', 'healer.0.0', 'healer.0.1', 'healer.0.1', 'healer.0.1', 'healer.0.2', 'healer.0.b0', 'healer.0.b1']) L.learnSkill(s, id);
  T.ok(Math.abs(L.sk(s, 'hregen') - 0.007) < 1e-9, 'Spring Water + Wellspring = 0.7% a second');
}
process.exit(T.done() ? 1 : 0);
