// node tests/abiltext.test.js
// Ability tooltips say what the fight does (John, 25 Dec 2026: Ember Storm said 4x with the full Ashcombe set on, and hit at 6x).
// Every class is cast for real, plain and with its set, skills and forged powers, and the numbers in the text must match.
const { L, party, COMP, rng, suite } = require('./lib');
const T = suite('abiltext'), SET = {}; L.SETS.forEach(x => { SET[x.cls] = x.id; });
const NOW = 1e12, near = (a, b, d) => Math.abs(a - b) <= (d || 0.06);
function make(cls, set, pows, skills) {
  const s = party(cls, [COMP.tank, COMP.healer, COMP.rogue, COMP.necro].filter(x => x), { floor: 100, lv: 600 }); s.gear = {}; s.bag = []; s.minions = []; s.fx = {}; s.dust = 1e6; s.skills = {}; (skills || []).forEach(k => { s.skills[k] = 1; });
  const g = s.gear.you = {}, add = (o, pos) => { const it = Object.assign({ uid: 'a' + s.bag.length, cls, rar: 'epic', ilvl: 50, up: 0, t: 0, en: '' }, o); s.bag.push(it); g[pos || o.slot] = it.uid; };
  if (set) ['main', 'chest', 'neck'].forEach(slot => add({ slot, rar: 'set', set: SET[cls] }));
  (pows || []).forEach(id => { const r = L.RECIPE_BY[id]; add({ slot: r.slot, ty: r.ty, rar: r.rar, pw: id }, r.slot === 'robe' ? 'chest' : r.slot === 'ring' ? 'ring1' : r.slot); });
  s.res = { you: 100 }; s.foe = { hp: 1e15, max: 1e15, atk: 0, name: 'Dummy', sprite: 'rat', boss: true }; for (const x of s.party) if (x) s.hp[x] = 1;
  return s;
}
const num = (t, re) => { const m = t.match(re); return m ? +m[1] : NaN; };
const secs = s => (s.abil.you.until - NOW) / 1000;
const powSkills = cls => L.WEB_LIST.filter(k => k.cls === cls && ['power', 'dur', 'minion', 'revive'].includes(k.k)).map(k => k.id);
const ways = cls => [['plain', 0, []], ['full class set', 1, []], ['forged powers', 0, L.RECIPES.filter(r => r.cls === cls && !['main', 'robe', 'chest'].includes(r.slot)).filter((r, i, a) => a.findIndex(x => x.slot === r.slot) === i).map(r => r.id)], ['skills', 0, [], powSkills(cls)], ['set and skills', 1, [], powSkills(cls)]];
for (const cls of L.HERO_CLASSES) for (const [name, set, pows, sk] of ways(cls)) {
  const s = make(cls, set, pows, sk), t = L.abilityText(s, 'you'), at = `${cls}, ${name}: ${t}`;
  const dps0 = L.memberDps(s, 'you', NOW), max = L.maxHpOf(s, 'you');
  if (['healer'].includes(cls)) s.party.filter(x => x && x !== 'you').forEach(x => { s.down[x] = 1; });
  const foe0 = s.foe.hp; T.ok(L.castAbility(s, 'you', NOW, []), at + ' casts'); T.ok(near((s.abil.you.readyAt - NOW) / 1000, L.abCd(s, 'you'), 0.01), `${cls}, ${name}: cooldown`);
  if (cls !== 'healer' && cls !== 'rogue') T.ok(near(num(t, /for ([\d.]+)s/), secs(s)), at);
  if (cls === 'mage') T.ok(near(num(t, /deals ([\d.]+)x/), L.memberDps(s, 'you', NOW + 1) / dps0 * (1 + L.powVal(s, 'you', 'ember')) / (1 + L.powVal(s, 'you', 'rally')), 0.06), at);
  if (cls === 'necro') T.ok(num(t, /Raises (\d+)/) === s.minions.length, at);
  if (cls === 'healer') { T.ok(near(Math.min(100, num(t, /for ([\d.]+)%/)), s.hp.you / max * 100, 0.6), at); const up = 4 - Object.keys(s.down).length; T.ok(/every fallen/.test(t) ? up === 4 : /one fallen/.test(t) ? up === 1 : up === num(t, /up to (\d)/), at + ` (${up} lifted)`); }
  if (cls === 'paladin') { T.ok(near(num(t, /for ([\d.]+)%/), s.hp.you / max * 100, 0.6), at); T.ok(near(num(t, /takes ([\d.]+)% less/), s.fx.shield.v * 100, 0.6), at); }
  if (cls === 'ranger') { T.ok(near(num(t, /for ([\d.]+) sec/), 8 * (1 + sk0(s)) * (1 + L.powVal(s, 'you', 'pow'))) && foe0 > s.foe.hp, at); T.ok(near(num(t, /takes ([\d.]+)% more/), s.fx.vuln.v * 100, 0.6), at); }
  if (cls === 'bard') { T.ok(near(num(t, /grows to ([\d.]+) times/), L.songNow(s, 'pdps', NOW + 1) / L.songVal(s, 'pdps'), 0.06), at); T.ok(near(num(t, /heals for ([\d.]+)%/), s.hp.you / max * 100, 0.6), at); }
  if (cls === 'rogue') T.ok(foe0 > s.foe.hp && near(num(t, /for ([\d.]+) sec/), 12 * (1 + sk0(s)) * (1 + L.powVal(s, 'you', 'pow'))), at);
}
function sk0(s) { return L.sk(s, 'power'); }
{ // the report itself, and what goes on top
  T.ok(/deals 6x damage/.test(L.abilityText(make('mage', 1), 'you')) && /deals 4x damage for 6s/.test(L.abilityText(make('mage', 0), 'you')), 'Ember Storm says 6x with three Ashcombe pieces and 4x without');
  T.ok(/deals 5x/.test(L.abilityText(make('mage', 0, ['mage3']), 'you')), 'Eye of the Storm shows as 5x');
  T.ok(/less damage for 16s/.test(L.abilityText(make('tank', 1), 'you')), 'Shield Wall lasts twice as long with its set');
  T.ok(/for 60% damage\.$/.test(L.abilityText(make('rogue', 0, ['rogue3']), 'you')), 'a power that is not a number in the text gets its own sentence');
  const s = make('mage', 0); s.relics = Object.assign({}, s.relics, { hourglass: 5 }); T.ok(/for 9s/.test(L.abilityText(s, 'you')), 'the Cracked Hourglass counts');
  for (const c in L.SPECS) for (const ab of L.SPECS[c]) { T.ok(L.specText(make(c, 0), ab) === ab.desc, ab.name + ' reads as written without bonuses'); if (ab.dur) T.ok(L.specText(s, ab).includes(' ' + Math.round(ab.dur * 15) / 10 + 's'), ab.name + ' counts the Hourglass'); }
}
{ // Shield Wall, with and without Unbreakable
  for (const sk of [[], powSkills('tank')]) { const s = make('tank', 0, [], sk); T.ok(near(num(L.abilityText(s, 'you'), /Takes ([\d.]+)%/), sk.length ? 85 : 70, 0.6), 'Shield Wall blocks ' + (sk.length ? 85 : 70) + '%'); }
}
process.exit(T.done() ? 1 : 0);
