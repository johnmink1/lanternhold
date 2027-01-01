// NODE_PATH=infra/test/mock node infra/test/siege.test.js
// Siege of the Hold (John, 1 Jan 2027): the calendar, the wall sums, what a defense may add, and the one payout.
const assert = require('assert'), crypto = require('crypto'), path = require('path');
let mock = true; try { require.resolve('@aws-sdk/client-dynamodb'); } catch (e) { mock = false; }
if (!mock) { console.log('(skipped: run with NODE_PATH=infra/test/mock)'); process.exit(0); }
global.__DDB = {}; global.__KEYS = { heroes: ['pid'], boss: ['w', 's'], wallets: ['userId'] };
Object.assign(process.env, { BOSS: 'boss', HEROES: 'heroes', WALLETS: 'wallets' }); delete process.env.TRADE;
const wb = require(path.join(__dirname, '../lambda/worldboss.js')), SG = require(path.join(__dirname, '../lambda/siege.js')), L = require(path.join(__dirname, '../../lanternhold/core.js'));
const pid = sub => crypto.createHash('sha256').update('lh:' + sub).digest('hex').slice(0, 16), D = Date.parse;
const call = async (sub, rk, body, hc) => { const r = await wb.handler({ routeKey: rk, queryStringParameters: hc ? { hc: '1' } : {}, requestContext: { authorizer: { jwt: { claims: sub ? { sub } : {} } } }, body: JSON.stringify(body || {}) }); return { c: r.statusCode, ...JSON.parse(r.body) }; };
const hero = (sub, name, x) => { const k = { S: pid(sub) }; (global.__DDB.heroes = global.__DDB.heroes || new Map()).set(JSON.stringify([['pid', k]]), { pid: k, name: { S: name }, cls: { S: 'rogue' }, fl: { N: '9' }, ...x }); };
const real = Date.now; let t = 0; Date.now = () => t;
const ID = '2027-01-29', A = D(ID), H12 = 12 * 36e5, get = (s, hc) => call(s, 'GET /siege', null, hc), hit = (s, g, w, pts, o, hc) => { t += 6e4; return call(s, 'POST /siege/defend', { id: ID, g, w, pts, ...o }, hc); }, claim = (s, id, hc) => call(s, 'POST /siege/claim', { id: id || ID }, hc);
const sig = s => { const r = (global.__DDB.wallets || new Map()).get(JSON.stringify([['userId', { S: s }]])); return r ? +r.bal.N : 100; };
(async () => {
  // the calendar: the last full Friday to Sunday of every month, the same in the game and on the server
  for (const [at, id] of [['2027-01-05', ID], ['2027-01-29', ID], ['2027-02-10', ID], ['2027-02-26', '2027-02-26'], ['2027-05-28', '2027-05-28'], ['2027-05-27T23:59:59Z', '2027-04-23'], ['2027-12-31', '2027-12-24']]) assert.equal(SG.win(D(at)).id, id, at);
  for (let d = D('2027-01-29'), m = ''; d < D('2030-01-01'); d += 216e5) { const a = SG.win(d), b = L.sgWin(d); assert.ok(a.id === b.id && a.start === b.start && a.end === b.end && SG.next(a).start === b.next, 'same calendar ' + a.id);
    const s = new Date(a.start), e = new Date(a.end - 1); assert.ok(s.getUTCDay() === 5 && e.getUTCDay() === 0 && s.getUTCMonth() === e.getUTCMonth() && new Date(a.end + 6 * 864e5).getUTCMonth() !== s.getUTCMonth(), 'last full weekend ' + a.id); m = a.id; }
  assert.ok(SG.WAVE === L.SG_WAVE && SG.WAVES === L.SG_WAVES && SG.PER === L.SG_PER && SG.NEED === L.SG_NEED && SG.MIN === L.SG_MIN); console.log('ok  the last full weekend of each month, the same on both sides');
  // the walls
  { const r = (pl, a, b, c) => ({ pl, g: [a, b, c] }); let s = SG.state([], 0); assert.deepEqual(s.gates[0], { wall: 1, fell: 0, score: 200 }); assert.equal(s.need, 220); s = SG.state([], 6); assert.ok(s.up === 0 && s.gates.every(g => g.fell), 'townsfolk alone do not hold');
    s = SG.state([r(3, 20, 0, 420)], 1); assert.ok(s.gates[0].wall === 1 && Math.abs(s.gates[1].wall - 200 / 220) < 1e-4 && s.gates[2].wall === 1 && s.need === Math.round(1.2 * 290), 'short loses the share, extra mends up to full, last wave sizes the next');
    s = SG.state([r(0, 0, 0, 0), r(0, 0, 0, 200)], 2); assert.ok(s.gates[2].wall > s.gates[0].wall, 'extra mends'); const dead = SG.state(Array(3).fill(r(90, 0, 9e3, 0)), 3); assert.ok(dead.gates[0].fell === 2 && dead.gates[0].wall === 0 && dead.gates[1].wall === 1, 'a gate falls and stays down'); }
  console.log('ok  walls: shortfall, mending, falling');
  for (const s of ['ann', 'bob', 'cat']) hero(s, s); hero('ban', 'Ban', { ban: { N: '1' } }); hero('ann#hc', 'AnnHC', { hc: { N: '1' } });
  t = A - 1e3; let r = await get('ann'); assert.ok(r.c === 200 && !r.w.live && r.w.id === ID && r.w.wave < 0 && r.n === 0 && r.prev === null && r.gates.every(g => g.wall === 1)); assert.equal((await hit('ann', 0, 0, 50, {}, 0)).c, 200); // a minute later it is open
  assert.equal((await call('', 'GET /siege')).c, 401);
  // what a defense may add
  t = A + 36e5; r = await hit('ann', 0, 0, 900); assert.ok(r.add === 100 && r.me.pts === 150 && r.me.n === 2 && r.me.k[0] === 2 && r.gates[0].score === 350 && r.need === 220, 'capped at 100');
  r = await hit('ann', 1, 0, 9); assert.ok(r.add === 0 && r.me.n === 2, 'under one rank does not count'); r = await hit('ann', 1, 0, 70.9); assert.ok(r.add === 70 && r.me.n === 3); assert.equal((await hit('ann', 1, 0, 70)).c, 429, 'three a wave');
  r = await hit('bob', 2, 0, 60); t -= 3e4; assert.equal((await hit('bob', 2, 0, 60)).c, 429, 'not two in under a minute');
  for (const x of [{ g: 3 }, { g: '0' }, { w: 7 }, { w: -1 }, { w: 1.5 }, { id: '2027-02-26' }]) assert.equal((await hit('cat', 0, 0, 50, x)).c, 400, JSON.stringify(x)); assert.equal((await hit('cat', 0, 1, 50)).c, 409, 'a wave that has not come');
  assert.equal((await hit('ban', 0, 0, 50)).c, 403); assert.equal((await hit('nobody', 0, 0, 50)).c, 403); assert.equal((await hit('ann', 0, 0, 50, {}, 1)).add, 50, 'the Hardcore hero has its own row');
  assert.equal((await hit('cat', 0, 0, 80, { iv: Array(200).fill(120), ck: 30 })).add, 50, 'a machine-even beat loses its strikes'); r = await get('cat'); assert.ok(r.n === 4 && r.waves[0] === 4 && r.top.length === 4 && r.top[0].name === 'ann' && r.top.some(x => x.hc) && !JSON.stringify(r).includes(pid('ann')), 'the board lists everyone, without ids');
  console.log('ok  a defense: 0 to 100, three a wave, real heroes only');
  // the wave turns: a late one still counts for its own wave
  t = A + H12 + 3e4; r = await hit('bob', 2, 0, 90); assert.ok(r.add === 90 && r.me.k[0] === 2 && r.w.wave === 1); t = A + H12 + 4 * 6e4; assert.equal((await hit('bob', 2, 0, 90)).c, 409, 'too late');
  for (let w = 1; w < 6; w++) { t = A + w * H12 + 6e5; for (const s of ['ann', 'bob']) for (const g of [0, 1, s === 'ann' ? 0 : 1]) { r = await hit(s, g, w, 100); assert.equal(r.c, 200, s + w + g + JSON.stringify(r.error)); } if (r.gates[2].wall === 0) assert.equal((await hit('cat', 2, w, 50)).c, 409, 'a fallen gate is closed'); }
  assert.equal((await claim('ann')).c, 409, 'not before the end'); t = A + 3 * 864e5 + 2e5; r = await get('ann'); assert.ok(!r.w.live && r.up === 2 && r.gates[2].fell > 0 && r.me.k.every(x => x === 3), JSON.stringify(r.gates));
  // paid once
  r = await claim('ann'); assert.ok(r.sig === 8 && r.h === 2 && r.up === 2 && sig('ann') === 108 && r.bal === 108, JSON.stringify(r)); r = await claim('ann'); assert.ok(r.again && r.sig === 0 && r.h === 2 && sig('ann') === 108, 'a lost answer can be asked for again, without Sigils');
  assert.equal((await claim('cat')).c, 404, 'one defense earns nothing'); assert.equal((await claim('ann', ID, 1)).c, 404);
  { const k = JSON.stringify([['s', { S: pid('ann#hc') }], ['w', { S: 'siege#' + ID }]]); global.__DDB.boss.get(k).n = { N: '4' }; r = await claim('ann', ID, 1); assert.ok(r.c === 200 && r.sig === 0 && r.h === 2 && sig('ann') === 108, 'the second hero gets gold, not Sigils'); }
  t = D('2027-02-27'); r = await get('bob'); assert.ok(r.w.id === '2027-02-26' && r.n === 0 && r.prev.id === ID && !r.prev.cl && r.prev.all); r = await claim('bob'); assert.ok(r.sig === 8 && r.gk && sig('bob') === 108, 'last month can still be collected'); assert.ok((await get('bob')).prev.cl);
  t = D('2027-03-27'); assert.equal((await claim('bob')).c, 409); assert.deepEqual(SG.pay(3, { n: 3, k: [1, 1, 1, 0, 0, 0] }), { sig: 10, h: 2, gk: false }); assert.equal(SG.pay(0, { n: 3, k: [3] }).sig, 3); assert.equal(SG.pay(3, { n: 2, k: [2] }).sig, 0);
  console.log('ok  the payout: once per account, last month included');
  Date.now = real;
})().catch(e => { console.error(e); process.exit(1); });
