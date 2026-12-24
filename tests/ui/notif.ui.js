// node tests/ui/notif.ui.js   (SHOTS=dir to save screenshots)
// v180 (Kyvia, Discord 24 Dec 2026): gear, relics and eggs, and Forge recipes each have their own pop-up switch.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('pop-up switches');
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Testa', 'tide'); s.maxFloor = s.maxFloorEver = 81; s.floor = 71; s.levels.you = 300; s.settings.toastOff = { loot: 1 }; delete s.settings.lootSplit; return s; };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  await Promise.all(['desktop', 'phone'].map(async size => {
    const { ctx, pg, errs } = await boot(br, url, size, mk); await pg.waitForTimeout(1200); await clear(pg);
    const open = () => pg.evaluate(() => { document.getElementById('btn-settings').click(); return Object.fromEntries([...document.querySelectorAll('[data-notif]')].map(c => [c.dataset.notif, c.checked])); });
    // Pushes one find of each kind and returns the titles that popped up.
    const finds = () => pg.evaluate(async () => {
      const { L, events } = window.LHDebug, seen = [], ob = new MutationObserver(l => l.forEach(m => m.addedNodes.forEach(n => seen.push(n.textContent)))); ob.observe(document.getElementById('toasts'), { childList: true });
      const it = L.rollGear(window.LHDebug.S, 71); it.rar = 'epic';
      events.push({ type: 'loot', item: it }, { type: 'relic', level: 1, relic: L.RELICS[0] }, { type: 'daycap', k: 'egg' }, { type: 'recipe', id: Object.keys(L.RECIPE_BY)[0] });
      await new Promise(r => setTimeout(r, 1500)); ob.disconnect(); const t = seen.join('|');
      return { gear: t.includes(L.gearName(it)), relic: t.includes('Relic found'), egg: t.includes('Daily egg limit'), recipe: t.includes('Recipe found') };
    });
    let c = await open();
    T.ok(!c.loot && !c.daily && c.recipe && c.progress, `${size}: an old save with loot off keeps gear and relics off, recipes on`);
    const fit = await pg.evaluate(() => { const m = document.querySelector('[data-notif=recipe]').closest('label'), d = m.closest('details'); if (d) d.open = true; m.scrollIntoView({ block: 'center' }); return m.offsetHeight > 0 && document.documentElement.scrollWidth <= innerWidth + 1 && m.scrollWidth <= m.clientWidth + 1; });
    T.ok(fit, `${size}: the switches fit`); if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/notif-' + size + '.png' });
    await clear(pg); let f = await finds();
    T.ok(!f.gear && !f.relic && !f.egg && f.recipe, `${size}: only the recipe pops up ${JSON.stringify(f)}`);
    await open(); await pg.evaluate(() => { document.querySelector('[data-notif=daily]').click(); document.querySelector('[data-notif=recipe]').click(); }); await clear(pg); f = await finds();
    T.ok(!f.gear && f.relic && f.egg && !f.recipe, `${size}: each switch works alone ${JSON.stringify(f)}`);
    await pg.reload(); await pg.waitForTimeout(1500); await clear(pg); c = await open();
    T.ok(!c.loot && c.daily && !c.recipe, `${size}: the choice survives a reload`);
    T.ok(!errs.length, `${size}: no page errors ${errs.join(' | ').slice(0, 200)}`); await ctx.close();
  }));
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
