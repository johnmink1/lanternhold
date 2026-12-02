// node tests/ui/worldboss.ui.js
// World boss panel between weekends (John, 2 Dec 2026): the banner said "Maw of the Nyx attacks the Hold" but its
// Details showed last weekend's Hollow Sovereign, with last weekend's phase bar, weakness and Mythic set. Between
// weekends the panel must name the same boss as the banner and use that boss's trait and set; during a weekend (and
// while last weekend's reward is unclaimed) it shows the live boss as before.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('world boss panel');

(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Test', 'unsworn'); return s; });
    await clear(pg);
    const run = (at, st, lw) => pg.evaluate(([at, st, lw]) => {
      const D = window.LHDebug, L = D.L, real = Date.now;
      Date.now = () => at; D.S.grand = Object.assign({}, D.S.grand, { boss: 1 }); D.S.wbLoot = lw || {};
      D.boss.wb.st = st; D.boss.wb.key = ''; D.boss.paint(); D.boss.open();
      const m = document.getElementById('modal'), bar = document.getElementById('wbbar');
      const out = { banner: bar.hidden ? '' : bar.textContent, title: m.querySelector('h2').textContent, text: m.textContent, bar: !!m.querySelector('.wbbar2') };
      m.hidden = true; Date.now = real; return out;
    }, [at, st, lw]);
    const last = { w: { id: '2026-11-27', start: Date.parse('2026-11-27T00:00:00Z'), end: Date.parse('2026-11-30T00:00:00Z'), live: false }, total: 3e11, n: 5,
      top: [{ name: 'Kyv', cls: 'rogue', score: 5e10 }], me: { score: 1e9, last: 0, cl: true }, prev: { id: '2026-11-20', score: 0, last: 0, cl: false } };
    // Wed 2 Dec: the reward is claimed and looted, the next boss (4 Dec) is the Maw of the Nyx.
    let r = await run(Date.parse('2026-12-02T01:00:00Z'), last, { '2026-11-27': 1 });
    T.ok(/Maw of the Nyx/.test(r.banner), `${size}: banner names Maw of the Nyx (${r.banner})`);
    T.ok(r.title === 'Maw of the Nyx', `${size}: Details title matches the banner (${r.title})`);
    T.ok(/Endless maw/.test(r.text) && /Weak to rogues/.test(r.text) && !/Hollow crown/.test(r.text), `${size}: Details shows the Maw's trait, not the Sovereign's`);
    T.ok(/Maw-Tooth Panoply/.test(r.text) && /Nyxmaw shards/.test(r.text) && !/Sovereign’s Court/.test(r.text), `${size}: Mythic set is the Maw's`);
    T.ok(!r.bar && /starts fresh/.test(r.text) && /Last weekend: The Hollow Sovereign, 8 phases broken by 5 delvers/.test(r.text), `${size}: no stale phase bar, last weekend shown as a footnote`);
    T.ok(/Last weekend’s top delvers/.test(r.text) && /Last weekend, your best 12/.test(r.text), `${size}: last weekend's ranks are labelled`);
    T.ok(!/void crystal/.test(r.text), `${size}: no Colossus blurb on the Maw`);
    // Reward not looted yet: the panel stays on last weekend's boss so the claim makes sense.
    r = await run(Date.parse('2026-12-02T01:00:00Z'), last, {});
    T.ok(r.title === 'The Hollow Sovereign' && /Claim your reward/.test(r.text), `${size}: unclaimed reward keeps last weekend's boss (${r.title})`);
    // During the weekend: the live boss with its bar.
    const live = Object.assign({}, last, { w: { id: '2026-12-04', start: Date.parse('2026-12-04T00:00:00Z'), end: Date.parse('2026-12-07T00:00:00Z'), live: true }, total: 5e8, n: 2, me: { score: 0, last: 0, cl: false }, prev: { id: '2026-11-27', score: 1e9, last: 0, cl: true } });
    r = await run(Date.parse('2026-12-05T12:00:00Z'), live, { '2026-11-27': 1 });
    T.ok(r.title === 'Maw of the Nyx' && r.bar && /Phase 1/.test(r.text) && /Top delvers/.test(r.text) && !/Last weekend/.test(r.text), `${size}: live weekend shows the live boss and bar`);
    T.ok(!errs.length, `${size}: no page errors (${errs.slice(0, 2).join(' | ')})`);
    await ctx.close();
  }
  await br.close(); srv.close();
  process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
