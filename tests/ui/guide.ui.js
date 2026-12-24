// node tests/ui/guide.ui.js   (SHOTS=dir to save screenshots)
// v180 (John, 24 Dec 2026: "clean up the guide and update it"): every topic opens and fits on desktop and phone, every "?"
// points at a topic that exists, and nothing in the Guide is broken or out of date.
const fs = require('fs'), path = require('path');
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('guide');
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Testa', 'tide'); s.hxp = 3e7; s.levels.you = 300; s.maxFloor = s.maxFloorEver = 81; s.floor = 71; s.gold = 1e9; return s; };
(async () => {
  const src = ['ui.js', 'index.html'].map(f => fs.readFileSync(path.join(__dirname, '../../lanternhold', f), 'utf8')).join('\n');
  const asks = [...src.matchAll(/data-gtopic="\w+\|([^"']+)"/g), ...src.matchAll(/helpQ\('\w+', '([^']+)'\)/g)].map(m => m[1]);
  const { srv, url } = await serve(), br = await chromium.launch();
  await Promise.all(['desktop', 'phone'].map(async size => {
    const { ctx, pg, errs } = await boot(br, url, size, mk); await pg.waitForTimeout(1200); await clear(pg);
    await pg.evaluate(() => document.getElementById('btn-guide').click()); await pg.waitForTimeout(400);
    const cats = await pg.evaluate(() => [...document.querySelectorAll('.gnav button')].map(b => b.dataset.gcat)), titles = [];
    const nav = await pg.evaluate(() => { const n = document.querySelector('.gnav'); return n.scrollWidth <= n.clientWidth + 1 && [...n.children].every(b => b.scrollWidth <= b.clientWidth + 1 && b.getBoundingClientRect().height >= 36); });
    T.ok(nav, `${size}: every category is in view and fits`);
    if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/guide-' + size + '.png' });
    for (const c of cats) {
      await pg.evaluate(c => document.querySelector('[data-gcat="' + c + '"]').click(), c); await pg.waitForTimeout(120);
      const r = await pg.evaluate(() => { const b = document.querySelector('.gbody'), d = [...b.querySelectorAll('details.gcard')]; d.forEach(x => { x.open = true; }); const o = { t: d.map(x => x.dataset.gt), txt: b.innerText, wide: b.scrollWidth - b.clientWidth, page: document.documentElement.scrollWidth - innerWidth }; return o; });
      titles.push(...r.t); T.ok(r.wide <= 1 && r.page <= 1, `${size}: ${c} fits its window`);
      T.ok(!/undefined|NaN|\[object/.test(r.txt) && !/\bLevel\b/.test(r.txt), `${size}: ${c} has clean text`);
      if (process.env.SHOTS && c === 'gear') await pg.screenshot({ path: process.env.SHOTS + '/guide-open-' + size + '.png' });
    }
    T.ok(titles.length > 60 && new Set(titles).size === titles.length, `${size}: ${titles.length} topics, no doubles`);
    if (size === 'desktop') for (const a of new Set(asks)) T.ok(titles.includes(a), `the ? for "${a}" has a topic`);
    T.ok(!errs.length, `${size}: no page errors ${errs.join(' | ').slice(0, 200)}`); await ctx.close();
  }));
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
