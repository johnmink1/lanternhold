// NODE_PATH=infra/test/mock node infra/test/v195.test.js
// v195 Auto-eat: POST /wardrobe sells u.autoeat once per account, at the price the game shows.
const assert = require('assert');
process.env.HEROES = 'heroes'; process.env.WALLETS = 'wallets'; global.__KEYS = { heroes: ['pid'], wallets: ['userId'] };
const { AUTOEAT_ITEM, AUTOEAT_COST } = require('../../lanternhold/core.js');
const D = require('@aws-sdk/client-dynamodb'), db = new D.DynamoDBClient({}), W = require('../lambda/looks.js');
const ev = (u, body) => ({ routeKey: 'POST /wardrobe', requestContext: { authorizer: { jwt: { claims: { sub: u } } } }, body: JSON.stringify(body) });
(async () => {
  const put = (u, bal) => db.send(new D.PutItemCommand({ TableName: 'wallets', Item: { userId: { S: u }, bal: { N: String(bal) }, own: { SS: ['f.plain'] } } }));
  const buy = async u => { const r = await W.handler(ev(u, { buy: AUTOEAT_ITEM })); return [r.statusCode, JSON.parse(r.body)]; };
  await put('poor', AUTOEAT_COST - 1); assert.deepEqual((await buy('poor')).map(x => x.error || x), [409, 'funds']);
  await put('rich', AUTOEAT_COST + 5); const [c, b] = await buy('rich'); assert.equal(c, 200); assert.equal(b.bal, 5); assert(b.own.includes(AUTOEAT_ITEM));
  assert.deepEqual((await buy('rich')).map(x => x.error || x), [409, 'owned']);
  console.log('ok  v195 auto-eat: costs ' + AUTOEAT_COST + ', once, and only with the Sigils');
})().catch(e => { console.error(e); process.exit(1); });
