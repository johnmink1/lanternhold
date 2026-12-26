// node tests/ui/rows.ui.js   (SHOTS=dir to save screenshots)
// Hotfix 26 Dec 2026 (John's screenshot): v185 gave the Ember Ring's gear rows the class name the Hold works, Pip's wagon
// and Warden Sable's rows already had (.rgrow), so their text was squeezed into a 44px column beside a full-width button.
// In all three the text must get the room the button leaves, and the button only what its label needs.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('price rows');
const np = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Testa', 'unsworn'); s.levels.you = 200; s.maxFloor = 1; s.maxFloorEver = 160; s.floor = 1; s.np = 1;
  s.gold = 1e9; s.reno = {}; s.embers = 900; s.emberSpend = 300; s.emberSpent = 0; return s; };
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, np); await pg.waitForTimeout(1000); await clear(pg);
    const check = async (name, box) => {
      const rows = await pg.evaluate(box => [...document.querySelectorAll(box + ' .rgrow')].map(r => { const t = r.querySelector('div'), b = r.querySelector('.btn, .pill');
        return { n: t.querySelector('b').textContent, row: r.clientWidth, text: t.getBoundingClientRect().width, btn: b.getBoundingClientRect().width, over: r.scrollWidth > r.clientWidth + 1 }; }), box);
      const bad = rows.filter(r => r.over || r.text < r.row * .5 || r.btn > r.row * .45);
      T.ok(rows.length && !bad.length, `${size}: ${name}, ${rows.length} rows readable${bad.length ? ' ' + JSON.stringify(bad[0]) : ''}`);
      if (process.env.SHOTS) await pg.screenshot({ path: `${process.env.SHOTS}/${name.replace(/\W+/g, '-')}-${size}.png` });
    };
    await pg.evaluate(() => { const b = document.createElement('button'); b.dataset.camp = 'hold'; document.body.appendChild(b); b.click(); b.remove(); }); await pg.waitForTimeout(600);
    await pg.evaluate(() => document.querySelector('#townbox [data-hold=workswin], #townbox [data-hold=works]').click()); await pg.waitForTimeout(500);
    await check('Hold works', '#modal');
    for (const [kind, name] of [['dicer', 'Pip wagon'], ['portal', 'Warden Sable']]) {
      await pg.evaluate(k => { document.getElementById('modal').hidden = true; window.LHDebug.visitEnch(k); }, kind); await pg.waitForTimeout(800);
      await check(name, '#enchpanel');
    }
    T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
