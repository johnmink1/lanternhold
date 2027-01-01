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
    // v164 personal best (John, 5 Dec 2026): each board row shows its best single assault ever, and your own record
    // shows even when this weekend's assaults are weaker (moved up an NP+ tier) or you have not fought yet.
    const pbst = Object.assign({}, live, { top: [{ name: 'Kyv', cls: 'rogue', score: 5e9, pb: 9e10 }, { name: 'Bob', cls: 'mage', score: 1e9 }], me: { score: 1e9, last: 0, cl: false, pb: 9e10 } });
    r = await run(Date.parse('2026-12-05T12:00:00Z'), pbst, { '2026-11-27': 1 });
    T.ok(/Kyv[\s\S]*Personal best 90(\.0)?B/.test(r.text) && (r.text.match(/Personal best/g) || []).length === 1, `${size}: board row shows Personal best only where there is one (${(r.text.match(/Personal best[^A-Z]*/g) || []).join(' | ')})`);
    T.ok(/Your personal best: 90(\.0)?B in one assault/.test(r.text) && /Your best 12 assaults: 1(\.0+)?B/.test(r.text), `${size}: own record shown beside this weekend's score`);
    r = await run(Date.parse('2026-12-05T12:00:00Z'), Object.assign({}, live, { me: { score: 0, last: 0, cl: false, pb: 0 } }), { '2026-11-27': 1 });
    T.ok(!/personal best/i.test(r.text), `${size}: no personal best line for a hero who never fought`);
    // Kyvia, 1 Jan 2027: "it went into negative health". The phase count stopped at 30 (2.1e18 total damage), and the bar
    // also took in damage past the assault's ceiling, which never counts.
    const fight = (total, score, cap) => pg.evaluate(async ([total, score, cap]) => {
      const D = window.LHDebug, S = D.S, L = D.L, w = L.wbWindow(Date.now()), st = { w: Object.assign({ live: true }, w), total, n: 1, top: [], me: { score: 0, last: 0, cl: false }, prev: { id: 'x', score: 0, last: 0, cl: true } };
      document.getElementById('modal').hidden = true; for (const id of S.party) if (id) { delete S.down[id]; S.hp[id] = L.maxHpOf(S, id); }
      S.wb = null; S.campUntil = 0; if (!L.startAssault(S, Date.now(), 'The Test Boss')) return { t: 'no assault' };
      S.wb.cap = cap; S.wb.score = score;
      Object.defineProperty(D.boss.wb, 'st', { configurable: true, get: () => st, set: () => {} }); // signed out, the game's own timer clears it
      const el = document.getElementById('hptext'), t0 = Date.now(); el.textContent = ''; while (Date.now() - t0 < 5000 && !(S.foe && S.foe.world && /Phase/.test(el.textContent))) await new Promise(k => setTimeout(k, 50));
      await new Promise(k => setTimeout(k, 250)); D.boss.wb.key = ''; D.boss.paint();
      const r = el.getBoundingClientRect(), out = { t: el.textContent, bar: document.getElementById('wbbar').textContent, fits: el.scrollWidth <= el.clientWidth + 1 && r.right <= innerWidth };
      return out;
    }, [total, score, cap]);
    for (const [total, score, cap, want, what] of [[5e8, 0, 1e9, /^Phase 1 · (50|49)% left/, 'phase 1'], [3e18, 1e15, 1e18, /^Phase 32 · \d+% left/, 'past 30 phases'], [5e19, 1e15, 1e18, /^Phase 36 · \d+% left/, 'far past 30 phases'],
      [5e8, 5e19, 1e9, /^Phase 1 · 50% left · your damage 1(\.0+)?B \(max\)|^Phase 2 · \d+% left · your damage 1(\.0+)?B \(max\)/, 'over the ceiling']]) {
      const f = await fight(total, score, cap);
      T.ok(want.test(f.t) && !/-\d/.test(f.t) && f.fits, `${size}: health bar, ${what} (${f.t}${f.fits ? '' : ', does not fit'})`);
      if (score > cap) T.ok(/your damage 1(\.0+)?B \(max\)/.test(f.bar), `${size}: the banner shows the damage that counts (${f.bar})`);
    }
    if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/wb-' + size + '.png' });
    T.ok(!errs.length, `${size}: no page errors (${errs.slice(0, 2).join(' | ')})`);
    await ctx.close();
  }
  await br.close(); srv.close();
  process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
