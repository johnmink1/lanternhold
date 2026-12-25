// NODE_PATH=infra/test/mock node infra/test/v183.test.js
// v183 Titles: PUT /profile takes a title earned in the game ('a.<id>'), still refuses bought titles you don't own and
// anything that isn't a plain id, and other players get it back from GET /looks.
const assert = require('assert'), crypto = require('crypto');
process.env.HEROES = 'heroes'; process.env.WALLETS = 'wallets';
global.__KEYS = { heroes: ['pid'], wallets: ['userId'] };
const { TITLES } = require('../../lanternhold/core.js');
const D = require('@aws-sdk/client-dynamodb'), db = new D.DynamoDBClient({});
const P = require('../lambda/profile.js'), pid = crypto.createHash('sha256').update('lh:u1').digest('hex').slice(0, 16);
const ev = (rk, body, q) => ({ routeKey: rk, requestContext: { authorizer: { jwt: { claims: { sub: 'u1' } } } }, body: body && JSON.stringify(body), queryStringParameters: q || null });
(async () => {
  await db.send(new D.PutItemCommand({ TableName: 'heroes', Item: { pid: { S: pid }, name: { S: 'Tester' } } }));
  const put = async t => { const r = await P.handler(ev('PUT /profile', { b: 'hi', t, f: '', c: '', g: '', e: [], h: [] })); return r.statusCode; };
  for (const t of TITLES) assert.equal(await put('a.' + t.id), 200, t.id);
  assert.equal(await put('a.d50'), 200); assert.equal(JSON.parse((await P.handler(ev('GET /profile'))).body).pf.t, 'a.d50');
  for (const bad of ['warden', 'dawn', 'emberchamp', 'a.', 'a.<b>', 'a.D50', 'a.toolongid1', 'x.d50', 'a.d50 ']) assert.equal(await put(bad), 400, 'refused: ' + bad);
  for (const ok of ['', 'delver']) assert.equal(await put(ok), 200, 'still fine: ' + ok);
  console.log('ok  v183 titles: every earned title is accepted, unowned and odd ones are not');
})().catch(e => { console.error(e); process.exit(1); });
