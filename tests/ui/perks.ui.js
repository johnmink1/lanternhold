// node tests/ui/perks.ui.js
// The Perks tab on your hero (Chipplin, Discord 1 Dec 2026): opens from the hero window, lists every unlocked bonus
// with numbers, fits a phone without sideways scroll, and a brand-new hero sees the "no bonuses yet" note.
const { chromium, serve, boot } = require('./lib');
const { suite } = require('../lib');
const T = suite('perks');
const RICH = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Test', 'tide');
  s.maxFloor = s.maxFloorEver = 123; s.floor = 120; s.embers = 35; s.relics = { locket: 4, dice: 2, moth: 90 }; s.kup = { edge: 3 }; s.mast = { 0: 7 }; s.reno = { tower: 1 }; return s; };
const NEW = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Test', 'unsworn'); return s; };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  for (const size of ['desktop', 'phone']) for (const [name, make] of [['rich save', RICH], ['new hero', NEW]]) {
    const { ctx, pg, errs } = await boot(br, url, size, make);
    await pg.evaluate(() => { document.getElementById('modal').hidden = true; window.LHDebug.openProfile('you'); });
    await pg.waitForTimeout(300); await pg.click('[data-ptab="perks"]'); await pg.waitForTimeout(200);
    const m = await pg.evaluate(() => ({ rows: [...document.querySelectorAll('.pkrow')].map(l => l.querySelector('.pkl b').textContent + ' ' + (l.querySelector('.pkv') ? l.querySelector('.pkv').textContent : '')), tiles: [...document.querySelectorAll('.pktile')].map(t => t.textContent), w: document.documentElement.scrollWidth, vw: innerWidth,
      note: document.getElementById('p-body').textContent, spill: [...document.querySelectorAll('.pkrow, .pktile, .pkcard summary')].filter(l => l.scrollWidth > l.clientWidth + 1).length }));
    if (name === 'rich save') {
      T.ok(m.rows.length >= 6, `${size}: perks listed (${m.rows.length})`);
      T.ok(m.rows.some(r => r === 'Party damage +140%'), `${size}: Embers row shows the real number`);
      T.ok(m.tiles.length === 6 && !m.tiles.some(t => /NaN|undefined/.test(t)), `${size}: six headline totals (${m.tiles.join(' | ')})`);
      T.ok(m.rows.some(r => /^Moth-wing Charm \+2%$/.test(r)), `${size}: capped relic shows its cap, not its raw level`);
      T.ok(!m.rows.some(r => /NaN|undefined|Infinity/.test(r)), `${size}: no broken numbers`);
    } else T.ok(/No bonuses yet|Party damage/.test(m.note), `${size}: new hero sees a sensible list or the empty note`);
    T.ok(m.w <= m.vw && !m.spill, `${size}, ${name}: no sideways scroll`);
    T.ok(!errs.length, `${size}, ${name}: no page errors (${errs.slice(0, 2).join(' | ')})`);
    await ctx.close();
  }
  await br.close(); srv.close();
  process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
