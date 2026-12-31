// NODE_PATH=infra/test/mock node infra/test/v199.test.js
// v199 Ranger and Bard: sold once at the price the game shows, a hero can only show as one its wallet owns, and NPC teams
// in the Ring still draw from the first six classes.
const assert = require('assert');
Object.assign(process.env, { TABLE: 'heroes', HEROES: 'heroes', WALLETS: 'wallets' }); global.__KEYS = { heroes: ['pid'], wallets: ['userId'] };
const L = require('../../lanternhold/core.js'), F = require('../ring/fight.js');
const D = require('@aws-sdk/client-dynamodb'), db = new D.DynamoDBClient({}), W = require('../lambda/looks.js'), H = require('../lambda/heroes.js');
const call = async (h, rk, u, body) => { const r = await h.handler({ routeKey: rk, requestContext: { authorizer: { jwt: { claims: { sub: u, email: u + '@x.test' } } } }, body: JSON.stringify(body) }); return [r.statusCode, JSON.parse(r.body)]; };
(async () => {
  for (const c of ['ranger', 'bard']) {
    assert.equal(L.PAID_CLASS[c], 500, 'the game shows the server price');
    const u = 'u' + c, price = 500, hero = { name: 'Test' + c, cls: c, level: 5, floor: 5, side: 'unsworn' };
    await db.send(new D.PutItemCommand({ TableName: 'wallets', Item: { userId: { S: u }, bal: { N: String(price + 7) }, own: { SS: ['f.plain'] } } }));
    let [s, b] = await call(H, 'PUT /hero', u, hero); assert.deepEqual([s, b.error], [403, c], 'not owned, not shown');
    [s, b] = await call(W, 'POST /wardrobe', u, { buy: 'c.' + c }); assert.equal(s, 200); assert.equal(b.bal, 7); assert(b.own.includes('c.' + c));
    [s, b] = await call(W, 'POST /wardrobe', u, { buy: 'c.' + c }); assert.deepEqual([s, b.error], [409, 'owned']);
    [s, b] = await call(H, 'PUT /hero', u, hero); assert.equal(s, 200, JSON.stringify(b));
    assert(F.RBASE[c] && F.FREE[c] && F.SK.filter(x => x.c === c).length === 6);
  }
  for (let i = 0; i < 300; i++) for (const x of F.npcTeam('t' + i, i % 20)) assert(!['ranger', 'bard'].includes(x.c), 'NPC teams unchanged');
  console.log('ok  v199 classes: 500 Sigils once each, shown only when owned, NPC teams unchanged');
})().catch(e => { console.error(e); process.exit(1); });
