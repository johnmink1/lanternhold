// NODE_PATH=infra/test/mock node infra/test/embersboard.test.js
// v164 Embers board (John, 5 Dec 2026: "add in a leaderboard for top embers"): save.js copies Embers earned, all time
// (to spend + spent) into the hero row's hf; GET /hof ranks the top 10, Normal and Hardcore apart.
const assert = require('assert'), crypto = require('crypto'), path = require('path');
global.__DDB = {}; global.__KEYS = { saves: ['userId'], trade: ['pk', 'sk'], heroes: ['pid'], wallets: ['userId'] };
Object.assign(process.env, { TABLE: 'saves', TRADE: 'trade', HEROES: 'heroes', WALLETS: 'wallets', SAVES: 'saves', POOL: 'pool', SAVECHECK: 'log' });
const Lm = p => { const f = path.join(__dirname, '../lambda', p); delete require.cache[require.resolve(f)]; return require(f); };
const pidOf = sub => crypto.createHash('sha256').update('lh:' + sub).digest('hex').slice(0, 16);
const T = global.__DDB; T.heroes = new Map();
const key = pid => JSON.stringify([['pid', { S: pid }]]);
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok  ' + m); };
(async () => {
  // 1. save.js writes hf.em = emberSpend + emberSpent on a synced save (after an NP+ start the bonus is 0, the count is not).
  const sub = 'user-em', pid = pidOf(sub);
  T.heroes.set(key(pid), { pid: { S: pid }, u: { S: sub }, name: { S: 'Embera' }, cls: { S: 'mage' }, seen: { N: String(Date.now()) } });
  const s = { gold: 1e6, hxp: 5e6, maxFloorEver: 120, wbTok: 0, created: 1, np: 0, stats: { goldEarned: 1e9, playTime: 3600, rekindles: 9 }, bag: [], reno: {}, curios: {},
    embers: 0, emberSpend: 412.6, emberSpent: 960 };
  const save = Lm('save.js');
  const r = await save.handler({ requestContext: { http: { method: 'PUT' }, authorizer: { jwt: { claims: { sub } } } }, body: JSON.stringify({ data: JSON.stringify(s), floor: 120, created: 1, dv: 'd1', claim: 1 }) });
  ok(r.statusCode === 200, 'the save goes through');
  const hf = JSON.parse(T.heroes.get(key(pid)).hf.S);
  ok(hf.em === 1372, 'hf.em is Embers earned, all time (412 to spend + 960 spent, bonus 0): ' + hf.em);
  const s2 = Object.assign({}, s); delete s2.emberSpend; delete s2.emberSpent;
  ok(JSON.parse((await save.handler({ requestContext: { http: { method: 'PUT' }, authorizer: { jwt: { claims: { sub } } } }, body: JSON.stringify({ data: JSON.stringify(s2), floor: 120, created: 1, dv: 'd1' }) })).statusCode === 200 && T.heroes.get(key(pid)).hf.S).em === 0,
    'an old save with no Ember counts gives 0 (left off the board)');

  // 2. GET /hof: top 10 by em, biggest first, zeros left out, Hardcore apart, banned left out.
  T.heroes = new Map();
  const add = (i, em, extra) => T.heroes.set(key('p' + i), Object.assign({ pid: { S: 'p' + i }, u: { S: 'u' + i }, name: { S: 'Hero' + i }, cls: { S: 'tank' }, seen: { N: String(Date.now()) },
    c0: { N: String(1e12 + i) }, hf: { S: JSON.stringify({ g: 1, ge: 1, bk: 1, ki: 1, pt: 1, gr: 1, ft: 1, em }) } }, extra || {}));
  for (let i = 1; i <= 14; i++) add(i, i * 100);
  add(20, 0); add(21, 99999, { ban: { BOOL: true } }); add(22, 5000, { hc: { N: '1' } });
  const hof = JSON.parse((await Lm('hof.js').handler()).body);
  ok(hof.embers.length === 10 && hof.embers[0].v === 1400 && hof.embers[9].v === 500, 'top 10, biggest first: ' + hof.embers.map(x => x.v).join(','));
  ok(!hof.embers.some(x => x.name === 'Hero20' || x.name === 'Hero21' || x.name === 'Hero22'), 'zero, banned and Hardcore heroes are not on the Normal board');
  ok(hof.hc.embers.length === 1 && hof.hc.embers[0].v === 5000, 'Hardcore has its own Embers board');
  ok(hof.rich.length === 3 && hof.kills.length === 3, 'the other records still show 3');
  console.log(n + ' passed');
})().catch(e => { console.error(e); process.exit(1); });
