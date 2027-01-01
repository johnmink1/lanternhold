// node tests/ui/relicraise.ui.js
// v209: Codex > Relics raises a relic with Dust: two taps, once a day, and says what a Rekindle and a Riftfall keep.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('relic raise screen');
const SAVE = `L => { const s = L.newState(); L.startGame(s, "multi", "mage", "Test", "unsworn"); s.maxFloor = s.maxFloorEver = 165; s.floor = 1; s.levels.you = 500; s.early = 1; s.hxp = 1e9; s.dust = 9000; L.RELICS.forEach((r, i) => { if (i % 4 && r.id !== "dice") s.relics[r.id] = 1 + i; }); s.relUp = { lens: 3, dice: 2, hourglass: 15, whet: 1 }; s.relics.lens = 4; return s; }`;
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch(), shot = process.env.SHOTS;
  await Promise.all(['desktop', 'phone'].map(async size => {
    const { ctx, pg, errs } = await boot(br, url, size, { toString: () => SAVE }); await clear(pg);
    const click = q => pg.evaluate(q => document.querySelector(q).click(), q), S = f => pg.evaluate(f);
    await click('[data-tab="codex"]'); await pg.waitForTimeout(300); await click('[data-cx="relics"]'); await pg.waitForTimeout(300);
    const txt = () => S(() => document.getElementById('cx-relics').innerText);
    let t = await txt(); T.ok(/Raises left today: 1/.test(t) && /\(0\/3\)/.test(t) && /keeps half of your raises/.test(t), size + ': says what is left today and what a Riftfall keeps');
    T.ok(/Raised as far as it goes for now/.test(t) && /Can’t be raised/.test(t) && /Find it again to raise it/.test(t), size + ': capped, Ember Heart and carried-over relics say so');
    T.ok(await S(() => [...document.querySelectorAll('#cx-relics .relic, #relraise')].every(c => { const b = c.getBoundingClientRect(); return b.right <= innerWidth + 1 && c.scrollWidth <= c.clientWidth + 1 && [...c.querySelectorAll('button')].every(e => e.getBoundingClientRect().height >= 40); })), size + ': cards and buttons fit');
    if (shot) { await S(() => document.getElementById('relraise').scrollIntoView({ block: 'start' })); await pg.waitForTimeout(200); await pg.screenshot({ path: shot + '/relics-' + size + '.png' }); }
    await click('[data-raise="lens"]'); T.ok(await S(() => window.LHDebug.S.relUp.lens === 3 && /Tap again/.test(document.querySelector('[data-raise="lens"]').textContent)), size + ': the first tap only asks');
    await click('[data-raise="lens"]'); T.ok(await S(() => window.LHDebug.S.relUp.lens === 4 && window.LHDebug.S.dust < 9000), size + ': the second tap raises it for Dust');
    t = await txt(); T.ok(/Raises left today: 0/.test(t) && await S(() => [...document.querySelectorAll('[data-raise]')].every(b => b.disabled)), size + ': no more raises today');
    await S(() => { window.LHDebug.S.evd.n.expw = 3; }); await pg.waitForTimeout(1500); t = await txt();
    T.ok(/Raises left today: 1/.test(t) && await S(() => [...document.querySelectorAll('[data-raise]')].some(b => !b.disabled)), size + ': three Expedition wins wake the buttons up');
    T.ok(!errs.length, size + ': no page errors (' + errs.join('; ') + ')'); await ctx.close();
  }));
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
