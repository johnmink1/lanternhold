// NODE_PATH=infra/test/mock node infra/test/v184.test.js
// v184 player profiles: GET /heroes?v=<pid> and ?n=<name>&m=&c= return one hero as a stranger sees it. Hidden parts never
// leave the server (build card included), banned heroes don't show, and Normal and Hardcore heroes with one name differ.
const assert = require('assert'), crypto = require('crypto');
Object.assign(process.env, { TABLE: 'heroes', WALLETS: 'wallets' });
global.__KEYS = { heroes: ['pid'], wallets: ['userId'] };
const D = require('@aws-sdk/client-dynamodb'), db = new D.DynamoDBClient({}), H = require('../lambda/heroes.js');
const pid = s => crypto.createHash('sha256').update('lh:' + s).digest('hex').slice(0, 16), S = s => ({ S: s }), N = n => ({ N: String(n) });
const ps = { s: { d: 5, h: 6, hl: 0 }, g: [['main', 'Lamp Staff', 'epic', 3]], r: { k: 1, b: 1, c: 1, t: 1, f: 1, rk: 0 }, pa: [['Moss', 'healer']], pt: ['ember', 'epic', 2] };
const add = (u, name, cls, h, x) => db.send(new D.PutItemCommand({ TableName: 'heroes', Item: Object.assign({ pid: S(pid(u)), name: S(name), cls: S(cls), lv: N(90), fl: N(120), np: N(2), seen: N(Date.now()), wl: S('Cmdr'), wv: N(1),
  bp: S('{"d":5,"h":6,"hl":0,"pc":0,"t":2}'), ps: S(JSON.stringify(ps)), pf: S(JSON.stringify({ b: 'my bio', e: ['x'], t: 'delver', h })) }, x || {}) }));
const get = async q => { const r = await H.handler({ routeKey: 'GET /heroes', queryStringParameters: q, requestContext: { authorizer: { jwt: { claims: { sub: 'viewer' } } } } }); assert.equal(r.statusCode, 200); return JSON.parse(r.body); };
(async () => {
  await add('a', 'Kyvia', 'rogue', []); await add('b', 'Hidden-One', 'mage', ['fl', 'np', 'on', 'st', 'gr', 'rc', 'pa', 'b', 'e', 'w']);
  await add('a#hc', 'Kyvia', 'tank', [], { hc: N(1) }); await add('c', 'Twin', 'mage', []); await add('d', 'Twin', 'necro', []); await add('e', 'Same', 'mage', []); await add('f', 'Same', 'mage', []);
  await add('g', 'Banned', 'mage', [], { ban: N(1) });
  let h = (await get({ p: '1', v: pid('a'), ids: pid('a') })).hero;
  assert.ok(h.name === 'Kyvia' && h.floor === 120 && h.np === 2 && h.ps.g.length === 1 && h.pf.b === 'my bio' && h.w === 'Cmdr' && !h.hc); assert.equal(h.bp, null);
  for (const q of [{ v: pid('b') }, { n: 'hidden one', m: 'n' }]) {
    h = (await get(q)).hero; assert.equal(h.name, 'Hidden-One');
    assert.ok(!h.floor && !h.np && !h.on && !h.w && !h.pf.b && !h.pf.e.length && !('h' in h.pf) && h.bp === null, 'hidden looks');
    assert.deepEqual(h.ps, {}, 'hidden showcase');
  }
  // v209: the walking pet. Hidden with the party (above); a made-up one is dropped, and the pet's name never gets in.
  assert.deepEqual((await get({ v: pid('a') })).hero.ps.pt, ['ember', 'epic', 2], 'the pet shows');
  const put = async pt => { await add('z', 'Petter', 'mage', []); const r = await H.handler({ routeKey: 'PUT /hero', body: JSON.stringify({ name: 'Petter', cls: 'mage', level: 5, floor: 5, ps: Object.assign({}, ps, { pt }) }), requestContext: { authorizer: { jwt: { claims: { sub: 'z' } } } } }); assert.equal(r.statusCode, 200, r.body); return (await get({ v: pid('z') })).hero.ps.pt; };
  assert.deepEqual(await put(['shade', 'legend', 9, 'Rudename']), ['shade', 'legend', 2]);
  for (const bad of [['<b>', 'epic', 1], ['ember', 'nope', 1], 'ember', [], null]) assert.equal(await put(bad), undefined, JSON.stringify(bad));
  h = (await get({ n: 'Kyvia', m: 'hc', c: 'tank' })).hero; assert.ok(h.hc === 1 && h.cls === 'tank');
  h = (await get({ n: 'Kyvia', m: 'n' })).hero; assert.equal(h.cls, 'rogue');
  assert.equal((await get({ v: pid('a#hc') })).hero.hc, 1, 'a chat id works across modes');
  assert.equal((await get({ n: 'Twin', c: 'necro' })).hero.id, pid('d'), 'class tells two old namesakes apart');
  for (const q of [{ n: 'Same', c: 'mage' }, { n: 'Nobody' }, { n: 'Banned' }, { v: pid('g') }, { v: 'zz' }, { v: pid('nope') }]) assert.equal((await get(q)).hero, null, JSON.stringify(q));
  assert.ok(Array.isArray((await get({})).heroes), 'the guild board still works');
  console.log('ok  v184 profiles: by id and by name, hidden parts stay on the server');
})().catch(e => { console.error(e); process.exit(1); });
