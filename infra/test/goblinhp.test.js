// NODE_PATH=infra/test/mock node infra/test/goblinhp.test.js
// Kyvia, Discord 15 Dec 2026: "Golden Goblin seems broken... I didn't even scratch his health." The server sized the goblin
// on the pre-v146 foe curve (150 monsters at floor + 10), ~19,000x the game's health at floor 376. The server's curve
// must match core.js, and a goblin must fall to one hero whose party deals 2 monsters' worth of its deepest floor.
const assert = require('assert'), crypto = require('crypto');
const G = require('../../lanternhold/core.js'), fh = require('../lambda/foehp');
for (let f = 11; f <= 900; f++) { const r = fh(f) / G.foeHp(f, false); assert.ok(r > 0.98 && r < 1.02, `floor ${f}: server/game health ${r}`); }
console.log('ok  the server curve matches the game on floors 11 to 900');

global.__DDB = {}; global.__KEYS = { boss: ['w', 's'], heroes: ['pid'], wallets: ['userId'], saves: ['userId'] };
Object.assign(process.env, { BOSS: 'boss', HEROES: 'heroes', WALLETS: 'wallets', SAVES: 'saves' });
const D = require('@aws-sdk/client-dynamodb'), db = new D.DynamoDBClient({});
const gulp = require('../lambda/gulp.js'), goblin = require('../lambda/goblin.js');
const pid = u => crypto.createHash('sha256').update('lh:' + u).digest('hex').slice(0, 16), N = v => ({ N: String(v) }), S = v => ({ S: v });
let now = Date.parse('2026-12-15T15:00:00Z'); Date.now = () => now;
const call = async (h, routeKey, u, body) => { const r = await h.handler({ routeKey, requestContext: { authorizer: { jwt: { claims: { sub: u } } } }, body: JSON.stringify(body || {}) }); return { code: r.statusCode, b: JSON.parse(r.body) }; };
const hero = (u, fl) => db.send(new D.PutItemCommand({ TableName: 'heroes', Item: { pid: S(pid(u)), name: S(u), cls: S('necro'), np: N(1), fl: N(fl), seen: N(now) } }));
async function hunt(heroes, dmg) { // everyone assaults every 5 minutes; returns the assaults it took, or 0 if it got away
  for (const k in global.__DDB) global.__DDB[k].clear();
  for (const [u, fl] of heroes) await hero(u, fl);
  await db.send(new D.PutItemCommand({ TableName: 'boss', Item: { w: S('gulp'), s: S('#'), stir: N(now), cyc: N(0), m: N(0), fed: N(0) } }));
  const g = (await call(gulp, 'GET /gulp', heroes[0][0])).b.gob; assert.ok(g && g.hp > 0 && g.cap > 0, 'a goblin is out, with this hero\'s cap');
  let n = 0, total = 0;
  for (; now < g.until - 2 * 6e4;) {
    now += 2 * 6e4; n++;
    for (const [u, fl] of heroes) { const r = await call(goblin, 'POST /goblin/hit', u, { id: g.id, score: dmg(fl) }); assert.equal(r.code, 200); total = r.b.total; }
    if (total >= g.hp) return n;
    now += 3 * 6e4;
  }
  return 0;
}
(async () => {
  // Kyvia's own numbers: floor 366, about 115 trillion damage a second for the 2 minutes
  assert.equal(await hunt([['kyvia', 366]], () => 115e12 * 120), 3, 'Kyvia alone needs 3 assaults');
  for (const f of [160, 231, 277, 366, 420]) assert.equal(await hunt([['a', f]], x => 1e6 * G.foeHp(x, false)), 3, `floor ${f}: even a huge hit is capped, so 3 assaults`);
  assert.equal(await hunt([['a', 366], ['b', 277]], x => 2.1 * G.foeHp(x, false)), 3, 'two heroes online, both hunting: 3 assaults each');
  assert.equal(await hunt([['a', 366]], x => 0.5 * G.foeHp(x, false)), 0, 'a party too weak for its floor still loses it');
  console.log('ok  Kyvia fells it in 3 assaults; no one in fewer; a weak party still loses it');
})().catch(e => { console.error(e); process.exit(1); });
