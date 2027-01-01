// The Daily Delve (v211, John 1 Jan 2027): one short run a day, the same for everybody, with a board of its own.
// Runs inside lanternhold-worldboss (worldboss.js hands over GET and POST /delve) and uses its table, so there is no new
// function, table or permission. Rows: w='dv#<day>', s=<account pid>: m the moves, v score, r rooms cleared, ov how it ended
// (1 fell, 2 cleared), t when the score was reached, t0 when the run began, nm/c/hc the hero shown.
// The player sends only moves. The same rules file the game uses (lanternhold/delve.js) plays them again here, so a score
// can't be made up. A run can only be added to, never changed or started over: what is sent must begin with what is stored.
// One run per account per day, whichever hero (Normal or Hardcore) began it.
'use strict';
const D = require('@aws-sdk/client-dynamodb');
const R = require('../../lanternhold/delve');
const KEEP = 60, TOP = 10, CF = 'ConditionalCheckFailedException';
const S = v => ({ S: String(v) }), N = v => ({ N: String(v) });
const wOf = d => 'dv#' + R.dayKey(d);
async function rows(db, T, d) {
  const out = []; let k;
  do { const r = await db.send(new D.QueryCommand({ TableName: T, KeyConditionExpression: 'w=:w', ExpressionAttributeValues: { ':w': S(wOf(d)) }, ProjectionExpression: 's,nm,c,v,r,t,hc', ExclusiveStartKey: k })); out.push(...(r.Items || [])); k = r.LastEvaluatedKey; } while (k);
  return out.filter(i => i.v && +i.v.N > 0).sort((a, b) => b.v.N - a.v.N || a.t.N - b.t.N);
}
async function board(db, T, d, me) {
  const l = await rows(db, T, d), at = l.findIndex(i => i.s.S === me) + 1;
  return { d, n: l.length, rank: at, top: l.slice(0, TOP).map((i, k) => Object.assign({ name: i.nm.S, cls: i.c.S, v: +i.v.N, r: +i.r.N }, i.hc ? { hc: 1 } : {}, k + 1 === at ? { me: 1 } : {})) };
}
const mine = (d, i) => i ? Object.assign({ d, m: i.m ? i.m.S : '', v: +i.v.N, r: +i.r.N, over: +(i.ov || { N: 0 }).N }, i.hc ? { hc: 1 } : {}) : null;
// ctx: { db, T (table), H (heroes table), me (account pid), hero (this save's pid), hc, body, q (query string), now, res }
async function handle(rk, x) {
  const { db, T, H, me, hc, now, res } = x, day = R.dayOf(now), get = async d => (await db.send(new D.GetItemCommand({ TableName: T, Key: { w: S(wOf(d)), s: S(me) }, ConsistentRead: true }))).Item;
  const late = now < day * R.DAY + R.LATE; // a run begun before midnight UTC may finish for an hour
  if (rk === 'GET /delve') {
    const q = x.q && x.q.d; if (q != null) { const d = +q; return Number.isInteger(d) && d < day && d >= day - KEEP ? res(200, await board(db, T, d, me)) : res(400, { error: 'day' }); }
    let d = day, i = await get(day); if (!i && late) { const y = await get(day - 1); if (y && !(y.ov && +y.ov.N)) { d = day - 1; i = y; } }
    return res(200, Object.assign(await board(db, T, d, me), { ver: R.VER, now, me: mine(d, i) }));
  }
  if (rk !== 'POST /delve') return res(404, { error: 1 });
  const b = x.body || {}, d = b.d, m = b.m;
  if (b.v !== R.VER) return res(200, { ok: false, why: 'version' });
  if (!Number.isInteger(d) || typeof m !== 'string' || m.length > R.MAXLEN) return res(400, { error: 'moves' });
  const old = await get(d);
  if (d !== day && !(d === day - 1 && late && old)) return res(200, { ok: false, why: 'late' });
  const had = old ? old.m.S : null;
  if (old && (m.indexOf(had) !== 0 || !!old.hc !== hc)) return res(200, { ok: false, why: 'moves', me: mine(d, old) });
  const h = (await db.send(new D.GetItemCommand({ TableName: H, Key: { pid: S(x.hero) } }))).Item;
  if (!h || !h.name || h.ban || !!h.hc !== hc) return res(403, { error: 'hero' });
  const sp = R.spec(d), s = R.replay(sp, m); if (!s) return res(400, { error: 'moves' });
  // Only whole rooms count until the run ends, so a half-fought room never shows as a score.
  const r = R.roomsDone(s), v = s.over ? R.score(sp, s) : r * 100;
  if (!old || m !== had) try {
    await db.send(new D.UpdateItemCommand({ TableName: T, Key: { w: S(wOf(d)), s: S(me) },
      UpdateExpression: 'SET m=:m,v=:v,r=:r,ov=:o,t=:t,t0=if_not_exists(t0,:t),nm=:n,c=:c' + (hc ? ',hc=:h' : ''), ConditionExpression: old ? 'm=:old' : 'attribute_not_exists(m)',
      ExpressionAttributeValues: Object.assign({ ':m': S(m), ':v': N(v), ':r': N(r), ':o': N(s.over), ':t': N(now), ':n': h.name, ':c': h.cls || S('') }, old ? { ':old': S(had) } : {}, hc ? { ':h': N(1) } : {}) }));
  } catch (e) { if (e.name !== CF) throw e; return res(200, { ok: false, why: 'moves', me: mine(d, await get(d)) }); }
  return res(200, { ok: true, v, board: s.over ? Object.assign(await board(db, T, d, me), { me: { d, m, v, r, over: s.over, ...(hc ? { hc: 1 } : {}) } }) : undefined });
}
module.exports = { handle };
