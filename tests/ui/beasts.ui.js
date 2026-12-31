// node tests/ui/beasts.ui.js   (SHOTS=dir to save screenshots)
// v205 moving monsters and pets: every creature in the rosters, every guardian, festive foe and pet has moving art that loads in its
// colours and extras, strikes, settles and stands where its old picture stood; fights and the walking pet use it; the pet's button
// still takes taps; a slow device or the switch brings the still pictures back.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('moving monsters and pets (screens)');
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'ranger', 'Testa', 'unsworn'); s.levels.you = 60; s.maxFloor = s.maxFloorEver = 60; s.floor = 32; s.autoAdvance = false; s.autoCast = false;
  const p = L.petsOf(s); p.list.push({ id: 'p1', k: 'ember', r: 'rare', lv: 50, xp: 0, t: 1e9, name: 'Cinder' }); p.walk = 'p1'; return s; };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch(), D = process.env.SHOTS;
  await Promise.all(['art', 'desktop', 'phone'].map(async size => {
    const { ctx, pg, errs } = await boot(br, url, size === 'art' ? 'desktop' : size, mk), n = m => size + ': ' + m;
    await pg.evaluate(() => { LHLook.pace = LHFx.pace = () => {}; LHLook.retry(); }); await clear(pg);
    if (size === 'art') { // the drawings themselves need checking only once
      const r = await pg.evaluate(async () => {
        const { L } = LHDebug, B = LHBeast, out = [], sizes = [], wait = async (c, h) => { for (let i = 0; i < 300 && !B.ready(c, h); i++) await new Promise(r => setTimeout(r, 10)); return B.ready(c, h); };
        const x = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); x.canvas.width = x.canvas.height = 400;
        const box = () => { const d = x.getImageData(0, 0, 400, 400).data; let a = 400, b = 0, l = 400, r = 0; for (let y = 0; y < 400; y += 2) for (let i = 0; i < 400; i += 2) if (d[(y * 400 + i) * 4 + 3] > 40) { a = Math.min(a, y); b = Math.max(b, y); l = Math.min(l, i); r = Math.max(r, i); } return [l, a, r, b]; };
        const sum = () => { const d = x.getImageData(0, 0, 400, 400).data; let s = 0; for (let i = 0; i < d.length; i += 52) s = (s * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7) % 1e9; return s; };
        const wide = { golem: 200, lich: 200, wyrm: 200, colossus: 240, coalking: 240 }, fams = [...new Set(L.CREATURES.map(c => c.fam))];
        const pets = [...L.PET_KINDS.map(k => 'pet_' + k.id), ...Object.values(L.PET_LOOKS).map(k => 'pet_' + k.art)], all = fams.concat(Object.keys(wide), ['minion', 'goblin', 'goldgoblin', 'gulp', 'snowling', 'gingerbread', 'grump'], pets);
        for (const c of new Set(all)) {
          if (!B.has(c)) { out.push(c + ' has no moving art'); continue; } if (!await wait(c, 0)) { out.push(c + ' did not load'); continue; }
          const g = B.C[c].grid || [80, 150, 1], aw = wide[c] || (c.startsWith('pet_') ? 100 : 160), u = 200 / aw, at = (m, t) => { x.clearRect(0, 0, 400, 400); return B.draw(x, c, 0, 100 + g[0] * u, c === 'minion' ? 295 : 80 + g[1] * u, u / g[2], { t: 1, calm: 0, acts: m ? [[m, t]] : [] }).tip; }, rest = at(), nb = box();
          const old = LHSprites.render(c, 4, 0); x.clearRect(0, 0, 400, 400); x.drawImage(old, 100, 80, 200, 200 * old.height / old.width); const ob = box(), tall = (nb[3] - nb[1]) / (ob[3] - ob[1]); sizes.push(c + ' ' + tall.toFixed(2) + ' ' + (nb[3] - ob[3]));
          if (tall < 0.75 || tall > 1.35) out.push(c + ' is ' + tall.toFixed(2) + ' times its old height'); if (Math.abs(nb[3] - ob[3]) > (B.C[c].air || /bat|moth|prism/.test(c) ? 30 : 16)) out.push(c + ' stands ' + (nb[3] - ob[3]) + ' off its old feet');
          for (const m of c.startsWith('pet_') ? ['skill'] : c === 'minion' ? ['attack'] : ['attack', 'skill']) { const [a, b] = B.length(c, m); at(); const still = sum(); let moved = 0; for (let i = 0; i < 12; i++) { at(m, a + (b - a) * i / 12); if (sum() !== still) moved++; } if (moved < 8) out.push(c + ' barely moves its ' + m); const e = at(m, b); if (Math.hypot(e[0] - rest[0], e[1] - rest[1]) > 1) out.push(c + ' does not settle after its ' + m); }
          at('fall', 2); const gone = box(); if (gone[2] > gone[0]) out.push(c + ' does not fade when it falls');
        }
        // every creature in the game loads in its own colour, with its own extra, and shows it
        let looks = 0; const by = {}; for (const c of L.CREATURES) (by[c.fam] = by[c.fam] || []).push(c);
        for (const f in by) { const seen = new Set(); for (const c of by[f]) { const h = c.ov ? (L.creatureHue(c) || 0) + '~~' + c.ov : L.creatureHue(c); looks++; if (!await wait(f, h)) { out.push(c.name + ' did not load'); continue; } x.clearRect(0, 0, 400, 400); B.draw(x, f, h, 200, 300, 1.2, { t: 1, calm: 0 }); seen.add(sum()); }
          const want = new Set(by[f].map(c => L.creatureHue(c) + '|' + (c.ov || ''))).size; if (seen.size < want) out.push(f + ': only ' + seen.size + ' of ' + want + ' looks differ'); }
        return { bad: out, looks, sizes };
      });
      if (process.env.SIZES) console.log(r.sizes.join(', '));
      T.ok(!r.bad.length, 'every monster, guardian, festive foe and pet loads, strikes, settles, falls and keeps its size (' + (r.bad.join('; ') || r.looks + ' creature looks') + ')');
    } else {
      await pg.evaluate(() => { const S = LHDebug.S; window.__f = null; setInterval(() => { if (S.foe) { Object.assign(S.foe, window.__f || {}); S.foe.hp = S.foe.max = 1e30; S.foe.atk = window.__calm ? 0 : 1; S.foe.sp = null; S.foe.chest = S.foe.wounded = false; } for (const id of S.party) if (id) S.hp[id] = LHDebug.L.maxHpOf(S, id); S.down = {}; }, 30);
        window.__d = {}; const dr = LHBeast.draw; LHBeast.draw = (...a) => { const r = dr(...a); if (r) { const k = a[1]; window.__d[k] = (window.__d[k] || 0) + 1; for (const x of a[6].acts || []) { window.__d[k + '.' + x[0]] = 1; if (x[0] === 'attack' && x[1] < -0.15) window.__d.wind = 1; } } return r; }; window.__f = { sprite: 'skeleton', name: 'Bones', hue: 0, ov: '' }; });
      const has = (k, m) => pg.waitForFunction(k => window.__d[k], k, { timeout: 9000 }).then(() => T.ok(true, n(m)), () => T.ok(false, n(m)));
      await has('skeleton', 'the monster in the fight is the moving one'); await has('wind', 'it winds up before its blow lands'); await has('skeleton.attack', 'it strikes');
      await pg.evaluate(() => LHDebug.events.push({ type: 'hit', dmg: 5, crit: true })); await has('skeleton.hurt', 'it flinches when hit');
      await pg.evaluate(() => LHDebug.events.push({ type: 'special', sp: 'slam', hits: [] })); await has('skeleton.skill', 'its special move has its own pose');
      await has('pet_ember', 'the walking pet moves'); T.ok(await pg.evaluate(() => { const e = document.getElementById('petwalk'); return e.classList.contains('live') && !e.hidden && e.getBoundingClientRect().width > 10; }), n('its button stays in place under it'));
      await pg.evaluate(() => LHDebug.events.push({ type: 'petatk', k: 'ember', name: 'Bite', dmg: 5 })); await has('pet_ember.skill', 'its attack has its own pose');
      if (D) await (await pg.$('#arena')).screenshot({ path: `${D}/beasts-${size}.png` });
      await pg.evaluate(() => { LHRig.tired = 2; window.__d = {}; }); await pg.waitForTimeout(500);
      T.ok(await pg.evaluate(() => !window.__d.skeleton && !document.getElementById('petwalk').classList.contains('live')), n('a slow device goes back to the still pictures'));
      await pg.evaluate(() => { LHRig.tired = 0; LHLook.heroes = false; window.__d = {}; }); await pg.waitForTimeout(400);
      T.ok(await pg.evaluate(() => !window.__d.skeleton && !window.__d.pet_ember), n('so does switching Moving heroes and monsters off'));
      await pg.evaluate(() => { LHLook.heroes = true; }); await pg.waitForTimeout(300); await pg.evaluate(() => document.getElementById('petwalk').click());
      T.ok(await pg.waitForFunction(() => document.getElementById('hatchbody'), null, { timeout: 5000 }).then(() => true, () => false), n('tapping the pet still opens the Hatchery'));
      await pg.evaluate(() => { const D = LHDebug; D.S.seenNotes = D.S.notesShown = 204; D.save(); }); await pg.reload();
      T.ok(await pg.waitForFunction(() => { const m = document.getElementById('modal'); return !m.hidden && /Monsters and pets that move/.test(m.innerText); }, null, { timeout: 15000 }).then(() => true, () => false), n('What\'s new opens on an old save')); if (D) await pg.screenshot({ path: `${D}/beasts-new-${size}.png` });
    }
    T.ok(!errs.length, n('no script errors ' + errs.slice(0, 2).join(' '))); await ctx.close();
  }));
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
