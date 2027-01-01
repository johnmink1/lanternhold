// node tests/ui/samedevice.ui.js
// "Choose a save" only when two different devices both played. When the account save was written by this same device
// (Discord restarting the Activity, John 1 Jan 2027: the question came back every few minutes for copies a minute
// apart), the game keeps the copy with more play time by itself. Another device's save still asks.
const { chromium, serve, boot } = require('./lib');
const { suite } = require('../lib');
const T = suite('same device save');
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const sess = { id: 'x.' + b64({ sub: 'test-user', email: 'test@example.com' }) + '.y', exp: Date.now() + 864e5, refresh: 'r', email: 'test@example.com' };
const hero = pt => `L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Samer', 'unsworn'); s.levels.you = 30; s.maxFloor = s.maxFloorEver = 60; s.floor = 59; s.stats.kills = 500; s.stats.playTime = ${pt}; s.lastSeen = Date.now(); return s; }`;
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch(), make = src => (0, eval)('(' + src + ')');
  for (const c of [{ name: 'same device, account a minute behind', dv: 'mydev001', cloudPt: 5000 - 60, ask: false, keep: 'local' },
                   { name: 'same device, account a minute ahead', dv: 'mydev001', cloudPt: 5000 + 60, ask: false, keep: 'cloud' },
                   { name: 'another device played too', dv: 'other002', cloudPt: 5000 + 60, ask: true }]) {
    let cloud = null, puts = 0;
    const api = async (r, u, body) => {
      if (!/execute-api/.test(u)) return false;
      const q = new URL(u), m = r.request().method(), json = o => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
      if (q.pathname !== '/save') { await r.fulfill({ status: 404, body: '' }); return true; }
      if (m === 'GET' && q.searchParams.get('peek')) { await json({ hc: 1, dv: cloud.dv, updated: cloud.updated }); return true; }
      if (m === 'GET') { await json(Object.assign({ hc: 1 }, cloud)); return true; }
      if (m === 'PUT') { const b = JSON.parse(body || '{}'); puts++; cloud = { data: b.data, dv: b.dv, updated: Date.now() }; await json({ updated: cloud.updated }); return true; }
      await r.fulfill({ status: 404, body: '' }); return true;
    };
    // the account copy: same hero, different play time; the sync mark is from an earlier push, so both copies "moved"
    const cs = await (async () => { const p = await br.newPage(); await p.goto(url); const s = await p.evaluate(src => JSON.stringify((0, eval)('(' + src + ')')(window.LH)), hero(c.cloudPt)); await p.close(); return s; })();
    cloud = { data: cs, dv: c.dv, updated: 111 };
    const { ctx, pg } = await boot(br, url, 'desktop', make(hero(5000)), { api, ls: { 'lanternhold.session.v1': sess, lh_dev: 'mydev001', lh_sync: { u: 'test-user', pt: 4000, up: 100 } } });
    await pg.waitForTimeout(5000);
    const asked = await pg.evaluate(() => /Choose a save/.test((document.getElementById('modal') || {}).textContent || ''));
    T.ok(asked === c.ask, `${c.name}: ${c.ask ? 'asks which save to keep' : 'does not ask'}`);
    if (!c.ask) {
      const pt = await pg.evaluate(() => window.LHDebug.S.stats.playTime);
      T.ok(c.keep === 'local' ? pt >= 5000 && puts >= 1 : pt >= 5060, `${c.name}: keeps the copy with more play time (${Math.round(pt)} s${c.keep === 'local' ? ', sent to the account' : ''})`);
    }
    await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
