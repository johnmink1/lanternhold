// The Ember Ring: Lanternhold's PvP. Fights are async, like the rest of the multiplayer: you meet another player's saved
// hero (duels) or their team of three. The server fights every one of them.
//
// v185 (John, 26 Dec 2026): Ring gear decides the fight. The hero and both teammates each wear four pieces, bought with
// Laurels or forged from blueprints. The gear belongs to the player, not the fighter, and teammates are picked by class,
// so nothing is lost when a companion leaves (New Playthrough, letting a hire go). The rules, the gear tables, the NPC
// teams and the Gauntlet are in fight.js; this file is storage and routes. Dungeon power, Sigils and real money never count.
//
// No new routes: everything rides on the existing ones.
//   GET /arena            your row, challengers with real odds, NPC teams, the Gauntlet, standings and the gear catalog
//   PUT /arena            enters or refreshes the hero (name, class, banner)
//   POST /arena/kit       { a: 'buy' | 'up' | 'bp' | 'forge' | 'scrap' | 'line' | 'save' | 'odds' }: see KIT_ACTIONS below
//   POST /arena/skill, POST /arena/loadout   the hero's Ring skills
//   POST /arena/fight     { id } a duel, { id, team: 1 } a team battle, { npc } an NPC team, { climb: 1 } the next Gauntlet stage
//
// Unlike the other functions this one is not inlined into the template; `aws cloudformation package` uploads it.
const D = require('@aws-sdk/client-dynamodb');
const crypto = require('crypto');
const F = require('./fight.js');
const { FAM, SIG, SKB, SKCOST, LO_A, LO_P, CLS, owned, loadout, stats, duel, teamFight, odds, band } = F;
const db = new D.DynamoDBClient({}), { ARENA: T, HEROES: H, WALLETS: W } = process.env;
const res = (c, b) => ({ statusCode: c, headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
const S = v => ({ S: String(v) }), N = v => ({ N: String(v) }), J = v => S(JSON.stringify(v));
const pidOf = sub => crypto.createHash('sha256').update('lh:' + sub).digest('hex').slice(0, 16);
const EMAX = 10, EINT = 30 * 6e4, START = 1000;

// ---- Seasons (v141, John 27 Nov 2026): one calendar month each (UTC); Season 1 runs from launch to the end of December 2026.
// When a season ends, every duel and team rating moves halfway back to 1,000 (best rating pk stays).
// The final duel standings are saved once as 'season#YYYY-MM'; the top 3 win the Ember Champion title and frame, the top 25
// the Season Laurel emblem (cosmetics on the wallet, so they show on the profile card). Rows reset lazily, on read.
const SEASON0 = '2026-12', AWARD = [[3, ['t.emberchamp', 'f.emberchamp', 'e.laurel']], [25, ['e.laurel']]];
const seasonOf = now => { const s = new Date(now).toISOString().slice(0, 7); return s < SEASON0 ? SEASON0 : s; };
const prevSeason = s => { let [y, m] = s.split('-').map(Number); if (--m < 1) { m = 12; y--; } return y + '-' + String(m).padStart(2, '0'); };
const seasonNo = s => { const [y, m] = s.split('-').map(Number); return (y - 2026) * 12 + m - 11; };
const seasonEnd = s => { const [y, m] = s.split('-').map(Number); return Date.UTC(y, m, 1); };
const soft = r => Math.round(START + (r - START) / 2);

// ---- Ring gear: prices and what a player owns ----
// A piece is [uid, family or signature, slot, upgrades, forged]; a blueprint is 'family.slot' or a signature's id.
// The lineup `tm` is three fighters, Front, Middle, Back: the hero { you: 1, g: [uid or 0 per slot], o: order } and two
// teammates { c: class, g, o, n: name, k: companion whose look they borrow }.
const PRICE = { buy: 120, up: [20, 40, 60, 80, 100], bp: 250, bpRare: 400, forge: 60, forgeSig: 150 };
const SCRAP = { shop: 10, forged: 25, sig: 60, up: 3 };
const GMAX = 60, DROP = 1 / 12, PITY = 15, IRON = { win: 5, loss: 2 };
const FAMS = Object.keys(FAM), BPS = FAMS.flatMap(f => [0, 1, 2, 3].map(s => f + '.' + s)), SIGS = Object.keys(SIG);
const okBp = id => BPS.includes(id) || SIGS.includes(id);
const bpPrice = id => FAM[id.split('.')[0]].shop ? PRICE.bp : PRICE.bpRare;
const scrapFor = g => (F.isSig(g[1]) ? SCRAP.sig : g[4] ? SCRAP.forged : SCRAP.shop) + SCRAP.up * g[3];
// Two blueprints a day for Laurels, the same for everybody: one of a shop family, one rarer.
const shopOf = now => { const r = F.rng(F.hash('shop:' + F.dayOf(now))), one = l => l[r() * l.length | 0]; return [one(BPS.filter(b => FAM[b.split('.')[0]].shop)), one(BPS.filter(b => !FAM[b.split('.')[0]].shop))]; };
// A blueprint the player doesn't have yet: any family piece, or with sig a signature first. null when they have them all.
const newBp = (x, rnd, sig) => { const free = l => l.filter(b => !x.bp.includes(b)), a = free(SIGS), b = free(BPS), l = sig ? (a.length ? a : b) : b; return l.length ? l[rnd() * l.length | 0] : null; };
const NO_BP = 40; // Ring iron instead, once every blueprint is known
// The free starter outfit, and the lineup of a row from before the overhaul: its old companions, by class.
const STARTER = [[1, 'keen', 0, 0, 0], [2, 'bulwark', 1, 0, 0], [3, 'bulwark', 2, 0, 0], [4, 'keen', 3, 0, 0]];
function firstLine(x) {
  const you = { you: 1, g: [1, 2, 3, 4], o: 'std' }, mate = (c, n, k) => Object.assign({ c, g: [0, 0, 0, 0], o: 'std' }, n ? { n, k } : {});
  if (Array.isArray(x.tl) && x.tl.length === 3 && x.tl.some(e => e.id === 'you')) return x.tl.map(e => e.id === 'you' ? you : mate(CLS.includes(e.c) ? e.c : 'tank', e.n, e.id));
  return x.c === 'tank' ? [you, mate('mage'), mate('healer')] : [mate('tank'), you, mate('healer')];
}
const COMP = /^(?:[a-z]{2,12}|n[0-9a-z]{1,8})$/;  // a companion id, never a player id (16 hex)
const cname = x => String(x || '').replace(/[^A-Za-z .'-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
// Checks a lineup sent by a player and returns it clean, or null: the hero once, two teammates by class, pieces the
// player owns in their own slots, no piece worn twice, one signature piece a fighter.
function cleanLine(x, t, lax) {
  if (!Array.isArray(t) || t.length !== 3 || t.filter(e => e && e.you).length !== 1) return null;
  const own = new Map(x.gi.map(g => [g[0], g])), used = new Set(), out = [];
  for (const e of t) {
    if (!e || (!e.you && !CLS.includes(e.c)) || !Array.isArray(e.g) || e.g.length !== 4) return null;
    let sig = 0; const g = [];
    for (let s = 0; s < 4; s++) {
      const u = e.g[s] | 0, p = own.get(u), ok = !u || (p && p[2] === s && !used.has(u) && !(F.isSig(p[1]) && sig));
      if (!ok && !lax) return null;
      if (!ok || !u) { g.push(0); continue; }
      used.add(u); if (F.isSig(p[1])) sig = 1; g.push(u);
    }
    const o = F.ORDER[e.o] ? e.o : 'std', n = !e.you && cname(e.n), k = !e.you && COMP.test(String(e.k || '')) ? String(e.k) : '';
    out.push(e.you ? { you: 1, g, o } : Object.assign({ c: e.c, g, o }, n ? { n } : {}, k ? { k } : {}));
  }
  return out;
}
// A row as the fight engine wants it: three fighters, or the hero alone for duels.
const MATE = { tank: 'Shieldbearer', healer: 'Mender', rogue: 'Knife', mage: 'Emberhand', necro: 'Gravecaller', paladin: 'Oathsworn', ranger: 'Pathfinder', bard: 'Troubadour' };
function team(x) {
  const own = new Map(x.gi.map(g => [g[0], g]));
  return x.tm.map(e => { const g = e.g.map(u => own.get(u)).filter(Boolean); return e.you ? { hero: 1, id: 'you', n: x.n, c: x.c, g, o: e.o, sk: x.sk, lo: x.lo } : { id: e.k || e.c, n: e.n || MATE[e.c], c: e.c, g, o: e.o }; });
}
const hero = x => team(x).find(f => f.hero);

// ---- the old Ring kit and its refund (John, 26 Dec 2026: "make sure we refund laurels") ----
// Until v185 the hero had five kit pieces (15 ranks), each companion a kit of three (10 ranks) and a full hero kit opened
// Ring Mastery. None of it counts any more.
const cost = r => 60 + 30 * r, CMAX = 10, ccost = r => 40 + 20 * r, MS = { max: 10, cost: 500 };
const ckOf = (row, id) => ((row.ck || {})[id] || '0.0.0').split('.').map(Number).slice(0, 3);
// Every Laurel spent on the old Ring kit: the hero's five pieces, every companion kit still on the row (also those of
// hires lost to a New Playthrough or let go) and Ring Mastery. Ring skills stay learned, so they are not paid back.
// It runs the first time a player's own row is loaded, together with their free starter outfit. A companion kit dropped by the 40-kit limit left no record and can't be counted.
const spent = (r, max, c) => { let t = 0; for (let i = 0; i < Math.min(max, Math.max(0, r | 0)); i++) t += c(i); return t; };
function refundOf(x) {
  const hero = (x.k || []).slice(0, 5).reduce((t, r) => t + spent(r, 15, cost), 0);
  const team = Object.keys(x.ck || {}).reduce((t, id) => t + ckOf(x, id).reduce((u, r) => u + spent(r, CMAX, ccost), 0), 0);
  const mastery = Math.min(MS.max, Math.max(0, x.ms || 0)) * MS.cost;
  return { hero, team, mastery, all: hero + team + mastery };
}
// Pays the refund and clears the old kit in one conditional write, so it can never pay twice: `rfd` (Laurels paid back)
// marks a row as done, and the write fails if the kit changed since it was read. Returns the new row item, or null when
// it was already paid or something else changed the row first (the next load tries again).
async function refund(send, table, item) {
  if (!item || item.rfd) return null;
  const v = refundOf(row0(item)), eq = [], vals = { ':z': S('0.0.0.0.0'), ':r': N(v.all), ':g': J(STARTER), ':t': J(firstLine(row0(item))) };
  for (const f of ['k', 'ck', 'ms']) if (item[f]) { eq.push(f + ' = :o' + f); vals[':o' + f] = item[f]; } else eq.push('attribute_not_exists(' + f + ')');
  try {
    return (await send(new D.UpdateItemCommand({ TableName: table, Key: { pid: item.pid }, UpdateExpression: 'SET k = :z, rfd = :r, gi = :g, tm = :t REMOVE ck, ms ADD ll :r',
      ConditionExpression: 'attribute_not_exists(rfd) AND ' + eq.join(' AND '), ExpressionAttributeValues: vals, ReturnValues: 'ALL_NEW' }))).Attributes;
  } catch (e) { if (e.name === 'ConditionalCheckFailedException') return null; throw e; }
}

// ---- storage ----
const n = (i, k, d) => i && i[k] ? +i[k].N : d;
const js = (i, k) => { try { return i && i[k] ? JSON.parse(i[k].S) : null; } catch (e) { return null; } };
const row0 = i => ({ hc: i.hc ? 1 : 0, id: i.pid.S, n: i.n.S, c: i.c.S, sd: i.sd.S, lv: n(i, 'lv', 1), m: n(i, 'm', 0), v: n(i, 'v', 0), k: (i.k ? i.k.S : '0.0.0.0.0').split('.').map(Number),
  r: n(i, 'r', START), pk: n(i, 'pk', START), w: n(i, 'w', 0), l: n(i, 'l', 0), dw: n(i, 'dw', 0), dl: n(i, 'dl', 0), ll: n(i, 'll', 0), et: n(i, 'et', 0), fd: i.fd ? i.fd.S : '',
  sk: js(i, 'sk') || {}, lo: js(i, 'lo'), rp: js(i, 'rp') || {},
  // team battles: lineup, companion kits, team rating, best, wins, losses, defense wins/losses, first team win day, repeats
  tl: js(i, 'tl'), ck: js(i, 'ck') || {}, tr: n(i, 'tr', START), tp: n(i, 'tp', START), tw: n(i, 'tw', 0), tx: n(i, 'tx', 0),
  tdw: n(i, 'tdw', 0), tdl: n(i, 'tdl', 0), tfd: i.tfd ? i.tfd.S : '', trp: js(i, 'trp') || {},
  // v141: Ring Mastery ranks (refunded in v185), the season this row's ratings belong to, last season's final ratings, season awards
  ms: n(i, 'ms', 0), sn: i.sn ? i.sn.S : SEASON0, ps: n(i, 'ps', 0), psn: i.psn ? i.psn.S : '', tps: n(i, 'tps', 0), sa: i.sa ? i.sa.SS : [],
  // v185: gear, lineup, blueprints, Ring iron, saved outfits, wins since the last blueprint found, NPC teams beaten,
  // the Gauntlet, the season whose blueprint was handed out, Laurels refunded (null until the row has moved over)
  gi: js(i, 'gi') || STARTER, tm: js(i, 'tm'), bp: js(i, 'bp') || [], fe: n(i, 'fe', 0), of: js(i, 'ou') || [], bw: n(i, 'bw', 0), nw: js(i, 'nw') || {}, ga: js(i, 'ga') || {}, sb: i.sb ? i.sb.S : '', rfd: n(i, 'rfd', null) });
const row = i => { const x = season(row0(i), Date.now()); x.tm = cleanLine(x, x.tm, true) || firstLine(x); return x; };
// A row from an older season: keep its final ratings as last season's, and move both ratings halfway back to 1,000.
function season(x, now) {
  const cur = seasonOf(now);
  if (x.sn !== cur) Object.assign(x, { ps: x.r, tps: x.tr, psn: x.sn, r: soft(x.r), tr: soft(x.tr), sn: cur });
  return x;
}
// The season fields to write with any rating change, so the stored row is in the current season too. k is the rating the
// caller writes itself ('r' or 'tr'); the other one is written here, already reset if the season changed.
const sv = (x, k) => { const o = k === 'r' ? 'tr' : 'r'; return [', sn = :sn, ps = :ps, psn = :psn, tps = :tps, ' + o + ' = :so', { ':sn': S(x.sn), ':ps': N(x.ps), ':psn': S(x.psn || '-'), ':tps': N(x.tps), ':so': N(x[o]) }]; };
// Repeat duels (John): fighting the same hero again within a day pays less each time, then nothing.
// rc (per foe, for the client): [duels in the last day, when a rematch pays something again].
const REP = [1, .5, .25, 0], REPW = 864e5;
const reps = (x, now, key) => { const o = {}, src = x[key || 'rp'] || {}; for (const k in src) { const t = src[k].filter(v => now - v < REPW); if (t.length) o[k] = t; } return o; };
const gearOf = f => f.g.map(g => g.slice(1));
// zero kit ranks, Edge and Resolve: game tabs still open from before v185 read them
const pub = x => { const h = hero(x); return { ...(x.hc ? { hc: 1 } : {}), id: x.id, n: x.n, c: x.c, sd: x.sd, lv: x.lv, r: x.r, w: x.w, l: x.l, k: [0, 0, 0, 0, 0], s: { ...stats(h), E: 0, R: 0 }, lo: loadout(x), sk: owned(x), g: gearOf(h) }; };
const fpub = f => ({ id: f.id || f.c, n: f.n, c: f.c, s: { ...stats(f), E: 0, R: 0 }, k: [0, 0, 0], lo: loadout(f), g: gearOf(f), o: f.o, hero: f.hero || 0, ...(f.hero ? { sk: owned(f) } : {}) });
// A team as others see it: the three fighters with their Ring stats and gear, plus team rating and record.
const tpub = x => ({ ...(x.hc ? { hc: 1 } : {}), id: x.id, n: x.n, c: x.c, sd: x.sd, tr: x.tr, tw: x.tw, tx: x.tx, t: team(x).map(fpub) });
const npub = x => ({ id: x.id, n: x.n, npc: 1, dif: x.dif, champ: x.champ || 0, ll: x.ll, fe: x.fe, bp: x.bp, t: x.t.map(fpub) });
const SKILLS = F.SK.map(s => ({ id: s.id, c: s.c, k: s.k, n: s.n, fx: s.fx, v: s.v, cd: s.cd || 0 }));
const TEAM = { pos: F.TPOS };
const MATCH = { beats: { tank: [], healer: [], rogue: [], mage: [], necro: [], paladin: [], ranger: [], bard: [] }, adv: 0, why: {}, nature: F.NATURE };
const CATALOG = { base: F.RBASE, fam: FAM, sig: SIG, step: F.STEP, forged: F.FORGED, upmax: F.UPMAX, upst: F.UPST, price: PRICE, scrap: SCRAP, max: GMAX, order: F.ORDER, iron: IRON };
// NPC teams beaten today and the champion beaten this week.
const beaten = (x, now) => { const a = x.nw || {}; return (a.d === F.dayOf(now) ? a.t || [] : []).concat(a.w === F.weekOf(now) ? ['w'] : []); };
// Gauntlet: this week's best and when it was reached, runs used today, the running climb's next stage (0 = no run),
// best ever, and last week's best. Rolls over by itself on Monday and at midnight, UTC.
function climb(x, now) {
  const a = x.ga || {}, w = F.weekOf(now), d = F.dayOf(now), same = a.w === w;
  return { w, b: same ? a.b || 0 : 0, t: same ? a.t || 0 : 0, s: same ? a.s || 0 : 0, d, n: a.d === d ? a.n || 0 : 0, all: a.all || 0, lw: same ? a.lw || '' : a.w || '', lb: same ? a.lb || 0 : a.b || 0 };
}
const myClimb = (x, now) => { const a = climb(x, now), s = a.s || F.climbStart(a.b); return { best: a.b, all: a.all, run: a.s, next: s, left: Math.max(0, F.RUNS - a.n), pay: s > a.b ? F.climbPay(s) : null }; };

const SIMS = 30; // fights per odds label; 15 labels a visit, about 0.05-0.2 s of processor time
// ---- what POST /arena/kit can do ----
// Each takes (row, body, now) and returns what to write: gi, bp, tm, of (new values), ll and fe (what it costs; negative
// pays out), got (for the pop-up), or { error }. 'odds' reads another row, so it lives in the handler.
const wear = (x, gi, g, at) => { if (!(at >= 0 && at < 3)) return null; const tm = JSON.parse(JSON.stringify(x.tm)); if (F.isSig(g[1])) tm[at].g = tm[at].g.map(u => { const p = gi.find(q => q[0] === u); return p && F.isSig(p[1]) ? 0 : u; }); tm[at].g[g[2]] = g[0]; return tm; };
const newPiece = (x, f, s, forged) => [x.gi.reduce((m, g) => Math.max(m, g[0]), 4) + 1, f, s, 0, forged];
const KIT_ACTIONS = {
  // a shop piece: f family, s slot, w (optional) the fighter who puts it on
  buy(x, b) {
    const f = String(b.f), s = b.s | 0;
    if (!Object.hasOwn(FAM, f) || !FAM[f].shop || !(s >= 0 && s < 4)) return { error: 'piece' };
    if (x.gi.length >= GMAX) return { error: 'full' };
    if (x.ll < PRICE.buy) return { error: 'laurels' };
    const g = newPiece(x, f, s, 0), gi = x.gi.concat([g]), tm = b.w == null ? null : wear(x, gi, g, +b.w);
    return { gi, ...(tm ? { tm } : {}), ll: PRICE.buy, got: g };
  },
  // one upgrade: u piece
  up(x, b) {
    const i = x.gi.findIndex(g => g[0] === b.u), g = x.gi[i];
    if (!g || g[3] >= F.UPMAX) return { error: 'piece' };
    const c = PRICE.up[g[3]]; if (x.ll < c) return { error: 'laurels' };
    const gi = x.gi.slice(), z = g.slice(); z[3]++; gi[i] = z;
    return { gi, ll: c, got: z };
  },
  // one of today's two blueprints: id
  bp(x, b, now) {
    const id = String(b.id); if (!shopOf(now).includes(id) || x.bp.includes(id)) return { error: 'blueprint' };
    if (x.ll < bpPrice(id)) return { error: 'laurels' };
    return { bp: x.bp.concat(id), ll: bpPrice(id), got: id };
  },
  // forge a piece from a known blueprint: id, w (optional) the fighter who puts it on
  forge(x, b) {
    const id = String(b.id); if (!okBp(id) || !x.bp.includes(id)) return { error: 'blueprint' };
    if (x.gi.length >= GMAX) return { error: 'full' };
    const sig = Object.hasOwn(SIG, id), c = sig ? PRICE.forgeSig : PRICE.forge; if (x.fe < c) return { error: 'iron' };
    const [f, s] = sig ? [id, SIG[id].slot] : [id.split('.')[0], +id.split('.')[1]], g = newPiece(x, f, s, 1), gi = x.gi.concat([g]), tm = b.w == null ? null : wear(x, gi, g, +b.w);
    return { gi, ...(tm ? { tm } : {}), fe: c, got: g };
  },
  // break a piece nobody wears down into Ring iron: u
  scrap(x, b) {
    const g = x.gi.find(g => g[0] === b.u);
    if (!g) return { error: 'piece' };
    if (x.tm.some(e => e.g.includes(g[0]))) return { error: 'worn' };
    return { gi: x.gi.filter(q => q !== g), fe: -scrapFor(g), got: scrapFor(g) };
  },
  // the lineup: tm
  line(x, b) { const tm = cleanLine(x, b.tm); return tm ? { tm } : { error: 'team' }; },
  // keep the lineup as one of three saved outfits (i, n name), or clear it (off)
  save(x, b) {
    const i = b.i | 0; if (!(i >= 0 && i < 3)) return { error: 'outfit' };
    const of = [0, 1, 2].map(k => x.of[k] || null);
    of[i] = b.off ? null : { n: cname(b.n) || 'Outfit ' + (i + 1), tm: x.tm };
    return { of };
  },
  // put a saved outfit on: i. Pieces scrapped since are left out.
  load(x, b) { const o = x.of[b.i | 0], tm = o && cleanLine(x, o.tm, true); return tm ? { tm } : { error: 'outfit' }; },
};

exports.handler = async (e) => {
  const cl = e.requestContext.authorizer && e.requestContext.authorizer.jwt && e.requestContext.authorizer.jwt.claims;
  if (!cl || !cl.sub) return res(401, { error: 1 });
  // v143 Hardcore (John, 27 Nov 2026: Hardcore gets everything Normal has): ?hc=1 is the account's Hardcore hero, its
  // own Ring row (flag hc, shown with a Hardcore tag). Ring strength never comes from dungeon power, so both modes
  // share one Ring; nothing but Laurels and Ring standing is earned here.
  const hc = (e.queryStringParameters || {}).hc === '1', me = pidOf(hc ? cl.sub + '#hc' : cl.sub), now = Date.now(), rk = e.routeKey, K = p => ({ pid: S(p) });
  let b = {}; try { b = JSON.parse(e.isBase64Encoded ? Buffer.from(e.body || '', 'base64').toString() : e.body || '{}'); } catch (x) { return res(400, { error: 1 }); }
  const get = async (t, p) => (await db.send(new D.GetItemCommand({ TableName: t, Key: K(p), ConsistentRead: true }))).Item;
  const up = (p, x, v, c) => db.send(new D.UpdateItemCommand(Object.assign({ TableName: T, Key: K(p), UpdateExpression: x, ExpressionAttributeValues: v, ReturnValues: 'ALL_NEW' }, c ? { ConditionExpression: c } : {})));
  // A season award: noted on the Ring row, and its cosmetics added to the wallet (by the hero's account) when WALLETS is set.
  const award = async (pid, s, p) => {
    await db.send(new D.UpdateItemCommand({ TableName: T, Key: K(pid), UpdateExpression: 'ADD sa :a', ConditionExpression: 'attribute_exists(pid)', ExpressionAttributeValues: { ':a': { SS: [s + ':' + p] } } })).catch(() => {});
    const items = (AWARD.find(a => p <= a[0]) || [0, []])[1], h = W && items.length && await get(H, pid);
    if (h && h.u) await db.send(new D.UpdateItemCommand({ TableName: W, Key: { userId: h.u }, UpdateExpression: 'ADD own :o', ExpressionAttributeValues: { ':o': { SS: items } } })).catch(e => console.log('award wallet', pid, e.name));
  };
  const again = (x, key) => { const rp = reps(x, now, key), o = {}; for (const k in rp) { const t = rp[k].slice().sort((x, y) => x - y); o[k] = [t.length, t[Math.max(0, t.length - REP.length + 1)] + REPW]; } return o; };
  const mine = x => x && Object.assign(pub(x), { sa: x.sa, pk: x.pk, dw: x.dw, dl: x.dl, ll: x.ll, en: Math.max(0, EMAX - Math.ceil(Math.max(0, x.et - now) / EINT)), et: x.et, rc: again(x, 'rp'), rep: REP,
    tl: x.tl || null, ck: {}, tr: x.tr, tp: x.tp, tw: x.tw, tx: x.tx, tdw: x.tdw, tdl: x.tdl, team: tpub(x).t, trc: again(x, 'trp'),
    gi: x.gi, tm: x.tm, bp: x.bp, fe: x.fe, of: x.of, rfd: x.rfd || 0, won: beaten(x, now), climb: myClimb(x, now) });
  const send = c => db.send(c);
  // The player's own row, moved over to v185 the first time it is seen: old kit refunded, starter outfit given.
  const own = async it => { if (!it || it.rfd) return it; return await refund(send, T, it) || await get(T, me); };
  const dice = () => F.rng(crypto.randomBytes(4).readUInt32LE(0));
  try {
    if (rk === 'GET /arena') {
      // v144 (John, 29 Nov 2026): Normal and Hardcore have separate Rings: lists, ranks, fights and season standings.
      const all = [];
      let k; do { const r = await db.send(new D.ScanCommand({ TableName: T, ExclusiveStartKey: k })); all.push(...(r.Items || []).filter(i => i.n)); k = r.LastEvaluatedKey; } while (k);
      const at = all.findIndex(i => i.pid.S === me);
      if (at >= 0) all[at] = await own(all[at]);
      all.splice(0, all.length, ...all.map(row).filter(x => !!x.hc === hc));
      let m = all.find(x => x.id === me), gift = null;
      const r0 = m ? m.r : START;
      // Finishing a season pays one blueprint, handed out on the first visit after it ends.
      if (m && m.psn && m.psn !== '-' && m.sb !== m.psn && m.w + m.l + m.tw + m.tx > 0) {
        const id = newBp(m, dice()), bp = id ? m.bp.concat(id) : m.bp;
        try { const a = await up(me, 'SET bp = :b, sb = :s ADD fe :f', { ':b': J(bp), ':s': S(m.psn), ':f': N(id ? 0 : NO_BP), ...(m.bp.length ? { ':o': J(m.bp) } : {}) }, m.bp.length ? 'bp = :o' : 'attribute_not_exists(bp)'); const y = row(a.Attributes); all[all.indexOf(m)] = y; m = y; gift = { bp: id, no: seasonNo(m.psn) }; } catch (e) { if (e.name !== 'ConditionalCheckFailedException') throw e; }
      }
      const cur = seasonOf(now), prev = prevSeason(cur), SK = hc ? 'season#hc#' : 'season#';
      let last = null;
      if (prev >= SEASON0) {
        // 'at' is a DynamoDB reserved word: written bare, the first visit of a new season would fail for everyone
        const rec = await get(T, SK + prev);
        if (rec) last = js(rec, 'top') || [];
        else {
          const fin = all.filter(x => x.psn === prev && x.w + x.l > 0).sort((x, y) => y.ps - x.ps || y.w - x.w).slice(0, 25).map((x, i) => ({ id: x.id, n: x.n, c: x.c, r: x.ps, p: i + 1 }));
          try {
            await db.send(new D.UpdateItemCommand({ TableName: T, Key: K(SK + prev), UpdateExpression: 'SET #t = :t, #a = :a', ConditionExpression: 'attribute_not_exists(pid)', ExpressionAttributeNames: { '#t': 'top', '#a': 'at' }, ExpressionAttributeValues: { ':t': S(JSON.stringify(fin)), ':a': N(now) } }));
            for (const f of fin) await award(f.id, prev, f.p);
          } catch (x) { if (x.name !== 'ConditionalCheckFailedException') throw x; }
          last = fin;
        }
      }
      const top = all.slice().sort((x, y) => y.r - x.r || y.w - x.w), foes = all.filter(x => x.id !== me).sort((x, y) => Math.abs(x.r - r0) - Math.abs(y.r - r0)).slice(0, 8);
      for (let i = foes.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [foes[i], foes[j]] = [foes[j], foes[i]]; }
      // team battles: nearest team rating first
      const t0 = m ? m.tr : START;
      const fought = x => x.tw + x.tx + x.tdw + x.tdl > 0, ttop = all.filter(fought).sort((x, y) => y.tr - x.tr || y.tw - x.tw);
      const tfoes = all.filter(x => x.id !== me).sort((x, y) => Math.abs(x.tr - t0) - Math.abs(y.tr - t0)).slice(0, 8);
      for (let i = tfoes.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [tfoes[i], tfoes[j]] = [tfoes[j], tfoes[i]]; }
      // Real odds: each matchup is fought out on the server. The label on a challenger is that result, not a guess.
      const mt = m && team(m), mh = m && [hero(m)], tag = (a, b, t) => m ? band(odds(a, b, t, SIMS)) : 0;
      const won = m ? beaten(m, now) : [], gw = F.weekOf(now), mc = m && myClimb(m, now);
      const npc = F.npcs(now).map(x => ({ ...npub(x), won: won.includes(x.id) ? 1 : 0, od: won.includes(x.id) ? 1 : tag(mt, x.t, true) }));
      const climbs = all.map(x => [x, climb(x, now)]), cb = climbs.filter(([, a]) => a.b > 0).sort((x, y) => y[1].b - x[1].b || x[1].t - y[1].t);
      const lastw = new Date(Date.parse(gw) - 7 * 864e5).toISOString().slice(0, 10), cl = climbs.filter(([, a]) => a.lw === lastw && a.lb > 0).sort((x, y) => y[1].lb - x[1].lb)[0];
      const cpub = ([x, a]) => ({ id: x.id, n: x.n, c: x.c, b: a.b, t: team(x).map(f => f.c) });
      const gf = mc && F.gauntlet(gw, mc.next);
      return res(200, { me: mine(m), rank: m ? top.indexOf(m) + 1 : 0, n: all.length, top: top.slice(0, 25).map(pub), foes: foes.slice(0, 4).map(x => ({ ...pub(x), od: tag(mh, [hero(x)], false) })), skills: SKILLS, skcost: SKCOST, slots: [LO_A, LO_P], match: MATCH,
        tfoes: tfoes.slice(0, 4).map(x => ({ ...tpub(x), od: tag(mt, team(x), true) })), ttop: ttop.slice(0, 25).map(tpub), trank: m && fought(m) ? ttop.indexOf(m) + 1 : 0, tn: ttop.length, tkit: TEAM,
        gear: CATALOG, shop: shopOf(now).map(id => [id, bpPrice(id)]), npc, npcEnds: [Date.parse(F.dayOf(now)) + 864e5, F.weekEnd(gw)], gift,
        climb: { ends: F.weekEnd(gw), runs: F.RUNS, foe: gf ? { t: gf.map(fpub), od: tag(mt, gf, true) } : null, top: cb.slice(0, 25).map(cpub), rank: m ? cb.findIndex(c => c[0] === m) + 1 : 0, n: cb.length, last: cl ? { n: cl[0].n, id: cl[0].id, c: cl[0].c, b: cl[1].lb } : null },
        season: { no: seasonNo(cur), ends: seasonEnd(cur), awards: AWARD.map(a => [a[0], a[1]]), last: last ? { no: seasonNo(prev), top: last.slice(0, 10) } : null } });
    }
    if (rk === 'PUT /arena') {
      // The build: the hero's name, class and banner come from the hero board. m and v (the log of dungeon damage
      // and health) are still stored for old clients but no longer count in any fight (v141).
      const h = await get(H, me), c = x => Math.max(0, Math.min(60, Math.round((+x || 0) * 10) / 10));
      if (!h || !h.name || h.ban || !!h.hc !== hc) return res(403, { error: 'hero' });
      // The team lineup as game tabs from before v185 still send it (optional): exactly the hero ('you') once and two different companions of the player's own,
      // each with class, name and the log of its own damage and health. Player heroes (16 hex ids) can never join.
      let tl = null;
      if (Array.isArray(b.tl)) {
        const ids = b.tl.map(e => e && String(e.id || ''));
        const ok = b.tl.length === 3 && ids.filter(x => x === 'you').length === 1 && new Set(ids).size === 3 &&
          b.tl.every(e => e && (e.id === 'you' || (COMP.test(String(e.id)) && CLS.includes(e.c) && cname(e.n))));
        if (!ok) return res(400, { error: 'team' });
        tl = b.tl.map(e => e.id === 'you' ? { id: 'you' } : { id: String(e.id), n: cname(e.n), c: e.c, m: c(e.m), v: c(e.v) });
      }
      const r = await up(me, 'SET n = :n, c = :c, sd = :s, lv = :l, m = :m, v = :v, t = :t, r = if_not_exists(r, :r), pk = if_not_exists(pk, :r)' + (hc ? ', hc = :hc' : '') + (tl ? ', tl = :tl, tr = if_not_exists(tr, :r), tp = if_not_exists(tp, :r)' : ''),
        Object.assign(hc ? { ':hc': N(1) } : {}, { ':n': h.name, ':c': h.cls, ':s': h.sd || S('unsworn'), ':l': h.lv, ':m': N(c(b.m)), ':v': N(c(b.v)), ':t': N(now), ':r': N(START) }, tl ? { ':tl': S(JSON.stringify(tl)) } : {}));
      return res(200, { me: mine(row(await own(r.Attributes))) });
    }
    const x = await own(await get(T, me)), my = x && row(x);
    if (!my) return res(409, { error: 'build' });
    if (rk === 'POST /arena/kit') {
      if (b.a === 'odds') {
        // Before a fight: how often this lineup beats that foe, fought out on the server, to the nearest 5%.
        const id = String(b.id || ''), n = b.npc ? F.npcs(now).find(q => q.id === String(b.npc)) : null, c = climb(my, now), y = !b.npc && !b.climb && /^[0-9a-f]{16}$/.test(id) && await get(T, id), fo = y && y.n && row(y);
        const ft = b.climb ? F.gauntlet(c.w, myClimb(my, now).next) : n ? n.t : fo ? b.team ? team(fo) : [hero(fo)] : null, tb = !!(b.team || b.npc || b.climb);
        if (!ft) return res(404, { error: 'foe' });
        const p = odds(tb ? team(my) : [hero(my)], ft, tb, 120);
        return res(200, { p: Math.min(95, Math.max(5, Math.round(p * 20) * 5)), od: band(p) });
      }
      // Kit buttons in game tabs from before v185 send no action: nothing is sold to them.
      if (!Object.hasOwn(KIT_ACTIONS, String(b.a))) return res(400, { error: 'piece' });
      const r = KIT_ACTIONS[b.a](my, b, now);
      if (r.error) return res(r.error === 'laurels' || r.error === 'iron' || r.error === 'full' ? 409 : 400, r);
      // One conditional write: the gear, blueprints and lineup must still be as they were read, and the price affordable.
      const set = [], v = {}, cond = [], add = [];
      for (const [f, val] of [['gi', r.gi], ['bp', r.bp], ['tm', r.tm], ['ou', r.of]]) if (val) { set.push(f + ' = :' + f); v[':' + f] = J(val); } // ou, not of: a reserved word in DynamoDB
      for (const f of ['gi', 'bp', 'tm']) if (x[f]) { cond.push(f + ' = :o' + f); v[':o' + f] = x[f]; } else cond.push('attribute_not_exists(' + f + ')');
      for (const [f, c] of [['ll', r.ll || 0], ['fe', r.fe || 0]]) if (c) { add.push(f + ' :d' + f); v[':d' + f] = N(-c); if (c > 0) { cond.push(f + ' >= :c' + f); v[':c' + f] = N(c); } }
      const a = await up(me, 'SET ' + set.join(', ') + (add.length ? ' ADD ' + add.join(', ') : ''), v, cond.join(' AND '));
      return res(200, { me: mine(row(a.Attributes)), got: r.got || null });
    }
    if (rk === 'POST /arena/skill') {
      // Learn a Ring skill or raise it one rank. Only skills of the hero's own class.
      const s = SKB[String(b.id || '')], o = owned(my);
      if (!s || s.c !== my.c) return res(400, { error: 'skill' });
      const r = o[s.id] || 0;
      if (r >= 3) return res(409, { error: 'max' });
      const c = SKCOST[r];
      if (my.ll < c) return res(409, { error: 'laurels' });
      const sk = Object.assign({}, my.sk, { [s.id]: r + 1 });
      const a = await up(me, 'SET sk = :s, ll = ll - :c', { ':s': S(JSON.stringify(sk)), ':c': N(c), ':o': S(JSON.stringify(my.sk)) }, 'll >= :c AND (sk = :o OR attribute_not_exists(sk))');
      return res(200, { me: mine(row(a.Attributes)) });
    }
    if (rk === 'POST /arena/loadout') {
      // The skills the hero takes into duels: abilities in priority order, then passives.
      const o = owned(my), ok = (ids, k, nn) => Array.isArray(ids) && ids.length <= nn && ids.every(id => o[id] && SKB[id].c === my.c && SKB[id].k === k) && new Set(ids).size === ids.length;
      if (!ok(b.a, 'a', LO_A) || !ok(b.p, 'p', LO_P)) return res(400, { error: 'loadout' });
      const a = await up(me, 'SET lo = :l', { ':l': S(JSON.stringify({ a: b.a, p: b.p })) });
      return res(200, { me: mine(row(a.Attributes)) });
    }
    if (rk === 'POST /arena/fight' && (b.npc || b.climb)) {
      // NPC teams and the Gauntlet: Laurels, Ring iron and blueprints, never rating. Only first wins pay (a day, a week).
      const rnd = dice(), a = climb(my, now), on = !!b.climb, foe = on ? null : F.npcs(now).find(q => q.id === String(b.npc));
      if (!on && !foe) return res(404, { error: 'foe' });
      if (!on && beaten(my, now).includes(foe.id)) return res(409, { error: 'done' });
      const start = !on || !a.s; // a running climb already paid its challenge
      if (on && start && a.n >= F.RUNS) return res(429, { error: 'runs' });
      if (start && my.et > now + (EMAX - 1) * EINT) return res(429, { error: 'tired' });
      const stage = on ? a.s || F.climbStart(a.b) : 0, ft = on ? F.gauntlet(a.w, stage) : foe.t, d = teamFight(team(my), ft, rnd);
      const best = on && d.win && stage > a.b, pay = on ? best ? F.climbPay(stage) : [0, 0, 0] : d.win ? [foe.ll, foe.fe, foe.bp] : [0, 0, 0];
      const drop = pay[2] > 0 && rnd() < pay[2], id = drop ? newBp(my, rnd, on ? stage >= 20 : foe.champ && rnd() < .5) : null, fe = pay[1] + (drop && !id ? NO_BP : 0);
      const set = [], v = { ':l': N(pay[0]), ':f': N(fe) }, cond = [], same = (f, o) => { if (x[f]) { cond.push(f + ' = :o' + f); v[':o' + f] = x[f]; } else cond.push('attribute_not_exists(' + f + ')'); };
      if (start) { set.push('et = :et'); v[':et'] = N(Math.max(my.et, now) + EINT); same('et'); }
      if (id) { set.push('bp = :bp'); v[':bp'] = J(my.bp.concat(id)); same('bp'); }
      if (on) {
        const g = { ...a, s: d.win ? stage + 1 : 0, n: a.n + (start ? 1 : 0), ...(best ? { b: stage, t: now, all: Math.max(a.all, stage) } : {}) };
        set.push('ga = :ga'); v[':ga'] = J(g); same('ga');
      } else if (d.win) {
        const k = my.nw || {}, day = F.dayOf(now), t = k.d === day ? k.t || [] : [];
        set.push('nw = :nw'); v[':nw'] = J({ d: day, t: foe.id === 'w' ? t : t.concat(foe.id), w: foe.id === 'w' ? F.weekOf(now) : k.w || '' }); same('nw');
      }
      const r = await up(me, 'SET ' + set.join(', ') + ' ADD ll :l, fe :f', v, cond.join(' AND ')), z = row(r.Attributes);
      const fb = on ? { id: 'climb', n: 'Stage ' + stage, npc: 1, t: ft.map(fpub) } : npub(foe);
      let next = null; if (on) { const s = myClimb(z, now).next, t = F.gauntlet(a.w, s); next = { t: t.map(fpub), od: band(odds(team(z), t, true, SIMS)) }; }
      return res(200, { team: 1, npc: 1, stage, best: best ? 1 : 0, win: !!d.win, log: d.log, first: d.first, tally: d.tally, dr: 0, ll: pay[0], fe, bp: id, fw: false, q: 1, a: tpub(my), b: fb, me: mine(z), next });
    }
    if (rk === 'POST /arena/fight') {
      // Another player: a duel, hero against hero, or a team battle with { team: 1 }. Each has its own rating.
      const tb = !!b.team, id = String(b.id || ''), y = /^[0-9a-f]{16}$/.test(id) && id !== me && await get(T, id), fo = y && y.n && row(y);
      if (fo && !!fo.hc !== hc) return res(403, { error: 'mode' });
      if (!fo) return res(404, { error: 'foe' });
      if (my.et > now + (EMAX - 1) * EINT) return res(429, { error: 'tired' });
      const [R, PK, FD, RP, WN, LN, DWN, DLN] = tb ? ['tr', 'tp', 'tfd', 'trp', 'tw', 'tx', 'tdw', 'tdl'] : ['r', 'pk', 'fd', 'rp', 'w', 'l', 'dw', 'dl'];
      const rnd = dice(), d = tb ? teamFight(team(my), team(fo), rnd) : duel(hero(my), hero(fo), rnd), w = d.win ? 1 : 0, ex = 1 / (1 + Math.pow(10, (fo[R] - my[R]) / 400));
      // Repeat fights against the same player within a day: full, half, a quarter, then nothing (rating, Laurels and iron).
      const rp = reps(my, now, RP), seen = (rp[id] || []).length, q = REP[Math.min(seen, REP.length - 1)];
      rp[id] = (rp[id] || []).concat(now); const ks = Object.keys(rp).sort((x, y) => Math.max(...rp[y]) - Math.max(...rp[x])).slice(0, 40), rp2 = {}; ks.forEach(k => rp2[k] = rp[k]);
      const dr = Math.round(32 * (w - ex) * q), fr = Math.round(16 * (w - ex) * q), day = F.dayOf(now), fw = w && q > 0 && my[FD] !== day;
      // Laurels are a grind on purpose (John): a duel win is 8 (up to 12 against a stronger hero), a loss 3; a team win 10 (up to 14), a loss 4; the day's first win of each kind +10.
      const ll = Math.round((w ? (tb ? 10 : 8) + Math.min(4, Math.max(0, Math.round((fo[R] - my[R]) / 50))) : tb ? 4 : 3) * q) + (fw ? 10 : 0), dl = Math.round(2 * q);
      // Ring iron, and now and then a blueprint: 1 win in 12, never more than 15 paid wins without one.
      const bw = my.bw + (w && q > 0 ? 1 : 0), drop = w && q > 0 && (rnd() < DROP * q || bw >= PITY), bp = drop ? newBp(my, rnd, rnd() < .05) : null;
      const fe = Math.round((w ? IRON.win : IRON.loss) * q) + (drop && !bp ? NO_BP : 0);
      const [sx, sv1] = sv(my, R), [fx2, sv2] = sv(fo, R);
      const a = await up(me, 'SET ' + R + ' = :r, ' + PK + ' = :pk, et = :et, ' + FD + ' = :fd, ' + RP + ' = :rp, bw = :bw' + (bp ? ', bp = :bp' : '') + sx + ' ADD ' + (w ? WN : LN) + ' :one, ll :ll, fe :fe',
        { ...sv1, ':r': N(Math.max(0, my[R] + dr)), ':pk': N(Math.max(my[PK], my[R] + dr)), ':et': N(Math.max(my.et, now) + EINT), ':fd': S(fw ? day : my[FD] || '-'), ':rp': J(rp2), ':bw': N(drop ? 0 : bw), ':one': N(1), ':ll': N(ll), ':fe': N(fe), ':o': N(my.et), ...(bp ? { ':bp': J(my.bp.concat(bp)), ...(x.bp ? { ':obp': x.bp } : {}) } : {}) },
        '(et = :o OR attribute_not_exists(et))' + (bp ? x.bp ? ' AND bp = :obp' : ' AND attribute_not_exists(bp)' : ''));
      await up(id, 'SET ' + R + ' = :r' + fx2 + ' ADD ' + (w ? DLN + ' :one' : DWN + ' :one, ll :d'), Object.assign({ ...sv2, ':r': N(Math.max(0, fo[R] - fr)), ':one': N(1) }, w ? {} : { ':d': N(dl) }));
      return res(200, { ...(tb ? { team: 1 } : {}), win: !!w, log: d.log, first: d.first, tally: d.tally, dr, ll, fe, bp, fw: !!fw, q, a: (tb ? tpub : pub)(my), b: (tb ? tpub : pub)(fo), me: mine(row(a.Attributes)) });
    }
  } catch (x) { if (x.name === 'ConditionalCheckFailedException') return res(409, { error: 'state' }); throw x; }
  return res(404, { error: 1 });
};
exports._test = { ...F, seasonOf, prevSeason, seasonNo, seasonEnd, season, row0, row, team, hero, tpub, refundOf, refund, cleanLine, firstLine, shopOf, climb, PRICE, SCRAP, BPS, KIT_ACTIONS };
