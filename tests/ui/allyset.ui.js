// node tests/ui/allyset.ui.js
// Kyvia, Discord 28 Dec 2026: the map's Possible loot listed no rate for alliance Legendary sets on floors 311+.
const { chromium, serve, boot } = require('./lib');
const { suite } = require('../lib');
const T = suite('alliance set odds');
const SAVE = f => 'L => { const s = L.newState(); L.startGame(s, "multi", "rogue", "Test", "tide"); s.maxFloor = s.maxFloorEver = s.floor = ' + f + '; s.levels.you = 400; return s; }';
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch(), shot = process.env.SHOTS;
  for (const size of ['desktop', 'phone']) for (const f of [318, 305]) {
    const { ctx, pg, errs } = await boot(br, url, size, { toString: () => SAVE(f) }), n = size + ', floor ' + f;
    await pg.evaluate(() => { const m = document.getElementById('modal'); if (m) { delete m.dataset.lock; m.hidden = true; } document.getElementById('btn-map').click(); });
    await pg.waitForSelector('.dos', { timeout: 8000, state: 'attached' });
    if (!await pg.$('.dos-loot')) { await pg.evaluate(r => { const e = document.querySelector('[data-region="' + r + '"]'); e && e.dispatchEvent(new MouseEvent('click', { bubbles: true })); }, Math.floor((f - 1) / 10)); await pg.waitForSelector('.dos-loot', { timeout: 8000, state: 'attached' }); }
    const r = await pg.evaluate(() => { const l = [...document.querySelectorAll('.dos-loot .lt')].find(x => /Alliance Legendary set/.test(x.textContent)); if (!l) return null; l.scrollIntoView({ block: 'center' }); const b = l.getBoundingClientRect(); return { t: l.textContent, over: l.scrollWidth > l.clientWidth + 1, l: b.left, r: b.right, w: innerWidth }; });
    if (f > 310) { T.ok(r && /The Endless Maw/.test(r.t) && /Boss 3\.\d%|Boss 2\.9%/.test(r.t), n + ': the set and its rate are listed (' + (r && r.t) + ')'); T.ok(r && !r.over && r.l >= 0 && r.r <= r.w + 1, n + ': the row fits'); if (shot) await pg.screenshot({ path: shot + '/odds-' + size + '.png' }); }
    else T.ok(!r, n + ': not listed above floor 311');
    T.ok(!errs.length, n + ': no page errors (' + errs.join('; ') + ')'); await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
