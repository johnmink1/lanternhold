// A small Ember Ring world for the UI checks: the real server code (infra/ring) on the in-memory DynamoDB stand-in, with a
// few rivals. `handle(sub)` answers the game's /arena calls as that account.
const crypto = require('crypto'), path = require('path'), Module = require('module');
Object.assign(process.env, { ARENA: 'arena', HEROES: 'heroes', WALLETS: 'wallets' });
global.__DDB = global.__DDB || {}; global.__KEYS = { arena: ['pid'], heroes: ['pid'], wallets: ['userId'] };
// the ring folder requires the AWS SDK by name; here that is the stand-in
const mock = path.join(__dirname, '../../infra/test/mock/@aws-sdk/client-dynamodb/index.js'), find = Module._resolveFilename;
Module._resolveFilename = function (n, ...a) { return n === '@aws-sdk/client-dynamodb' ? mock : find.call(this, n, ...a); };
const ring = require('../../infra/ring/index.js'), DB = global.__DDB;
const pid = s => crypto.createHash('sha256').update('lh:' + s).digest('hex').slice(0, 16), key = s => JSON.stringify([['pid', { S: pid(s) }]]);
const av = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? { N: '' + v } : { S: typeof v === 'string' ? v : JSON.stringify(v) }]));
const outfit = (fams, up, forged) => { const gi = []; for (let f = 0; f < 3; f++) for (let s = 0; s < 4; s++) gi.push([gi.length + 1, fams[f][s % 2], s, up, forged]); return gi; };
const line = (a, b, o) => [{ c: a, g: [1, 2, 3, 4], o: o || 'std' }, { you: 1, g: [5, 6, 7, 8], o: 'std' }, { c: b, g: [9, 10, 11, 12], o: 'std' }];
const RIVALS = [
  ['b', 'Wrenna', 'rogue', 1180, outfit([['bulwark', 'bulwark'], ['keen', 'grave'], ['wind', 'sunder']], 3, 1), line('paladin', 'mage')],
  ['c', 'Oddo', 'tank', 1010, outfit([['stone', 'stone'], ['bulwark', 'keen'], ['blood', 'blood']], 0, 0), line('necro', 'healer')],
  ['d', 'Maribel', 'healer', 960, null, null], ['e', 'Tobias', 'mage', 1090, outfit([['thorn', 'thorn'], ['ember', 'ember'], ['stone', 'blood']], 5, 1), line('tank', 'healer', 'guard')],
];
function reset(me) {
  DB.arena = new Map(); DB.heroes = new Map(); DB.wallets = new Map(); const w = ring._test.weekOf(Date.now());
  const put = (s, n, c, r, o) => { const p = { pid: pid(s) }; DB.heroes.set(key(s), av({ ...p, u: s, name: n, cls: c, lv: 50 })); DB.arena.set(key(s), av({ ...p, n, c, sd: 'tide', lv: 50, r, pk: r, tr: r - 20, tp: r, w: 14, l: 11, tw: 6, tx: 5, ll: 200, et: 0, ...o })); };
  RIVALS.forEach(([s, n, c, r, gi, tm], i) => put(s, n, c, r, { ...(gi ? { gi, tm, rfd: 0 } : {}), ga: { w, b: 9 - i * 2, t: 1000 + i, all: 9 } }));
  put('u1', 'Test', 'necro', 1060, me);
}
const row = s => DB.arena.get(key(s));
async function handle(sub, method, sub2, body) { const x = await ring.handler({ routeKey: method + ' /arena' + (sub2 || ''), requestContext: { authorizer: { jwt: { claims: { sub } } } }, body: body || '' }); return x; }
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
// a Playwright route handler for boot({ api })
const api = async (r, u, b) => { const m = new URL(u).pathname.match(/\/arena(\/\w+)?$/); if (!m) return; const meth = r.request().method(); if (meth === 'OPTIONS') return r.fulfill({ status: 204, headers: cors }).then(() => 1); const x = await handle('u1', meth, m[1], b); return r.fulfill({ status: x.statusCode, contentType: 'application/json', headers: cors, body: x.body }).then(() => 1); };
const session = { refresh: 'r', id: 'a.' + Buffer.from(JSON.stringify({ sub: 'u1', email: 'a@b.c', exp: 9e9 })).toString('base64') + '.c', exp: 9e12, email: 'a@b.c' };
module.exports = { ring, reset, handle, api, session, pid, row, av };
