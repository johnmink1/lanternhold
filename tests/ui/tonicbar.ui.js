// node tests/ui/tonicbar.ui.js   (SHOTS=dir to save screenshots)
// Hotfix 26 Dec 2026 (Kyvia): the tonic timers under the fight changed width as they counted down ("10m 00s", "9m 59s",
// "59s", "9s"), so the last ones hopped between two rows and the battle window jumped with them. Every timer is now
// a clock (9:59) that keeps the width of its longest reading: nothing may move while the same tonics are running, at any window size.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('tonic timers');
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Testa', 'unsworn'); s.levels.you = 600; s.maxFloor = s.maxFloorEver = 60; s.floor = 51;
  ['oduya', 'moss', 'kestrel', 'vael'].forEach((id, i) => { if (!s.unlocked.includes(id)) s.unlocked.push(id); s.levels[id] = 600; s.party[i + 1] = id; });
  s.items = { x_cocoa: 3, x_mint: 12, t_fury: 2, snowball: 8 }; return s; };
const LEFT = [3600, 3599, 1200, 671, 600, 599, 111, 60, 59, 11, 9, 2]; // seconds on the clock
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, mk); await pg.waitForTimeout(1000); await clear(pg);
    const sizes = size === 'phone' ? [[390, 664], [360, 740], [430, 800]] : [[1024, 768], [1100, 800], [1180, 800], [1280, 800], [1366, 768], [1440, 900], [1500, 739], [1680, 950], [1920, 1080], [2560, 1300]];
    const moved = [], seen = [];
    for (const [w, h] of sizes) {
      await pg.setViewportSize({ width: w, height: h }); await pg.waitForTimeout(250);
      for (const n of [3, 5, 7, 9, 11]) {
        const r = await pg.evaluate(async ([n, LEFT]) => { const L = window.LH, S = window.LHDebug.S, out = [];
          for (const left of LEFT) { S.tonic = {}; L.TONICS.concat(L.XTONICS).slice(-n).forEach((t, i) => S.tonic[t.id] = Date.now() + (left + .5) * 1000);
            S.mercyXp = S.mercyAid = Date.now() + (left + .5) * 1000; S.snowAt = left % 2 ? Date.now() : 0;
            window.LHDebug.paintTonics(); await new Promise(f => requestAnimationFrame(f));
            const bar = document.getElementById('tonicbar'), a = document.getElementById('arena').getBoundingClientRect();
            out.push({ left, bar: Math.round(bar.getBoundingClientRect().height), arena: Math.round(a.height), top: Math.round(a.top), x: [...bar.children].map(c => Math.round(c.offsetLeft)).join() }); }
          return out; }, [n, LEFT]);
        const u = k => [...new Set(r.map(x => x[k]))];
        seen.push(u('bar')[0]);
        if (['bar', 'arena', 'top', 'x'].some(k => u(k).length > 1)) moved.push(`${w}x${h} with ${n} tonics: row ${u('bar').join('/')}px, battle window ${u('arena').join('/')}px`);
      }
    }
    T.ok(seen.every(h => h > 0), `${size}: the timers show`);
    T.ok(!moved.length, `${size}: nothing moves as timers count down (${moved.length} of ${sizes.length * 5} layouts move${moved.length ? '; ' + moved.slice(0, 4).join('; ') : ''})`);
    const wide = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth); T.ok(wide <= 0, `${size}: no sideways scroll`);
    if (process.env.SHOTS) { await pg.setViewportSize(size === 'phone' ? { width: 390, height: 844 } : { width: 1280, height: 800 });
      await pg.evaluate(() => { const L = window.LH, S = window.LHDebug.S; S.tonic = {}; S.mercyXp = S.mercyAid = 0; [1799, 599, 59, 9, 671, 5].forEach((s, i) => S.tonic[L.TONICS.concat(L.XTONICS).slice(-6)[i].id] = Date.now() + s * 1000 + 900); window.LHDebug.paintTonics(); document.getElementById('tonicbar').scrollIntoView({ block: 'center' }); });
      await pg.waitForTimeout(200); await pg.screenshot({ path: `${process.env.SHOTS}/tonics-${size}.png` }); }
    T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
