// node tests/ui/hold.ui.js   (SHOTS=dir to save screenshots)
// v154 Lantern Street (John, 1 Dec 2026: the Hold "looks cartoonish"; he picked the lit street). Checks on desktop and
// iPhone 13: the scene image loads, every place has a tap target that opens the right window, the street swipes on a
// phone without the page scrolling sideways, and every Act Two building, renovation and decoration changes the picture
// (before v154 only the 4 decorations did).
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('hold street');
const early = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Testa', 'unsworn'); s.levels.you = 120; s.maxFloor = s.maxFloorEver = 60; s.floor = 51; return s; };
const built = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Testa', 'unsworn'); s.levels.you = 200; s.maxFloor = s.maxFloorEver = 160; s.floor = 148; s.np = 1;
  s.hold = { barracks: 1, forge: 1, tower: 1, gate: 1 }; s.reno = { tower: 1, bath: 1, fire: 1, garden: 1, trim: 1, fount: 1, statue: 1, moth: 1 }; return s; };
const open = pg => pg.evaluate(() => { const b = document.createElement('button'); b.dataset.camp = 'hold'; document.body.appendChild(b); b.click(); b.remove(); });
const look = pg => pg.evaluate(() => { const i = document.querySelector('.hstreet img'), w = document.querySelector('.hstreet');
  return { ok: !!(i && i.complete && i.naturalWidth > 0), lots: [...document.querySelectorAll('.hlot')].map(b => b.dataset.hold), h2: (document.querySelector('#modal:not([hidden]) h2') || {}).textContent,
    scrollable: w ? w.scrollWidth > w.clientWidth + 4 : false, pageW: document.documentElement.scrollWidth, vw: innerWidth }; });
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  // 1. every build item changes the picture (scene drawn in the page from LHHold.svg)
  { const { ctx, pg, errs } = await boot(br, url, 'desktop', early); await pg.waitForTimeout(800);
    const r = await pg.evaluate(() => { const H = window.LHHold, base = { np: true, holdOpen: true, hold: {}, reno: {}, hero: 'rogue', party: [['tank', 0], ['healer', 0]] }, b = H.svg(base), out = {};
      for (const k of ['barracks', 'forge', 'tower', 'gate', 'maproom']) out['hold.' + k] = H.svg(Object.assign({}, base, { hold: { [k]: 1 } })) !== b;
      for (const k of ['tower', 'bath', 'fire', 'garden', 'moth', 'trim', 'fount', 'statue']) out['reno.' + k] = H.svg(Object.assign({}, base, { reno: { [k]: 1 } })) !== b;
      return out; });
    const shown = Object.keys(r).filter(k => r[k]);
    T.ok(shown.length === 13, `all 13 buildings, renovations and decorations change the scene (${shown.length}/13; before v154: 4/13)`);
    T.ok(!errs.length, `no page errors (${errs.join('; ')})`); await ctx.close(); }
  for (const size of ['desktop', 'phone']) {
    // 2. early Hold: tents, 5 places, each opens
    { const { ctx, pg, errs } = await boot(br, url, size, early); await pg.waitForTimeout(1000); await clear(pg); await open(pg); await pg.waitForTimeout(700);
      const a = await look(pg);
      T.ok(a.ok, `${size}: early scene image loads`); T.ok(a.lots.join() === 'camp,arm,ench,store,portal', `${size}: early tap targets (${a.lots.join()})`);
      T.ok(a.pageW <= a.vw, `${size}: no sideways page scroll`); if (size === 'phone') T.ok(a.scrollable, 'phone: the street swipes sideways');
      if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/after-early-' + size + '.png' });
      await pg.evaluate(() => document.querySelector('.hlot[data-hold=arm]').click()); await pg.waitForTimeout(400);
      const v = await pg.evaluate(() => ({ shut: document.getElementById('modal').hidden, at: window.LH.visiting(window.LHDebug.S) }));
      T.ok(v.shut && v.at, `${size}: Armorer place walks to the Armorer (${JSON.stringify(v)})`);
      T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close(); }
    // 3. NP+ Hold with Act Two buildings: 8 places, the building site opens Hold works
    { const { ctx, pg, errs } = await boot(br, url, size, built); await pg.waitForTimeout(1000); await clear(pg); await open(pg); await pg.waitForTimeout(900);
      const holdOpen = await pg.evaluate(() => window.LH.holdOpen(window.LHDebug.S));
      const a = await look(pg);
      T.ok(a.ok, `${size}: built scene image loads`);
      T.ok(a.lots.join() === 'camp,arm,ench,store,dicer,gulp,' + (holdOpen ? 'works,' : '') + 'portal', `${size}: NP+ tap targets (${a.lots.join()})`);
      T.ok(a.pageW <= a.vw, `${size}: no sideways page scroll (built)`);
      if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/after-built-' + size + '.png' });
      if (holdOpen) { await pg.evaluate(() => document.querySelector('.hlot[data-hold=works]').click()); await pg.waitForTimeout(400);
        const b = await look(pg); T.ok(/Rebuild the Hold|Hold works/.test(b.h2 || ''), `${size}: building site opens the Hold works (${b.h2})`); }
      T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close(); }
  }
  await br.close(); srv.close(); T.done();
})();
