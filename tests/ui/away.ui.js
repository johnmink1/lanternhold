// node tests/ui/away.ui.js
// Time away and save slots: away gold must be paid once, soon after loading, whichever way the save came in:
// signed out, signed in on the same device, loaded from the account after another device played, and after
// switching between the Normal and Hardcore slots.
// (Kyvia, 30 Nov 2026: away gold paid late or not at all after switching Normal/Hardcore saves.)
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('away');
const H2 = 2 * 3600e3;

// A fake account server: one save per slot ('n' Normal, 'h' Hardcore), answering like lanternhold-save.
function cloud() {
  const st = { n: null, h: null }, b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const jwt = 'x.' + b64({ sub: 'test-user', email: 'test@example.com' }) + '.y';
  const api = async (r, u, body) => {
    if (!/execute-api/.test(u)) return false;
    const q = new URL(u), slot = q.searchParams.get('hc') ? 'h' : 'n', m = r.request().method();
    if (q.pathname !== '/save') { await r.fulfill({ status: 404, body: '' }); return true; }
    const json = o => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
    if (m === 'GET' && q.searchParams.get('peek')) { await json(Object.assign({ hc: 1 }, st[slot] ? { dv: st[slot].dv, updated: st[slot].updated } : {})); return true; }
    if (m === 'GET') { if (!st[slot]) await r.fulfill({ status: 404, body: '' }); else await json(Object.assign({ hc: 1 }, st[slot])); return true; }
    if (m === 'PUT') { const b = JSON.parse(body || '{}'), now = Date.now(); st[slot] = { data: b.data, dv: b.dv, updated: now }; await json({ updated: now }); return true; }
    await r.fulfill({ status: 404, body: '' }); return true;
  };
  return { st, api, sess: { id: jwt, exp: Date.now() + 864e5, refresh: 'r', email: 'test@example.com' } };
}
// The save every case starts from: last seen two hours ago, no gold.
const hero = hc => `L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Awayer', 'unsworn'); s.levels.you = 30; s.maxFloor = s.maxFloorEver = 60; s.floor = 59; s.gold = 0; s.stats.playTime = 5000; s.lastSeen = Date.now() - ${H2}; s.srvAt = s.lastSeen; s.srvPt = s.stats.playTime; s.created = 1; ${hc ? 'L.startHardcore(s);' : ''} return s; }`;
const goldNow = pg => pg.evaluate(() => { const S = window.LHDebug.S, L = window.LHDebug.L; return { g: S.gold, want: L.offlineEarnPerSec(S) * Math.min(L.offlineWindow(S), 7200), q: S.awayQ || 0 }; });
async function paidWithin(pg, sec, label) {
  let x; for (let i = 0; i < sec * 2; i++) { await pg.waitForTimeout(500); x = await goldNow(pg); if (x.g >= x.want * 0.8) break; }
  T.ok(x.g >= x.want * 0.8, `${label}: two hours away paid within ${sec} s (${Math.round(x.g)} of ${Math.round(x.want)} gold${x.q ? ', ' + Math.round(x.q) + ' s still queued' : ''})`);
  await pg.waitForTimeout(3000); const y = await goldNow(pg);
  T.ok(y.g <= y.want * 1.3 + 50, `${label}: paid once, not twice (${Math.round(y.g)} vs ${Math.round(y.want)})`);
}
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  const make = src => (0, eval)('(' + src + ')');
  // 1. signed out
  { const { ctx, pg } = await boot(br, url, 'desktop', make(hero(false))); await paidWithin(pg, 8, 'signed out'); await ctx.close(); }
  // 2. signed in, this device and the account hold the same save
  {
    const c = cloud();
    const { ctx, pg } = await boot(br, url, 'desktop', make(hero(false)), { api: c.api, ls: { 'lanternhold.session.v1': c.sess } });
    await paidWithin(pg, 15, 'signed in, same device'); await ctx.close();
  }
  // 3. signed in, another device played last: the account copy (last seen two hours ago) loads over an older local one
  {
    const c = cloud();
    const { ctx, pg } = await boot(br, url, 'desktop', make(`L => { const s = (${hero(false)})(L); s.stats.playTime = 100; s.lastSeen = Date.now(); return s; }`), { api: c.api, ls: { 'lanternhold.session.v1': c.sess } });
    // seed the account with a newer copy (more play time) last seen two hours ago, then reload as a fresh visit
    await pg.evaluate(src => { const L = window.LHDebug.L; window.__acct = JSON.stringify((0, eval)('(' + src + ')')(L)); }, hero(false));
    const acct = await pg.evaluate(() => window.__acct);
    c.st.n = { data: acct, dv: 'other-device', updated: Date.now() - H2 };
    await pg.evaluate(() => { localStorage.removeItem('lh_sync'); location.reload(); });
    await pg.waitForFunction(() => window.LHDebug && window.LHDebug.S && window.LHDebug.S.hero, null, { timeout: 20000 }).catch(() => {});
    await pg.waitForTimeout(2500);
    const s2 = await pg.evaluate(() => window.LHDebug.S.stats.playTime);
    T.ok(s2 >= 5000, `account copy loaded over the older device copy (play time ${Math.round(s2)})`);
    await paidWithin(pg, 15, 'signed in, account copy from another device');
    await ctx.close();
  }
  // 4. Normal -> Hardcore -> Normal: each slot pays its own time away when it is opened again
  for (const [from, to] of [['', 'hc'], ['hc', '']]) {
    const c = cloud();
    const { ctx, pg } = await boot(br, url, 'desktop', make(hero(from === 'hc')), { api: c.api, slot: from, ls: { 'lanternhold.session.v1': c.sess } });
    await pg.waitForTimeout(4000);
    // the other slot's hero was last played two hours ago, on this device and in the account
    const other = await pg.evaluate(src => JSON.stringify((0, eval)('(' + src + ')')(window.LHDebug.L)), hero(to === 'hc'));
    c.st[to === 'hc' ? 'h' : 'n'] = { data: other, dv: await pg.evaluate(() => localStorage.getItem('lh_dev')), updated: Date.now() - H2 };
    await pg.evaluate(([to, other]) => { localStorage.setItem(to === 'hc' ? 'lanternhold.save.hc' : 'lanternhold.save.v1', other); localStorage.setItem('lh_slot', to); location.reload(); }, [to, other]);
    await pg.waitForFunction(() => window.LHDebug && window.LHDebug.S && window.LHDebug.S.hero, null, { timeout: 20000 }).catch(() => {});
    const isHc = await pg.evaluate(() => !!window.LHDebug.S.hc);
    T.ok(isHc === (to === 'hc'), `switched to the ${to === 'hc' ? 'Hardcore' : 'Normal'} slot`);
    await paidWithin(pg, 15, `${from === 'hc' ? 'Hardcore' : 'Normal'} -> ${to === 'hc' ? 'Hardcore' : 'Normal'}`);
    await ctx.close();
  }
  await br.close(); srv.close();
  process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
