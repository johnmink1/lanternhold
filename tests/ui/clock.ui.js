// node tests/ui/clock.ui.js
// John, 29 Dec 2026: a cloud save that took many minutes to answer made the game "correct" a clock that was right, and
// the sign-in, stamped on that wrong clock, went stale: chat said "Message not sent" and cloud saves stopped.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('clock and sign-in');
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Closer', 'unsworn'); s.levels.you = 30; s.maxFloor = s.maxFloorEver = 40; s.floor = 39; s.created = 1; return s; };
const jwt = n => 'x.' + Buffer.from(JSON.stringify({ sub: 'test-user', email: 'test@example.com', n })).toString('base64url') + '.y';
function cloud(o) {
  const c = { good: jwt(1), renew: 0, dead: 0, sent: [], puts: 0, put: o.put || (now => now), refuse: false };
  c.api = async (r, u, body) => {
    const q = new URL(u), m = r.request().method(), json = (x, st) => r.fulfill({ status: st || 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(x) });
    if (/cognito/.test(u)) { c.renew++; if (!c.refuse) c.good = jwt('r' + c.renew); await json({ AuthenticationResult: { IdToken: c.refuse ? jwt('x' + c.renew) : c.good, ExpiresIn: 3600 } }); return true; }
    if (!/execute-api/.test(u)) return false;
    if (m !== 'OPTIONS' && r.request().headers().authorization !== c.good) { c.dead++; await json({ message: 'Unauthorized' }, 401); return true; }
    if (q.pathname === '/save') { if (m === 'PUT') { c.puts++; await json({ updated: c.put(Date.now()) }); return true; } await json(q.searchParams.get('peek') ? { hc: 1 } : {}, q.searchParams.get('peek') ? 200 : 404); return true; }
    if (q.pathname === '/chat') { if (m === 'POST') c.sent.push(JSON.parse(body).text); await json(m === 'POST' ? { ok: true, id: '1' } : { me: 'x', msgs: [] }); return true; }
    await json({}, 404); return true;
  };
  return c;
}
const sess = id => ({ 'lanternhold.session.v1': { id, exp: Date.now() + 9e5, refresh: 'r', email: 'test@example.com' } });
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  // 1. The stored sign-in is dead on the server, but this device thinks it has 15 minutes left.
  { const c = cloud({}); const { ctx, pg, errs } = await boot(br, url, 'desktop', mk, { api: c.api, ls: sess(jwt(0)) });
    for (let i = 0; i < 30 && !c.puts; i++) await pg.waitForTimeout(400);
    T.ok(c.dead > 0 && c.renew > 0 && c.puts > 0, `a dead sign-in is renewed and the cloud save goes through (${c.dead} refused, ${c.renew} renewed, ${c.puts} saved)`);
    c.good = jwt(9); await clear(pg); // it dies again just before a chat message
    await pg.evaluate(() => { const i = document.getElementById('chatin'), f = document.getElementById('chatform'); i.value = 'hello there'; f.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true })); });
    await pg.waitForTimeout(1500); T.ok(c.sent.length === 1 && c.sent[0] === 'hello there', `the chat message is sent once (${c.sent.length})`);
    T.ok(!errs.length, `no page errors (${errs.join('; ')})`); await ctx.close(); }
  // 2. A server that keeps refusing is asked twice at most per call, never in a loop.
  { const c = cloud({}); c.good = 'nobody'; c.refuse = true; const { ctx, pg } = await boot(br, url, 'desktop', mk, { api: c.api, ls: sess(jwt(0)) });
    await pg.waitForTimeout(5000); T.ok(c.dead < 60, `no retry loop (${c.dead} calls in 5 s)`); await ctx.close(); }
  // 3. Clock: a slow answer never moves it; a quick one still catches a device clock that is really wrong.
  for (const [name, stall, off, want] of [['an answer 44 minutes late', 44 * 60e3, 0, 0], ['a clock really 30 minutes off', 0, 30 * 60e3, 30 * 60e3]]) {
    let late = 0; const c = cloud({ put: now => now + late + off }); // late only once the stall is set up: a save before it is an ordinary one
    c.good = jwt(0);
    const { ctx, pg } = await boot(br, url, 'desktop', mk, { api: c.api, ls: sess(jwt(0)) });
    // the stall: real time jumps ahead while the save is out, as it does when a computer sleeps
    if (stall) { await ctx.addInitScript(ms => { const n = Date.now.bind(Date); let add = 0; Date.now = () => n() + add; const f = window.fetch; window.fetch = async (u, o) => { const r = await f(u, o); if (o && o.method === 'PUT' && /\/save$/.test(String(u)) && !add) add = ms; return r; }; }, stall); late = stall; c.puts = 0; await pg.reload(); }
    for (let i = 0; i < 30 && !c.puts; i++) await pg.waitForTimeout(400); await pg.waitForTimeout(1500);
    const clk = await pg.evaluate(() => +localStorage.getItem('lh_clk') || 0);
    T.ok(c.puts > 0 && Math.abs(clk - want) < 5000, `${name}: corrected by ${Math.round(clk / 60e3)} min (want ${want / 60e3})`); await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
