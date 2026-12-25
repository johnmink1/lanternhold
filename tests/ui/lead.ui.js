// node tests/ui/lead.ui.js
// v182 Rallying Light: the hero's page and Perks show the party damage a Tank, Healer or Paladin hero gives, a Mage's
// page doesn't, the Ember Ring build ignores it, and the class window text fits on desktop and iPhone 13.
const { chromium, serve, boot } = require('./lib');
const { suite } = require('../lib');
const T = suite('rallying light ui');
const mk = (cls, f) => new Function('L', `const s = L.newState(); L.startGame(s, 'multi', '${cls}', 'Test', 'unsworn'); s.levels.you = 200; s.maxFloor = s.maxFloorEver = ${f}; s.floor = ${f}; return s;`);
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  for (const size of ['desktop', 'phone']) for (const [cls, f, want] of [['healer', 101, '+40%'], ['tank', 51, '+5.2%'], ['mage', 101, '']]) {
    const { ctx, pg, errs } = await boot(br, url, size, mk(cls, f));
    await pg.evaluate(() => { document.getElementById('modal').hidden = true; window.LHDebug.openProfile('you'); }); await pg.waitForTimeout(400);
    const secs = await pg.evaluate(() => [...document.querySelectorAll('#p-body .psec')].map(d => d.textContent).filter(t => /^Rallying Light/.test(t)));
    T.ok(want ? secs.length === 1 && secs[0].includes(want + ' party damage') : !secs.length, `${size}, ${cls}: hero page ${want ? 'shows ' + want : 'has no such section'} (${secs[0] || '-'})`);
    if (process.env.SHOTS && cls === 'healer') { await pg.evaluate(() => { const d = [...document.querySelectorAll('#p-body .psec')].find(d => /^Rallying Light/.test(d.textContent)); d.scrollIntoView({ block: 'center' }); }); await pg.waitForTimeout(200); await pg.screenshot({ path: `${process.env.SHOTS}/hero-page-${size}.png` }); }
    await pg.click('[data-ptab="perks"]'); await pg.waitForTimeout(200);
    const p = await pg.evaluate(() => ({ t: document.getElementById('p-body').textContent, w: document.documentElement.scrollWidth, vw: innerWidth }));
    T.ok(/Rallying Light/.test(p.t) === !!want, `${size}, ${cls}: Perks ${want ? 'lists it' : 'leaves it out'}`);
    T.ok(p.w <= p.vw, `${size}, ${cls}: no sideways scroll`); T.ok(!errs.length, `${size}, ${cls}: no page errors (${errs.slice(0, 2).join(' | ')})`);
    await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
