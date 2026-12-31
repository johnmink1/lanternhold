// node tests/ui/hatchery.ui.js   (SHOTS=dir to save screenshots)
// v162 Hatchery (John, 3 Dec 2026): the Hold shows a Hatchery button with a ready count, the Hatchery window lists
// nests, eggs, pets and the Pet Log; hatching names the pet; Walk with me puts it in the arena; the v162 What's new
// opens once for a player on v161.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('hatchery ui');
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Testa', 'unsworn'); s.levels.you = 60; s.hxp = 5e4; s.maxFloor = s.maxFloorEver = 51; s.floor = 51; s.dust = 5000;
  const now = Date.now();
  s.pets = { first: now, n: 20, got: { ember_common: now }, walk: 'p1',
    eggs: [{ id: 'e5', k: 'stone', r: 'rare', at: now }, { id: 'e6', k: 'gild', r: 'fine', at: now }, { id: 'e7', k: 'glow', r: 'legend', at: now }],
    nest: [{ id: 'e8', k: 'shade', r: 'epic', at: now, warm: now - 13 * 36e5, done: now - 1000 }],
    list: [{ id: 'p1', k: 'ember', r: 'common', name: 'Cinder', g: 7200, at: now }, { id: 'p2', k: 'bloom', r: 'rare', name: 'Petal', g: 9000, at: now }, { id: 'p3', k: 'stone', r: 'fine', name: 'Pebble', g: 600, at: now }] };
  return s; };
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, mk); await pg.waitForTimeout(1500); await clear(pg);
    const pw = await pg.evaluate(() => { const e = document.getElementById('petwalk'); return e && !e.hidden && e.naturalWidth > 0 && e.getBoundingClientRect().width > 10; });
    T.ok(pw, `${size}: the walking pet shows in the arena`);
    if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/arena-' + size + '.png' });
    await pg.evaluate(() => { const b = document.createElement('button'); b.dataset.camp = 'hold'; document.body.appendChild(b); b.click(); b.remove(); }); await pg.waitForTimeout(600);
    const hb = await pg.evaluate(() => { const b = document.querySelector('#townbox [data-hold=hatch]'); return b ? b.textContent : ''; });
    T.ok(/Hatchery\s*1/.test(hb), `${size}: Hold has a Hatchery button with 1 egg ready (${hb})`);
    await pg.evaluate(() => document.querySelector('#townbox [data-hold=hatch]').click()); await pg.waitForTimeout(800);
    // v202: four tabs. It opens on Eggs because one is ready.
    const h = await pg.evaluate(() => { const m = document.getElementById('modal'), b = document.getElementById('hatchbody'), o = { on: b.querySelector('.ewtabs .on').textContent, txt: '', wide: false, imgs: 0 }, look = () => { o.txt += m.textContent; o.wide = o.wide || b.scrollWidth > b.clientWidth + 2; o.imgs += [...b.querySelectorAll('img')].filter(i => i.complete && !i.naturalWidth).length; }, tab = k => b.querySelector('[data-hxtab=' + k + ']').click();
      look(); o.nests = b.querySelectorAll('.nest').length; o.eggs = b.querySelectorAll('.egg').length; tab('pets'); look(); o.pets = b.querySelectorAll('.petcard,.petrow').length; tab('gear'); look(); tab('log'); look(); tab('eggs'); return o; });
    T.ok(/Eggs/.test(h.on), `${size}: opens on Eggs when one is ready (${h.on})`);
    T.ok(h.nests === 2 && h.eggs === 3 && h.pets === 3, `${size}: 2 nests (one locked), 3 eggs, 3 pets (${h.nests}/${h.eggs}/${h.pets})`);
    T.ok(!h.imgs, `${size}: every pet and egg picture loads (${h.imgs} broken)`);
    T.ok(!h.wide, `${size}: nothing runs off the side`);
    T.ok(/Hatch it/.test(h.txt) && /Walking with you/.test(h.txt) && /Second nest/.test(h.txt) && /1 of 30 grown · \+0.3%/.test(h.txt), `${size}: window texts`);
    T.ok(!/\bLevel\b/.test(h.txt), `${size}: no bare "Level"`);
    if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/hatchery-' + size + '.png', fullPage: false });
    if (process.env.SHOTS) { await pg.evaluate(() => { document.querySelectorAll('#hatchbody details').forEach(d => d.open = true); const b = document.getElementById('modalbody'); b.scrollTop = b.scrollHeight; }); await pg.waitForTimeout(200); await pg.screenshot({ path: process.env.SHOTS + '/hatchery-log-' + size + '.png' }); await pg.evaluate(() => document.querySelectorAll('#hatchbody details').forEach(d => d.open = false)); }
    // Kyvia, 30 Dec 2026: eggs are not owned pets, and a needed egg says so before it can be scrapped
    { const e = await pg.evaluate(() => { const need = document.querySelectorAll('.egg em').length; document.querySelector('[data-hxtab=log]').click(); const c = [...document.querySelectorAll('.petlog .plc')], f = t => { const x = c.find(i => i.title.startsWith(t)); return x.className + '|' + x.title; }; const o = { egg: f('Legendary Glow-newt'), pet: f('Rare Lantern-moth'), need }; document.querySelector('[data-hxtab=eggs]').click(); document.querySelector('[data-egg="e7"]').click(); o.pick = document.querySelector('.hxpick').textContent; return o; });
      if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/eggpick-' + size + '.png' });
      T.ok(/egghere\|.*not hatched/.test(e.egg) && / have\|/.test(e.pet) && e.need === 3 && /still need this one/.test(e.pick), `${size}: the Pet Log tells eggs from pets, needed eggs are marked (${JSON.stringify(e)})`);
      await pg.evaluate(() => document.querySelector('.hxpick ~ .row [data-hxname=back]').click()); await pg.waitForTimeout(150); }
    // hatch
    await pg.evaluate(() => document.querySelector('[data-hatch]').click()); await pg.waitForTimeout(400);
    if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/hatch-' + size + '.png' });
    await pg.evaluate(() => { document.getElementById('hxname').value = 'Hoot'; document.querySelector('[data-hxname^="e"]').click(); }); await pg.waitForTimeout(400);
    const a = await pg.evaluate(() => { const p = window.LHDebug.S.pets; return { n: p.list.length, last: p.list[p.list.length - 1], nest: p.nest.length, msg: document.getElementById('hatchbody').textContent }; });
    T.ok(a.n === 4 && a.last.name === 'Hoot' && a.last.k === 'shade' && a.nest === 0 && /Hoot the Owlet joined you/.test(a.msg), `${size}: hatching names the pet (${JSON.stringify(a.last)})`);
    // warm an egg
    await pg.evaluate(() => document.querySelector('[data-hxtab=eggs]').click());
    await pg.evaluate(() => document.querySelector('[data-egg="e5"]').click()); await pg.waitForTimeout(300);
    await pg.evaluate(() => document.querySelector('[data-eggnest="e5"]').click()); await pg.waitForTimeout(300);
    const w = await pg.evaluate(() => ({ nest: window.LHDebug.S.pets.nest.map(e => e.id), txt: document.getElementById('hatchbody').textContent }));
    T.ok(w.nest[0] === 'e5' && /Hatches in 5h 59m|Hatches in 6h/.test(w.txt), `${size}: a Rare egg warms for 6 hours (${w.nest})`);
    // walk another pet + treat
    await pg.evaluate(() => document.querySelector('[data-hxtab=pets]').click());
    const crit0 = await pg.evaluate(() => window.LH.critChance(window.LHDebug.S));
    await pg.evaluate(() => { const id = window.LHDebug.S.pets.list.find(p => p.name === 'Hoot').id; document.querySelector('[data-petwalk="' + id + '"]').click(); }); await pg.waitForTimeout(300);
    const crit1 = await pg.evaluate(() => window.LH.critChance(window.LHDebug.S));
    T.ok(Math.abs(crit1 - crit0 - 0.02 * 0.4) < 1e-9, `${size}: an Epic Owlet Hatchling adds 0.8 crit points (${crit0} -> ${crit1})`);
    const au = await pg.evaluate(() => [...document.querySelectorAll('.paura')].map(e => e.textContent)); T.ok(au.length === 1 && /blocks 3.2% of every hazard now, 8% grown/.test(au[0]), `${size}: only the Epic pet lists an aura (${au.join('|')})`);
    await pg.evaluate(() => { const id = window.LHDebug.S.pets.walk; document.querySelector('[data-pettreat="' + id + '"]').click(); }); await pg.waitForTimeout(300);
    const tr = await pg.evaluate(() => { const S = window.LHDebug.S; return { g: S.pets.list.find(p => p.id === S.pets.walk).g, dust: S.dust }; });
    T.ok(tr.g >= 1800 && tr.g < 1810 && tr.dust < 5000, `${size}: a treat grows the pet half an hour for Dust (${JSON.stringify(tr)})`);
    if (process.env.SHOTS) { await pg.evaluate(() => document.querySelector('.petcard.walking').scrollIntoView({ block: 'center' })); await pg.screenshot({ path: process.env.SHOTS + '/petcards-' + size + '.png' }); }
    // v191: a second visit must not count taps twice
    { const tl = () => pg.evaluate(() => window.LH.petTreatsLeft(window.LHDebug.S, Date.now())); await pg.evaluate(() => { document.querySelector('#hx-x').click(); const S = window.LHDebug.S; S.dust += 1e5; const b = document.createElement('button'); b.dataset.hold = 'hatch'; document.getElementById('townbox').appendChild(b); b.click(); b.remove(); }); await pg.waitForTimeout(300);
      const l0 = await tl(); await pg.evaluate(() => document.querySelector('[data-pettreat="' + window.LHDebug.S.pets.walk + '"]').click()); await pg.waitForTimeout(200); T.ok(l0 - await tl() === 1, `${size}: reopened, one tap is one treat (${l0} left before)`); }
    // v164 release (John, 5 Dec 2026): Release asks once, pays the egg's scrap Dust, stops a walking pet, Pet Log keeps it
    const rl = await pg.evaluate(async () => { const S = window.LHDebug.S, id = S.pets.walk, pt = S.pets.list.find(p => p.id === id), d0 = S.dust;
      document.querySelector('[data-petfree="' + id + '"]').click(); await new Promise(r => setTimeout(r, 300));
      const ask = document.getElementById('hatchbody').textContent, still = S.pets.list.some(p => p.id === id);
      document.querySelector('[data-petgo="' + id + '"]').click(); await new Promise(r => setTimeout(r, 300));
      const lg = window.LH.petLog(S).find(x => x.k === pt.k && x.r === pt.r);
      return { ask, still, gone: !S.pets.list.some(p => p.id === id), walk: S.pets.walk, dd: S.dust - d0, want: window.LH.scrapEggDust(pt), have: lg.have, txt: document.getElementById('hatchbody').textContent }; });
    T.ok(/Release .*\?/.test(rl.ask) && rl.still, `${size}: Release asks first and keeps the pet until confirmed`);
    T.ok(rl.gone && rl.walk === null && rl.dd === rl.want && rl.have && /wandered off/.test(rl.txt), `${size}: released for the egg's Dust, stops walking, Pet Log keeps it (${JSON.stringify({ dd: rl.dd, want: rl.want, walk: rl.walk, have: rl.have })})`);
    // What's new for a v161 player
    await pg.evaluate(() => { const S = window.LHDebug.S; S.notesShown = 161; S.seenNotes = 161; window.LHDebug.save(); });
    await pg.reload(); await pg.waitForFunction(() => window.LHDebug && window.LHDebug.S && window.LHDebug.S.hero, null, { timeout: 15000 });
    await pg.waitForTimeout(6000);
    const wn = await pg.evaluate(() => ({ open: !document.getElementById('modal').hidden, txt: document.getElementById('modal').textContent }));
    T.ok(wn.open && /The Hatchery/.test(wn.txt), `${size}: v162 What's new opens (${wn.open}, ${wn.txt.slice(0, 60)})`);
    if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/v162-whats-new-' + size + '.png' });
    T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
