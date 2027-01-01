// node tests/ui/statbox.ui.js
// John, 1 Jan 2027: "Luck stat bonuses are longer than the description box, so you can't see all the bonuses".
// Every bonus of all seven stats must be readable in its box, and on hover, on computer and phone.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('stat boxes'), SH = process.env.SHOTS;
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Testa', 'unsworn'); s.levels.you = 200; s.hxp = 2e7; s.maxFloor = s.maxFloorEver = 76; s.floor = 1; s.attr = {}; L.STATS.forEach(x => s.attr[x.id] = 89);
  s.bag.push(L.normItem({ uid: 'a1', cls: 'rogue', slot: 'ring', rar: 'epic', ilvl: 75, up: 2, en: '', hs: 'lck' })); L.equip(s, 'you', 'a1'); return s; };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  await Promise.all(['desktop', 'phone'].map(async size => {
    const { pg, errs } = await boot(br, url, size, mk); await pg.waitForTimeout(900); await clear(pg); pg.setDefaultTimeout(5000);
    for (const pts of ['full', 'none']) {
      await pg.evaluate(p => { if (p === 'none') LHDebug.S.attr = {}; document.querySelector('[data-tab=party]').click(); document.querySelector('[data-tab=rekindle]').click(); }, pts); await pg.waitForTimeout(600);
      const r = await pg.evaluate(() => [...document.querySelectorAll('#charsheet .cstat')].map(e => { const s = e.querySelector('.ctx small'), q = e.querySelector('.ctx'), b = e.getBoundingClientRect(); return { score: e.querySelector('.cscore').textContent, fav: /Class bonus ×1\.5/.test(q.querySelector('b').textContent), n: q.querySelector('b').firstChild.textContent.trim(), t: s.textContent, cut: s.scrollWidth > s.clientWidth + 1 || s.scrollHeight > s.clientHeight + 2, out: b.right > innerWidth + 1, h: Math.round(b.height), tip: q.dataset.tip }; }));
      const cut = r.filter(x => x.cut || x.out).map(x => x.n); T.ok(r.length === 7 && !cut.length, `${size}, ${pts} points: nothing cut off (${cut.join() || 'heights ' + r.map(x => x.h).join()})`);
      // Kyvia, 1 Jan 2027: a small +10 under each score meant nothing; the two class stats say ×1.5 instead
      T.ok(r.every(x => /^\d+$/.test(x.score)) && r.filter(x => x.fav).map(x => x.n).join() === 'Dexterity,Luck', `${size}, ${pts} points: only the score shows, and a Rogue’s two class stats are marked`);
      if (pts === 'full') {
        T.ok(r.every(x => x.t.split(', ').every(b => x.tip.includes(b))) && !/undefined|NaN/.test(JSON.stringify(r)), size + ': the hover lists every bonus too');
        T.ok(/rare fish luck/.test(r[6].t), size + ': Luck shows its fish bonus: ' + r[6].t);
        if (size === 'desktop') { await pg.locator('#charsheet .cstat .ctx').last().hover(); await pg.waitForTimeout(600); const b = await pg.evaluate(() => { const e = document.querySelector('.tip:not([hidden])'); if (!e) return null; const q = e.getBoundingClientRect(); return { t: e.textContent, in: q.top >= 0 && q.bottom <= innerHeight && q.right <= innerWidth }; }); T.ok(b && b.in && /rare fish luck/.test(b.t), 'the hover window fits on the screen'); }
        if (SH) await pg.screenshot({ path: `${SH}/stat-${size}.png` });
      }
    }
    T.ok(!errs.length, size + ': no page errors ' + errs.slice(0, 2));
  }));
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
