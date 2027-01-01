// node tests/ui/hold.ui.js   (SHOTS=dir to save screenshots)
// v209 the town map (John, 1 Jan 2027, picked "the inked map"; before it v154 Lantern Street). Checks on desktop and
// iPhone 13, day and night: the map picture loads, every open place has a button that opens the right thing, names do not
// touch each other or leave the map, no sideways scroll, and every building, renovation, rank and raid changes the map.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('town map');
const early = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Testa', 'unsworn'); s.levels.you = 120; s.maxFloor = s.maxFloorEver = 60; s.floor = 51; return s; };
const built = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Testa', 'unsworn'); s.levels.you = 200; s.hxp = 5e7; s.maxFloor = s.maxFloorEver = 160; s.floor = 148; s.np = 1; s.fish = { at: Date.now() };
  s.hold = { barracks: 1, forge: 1, tower: 1, gate: 1, maproom: 1 }; s.reno = { tower: 1, bath: 1, fire: 1, garden: 1, trim: 1, fount: 1, statue: 1, moth: 1 }; return s; };
const open = pg => pg.evaluate(() => { const b = document.createElement('button'); b.dataset.camp = 'hold'; document.body.appendChild(b); b.click(); b.remove(); });
const look = pg => pg.evaluate(() => { const i = document.querySelector('.tmap img'), m = document.querySelector('.tmap').getBoundingClientRect(), bs = [...document.querySelectorAll('.tmap :is(.tplace,.tsign) b')].map(b => [b.textContent, b.getBoundingClientRect()]), hit = [];
  bs.forEach(([n, r], a) => { if (r.left < m.left || r.right > m.right || r.bottom > m.bottom) hit.push(n + ' leaves the map'); bs.slice(a + 1).forEach(([o, q]) => { if (r.left < q.right && q.left < r.right && r.top < q.bottom && q.top < r.bottom) hit.push(n + ' on ' + o); }); });
  return { ok: !!(i && i.complete && i.naturalWidth > 0), src: i && i.src, night: !!document.querySelector('.tmap.night'), lots: [...document.querySelectorAll('.tmap .tplace')].map(b => b.dataset.hold).sort().join(), signs: document.querySelectorAll('.tmap .tsign').length, hit,
    small: [...document.querySelectorAll('.tmap :is(.tplace,.tsign)')].filter(b => b.offsetWidth < 44 || b.offsetHeight < 44).length, h2: (document.querySelector('#modal:not([hidden]) h2') || {}).textContent, pageW: document.documentElement.scrollWidth, vw: innerWidth }; });
const drawn = pg => pg.waitForFunction(() => { const i = document.querySelector('.tmap img'); return i && i.src && i.complete && i.naturalWidth; }, null, { timeout: 20000 });
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  // 1. every build item changes the map, and the drawing is valid
  { const { ctx, pg, errs } = await boot(br, url, 'desktop', early); await pg.waitForTimeout(800);
    const r = await pg.evaluate(() => { const show = {}; 'portal codex guild ench arm store pvp cook hatch camp dicer gulp works map market dash monger fish'.split(' ').forEach(k => { show[k] = 1; });
      const base = { show, hold: {}, rank: {}, broke: {}, reno: {} }, B = ['barracks', 'forge', 'tower', 'gate', 'maproom'], out = {}, mk = (o, tall, night) => window.LHTown.draw(Object.assign({}, base, o), tall, night).svg, b = mk({}), all = B.reduce((a, k) => { a[k] = 1; return a; }, {}), b2 = mk({ hold: all });
      for (const k of B) { out['hold.' + k] = mk({ hold: { [k]: 1 } }) !== b; out['rank.' + k] = mk({ hold: all, rank: { [k]: 3 } }) !== b2; out['raid.' + k] = mk({ hold: all, broke: { [k]: 1 } }) !== b2; }
      for (const k of ['tower', 'bath', 'fire', 'garden', 'moth', 'trim', 'fount', 'statue']) out['reno.' + k] = mk({ reno: { [k]: 1 } }) !== b;
      const ok = [[0, 0], [0, 1], [1, 0], [1, 1]].every(([a, n]) => !new DOMParser().parseFromString(mk({ hold: all }, !!a, !!n), 'image/svg+xml').querySelector('parsererror'));
      return { bad: Object.keys(out).filter(k => !out[k]), n: Object.keys(out).length, ok }; });
    T.ok(!r.bad.length, `all ${r.n} buildings, ranks, raids and renovations change the map (not: ${r.bad.join()})`); T.ok(r.ok, 'the drawing is valid in all four versions');
    T.ok(!errs.length, `no page errors (${errs.join('; ')})`); await ctx.close(); }
  for (const size of ['desktop', 'phone']) for (const dark of [false, true]) {
    const at = size + (dark ? ' night' : ' day'), ls = { ls: { lh_dark: dark ? 'on' : 'off' } };
    // 2. early Hold: only the places that are open
    if (!dark) { const { ctx, pg, errs } = await boot(br, url, size, early, ls); await pg.waitForTimeout(1000); await clear(pg); await open(pg); await drawn(pg);
      const a = await look(pg);
      T.ok(a.lots === 'arm,camp,ench,map,portal,store' && a.signs === 5, `${at}: early places (${a.lots}, ${a.signs} signs)`); T.ok(!a.hit.length, `${at}: early names are clear (${a.hit.join('; ')})`);
      if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/map-early-' + size + '.png' });
      await pg.click('.tmap [data-hold=arm]'); await pg.waitForTimeout(400);
      const v = await pg.evaluate(() => ({ shut: document.getElementById('modal').hidden, at: window.LH.visiting(window.LHDebug.S) }));
      T.ok(v.shut && v.at, `${at}: Armorer walks to the Armorer (${JSON.stringify(v)})`);
      T.ok(!errs.length, `${at}: no page errors (${errs.join('; ')})`); await ctx.close(); }
    // 3. everything open
    { const { ctx, pg, errs } = await boot(br, url, size, built, ls); await pg.waitForTimeout(1000); await clear(pg); await open(pg); await drawn(pg);
      const a = await look(pg);
      T.ok(a.ok && a.night === dark, `${at}: the map loads`); T.ok(a.lots === 'arm,camp,cook,dicer,ench,fish,gulp,hatch,map,monger,portal,store,workswin' && a.signs === 5, `${at}: all 18 places (${a.lots}, ${a.signs} signs)`);
      T.ok(!a.hit.length, `${at}: names are clear of each other and inside the map (${a.hit.join('; ')})`); T.ok(!a.small, `${at}: every button is 44 px or more (${a.small} smaller)`);
      // Kyvia, 1 Jan 2027: the Hold works building opened the Guild, its name opened Hold works. Building and name must agree, everywhere.
      const off = await pg.evaluate(async () => { const bad = []; for (const b of document.querySelectorAll('.tmap :is(.tplace,.tsign)')) { b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(), n = b.querySelector('b').getBoundingClientRect(), k = r.width / 110, x = r.left + r.width / 2, pts = [[n.left + 3, n.top + n.height / 2], [n.right - 3, n.top + n.height / 2]];
        for (const dx of [-28, 0, 28]) for (const dy of [5, 25, 45]) pts.push([x + dx * k, r.top + dy * k]);
        for (const [px, py] of pts) { const e = document.elementFromPoint(px, py), h = e && e.closest('button'); if (h !== b) { bad.push(b.textContent + ' gives ' + (h ? h.textContent || h.title : e && e.className)); break; } } } return bad; });
      T.ok(!off.length, `${at}: every building opens the same place as its name (${off.join('; ')})`);
      T.ok(a.pageW <= a.vw, `${at}: no sideways page scroll`);
      if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/map-built-' + size + (dark ? '-night' : '') + '.png' });
      await pg.evaluate(() => document.documentElement.classList.toggle('dark')); await pg.waitForFunction(was => { const i = document.querySelector('.tmap img'); return i.src !== was && i.complete; }, a.src, { timeout: 20000 });
      T.ok((await look(pg)).night !== dark, `${at}: switching dark mode redraws the map`);
      for (const [k, want] of [['workswin', /Hold works|Rebuild/], ['fish', /Fish/], ['hatch', /Hatch/], ['cook', /Kitchen|Cook/]]) { await clear(pg); await open(pg); await pg.waitForTimeout(150); await pg.click('.tmap [data-hold=' + k + ']'); await pg.waitForTimeout(500);
        const h = await pg.evaluate(() => (document.querySelector('#modal:not([hidden])') || { textContent: '' }).textContent.slice(0, 200)); T.ok(want.test(h), `${at}: ${k} opens its window (${h.slice(0, 40)})`); await pg.evaluate(() => { document.getElementById('modal').hidden = true; }); }
      T.ok(!errs.length, `${at}: no page errors (${errs.join('; ')})`); await ctx.close(); }
  }
  await br.close(); srv.close(); T.done();
})();
