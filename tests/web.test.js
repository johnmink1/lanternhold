// node tests/web.test.js
// v174 Skill Web (John, 9 Dec 2026: "the full tree sort of like path of exile... so they can forge their own path";
// picked "One shared web, class start points"). One web for every class; each class starts on its own spot.
const { L, suite } = require('./lib');
const T = suite('skill web');
const mk = cls => { const s = L.newState(); L.startGame(s, 'multi', cls, 'Test', 'unsworn'); s.kindling = 2000; return s; };
{ // shape
  const seen = { 'w.hub': 1 }, q = ['w.hub'];
  while (q.length) { const u = q.pop(); for (const v of L.WEB_ADJ[u]) if (!seen[v]) { seen[v] = 1; q.push(v); } }
  T.ok(Object.keys(seen).length === L.WEB_LIST.length && L.WEB_LIST.length > 250, 'one connected web of ' + L.WEB_LIST.length + ' nodes');
  T.ok(new Set(L.WEB_LIST.map(k => k.id)).size === L.WEB_LIST.length, 'node ids are unique');
  for (const c of L.HERO_CLASSES) { const s = mk(c); T.ok(L.webOwned(s, L.WEB_START(c)) && L.canLearn(s, L.WEB_START(c)) === 'max', c + ' owns its start for free'); }
  let near = 1e9; for (let i = 0; i < L.WEB_LIST.length; i++) for (let j = i + 1; j < L.WEB_LIST.length; j++) { const a = L.WEB_LIST[i], b = L.WEB_LIST[j]; near = Math.min(near, Math.hypot(a.x - b.x, a.y - b.y)); }
  T.ok(near >= 28, 'nodes never overlap on the map (closest ' + Math.round(near) + ')');
  const abil = L.WEB_LIST.filter(k => k.ab).map(k => k.ab.id); T.ok(new Set(abil).size === abil.length && abil.length === 36, '36 abilities, ids unique');
}
{ // learning walks outward from your start
  const s = mk('mage');
  T.ok(L.canLearn(s, 'w.mage.0.0') === 'ok', 'first skill next to the start is open');
  T.ok(L.canLearn(s, 'w.mage.0.1') === 'locked', 'the next one needs a learned neighbour');
  T.ok(L.canLearn(s, 'w.tank.0.0') === 'locked', 'another class’s ground is not next to you yet');
  const k0 = s.kindling; T.ok(L.learnSkill(s, 'w.mage.0.0') && s.kindling === k0 - 1, 'a rank costs 1');
  const want = L.webPath(s, 'w.mage.0.6'); T.ok(want && want.length === 6 && want[want.length - 1] === 'w.mage.0.6', 'path to the capstone is 6 nodes');
  const pc = L.webPathCost(s, 'w.mage.0.6'); T.ok(pc === 1 + 1 + 2 + 2 + 2 + 3, 'path cost matches the old tree (' + pc + ')');
  T.ok(L.learnPath(s, 'w.mage.0.6') && s.kindling === k0 - 1 - pc, 'Learn path takes every node');
  // walk into the tank's ground through the ring
  const before = L.sk(s, 'hp'); T.ok(L.learnPath(s, 'w.tank.0.2') && L.sk(s, 'hp') > before, 'a mage can walk to the tank’s Bulwark skills and use them');
}
{ // class-only effects
  const n = mk('necro'); for (const k of L.WEB_LIST.filter(k => k.only === 'necro')) { const p = L.webPath(n, k.id); if (p) L.learnPath(n, k.id); }
  T.ok(L.sk(n, 'minion') > 0, 'skeleton nodes work for a Necromancer (' + L.sk(n, 'minion') + ')');
  const m = mk('mage'); for (const k of L.WEB_LIST.filter(k => k.only === 'necro')) { const p = L.webPath(m, k.id); if (p) L.learnPath(m, k.id); }
  T.ok(!(L.sk(m, 'minion') > 0), 'and not for a Mage (' + L.sk(m, 'minion') + ')');
}
{ // keystones and abilities
  const s = mk('rogue');
  T.ok(L.webPath(s, 'w.rogue.0.a2') === null, 'a Rare hero cannot path to a keystone');
  s.heroRar = 'epic'; T.ok(L.learnPath(s, 'w.rogue.0.a2'), 'an Epic hero can');
  L.learnPath(s, 'w.rogue.0.7'); L.learnPath(s, 'w.rogue.1.7'); L.learnPath(s, 'w.mage.0.7');
  const ab = L.specsLearned(s).map(a => a.id); T.ok(ab.length === 3 && ab[2] === L.WEB['w.mage.0.7'].ab.id, 'other classes’ abilities can go on the bar, own class first');
}
{ // old saves move onto the web at the same cost
  const s = mk('mage'), old = {}; let spent = 0;
  for (const br of L.SKILL_TREES.mage) for (const k of br.s) { old[k.id] = k.r; spent += L.skillCost(k) * k.r; }
  for (const k of L.DEEP_BY_CLS.mage) { old[k.id] = 1; spent += k.cost; }
  s.skills = old; s.kindling = 7;
  const r = L.webMigrate(s, 'mage');
  T.ok(r === 0 && s.kindling === 7, 'a full old tree re-places with nothing to refund');
  T.ok(Object.keys(s.skills).every(id => L.WEB[id]) && L.skillSpent(s) === spent, 'same Kindling spent (' + spent + ')');
  T.ok(L.webMigrate(s, 'mage') === -1, 'runs once');
  const t = mk('tank'); t.skills = { 'tank.0.0': 2, 'tank.1.1': 1 }; t.kindling = 0;
  T.ok(L.webMigrate(t, 'tank') === 2 && t.kindling === 2 && t.skills['w.tank.0.0'] && t.skills['w.tank.0.1'] && !t.skills['w.tank.1.3'], 'a broken old pick is refunded, the rest kept');
  const j = JSON.parse(JSON.stringify(Object.assign(mk('healer'), { skills: { 'healer.0.0': 3, 'healer.0.1': 1 }, kindling: 1 })));
  const ld = L.migrate(j); T.ok(ld.skills['w.healer.0.3'] && ld.kindling === 1 && ld.webNote && ld.webNote.r === 0, 'loading an old save moves it');
}
{ // regen still works on the web
  const s = mk('healer'); L.learnPath(s, 'w.healer.0.b1');
  T.ok(L.sk(s, 'hregen') > 0, 'regen path works');
}
process.exit(T.done() ? 1 : 0);
