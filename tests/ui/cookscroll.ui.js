// node tests/ui/cookscroll.ui.js   (SHOTS=dir to save screenshots)
// 2 Jan 2027 (Kyvia): cooking and eating jumped to the top of the page. The button you tap stays under your finger, the result
// shows next to it, and a dish cooked by hand brings you back to its recipe.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('cookscroll ui');
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Testa', 'unsworn'); s.levels.you = 60; s.hxp = 5e4; s.maxFloor = s.maxFloorEver = 51; s.floor = 51; let x = 0; for (let i = 1; i < 16; i++) x += L.fishNeed(i);
  s.fish = { at: Date.now(), x: x + 900, sc: 5200, pr: 14, pool: 'fun', log: { cis0: [1, 5, 0.04] }, cx: 5200, fil: { d: 90, h: 60, m: 30, x: 30, l: 9 }, pan: { h2: 3, d0: 2, d2: 1 }, bag: [['cis0', 5, 0.04], ['fun1', 7, 0.27], ['fun5', 8.4, 0.47], ['fun6', 21, 8.3], ['mos7', 41, 44.8], ['mos3', 22, 4.8], ['mos3', 23, 4.9]] }; return s; };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, mk), S = (f, a) => pg.evaluate(f, a), shot = async n => { if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/' + n + '-' + size + '.png' }); };
    await pg.waitForTimeout(1500); await clear(pg); await S(() => { const b = document.createElement('button'); b.dataset.hold = 'cook'; document.getElementById('townbox').appendChild(b); b.click(); }); await pg.waitForTimeout(500);
    // Brings a button to the middle, taps it, and says how far it moved and whether `seen` is on screen.
    const tap = async (sel, seen) => { const a = await S(s => { const e = document.querySelector(s); e.scrollIntoView({ block: 'center' }); return { y: e.getBoundingClientRect().top, sc: document.getElementById('modalbody').scrollTop }; }, sel); await pg.click(sel); await pg.waitForTimeout(150);
      return S(([s, a, seen]) => { const e = document.querySelector(s), r = e && e.getBoundingClientRect(), q = seen && [...document.querySelectorAll('#fishbody ' + seen)].pop(), Q = q && q.getBoundingClientRect(), M = document.getElementById('modalbody').getBoundingClientRect(); return { from: Math.round(a.sc), to: Math.round(document.getElementById('modalbody').scrollTop), moved: r ? Math.round(r.top - a.y) : null, seen: !!Q && Q.top >= M.top - 1 && Q.bottom <= Math.min(innerHeight, M.bottom) + 1, txt: q ? q.textContent : '' }; }, [sel, a, seen]); };
    const last = await S(() => [...document.querySelectorAll('[data-fquick]:not(:disabled)')].pop().dataset.fquick), ok = h => h.from > 0 && Math.abs(h.moved) <= 2 && h.seen;
    let h = await tap('[data-fquick="' + last + '"]', '.fdone'); T.ok(ok(h) && /2 servings/.test(h.txt), size + ': Quick cook stays put and shows the result ' + JSON.stringify(h)); await shot('cook-quick');
    h = await tap('[data-fquick="d0"]', '.fdone'); T.ok(ok(h), size + ': so does the next recipe ' + JSON.stringify(h));
    h = await tap('[data-feat="h2"]', '.ewdone'); T.ok(ok(h), size + ': Eat stays put, its message is in view ' + JSON.stringify(h)); await shot('cook-eat');
    h = await tap('[data-feat="d2"]', '.ewdone'); T.ok(h.moved === null && h.seen && h.to > 0, size + ': eating the last serving too ' + JSON.stringify(h));
    const y = await S(s => { const e = document.querySelector(s); e.scrollIntoView({ block: 'center' }); return e.getBoundingClientRect().top; }, '[data-fcook="' + last + '"]'); await pg.click('[data-fcook="' + last + '"]'); await pg.waitForTimeout(150);
    T.ok(await S(() => { const r = document.querySelector('.freel').getBoundingClientRect(), b = document.querySelector('[data-f=off]').getBoundingClientRect(); return r.top >= 0 && b.bottom <= innerHeight; }), size + ': cooking by hand shows the whole stove'); await pg.click('[data-f=off]'); await pg.waitForTimeout(150);
    const y2 = await S(s => document.querySelector(s).getBoundingClientRect().top, '[data-fcook="' + last + '"]'); T.ok(Math.abs(y2 - y) <= 2 && await S(() => !!document.querySelector('.fdone')), size + ': and comes back to the recipe (' + Math.round(y2 - y) + ')'); await shot('cook-hand');
    await pg.click('[data-fv="bag"]'); await pg.waitForTimeout(150); T.ok(await S(() => document.getElementById('modalbody').scrollTop) === 0, size + ': another page still opens at its top');
    // An order or a tackle buy puts its message at the top of the page: the button must not slide down by it.
    await pg.click('[data-fv="tackle"]'); await S(() => { document.querySelectorAll('#fishbody details').forEach(d => d.open = true); }); await pg.waitForTimeout(150); h = await tap('[data-fbuy="lure:spin"]'); T.ok(h.from > 0 && Math.abs(h.moved) <= 2, size + ': buying tackle stays put ' + JSON.stringify(h));
    T.ok(!errs.length, size + ': no page errors (' + errs.join('; ') + ')'); await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
