// node tests/ui/closesave.ui.js
// v153 save on close: hiding or closing the game sends the save at once with keepalive, so it still reaches the
// server after the tab closes or a phone freezes the page. Big saves are packed so they fit the 64 KB keepalive limit.
// (John, 1 Dec 2026: "is it possible to build in an autosave?" The 1-minute autosave was fine; the last minute before
// closing could be lost until the next visit.)
const { chromium, serve, boot } = require('./lib');
const { suite } = require('../lib');
const T = suite('closesave');
function cloud() {
  const st = { n: null }, puts = [], b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const jwt = 'x.' + b64({ sub: 'test-user', email: 'test@example.com' }) + '.y';
  const api = async (r, u, body) => {
    if (!/execute-api/.test(u)) return false;
    const q = new URL(u), m = r.request().method();
    if (q.pathname !== '/save') { await r.fulfill({ status: 404, body: '' }); return true; }
    const json = o => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
    if (m === 'GET' && q.searchParams.get('peek')) { await json(Object.assign({ hc: 1 }, st.n ? { dv: st.n.dv, updated: st.n.updated } : {})); return true; }
    if (m === 'GET') { if (!st.n) await r.fulfill({ status: 404, body: '' }); else await json(Object.assign({ hc: 1 }, st.n)); return true; }
    if (m === 'PUT') { const b = JSON.parse(body || '{}'), now = Date.now(); puts.push({ at: now, len: (body || '').length, gz: b.data.slice(0, 4) === 'gz1:' }); st.n = { data: b.data, dv: b.dv, updated: now }; await json({ updated: now }); return true; }
    await r.fulfill({ status: 404, body: '' }); return true;
  };
  return { st, puts, api, sess: { id: jwt, exp: Date.now() + 864e5, refresh: 'r', email: 'test@example.com' } };
}
const hero = big => `L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Closer', 'unsworn'); s.levels.you = 30; s.maxFloor = s.maxFloorEver = 40; s.floor = 39; s.stats.playTime = 5000; s.lastSeen = Date.now(); s.created = 1;
  ${big ? 'for (let i = 0; i < 700; i++) s.bag.push({ uid: 900000 + i, slot: "ring", rar: "rare", ilvl: 30, name: "Test band " + i, stats: { atk: i, hp: i * 2 }, aff: [{ k: "crit", v: 3 }, { k: "spd", v: 2 }] });' : ''} return s; }`;
const make = src => (0, eval)('(' + src + ')');
// records whether the game's fetch calls to /save asked for keepalive
const spy = () => { const f = window.fetch; window.__keep = []; window.fetch = (u, o) => { if (/\/save/.test(String(u)) && o && o.method === 'PUT') window.__keep.push(!!o.keepalive); return f(u, o); }; };
const hide = pg => pg.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  for (const big of [false, true]) {
    const c = cloud(), label = big ? 'big save' : 'normal save';
    const { ctx, pg, errs } = await boot(br, url, 'desktop', make(hero(big)), { api: c.api, ls: { 'lanternhold.session.v1': c.sess } });
    await pg.evaluate(spy);
    for (let i = 0; i < 30 && !c.puts.length; i++) await pg.waitForTimeout(500);
    T.ok(c.puts.length > 0, `${label}: opening claims the account save (${c.puts.length} sends)`);
    await pg.waitForTimeout(3000);
    const n0 = c.puts.length, pt = await pg.evaluate(() => window.LHDebug.S.stats.playTime);
    await hide(pg);
    for (let i = 0; i < 20 && c.puts.length === n0; i++) await pg.waitForTimeout(100);
    const last = c.puts[c.puts.length - 1], keep = await pg.evaluate(() => window.__keep.slice(-1)[0]);
    T.ok(c.puts.length > n0 && last.at - Date.now() < 2000, `${label}: hiding the game sends the save at once`);
    if (process.env.VERBOSE) console.log(label, last, keep); T.ok(keep === true, `${label}: that send uses keepalive (${last.len} bytes${last.gz ? ', packed' : ''})`);
    T.ok(last.len < 64000, `${label}: it fits the 64 KB keepalive limit (${last.len} bytes)`);
    const sent = await pg.evaluate(async d => { const D = d.slice(0, 4) === 'gz1:' ? await new Response(new Blob([Uint8Array.from(atob(d.slice(4)), ch => ch.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).text() : d; return JSON.parse(D).stats.playTime; }, c.st.n.data);
    T.ok(sent >= pt, `${label}: the sent copy has the latest play time (${Math.round(sent)} >= ${Math.round(pt)})`);
    const n1 = c.puts.length;
    await pg.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
    await pg.waitForTimeout(800);
    T.ok(c.puts.length === n1, `${label}: pagehide right after hiding does not send a second copy`);
    T.ok(!errs.length, `${label}: no page errors${errs.length ? ': ' + errs[0] : ''}`);
    await ctx.close();
  }
  await br.close(); srv.close();
  process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
