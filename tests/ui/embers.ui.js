// node tests/ui/embers.ui.js   (SHOTS=dir to save screenshots)
// v161 Hold works for Embers (John, 2 Dec 2026): the Hold works window and Pip's Gilded Casket show flat Ember prices and
// the Embers to spend; buying a work takes Embers, not gold; the top bar Ember tip gives Embers to spend (no extra text: the phone bar is full); the v161 What's new
// opens once for a player on v160. (Replaces the v158 holdprice check: works no longer follow income.)
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('embers ui');
const np = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Testa', 'unsworn'); s.levels.you = 200; s.maxFloor = 1; s.maxFloorEver = 160; s.floor = 1; s.np = 1;
  s.gold = 1e9; s.reno = {}; s.embers = 900; s.emberSpend = 300; s.emberSpent = 0; return s; };
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, np); await pg.waitForTimeout(1000); await clear(pg);
    const top = await pg.evaluate(() => { const e = document.getElementById('embstat'); return e ? e.dataset.tip : ''; });
    T.ok(/You also have 300 Embers to spend/.test(top), `${size}: the top bar Ember tip gives Embers to spend (${top.slice(80, 140)})`);
    await pg.evaluate(() => { const b = document.createElement('button'); b.dataset.camp = 'hold'; document.body.appendChild(b); b.click(); b.remove(); }); await pg.waitForTimeout(600);
    await pg.evaluate(() => document.querySelector('#townbox [data-hold=workswin], #townbox [data-hold=works]').click()); await pg.waitForTimeout(500);
    const r = await pg.evaluate(() => { const rows = [...document.querySelectorAll('#modal .rgrow')], tw = rows.find(x => /Watchtower/.test(x.textContent)), gd = rows.find(x => /Lantern Garden/.test(x.textContent));
      const b = tw.querySelector('button'), g = gd.querySelector('button');
      return { txt: document.getElementById('modal').textContent, tw: b.textContent, twOff: b.disabled, gd: g.textContent, gdOff: g.disabled, flame: !!b.querySelector('use[href="#i-flame"]') }; });
    T.ok(r.tw === '240' && !r.twOff && r.flame, `${size}: Watchtower button shows 240 with an Ember icon (${r.tw}, off ${r.twOff})`);
    T.ok(r.gd === '720' && r.gdOff, `${size}: Lantern Garden (720) is greyed out with 300 to spend`);
    T.ok(/300 Embers to spend/.test(r.txt) && /never lowers your Ember bonus/.test(r.txt) && !/best daily income/.test(r.txt), `${size}: window explains Embers to spend`);
    if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/works-' + size + '.png' });
    await pg.evaluate(() => [...document.querySelectorAll('#modal [data-reno]')].find(b => b.dataset.reno === 'tower').click()); await pg.waitForTimeout(600);
    const b = await pg.evaluate(() => { const S = window.LHDebug.S; return { tower: !!(S.reno && S.reno.tower), es: S.emberSpend, e: S.embers, g: S.gold, top: document.getElementById('embstat').dataset.tip }; });
    T.ok(b.tower && b.es === 60 && b.e === 900 && b.g >= 1e9, `${size}: buying the Watchtower takes 240 Embers to spend, not gold or the bonus (${JSON.stringify(b)})`);
    // Pip's wagon
    await pg.evaluate(() => { document.getElementById('modal').hidden = true; window.LHDebug.visitEnch('dicer'); }); await pg.waitForTimeout(800);
    const p = await pg.evaluate(() => { const pan = document.getElementById('enchpanel'), c = pan && pan.querySelector('[data-crate="casket"]'), o = pan && pan.querySelector('[data-crate="coffer"]');
      return { txt: pan ? pan.textContent : '', c: c && c.textContent, cOff: c && c.disabled, cf: !!(c && c.querySelector('use[href="#i-flame"]')), of: !!(o && o.querySelector('use[href="#i-coin"]')) }; });
    T.ok(p.c === '120' && p.cOff && p.cf, `${size}: Gilded Casket shows 120 Embers, greyed out with 60 to spend (${p.c}, ${p.cOff})`);
    T.ok(p.of && /Gilded Casket costs Embers to spend/.test(p.txt), `${size}: the Coffer still shows gold and the note explains it`);
    if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/pip-' + size + '.png' });
    // What's new for a v160 player
    await pg.evaluate(() => { const S = window.LHDebug.S; S.notesShown = 160; S.seenNotes = 160; window.LHDebug.save(); });
    await pg.reload(); await pg.waitForFunction(() => window.LHDebug && window.LHDebug.S && window.LHDebug.S.hero, null, { timeout: 15000 });
    await pg.waitForTimeout(6000);
    const w = await pg.evaluate(() => ({ open: !document.getElementById('modal').hidden, txt: document.getElementById('modal').textContent }));
    T.ok(w.open && /Hold works for Embers, wage-free Quartermaster/.test(w.txt), `${size}: v161 What's new opens (${w.open}, ${w.txt.slice(0, 60)})`);
    if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/v161-whats-new-' + size + '.png' });
    T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
