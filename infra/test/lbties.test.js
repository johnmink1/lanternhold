// NODE_PATH=infra/test/mock node infra/test/lbties.test.js
// v165 board ties (Kyvia, 5 Dec 2026: "as people tie your score/value, they get placed ahead of you. I had 28 feats and
// was in first for ages, then someone else got 28 and jumped to first"). Ties used to go to whoever STARTED first.
// Now save.js keeps hf.fa (when the hero reached their feat count) and GET /hof breaks feat ties by it.
const assert = require('assert'), crypto = require('crypto'), path = require('path');
global.__DDB = {}; global.__KEYS = { saves: ['userId'], trade: ['pk', 'sk'], heroes: ['pid'], wallets: ['userId'] };
Object.assign(process.env, { TABLE: 'saves', TRADE: 'trade', HEROES: 'heroes', WALLETS: 'wallets', SAVES: 'saves', POOL: 'pool', SAVECHECK: 'log' });
const Lm = p => { const f = path.join(__dirname, '../lambda', p); delete require.cache[require.resolve(f)]; return require(f); };
const pidOf = sub => crypto.createHash('sha256').update('lh:' + sub).digest('hex').slice(0, 16);
const T = global.__DDB; T.heroes = new Map();
const key = pid => JSON.stringify([['pid', { S: pid }]]);
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok  ' + m); };
(async () => {
  // 1. save.js: fa = newest non-hidden feat time, never in the future, 0 with no feats.
  const sub = 'user-ft', pid = pidOf(sub), now = Date.now();
  T.heroes.set(key(pid), { pid: { S: pid }, u: { S: sub }, name: { S: 'Kyv' }, cls: { S: 'rogue' }, seen: { N: String(now) } });
  const base = { gold: 1, hxp: 1, maxFloorEver: 10, created: 1, np: 0, stats: {}, bag: [], reno: {}, curios: {} };
  const save = Lm('save.js'), put = sv => save.handler({ requestContext: { http: { method: 'PUT' }, authorizer: { jwt: { claims: { sub } } } }, body: JSON.stringify({ data: JSON.stringify(sv), floor: 10, created: 1, dv: 'd1', claim: 1 }) });
  ok((await put(Object.assign({}, base, { feats: { a: now - 5000, b: now - 9000, dawn: now - 10 } }))).statusCode === 200, 'the save goes through');
  let hf = JSON.parse(T.heroes.get(key(pid)).hf.S);
  ok(hf.ft === 2 && hf.fa === now - 5000, 'fa = newest feat time, the hidden Dawn feat left out: ' + (hf.fa - now));
  await put(Object.assign({}, base, { feats: { a: now + 864e5 * 30 } })); hf = JSON.parse(T.heroes.get(key(pid)).hf.S);
  ok(hf.fa <= Date.now(), 'a feat time in the future is capped at now');
  await put(Object.assign({}, base, { feats: {} })); hf = JSON.parse(T.heroes.get(key(pid)).hf.S);
  ok(hf.fa === 0 && hf.ft === 0, 'no feats: fa 0');

  // 1b. v166 (review): the board uses the server's own time (fas), so an edited feat date cannot win a tie.
  T.heroes.set(key(pid), { pid: { S: pid }, u: { S: sub }, name: { S: 'Kyv' }, cls: { S: 'rogue' }, seen: { N: String(now) } });
  await put(Object.assign({}, base, { feats: { a: now - 5000, b: now - 9000 } }));
  let row = T.heroes.get(key(pid)); ok(+row.ftc.N === 2 && +row.fas.N === now - 5000, 'first sight takes the save time once: ftc 2, fas = newest feat');
  await put(Object.assign({}, base, { feats: { a: 1000, b: 1000 } })); row = T.heroes.get(key(pid));
  ok(+row.fas.N === now - 5000, 'editing the feat dates back does not move fas');
  const t1 = Date.now(); await put(Object.assign({}, base, { feats: { a: 1000, b: 1000, c: 1000 } })); row = T.heroes.get(key(pid));
  ok(+row.ftc.N === 3 && +row.fas.N >= t1, 'a new feat is stamped with the server clock, not the forged date');

  // 2. GET /hof: equal feat counts rank by who reached it first, not who started first.
  // (2b below: a server-stamped fas wins over the save's fa.)
  T.heroes = new Map();
  const add = (i, ft, c0, fa) => T.heroes.set(key('p' + i), { pid: { S: 'p' + i }, u: { S: 'u' + i }, name: { S: 'Hero' + i }, cls: { S: 'tank' }, seen: { N: String(now) },
    c0: { N: String(c0) }, hf: { S: JSON.stringify(Object.assign({ g: 1, ge: 1, bk: 1, ki: 1, pt: 1, gr: 1, ft }, fa ? { fa } : {})) } });
  add(1, 28, 2e12, now - 864e5 * 3);   // Kyvia: started later, reached 28 three days ago
  add(2, 28, 1e12, now - 3600e3);      // started earlier, reached 28 an hour ago
  add(3, 27, 5e11, now - 864e5 * 9);
  add(4, 28, 3e11);                    // old server row with no fa: falls back to the start time
  let hof = JSON.parse((await Lm('hof.js').handler()).body);
  ok(hof.feats.map(x => x.name).join() === 'Hero4,Hero1,Hero2', 'ties go to who got there first: ' + hof.feats.map(x => x.name + ':' + x.v).join(' '));
  T.heroes.delete(key('p4'));
  hof = JSON.parse((await Lm('hof.js').handler()).body);
  ok(hof.feats[0].name === 'Hero1' && hof.feats[1].name === 'Hero2' && hof.feats[2].v === 27, 'Kyvia stays first when someone ties her later');
  ok(hof.rich.length === 3, 'other records unchanged');
  T.heroes.get(key('p2')).fas = { N: String(now - 864e5 * 5) }; // server saw Hero2 reach 28 five days ago, whatever hf.fa says
  hof = JSON.parse((await Lm('hof.js').handler()).body);
  ok(hof.feats[0].name === 'Hero2', 'the server-stamped time (fas) wins over the save time: ' + hof.feats.map(x => x.name).join());
  console.log(n + ' passed');
})().catch(e => { console.error(e); process.exit(1); });
