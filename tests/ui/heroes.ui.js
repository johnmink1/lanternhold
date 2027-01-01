// node tests/ui/heroes.ui.js   (SHOTS=dir to save screenshots)
// v204 layered heroes: every class, outfit and festive piece loads and strikes real poses, fights, camp and shops use them, a slow
// device goes back to the still pictures after light and fog are gone, and the switch works and is remembered.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('layered heroes (screens)');
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'ranger', 'Testa', 'unsworn'); s.levels.you = 60; s.maxFloor = s.maxFloorEver = 60; s.floor = 32; s.autoAdvance = false; s.autoCast = false;
  ['kestrel', 'wren', 'vael', 'oduya'].forEach((id, i) => { if (!s.unlocked.includes(id)) s.unlocked.push(id); s.levels[id] = 60; s.party[i + 1] = id; }); return s; };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch(), D = process.env.SHOTS;
  await Promise.all(['desktop', 'phone'].map(async size => {
    const { ctx, pg, errs } = await boot(br, url, size, mk), n = m => size + ': ' + m;
    await pg.evaluate(() => { window.__pace = LHLook.pace; LHLook.pace = LHFx.pace = () => {}; LHLook.retry(); }); await clear(pg);
    await pg.evaluate(() => { const D = LHDebug, S = D.S; window.__down = {}; setInterval(() => { if (S.foe) { S.foe.hp = S.foe.max = 1e30; S.foe.atk = 0; S.foe.sp = null; } for (const id of S.party) if (id) S.hp[id] = D.L.maxHpOf(S, id); S.down = window.__down; }, 30);
      window.__d = {}; const dr = LHRig.draw; LHRig.draw = (...a) => { const r = dr(...a); if (r && a[0].canvas.id === 'cv') { window.__d.n = (window.__d.n || 0) + 1; for (const x of a[6].acts || []) window.__d[x[0]] = 1; } return r; }; });
    if (size === 'desktop') { // the drawings themselves need checking only once
      // Kyvia, 1 Jan 2027: a Necromancer without eyes. They are painted as light, which a slow device drops; no class may lose its face with it.
      const eyes = await pg.evaluate(async () => { const c = document.createElement('canvas'); c.width = 300; c.height = 300; const x = c.getContext('2d', { willReadFrequently: true }); while (!LHRig.ready('necro', 0)) await new Promise(r => setTimeout(r, 20));
        const was = LHRig.tired, n = [0, 1].map(t => { LHRig.tired = t; x.clearRect(0, 0, 300, 300); LHRig.draw(x, 'necro', 0, 150, 250, 1, { t: 1, calm: 0, acts: [] }); const d = x.getImageData(140, 110, 40, 40).data; let k = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 1] > 200 && d[i + 1] > d[i] + 25 && d[i + 2] > 150) k++; return k; }); LHRig.tired = was; return n; });
      T.ok(eyes[0] > 8 && eyes[1] > 8, 'the Necromancer keeps its eyes on a slow device (' + eyes + ' bright pixels)');
      const start = await pg.evaluate(async () => { const s = document.createElement('script'), L0 = window.LHLook; s.src = [...document.scripts].find(x => /look\.js/.test(x.src)).src; await new Promise(r => { s.onload = r; document.head.append(s); }); const N = window.LHLook; window.LHLook = L0;
        Object.assign(N, { light: false, fog: false, stage: false, heroes: true }); const was = LHRig.tired, run = ms => { for (let t = 0; t < ms; t += 50) N.pace(50); return LHRig.tired; }; LHRig.tired = 0; const o = [run(5000), run(4000)]; LHRig.tired = was; return o.join(); });
      T.ok(/^0,[12]$/.test(start), 'slow frames while the game loads don\'t simplify the heroes, later ones do (' + start + ')');
      const bad = await pg.evaluate(async () => { const { L } = LHDebug, out = [], K = LHSprites.kit, wait = async (c, h) => { for (let i = 0; i < 250 && !LHRig.ready(c, h); i++) await new Promise(r => setTimeout(r, 20)); return LHRig.ready(c, h); }, x = document.createElement('canvas').getContext('2d'); x.canvas.width = x.canvas.height = 300;
        const cls = Object.keys(L.CLASSES), wear = Object.keys(K.WEAR).join('+');
        for (const c of cls) { if (!LHRig.has(c)) { out.push(c + ' has no layered hero'); continue; }
          for (const h of [0, 140, '0~obsidian~' + wear]) { if (!await wait(c, h)) { out.push(c + ' ' + h + ' did not load'); continue; }
            const at = (m, t) => LHRig.draw(x, c, h, 150, 250, 1, { t: 1, calm: 0, acts: m ? [[m, t]] : [] }).tip, rest = at();
            for (const m of ['attack', 'skill']) { const [a, b] = LHRig.length(c, m), far = Math.max(...Array.from({ length: 30 }, (_, i) => { const p = at(m, a + (b - a) * i / 30); return Math.hypot(p[0] - rest[0], p[1] - rest[1]); })); if (far < 7) out.push(c + ' barely moves its ' + m); if (Math.hypot(at(m, b)[0] - rest[0], at(m, b)[1] - rest[1]) > 1) out.push(c + ' does not settle after its ' + m); } } }
        for (const o of Object.keys(K.OUTFITS)) if (!await wait('tank', '0~' + o)) out.push('tank in ' + o); return out.join('; '); });
      T.ok(!bad, 'every class, companion colour, outfit and festive piece loads, strikes and settles (' + (bad || 'all') + ')');
    }
    await pg.waitForFunction(() => window.__d.attack && window.__d.n > 20, null, { timeout: 9000 }).then(() => T.ok(true, n('the party fights as layered heroes')), () => T.ok(false, n('the party fights as layered heroes')));
    await pg.evaluate(() => { const { L, events } = LHDebug; for (const id of ['you', 'wren']) events.push({ type: 'ability', id, cls: L.memberById(id).cls }); events.push({ type: 'foehit', target: 'you', dmg: 40 }); }); await pg.waitForTimeout(500);
    T.ok(await pg.evaluate(() => !!window.__d.skill && !!window.__d.hurt), n('abilities and hits have their own poses'));
    const arena = await pg.$('#arena'), shot = async k => { if (D) await arena.screenshot({ path: `${D}/heroes-${k}-${size}.png` }); }; await shot('fight');
    await pg.evaluate(() => { window.__down = { kestrel: Date.now() + 1e6 }; }); await pg.waitForTimeout(300); await shot('down');
    const used = async (k, m) => { await pg.waitForTimeout(500); await clear(pg); await pg.evaluate(() => { window.__d = {}; }); await pg.waitForTimeout(400); const c = await pg.evaluate(() => window.__d.n || 0); await shot(k); T.ok(c > 3, n(m + ' (' + c + ')')); };
    await pg.evaluate(() => { window.__down = {}; LHDebug.S.campUntil = Date.now() + 1e6; }); await used('camp', 'they sit by the fire');
    await pg.evaluate(() => { LHDebug.S.campUntil = 0; LHDebug.L.visitEnchanter(LHDebug.S, Date.now(), 'ench'); }); await used('shop', 'they stand in the shops');
    // slow frames, one after another: light, fog, simpler heroes, still pictures
    const steps = await pg.evaluate(() => { LHLook.pace = window.__pace; LHLook.light = LHLook.fog = true; LHLook.retry(); const o = []; let last = ''; for (let i = 0; i < 400; i++) { LHLook.pace(60); const k = [LHLook.lit ? LHLook.lightQ : 0, +LHLook.foggy, LHRig.tired].join(); if (k !== last) { o.push(k); last = k; } } LHLook.pace = () => {}; return o.join(' '); });
    T.ok(/0,0,0 0,0,1 0,0,2$/.test(steps), n('a slow device gives up the heroes last (' + steps + ')'));
    await pg.evaluate(() => { window.__d = {}; }); await pg.waitForTimeout(300); T.ok(await pg.evaluate(() => !window.__d.n), n('then the still pictures are back'));
    await pg.evaluate(() => { LHDebug.S.enchAt = 0; LHLook.retry(); document.getElementById('btn-settings').click(); });
    const box = pg.locator('#modal [data-look=heroes]'); T.ok(await box.isChecked(), n('the switch is in Settings, on')); await box.evaluate(b => b.click()); await pg.waitForTimeout(100); await pg.evaluate(() => { window.__d = {}; }); await pg.waitForTimeout(300);
    T.ok(await pg.evaluate(() => !window.__d.n && localStorage.getItem('lh_look_heroes') === 'off'), n('switched off: still pictures, and remembered'));
    await pg.evaluate(() => { const D = LHDebug; D.S.seenNotes = D.S.notesShown = 202; D.save(); }); await pg.reload();
    T.ok(await pg.waitForFunction(() => { const m = document.getElementById('modal'); return !m.hidden && /Heroes that move/.test(m.innerText); }, null, { timeout: 15000 }).then(() => true, () => false), n('What\'s new opens on an old save')); if (D) await pg.screenshot({ path: `${D}/heroes-new-${size}.png` });
    T.ok(!errs.length, n('no page errors ' + errs.slice(0, 2).join(' | '))); await ctx.close();
  }));
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
