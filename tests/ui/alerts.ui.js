// node tests/ui/alerts.ui.js   (SHOTS=dir to save screenshots)
// Home screen install and phone alerts (John, 1 Jan 2027). The last part proves a release still reaches a player who has the
// alert service worker: the game finds the new build, and "Update now" loads it.
const { chromium, serve, boot, clear } = require('./lib'), { suite } = require('../lib'), http = require('http'), fs = require('fs'), path = require('path');
const T = suite('phone app and alerts'), SHOT = (pg, n) => process.env.SHOTS ? pg.screenshot({ path: process.env.SHOTS + '/' + n + '.png' }) : 0;
const KEY = require('crypto').createECDH('prime256v1').generateKeys('base64url');
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Testa', 'tide'); s.maxFloor = s.maxFloorEver = 81; s.floor = 71; s.levels.you = 300; s.hxp = 1e9; s.hlv = 60; s.created = 1; const now = Date.now();
  L.expState(s, now); const o = s.exp.offers[0]; s.exp.runs.push({ o, team: [s.unlocked.find(i => i !== 'you')], at: now, end: now + 2 * 36e5, ok: true, fell: [], p: 0.9 }); return s; };
function cloud(noPush) {
  const st = { n: null }, sent = [], b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url'), jwt = 'x.' + b64({ sub: 't', email: 't@example.com' }) + '.y';
  const api = async (r, u, body) => {
    if (!/execute-api/.test(u)) return false;
    const q = new URL(u), m = r.request().method(), json = o => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) }).then(() => true);
    if (q.pathname === '/push' && !noPush) { if (m === 'GET') return json({ key: KEY, devs: 0 }); const b = JSON.parse(body); sent.push(b); return json({ ok: true, devs: b.act === 'on' ? 1 : b.act === 'off' ? 0 : undefined }); }
    if (q.pathname === '/save') { if (m === 'PUT') { const b = JSON.parse(body); st.n = { data: b.data, dv: b.dv, updated: Date.now() }; return json({ updated: st.n.updated }); } if (m === 'GET' && st.n) return json(Object.assign({ hc: 1 }, st.n)); }
    await r.fulfill({ status: 404, body: '' }); return true;
  };
  return { api, sent, ls: { 'lanternhold.session.v1': { id: jwt, exp: Date.now() + 864e5, refresh: 'r', email: 't@example.com' } } };
}
// The full Chromium, because the small headless one refuses notifications. This test browser has no push service, so the subscription itself is a stand-in. The service worker is real.
const fakePush = () => { let on = localStorage.getItem('t_sub'); const sub = { endpoint: 'https://fcm.googleapis.com/t', options: {}, toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/t', keys: { p256dh: 'p', auth: 'a' } }), unsubscribe: async () => { on = null; localStorage.removeItem('t_sub'); return true; } };
  PushManager.prototype.subscribe = async () => { on = '1'; localStorage.setItem('t_sub', '1'); return sub; }; PushManager.prototype.getSubscription = async () => on ? sub : null; };
const settings = async pg => { await clear(pg); await pg.evaluate(() => { document.getElementById('btn-settings').click(); document.querySelectorAll('#modal details').forEach(d => { d.open = /Phone app/.test(d.textContent.slice(0, 20)); }); const b = document.getElementById('al-box'); if (b) b.scrollIntoView({ block: 'center' }); }); };
const fits = pg => pg.evaluate(() => { const m = document.getElementById('modalbody'); return document.documentElement.scrollWidth <= innerWidth + 1 && m.scrollWidth <= m.clientWidth + 1; });
const until = async (f, ms = 15000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await new Promise(r => setTimeout(r, 200)); } return false; };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch({ channel: 'chromium' }), origin = new URL(url).origin;
  const sizes = ['desktop', 'phone'].map(async size => {
    // the phone profile is an iPhone in Safari: alerts need the home screen app, so there the test opens it as one
    const c = cloud(), { ctx, pg, errs } = await boot(br, url, size, mk, { api: c.api, ls: c.ls }); await ctx.grantPermissions(['notifications'], { origin });
    if (size === 'phone') {
      await pg.waitForTimeout(8000); await clear(pg);
      T.ok(await pg.evaluate(() => { document.getElementById('btn-menu').click(); const b = document.getElementById('mb-app'); return !b.hidden && b.offsetHeight >= 40 && b.dataset.l === 'Get the app' && b.scrollWidth <= b.clientWidth; }), 'phone: the Menu has Get the app'); await SHOT(pg, 'menu-phone');
      await pg.evaluate(() => document.getElementById('mb-app').click());
      T.ok(await pg.evaluate(() => { const t = document.getElementById('modalbody').textContent; return /Share/.test(t) && /Add to Home Screen/.test(t) && !/Sign in first/.test(t); }) && await fits(pg), 'phone: it shows the iPhone steps'); await SHOT(pg, 'install-phone');
      await ctx.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => true }));
    }
    await ctx.addInitScript(fakePush); await pg.reload(); await pg.waitForTimeout(8500); await clear(pg);
    if (size === 'phone') T.ok(await pg.evaluate(() => document.getElementById('mb-app').hidden), 'phone: gone once it is the home screen app');
    T.ok(!c.sent.length && !(await pg.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)), `${size}: nothing is sent or installed before the player turns alerts on`);
    await pg.evaluate(() => { document.querySelector('.tabs [data-tab="guild"]').click(); }); await pg.waitForTimeout(600);
    T.ok(await pg.evaluate(() => { const b = document.querySelector('[data-alask]'); if (b) b.scrollIntoView({ block: 'center' }); return !!b && b.offsetHeight >= 30; }), `${size}: the Expedition Board offers an alert`); await SHOT(pg, 'board-' + size);
    await settings(pg); T.ok(await pg.evaluate(() => { const o = document.getElementById('al-on'); return o && !o.checked && !document.querySelector('[data-al]'); }), `${size}: alerts start off`);
    await pg.click('#al-on', { timeout: 5000 }); await pg.waitForSelector('#al-test', { timeout: 5000 }); await pg.evaluate(() => document.getElementById('al-box').scrollIntoView({ block: 'center' })); await pg.waitForTimeout(300); await SHOT(pg, 'settings-' + size);
    T.ok(await fits(pg), `${size}: the switches fit`);
    const on = c.sent.find(x => x.act === 'on') || { at: [] }, k = on.at.map(x => x[0]);
    T.ok(k.includes('exp') && k.includes('away') && k.includes('boss') && on.at.every(x => x[1] > 0 && x[1] < 8 * 864e5), `${size}: the coming alerts go to the server ${JSON.stringify(on.at)}`);
    T.ok(await pg.evaluate(ms => ms.every(x => { const h = new Date(Date.now() + x + 2000).getHours(); return h >= 8 && h < 22; }), on.at.map(x => x[1])), `${size}: none of them at night`);
    await pg.click('[data-al=exp]'); await until(() => c.sent.some(x => x.act === 'plan'), 4000); const p = c.sent.filter(x => x.act === 'plan').pop();
    T.ok(p && !p.at.some(x => x[0] === 'exp') && p.at.some(x => x[0] === 'away'), `${size}: a switched-off kind leaves the list`); await pg.click('[data-al=exp]');
    if (size === 'desktop') {
      // A real push into the real service worker, with the game in view and then with it closed.
      const cdp = await ctx.newCDPSession(pg); let reg = ''; cdp.on('ServiceWorker.workerRegistrationUpdated', e => e.registrations.forEach(r => { if (!r.isDeleted) reg = r.registrationId; })); await cdp.send('ServiceWorker.enable'); await until(() => reg, 5000);
      const push = d => cdp.send('ServiceWorker.deliverPushMessage', { origin, registrationId: reg, data: JSON.stringify(d) }), shown = () => pg.evaluate(async () => (await (await navigator.serviceWorker.getRegistration('/')).getNotifications()).map(n => n.title + '|' + n.body));
      await push({ k: 'exp', n: 1 }); await pg.waitForTimeout(700); T.ok(!(await shown()).length, 'no alert while the player is looking at the game');
      await push({ k: 'test', n: 1 }); T.ok(await until(async () => (await shown()).some(x => /^Alerts are on/.test(x)), 4000), 'a test alert shows either way ' + JSON.stringify(await shown()));
    }
    await pg.evaluate(() => navigator.serviceWorker.dispatchEvent(Object.assign(new MessageEvent('message', { data: { lhgo: 'exp' } })))); await clear(pg);
    T.ok(await until(() => pg.evaluate(() => !document.getElementById('tab-guild').hidden), 4000), `${size}: tapping an expedition alert opens the board`);
    await settings(pg); await pg.click('#al-on'); await until(() => c.sent.some(x => x.act === 'off'), 4000); await pg.waitForTimeout(300);
    T.ok(c.sent.some(x => x.act === 'off') && await pg.evaluate(() => !LHDebug.S.settings.al.on && !document.querySelector('[data-al]')), `${size}: turning it off tells the server and hides the rest`);
    T.ok(!errs.length, `${size}: no page errors ${errs.join(' | ').slice(0, 200)}`); await ctx.close();
  });
  // Before the AWS step is run the alert part stays out of sight.
  const bare = (async () => { const c = cloud(true), { ctx, pg, errs } = await boot(br, url, 'desktop', mk, { api: c.api, ls: c.ls }); await pg.waitForTimeout(7500); await settings(pg);
    T.ok(await pg.evaluate(() => !document.getElementById('al-on') && !/Phone app/.test(document.getElementById('modalbody').textContent)) && !errs.length, 'without the alert server nothing about alerts shows'); await ctx.close(); })();
  const guest = (async () => { const { ctx, pg } = await boot(br, url, 'phone', mk); await pg.waitForTimeout(1500); await clear(pg); await pg.evaluate(() => document.getElementById('mb-app').click());
    T.ok(await pg.evaluate(() => /Sign in first/.test(document.getElementById('modalbody').textContent) && !!document.getElementById('ins-in')), 'phone: a guest is told to sign in before adding it'); await SHOT(pg, 'install-guest-phone'); await ctx.close(); })();
  // A release reaches a player who has alerts on. Same site, then a new build on it.
  const ROOT = path.join(__dirname, '../../lanternhold'), OLD = JSON.parse(fs.readFileSync(ROOT + '/version.json')).build, NEW = '209901010000'; let live = OLD;
  const s2 = http.createServer((q, r) => { const f = path.join(ROOT, q.url.split('?')[0].replace(/^\/$/, '/index.html')); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    let b = fs.readFileSync(f); if (/\.(html|js|css|json)$/.test(f)) b = b.toString().split(OLD).join(live); r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' }[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'max-age=600' }); r.end(b); });
  await new Promise(ok => s2.listen(0, '127.0.0.1', ok)); const u2 = 'http://127.0.0.1:' + s2.address().port + '/';
  const release = (async () => { const { ctx, pg } = await boot(br, u2, 'desktop', mk);
    await pg.evaluate(async () => { await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }); await navigator.serviceWorker.ready; }); await pg.reload(); await pg.waitForFunction(() => window.LHDebug && navigator.serviceWorker.controller);
    T.ok(await pg.evaluate(() => window.LH_BUILD) === OLD, 'update: an old build is running, with the service worker in charge of the page');
    live = NEW; await pg.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await pg.waitForSelector('#up-now', { timeout: 30000 }); await pg.click('#up-now');
    T.ok(await until(() => pg.evaluate(() => window.LH_BUILD === '209901010000').catch(() => false)), 'update: the new build is found and loads');
    await ctx.close(); })();
  await Promise.all([...sizes, bare, guest, release]); srv.close(); s2.close(); await br.close(); process.exit(T.done() ? 1 : 0);
})();
