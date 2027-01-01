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
    T.ok(!errs.length, size + ': no page errors ' + errs.slice(0, 2));
  }));
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
