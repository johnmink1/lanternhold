// node tests/ui/abilbar.ui.js   (SHOTS=dir to save screenshots)
// v161: the ability bar keeps one row on desktop, however many skills are unlocked (5 party abilities + up to 3
// specializations), so the battle window never shrinks when a 7th or 8th skill appears (John, 2 Dec 2026).
// On phone it stays a tidy grid with no sideways scroll and every button fully readable.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('ability bar');
// mage hero with a full party of four companions (one of each other class), so 5 party abilities + 0..3 specializations
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Testa', 'unsworn'); s.levels.you = 600; s.maxFloor = s.maxFloorEver = 60; s.floor = 51;
  ['oduya', 'moss', 'kestrel', 'vael'].forEach((id, i) => { if (!s.unlocked.includes(id)) s.unlocked.push(id); s.levels[id] = 600; s.party[i + 1] = id; }); return s; };
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  // 'short' = John's 1500x739 desktop window (3 Dec 2026: guardian floor, Codex open, 8 skills wrapped and the arena hit its 200px floor)
  for (const size of ['desktop', 'short', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size === 'short' ? 'desktop' : size, mk);
    if (size === 'short') { await pg.setViewportSize({ width: 1500, height: 739 }); await pg.evaluate(() => { const L = window.LH, S = window.LHDebug.S; L.gotoFloor(S, 60); S.autoAdvance = false; }); } await pg.waitForTimeout(1000); await clear(pg);
    const arenaH = {};
    for (const n of [0, 1, 2, 3]) {
      // unlock n specializations: the 4th node of n mage branches
      const got = await pg.evaluate(n => { const L = window.LH, S = window.LHDebug.S, tree = L.SKILL_TREES.mage;
        const ids = []; (tree || []).slice(0, n).forEach(br => { const k = br.s[3]; if (k) ids.push(k.id); });
        S.skills = {}; ids.forEach(id => S.skills[id] = 1);
        return L.heroSpecs(S).length; }, n);
      await pg.waitForTimeout(700);
      const m = await pg.evaluate(() => { const bs = [...document.querySelectorAll('#abilities .skill')]; const tops = new Set(bs.map(b => Math.round(b.getBoundingClientRect().top)));
        const clip = bs.filter(b => { const t = b.querySelector('b'); return t && (t.scrollWidth > t.clientWidth + 1 || t.getBoundingClientRect().bottom > b.getBoundingClientRect().bottom); }).map(b => b.querySelector('b').textContent);
        return { n: bs.length, rows: tops.size, clip, arena: Math.round(document.getElementById('arena').getBoundingClientRect().height), pageW: document.documentElement.scrollWidth, vw: innerWidth, boxW: document.getElementById('abilities').scrollWidth - document.getElementById('abilities').clientWidth }; });
      arenaH[m.n] = m.arena;
      if (size !== 'phone') T.ok(m.rows === 1, `${size}: ${m.n} skills sit on one row (${m.rows} rows)`);
      T.ok(!m.clip.length, `${size}: ${m.n} skills, no clipped names (${m.clip.join(', ')})`);
      T.ok(m.pageW <= m.vw && m.boxW <= 0, `${size}: ${m.n} skills, no sideways scroll (${m.pageW}/${m.vw}, bar ${m.boxW})`);
      if (process.env.SHOTS && size === 'phone') await pg.evaluate(() => document.getElementById('abilities').scrollIntoView({ block: 'center' }));
      if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/abil' + m.n + '-' + size + '.png' });
      T.ok(got === n, `${size}: ${n} specializations unlocked (${got})`);
    }
    const hs = Object.values(arenaH);
    if (size !== 'phone') T.ok(Math.max(...hs) - Math.min(...hs) <= 2, `${size}: battle window keeps its size with 5 to 8 skills (${JSON.stringify(arenaH)})`);
    T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
