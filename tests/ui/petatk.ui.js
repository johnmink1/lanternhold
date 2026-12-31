// node tests/ui/petatk.ui.js   (SHOTS=dir to save screenshots)
// v200 (John, 30 Dec 2026): the pet's attack button in the arena, one effect per pet kind, pet levels and gear slots on the
// Hatchery card, the gear picker, and forging pet gear at the Armorer. Desktop and iPhone 13.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('pet attacks and gear (screens)');
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Testa', 'unsworn'); s.levels.you = 60; s.hxp = 5e4; s.maxFloor = s.maxFloorEver = 60; s.floor = 51; s.autoAdvance = false; s.autoCast = false; s.dust = 9e4;
  ['oduya', 'wren', 'vael', 'moss'].forEach((id, i) => { if (!s.unlocked.includes(id)) s.unlocked.push(id); s.levels[id] = 60; s.party[i + 1] = id; });
  const now = Date.now(), f = L.forgeOf(s); f.own.deep = 1; f.on = 'deep'; f.p = 1000;
  s.pets = { first: now, n: 30, got: {}, walk: 'p0', eggs: [], nest: [], list: ['ember', 'stone', 'bloom', 'shade', 'gild', 'glow'].map((k, i) => ({ id: 'p' + i, k, r: 'legend', name: 'Pal' + i, g: 1e9, x: i ? 0 : 2e6, at: now })),
    gear: [{ id: 'g1', k: 'ember', s: 'collar', r: 'mythic', up: 3 }, { id: 'g2', k: 'ember', s: 'harness', r: 'mythic', up: 0 }, { id: 'g3', k: 'ember', s: 'charm', r: 'epic', up: 0 }, { id: 'g4', k: 'ember', s: 'charm', r: 'fine', up: 0 }, { id: 'g5', k: 'glow', s: 'collar', r: 'common', up: 0 }] };
  s.pets.list[0].w = { collar: 'g1', harness: 'g2' }; return s; };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch(), D = process.env.SHOTS;
  await Promise.all(['desktop', 'phone'].map(async size => {
    const { ctx, pg, errs } = await boot(br, url, size, mk); await pg.waitForTimeout(1500); await clear(pg);
    await pg.evaluate(() => { LHFx.pace = () => {}; setInterval(() => { const S = LHDebug.S; if (S.foe) { S.foe.hp = S.foe.max = 1e30; S.foe.atk = 0; } }, 30); }); await pg.waitForTimeout(400);
    const b = await pg.evaluate(() => { const e = document.getElementById('petatk'), r = e.getBoundingClientRect(), p = document.getElementById('petwalk').getBoundingClientRect(), a = document.getElementById('arena').getBoundingClientRect(); return { on: !e.hidden && e.classList.contains('ready'), w: r.width, clear: r.left >= p.right - 6, inside: r.bottom <= a.bottom, x: r.x + r.width / 2, y: r.y + r.height / 2, label: e.getAttribute('aria-label') }; });
    T.ok(b.on && b.w >= 40 && b.clear && b.inside && /Cinder Breath/.test(b.label), `${size}: the button is ready beside the pet (${JSON.stringify(b)})`);
    const taps = () => pg.evaluate(() => ((LHDebug.S.nx || {}).t || []).length), t0 = await taps();
    if (size === 'phone') await pg.touchscreen.tap(b.x, b.y); else await pg.mouse.click(b.x, b.y); await pg.waitForTimeout(450);
    const u = await pg.evaluate(() => ({ n: LHDebug.S.stats.petAtks, rdy: document.getElementById('petatk').classList.contains('ready'), txt: document.getElementById('petatk').textContent, fx: LHFx.count, modal: !document.getElementById('modal').hidden }));
    T.ok(u.n === 1 && !u.rdy && /^2m|\d+$/.test(u.txt) && u.fx > 0 && !u.modal && await taps() === t0, `${size}: a tap attacks once, draws, and does not strike (${JSON.stringify(u)})`);
    for (const [i, k] of ['ember', 'stone', 'bloom', 'shade', 'gild', 'glow'].entries()) {
      const n = await pg.evaluate(async i => { const S = LHDebug.S; LHFx.clear(); LHDebug.L.petWalk(S, 'p' + i); S.pets.atk = 0; await new Promise(r => setTimeout(r, 1300)); document.getElementById('petatk').click(); await new Promise(r => setTimeout(r, 330)); return LHFx.count; }, i);
      if (D) await (await pg.$('#arena')).screenshot({ path: `${D}/atk-${k}-${size}.png` }); T.ok(n > 0, `${size}: ${k} draws (${n})`); await pg.waitForTimeout(300); }
    const bt = await pg.evaluate(async () => { LHDebug.L.petWalk(LHDebug.S, 'p0'); LHFx.clear(); LHDebug.events.push({ type: 'gbeast', k: 'warn', sec: 6 }); await new Promise(r => setTimeout(r, 250)); return LHFx.count; }); T.ok(bt > 0, `${size}: the guardian's beast draws`); if (D) await (await pg.$('#arena')).screenshot({ path: `${D}/beast-${size}.png` });
    // the Hatchery
    await pg.evaluate(() => document.getElementById('petwalk').click()); await pg.waitForTimeout(800);
    const h = await pg.evaluate(() => { const m = document.getElementById('hatchbody'), c = m.querySelector('.petcard.walking'); return { t: c.textContent, all: m.textContent, wide: m.scrollWidth > m.clientWidth + 1, slots: c.querySelectorAll('.pgslot:not(.empty)').length }; });
    T.ok(/Pet level \d+ · Grown/.test(h.t) && /Cinder Breath/.test(h.t) && /Kilnheart set 2\/3/.test(h.t) && h.slots === 2, `${size}: the card shows pet level, attack, gear and set (${h.t.slice(0, 160)})`);
    T.ok(!h.wide && !/\bLevel\b|NaN|undefined/.test(h.all), `${size}: fits, no bare "Level"`);
    if (D) { await pg.evaluate(() => document.querySelector('.petcard.walking').scrollIntoView({ block: 'start' })); await pg.screenshot({ path: `${D}/card-${size}.png` }); }
    await pg.evaluate(() => document.querySelector('.petcard.walking [data-pgopen$=":charm"]').click()); await pg.waitForTimeout(200);
    const rows = await pg.evaluate(() => document.querySelectorAll('.pgpick .pgrow').length); T.ok(rows === 2, `${size}: the picker lists what fits (${rows})`); if (D) await pg.screenshot({ path: `${D}/picker-${size}.png` });
    await pg.evaluate(() => document.querySelector('[data-pgwear="p0:g3"]').click()); await pg.waitForTimeout(150); await pg.evaluate(() => document.querySelector('[data-pgup="g3"]').click()); await pg.waitForTimeout(150);
    const w = await pg.evaluate(() => { const S = LHDebug.S; return [S.pets.list[0].w.charm, S.pets.gear.find(g => g.id === 'g3').up, !!document.querySelector('.pgpick')].join(); }); T.ok(w === 'g3,1,true', `${size}: wear and upgrade once each (${w})`);
    await clear(pg);
    // the Forge
    await pg.evaluate(() => { LHDebug.L.visitEnchanter(LHDebug.S, Date.now(), 'arm'); }); await pg.waitForTimeout(700);
    await pg.evaluate(() => { const b = [...document.querySelectorAll('#enchpanel [data-awmode],#enchpanel .ewtabs button')].find(x => x.textContent.trim() === 'Forge'); b.click(); }); await pg.waitForTimeout(400);
    const fg = await pg.evaluate(async () => { const p = document.getElementById('enchpanel'), n = p.querySelectorAll('[data-fgpet]').length, wide = p.scrollWidth > p.clientWidth + 1; const x = p.querySelector('[data-fgpet="pf1"]'); x.scrollIntoView({ block: 'center' }); return { n, wide }; });
    if (D) await pg.screenshot({ path: `${D}/forge-${size}.png` });
    await pg.evaluate(() => document.querySelector('[data-fgpet="pf1"]').click()); await pg.waitForTimeout(200);
    const made = await pg.evaluate(() => { const S = LHDebug.S; return [S.pets.gear.filter(g => g.fg).length, S.forge.p, !!document.querySelector('[data-fgpet="pf1"]')].join(); }); T.ok(fg.n === 6 && !fg.wide && made === '1,850,false', `${size}: the Forge makes one Wayfarer's Collar (${JSON.stringify(fg)} ${made})`);
    T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close();
  }));
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
