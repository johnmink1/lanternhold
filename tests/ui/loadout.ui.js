// node tests/ui/loadout.ui.js
// Naming gear loadouts (Kyvia, 1 Jan 2027): rename, keep the name on Save, bad input, a lapsed Lanternholder, no overflow.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('loadout names'), SH = process.env.SHOTS;
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Testa', 'unsworn'); s.levels.you = 200; s.hxp = 2e6; s.maxFloor = s.maxFloorEver = 76; s.floor = 1; s.pass = Date.now() + 9e8;
  s.bag.push(L.normItem({ uid: 'a1', slot: 'ring', cls: 'mage', rar: 'epic', ilvl: 75, up: 2, en: '' })); L.equip(s, 'you', 'a1'); return s; };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  await Promise.all(['desktop', 'phone'].map(async size => {
    const { pg, errs } = await boot(br, url, size, mk); await pg.waitForTimeout(900); await clear(pg); pg.setDefaultTimeout(5000);
    await pg.click('[data-tab=gear]'); await pg.waitForTimeout(400);
    const names = () => pg.evaluate(() => [...document.querySelectorAll('#loadouts .lo b')].map(b => b.textContent));
    const name = async (i, v, key) => { await pg.click('[data-loname="' + i + '"]'); if (SH && v === 'Boss set') await pg.screenshot({ path: SH + '/rename-' + size + '.png' }); await pg.fill('#lo-name', v); if (key) await pg.press('#lo-name', key); else await pg.click('#lo-ok'); };
    T.ok((await names()).length === 4 && !await pg.$('[data-loname]'), size + ': four slots, nothing to rename before a save');
    await pg.click('[data-losave="0"]'); await pg.click('[data-losave="1"]');
    await name(0, 'Boss set'); T.ok((await names())[0] === 'Boss set' && await pg.evaluate(() => document.getElementById('modal').hidden), size + ': renamed and the window closed');
    await name(1, '  <b>WWWWWWWWWWWWWWWWWWWWWWWW', 'Enter'); const n1 = (await names())[1]; T.ok(/^bW+$/.test(n1) && n1.length <= 20, size + ': Enter saves, tags and extra length are dropped (' + n1 + ')');
    await pg.click('[data-losave="0"]'); T.ok((await names())[0] === 'Boss set', size + ': saving over it keeps the name');
    const kept = await pg.evaluate(() => { const S = window.LHDebug.S; window.LHDebug.save(); return JSON.parse(JSON.stringify(S.loadouts)).map(l => [l.n, l.g.you && Object.values(l.g.you)[0]]); });
    T.ok(kept[0][0] === 'Boss set' && kept[0][1] === 'a1', size + ': the gear is still in it');
    await clear(pg); const wide = await pg.evaluate(() => { const r = document.getElementById('loadouts'); return r.scrollWidth > r.clientWidth + 1 || [...r.querySelectorAll('.lo')].some(x => x.scrollWidth > x.clientWidth + 1); });
    T.ok(!wide, size + ': the longest name fits the row');
    if (SH) { await pg.evaluate(() => document.getElementById('loadouts').scrollIntoView({ block: 'center' })); await pg.screenshot({ path: SH + '/row-' + size + '.png' }); }
    await name(0, '   '); T.ok((await names())[0] === 'Set 1', size + ': an empty name goes back to Set 1');
    await pg.evaluate(() => { Object.assign(window.LHDebug.S, { pass: 0, passTrial: 0, sub: 0 }); }); await pg.click('[data-losave="0"]'); await pg.waitForTimeout(200);
    const lk = await pg.evaluate(() => [window.LH.nameLoadout(window.LHDebug.S, 1, 'x'), !!document.querySelector('[data-lolock="1"]'), document.querySelectorAll('#loadouts .lo b')[1].textContent]);
    T.ok(lk[0] === false && lk[1] && lk[2] === n1, size + ': without Lanternholder a saved set is locked but keeps its name');
    T.ok(!errs.length, size + ': no page errors ' + errs.slice(0, 2));
  }));
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
