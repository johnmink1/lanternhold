// node tests/ui/openmarket.ui.js
// One Market for all Riftfall tiers (John, 1 Jan 2027): what a buyer, a Riftfall seller and an admin see.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('open Market'), SH = process.env.SHOTS;
const mk = np => `L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Testa', 'unsworn'); s.levels.you = 200; s.hxp = 2e6; s.maxFloor = s.maxFloorEver = 120; s.floor = 1; s.gold = 5e6; s.np = ${np}; s.npAt = Date.now() - 2e8;
  s.bag.push(L.normItem({ uid: 'a1', cls: 'mage', slot: 'ring', rar: 'epic', ilvl: 90, up: 0, en: '', t: ${np} || undefined })); return s; }`;
const jwt = 'x.' + Buffer.from(JSON.stringify({ sub: 'u', email: 'a@b.c', 'cognito:groups': ['admins'] })).toString('base64url') + '.x';
const ls = { 'lanternhold.session.v1': { id: jwt, exp: Date.now() + 36e5, refresh: 'r', email: 'a@b.c' } };
// The Market shows 'Opening the stalls' while it loads, and can load twice after a tab change: read it until it has what is checked, 6 s at most.
const until = async (get, good) => { let v; for (const t = Date.now(); Date.now() - t < 6000;) { v = await get(); if (good(v)) break; await new Promise(k => setTimeout(k, 100)); } return v; };
const item = (ilvl, t, o) => Object.assign({ cls: 'mage', slot: 'ring', rar: 'epic', ilvl, up: 0, t }, o);
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  await Promise.all(['desktop', 'phone'].flatMap(size => [0, 2].map(async np => {
    const calls = [], k = size + (np ? ' Riftfall 2' : ' first run'); let open = true;
    const api = async (r, u, body) => { const p = new URL(u), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, ok = j => r.fulfill({ status: 200, headers: h, contentType: 'application/json', body: JSON.stringify(j) }).then(() => 1);
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: h }).then(() => 1);
      if (p.pathname === '/admin/players') return ok({ players: [], epoch: 0 }); const row = (id, n, pr, o) => Object.assign({ id, seller: 's' + n, name: 'Seller ' + n, n: 5, k: 1, price: pr, at: Date.now() - 1e6 }, o);
      if (p.pathname === '/shards') return ok(p.searchParams.get('mine') ? { me: 'me', l: [row('q1', 9, 3e6)], cap: 2e6, used: 5e5 } : { me: 'me', l: [row('q2', 1, 900)], hid: 2 });
      if (p.pathname === '/sigils') return ok({ me: 'me', listings: [row('q3', 1, 900)], hid: 1, cap: 2e6, used: 5e5, mine: [row('q4', 9, 3e6)] });
      if (!/^\/market/.test(p.pathname)) return 0;
      calls.push([p.pathname + p.search, body && JSON.parse(body)]);
      if (p.pathname === '/market/list') { const b = JSON.parse(body); if ('open' in b) { open = b.open; return ok({ ok: true, open }); } return ok({ ok: true, id: 'x' }); }
      if (p.pathname === '/market/buy') return ok({ ok: true, item: item(100, 3), price: 900 });
      const at = Date.now() - 1e6, l = (id, n, pr, it, o) => Object.assign({ id, cls: 'mage', seller: 's' + n, name: 'Seller ' + n, item: it, price: pr, at }, o);
      if (p.searchParams.get('mine')) return ok({ me: 'me', hs: 1, open, cap: 2e6, used: 5e5, listings: np ? [l('m1', 9, 1e6, item(90, 2), { cap: 2e6 }), l('m2', 9, 9e6, item(95, 2), { cap: 2e6 })] : [] });
      return ok({ me: 'me', hs: 1, open, listings: [l('b1', 1, 50, item(400, 3), { tier: 3 }), l('b2', 2, 900, item(100, 3), { tier: 3 }), l('b3', 3, 700, item(80, np || undefined))] }); };
    const { pg, errs } = await boot(br, url, size, mk(np), { ls, api }); await pg.waitForTimeout(1200); await clear(pg); pg.setDefaultTimeout(6000);
    await pg.evaluate(() => document.querySelector('[data-tab=market]').click()); await pg.waitForSelector('.mkcard');
    const v = await until(() => pg.evaluate(() => ({ c: [...document.querySelectorAll('.mkcard')].map(x => x.textContent), note: (document.querySelector('.mknote') || {}).textContent, wide: document.documentElement.scrollWidth > innerWidth + 1, clip: [...document.querySelectorAll('.mkcard *')].some(x => x.scrollWidth > x.clientWidth + 2 && getComputedStyle(x).display !== 'inline') })), x => x.c.length === 3);
    T.ok(/all=1/.test(calls.find(c => /cls=/.test(c[0]))[0]), k + ': asks for every tier');
    T.ok(/Can’t wear yet/.test(v.c[2]) && !/Can’t wear/.test(v.c[0] + v.c[1]), k + ': gear nobody here can wear is marked and comes last'); T.ok(/Riftfall 3 seller/.test(v.c[1]) && !/seller/.test(v.c[0]), k + ': the other tier is named');
    T.ok(/from Riftfall 2 and up/.test(v.note) === !!np && !v.wide && !v.clip, k + ': the note and the fit ' + JSON.stringify([v.wide, v.clip]));
    if (SH) await pg.screenshot({ path: SH + '/browse-' + np + '-' + size + '.png' });
    await pg.click('[data-tview=b2]'); await pg.waitForSelector('#l-buy'); if (SH) await pg.screenshot({ path: SH + '/listing-' + np + '-' + size + '.png' }); // a late list load can redraw the listing under the click, so open and buy again until the call goes out
    await until(async () => { const seen = () => calls.some(c => c[0] === '/market/buy'); if (seen()) return true; await pg.evaluate(() => { const b = document.getElementById('l-buy') || document.querySelector('[data-tview=b2]'); if (b) b.click(); }); await new Promise(k => setTimeout(k, 250)); return seen(); }, x => x); await pg.waitForTimeout(300);
    T.ok((calls.find(c => c[0] === '/market/buy') || [0, {}])[1].t === 3, k + ': the buy names the tier');
    await clear(pg); await pg.evaluate(() => { const b = document.querySelector('[data-tc=mine]'); b.click(); }); await pg.waitForTimeout(400);
    const m = await until(() => pg.evaluate(() => ({ cap: (document.getElementById('t-cap') || {}).textContent || '', c: [...document.querySelectorAll('.mkcard')].map(x => x.textContent) })), x => !np || (x.cap && x.c.length === 2));
    T.ok(np ? /1[.,]50?0?.*more gold today/.test(m.cap) && !/your tier only/.test(m.c[0]) && /your tier only/.test(m.c[1]) : !m.cap, k + ': My listings: ' + m.cap); if (SH) await pg.screenshot({ path: SH + '/mine-' + np + '-' + size + '.png' });
    for (const vw of ['shards', 'sigils']) { await pg.evaluate(x => document.querySelector('#mktseg [data-mv=' + x + ']').click(), vw); await pg.waitForSelector('.capnote'); const t = await until(() => pg.evaluate(() => ({ t: document.getElementById('tradebox').textContent, wide: document.documentElement.scrollWidth > innerWidth + 1 })), x => /your tier only/.test(x.t));
      T.ok(/can pay you 1[.,]50?0?.*more gold today/.test(t.t) && /(2 more are|1 more is) only open to the seller/.test(t.t) && /your tier only/.test(t.t) && !t.wide, k + ': ' + vw + ' say what the cap allows'); if (SH) await (await pg.$('#tradebox')).screenshot({ path: SH + '/' + vw + '-' + np + '-' + size + '.png' }); }
    await pg.evaluate(() => { document.querySelector('[data-tab=gear]').click(); const d = document.createElement('div'); d.dataset.item = 'a1'; document.getElementById('tab-gear').appendChild(d); d.click(); d.remove(); document.getElementById('i-mkt').click(); }); await pg.waitForTimeout(500);
    const say = () => pg.evaluate(() => { const e = document.getElementById('t-reach'); return e.hidden ? '' : e.textContent; }), set = x => pg.fill('#t-price', String(x));
    if (!np) T.ok(!(await say()), k + ': nobody is on an earlier tier, so nothing extra'); else {
      await set(1000); T.ok(/earlier tiers can buy it too\./.test(await say()), k + ': a small price'); if (SH) await pg.screenshot({ path: SH + '/sell-' + size + '.png' });
      await set(1.8e6); T.ok(/from midnight UTC/.test(await say()), k + ': over what is left today'); await set(3e6); T.ok(/Only your own tier/.test(await say()), k + ': over the cap'); }
    await clear(pg); if (!np) { await pg.evaluate(() => document.querySelector('[data-tab=admin]').click()); await pg.waitForSelector('#adm-mkt'); const sw = () => pg.evaluate(() => document.getElementById('adm-mkt').textContent); T.ok(await sw() === 'Close it', k + ': admins see the switch'); if (SH) await (await pg.$('#adminbox')).screenshot({ path: SH + '/admin-' + size + '.png' });
      await pg.evaluate(() => document.getElementById('adm-mkt').click()); await pg.waitForTimeout(300); T.ok(!open && await sw() === 'Open it', k + ': and it works'); }
    T.ok(!errs.length, k + ': no page errors ' + errs.slice(0, 2)); await pg.close();
  })));
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
