// node tests/ui/dcsafe.ui.js
// Discord on phones lays its title and Leave buttons over the top of the Activity (John, 1 Jan 2027: the buttons at the
// top could not be reached). With platform=mobile the game's top bar starts below them; on a computer nothing moves.
const { chromium, serve, SIZES } = require('./lib');
const { suite } = require('../lib');
const T = suite('discord phone top bar');
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  const look = async (size, q) => {
    const ctx = await br.newContext(SIZES[size]); const pg = await ctx.newPage(), errs = [];
    pg.on('pageerror', e => errs.push(e.message));
    await pg.goto(url + q); await pg.waitForSelector('header.top', { timeout: 15000 }); await pg.waitForTimeout(800);
    const skip = await pg.evaluate(() => { const b = document.querySelector('#lh-intro .i-skip'); return b ? b.getBoundingClientRect().top : null; });
    const r = await pg.evaluate(() => {
      const top = document.querySelector('header.top'), kids = [...top.querySelectorAll('button,a,.stat')].filter(e => e.getBoundingClientRect().height > 0);
      return { cls: document.documentElement.classList.contains('dcmobile'), first: Math.min(...kids.map(e => e.getBoundingClientRect().top)) };
    });
    await ctx.close(); return Object.assign(r, { errs, skip });
  };
  const ph = await look('phone', '?discord=mock&platform=mobile');
  T.ok(ph.cls, 'Discord on a phone marks the page');
  T.ok(ph.first >= 52, `top bar buttons start below Discord's buttons (${Math.round(ph.first)}px from the top)`);
  T.ok(ph.skip === null || ph.skip >= 52, `the intro's Skip button is below Discord's buttons (${ph.skip === null ? 'no intro' : Math.round(ph.skip) + 'px'})`);
  T.ok(!ph.errs.length, 'no page errors on the phone: ' + ph.errs.join(' | '));
  const pc = await look('desktop', '?discord=mock');
  T.ok(!pc.cls && pc.first < 40, `Discord on a computer keeps the top bar at the top (${Math.round(pc.first)}px)`);
  const web = await look('phone', '?platform=mobile');
  T.ok(!web.cls && web.first < 40, `the website on a phone is unchanged (${Math.round(web.first)}px)`);
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
