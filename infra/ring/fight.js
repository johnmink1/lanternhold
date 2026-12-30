// The Ember Ring's rules (v185 PvP overhaul, John, 26 Dec 2026): Ring gear, the fight engine, NPC opponents and odds.
// Pure functions, no storage: infra/ring/index.js runs them, the wiki reads the tables, tests and sims use them directly.
//
// What decides a fight: each fighter's class, their four pieces of Ring gear, the hero's Ring skills, where the three
// stand and their battle orders. Dungeon power, dungeon gear, tonics and Sigils never count.

// ---- Ring gear ----
// Every fighter wears arms, a helm, mail and a charm. A piece belongs to one of nine families; `fx` is what
// one matching step gives. Two and four pieces of a family count for more (STEP).
// shop: sold for Laurels. The other families only come from blueprints. Tuned in the sim: see docs/HANDOFF.md, v185.
const SLOT = ['Arms', 'Helm', 'Mail', 'Charm'];
const FAM = {
  bulwark: { n: 'Bulwark', t: 'Take less damage', shop: 1, fx: { armor: .047 } },
  keen: { n: 'Keen Eye', t: 'More critical hits', shop: 1, fx: { crit: .11 } },
  blood: { n: 'Bloodbound', t: 'Heal from the damage you deal', shop: 1, fx: { leech: .057 } },
  stone: { n: 'Stoneveil', t: 'Start each fight with a shield', shop: 1, fx: { open: .071 } },
  sunder: { n: 'Sunder', t: 'Cut through armor and hit harder', shop: 1, fx: { pen: .11 } },
  thorn: { n: 'Thornguard', t: 'Return part of every blow', fx: { reflect: .034, hp: .0085 } },
  wind: { n: 'Windstep', t: 'Dodge more blows', fx: { dodge: .037 } },
  grave: { n: 'Gravebite', t: 'Hits bleed, and the foe heals less', fx: { bleed: .046, wound: .08 } },
  ember: { n: 'Emberheart', t: 'Abilities hit and heal harder', fx: { power: .085, at: .007 } },
};
const STEP = [0, 1, 2.5, 3.5, 6];
// Forged pieces are stronger (John's pick, 26 Dec 2026): their family effect counts more, and each adds health and attack.
const FORGED = { fx: 1.12, st: .004 };
const UPMAX = 5, UPST = .0015; // each upgrade: +0.15% health and attack
// Signature pieces: one per fighter, blueprint only, always forged. They fill a slot but belong to no family.
const SIG = {
  dawnbell: { n: 'Dawnbell', slot: 3, t: 'The first blow that lands hits 25% harder and stuns.', fx: { bell: 1 } },
  quickglass: { n: 'Quickglass', slot: 3, t: 'Abilities are ready two turns sooner.', fx: { quick: 2 } },
  lastlight: { n: 'Lastlight Helm', slot: 1, t: 'Survives one killing blow with 8% health.', fx: { undying: .08 } },
  oathplate: { n: 'Oathkeeper Plate', slot: 2, t: 'Can’t be stunned or weakened, and takes 4% less damage.', fx: { calm: 1, armor: .04 } },
  headsman: { n: 'Headsman’s Edge', slot: 0, t: '+60% damage to foes under 30% health.', fx: { execute: .6 } },
  avenger: { n: 'Avenger’s Brand', slot: 0, t: '+20% damage for each fallen teammate.', fx: { avenge: .2 } },
};
// A piece of gear: [uid, family or signature, slot, upgrades, forged].
const isSig = f => !!SIG[f];
const okGear = g => Array.isArray(g) && (FAM[g[1]] ? g[2] >= 0 && g[2] < 4 : SIG[g[1]] && SIG[g[1]].slot === g[2]);
const DODGE_CAP = .3, ARMOR_CAP = .6;
// Everything four pieces give together: { armor: .1, ... } plus hp and at as shares.
function gearFx(gs) {
  const o = {}, cnt = {}, add = (k, v) => { o[k] = (o[k] || 0) + v; };
  let sig = false;
  for (const g of gs || []) {
    if (!okGear(g)) continue;
    const st = UPST * Math.min(UPMAX, g[3] || 0) + (g[4] ? FORGED.st : 0); add('hp', st); add('at', st);
    if (isSig(g[1])) { if (!sig) for (const k in SIG[g[1]].fx) add(k, SIG[g[1]].fx[k]); sig = true; continue; }
    const c = cnt[g[1]] = cnt[g[1]] || { n: 0, w: 0 }; c.n++; c.w += g[4] ? FORGED.fx : 1;
  }
  for (const f in cnt) { const c = cnt[f], v = STEP[c.n] * c.w / c.n; for (const k in FAM[f].fx) add(k, FAM[f].fx[k] * v); }
  return o;
}

// ---- classes ----
// v151 (John, 1 Dec 2026: tone Rogue down): attack 205 -> 185 and crits x1.8 -> x1.65. Sim, kit rank 5, equal builds:
// Rogue's average win rate 73% -> 56% with only its free ability and 67% -> 51% over all loadouts; Necromancer vs Rogue 29% -> 57%.
const ROGUE_CRIT = 1.65;
// Each class's nature, always on. Same keys as the passives below.
const NATURE = { tank: { armor: .1 }, healer: { regen: .01, armor: .06 }, rogue: { crit: .08 }, mage: { power: .1 }, necro: { leech: .12 }, paladin: { armor: .05, regen: .005 }, ranger: { pen: .1 }, bard: { power: .05, regen: .005 } };

// ---- Ring skills, bought with Laurels ----
// k: 'a' ability (takes the hero's turn, has a cooldown in own turns) or 'p' passive. v: value at ranks 1-3.
// Ability fx: hit (damage x v), pierce (never misses, ignores armor), stun (hit x v, foe loses a turn),
// heal (v of max health, used below 70%), shield (absorbs v of max health), dot (v x attack on each of the foe's
// next 3 turns), drain (hit x v, heals what it deals), weaken (foe deals v less for 3 turns), ward (take v less
// from the next 3 hits), evade (dodge the next v attacks).
// Passive fx: armor (take less), reflect (return a share of damage taken), regen (heal v of max health each turn),
// crit (+crit chance), dodge (+chance foes miss), power (abilities hit and heal harder), leech (heal a share of
// damage dealt), undying (once per duel, survive a killing blow with v of max health), execute (+v damage to
// foes under 30% health).
// The first ability of each class is free at rank 1.
const SK = [
  ['bash', 'tank', 'a', 'Shield Bash', 'stun', [.8, 1, 1.2], 6],
  ['bulwark', 'tank', 'a', 'Bulwark', 'shield', [.12, .16, .2], 6],
  ['rally', 'tank', 'a', 'Rallying Roar', 'weaken', [.25, .3, .35], 6],
  ['ironhide', 'tank', 'p', 'Iron Hide', 'armor', [.06, .09, .12]],
  ['spikes', 'tank', 'p', 'Spiked Plate', 'reflect', [.1, .15, .2]],
  ['laststand', 'tank', 'p', 'Last Stand', 'undying', [.08, .12, .16]],
  ['mend', 'healer', 'a', 'Mend', 'heal', [.2, .22, .24], 5],
  ['smite', 'healer', 'a', 'Smite', 'pierce', [1.6, 1.9, 2.2], 4],
  ['holyward', 'healer', 'a', 'Holy Ward', 'ward', [.3, .4, .5], 7],
  ['renewal', 'healer', 'p', 'Renewal', 'regen', [.006, .009, .012]],
  ['zeal', 'healer', 'p', 'Zeal', 'power', [.08, .12, .16]],
  ['sanctity', 'healer', 'p', 'Sanctity', 'armor', [.04, .06, .08]],
  ['backstab', 'rogue', 'a', 'Backstab', 'hit', [1.6, 1.9, 2.2], 4],
  ['poison', 'rogue', 'a', 'Poisoned Blade', 'dot', [.4, .5, .6], 5],
  ['smoke', 'rogue', 'a', 'Smoke Bomb', 'evade', [1, 1, 2], 8],
  ['precision', 'rogue', 'p', 'Precision', 'crit', [.06, .1, .14]],
  ['shadowstep', 'rogue', 'p', 'Shadowstep', 'dodge', [.04, .06, .08]],
  ['finisher', 'rogue', 'p', 'Finisher', 'execute', [.25, .4, .55]],
  ['fireball', 'mage', 'a', 'Fireball', 'hit', [1.7, 2, 2.3], 4],
  ['frostnova', 'mage', 'a', 'Frost Nova', 'stun', [.9, 1.1, 1.3], 6],
  ['barrier', 'mage', 'a', 'Arcane Barrier', 'shield', [.12, .16, .2], 6],
  ['spellweave', 'mage', 'p', 'Spellweave', 'power', [.1, .15, .2]],
  ['overload', 'mage', 'p', 'Overload', 'crit', [.05, .08, .11]],
  ['blink', 'mage', 'p', 'Blink', 'dodge', [.04, .06, .08]],
  ['drain', 'necro', 'a', 'Life Drain', 'drain', [1, 1.2, 1.4], 4],
  ['frailty', 'necro', 'a', 'Curse of Frailty', 'weaken', [.25, .3, .35], 6],
  ['plague', 'necro', 'a', 'Plague', 'dot', [.35, .45, .55], 5],
  ['siphon', 'necro', 'p', 'Soul Siphon', 'leech', [.08, .12, .16]],
  ['bonearmor', 'necro', 'p', 'Bone Armor', 'armor', [.06, .09, .12]],
  ['unholy', 'necro', 'p', 'Unholy Will', 'undying', [.08, .12, .16]],
  ['judgment', 'paladin', 'a', 'Judgment', 'stun', [.8, 1, 1.2], 6],
  ['oath', 'paladin', 'a', 'Oath of Dawn', 'heal', [.18, .2, .22], 5],
  ['aegis', 'paladin', 'a', 'Aegis', 'ward', [.3, .4, .5], 7],
  ['devotion', 'paladin', 'p', 'Devotion', 'regen', [.005, .008, .011]],
  ['blessedplate', 'paladin', 'p', 'Blessed Plate', 'armor', [.05, .08, .11]],
  ['vow', 'paladin', 'p', 'Unbroken Vow', 'undying', [.08, .12, .16]],
  // v199 Ranger and Bard. Only effect kinds the game already draws, so an open tab on an older version can still show the fight.
  ['aimedshot', 'ranger', 'a', 'Aimed Shot', 'pierce', [1.5, 1.9, 2.3], 4],
  ['snaretrap', 'ranger', 'a', 'Snare', 'weaken', [.25, .3, .35], 6],
  ['barbed', 'ranger', 'a', 'Barbed Arrows', 'dot', [.35, .45, .55], 5],
  ['hawkeye', 'ranger', 'p', 'Hawkeye', 'crit', [.05, .08, .11]],
  ['lightfoot', 'ranger', 'p', 'Light Feet', 'dodge', [.04, .06, .08]],
  ['lastarrow', 'ranger', 'p', 'Last Arrow', 'execute', [.25, .4, .55]],
  ['discord', 'bard', 'a', 'Sour Chord', 'stun', [.7, 1, 1.3], 6],
  ['ballad', 'bard', 'a', 'Ballad', 'heal', [.2, .23, .26], 5],
  ['mockery', 'bard', 'a', 'Mocking Verse', 'weaken', [.25, .3, .35], 6],
  ['resonance', 'bard', 'p', 'Resonance', 'power', [.1, .15, .2]],
  ['refrain', 'bard', 'p', 'Refrain', 'regen', [.005, .008, .011]],
  ['encore', 'bard', 'p', 'Encore', 'undying', [.08, .12, .16]],
].map(([id, c, k, n, fx, v, cd]) => ({ id, c, k, n, fx, v, cd }));
const SKB = Object.fromEntries(SK.map(s => [s.id, s]));
const FREE = { tank: 'bash', healer: 'mend', rogue: 'backstab', mage: 'fireball', necro: 'drain', paladin: 'judgment', ranger: 'aimedshot', bard: 'discord' };
const SKCOST = [150, 300, 600]; // Laurels for rank 1, 2, 3
const LO_A = 2, LO_P = 2;
const PEN_DMG = .35; // Sunder: armor cut also adds this share as plain damage, so it helps against anyone

// ---- fighters ----
// Each class's Ring base [health, attack], tuned in the sim so every class wins about half its duels with equal gear.
const RBASE = { tank: [1500, 120], healer: [1275, 145], rogue: [1005, 190], mage: [975, 190], necro: [1145, 150], paladin: [1240, 155], ranger: [1100, 168], bard: [1235, 164] };
const CLS = Object.keys(RBASE);
// NPC teams keep to the first six classes (v199), so the week's Gauntlet and the daily teams stay the same for everybody.
const NPC_CLS = CLS.slice(0, 6);
const TPOS = [.6, .25, .15]; // share of blows aimed at Front, Middle, Back
// Battle orders, for team battles.
const ORDER = {
  std: { n: 'Hold the line', t: 'Fights whoever stands in front.' },
  weak: { n: 'Finish the weak', t: 'Goes for the foe closest to falling.' },
  healer: { n: 'Hunt their healer', t: 'Goes for a Healer, Paladin or Bard first.' },
  guard: { n: 'Guard the others', t: 'Steps in front of a third of the blows aimed at teammates.' },
};
const GUARD = .33;
// Skills a hero owns ({id: rank}), with the class's free ability.
function owned(x) {
  const o = {};
  for (const [id, r] of Object.entries(x.sk || {})) if (SKB[id] && r >= 1) o[id] = Math.min(3, r | 0);
  if (FREE[x.c] && !o[FREE[x.c]]) o[FREE[x.c]] = 1;
  return o;
}
// The loadout as it will fight: only owned skills of the hero's current class, at most 2 + 2.
function loadout(x) {
  const o = owned(x), lo = x.lo || {};
  const pick = (ids, k, n) => (ids || []).filter((id, i, a) => o[id] && SKB[id].c === x.c && SKB[id].k === k && a.indexOf(id) === i).slice(0, n);
  let a = pick(lo.a, 'a', LO_A);
  if (!x.lo) a = [FREE[x.c]].filter(Boolean);
  return { a, p: pick(lo.p, 'p', LO_P) };
}
// A fighter as given to the engine: { c, g: pieces, sk, lo, o: battle order, m: NPC strength }.
function stats(x) {
  const b = RBASE[x.c] || RBASE.necro, g = gearFx(x.g), m = x.m || 1;
  return { hp: Math.round(b[0] * (1 + (g.hp || 0)) * m), at: Math.round(b[1] * (1 + (g.at || 0)) * m), c: x.c };
}
function fighter(x) {
  const f = stats(x), o = owned(x), lo = loadout(x), P = f.P = Object.assign({}, NATURE[x.c]), g = gearFx(x.g);
  for (const id of lo.p) { const s = SKB[id]; P[s.fx] = (P[s.fx] || 0) + s.v[o[id] - 1]; }
  for (const k in g) if (k !== 'hp' && k !== 'at') P[k] = (P[k] || 0) + g[k];
  if (P.dodge > DODGE_CAP) P.dodge = DODGE_CAP;
  if (P.armor > ARMOR_CAP) P.armor = ARMOR_CAP;
  f.ab = lo.a.map(id => ({ s: SKB[id], v: SKB[id].v[o[id] - 1], cd: 0 }));
  return Object.assign(f, { h: f.hp, sh: f.hp * (P.open || 0), dot: [], weak: 0, wv: 0, ward: 0, wdv: 0, ev: 0, stun: false, und: P.undying || 0, wnd: 0, bell: P.bell || 0, o: ORDER[x.o] ? x.o : 'std' });
}

// ---- the fight ----
// One engine for duels (one a side) and team battles (three a side). Sides take turns; on a side's turn its next
// standing fighter (Front, Middle, Back, round and round) acts. `long`: after that many turns every blow hits harder.
// Log entries: [side, slot, target side, target slot, damage, flag, heal, tag, ...health of everyone].
// Flags: 0 hit, 1 crit, 2 miss, 3 stunned (loses the turn), 4 poison, plague or bleeding, 5 survives a killing blow.
// tally: per side, what gear, skills and nature did { blocked, shield, returned, healed, bled, dodged, crits }.
function battle(A, B, rnd, team) {
  const T = [A.map(x => fighter(x)), B.map(x => fighter(x))], long = team ? 40 : 50, max = team ? 120 : 100;
  const log = [], first = rnd() < .5 ? 0 : 1, nx = [0, 0], tally = [0, 1].map(() => ({ blocked: 0, shield: 0, returned: 0, healed: 0, bled: 0, dodged: 0, crits: 0 }));
  const P = (x, k) => x.P[k] || 0, up = x => x.h > 0;
  const push = (sd, i, ts, ti, d, fl, hl, tag) => { const e = [sd, i, ts, ti, Math.round(d), fl, Math.round(hl), tag || '']; for (const s of T) for (const x of s) e.push(Math.max(0, Math.round(x.h))); log.push(e); };
  // Gravebite wounds make every heal smaller.
  const heal = (x, v) => { const h = Math.max(0, Math.min(x.hp - x.h, v * (1 - Math.min(.8, x.wnd)))); x.h += h; return h; };
  const alive = sd => { const o = []; T[sd].forEach((x, i) => { if (up(x)) o.push(i); }); return o; };
  const weakest = (sd, l) => l.reduce((a, i) => T[sd][i].h / T[sd][i].hp < T[sd][a].h / T[sd][a].hp ? i : a, l[0]);
  function aim(a, sd) {
    const live = alive(sd); if (!live.length) return -1;
    let j = -1;
    // rogues slip past the front line to the weakest foe
    if (a.o === 'healer') j = [live.find(i => T[sd][i].c === 'healer'), live.find(i => T[sd][i].c === 'paladin'), live.find(i => T[sd][i].c === 'bard')].find(i => i != null) ?? -1;
    if (j < 0 && (a.c === 'rogue' || a.o === 'weak')) j = weakest(sd, live);
    if (j < 0) { let r = rnd() * live.reduce((t, i) => t + TPOS[i], 0); j = live[live.length - 1]; for (const i of live) { r -= TPOS[i]; if (r <= 0) { j = i; break; } } }
    const g = live.find(i => i !== j && T[sd][i].o === 'guard');
    return g != null && T[sd][j].o !== 'guard' && rnd() < GUARD ? g : j;
  }
  // Damage from a to d. Returns [damage, flag].
  function strike(sd, a, d, mult, o, t) {
    const me = tally[sd], them = tally[1 - sd];
    if (d.ev > 0) { d.ev--; them.dodged++; return [0, 2]; }
    if (!o.sure && rnd() < .08 + P(d, 'dodge')) { them.dodged++; return [0, 2]; }
    const cr = rnd() < .1 + P(a, 'crit');
    let x = a.at * (.75 + .5 * rnd()) * mult * (cr ? (a.c === 'rogue' ? ROGUE_CRIT : 1.5) : 1) * (1 + P(a, 'pen') * PEN_DMG);
    if (a.bell) x *= 1.25;
    if (P(a, 'avenge')) x *= 1 + P(a, 'avenge') * T[sd].filter(m => !up(m)).length;
    if (a.weak > 0) x *= 1 - a.wv;
    if (d.h < d.hp * .3) x *= 1 + P(a, 'execute');
    if (o.ab) x *= 1 + P(a, 'power');
    if (t >= long) x *= 1.5; // a long fight: the crowd wants blood
    const full = x;
    if (!o.pierce) x *= 1 - Math.max(0, P(d, 'armor') - P(a, 'pen'));
    if (d.ward > 0) { x *= 1 - d.wdv; d.ward--; }
    them.blocked += full - x; if (cr) me.crits++;
    if (P(a, 'bleed')) d.dot.push({ v: x * P(a, 'bleed') / 3, n: 3 });
    if (P(a, 'wound')) d.wnd = P(a, 'wound');
    const ab = Math.min(d.sh, x); d.sh -= ab; them.shield += ab;
    d.h -= x - ab;
    if (P(d, 'reflect')) { a.h -= x * P(d, 'reflect'); them.returned += x * P(d, 'reflect'); }
    if (a.bell && !P(d, 'calm')) d.stun = true;
    a.bell = 0;
    return [x, cr ? 1 : 0];
  }
  const fell = x => { if (x.h > 0) return false; if (x.und) { x.h = x.hp * x.und; x.und = 0; return 'und'; } return true; };
  for (let t = 0; t < max && alive(0).length && alive(1).length; t++) {
    const sd = (t + first) % 2, os = 1 - sd, n = T[sd].length;
    let i = -1; for (let k = 0; k < n; k++) { const j = (nx[sd] + k) % n; if (up(T[sd][j])) { i = j; break; } }
    nx[sd] = (i + 1) % n;
    const a = T[sd][i];
    // poison, plague and bleeding tick at the start of the victim's turn
    if (a.dot.length) {
      let x = 0; for (const p of a.dot) { x += p.v; p.n--; } a.dot = a.dot.filter(p => p.n > 0);
      a.h -= x; tally[os].bled += x; const u = fell(a); push(os, -1, sd, i, x, 4, 0, 'dot');
      if (u === 'und') push(sd, i, sd, i, 0, 5, 0, 'und'); else if (u) continue;
    }
    if (a.stun) { a.stun = false; push(sd, i, sd, i, 0, 3, 0, 'stun'); continue; }
    for (const b of a.ab) if (b.cd > 0) b.cd--;
    if (a.weak > 0) a.weak--;
    const ti = aim(a, os), d = T[os][ti];
    // the weakest standing teammate, for heals
    const low = T[sd][weakest(sd, alive(sd))];
    // the first ready ability in the player's order that makes sense right now
    const b = a.ab.find(b => b.cd <= 0 && (b.s.fx === 'heal' ? low.h < low.hp * .7 : b.s.fx === 'shield' ? a.sh <= 0 : b.s.fx === 'ward' ? a.ward <= 0 : b.s.fx === 'evade' ? a.ev <= 0 : b.s.fx === 'weaken' ? d.weak <= 0 && !P(d, 'calm') : b.s.fx === 'dot' ? !d.dot.some(p => p.ab) : true));
    let dmg = 0, fl = 0, hl = 0, tag = '', hi = ti, hts = os;
    if (b) {
      b.cd = Math.max(2, b.s.cd - P(a, 'quick')); tag = b.s.id;
      const v = b.v, pw = 1 + P(a, 'power'), fx = b.s.fx;
      if (fx === 'heal') { hl = heal(low, low.hp * v * pw); hi = T[sd].indexOf(low); hts = sd; }
      else if (fx === 'shield' || fx === 'ward' || fx === 'evade') {
        // guarding moves still get a light blow in
        if (fx === 'shield') a.sh = a.hp * v * pw; else if (fx === 'ward') { a.ward = 3; a.wdv = v; } else a.ev = v;
        [dmg, fl] = strike(sd, a, d, .6, {}, t);
      }
      else if (fx === 'weaken') { d.weak = 4; d.wv = v; [dmg, fl] = strike(sd, a, d, .8, {}, t); }
      else if (fx === 'dot') { d.dot.push({ v: a.at * v * pw, n: 3, ab: 1 }); [dmg, fl] = strike(sd, a, d, .7, {}, t); }
      else {
        [dmg, fl] = strike(sd, a, d, v, { ab: 1, pierce: fx === 'pierce', sure: fx === 'pierce' }, t);
        if (fx === 'stun' && fl !== 2 && !P(d, 'calm')) d.stun = true;
        if (fx === 'drain') hl = heal(a, dmg);
      }
    } else [dmg, fl] = strike(sd, a, d, 1, {}, t);
    hl += heal(a, dmg * P(a, 'leech') + a.hp * P(a, 'regen'));
    tally[sd].healed += hl;
    const u = hts === os ? fell(d) : false;
    push(sd, i, hts, hi, dmg, fl, hl, tag);
    if (u === 'und') push(os, ti, os, ti, 0, 5, 0, 'und');
    if (a.h <= 0 && fell(a) === 'und') push(sd, i, sd, i, 0, 5, 0, 'und');
  }
  const share = sd => T[sd].reduce((t, x) => t + Math.max(0, x.h) / x.hp, 0);
  const win = !alive(1).length && alive(0).length ? true : !alive(0).length ? false : share(0) >= share(1);
  for (const y of tally) for (const k in y) y[k] = Math.round(y[k]);
  return { win, log, first, tally };
}
// A duel's log keeps the short shape the game has always read: [actor, damage, flag, heal, tag, health 0, health 1].
function duel(a, b, rnd) {
  const r = battle([a], [b], rnd, false);
  r.log = r.log.map(e => [e[0], e[4], e[5], e[6], e[7], e[8], e[9]]);
  return r;
}
const teamFight = (A, B, rnd) => battle(A, B, rnd, true);

// ---- random numbers, odds and NPC opponents ----
const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return h ^ h >>> 15; };
// The real chance to win, from fighting it out n times. Same teams, same answer. Band: 1 favored, 0 even, -1 tough.
function odds(A, B, team, n) {
  const r = rng(hash(JSON.stringify([A, B]))); let w = 0;
  for (let i = 0; i < n; i++) if (battle(A, B, r, team).win) w++;
  return w / n;
}
const band = p => p > .65 ? 1 : p < .35 ? -1 : 0;

// NPC teams, from a seed so everybody meets the same ones. `s` is how far up the Gauntlet they would stand: more gear,
// then skills and orders, then forged and upgraded gear, a signature piece, and past stage 10 plain strength without end.
const NPC_LO = { tank: { a: ['bash', 'bulwark'], p: ['spikes', 'laststand'] }, healer: { a: ['smite', 'mend'], p: ['zeal', 'sanctity'] }, rogue: { a: ['poison', 'backstab'], p: ['precision', 'shadowstep'] }, mage: { a: ['fireball', 'frostnova'], p: ['overload', 'blink'] }, necro: { a: ['drain', 'plague'], p: ['siphon', 'unholy'] }, paladin: { a: ['judgment', 'aegis'], p: ['devotion', 'vow'] } };
const NPC_WHO = ['Aldric', 'Bettine', 'Corwin', 'Dagny', 'Edric', 'Fenna', 'Garrick', 'Hesper', 'Ivo', 'Jorun', 'Kestrel', 'Lorna', 'Magda', 'Nils', 'Osric', 'Petra', 'Quill', 'Rowena', 'Sorrel', 'Tamsin', 'Ulric', 'Vesna', 'Wystan', 'Yara'];
const NPC_BAND = ['Ashlane Watch', 'Copper Kettles', 'Salt Road Three', 'Gate Street Regulars', 'Tinker’s Dozen', 'Quiet Bells', 'Coalgate Crew', 'Lamplighters’ Guild', 'Three Lost Hats', 'Northgate Oxen', 'Candle Row Trio', 'Mudlark Company', 'Broken Oars', 'Old Mill Hands', 'Rookery Guard', 'Thistle and Sons', 'Low Bridge Boys', 'Hearthside Irregulars', 'Gravel Pit Kings', 'Winter Wardens'];
const NPC_CHAMP = ['Mother Cinder', 'Iron Oswin', 'The Lamplit Duchess', 'Old Grandfather Gale', 'Brannock the Unbowed', 'Lady Thornwell', 'The Pale Provost', 'Captain Merrow', 'Sister Bramblewick', 'The Ferryman’s Son'];
function npcTeam(seed, s, champ) {
  const r = rng(hash('npc:' + seed)), pick = a => a[r() * a.length | 0], fams = Object.keys(FAM), shop = fams.filter(f => FAM[f].shop), names = NPC_WHO.slice();
  const pieces = Math.min(4, 1 + (s >> 1)), forged = s >= 8 ? 1 : 0, up = Math.max(0, Math.min(UPMAX, Math.floor((s - 8) / 1.5))), rank = s >= 14 ? 3 : s >= 9 ? 2 : s >= 4 ? 1 : 0;
  const m = Math.round((.84 + .014 * Math.min(10, s) + .024 * Math.max(0, s - 10)) * 1000) / 1000, sigAt = champ ? 3 : s >= 12 ? 1 : 0;
  const t = [pick(['tank', 'paladin', 'tank', 'healer', 'necro']), pick(NPC_CLS), pick(['healer', 'mage', 'rogue', 'necro', 'paladin'])].map((c, i) => {
    const pool = forged ? fams : shop, a = pick(pool), b = r() < .4 ? a : pick(pool), g = [];
    for (let k = 0; k < pieces; k++) g.push([k, k % 2 ? b : a, k, up, forged]);
    if (i < sigAt) { const id = pick(Object.keys(SIG)), sl = SIG[id].slot; g[sl] = [sl, id, sl, up, 1]; }
    const lead = i === 1 && rank > 0, n = names.splice(r() * names.length | 0, 1)[0];
    return { n: champ && i === 1 ? champ : n, c, g, m, o: s >= 5 ? pick(i ? ['std', 'std', 'weak', 'healer', 'guard'] : ['std', 'std', 'guard']) : 'std',
      ...(lead ? { hero: 1, lo: NPC_LO[c], sk: Object.fromEntries(NPC_LO[c].a.concat(NPC_LO[c].p).map(id => [id, rank])) } : {}) };
  });
  return t;
}
// Five new teams a day and one champion a week. Each pays once (day or week): Laurels, Ring iron and a chance at a blueprint.
const DAILY = [[2, 'Easy', 8, 5, .08], [5, 'Fair', 10, 7, .12], [8, 'Hard', 13, 9, .16], [11, 'Very hard', 16, 12, .22], [13, 'Brutal', 20, 15, .3]];
const CHAMP = [14, 'Champion', 60, 40, 1];
const dayOf = now => new Date(now).toISOString().slice(0, 10);
// Weeks start on Monday, UTC; a week is named by its Monday.
const weekOf = now => { const d = new Date(now); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return dayOf(d); };
const weekEnd = w => Date.parse(w + 'T00:00:00Z') + 7 * 864e5;
function npcs(now) {
  const d = dayOf(now), w = weekOf(now), r = rng(hash('bands:' + d)), names = NPC_BAND.slice();
  const l = DAILY.map(([s, dif, ll, fe, bp], i) => ({ id: 'd' + i, n: 'The ' + names.splice(r() * names.length | 0, 1)[0], dif, ll, fe, bp, t: npcTeam(d + ':' + i, s) }));
  const c = NPC_CHAMP[Math.abs(hash('champ:' + w)) % NPC_CHAMP.length];
  return l.concat({ id: 'w', n: c, dif: CHAMP[1], ll: CHAMP[2], fe: CHAMP[3], bp: CHAMP[4], champ: 1, t: npcTeam('champ:' + w, CHAMP[0], c) });
}

// ---- the Gauntlet (John, 26 Dec 2026: "climb up to see how high they get") ----
// One ladder of NPC teams a week, the same for everybody, each stage a little stronger. A run costs one challenge and
// ends at the first loss. RUNS a day. A run starts LEAD stages below this week's best, so nobody replays the easy part.
const RUNS = 3, LEAD = 5;
const gauntlet = (w, s) => npcTeam('climb:' + w + ':' + s, s);
const climbStart = best => Math.max(1, best - LEAD + 1);
// What a stage pays the first time each week: [Laurels, Ring iron, a blueprint].
const climbPay = s => [Math.min(15, 3 + (s >> 1)), Math.min(12, 2 + Math.floor(s / 3)), s % 5 === 0 && s <= 20 ? 1 : 0];

module.exports = { npcTeam, npcs, DAILY, CHAMP, NPC_CHAMP, dayOf, weekOf, weekEnd, RUNS, LEAD, gauntlet, climbStart, climbPay, SLOT, FAM, STEP, FORGED, UPMAX, UPST, SIG, isSig, okGear, gearFx, ROGUE_CRIT, NATURE, SK, SKB, FREE, SKCOST, LO_A, LO_P, RBASE, CLS, TPOS, ORDER, owned, loadout, stats, fighter, battle, duel, teamFight, rng, hash, odds, band };
