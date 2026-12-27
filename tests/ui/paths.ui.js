// node tests/ui/paths.ui.js   (SHOTS=dir to save screenshots)
// v177 (John, 23 Dec 2026): a Rekindle leads to "Choose your path"; the badge by the Map button shows the path; the
// v177 What's new opens once for an older player.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('Rekindle paths ui');
const vet = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Testa', 'unsworn'); s.levels.you = 300; s.maxFloor = s.maxFloorEver = 231; s.floor = 221; s.autoAdvance = false;
  s.embers = 900; s.emberSpend = 300; s.kindling = 20; s.hxp = 3e6; s.grand = { rekindle: 1 }; s.stats.rekindles = 5; for (let i = 0; i < 30; i++) { s.mast[i] = 7; s.mastE[i] = 20; } return s; };
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  await Promise.all(['desktop', 'phone'].map(async size => {
    const { ctx, pg, errs } = await boot(br, url, size, vet); await pg.waitForTimeout(1000); await clear(pg);
    const shot = n => process.env.SHOTS ? pg.screenshot({ path: process.env.SHOTS + '/' + n + '-' + size + '.png' }) : null;
    const open = async () => { await clear(pg); await pg.evaluate(() => { document.querySelector('.tabs [data-tab="rekindle"]').click(); const v = document.querySelector('[data-rkv="rekindle"]'); if (v) v.click(); }); await pg.waitForTimeout(1200); await pg.evaluate(() => document.getElementById('btn-rekindle').click()); };
    const fits = () => pg.evaluate(() => { const b = document.getElementById('modalbody'); return { txt: b.textContent, h: b.scrollHeight - b.clientHeight, w: b.scrollWidth - b.clientWidth, page: document.documentElement.scrollWidth - innerWidth }; });
    let r = await pg.evaluate(() => getComputedStyle(document.getElementById('pathchip')).display); T.ok(r === 'none', `${size}: no badge without a path`);
    await open(); await pg.evaluate(() => { document.querySelector('#modal input[value="51"]').click(); document.getElementById('m-yes').click(); });
    r = await fits(); T.ok(/Choose your path/.test(r.txt) && /Path of Greed.*Path of Embers.*Path of the Hunt/.test(r.txt), `${size}: the path window opens`);
    T.ok(r.h <= 1 && r.w <= 1 && r.page <= 1, `${size}: it fits without scrolling (${r.h}, ${r.w})`);
    r = await pg.evaluate(() => ({ off: document.getElementById('m-path').disabled, k: window.LHDebug.S.stats.rekindles, f: window.LHDebug.S.maxFloor })); T.ok(r.off && r.k === 5 && r.f === 231, `${size}: nothing has reset yet`);
    await pg.click('[data-path="ember"]'); await shot('choose');
    await pg.click('#m-back'); r = await pg.evaluate(() => [document.getElementById('modal').hidden, window.LHDebug.S.stats.rekindles, window.LHDebug.S.maxFloor]); T.ok(r[0] && r[1] === 5 && r[2] === 231, `${size}: Cancel closes it and nothing resets (${r})`);
    await open(); await pg.evaluate(() => { document.querySelector('#modal input[value="51"]').click(); document.getElementById('m-yes').click(); });
    await pg.click('#m-nopath'); r = await pg.evaluate(() => [document.getElementById('modal').hidden, window.LHDebug.S.stats.rekindles, document.getElementById('m-path').disabled]); T.ok(!r[0] && r[1] === 5 && !r[2], `${size}: No path only marks the card (${r})`); await shot('nopath');
    await pg.click('[data-path="ember"]');
    await pg.click('#m-path'); r = await pg.evaluate(() => { const S = window.LHDebug.S; return { p: S.path, f: S.floor, k: S.stats.rekindles, open: !document.getElementById('modal').hidden }; });
    T.ok(r.p === 'ember' && r.f === 51 && r.k === 6 && !r.open, `${size}: the run starts at floor 51 on the path (${JSON.stringify(r)})`);
    await pg.waitForTimeout(1500); await clear(pg); await pg.waitForTimeout(500);
    r = await pg.evaluate(() => { const b = document.getElementById('pathchip'), g = document.getElementById('goal'), m = document.getElementById('btn-map'), x = b.getBoundingClientRect(), y = g.getBoundingClientRect(), z = m.getBoundingClientRect(), hit = (p, q) => p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1; return { w: x.width, over: hit(x, y) || hit(x, z) || hit(y, z), right: x.right <= innerWidth, page: document.documentElement.scrollWidth - innerWidth, label: b.getAttribute('aria-label') }; });
    T.ok(r.w > 20 && !r.over && r.right && r.page <= 1 && r.label === 'Path of Embers', `${size}: the badge shows and covers nothing (${JSON.stringify(r)})`); await pg.evaluate(() => { const f = document.querySelector('.tabs [data-tab="fight"]'); if (f && f.offsetParent) f.click(); scrollTo(0, 0); }); await pg.waitForTimeout(700); await shot('run');
    await pg.click('#pathchip'); r = await fits(); T.ok(/Your path.*25% less lantern time/.test(r.txt), `${size}: tapping the badge explains the path`); await shot('badge');
    await pg.reload(); await pg.waitForFunction(() => window.LHDebug && window.LHDebug.S && window.LHDebug.S.hero, null, { timeout: 15000 }); await pg.waitForTimeout(800);
    r = await pg.evaluate(() => [window.LHDebug.S.path, document.getElementById('pathchip').hidden]); T.ok(r[0] === 'ember' && !r[1], `${size}: the path survives a reload`);
    await clear(pg); await pg.evaluate(() => { const S = window.LHDebug.S; S.maxFloor = 231; S.levels.you = 300; }); await open(); await pg.evaluate(() => { document.getElementById('m-yes').click(); document.getElementById('m-nopath').click(); document.getElementById('m-path').click(); }); await pg.waitForTimeout(600);
    r = await pg.evaluate(() => [window.LHDebug.S.path, window.LHDebug.S.stats.rekindles, document.getElementById('pathchip').hidden]); T.ok(r[0] === '' && r[1] === 7 && r[2], `${size}: No path rekindles and the badge goes (${r})`);
    await pg.evaluate(() => { const S = window.LHDebug.S; S.notesShown = 175; S.seenNotes = 175; window.LHDebug.save(); }); await pg.reload();
    const w = await pg.waitForFunction(() => !document.getElementById('modal').hidden && /Choose your path/.test(document.getElementById('modal').textContent), null, { timeout: 15000 }).then(() => 1, () => 0);
    T.ok(w, `${size}: v177 What's new opens` + (w ? '' : ' ' + await pg.evaluate(() => JSON.stringify([window.LHDebug.S.notesShown, document.getElementById('modal').hidden, document.getElementById('modalbody').textContent.slice(0, 120)])))); await shot('whats-new');
    T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close();
  }));
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
