// NODE_PATH=infra/test/mock node infra/test/delve.test.js
// v211 the Daily Delve on the server: scores come from replaying the moves, a run can only be added to, one run per account
// per day, the board, yesterday's hour of grace, and the world boss routes in the same function still answer.
const assert = require('assert'), crypto = require('crypto'), path = require('path');
let mock = true; try { require.resolve('@aws-sdk/client-dynamodb'); } catch (e) { mock = false; }
if (!mock) { console.log('(skipped: run with NODE_PATH=infra/test/mock)'); process.exit(0); }
global.__DDB = {}; global.__KEYS = { heroes: ['pid'], boss: ['w', 's'], wallets: ['userId'] };
Object.assign(process.env, { BOSS: 'boss', HEROES: 'heroes', WALLETS: 'wallets' }); delete process.env.TRADE;
const fn = require(path.join(__dirname, '../lambda/worldboss.js')), R = require('../../lanternhold/delve.js');
const pid = sub => crypto.createHash('sha256').update('lh:' + sub).digest('hex').slice(0, 16);
const hero = (sub, name, x) => (global.__DDB.heroes = global.__DDB.heroes || new Map()).set(JSON.stringify([['pid', { S: pid(sub) }]]), Object.assign({ pid: { S: pid(sub) }, name: { S: name }, cls: { S: 'rogue' }, fl: { N: '20' } }, x));
const call = async (sub, rk, body, q) => { const r = await fn.handler({ routeKey: rk, queryStringParameters: q || {}, requestContext: { authorizer: { jwt: { claims: { sub } } } }, body: body ? JSON.stringify(body) : undefined }); return Object.assign({ st: r.statusCode }, JSON.parse(r.body)); };
let t = Date.parse('2027-01-10T12:00:00Z'); Date.now = () => t; const day = R.dayOf(t), sp = R.spec(day);
const post = (sub, m, d, q) => call(sub, 'POST /delve', { v: R.VER, d: d == null ? day : d, m }, q);
(async () => {
  hero('ann', 'Ann'); hero('bob', 'Bob'); hero('ban', 'Ban', { ban: { N: '1' } }); hero('ann#hc', 'AnnHC', { hc: { N: '1' } });
  const good = R.play(sp, 2, 0, 1).m, weak = R.play(sp, 1, 45, 3), room = good.slice(0, good.search(/[xyz]/));
  let r = await call('ann', 'GET /delve'); assert.ok(r.st === 200 && r.d === day && r.n === 0 && r.me === null && r.ver === R.VER);
  r = await post('ann', ''); assert.ok(r.ok && r.v === 0, 'a run begins with no moves'); r = await call('bob', 'GET /delve'); assert.equal(r.n, 0, 'a run with no rooms is not on the board');
  r = await post('ann', room); assert.ok(r.ok && r.v === 100, 'one room, 100 points'); r = await post('ann', room.slice(0, -1)); assert.ok(!r.ok && r.why === 'moves' && r.me.m === room, 'a move can not be taken back');
  r = await post('ann', (room[0] === 'a' ? 'g' : 'a') + room.slice(1)); assert.ok(!r.ok, 'nor changed'); r = await post('ann', room + 'q'); assert.equal(r.st, 400, 'a wrong move is refused');
  r = await post('ann', good); const sc = R.score(sp, R.replay(sp, good)); assert.ok(r.ok && r.v === sc && sc > 800 && r.board.rank === 1 && r.board.top[0].me === 1 && r.board.top[0].name === 'Ann', 'the score is worked out here'); r = await post('ann', good); assert.ok(r.ok && r.v === sc, 'sending it twice changes nothing');
  console.log('ok  runs are replayed, only added to, and scored on the server');
  t += 6e4; r = await post('bob', good); assert.ok(r.ok && r.board.rank === 2, 'a tie goes to whoever was first'); assert.ok(!('me' in r.board.top[0]) && r.board.top[1].me === 1);
  r = await post('ban', weak.m); assert.equal(r.st, 403, 'banned heroes stay off'); r = await post('nobody', weak.m); assert.equal(r.st, 403);
  r = await post('ann', '', day, { hc: '1' }); assert.ok(!r.ok && r.why === 'moves' && !r.me.hc, 'one run per account: the Hardcore hero can not run it again'); r = await call('ann', 'GET /delve', null, { hc: '1' }); assert.ok(r.me && !r.me.hc && r.rank === 1);
  r = await call('ann', 'POST /delve', { v: 99, d: day, m: '' }); assert.equal(r.why, 'version'); r = await post('ann', 'a', day + 1); assert.equal(r.why, 'late', 'not tomorrow'); r = await post('bob', 'a', day - 1); assert.equal(r.why, 'late', 'not yesterday');
  for (const d of ['x', null, 1.5]) assert.equal((await call('ann', 'POST /delve', { v: R.VER, d, m: 'a' })).st, 400); assert.equal((await call('ann', 'POST /delve', { v: R.VER, d: day, m: {} })).st, 400);
  console.log('ok  ties, bans, one run per account, wrong days and versions');
  hero('cat', 'Cat'); await post('cat', room); t = Date.parse('2027-01-11T00:30:00Z'); r = await call('cat', 'GET /delve'); assert.ok(r.d === day && r.me.m === room, 'a run begun before midnight is still open'); r = await post('cat', good); assert.ok(r.ok && r.v === sc, 'and can finish'); r = await call('cat', 'GET /delve'); assert.ok(r.d === day + 1 && r.me === null, 'then today opens');
  r = await call('cat', 'GET /delve', null, { d: String(day) }); assert.ok(r.n === 3 && r.rank === 3, 'a past day keeps its table'); for (const d of ['x', String(day + 1), String(day - 99)]) assert.equal((await call('cat', 'GET /delve', null, { d })).st, 400);
  t = Date.parse('2027-01-11T01:00:01Z'); hero('dan', 'Dan'); r = await post('bob', good + 'a', day); assert.equal(r.why, 'late');
  r = await call('ann', 'GET /boss'); assert.ok(r.st === 200 && r.w && r.me, 'the world boss still answers');
  console.log('ok  the hour after midnight, past days, and the world boss');
})().catch(e => { console.error(e); process.exit(1); });
