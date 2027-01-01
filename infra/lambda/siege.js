// Siege of the Hold (John, 1 Jan 2027: "Build it, monthly"). The last full weekend (Friday to Sunday, UTC) of each month,
// beside the world boss. Three gates, six waves of 12 hours. A player defends a gate for two minutes, up to three times a
// wave, for 0 to 100 points (the game sizes the raiders to the party, so points mean the same at any floor).
// Called by worldboss.js (same function, table and permissions), routes GET /siege, POST /siege/defend, POST /siege/claim.
// Rows in the boss table, w = 'siege#<id>':
//   s = <pid>      nm, c, hc, pts, n (defenses), k0..k5 (defenses per wave), last, cl (claimed)
//   s = '#w<0-5>'  g0, g1, g2 (points per gate), pl (players who fought in that wave)
//   s = 'a#<pid>'  the account was paid its Sigils for this Siege
// Walls are never stored: state() works them out from the wave rows, so no schedule has to run.
const D = require('@aws-sdk/client-dynamodb');
const DAY = 864e5, WAVE = DAY / 2, WAVES = 6, GATES = 3, PER = 3, LATE = 150e3, GAP = 50e3, MIN = 10, NEED = 3;
const TOWN = 200, SHARE = 90, MUL = [1.1, 1.2, 1.3, 1.4, 1.5, 1.6], MEND = 0.25, FIRST = Date.UTC(2027, 0, 29);
const CF = 'ConditionalCheckFailedException', S = v => ({ S: String(v) }), N = v => ({ N: String(v) });
const res = (c, b) => ({ statusCode: c, body: JSON.stringify(b) });
// The Siege of one month: the Friday before its last Sunday.
function of(y, m) { const last = new Date(Date.UTC(y, m + 1, 0)), a = last - last.getUTCDay() * DAY - 2 * DAY; return { id: new Date(a).toISOString().slice(0, 10), start: a, end: a + 3 * DAY }; }
// The Siege that holds t or started last before it; the first one when there has been none.
function win(t) { const d = new Date(Math.max(t, FIRST)), a = of(d.getUTCFullYear(), d.getUTCMonth()); return a.start <= Math.max(t, FIRST) ? a : of(d.getUTCFullYear(), d.getUTCMonth() - 1); }
const next = w => { const d = new Date(w.start); return of(d.getUTCFullYear(), d.getUTCMonth() + 1); };
const prev = w => { const d = new Date(w.start), a = of(d.getUTCFullYear(), d.getUTCMonth() - 1); return a.start >= FIRST ? a : null; };
const waveOf = (w, t) => Math.floor((t - w.start) / WAVE);
// Walls after every finished wave, and what each gate has and needs in the running one (wave >= WAVES: all done).
function state(rows, wave) {
  const wall = Array(GATES).fill(1), fell = Array(GATES).fill(0), at = i => rows[i] || { g: [0, 0, 0], pl: 0 };
  const need = i => Math.round(MUL[i] * (TOWN + SHARE * (i ? at(i - 1).pl : 0) / GATES)), sc = (i, g) => TOWN + (at(i).g[g] || 0);
  for (let i = 0; i < Math.min(wave, WAVES); i++) for (let g = 0; g < GATES; g++) if (wall[g] > 0) {
    const r = sc(i, g) / need(i); wall[g] = r < 1 ? wall[g] - (1 - r) : Math.min(1, wall[g] + (r - 1) * MEND);
    if (wall[g] < 1e-9) { wall[g] = 0; fell[g] = i + 1; }
  }
  const up = wall.filter(x => x > 0).length, live = wave >= 0 && wave < WAVES;
  return { up, need: live ? need(wave) : 0, gates: wall.map((x, g) => ({ wall: Math.round(x * 1e4) / 1e4, fell: fell[g], score: live ? Math.round(sc(wave, g)) : 0 })) };
}
const num = (i, k) => +((i || {})[k] || {}).N || 0;
function read(items) {
  const rows = [], ps = [];
  for (const i of items) { const s = i.s.S; if (s.startsWith('#w')) rows[+s[2]] = { g: [num(i, 'g0'), num(i, 'g1'), num(i, 'g2')], pl: num(i, 'pl') }; else if (!s.startsWith('a#') && i.n) ps.push(i); }
  return { rows, ps: ps.sort((a, b) => num(b, 'pts') - num(a, 'pts')) };
}
const mine = i => ({ pts: num(i, 'pts'), n: num(i, 'n'), k: MUL.map((_, j) => num(i, 'k' + j)), last: num(i, 'last'), cl: !!(i && i.cl) });
// What a defender is owed once the Siege is over. gk: fought in all six waves (the Gatekeeper title).
function pay(up, me) { const ok = me.n >= NEED; return { sig: ok ? 3 + (up >= 2 ? 5 : 0) + (up >= GATES ? 2 : 0) : 0, h: ok ? 1 + (up >= 2 ? 1 : 0) : 0, gk: me.k.every(x => x > 0) }; }

async function handle(e, c) {
  const { db, T, H, W, sub, pidOf, hc, body: b } = c, now = Date.now(), w = win(now), nx = next(w), pw = prev(w), me = pidOf(hc ? sub + '#hc' : sub);
  const all = async id => { let o = [], k; do { const r = await db.send(new D.QueryCommand({ TableName: T, KeyConditionExpression: 'w=:w', ExpressionAttributeValues: { ':w': S('siege#' + id) }, ...(k ? { ExclusiveStartKey: k } : {}) })); o = o.concat(r.Items || []); k = r.LastEvaluatedKey; } while (k); return read(o); };
  const upd = (id, s, x) => db.send(new D.UpdateItemCommand({ TableName: T, Key: { w: S('siege#' + id), s: S(s) }, ReturnValues: 'ALL_NEW', ...x }));
  const view = async id => {
    const { rows, ps } = await all(id), wave = waveOf(w, now), st = state(rows, wave);
    return { w: { ...w, wave, live: now >= w.start && now < w.end, next: nx.start }, up: st.up, need: st.need, gates: st.gates, n: ps.length, now,
      waves: MUL.map((_, j) => (rows[j] ? rows[j].pl : 0)), top: ps.slice(0, 100).map(i => ({ name: i.nm.S, cls: i.c.S, pts: num(i, 'pts'), n: num(i, 'n'), ...(i.hc ? { hc: 1 } : {}) })), me: mine(ps.find(i => i.s.S === me)) };
  };
  if (e.routeKey === 'GET /siege') {
    const v = await view(w.id), o = pw && mine((await db.send(new D.GetItemCommand({ TableName: T, Key: { w: S('siege#' + pw.id), s: S(me) } }))).Item);
    return res(200, { ...v, prev: o && o.n ? { id: pw.id, n: o.n, all: o.k.every(x => x > 0), cl: o.cl } : null }); // last month's reward can still be collected
  }
  if (e.routeKey === 'POST /siege/defend') {
    const g = b.g, wv = b.w; // a defense that began just before the wave changed still counts for the wave it began in
    if (![0, 1, 2].includes(g) || !Number.isInteger(wv) || wv < 0 || wv >= WAVES || b.id !== w.id) return res(400, { error: 'bad' });
    const a = w.start + wv * WAVE; if (now < a || now >= a + WAVE + LATE) return res(409, { error: 'wave' });
    const h = (await db.send(new D.GetItemCommand({ TableName: H, Key: { pid: S(me) } }))).Item;
    if (!h?.name || h.ban || !!h.hc !== hc) return res(403, { error: 'hero' });
    let pts = Math.max(0, Math.min(100, Math.floor(+b.pts) || 0));
    // The Nexus check, as for the world boss: a machine-even beat loses the part its strikes earned.
    const iv = (Array.isArray(b.iv) ? b.iv : []).slice(0, 3e3).map(Number).filter(x => x < 1e3), n = iv.length, m = iv.reduce((q, x) => q + x, 0) / n;
    if (n > 99 && (m < 60 || iv.reduce((q, x) => q + (x - m) ** 2, 0) / n * 625 < m * m)) pts = Math.max(0, pts - Math.ceil(Math.max(0, +b.ck || 0)));
    if (pts < MIN) return res(200, { ok: true, add: 0, ...(await view(w.id)) }); // the first rank has to fall for a defense to count
    if (state((await all(w.id)).rows, wv).gates[g].wall <= 0) return res(409, { error: 'fallen' });
    const K = 'k' + wv; let r;
    try {
      r = await upd(w.id, me, { UpdateExpression: 'SET #l=:t,nm=:n,c=:c' + (hc ? ',hc=:o' : '') + ' ADD pts :p,n :o,' + K + ' :o',
        ConditionExpression: '(attribute_not_exists(#l) OR #l<:cut) AND (attribute_not_exists(' + K + ') OR ' + K + '<:max)', ExpressionAttributeNames: { '#l': 'last' },
        ExpressionAttributeValues: { ':t': N(now), ':n': h.name, ':c': h.cls, ':p': N(pts), ':o': N(1), ':cut': N(now - GAP), ':max': N(PER) } });
    } catch (x) { if (x.name === CF) return res(429, { error: 'limit' }); throw x; }
    await upd(w.id, '#w' + wv, { UpdateExpression: 'ADD g' + g + ' :p,pl :f', ExpressionAttributeValues: { ':p': N(pts), ':f': N(num(r.Attributes, K) === 1 ? 1 : 0) } });
    return res(200, { ok: true, add: pts, ...(await view(w.id)) });
  }
  if (e.routeKey === 'POST /siege/claim') {
    const cw = [w, pw].find(x => x && x.id === b.id); if (!cw || now < cw.end + LATE) return res(409, { error: 'open' });
    const { rows, ps } = await all(cw.id), i = ps.find(x => x.s.S === me), up = state(rows, WAVES).up, my = mine(i), p = pay(up, my);
    if (!i || (!p.sig && !p.gk)) return res(404, { error: 'none' });
    let sig = p.sig, bal = null, again = false;
    try { await upd(cw.id, me, { UpdateExpression: 'SET cl=:t', ConditionExpression: 'attribute_not_exists(cl)', ExpressionAttributeValues: { ':t': N(now) } }); }
    catch (x) { if (x.name !== CF) throw x; again = true; sig = 0; } // paid before: the game still hears what it was owed, in case that answer got lost
    if (sig) try { await upd(cw.id, 'a#' + pidOf(sub), { UpdateExpression: 'SET #a=:t', ConditionExpression: 'attribute_not_exists(#a)', ExpressionAttributeNames: { '#a': 'at' }, ExpressionAttributeValues: { ':t': N(now) } }); }
    catch (x) { if (x.name !== CF) throw x; sig = 0; }
    if (sig) bal = +(await db.send(new D.UpdateItemCommand({ TableName: W, Key: { userId: S(sub) }, UpdateExpression: 'SET bal=if_not_exists(bal,:g)+:a', ExpressionAttributeValues: { ':g': N(100), ':a': N(sig) }, ReturnValues: 'UPDATED_NEW' }))).Attributes.bal.N;
    return res(200, { ok: true, sig, h: p.h, gk: p.gk, up, again, pts: my.pts, n: my.n, ...(bal == null ? {} : { bal }) });
  }
  return res(404, { error: 1 });
}
module.exports = { handle, win, next, prev, waveOf, state, pay, WAVE, WAVES, PER, NEED, MIN, TOWN, SHARE, MUL, MEND };
