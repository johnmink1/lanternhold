// node tests/ui/floorhead.ui.js
// 26 Dec 2026 recheck after Kyvia's jumping fight screen: on a 1280 px window long region names ("The Wardwright's
// Gallery") pushed the map button to a second row, so the battle window changed size from floor to floor. At any window
// size the floor header must be the same height on every floor. On a phone, a hero's own name must stay readable next to
// a late-game Train price.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('floor header');
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'necro', 'Latey', 'radiant'); s.levels.you = 1500; s.maxFloor = 405; s.maxFloorEver = 405; s.floor = 371; s.np = 2; s.gold = 4e13; s.embers = 9640; s.autoAdvance = false;
  ['oduya', 'moss', 'kestrel', 'wren'].forEach((id, i) => { if (!s.unlocked.includes(id)) s.unlocked.push(id); s.levels[id] = 1400; L.seat(s, id, i + 1); }); return s; };
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  const { ctx, pg, errs } = await boot(br, url, 'desktop', mk); await pg.waitForTimeout(1000); await clear(pg);
  const bad = [], cut = new Set();

  for (const w of [1024, 1100, 1140, 1180, 1200, 1220, 1240, 1260, 1280, 1300, 1320, 1340, 1366, 1440, 1536, 1920]) {
    await pg.setViewportSize({ width: w, height: 800 }); await pg.waitForTimeout(200);
    const r = await pg.evaluate(async () => { const { S, L } = window.LHDebug, seen = {}, o = { cut: [] }, head = document.querySelector('.stagehead'), b = document.getElementById('biome'), names = new Set();
      for (let f = 1; f <= 400; f += 5) { S.floor = f; const n = L.biomeOf ? L.biomeOf(f).name : f; if (names.has(n) && f % 50 !== 1) continue; names.add(n); L.gotoFloor(S, f); await new Promise(r => setTimeout(r, 260));
        const h = head.offsetHeight; (seen[h] = seen[h] || []).push(f + ' ' + b.textContent); if (b.scrollHeight > b.clientHeight + 2) o.cut.push(b.textContent); }
      o.seen = seen; return o; });
    r.cut.forEach(c => cut.add(w + ': ' + c)); const hs = Object.keys(r.seen); if (process.env.V) console.log(w, hs.map(h => h + 'px x' + r.seen[h].length).join(', '), 'cut', r.cut.length, r.cut[0] || '');
    if (hs.length > 1) bad.push(`${w}px wide: ${hs.join('/')}px (${r.seen[hs[hs.length - 1]][0]})`);
  }
  T.ok(!bad.length, `desktop: the header keeps one height on every floor (${bad.join('; ') || 'all sizes'})`);
  T.ok(!cut.size, `desktop: no region name is cut (${[...cut].slice(0, 3).join('; ')})`);
  // the region trial goal ("0/10 elites + guardian to pass floor 60") reads in full, with and without a Rekindle path badge
  for (const path of ['', 'greed']) { const lost = [];
    for (const w of [1024, 1180, 1280, 1366, 1440, 1501, 1920]) { await pg.setViewportSize({ width: w, height: 800 }); const hs = new Set();
      for (const f of [55, 60, 21]) { const r = await pg.evaluate(async ([f, path]) => { const { S, L } = window.LHDebug; S.path = path; S.np = 0; S.maxFloor = S.maxFloorEver = 60; L.gotoFloor(S, f); await new Promise(r => setTimeout(r, 350));
          const g = document.getElementById('goaltext'), h = document.querySelector('.stagehead'); return { h: h.offsetHeight, on: !!g.offsetParent, cut: g.scrollHeight > g.clientHeight + 2 || g.scrollWidth > g.clientWidth + 1 || h.scrollWidth > h.clientWidth, t: g.textContent }; }, [f, path]);
        hs.add(r.h); if (!r.on || r.cut) lost.push(w + ': ' + r.t); }
      if (process.env.V) console.log(w, path, [...hs].join()); if (hs.size > 1) lost.push(w + ' heights ' + [...hs].join('/')); }
    T.ok(!lost.length, `desktop: the region goal reads in full${path ? ' beside a path badge' : ''} (${lost.join('; ') || 'all sizes'})`); }
  T.ok(!errs.length, `desktop: no page errors (${errs.join('; ')})`); await ctx.close();
  for (const w of [360, 390, 430]) { const p = await boot(br, url, 'phone', mk); await p.pg.setViewportSize({ width: w, height: 740 }); await p.pg.waitForTimeout(800); await clear(p.pg);
    await p.pg.evaluate(() => document.querySelector('.tabs [data-tab=party]').click()); await p.pg.waitForTimeout(600);
    const n = await p.pg.evaluate(() => { const r = document.querySelector('#seats .seat.mine') || document.querySelector('#seats .seat'); const t = document.createTreeWalker(r, 4); let x; while (x = t.nextNode()) if (/Latey/.test(x.data)) break; const e = x.parentElement; return { sw: e.scrollWidth, cw: e.clientWidth, cls: e.className + '/' + e.tagName}; });
    if (process.env.V && w === 390) await p.pg.screenshot({ path: '/tmp/rc/name.png' });
    T.ok(n.sw <= n.cw + 1, `phone ${w}px: the hero's name is not cut (${n.sw} of ${n.cw}px)`); await p.ctx.close(); }
  // phones: every region name clear of the floor number and the arrows, whole, and the header one height (31 Dec 2026)
  { const p = await boot(br, url, 'phone', mk); await p.pg.waitForTimeout(800); await clear(p.pg);
    for (const w of [360, 390, 430]) { await p.pg.setViewportSize({ width: w, height: 740 }); await p.pg.waitForTimeout(200);
      const r = await p.pg.evaluate(() => { const L = window.LHDebug.L, box = e => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); }, $ = id => document.getElementById(id), bad = [], hs = new Set(), fl = $('floor').textContent, bi = $('biome').textContent;
        L.BIOMES.forEach((b, i) => { $('floor').textContent = i * 10 + 9; $('biome').textContent = b.name; const n = box($('biome')); if (n.left < box($('floor')).right + 2 || n.right > $('next').getBoundingClientRect().left || $('biome').scrollHeight > $('biome').clientHeight + 2) bad.push(b.name); hs.add(document.querySelector('.stagehead').offsetHeight); });
        $('floor').textContent = fl; $('biome').textContent = bi; return { bad, hs: [...hs] }; });
      T.ok(!r.bad.length, `phone ${w}px: every region name has its own space (${r.bad.slice(0, 4).join(', ') || 'all 40'})`); T.ok(r.hs.length === 1, `phone ${w}px: the header keeps one height (${r.hs.join('/')}px)`); }
    await p.pg.setViewportSize({ width: 390, height: 740 }); await p.pg.evaluate(() => { const S = window.LHDebug.S; S.maxFloor = S.maxFloorEver = 29; S.floor = 29; S.foe = null; }); await p.pg.waitForTimeout(1200); await clear(p.pg); if (process.env.SHOTS) await p.pg.screenshot({ path: process.env.SHOTS + '/head-phone.png' }); await p.ctx.close(); }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
