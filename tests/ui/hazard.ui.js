// node tests/ui/hazard.ui.js   (SHOTS=dir to save screenshots)
// v188 hazard rooms: the chip and glow show without moving the fight, the details open, a warded ring says what it does,
// and the What's new window opens on an old save.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('hazard rooms (screens)');
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Testa', 'unsworn'); s.levels.you = 600; s.maxFloor = s.maxFloorEver = 60; s.floor = 51; s.autoAdvance = false;
  ['oduya', 'moss', 'kestrel', 'vael'].forEach((id, i) => { if (!s.unlocked.includes(id)) s.unlocked.push(id); s.levels[id] = 600; s.party[i + 1] = id; });
  const it = L.makeWard(s, 51, 'burn', () => 0.3); it.uid = 'wardring'; it.up = 3; s.bag.push(it); return s; };
const box = pg => pg.evaluate(() => { const r = document.getElementById('arena').getBoundingClientRect(); return [r.top, r.height, r.width].map(Math.round).join(); });
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch(), D = process.env.SHOTS;
  await Promise.all(['desktop', 'phone'].map(async size => {
    const { ctx, pg, errs } = await boot(br, url, size, mk); await pg.waitForTimeout(1200); await clear(pg);
    const put = k => pg.evaluate(k => { const S = window.LHDebug.S; S.room = { f: S.floor, k }; if (S.foe) { S.foe.hp = S.foe.max = 1e30; S.foe.mods = []; S.foe.atk = 0; } S.foeIdx = 2; S.foeGap = 0; }, k);
    await put(''); await pg.waitForTimeout(700); await put(''); await pg.waitForTimeout(400); const b0 = await box(pg);
    for (const k of ['burn', 'wither', 'drain', 'gloom', 'crush']) {
      await put(k); await pg.waitForTimeout(400);
      const r = await pg.evaluate(() => { const c = document.getElementById('roomchip'), a = document.getElementById('arena').getBoundingClientRect(), b = c.getBoundingClientRect(); return { on: !c.hidden && !document.getElementById('roomglow').hidden, t: c.textContent, in: b.right <= a.right && b.width > 60, wide: document.documentElement.scrollWidth - innerWidth }; });
      T.ok(r.on && / Room$/.test(r.t) && r.in && r.wide <= 0, `${size}: ${k} shows (${r.t})`); T.ok(await box(pg) === b0, `${size}: ${k} moves nothing`);
      if (D && (k === 'burn' || k === 'wither')) await pg.screenshot({ path: `${D}/${k}-${size}.png` });
    }
    // the next-step tip must not cover a room chip (v210: on a phone it did, so the chip could not be tapped)
    await put('burn'); await pg.waitForTimeout(300);
    const hit = await pg.evaluate(() => { const $ = i => document.getElementById(i), n = $('nextstep'), c = $('coldchip'), was = [n.hidden, n.innerHTML, c.hidden, c.innerHTML], box = e => e.getBoundingClientRect(), over = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom, out = [];
      n.hidden = false; n.innerHTML = '<b>Next</b>Spend your stat point'; for (const cold of [false, true]) { c.hidden = !cold; c.innerHTML = '<b>Hungry party</b>'; out.push(box(n).width > 100 && [$('roomchip'), c].every(x => x.hidden || !over(box(n), box(x)))); }
      [n.hidden, n.innerHTML, c.hidden, c.innerHTML] = was; return out.join(); }); T.ok(hit === 'true,true', `${size}: the next-step tip covers no room chip (${hit})`);
    await put('burn'); await pg.waitForTimeout(300); await pg.click('#roomchip'); await pg.waitForTimeout(300);
    const t = await pg.evaluate(() => document.getElementById('modal').innerText); T.ok(/Furnace Room/.test(t) && (t.match(/ 0% protected|\n0% protected/g) || []).length === 5 && /A Paladin’s aura blocks 25%/.test(t), `${size}: details list all five heroes, no aura without a Paladin`);
    if (D) await pg.screenshot({ path: `${D}/details-${size}.png` }); await clear(pg);
    await pg.evaluate(() => { window.LHDebug.S.pets = { first: 1, n: 1, got: {}, eggs: [], nest: [], walk: 'p1', list: [{ id: 'p1', k: 'shade', r: 'epic', name: 'Hoot', g: 1e7 }] }; });
    await put('burn'); await pg.waitForTimeout(300); await pg.click('#roomchip'); await pg.waitForTimeout(300);
    const pt = await pg.evaluate(() => document.getElementById('modal').innerText); T.ok((pt.match(/8% protected/g) || []).length === 5 && /Hoot’s aura blocks 8%/.test(pt), `${size}: an Epic pet shields all five heroes`);
    if (D) await pg.screenshot({ path: `${D}/petroom-${size}.png` }); await clear(pg);
    // v196: the same room at NP+4 says it burns 50% harder, and the NP+ page says what to bring
    await pg.evaluate(() => { window.LHDebug.S.np = 4; }); await put('burn'); await pg.waitForTimeout(300); await pg.click('#roomchip'); await pg.waitForTimeout(300);
    const n4 = await pg.evaluate(() => document.getElementById('modal').innerText); T.ok(/Burns everyone for 1\.3% of their health/.test(n4), `${size}: NP+4 burns harder (${(n4.match(/Burns[^.]*\.\d*[^.]*/) || [''])[0]})`); await clear(pg);
    await pg.evaluate(() => { const S = window.LHDebug.S; window.__f = S.maxFloorEver; S.maxFloorEver = 401; document.querySelector('.tabs [data-tab="rekindle"]').click(); }); await pg.waitForTimeout(400); await pg.evaluate(() => { const v = [...document.querySelectorAll('#tab-rekindle button')].find(b => /Rekindle & Riftfall/.test(b.textContent)); if (v) v.click(); }); await pg.waitForTimeout(400);
    await pg.evaluate(() => { for (let e = document.getElementById('npnote'); e; e = e.parentElement) if (e.tagName === 'DETAILS') e.open = true; }); await pg.waitForTimeout(400);
    const np = await pg.evaluate(() => { const e = document.getElementById('npnote'); e.scrollIntoView({ block: 'center' }); return { on: /Hazard rooms are 35% of floors and hit 50% harder/.test(e.textContent) && e.offsetWidth > 0, wide: document.documentElement.scrollWidth - innerWidth }; });
    T.ok(np.on && np.wide <= 0, `${size}: the NP+ page says rooms are harder`); if (D) await pg.screenshot({ path: `${D}/np4-${size}.png` });
    await clear(pg); await pg.evaluate(() => { const S = window.LHDebug.S; S.np = 0; S.maxFloorEver = window.__f; document.querySelector('.tabs [data-tab="party"]').click(); });
    await put(''); /* the repaint can lag on a busy machine */ T.ok(await pg.waitForFunction(() => document.getElementById('roomchip').hidden && document.getElementById('roomglow').hidden, null, { timeout: 3000 }).then(() => true, () => false), `${size}: a calm floor shows nothing`);
    await pg.evaluate(() => { const b = document.querySelector('[data-tab="gear"]'); if (b) b.click(); }); await pg.waitForTimeout(500);
    await pg.evaluate(() => { const b = document.querySelector('[data-uid="wardring"],[data-item="wardring"],[data-it="wardring"]'); if (b) b.click(); }); await pg.waitForTimeout(400);
    const w = await pg.evaluate(() => { const m = document.getElementById('modal'); return m.hidden ? '' : m.innerText; }); T.ok(/Fireproof: blocks 23% of burn damage/.test(w) && /Bound to your Hold/.test(w), `${size}: a warded ring says what it blocks (${w.slice(0, 80)})`);
    if (D) await pg.screenshot({ path: `${D}/ring-${size}.png` });
    T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close();
    const o = await boot(br, url, size, mk); await o.pg.evaluate(() => { const S = window.LHDebug.S; S.seenNotes = S.notesShown = 195; window.LHDebug.save(); }); await o.pg.reload(); await o.pg.waitForTimeout(6000);
    await o.pg.waitForFunction(() => !document.getElementById('modal').hidden && /Hazards and hunger in Riftfall 4/.test(document.getElementById('modal').innerText), null, { timeout: 8000 }).catch(() => {});
    const n = await o.pg.evaluate(() => document.getElementById('modal').hidden ? '' : document.getElementById('modal').innerText); T.ok(/Hazards and hunger in Riftfall 4/.test(n), `${size}: What's new opens on an old save`); if (D) await o.pg.screenshot({ path: `${D}/whats-new-${size}.png` }); await o.ctx.close();
  }));
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
