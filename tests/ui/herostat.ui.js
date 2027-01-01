// node tests/ui/herostat.ui.js
// Hero stats on rings and trinkets (John, 1 Jan 2027): the item card, a companion's card, the Stats page and trading.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('hero stat gear'), SH = process.env.SHOTS;
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Testa', 'unsworn'); s.levels.you = 200; s.hxp = 2e6; s.maxFloor = s.maxFloorEver = 76; s.floor = 1; s.attr = { int: 25, lck: 10 };
  const c = L.MEMBERS.find(m => m.cls === 'tank' && !m.uniq).id; if (!s.unlocked.includes(c)) s.unlocked.push(c); s.levels[c] = 200; L.seat(s, c, 1);
  const add = x => s.bag.push(L.normItem(Object.assign({ cls: 'mage', rar: 'epic', ilvl: 75, up: 2, en: '' }, x)));
  add({ uid: 'a1', slot: 'ring', hs: 'lck', en: 'd5i4' }); add({ uid: 'a2', slot: 'neck', hs: 'lck' }); add({ uid: 'a3', slot: 'ring', cls: 'tank', hs: 'str' }); add({ uid: 'a4', slot: 'ring' });
  L.equip(s, 'you', 'a1'); L.equip(s, 'you', 'a2'); L.equip(s, c, 'a3'); return s; };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  await Promise.all(['desktop', 'phone'].map(async size => {
    const { pg, errs } = await boot(br, url, size, mk); await pg.waitForTimeout(900); await clear(pg); pg.setDefaultTimeout(5000);
    await pg.click('[data-tab=gear]'); await pg.waitForTimeout(400);
    const card = async uid => { const r = await pg.evaluate(u => { const d = document.createElement('div'); d.dataset.item = u; document.getElementById('tab-gear').appendChild(d); d.click(); d.remove(); const b = document.getElementById('modalbody'), x = b.querySelector('.ihs'); return { hs: x ? x.textContent : '', all: b.textContent, wide: b.scrollWidth > b.clientWidth + 1, sell: !!b.querySelector('#i-mkt') }; }, uid); if (SH) await pg.screenshot({ path: SH + '/' + uid + '-' + size + '.png' }); return r; };
    const a = await card('a1'); T.ok(/\+4 Luck for your hero/.test(a.hs) && /\+2% Forge recipe chance/.test(a.hs) && !/undefined|NaN/.test(a.hs) && !a.wide, size + ': the card: ' + a.hs);
    T.ok(!a.sell && /cannot be sold on the market or sent by mail yet/.test(a.all), size + ': not for trade until the server keeps the stat');
    const b = await card('a3'); T.ok(/\+4 Strength for your hero/.test(b.hs) && /Does nothing on/.test(b.hs) && !b.wide, size + ': on a companion: ' + b.hs);
    const c = await card('a4'); T.ok(!c.hs, size + ': an ordinary ring says nothing'); await clear(pg);
    await pg.evaluate(() => document.querySelector('[data-tab=skills],[data-tab=rekindle]').click()); await pg.waitForTimeout(500);
    const st = await pg.evaluate(() => { const e = [...document.querySelectorAll('#charsheet .cstat')].find(x => /Luck/.test(x.textContent)); const r = document.getElementById('charsheet'); return { t: e.textContent, n: e.querySelector('.cscore b').textContent, wide: r.scrollWidth > r.clientWidth + 1 }; });
    T.ok(st.n === '28' && /\+8 from gear/.test(st.t) && !st.wide, size + ': Stats page shows Luck 28, +8 from gear');
    if (SH) await (await pg.$('#charsheet')).screenshot({ path: SH + '/stats-' + size + '.png' });
    // Kyvia, 1 Jan 2027: stat pieces could not be mass scrapped. Now a tick takes them, off by default
    await clear(pg); await pg.evaluate(() => { const S = LHDebug.S, L = LHDebug.L; for (let i = 0; i < 3; i++) S.bag.push(L.normItem({ uid: 'h' + i, cls: 'mage', slot: 'ring', rar: 'epic', ilvl: 10 + i, up: 0, en: '', hs: 'lck' })); });
    const open = id => pg.evaluate(i => document.getElementById(i).click(), id), fits = () => pg.evaluate(() => { const b = document.getElementById('modalbody'); return b.scrollWidth <= b.clientWidth + 1; });
    await open('g-scrap'); await pg.locator('[data-opt=epic]').check(); await pg.waitForTimeout(200); const left = () => pg.evaluate(() => LHDebug.S.bag.filter(x => /^h\d/.test(x.uid)).length), label = () => pg.locator('#s-go').innerText();
    const off = await label(); T.ok(!(await pg.locator('[data-opt=hs]').isChecked()), size + ': the choice starts off'); await pg.locator('[data-opt=hs]').check(); await pg.waitForTimeout(200); const on = await label();
    T.ok(+on.match(/\d+/)[0] === +off.match(/\d+/)[0] + 3 && await fits(), `${size}: mass scrap ${off} -> ${on}`); if (SH) { await pg.locator('[data-opt=hs]').scrollIntoViewIfNeeded(); await pg.screenshot({ path: SH + '/scrap-' + size + '.png' }); }
    await pg.click('#s-go'); await pg.waitForTimeout(300); T.ok(await left() === 0 && await pg.evaluate(() => ['a1', 'a2', 'a3'].every(u => LHDebug.L.itemOf(LHDebug.S, u))), size + ': the spares are gone, worn pieces stay'); await clear(pg);
    await open('g-auto'); await pg.waitForTimeout(200); await pg.locator('#as-hs').check(); await pg.waitForTimeout(200); T.ok(await pg.evaluate(() => LHDebug.S.autoScrap.hs === true) && await pg.locator('#as-hs').isChecked() && await fits(), size + ': auto-scrap has the same choice'); if (SH) { await pg.locator('#as-hs').scrollIntoViewIfNeeded(); await pg.screenshot({ path: SH + '/auto-' + size + '.png' }); } await clear(pg);
    T.ok(!errs.length, size + ': no page errors ' + errs.slice(0, 2));
  }));
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
