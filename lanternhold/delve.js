/* lh-build 202701021715 */
/* The Daily Delve (v211, John 1 Jan 2027, idea 2 of 6: "I like 1 to 5"). One short run a day, the same for everybody: the same
   borrowed hero, the same eight rooms, the same twist, the same finds. Nothing you own counts, so a first-day player and a
   veteran start even. This file is only the rules. The game plays it (delveui.js) and the server replays it
   (infra/lambda/delve.js), so a score is always worked out from the moves, never taken from the player.
   Everything is a whole number worked out from the day, with no luck in a run: the same moves always end the same way.
   CHANGING ANYTHING HERE changes today's run and its scores. Raise VER, and deploy the server with the game. */
(function (root) {
  'use strict';
  const VER = 1, DAY = 864e5, ROOMS = 8, ELITE = 3, LATE = 36e5; // LATE: a run begun before midnight UTC may finish for an hour
  const PICKS = 'xyz', MOVES = 'ag123', MAXLEN = 600, SIGHT = 3;
  const fl = Math.floor, pct = (v, p) => fl(v * p / 100), min = Math.min, max = Math.max;
  // Whole-number random numbers from a seed (the same on every device and on the server).
  function dice(seed) { let x = (seed ^ 0x9e3779b9) >>> 0 || 1; const r = n => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % n; }; for (let i = 0; i < 8; i++) r(2); return r; }
  const mixed = (list, r) => { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = r(i + 1), t = a[i]; a[i] = a[j]; a[j] = t; } return a; };

  // ---------- the borrowed heroes ----------
  // hp and atk, then three skills: [name, rest turns, what it does, text]. Parts of a skill, in percent:
  // d damage of attack, h heal of max health, b blocks of this turn's blow, bt + bn blocks for more turns, st stuns (the foe loses
  // its move), dot + dn burn or poison of attack each turn, mk + mn marks (foe takes more), mi + mn2 skeletons (attack each turn,
  // and they take a third of a blow), weak + wn foe hits softer, up + un you hit harder, v drains (heals that share of the damage),
  // pw goes through wards, rt returns that share of attack when struck this turn, cure ends poison.
  const HERO = {
    tank: { who: 'Old Hobb', hp: 1150, atk: 88, sk: [['Shield Wall', 5, { b: 90, bt: 45, bn: 1 }, 'Block 90% of this blow and 45% of the next'], ['Shield Slam', 4, { d: 140, st: 1 }, '140% damage, and the foe loses its move'], ['Hold the Line', 3, { b: 55, rt: 170 }, 'Block 55%. If struck, hit back for 170%']] },
    healer: { who: 'Sister Linnet', hp: 900, atk: 92, sk: [['Lantern Hymn', 5, { h: 26, cure: 1 }, 'Heal 26% of your health and end poison'], ['Smite', 3, { d: 190 }, '190% damage'], ['Hush', 5, { d: 60, weak: 45, wn: 3 }, '60% damage. Its blows are 45% weaker for 3 turns']] },
    rogue: { who: 'Nim Quickstep', hp: 800, atk: 112, sk: [['Backstab', 4, { d: 270 }, '270% damage'], ['Smoke Step', 4, { b: 100 }, 'Dodge this blow completely'], ['Viper’s Edge', 5, { d: 80, dot: 60, dn: 4 }, '80% damage, then 60% poison for 4 turns']] },
    mage: { who: 'Ottoline Ash', hp: 760, atk: 116, sk: [['Ember Storm', 5, { d: 310 }, '310% damage'], ['Frost Bind', 5, { d: 70, st: 1 }, '70% damage, and the foe loses its move'], ['Ignite', 4, { d: 50, dot: 65, dn: 4 }, '50% damage, then 65% fire for 4 turns']] },
    necro: { who: 'Quiet Mortimer', hp: 840, atk: 96, sk: [['Raise Dead', 6, { mi: 55, mn2: 4 }, 'Skeletons fight for 55% for 4 turns and take a third of each blow'], ['Drain Life', 3, { d: 140, v: 45 }, '140% damage, and heal 45% of it'], ['Bone Curse', 5, { d: 60, weak: 40, wn: 3 }, '60% damage. Its blows are 40% weaker for 3 turns']] },
    paladin: { who: 'Dame Averill', hp: 1000, atk: 94, sk: [['Oath of Dawn', 5, { h: 15, b: 55 }, 'Heal 15% of your health and block 55%'], ['Judgment', 4, { d: 210, pw: 1 }, '210% damage, straight through wards'], ['Aegis', 4, { d: 90, b: 70 }, '90% damage and block 70%']] },
    ranger: { who: 'Finch of the Fen', hp: 830, atk: 106, sk: [['Marked Volley', 5, { d: 130, mk: 35, mn: 3 }, '130% damage. The foe takes 35% more for 3 turns'], ['Long Shot', 4, { d: 230, pw: 1 }, '230% damage, straight through wards'], ['Snare', 5, { d: 60, st: 1 }, '60% damage, and the foe loses its move']] },
    bard: { who: 'Merry Tamsin', hp: 880, atk: 96, sk: [['Crescendo', 6, { h: 8, up: 55, un: 3 }, 'Heal 8%. You hit 55% harder for 3 turns, starting next turn'], ['Lullaby', 4, { d: 40, st: 1 }, '40% damage, and the foe loses its move'], ['Sharp Note', 3, { d: 185 }, '185% damage']] },
  };
  const CLASSES = Object.keys(HERO);
  const GUARD = 55;
  // ---------- what a foe does on its turn ----------
  const INTENT = {
    hit: { n: 'Blow', i: 'sword', k: 100 }, heavy: { n: 'Heavy', i: 'hammer', k: 230 }, venom: { n: 'Venom', i: 'leaf', k: 45, po: 30, pn: 3 },
    ward: { n: 'Ward', i: 'shield', wd: 16 }, mend: { n: 'Mend', i: 'cross', he: 12 }, roar: { n: 'Roar', i: 'fist', k: 40, ro: 18 }, howl: { n: 'Howl', i: 'eye', k: 50, hw: 1 },
  };
  const PATTERN = [['hit', 'hit', 'heavy'], ['hit', 'ward', 'hit', 'heavy'], ['venom', 'hit', 'hit', 'heavy'], ['hit', 'howl', 'heavy', 'hit'], ['hit', 'heavy', 'mend'], ['hit', 'roar', 'hit', 'heavy']];
  const BOSS_PATTERN = [['hit', 'roar', 'heavy', 'ward', 'hit', 'heavy'], ['venom', 'hit', 'heavy', 'howl', 'hit', 'heavy'], ['hit', 'ward', 'heavy', 'mend', 'hit', 'heavy']];
  // ---------- today's twist ----------
  const TWISTS = [
    { id: 'cold', n: 'Bitter Cold', d: 'Healing does half as much.' },
    { id: 'frail', n: 'Thin Walls', d: 'Foes have 20% less health and hit 25% harder.' },
    { id: 'heavy', n: 'Heavy Air', d: 'Skills need one more turn of rest.' },
    { id: 'rich', n: 'Rich Seam', d: 'Foes are tougher, and every find is a third stronger.' },
    { id: 'blood', n: 'Blood Price', d: 'Each skill costs 3% of your health.' },
    { id: 'iron', n: 'Ironbound', d: 'Every foe starts behind a ward.' },
    { id: 'glass', n: 'Glass Lantern', d: 'You and the foes all hit 30% harder.' },
    { id: 'dark', n: 'The Long Dark', d: 'You only see the foe’s next move, not the next three.' },
    { id: 'risen', n: 'Restless Dead', d: 'Each foe gets up once more with a quarter of its health.' },
    { id: 'steady', n: 'Steady Hands', d: 'Strikes do 35% more, skills 15% less.' },
  ];
  // ---------- finds: after each room but the last, take one of three ----------
  // v is the size, once = offered at most once a day.
  const FINDS = {
    edge: { n: 'Whetstone', i: 'sword', v: 18, d: v => 'You hit ' + v + '% harder' },
    heart: { n: 'Warm Broth', i: 'flame', v: 18, d: v => '+' + v + '% health, and heal as much' },
    salve: { n: 'Mercy Salve', i: 'leaf', v: 40, d: v => 'Heal ' + v + '% of your health now' },
    sharpen: { n: 'Skill Manual', i: 'book', v: 30, d: v => 'Skills do ' + v + '% more damage' },
    swift: { n: 'Quickening Charm', i: 'flare', v: 1, d: (v, k) => (k || 'One skill') + ' rests one turn less' },
    thorn: { n: 'Bramble Mail', i: 'shield', v: 45, d: v => 'A foe that strikes you takes ' + v + '% of your attack' },
    leech: { n: 'Leech Ring', i: 'fist', v: 4, d: v => 'Each Strike heals ' + v + '% of your health' },
    ward: { n: 'Ward Stone', i: 'relic', v: 14, d: v => 'Start each room behind a ward of ' + v + '% of your health' },
    fang: { n: 'Viper Fang', i: 'dagger', v: 25, d: v => 'Strikes poison for ' + v + '% of your attack, 3 turns' },
    open: { n: 'Opening Bell', i: 'star', v: 150, once: 1, d: v => 'Your first hit in each room does ' + v + '% more' },
    bulwark: { n: 'Tower Shield', i: 'helm', v: 25, once: 1, d: v => 'Guard blocks ' + v + '% more of a blow' },
    wind: { n: 'Second Wind', i: 'lantern', v: 30, once: 1, d: v => 'Once, get back up with ' + v + '% health' },
    bane: { n: 'Guardian’s Bane', i: 'crown', v: 30, d: v => '+' + v + '% damage to the elite and the guardian' },
    camp: { n: 'Dry Bedroll', i: 'torch', v: 8, d: v => 'Heal ' + v + '% more between rooms' },
  };
  const REST = 10; // % healed between rooms

  const dayOf = now => fl(now / DAY), dayKey = d => new Date(d * DAY).toISOString().slice(0, 10), dayFrom = k => fl(Date.parse(k + 'T00:00:00Z') / DAY);
  // Every class once in eight days, every twist once in ten, both shuffled.
  const turnOf = (list, d, salt) => { const n = list.length, i = ((d % n) + n) % n; return mixed(list, dice(fl(d / n) * 7919 + salt))[i]; };
  const REGIONS = 14; // the first regions of the game, so a new player meets nothing from later in the story
  function plan(d) {
    const r = dice(d * 2654435 + 11), cls = turnOf(CLASSES, d, 101), tw = turnOf(TWISTS, d, 202), reg = turnOf([...Array(REGIONS).keys()], d, 303), h = HERO[cls], rooms = [], offers = [];
    const pats = mixed([0, 1, 2, 3, 4, 5], r).concat(mixed([0, 1, 2, 3, 4, 5], r)), kinds = mixed([0, 1, 2, 3, 4, 5, 6, 7], r);
    for (let i = 0; i < ROOMS; i++) {
      const boss = i === ROOMS - 1, elite = i === ELITE, p = boss ? BOSS_PATTERN[r(3)] : PATTERN[pats[i]], t = boss ? 0 : r(p.length), bulk = boss || elite ? 100 : 88 + r(5) * 6; // a bulky foe hits softer
      rooms.push({ k: kinds[i], boss, elite, pat: p.slice(t).concat(p.slice(0, t)), hp: fl((430 + i * 105) * bulk / 100 * (boss ? 1.75 : elite ? 1.35 : 1)), atk: fl((92 + i * 15) * (200 - bulk) / 100 * (boss ? 1.12 : elite ? 1.08 : 1)) });
    }
    let bag = []; const gone = {};
    for (let i = 0; i < ROOMS - 1; i++) { const o = []; while (o.length < 3) { if (!bag.length) bag = mixed(Object.keys(FINDS).filter(k => !gone[k]), r); const k = bag.pop(); if (o.some(x => x.id === k)) continue; if (FINDS[k].once) gone[k] = 1; const v = FINDS[k].v; o.push({ id: k, v: tw.id === 'rich' && k !== 'swift' ? fl(v * 4 / 3) : v, sk: k === 'swift' ? r(3) : 0 }); } offers.push(o); }
    return { d, key: dayKey(d), cls, who: h.who, tw, reg, rooms, offers, scale: 100 };
  }
  // ---------- a run ----------
  function begin(spec) {
    const h = HERO[spec.cls], s = { n: 0, hp: h.hp, max: h.hp, atk: h.atk, sh: 0, cd: [0, 0, 0], less: [0, 0, 0], f: {}, turns: 0, over: 0, pick: 0, po: 0, pn: 0, bt: 0, bn: 0, up: 0, un: 0, mi: 0, mn: 0, back: 0 };
    enter(spec, s); return s;
  }
  function enter(spec, s) {
    const r = spec.rooms[s.n], tw = spec.tw.id, hp = pct(pct(r.hp, spec.scale), tw === 'frail' ? 80 : tw === 'rich' ? 118 : tw === 'risen' ? 84 : 100);
    s.foe = { hp, max: hp, atk: pct(pct(r.atk, spec.scale), tw === 'frail' ? 125 : tw === 'glass' ? 130 : 100), sh: tw === 'iron' ? pct(hp, 18) : 0, t: 0, dot: 0, dn: 0, fg: 0, fn: 0, mk: 0, mn: 0, wk: 0, wn: 0, ro: 0, up: tw === 'risen' ? 1 : 0 };
    s.sh = s.f.ward ? pct(s.max, s.f.ward) : 0; s.fresh = 1; s.po = s.pn = s.bt = s.bn = s.up = s.un = s.mi = s.mn = 0; // wounds stay, everything else ends at the door
  }
  const rest = (spec, s, i) => max(1, HERO[spec.cls].sk[i][1] + (spec.tw.id === 'heavy' ? 1 : 0) - s.less[i]);
  const intent = (spec, s, k) => spec.rooms[s.n].pat[(s.foe.t + (k || 0)) % spec.rooms[s.n].pat.length];
  // What the foe's move k turns ahead would take from you with nothing blocked. From turn 12 in one room it loses patience.
  function blow(spec, s, k) { const e = INTENT[intent(spec, s, k)], f = s.foe, late = max(0, f.t + (k || 0) - 11); return e.k ? max(1, pct(pct(pct(pct(f.atk, e.k), 100 + f.ro), 100 + late * 25), 100 - (f.wn > (k || 0) ? f.wk : 0))) : 0; }
  function heal(spec, s, p) { const v = min(s.max - s.hp, pct(pct(s.max, p), spec.tw.id === 'cold' ? 50 : 100)); s.hp += v; return v; }
  function hurt(s, v, pw) { const f = s.foe; if (f.mn > 0) v = pct(v, 100 + f.mk); const w = pw ? 0 : min(f.sh, v); f.sh -= w; f.hp -= v - w; return v; }
  const okMove = (spec, s, m) => !s.over && (s.pick ? PICKS.includes(m) : m === 'a' || m === 'g' || (MOVES.includes(m) && s.cd[+m - 1] === 0));
  // Plays one move. ev (optional) collects what happened, for the screen. Returns false when the move isn't allowed.
  function act(spec, s, m, ev) {
    if (m.length !== 1 || !okMove(spec, s, m)) return false; const say = (k, v, x) => { if (ev) ev.push({ k, v, x }); };
    if (s.pick) { take(spec, s, spec.offers[s.n][PICKS.indexOf(m)], say); s.pick = 0; s.n++; enter(spec, s); say('room', s.n); return true; }
    const h = HERO[spec.cls], f = s.foe, tw = spec.tw.id, big = spec.rooms[s.n].boss || spec.rooms[s.n].elite; s.turns++;
    let block = 0, back = 0, stun = 0, dealt = 0; const was = s.cd.slice();
    const punch = (p, skill, pw) => { let v = pct(pct(s.atk, p), 100 + (s.un > 0 ? s.up : 0)); if (skill) v = pct(v, 100 + (s.f.sharpen || 0)); if (tw === 'glass') v = pct(v, 130); if (tw === 'steady') v = pct(v, skill ? 85 : 135); if (big) v = pct(v, 100 + (s.f.bane || 0)); if (s.fresh) { v = pct(v, 100 + (s.f.open || 0)); s.fresh = 0; } return hurt(s, v, pw); };
    if (m === 'a') { dealt = punch(100); say('strike', dealt); if (s.f.leech) { const v = heal(spec, s, s.f.leech); if (v) say('heal', v); } if (s.f.fang) { f.fg = pct(s.atk, s.f.fang); f.fn = 3; } }
    else if (m === 'g') { block = min(95, GUARD + (s.f.bulwark || 0)); say('guard'); for (let i = 0; i < 3; i++) if (s.cd[i] > 0) s.cd[i]--; } // a breather: skills rest a turn faster
    else {
      const i = +m - 1, q = h.sk[i][2]; s.cd[i] = rest(spec, s, i) + 1; say('skill', i);
      if (tw === 'blood') { const v = min(s.hp - 1, pct(s.max, 3)); s.hp -= v; say('price', v); }
      if (q.d) { dealt = punch(q.d, 1, q.pw); say('strike', dealt, 1); if (q.v) { const v = heal(spec, s, fl(pct(dealt, q.v) * 100 / s.max)); if (v) say('heal', v); } }
      if (q.h) { const v = heal(spec, s, q.h); if (v) say('heal', v); } if (q.cure) s.po = s.pn = 0;
      if (q.b) block = q.b; if (q.rt) back = q.rt; if (q.st) stun = 1;
      if (q.dot) { f.dot = pct(pct(s.atk, q.dot), 100 + (s.f.sharpen || 0)); f.dn = q.dn; } if (q.mk) { f.mk = q.mk; f.mn = q.mn + 1; } if (q.weak) { f.wk = q.weak; f.wn = q.wn; }
      if (q.mi) { s.mi = pct(pct(s.atk, q.mi), 100 + (s.f.sharpen || 0)); s.mn = q.mn2; }
      if (q.bt) { s.bt = q.bt; s.bn = q.bn + 1; }
      if (q.up) { s.up = q.up; s.un = q.un + 1; }
    }
    if (s.mn > 0) { say('bones', hurt(s, s.mi)); }
    if (f.dn > 0) { say('burn', hurt(s, f.dot, 1)); f.dn--; } if (f.fn > 0) { say('burn', hurt(s, f.fg, 1)); f.fn--; }
    if (f.hp <= 0 && f.up) { f.up = 0; f.hp = pct(f.max, 25); f.dn = f.fn = 0; stun = 1; say('rise', f.hp); }
    if (f.hp > 0) {
      const id = intent(spec, s), e = INTENT[id];
      if (stun) say('stun'); else {
        let v = blow(spec, s);
        if (v) { block = max(block, s.bn > 0 ? s.bt : 0); const full = v; v = pct(v, 100 - block); if (s.mn > 0) v = pct(v, 67); const w = min(s.sh, v); s.sh -= w; v -= w; s.hp -= v; say(id === 'heavy' ? 'heavy' : 'hit', v, full - v);
          if (back || s.f.thorn) say('thorn', hurt(s, pct(s.atk, back + (s.f.thorn || 0)))); } else say(id);
        if (e.po && block < 100) { s.po = pct(pct(f.atk, e.po), 100 + f.ro); s.pn = e.pn; say('venom'); }
        if (e.wd) f.sh += pct(f.max, e.wd); if (e.he) { const q = min(f.max - max(0, f.hp), pct(f.max, e.he)); if (f.hp > 0) f.hp += q; }
        if (e.ro) { f.ro += e.ro; say('roar'); } if (e.hw) { for (let i = 0; i < 3; i++) if (s.cd[i] > 0) s.cd[i]++; say('howl'); }
      }
      if (s.pn > 0 && f.hp > 0) { s.hp -= s.po; s.pn--; say('poison', s.po); }
      f.t++; if (f.wn > 0) f.wn--; if (f.mn > 0) f.mn--; 
      if (f.hp <= 0 && f.up) { f.up = 0; f.hp = pct(f.max, 25); say('rise', f.hp); }
    }
    if (s.bn > 0) s.bn--; if (s.un > 0) s.un--; if (s.mn > 0) s.mn--;
    for (let i = 0; i < 3; i++) if (s.cd[i] > 0) s.cd[i]--;
    if (s.hp <= 0 && s.f.wind && !s.back) { s.back = 1; s.hp = pct(s.max, s.f.wind); s.po = s.pn = 0; say('wind', s.hp); }
    if (s.hp <= 0) { s.hp = 0; s.over = 1; say('fall'); return true; } // if both drop, you lose the room
    if (f.hp <= 0) { f.hp = 0; say('down'); if (s.n === ROOMS - 1) { s.over = 2; say('clear'); } else { const v = heal(spec, s, REST + (s.f.camp || 0)); s.pick = 1; if (v) say('rest', v); } }
    return true;
  }
  function take(spec, s, o, say) {
    const v = o.v; say('find', o.id);
    if (o.id === 'edge') s.atk = pct(s.atk, 100 + v); else if (o.id === 'heart') { const q = pct(s.max, v); s.max += q; s.hp += q; } else if (o.id === 'salve') heal(spec, s, v);
    else if (o.id === 'swift') s.less[o.sk]++; else if (o.id === 'wind') s.f.wind = v; else s.f[o.id] = (s.f[o.id] || 0) + v;
  }
  // 100 a room. Where you fall: up to 90 more for how far that foe was worn down. All eight: 2 for each % of health left, and 2
  // for each turn under 90.
  function score(spec, s) {
    const done = s.over === 2 ? ROOMS : s.n + (s.pick ? 1 : 0); let v = done * 100;
    if (s.over === 2) v += fl(s.hp * 200 / s.max) + max(0, 90 - s.turns) * 2; else if (!s.pick) v += max(0, fl((s.foe.max - min(s.foe.max, s.foe.hp)) * (s.foe.up ? 60 : 90) / s.foe.max));
    return v;
  }
  const roomsDone = s => s.over === 2 ? ROOMS : s.n + (s.pick ? 1 : 0);
  // Plays a list of moves from the start. null when any move in it isn't allowed.
  function replay(spec, moves) { if (typeof moves !== 'string' || moves.length > MAXLEN) return null; const s = begin(spec); for (const m of moves) if (!act(spec, s, m)) return null; return s; }

  // ---------- the townsfolk ----------
  // They play the very same run on the same rules, looking `deep` moves ahead and slipping `slip` times in 100.
  const copy = s => { const c = Object.assign({}, s); c.foe = Object.assign({}, s.foe); c.cd = s.cd.slice(); c.less = s.less.slice(); c.f = Object.assign({}, s.f); return c; };
  function worth(spec, s, n0) { if (s.over === 1) return -1e6; if (s.over === 2 || s.pick || s.n > n0) return 2e4 + fl(s.hp * 1e4 / s.max) - s.cd[0] * 60 - s.cd[1] * 60 - s.cd[2] * 60;
    return fl(s.hp * 1e4 / s.max) + fl(s.sh * 5e3 / s.max) - fl((max(0, s.foe.hp) + s.foe.sh) * 9e3 / s.foe.max) + (s.foe.dn > 0 ? fl(s.foe.dot * s.foe.dn * 8e3 / s.foe.max) : 0) - (s.pn > 0 ? fl(s.po * s.pn * 9e3 / s.max) : 0) - s.cd[0] * 90 - s.cd[1] * 90 - s.cd[2] * 90 + (s.mn > 0 ? 300 * s.mn : 0) - s.foe.ro * 20; }
  function best(spec, s, deep, n0) {
    let top = -1e9, mv = 'a'; for (const m of MOVES) { if (!okMove(spec, s, m)) continue; const c = copy(s); act(spec, c, m); const v = c.over || c.pick || deep < 2 ? worth(spec, c, n0) : best(spec, c, deep - 1, n0)[0]; if (v > top) { top = v; mv = m; } }
    return [top, mv];
  }
  const LIKE = { edge: 9, heart: 8, sharpen: 7, thorn: 6, wind: 8, ward: 6, leech: 6, fang: 6, swift: 6, camp: 5, bulwark: 4, open: 6, bane: 5, salve: 3 };
  function play(spec, deep, slip, seed) {
    const r = dice(seed), s = begin(spec); let out = '';
    while (!s.over && out.length < MAXLEN) { let m;
      if (s.pick) { const o = spec.offers[s.n]; let v = -1; o.forEach((x, i) => { const q = (x.id === 'salve' && s.hp * 2 < s.max ? 10 : LIKE[x.id]) + (slip ? r(4) : 0); if (q > v) { v = q; m = PICKS[i]; } }); }
      else if (slip && r(100) < slip) { do m = MOVES[r(5)]; while (!okMove(spec, s, m)); } else m = best(spec, s, deep, s.n)[1];
      act(spec, s, m); out += m; }
    return { s, m: out };
  }
  // How strong today's foes are: the hardest setting a careful player (two moves ahead) still clears, so every Delve can be won.
  const specs = {};
  function spec(d) {
    if (specs[d]) return specs[d]; const p = plan(d); let sc = 34;
    for (let q = 103; q >= 34; q -= 3) { p.scale = q; if (play(p, 2, 0, 1).s.over === 2) { sc = q; break; } }
    p.scale = sc; const k = Object.keys(specs); if (k.length > 5) delete specs[k[0]]; return (specs[d] = p);
  }
  const FOLK = [['Hilde Marsh', 3, 6], ['Corporal Pike', 2, 4], ['Widow Fenn', 2, 14], ['Tobble', 1, 4], ['Brother Oswin', 1, 14], ['Little Maud', 1, 28], ['Gaffer Strood', 1, 45]];
  const folkSeen = {};
  function folk(d) { if (folkSeen[d]) return folkSeen[d]; const sp = spec(d), o = FOLK.map(([n, deep, slip], i) => { const r = play(sp, deep, slip, d * 31 + i + 1); return { name: n, npc: 1, v: score(sp, r.s), r: roomsDone(r.s) }; }).sort((a, b) => b.v - a.v); const k = Object.keys(folkSeen); if (k.length > 5) delete folkSeen[k[0]]; return (folkSeen[d] = o); }
  const FIELD = 8;
  // The day's table: real players first come from the server ({ n, top: [{ name, cls, v, r }], rank }), townsfolk fill it to FIELD.
  // my = { name, v, r } adds the player's own run when the server doesn't list it.
  function table(d, srv, my) {
    const top = ((srv && srv.top) || []).map(p => Object.assign({}, p)), n = (srv && srv.n) || top.length, mine = top.find(p => p.me); let extra = 0;
    if (my && !mine && !(srv && srv.rank)) { top.push(Object.assign({ me: 1 }, my)); extra = 1; }
    const f = folk(d).slice(0, max(0, FIELD - n - extra)), rows = top.concat(f).sort((a, b) => b.v - a.v), at = rows.findIndex(p => p.me) + 1;
    return { rows, n: n + extra + f.length, me: at || (srv && srv.rank && my ? srv.rank + f.filter(p => p.v > my.v).length : 0) };
  }
  const api = { VER, DAY, ROOMS, ELITE, LATE, PICKS, MOVES, MAXLEN, SIGHT, GUARD, REST, FIELD, HERO, CLASSES, INTENT, TWISTS, FINDS, FOLK, dayOf, dayKey, dayFrom, plan, spec, begin, act, okMove, intent, blow, rest, score, roomsDone, replay, play, folk, table, copy };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LHDelve = api;
})(typeof self !== 'undefined' ? self : this);
