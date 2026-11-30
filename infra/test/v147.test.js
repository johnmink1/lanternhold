// NODE_PATH=infra/test/mock node infra/test/v147.test.js
// v147 audit (30 Nov 2026): NP+ waits for the finale on the server from Act Two's opening day; Crystal loot stays at
// floor 400 values; a party past the deepest open floor can be walked back.
const assert = require('assert'), crypto = require('crypto'), path = require('path');
const L = require('../../lanternhold/core.js');
(async () => {
  // ---------- core ----------
  const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Glint', 'tide'); L.setEarly(true);
  s.crystal = { at: 1, best: 0 };
  s.maxFloor = s.maxFloorEver = 400; const i400 = L.npIlvl(s, 400), g400 = L.incomeHour(s), e400 = L.embersFor(s);
  s.maxFloor = s.maxFloorEver = 650;
  assert.equal(L.npIlvl(s, 650), i400, 'Crystal gear item level stays at floor 400');
  assert.ok(L.embersFor(s) === e400, 'Crystal floors give no extra Embers');
  assert.ok(L.incomeHour(s) <= g400 * 1.2, 'Crystal gold per kill stays at floor 400');
  console.log('ok  core: Crystal loot capped at floor 400 values');
  L.setEarly(false);
  const c = L.newState(); L.startGame(c, 'multi', 'rogue', 'Edge', 'mercy'); c.maxFloor = c.maxFloorEver = 180; c.floor = 175;
  if (Date.now() < L.ACT_TWO_AT) { assert.equal(L.floorCap(c), 150); L.gotoFloor(c, L.floorCap(c)); assert.equal(c.floor, 150, 'walked back to the seal'); assert.equal(c.maxFloorEver, 180, 'deepest floor kept'); console.log('ok  core: party past the seal goes back to 150'); }

  // ---------- server: np.js ----------
  let mock = true; try { require.resolve('@aws-sdk/client-dynamodb'); } catch (e) { mock = false; }
  if (!mock) { console.log('(server part skipped: run with NODE_PATH=infra/test/mock)'); return; }
  global.__DDB = {}; global.__KEYS = { saves: ['userId'], trade: ['pk', 'sk'], heroes: ['pid'], wallets: ['userId'] };
  Object.assign(process.env, { TRADE: 'trade', HEROES: 'heroes', WALLETS: 'wallets' });
  const np = require(path.join(__dirname, '../lambda/np.js'));
  const D = require('@aws-sdk/client-dynamodb'), db = new D.DynamoDBClient({});
  const pid = x => crypto.createHash('sha256').update('lh:' + x).digest('hex').slice(0, 16);
  const ev = sub => ({ routeKey: 'POST /np', queryStringParameters: {}, requestContext: { authorizer: { jwt: { claims: { sub } } } } });
  const hero = (sub, fl) => db.send(new D.PutItemCommand({ TableName: 'heroes', Item: { pid: { S: pid(sub) }, name: { S: sub }, cls: { S: 'tank' }, fl: { N: String(fl) } } }));
  const real = Date.now, at = (t, f) => { Date.now = () => t; return f().finally(() => { Date.now = real; }); };
  await hero('a', 160); await hero('b', 160); await hero('c', 401);
  let r = await at(L.ACT_TWO_AT - 6e4, () => np.handler(ev('a'))); assert.equal(r.statusCode, 200, 'floor 151+ starts NP+ before Act Two opens: ' + r.body);
  r = await at(L.ACT_TWO_AT + 6e4, () => np.handler(ev('b'))); assert.equal(r.statusCode, 400, 'floor 160 is not enough once Act Two is open'); assert.equal(JSON.parse(r.body).error, 'floor');
  r = await at(L.ACT_TWO_AT + 6e4, () => np.handler(ev('c'))); assert.equal(r.statusCode, 200, 'floor 401 (finale beaten) starts NP+: ' + r.body);
  console.log('ok  np: floor 151 before Dec 4, floor 401 after');
})().catch(e => { console.error(e); process.exit(1); });
