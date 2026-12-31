// node tests/ui/petlist.ui.js   (SHOTS=dir to save screenshots)
// v203 (Kyvia, 30 Dec 2026: no way to sort pets, gear is messy to equip, "a visual mess of one long scroll"): the pet list
// filters and sorts, a row opens in place, Best gear wears in one tap, and Back returns to the same spot. Desktop, iPhone 13.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('pet list');
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Testa', 'unsworn'); s.levels.you = 60; s.hxp = 5e4; s.maxFloor = s.maxFloorEver = 251; s.floor = 51; s.autoAdvance = false; s.dust = 9e4;
  const now = Date.now(), K = L.PET_KINDS.map(k => k.id), R = L.PET_RAR.map(r => r.id), list = [], got = {};
  for (let i = 0; i < 24; i++) { const k = K[(i * 5) % 6], r = R[(i * 3 + (i > 11)) % 5], done = i % 3 === 0; list.push({ id: 'p' + i, k, r, name: L.petKind(k).pet, g: done ? 1e9 : 900 * (i % 7), x: done ? i * 9000 : 0, at: now }); if (done) got[k + '_' + r] = now; }
  list.push({ id: 'p90', k: 'frost', r: 'common', name: 'Icy', g: 0, at: now });
  const k = list[6].k;
  s.pets = { first: now, n: 99, got, walk: 'p9', list, eggs: [], nest: [{ id: 'e3', k: 'glow', r: 'epic', warm: now, done: now + 3e7 }], gear: ['collar', 'harness', 'charm'].flatMap((x, i) => [{ id: 'a' + i, k, s: x, r: 'epic', up: 0 }, { id: 'b' + i, k, s: x, r: 'common', up: 0 }, { id: 'c' + i, k: k === 'ember' ? 'stone' : 'ember', s: x, r: 'rare', up: 0 }]) };
  s.pets.list[0].w = { collar: 'a0' }; s.pets.list[0].k = k; return s; };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch(), D = process.env.SHOTS;
  await Promise.all(['desktop', 'phone'].map(async size => {
    const { ctx, pg, errs } = await boot(br, url, size, mk); await pg.waitForTimeout(1200); await clear(pg);
    await pg.evaluate(() => document.getElementById('petwalk').click()); await pg.waitForTimeout(700);
    const click = q => pg.evaluate(q => { const e = document.querySelector(q); if (!e) throw new Error('missing ' + q); e.click(); }, q);
    const rows = () => pg.evaluate(() => [...document.querySelectorAll('.petrow [data-petopen]')].map(e => e.dataset.petopen));
    const S = f => pg.evaluate(f);
    const a = await S(() => { const m = document.getElementById('modalbody'); return { tab: document.querySelector('.ewtabs .on').textContent, walk: document.querySelectorAll('.petcard.walking').length, open: document.querySelectorAll('.petrow .pbody').length, h: m.scrollHeight, wide: m.scrollWidth > m.clientWidth + 1, tools: Math.round(document.querySelector('.pettools').offsetHeight), small: Math.min(...[...document.querySelectorAll('.petkinds button,.pettools select,.pettools button')].map(e => e.offsetHeight)), bare: /\bLevel\b|NaN|undefined/.test(m.textContent) }; });
    T.ok(a.tab === 'Pets' && a.walk === 1 && !a.open && (await rows()).length === 24, `${size}: opens on Pets, one full card, 24 one-line pets (${JSON.stringify(a)})`);
    T.ok(a.h < 3500 && !a.wide && a.tools < 50 && a.small >= 36 && !a.bare, `${size}: short, fits, one line of tools (${a.h} px)`);
    if (D) await pg.screenshot({ path: `${D}/list-${size}.png` });
    // kinds and growing
    const k0 = await S(() => LHDebug.S.pets.list[5].k); await click(`[data-hxkind=${k0}]`);
    T.ok(await S(k => { const l = [...document.querySelectorAll('.petrow [data-petopen]')].map(e => LHDebug.S.pets.list.find(p => p.id === e.dataset.petopen)); return l.length > 1 && l.every(p => p.k === document.querySelector('.petkinds .on').dataset.hxkind); }), `${size}: a kind button shows only that kind`);
    await click('[data-hxkind=""]'); await click('[data-hxgrow]');
    T.ok(await S(() => { const l = [...document.querySelectorAll('.petrow [data-petopen]')].map(e => LHDebug.S.pets.list.find(p => p.id === e.dataset.petopen)); return l.length > 3 && l.every(p => p.k !== 'frost' && LHDebug.L.petGrowPct(p) < 1) && +document.querySelector('[data-hxgrow] small').textContent === l.length; }), `${size}: Not grown yet shows only growing pets`);
    await click('[data-hxgrow]');
    // sorts
    const sort = async v => { await pg.selectOption('#petsort', v); return pg.evaluate(() => [...document.querySelectorAll('.petrow [data-petopen]')].map(e => { const p = LHDebug.S.pets.list.find(x => x.id === e.dataset.petopen), L = LHDebug.L; return { lv: L.petLv(p), r: p.k === 'frost' ? -1 : L.petRarI(p.r), k: L.PET_KINDS.findIndex(x => x.id === p.k), n: +p.id.slice(1) }; })); };
    const mono = (l, f, d) => l.every((x, i) => !i || (f(x) - f(l[i - 1])) * d >= 0);
    T.ok(mono(await sort('hi'), x => x.lv, -1) && mono(await sort('rar'), x => x.r, -1) && mono(await sort('new'), x => x.n, -1) && mono((await sort('lo')).filter(x => x.k >= 0), x => x.lv, 1), `${size}: sorts by pet level, rarity and newest`);
    const kd = await sort('kind'); T.ok(mono(kd.filter(x => x.k >= 0), x => x.k, 1) && kd[kd.length - 1].k === -1, `${size}: sorts by kind, festival pets last`);
    await sort('hi'); T.ok(await S(() => localStorage.getItem('lh_petsort')) === 'hi', `${size}: the sort is remembered`);
    // open in place, a gear slot, back to the same spot
    const id = (await rows())[15]; await click(`[data-petopen="${id}"]`);
    T.ok((await rows())[15] === id && await S(() => document.querySelectorAll('.petrow .pbody').length) === 1, `${size}: a pet opens in place`);
    await pg.evaluate(id => document.querySelector(`[data-petopen="${id}"]`).scrollIntoView({ block: 'center' }), id); const y = await S(() => document.getElementById('modalbody').scrollTop);
    if (D) await pg.screenshot({ path: `${D}/open-${size}.png` });
    await click(`[data-petname="${id}"]`); const y1 = await S(() => document.getElementById('modalbody').scrollTop); await click('[data-hxname=back]'); const y2 = await S(() => document.getElementById('modalbody').scrollTop);
    T.ok(y > 100 && y1 === 0 && Math.abs(y2 - y) < 3, `${size}: Rename starts at the top, Back returns (${y}, ${y1}, ${y2})`);
    if (await S(() => !!document.querySelector('.petrow [data-pgopen]'))) { await click('.petrow [data-pgopen]'); const g1 = await S(() => document.getElementById('modalbody').scrollTop); await click('[data-pgback]'); const g2 = await S(() => document.getElementById('modalbody').scrollTop); T.ok(g1 === 0 && Math.abs(g2 - y) < 3, `${size}: a gear slot too (${g1}, ${g2})`); }
    await click(`[data-petname="${id}"]`); await S(() => { document.getElementById('hxname').value = 'Biscuit'; }); await click('[data-hxname^=r]');
    T.ok(await pg.evaluate(id => LHDebug.S.pets.list.find(p => p.id === id).name, id) === 'Biscuit' && await S(() => document.querySelector('.petrow.open').textContent.includes('Biscuit')), `${size}: renamed, still open`);
    // best gear: takes the Epic collar off another pet of the same kind
    await click('[data-petopen=p6]'); if (D) await S(() => document.querySelector('.petrow.open').scrollIntoView({ block: 'center' }));
    await click('[data-pgbest=p6]'); const w = await S(() => { const p = LHDebug.S.pets.list; return JSON.stringify([p[6].w, p[0].w, !document.querySelector('[data-pgbest=p6]'), !!document.querySelector('.hxmsg')]); });
    T.ok(w === '[{"collar":"a0","harness":"a1","charm":"a2"},{},true,true]', `${size}: Best gear wears all three in one tap (${w})`);
    if (D) await pg.screenshot({ path: `${D}/best-${size}.png` });
    // walk with it: it moves to the top
    await click('[data-petwalk=p6]'); T.ok(await S(() => LHDebug.S.pets.walk === 'p6' && document.getElementById('modalbody').scrollTop === 0 && !document.querySelector('[data-petopen=p6]') && !!document.querySelector('[data-petopen=p9]')), `${size}: Walk moves it to the top card`);
    // gear tab by kind
    await click('[data-hxtab=gear]'); const n0 = await S(() => document.querySelectorAll('.pgrow').length); await pg.evaluate(() => document.querySelector(`[data-hxkind=${LHDebug.S.pets.list[6].k}]`).click()); const n1 = await S(() => document.querySelectorAll('.pgrow').length);
    const nw = await S(() => LHDebug.S.pets.gear.length); T.ok(n0 >= 9 && n0 <= nw && n1 >= 6 && n1 < n0, `${size}: gear by kind (${n0}, ${n1})`); if (D) await pg.screenshot({ path: `${D}/gear-${size}.png` });
    // the 5 second refresh keeps the place
    await click('[data-hxtab=pets]'); await S(() => { document.getElementById('modalbody').scrollTop = 500; }); await pg.waitForTimeout(5400); T.ok(Math.abs(await S(() => document.getElementById('modalbody').scrollTop) - 500) < 3, `${size}: the refresh keeps your place`);
    T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close();
  }));
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
