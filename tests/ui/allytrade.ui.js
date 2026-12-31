// node tests/ui/allytrade.ui.js
// v206: the alliance set card and panel say what the set does, and spares trade for a chosen region piece.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('alliance set trade');
const SAVE = `L => { const s = L.newState(); L.startGame(s, "multi", "mage", "Test", "unsworn"); s.maxFloor = s.maxFloorEver = 345; s.floor = 1; s.levels.you = 900; s.boh = true; s.early = 1; s.hxp = 1e9; s.gear.you = {};
  const add = (k, i) => { const it = L.normItem({ uid: 't' + k + i, cls: 'tank', slot: k, rar: 'set', aset: 'unsworn', ilvl: 320 + i, up: 0, t: 0, en: '' }); s.bag.push(it); return it; };
  for (const k of L.RSET_SLOTS) s.gear.you[k] = add(k, 20).uid; for (let i = 0; i < 27; i++) add(L.RSET_SLOTS[i % 4], i % 9); return s; }`;
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch(), shot = process.env.SHOTS;
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, { toString: () => SAVE }); await clear(pg);
    const fits = () => pg.evaluate(() => { const c = document.querySelector('#modal .icard') || document.querySelector('#modal > *'), b = c.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth + 1 && [...c.querySelectorAll('button,select,.iset')].every(e => { const q = e.getBoundingClientRect(); return !q.width || (q.left >= b.left - 1 && q.right <= b.right + 1); }); });
    const txt = () => pg.evaluate(() => document.getElementById('modal').innerText), snap = async n => { if (shot) await pg.screenshot({ path: shot + '/' + n + '-' + size + '.png' }); };
    await pg.evaluate(() => { const b = document.querySelector('[data-tab="gear"]'); b && b.click(); }); await pg.waitForTimeout(400);
    const panel = await pg.evaluate(() => { const e = document.querySelector('.setinfo.aset'); if (!e) return ''; e.scrollIntoView({ block: 'center' }); return e.textContent; });
    T.ok(/The Open Road/.test(panel) && /Party buff: the party takes 15% less damage and deals 5% more/.test(panel), size + ': the worn set panel names the party buff'); await snap('panel');
    await pg.evaluate(() => { const S = window.LHDebug.S, it = S.bag.find(x => x.aset && !Object.values(S.gear.you).includes(x.uid)); const t = document.querySelector('#bag [data-item="' + it.uid + '"]'); t.click(); });
    await pg.waitForSelector('#i-trade'); let t = await txt();
    T.ok(/for any class/.test(t) && /Party buff/.test(t) && await fits(), size + ': the item card explains the set and fits'); await snap('card');
    await pg.evaluate(() => document.getElementById('i-trade').click()); await pg.waitForSelector('#tr-go'); t = await txt();
    T.ok(/You have 27/.test(t) && /Oathbound|Hushed/.test(t) && await fits(), size + ': the trade window counts 27 spares and fits');
    await pg.selectOption('#tr-set', '31'); await pg.evaluate(() => document.querySelector('[data-trs="feet"]').click()); await snap('trade');
    const count = () => pg.evaluate(() => ({ a: window.LHDebug.S.bag.filter(x => x.aset).length, r: window.LHDebug.S.bag.filter(x => x.rset === 31 && x.slot === 'feet').length }));
    await pg.evaluate(() => document.getElementById('tr-go').click()); let c = await count(); T.ok(c.a === 31 && c.r === 0, size + ': the first tap only asks');
    await pg.evaluate(() => document.getElementById('tr-go').click()); await pg.waitForTimeout(300); c = await count();
    T.ok(c.a === 6 && c.r === 1, size + ': the second tap trades 25 pieces for one (' + JSON.stringify(c) + ')'); t = await txt(); T.ok(/Surgeborn/.test(t), size + ': the new piece opens'); await snap('got');
    await pg.evaluate(() => { document.getElementById('i-close').click(); const S = window.LHDebug.S, it = S.bag.find(x => x.aset && !Object.values(S.gear.you).includes(x.uid)); document.querySelector('#bag [data-item="' + it.uid + '"]').click(); document.getElementById('i-trade').click(); });
    T.ok(await pg.evaluate(() => { const b = document.getElementById('tr-go'); return b.disabled && /Need 23 more/.test(b.textContent); }), size + ': short of 25 the button says how many are missing');
    T.ok(!errs.length, size + ': no page errors (' + errs.join('; ') + ')'); await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
