// NODE_PATH=infra/test/mock node infra/test/ring.gear.test.js
// v185 Ember Ring overhaul: starter outfit and refund on the first visit, shop, upgrades, blueprints, forging, lineups,
// saved outfits, NPC teams, the Gauntlet and its board, and that nothing can be bought, forged or won twice.
const assert = require('assert'), crypto = require('crypto'), path = require('path');
global.__DDB = {}; global.__KEYS = { arena: ['pid'], heroes: ['pid'], wallets: ['userId'] };
Object.assign(process.env, { ARENA: 'arena', HEROES: 'heroes', WALLETS: 'wallets' });
const ring = require(path.join(__dirname, '../ring/index.js')), R = ring._test, T = global.__DDB;
const pid = s => crypto.createHash('sha256').update('lh:' + s).digest('hex').slice(0, 16), key = s => JSON.stringify([['pid', { S: pid(s) }]]);
let now = Date.parse('2026-12-30T12:00:00Z'); Date.now = () => now; // a Wednesday
const raw = async (sub, routeKey, body) => { const r = await ring.handler({ routeKey, requestContext: { authorizer: { jwt: { claims: { sub } } } }, body: JSON.stringify(body || {}) }); return [r.statusCode, JSON.parse(r.body)]; };
const ok = async (...a) => { const [c, b] = await raw(...a); assert.equal(c, 200, a[1] + ' ' + JSON.stringify(a[2]) + ' ' + JSON.stringify(b)); return b; };
const no = async (code, err, ...a) => { const [c, b] = await raw(...a); assert.equal(c, code, JSON.stringify(b)); assert.equal(b.error, err); };
const row = s => T.arena.get(key(s)), set = (s, o) => { for (const k in o) row(s)[k] = typeof o[k] === 'number' ? { N: '' + o[k] } : { S: typeof o[k] === 'string' ? o[k] : JSON.stringify(o[k]) }; };
const kit = (b, s) => ok(s || 'a', 'POST /arena/kit', b);
(async () => {
  T.heroes = new Map(); T.arena = new Map(); T.wallets = new Map();
  for (const [s, c] of [['a', 'necro'], ['b', 'tank'], ['c', 'mage']]) T.heroes.set(key(s), { pid: { S: pid(s) }, u: { S: s }, name: { S: 'Hero' + s }, cls: { S: c }, lv: { N: '50' } });
  // an old row: hero kit 2 ranks (150), a lost hire's kit 1 rank (40), a lineup with two companions
  T.arena.set(key('a'), { pid: { S: pid('a') }, n: { S: 'Heroa' }, c: { S: 'necro' }, sd: { S: 'x' }, ll: { N: '10' }, k: { S: '2.0.0.0.0' }, ck: { S: '{"nlost1":"1.0.0"}' }, tl: { S: '[{"id":"moss","n":"Moss","c":"healer"},{"id":"you"},{"id":"nblntfk","n":"Mirela","c":"rogue"}]' } });
  let g = await ok('a', 'GET /arena');
  assert.equal(g.me.ll, 200); assert.equal(g.me.rfd, 190); assert.equal(g.me.gi.length, 4);
  assert.deepEqual(g.me.tm.map(e => e.you ? 'you' : e.c + ' ' + e.n), ['healer Moss', 'you', 'rogue Mirela']); assert.equal(g.me.tm[1].g.length, 4);
  g = await ok('a', 'GET /arena'); assert.equal(g.me.ll, 200);
  await ok('b', 'PUT /arena', {}); g = await ok('b', 'GET /arena');
  assert.equal(g.me.rfd, 0); assert.equal(g.me.gi.length, 4); assert.equal(g.me.team.length, 3); assert.equal(g.foes.length, 1); assert.equal(g.tfoes.length, 1);
  assert.ok([-1, 0, 1].includes(g.foes[0].od)); assert.equal(g.foes[0].g.length, 4);
  console.log('ok  first visit: refund once, starter outfit, old companions become teammates by class, new players can fight at once');

  // ---- shop, upgrades, lineup ----
  set('a', { ll: 1000 });
  let r = await kit({ a: 'buy', f: 'stone', s: 1, w: 0 }); const helm = r.got[0];
  assert.equal(r.me.ll, 880); assert.equal(r.me.tm[0].g[1], helm); assert.deepEqual(r.got.slice(1), ['stone', 1, 0, 0]);
  await no(400, 'piece', 'a', 'POST /arena/kit', { a: 'buy', f: 'thorn', s: 1 }); await no(400, 'piece', 'a', 'POST /arena/kit', { a: 'buy', f: 'keen', s: 4 });
  await no(400, 'piece', 'a', 'POST /arena/kit', { a: 'buy', f: '__proto__', s: 1 }); await no(400, 'piece', 'a', 'POST /arena/kit', { a: 'constructor' }); await no(400, 'piece', 'a', 'POST /arena/kit', { p: 0 }); await no(400, 'piece', 'a', 'POST /arena/kit', { cid: 'moss', p: 0 });
  for (let i = 0; i < 5; i++) r = await kit({ a: 'up', u: helm });
  assert.equal(r.me.ll, 580); assert.equal(r.got[3], 5); await no(400, 'piece', 'a', 'POST /arena/kit', { a: 'up', u: helm });
  set('a', { ll: 19 }); await no(409, 'laurels', 'a', 'POST /arena/kit', { a: 'up', u: 1 }); await no(409, 'laurels', 'a', 'POST /arena/kit', { a: 'buy', f: 'keen', s: 0 });
  const tm = r.me.tm, L = f => { const t = JSON.parse(JSON.stringify(tm)); f(t); return { a: 'line', tm: t }; };
  await no(400, 'team', 'a', 'POST /arena/kit', L(t => { t[2].g[1] = helm; }));      // one piece on two fighters
  await no(400, 'team', 'a', 'POST /arena/kit', L(t => { t[2].g[0] = 99; }));        // a piece they don't own
  await no(400, 'team', 'a', 'POST /arena/kit', L(t => { t[1].g[0] = 2; t[1].g[1] = 0; })); // a helm in the weapon slot
  await no(400, 'team', 'a', 'POST /arena/kit', L(t => { t[1] = t[0]; }));           // no hero
  await no(400, 'team', 'a', 'POST /arena/kit', L(t => { t[0].c = 'dragon'; }));
  r = await kit(L(t => { t[0] = { c: 'tank', g: [0, helm, 0, 0], o: 'guard', n: 'Moss<b>', k: 'moss' }; }));
  assert.deepEqual(r.me.tm[0], { c: 'tank', g: [0, helm, 0, 0], o: 'guard', n: 'Mossb', k: 'moss' });
  assert.equal(r.me.gi.length, 5); console.log('ok  shop, upgrades and lineups: prices, slots, ownership and one piece per fighter all checked');

  // ---- saved outfits ----
  r = await kit({ a: 'save', i: 1, n: 'Anti tank' }); assert.equal(r.me.of[1].n, 'Anti tank');
  await kit({ a: 'line', tm: tm.map(e => ({ ...e, g: [0, 0, 0, 0] })) });
  r = await kit({ a: 'scrap', u: helm }); assert.equal(r.got, 25); assert.equal(r.me.fe, 25); assert.equal(r.me.gi.length, 4);
  r = await kit({ a: 'load', i: 1 }); assert.deepEqual(r.me.tm[0].g, [0, 0, 0, 0]); assert.deepEqual(r.me.tm[1].g, [1, 2, 3, 4]);
  await no(400, 'worn', 'a', 'POST /arena/kit', { a: 'scrap', u: 1 }); await no(400, 'outfit', 'a', 'POST /arena/kit', { a: 'load', i: 0 });
  console.log('ok  saved outfits come back, without pieces scrapped since; worn pieces can’t be scrapped');

  // ---- blueprints and forging ----
  const [cheap, rare] = R.shopOf(now); assert.notEqual(cheap, rare);
  await no(409, 'laurels', 'a', 'POST /arena/kit', { a: 'bp', id: rare }); set('a', { ll: 700 });
  r = await kit({ a: 'bp', id: rare }); assert.equal(r.me.ll, 300); assert.deepEqual(r.me.bp, [rare]); await no(400, 'blueprint', 'a', 'POST /arena/kit', { a: 'bp', id: rare });
  await no(400, 'blueprint', 'a', 'POST /arena/kit', { a: 'bp', id: R.BPS.find(b => b !== rare && b !== cheap) });
  await no(409, 'iron', 'a', 'POST /arena/kit', { a: 'forge', id: rare }); await no(400, 'blueprint', 'a', 'POST /arena/kit', { a: 'forge', id: 'dawnbell' });
  set('a', { fe: 400, bp: [rare, 'dawnbell', 'quickglass', 'headsman'] });
  r = await kit({ a: 'forge', id: rare }); assert.equal(r.me.fe, 340); assert.equal(r.got[4], 1); assert.equal(r.got[1] + '.' + r.got[2], rare);
  r = await kit({ a: 'forge', id: 'dawnbell', w: 1 }); assert.equal(r.me.fe, 190); assert.equal(r.me.tm[1].g[3], r.got[0]);
  r = await kit({ a: 'forge', id: 'headsman', w: 1 }); assert.equal(r.me.tm[1].g[0], r.got[0]); assert.equal(r.me.tm[1].g[3], 0, 'one signature piece a fighter');
  const two = r.me.tm, bell = r.me.gi.find(g => g[1] === 'dawnbell')[0]; two[1].g[3] = bell; await no(400, 'team', 'a', 'POST /arena/kit', { a: 'line', tm: two });
  set('a', { gi: Array.from({ length: 60 }, (_, i) => [i + 1, 'keen', 0, 0, 0]), ll: 500, tm: '' }); await no(409, 'full', 'a', 'POST /arena/kit', { a: 'buy', f: 'keen', s: 0 });
  console.log('ok  blueprints: only today’s two are for sale; forging needs the blueprint and the iron; one signature a fighter; 60 pieces at most');

  // two devices at once: one purchase, one payment
  T.arena.delete(key('a')); await ok('a', 'PUT /arena', {}); set('a', { ll: 120 });
  const both = await Promise.all([raw('a', 'POST /arena/kit', { a: 'buy', f: 'keen', s: 0 }), raw('a', 'POST /arena/kit', { a: 'buy', f: 'keen', s: 0 })]);
  assert.deepEqual(both.map(b => b[0]).sort(), [200, 409]); assert.equal(+row('a').ll.N, 0); assert.equal(JSON.parse(row('a').gi.S).length, 5);
  console.log('ok  the same purchase from two devices goes through once');

  // ---- fights with players ----
  const strong = () => { const gi = []; for (let f = 0; f < 3; f++) for (let s = 0; s < 4; s++) gi.push([gi.length + 1, ['bulwark', 'blood', 'grave'][f], s, 5, 1]); return { gi, tm: [{ c: 'tank', g: [1, 2, 3, 4], o: 'std' }, { you: 1, g: [5, 6, 7, 8], o: 'std' }, { c: 'healer', g: [9, 10, 11, 12], o: 'std' }] }; };
  set('a', { ...strong(), et: 0, bw: 14 });
  let won = 0, bp = 0; for (let i = 0; i < 12; i++) { set('a', { et: 0, trp: {}, bw: 14 }); const f = await ok('a', 'POST /arena/fight', { id: pid('b'), team: 1 }); assert.equal(f.b.t.length, 3); assert.ok(f.tally); if (f.win) { won++; assert.ok(f.bp, 'the 15th win without a blueprint pays one'); assert.equal(f.fe, 5); assert.ok(f.ll >= 10); } else assert.equal(f.fe, 2); }
  assert.ok(won >= 8, 'a full forged team beats a starter team (' + won + '/12)'); assert.equal(new Set(JSON.parse(row('a').bp.S)).size, won);
  let f = await ok('a', 'POST /arena/fight', { id: pid('b') }); assert.equal(f.log[0].length, 7); assert.equal(f.a.g.length, 4);
  for (let i = 0; i < 4; i++) { set('a', { et: 0 }); f = await ok('a', 'POST /arena/fight', { id: pid('b') }); } assert.equal(f.q, 0); assert.equal(f.ll, 0); assert.equal(f.fe, 0); assert.equal(f.bp, null);
  await no(404, 'foe', 'a', 'POST /arena/fight', { id: pid('zz') }); set('a', { et: now + 20 * 18e5 }); await no(429, 'tired', 'a', 'POST /arena/fight', { id: pid('b') }); set('a', { et: 0 });
  let o = await kit({ a: 'odds', id: pid('b'), team: 1 }); assert.ok(o.p > 65 && o.od === 1); o = await kit({ a: 'odds', id: pid('a'), team: 1 }, 'b'); assert.ok(o.p < 35 && o.od === -1);
  console.log('ok  player fights pay iron and blueprints, a win at least every 15; rematches fade to nothing; odds see gear');

  // ---- NPC teams ----
  g = await ok('a', 'GET /arena'); assert.equal(g.npc.length, 6); assert.deepEqual(g.npc.map(n => n.id), ['d0', 'd1', 'd2', 'd3', 'd4', 'w']);
  const rat = g.me.tr; let ll = g.me.ll;
  do { set('a', { et: 0 }); f = await ok('a', 'POST /arena/fight', { npc: 'd0' }); } while (!f.win);
  assert.equal(f.ll, 8); assert.equal(f.me.ll, ll + 8); assert.equal(f.me.tr, rat); assert.deepEqual(f.me.won, ['d0']); await no(409, 'done', 'a', 'POST /arena/fight', { npc: 'd0' });
  set('a', { nw: { d: '2026-12-30', t: ['d0'], w: '2026-12-28' } }); await no(409, 'done', 'a', 'POST /arena/fight', { npc: 'w' });
  now += 864e5; g = await ok('a', 'GET /arena'); assert.deepEqual(g.me.won, ['w'], 'daily teams are back, the champion waits for Monday'); await no(404, 'foe', 'a', 'POST /arena/fight', { npc: 'd9' });
  assert.notDeepEqual(R.npcs(now)[0].t, R.npcs(now - 864e5)[0].t); assert.deepEqual(R.npcs(now)[5], R.npcs(now - 864e5)[5]);
  console.log('ok  NPC teams: no rating, each pays once a day, the champion once a week');

  // ---- the Gauntlet ----
  g = await ok('a', 'GET /arena'); assert.equal(g.me.climb.next, 1); assert.equal(g.me.climb.left, 3); assert.equal(g.climb.foe.t.length, 3);
  set('a', { et: 0, ga: '' }); ll = g.me.ll; let runs = 0, best = 0, paid = 0;
  while (runs < 3) { let first = true; for (;;) { const et = +row('a').et.N; f = await ok('a', 'POST /arena/fight', { climb: 1 }); assert.equal(+row('a').et.N > et, first, 'only the first stage of a run costs a challenge'); first = false;
    assert.equal(f.best, f.win && f.stage > best ? 1 : 0); if (f.best) best = f.stage; else assert.equal(f.ll, 0); paid += f.ll; if (!f.win) break; assert.equal(f.me.climb.run, f.stage + 1); assert.equal(f.next.t.length, 3); } runs++; assert.equal(f.me.climb.run, 0); assert.equal(f.me.climb.next, Math.max(1, best - 4)); }
  assert.ok(best >= 4, 'a full forged team climbs past the start (' + best + ')'); assert.equal(f.me.ll, ll + paid); await no(429, 'runs', 'a', 'POST /arena/fight', { climb: 1 });
  // the board: best stage first, earlier wins a tie; last week's winner stays on show; a new week starts everyone over
  await ok('c', 'PUT /arena', {}); const w = R.weekOf(now), ga = (b, t, ww) => ({ w: ww || w, b, t, s: 0, d: '', n: 0, all: b });
  set('a', { ga: ga(7, 200) }); set('b', { ga: ga(9, 300) }); set('c', { ga: ga(7, 100) });
  g = await ok('a', 'GET /arena'); assert.deepEqual(g.climb.top.map(t => [t.n, t.b]), [['Herob', 9], ['Heroc', 7], ['Heroa', 7]]); assert.equal(g.climb.rank, 3);
  set('a', { bp: ['keen.0'] });
  now += 7 * 864e5; g = await ok('a', 'GET /arena'); assert.equal(g.climb.top.length, 0); assert.equal(g.climb.last.n, 'Herob'); assert.equal(g.climb.last.b, 9); assert.equal(g.me.climb.best, 0); assert.equal(g.me.climb.all, 7); assert.equal(g.me.climb.next, 1);
  console.log('ok  the Gauntlet: one challenge a run, 3 runs a day, ends at the first loss, stages pay once a week, board resets on Monday');
  // that was the first visit in January: the finished season pays one blueprint, once
  assert.ok(g.gift && g.gift.bp !== 'keen.0'); assert.equal(g.gift.no, 1); assert.equal(g.me.bp.length, 2);
  g = await ok('a', 'GET /arena'); assert.equal(g.gift, null); assert.equal(g.me.bp.length, 2);
  console.log('ok  finishing a season pays one blueprint, once');
})().catch(e => { console.error(e); process.exit(1); });
