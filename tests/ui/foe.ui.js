// node tests/ui/foe.ui.js
// Every kind of foe the fight window can show, on desktop and iPhone 13: the foe card keeps one height (the arena never
// jumps), nothing spills sideways, guardians show the lantern bar and the oil button fits beside it.
// (Kyvia, 30 Nov 2026: the fixed-size card missed guardians and goblins, the lantern bar and the oil button.)
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('foe card');
// Each case builds its foe with the game's own makers (run in the page with L = rules, S = save, r = random).
const FOES = [
  ['between foes', (L, S) => { S.foeGap = Date.now() + 6e4; return null; }],
  ['plain foe', (L, S, r) => { let f; do f = L.makeFoe(S, r); while (f.chest || f.goblin || f.pack || f.lock || f.elite || f.wounded || f.rescue); f.mods = []; f.sp = null; return f; }],
  ['elite', (L, S, r) => { const f = L.spawnEvent(S, 'elite', Date.now(), r) || S.foe; return S.foe; }],
  ['elite, every trick', (L, S, r) => { L.spawnEvent(S, 'elite', Date.now(), r); const f = S.foe; f.mods = Object.keys(L.MODS); f.sp = Object.keys(L.SPECIALS)[0]; f.name = 'Ascendancy Rift-touched Archon of the Long Dark'; return f; }],
  ['shielded foe', (L, S, r) => { L.spawnEvent(S, 'shield', Date.now(), r); return S.foe; }],
  ['ambush pack', (L, S, r) => { L.spawnEvent(S, 'pack', Date.now(), r); return S.foe; }],
  ['special attack', (L, S, r) => { L.spawnEvent(S, 'special', Date.now(), r, null, Object.keys(L.SPECIALS)[1]); return S.foe; }],
  ['treasure chest', (L, S, r) => { L.spawnEvent(S, 'chest', Date.now(), r); return S.foe; }],
  ['locked door', (L, S, r) => L.lockFoe(r)],
  ['loot goblin', (L, S, r) => { L.spawnEvent(S, 'goblin', Date.now(), r); S.foe.seen = 1; return S.foe; }],
  ['Mercy Corps rescue', (L, S, r) => { L.spawnEvent(S, 'rescue', Date.now(), r); return S.foe; }],
  ['Mercy Corps wounded', (L, S, r) => { L.spawnEvent(S, 'wounded', Date.now(), r); return S.foe; }],
  ['caged prisoner', (L, S, r) => { let f; do f = L.makeFoe(S, r); while (f.chest || f.goblin || f.pack || f.lock); f.cage = 'thistle'; f.cageT = 0; return f; }],
  ['warlord', (L, S, r) => { S.floor = 151; S.foeIdx = 0; let f = L.makeFoe(S, r); f = L.wlFoe(S, f, 151, Date.now()); S.floor = 51; return f; }],
  ['guardian', (L, S, r) => { S.floor = 50; S.lantern = 5; return L.makeFoe(S, r); }],
  ['guardian with lantern oil', (L, S, r) => { S.floor = 50; S.lantern = 5; S.items.oil = 12; const f = L.makeFoe(S, r); f.mods = ['shield', 'ward']; return f; }],
];
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, L => { const s = L.newState(); L.startGame(s, 'multi', 'tank', 'Testa', 'unsworn'); s.levels.you = 5; s.maxFloor = s.maxFloorEver = 160; s.floor = 51; s.bag = [L.rollGear(s, 51)]; return s; });
    await pg.waitForTimeout(1500); await clear(pg);
    // the 'Next' hint chip (new heroes) comes and goes every few seconds: it must not resize the arena
    const withHint = async on => pg.evaluate(on => { const n = document.getElementById('nextstep'); n.hidden = !on; if (on) n.innerHTML = '<span class="ns-l">Next</span><b>Train your party and claim a daily quest</b><i class="ns-x">&times;</i>'; return Math.round(document.getElementById('arena').getBoundingClientRect().height); }, on);
    const a0 = await withHint(false), a1 = await withHint(true); await pg.waitForTimeout(200);
    const tap = await pg.evaluate(() => { const S = window.LHDebug.S, c = S.stats.clicks, n = document.getElementById('nextstep'), r = n.getBoundingClientRect(), ar = document.getElementById('arena').getBoundingClientRect(); n.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); return { strike: S.stats.clicks !== c, inside: r.top >= ar.top && r.right <= ar.right && r.left >= ar.left }; });
    T.ok(a0 === a1, `${size}: the Next hint does not resize the arena (${a0} -> ${a1}px)`);
    T.ok(!tap.strike && tap.inside, `${size}: the Next hint sits inside the arena and tapping it does not strike`);
    await withHint(false);
    const H = {};
    for (const [name, mk] of FOES) {
      const kind = await pg.evaluate(src => {
        const L = window.LHDebug.L, S = window.LHDebug.S; S.floor = 51; S.foeIdx = 1; S.lantern = 0; S.foeGap = 0; S.foe = null; S.wb = null; S.items.oil = 0;
        const f = (0, eval)('(' + src + ')')(L, S, Math.random);
        if (f) { f.atk = 0; if (!f.wounded) f.hp = f.max = 1e12; if (f.flee != null) f.flee = 0; S.foeGap = 0; }
        S.foe = f; return f ? { boss: !!f.boss, goblin: !!f.goblin, wounded: !!f.wounded, oil: !!(f.boss && S.items.oil) } : null;
      }, mk.toString());
      await pg.waitForTimeout(350);
      const m = await pg.evaluate(() => {
        const card = document.querySelector('.foe'), r = card.getBoundingClientRect(), arena = document.getElementById('arena').getBoundingClientRect();
        const lw = document.getElementById('lanternwrap'), oil = document.getElementById('b-oil');
        const spill = [...card.querySelectorAll('*')].filter(e => e.offsetParent && !e.closest('.foemods') && e.getBoundingClientRect().right > r.right + 1).map(e => e.id || e.className).slice(0, 3);
        const ht = document.getElementById('hptext'), lt = document.getElementById('lanterntext');
        return { cardR: r.right, h: Math.round(r.height), arenaH: Math.round(arena.height), spill, lantern: !lw.classList.contains('vh'), oil: !oil.hidden && oil.offsetParent ? oil.getBoundingClientRect() : null, lw: lw.getBoundingClientRect(),
          pageW: document.documentElement.scrollWidth, vw: innerWidth, name: document.getElementById('foename').textContent };
      });
      H[name] = m;
      T.ok(!m.spill.length, `${size}, ${name}: nothing spills out of the foe card (${m.spill.join(',')})`);
      T.ok(m.pageW <= m.vw, `${size}, ${name}: no sideways page scroll (${m.pageW} > ${m.vw})`);
      if (kind && (kind.boss || kind.goblin || kind.wounded)) T.ok(m.lantern, `${size}, ${name}: timer bar shown`);
      if (kind && kind.oil) T.ok(m.oil && m.oil.height <= 26 && m.oil.right <= m.cardR + 1 && Math.abs((m.oil.top + m.oil.height / 2) - (m.lw.top + m.lw.height / 2)) < 3, `${size}, ${name}: oil button sits beside the lantern bar, same row (${JSON.stringify(m.oil && [m.oil.top, m.oil.height])} vs ${Math.round(m.lw.top)}/${Math.round(m.lw.height)})`);
    }
    const hs = Object.values(H).map(x => x.h), as = Object.values(H).map(x => x.arenaH);
    const odd = Object.entries(H).filter(([, x]) => x.h !== H['plain foe'].h).map(([k, x]) => k + ' ' + x.h + 'px');
    T.ok(!odd.length, `${size}: foe card keeps one height for every foe (plain foe ${H['plain foe'].h}px; ${odd.join(', ')})`);
    const aodd = Object.entries(H).filter(([, x]) => x.arenaH !== H['plain foe'].arenaH).map(([k, x]) => k + ' ' + x.arenaH + 'px');
    T.ok(!aodd.length, `${size}: the arena never changes size between foes (plain foe ${H['plain foe'].arenaH}px; ${aodd.join(', ')})`);
    T.ok(!errs.length, `${size}: no page errors (${errs.slice(0, 2).join(' | ')})`);
    await ctx.close();
  }
  await br.close(); srv.close();
  process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
