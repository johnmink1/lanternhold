// node tests/bag.test.js
// Full and over-full packs, for every way gear reaches the pack.
// Rules (John, 30 Nov 2026): a set piece (or rarer) is never auto-sold; the weakest spare ordinary piece makes room,
// and if there is none the find is left behind (told to the player, no gold). Random finds never push a pack over its
// cap ("over-cap is exploitable"). Nothing a player bought is ever lost, so purchases may go over the cap.
const { L, rng, party, suite } = require('./lib');
const T = suite('bag');
const now = 1e12;

// A pack filled to `n` items. kind 'spare' = plain commons; 'locked' = set pieces, all locked (no spare to drop).
function filled(kind, over = 0) {
  const s = party('rogue', ['vael']), r = rng(11), cap = L.bagCap(s);
  s.bag = [];
  for (let i = 0; i < cap + over; i++) {
    const it = L.rollGear(s, 51, kind === 'locked' ? { set: true } : null, r);
    if (kind === 'locked') it.lk = 1; else { it.rar = 'common'; delete it.set; delete it.rset; }
    s.bag.push(it);
  }
  return s;
}
const isSet = it => it && L.setLike(it);
const NOTICE = new Set(['loot', 'rset', 'autosell', 'bagfull', 'autoscrap', 'goblinsack', 'goblinkill']);

// Runs `act` with new seeds until a gear find happens (bag change or a find event). Returns what happened.
function find(make, act, tries = 4000) {
  for (let i = 1; i <= tries; i++) {
    const s = make(), before = s.bag.slice(), g0 = s.gold, ev = [];
    const ret = act(s, rng(i * 7919), ev);
    const added = s.bag.filter(x => !before.includes(x)), removed = before.filter(x => !s.bag.includes(x));
    const evs = ev.filter(e => NOTICE.has(e.type));
    const found = evs.find(e => e.item && e.type !== 'goblinkill') || added[0] || (ret && ret.items && ret.items[0]);
    if (found || added.length) return { s, ev, evs, added, removed, gold: s.gold - g0, cap: L.bagCap(s), n0: before.length, ret };
  }
  return null;
}

// --- monster kills: every foe kind that can drop gear ---
const KINDS = {
  foe: {}, elite: { elite: 1 }, pack: { pack: 3 }, chest: { chest: 1 }, guardian: { boss: 1 },
  warlord: { warlord: 'covenant', elite: 1 }, goblin: { goblin: 1 },
};
function kill(kindFoe) {
  return (s, r, ev) => {
    s.foe = Object.assign({ name: 'Test', sprite: 'rat', hp: 0, max: 100, atk: 1, mods: [] }, kindFoe);
    s.floor = kindFoe.boss ? 50 : 51;
    L.killFoe(s, now, r, ev);
  };
}
function check(label, res, { buy = false } = {}) {
  if (!T.ok(res, `${label}: a find happened in the test`)) return;
  const n1 = res.s.bag.length, it = (res.evs.find(e => e.item && e.type !== 'goblinkill' && e.type !== 'autosell') || {}).item || res.added[0] || (res.evs.find(e => e.kept) || {}).kept || (res.evs.find(e => e.type === 'autosell') || {}).item;
  if (!buy) T.ok(n1 <= Math.max(res.n0, res.cap), `${label}: pack stays at or under its cap (${res.n0} -> ${n1}, cap ${res.cap})`);
  if (!buy) T.ok(res.evs.length > 0 || (res.ret && res.ret.items), `${label}: the player is told what happened to the find`);
  const soldSet = res.evs.filter(e => e.type === 'autosell' && isSet(e.item));
  T.ok(!soldSet.length, `${label}: no set piece auto-sold (${soldSet.map(e => e.item.rar).join(',')})`);
  const lostWorn = res.removed.filter(x => x.lk || isSet(x));
  T.ok(!lostWorn.length, `${label}: no locked or set piece removed to make room`);
  if (buy) T.ok(res.added.length > 0, `${label}: the bought item is in the pack`);
  return it;
}
for (const [k, f] of Object.entries(KINDS)) for (const pack of ['spare', 'locked']) for (const over of [0, 3]) {
  const label = `${k} kill, ${over ? 'over-full' : 'full'} pack of ${pack === 'spare' ? 'spare commons' : 'locked set pieces'}`;
  const make = () => { const s = filled(pack, over); if (k === 'goblin') s.maxFloorEver = 60; return s; };
  check(label, find(make, kill(f), k === 'foe' ? 20000 : 4000));
}

// --- finds that always happen (warlord's own drop, goblin sack): every chance hits, so the find is certain ---
for (const [k, f] of [['warlord drop', KINDS.warlord], ['goblin sack', KINDS.goblin]]) for (const pack of ['spare', 'locked']) for (const over of [0, 3]) {
  const label = `${k}, ${over ? 'over-full' : 'full'} pack of ${pack === 'spare' ? 'spare commons' : 'locked set pieces'} (certain find)`;
  const s = filled(pack, over); s.maxFloorEver = 60; const before = s.bag.slice(), n0 = s.bag.length, ev = [];
  kill(f)(s, () => 0.0001, ev);
  const added = s.bag.filter(x => !before.includes(x)), removed = before.filter(x => !s.bag.includes(x)), evs = ev.filter(e => NOTICE.has(e.type) && e.type !== 'goblinkill');
  check(label, { s, ev, evs, added, removed, gold: 0, cap: L.bagCap(s), n0 });
  T.ok(evs.length >= (k === 'warlord drop' ? 2 : 1), `${label}: the find is shown (kept, sold or left behind), never silently lost (${evs.map(e => e.type).join(',')})`);
}

// --- Expeditions coming home to a full pack ---
for (const pack of ['spare', 'locked']) {
  const label = `expedition claim, full pack of ${pack === 'spare' ? 'spare commons' : 'locked set pieces'}`;
  const res = find(() => {
    const s = filled(pack); s.maxFloorEver = 120; const x = L.expState(s, now); const o = x.offers[0];
    x.runs.push({ o, team: ['vael'], ok: true, end: now - 1, fell: [] }); return s;
  }, (s, r, ev) => { const out = L.expClaim(s, 0, now, () => 0.0001, ev); for (const it of (out && out.items) || []) if (it.sold) ev.push({ type: 'autosell', item: it }); else if (s.bag.includes(it)) ev.push({ type: 'loot', item: it }); return out; }, 5);
  check(label, res);
}

// --- Expedition finds with a Bag of Holding: never "bag full"; an auto-scrap rule says auto-scrapped (John, 2 Dec 2026) ---
for (const scrap of [false, true]) {
  const label = `expedition claim, Bag of Holding${scrap ? ' + auto-scrap on' : ''}`;
  const res = find(() => {
    const s = filled('spare', 40); s.boh = true; s.maxFloorEver = 120; s.dust = 0;
    if (scrap) s.autoScrap = { on: true, up: true, r: L.RARITIES ? L.RARITIES.slice() : ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'] };
    const x = L.expState(s, now); x.runs.push({ o: x.offers[0], team: ['vael'], ok: true, end: now - 1, fell: [] }); return s;
  }, (s, r, ev) => L.expClaim(s, 0, now, r, ev), 400);
  if (T.ok(res && res.ret && res.ret.items.length, `${label}: a find happened in the test`)) {
    const its = res.ret.items;
    T.ok(!its.some(it => it.sold || it.left), `${label}: nothing marked bag full (${its.map(it => it.rar + (it.sold ? ' sold' : it.left ? ' left' : it.scrap ? ' scrap' : '')).join(',')})`);
    const plain = its.filter(it => !L.setLike(it));
    if (scrap) T.ok(plain.every(it => it.scrap && !res.s.bag.includes(it)), `${label}: ordinary finds are marked auto-scrapped`);
    else T.ok(its.every(it => res.s.bag.includes(it)), `${label}: every find is kept`);
  }
}

// --- Hardcore: recovering the dropped pack onto a full pack ---
{
  const s = filled('spare'); s.hc = { pack: { f: 51, at: now, n: 4, items: [L.rollGear(s, 51, null, rng(5))] } };
  const n0 = s.bag.length, ev = []; L.hcRecover(s, now, ev);
  T.ok(s.bag.length === n0 + 1 && ev.some(e => e.type === 'hcpack'), 'Hardcore pack recovery: own gear comes back even on a full pack (allowed over the cap)');
}

// --- things bought (allowed over the cap, never lost) ---
{
  const s = filled('spare'); s.np = 1; s.npLog = [{ t: 1, at: now }]; s.gold = 1e15;
  for (const c of L.CRATES) { const b = s.bag.length, r = L.openCrate(s, c.id, rng(2)); if (r) T.ok(s.bag.length > b, `crate ${c.id} on a full pack: the bought gear is kept`); }
}
process.exit(T.done() ? 1 : 0);
