// node tests/ui/comingnext.ui.js
// John, 6 Dec 2026: every act is open, so the Guide's Roadmap tab became one short "Coming next" card (no act track).
const { chromium, serve, boot } = require('./lib');
const { suite } = require('../lib');
const T = suite('coming next');
const MK = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Test', 'unsworn'); return s; };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, MK);
    await pg.evaluate(() => { document.getElementById('modal').hidden = true; document.getElementById('btn-guide').click(); });
    await pg.click('[data-gcat="roadmap"]');
    await pg.waitForSelector('.gbody .rmpanel');
    const r = await pg.evaluate(() => { const b = document.querySelector('.gbody'), nav = document.querySelector('.gnav .on');
      return { tab: nav && nav.textContent, track: !!b.querySelector('.rmtrack'), items: b.querySelectorAll('.rmitem').length, txt: b.textContent, wide: document.documentElement.scrollWidth - innerWidth }; });
    T.ok(/Coming next/.test(r.tab), `${size}: tab is named Coming next (${r.tab})`);
    T.ok(!r.track, `${size}: no act-by-act track`);
    T.ok(r.items >= 5 && /Siege of the Hold/.test(r.txt) && /Feb 1 to Apr 25/.test(r.txt) && /Jan 29 to 31/.test(r.txt), `${size}: lists what's coming (${r.items} items)`);
    T.ok(!/Opens Dec 4/.test(r.txt), `${size}: no stale "Opens Dec 4"`);
    T.ok(r.wide <= 0, `${size}: no sideways scroll (${r.wide})`);
    await pg.click('.rmitem summary');
    await pg.screenshot({ path: `/tmp/claude-0/comingnext-${size}.png` });
    T.ok(!errs.length, `${size}: no page errors (${errs.slice(0, 2).join(' | ')})`);
    await ctx.close();
  }
  await br.close(); srv.close();
  process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
