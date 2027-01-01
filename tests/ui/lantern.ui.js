// node tests/ui/lantern.ui.js   (SHOTS=dir to save screenshots)
// v178 lantern look (John, 24 Dec 2026: "less cluttered and easier to follow and navigate", "more themed with the game").
// Checks on desktop and iPhone 13: the Menu holds the old top row, the Notice Board lists what waits and its number matches,
// phones show one page at a time with the fight strip, party rows fold, Town holds the Hold and the signs, the pack leads
// with its items, long lists fold, tutorial steps find their targets, and nothing runs off the side.
// Before v178 (same kind of save): 67 buttons on the desktop screen; on a phone the party list started 1,309 px down and
// the first pack item 1,751 px down.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('lantern look');
const mk = L => { const s = L.newState(); s.kindling = 22; L.startGame(s, 'multi', 'mage', 'Testa', 'tide'); s.hxp = 3e9; s.levels.you = 700; s.maxFloor = s.maxFloorEver = 184; s.floor = 120; s.gold = 4e9; s.dust = 5200; s.embers = 640;
  const by = {}; L.MEMBERS.forEach(m => { if (!m.uniq && !by[m.cls]) by[m.cls] = m.id; }); ['tank', 'healer', 'rogue', 'necro'].forEach((c, i) => { if (!s.unlocked.includes(by[c])) s.unlocked.push(by[c]); s.levels[by[c]] = 700; L.seat(s, by[c], i + 1); });
  for (let i = 0; i < 24; i++) s.bag.push(L.rollGear(s, 120)); return s; };
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  await Promise.all(['desktop', 'phone'].map(async size => {
    const phone = size === 'phone', { ctx, pg, errs } = await boot(br, url, size, mk); pg.setDefaultTimeout(4000); await pg.waitForTimeout(1500); await clear(pg);
    const w = t => pg.waitForTimeout(t), ck = async (q, t = 300) => { await pg.click(q); await w(t); };
    const see = q => pg.locator(q).first().isVisible();
    const shot = async n => { if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/lantern-' + n + '-' + size + '.png' }); };
    const fits = async n => { const o = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth); T.ok(o <= 0, `${size}: ${n} fits the screen (${o}px over)`); };
    const top = q => pg.evaluate(q => { const e = [...document.querySelectorAll(q)].find(x => x.offsetParent); return e ? Math.round(e.getBoundingClientRect().top + scrollY) : 1e5; }, q);
    // one screen, fewer buttons
    const n = await pg.evaluate(() => [...document.querySelectorAll('button,a,select,input')].filter(e => e.offsetParent && getComputedStyle(e).visibility !== 'hidden').length);
    T.ok(n < 45, `${size}: the main screen has ${n} buttons (desktop had 67)`); await shot('fight'); await fits('the fight');
    if (phone) { T.ok(await see('#arena') && !(await see('.panel')), 'phone: the fight is its own page'); T.ok(await top('#abilities') < 560, `phone: abilities start at ${await top('#abilities')}px (was 818)`); }
    // Menu
    T.ok(!(await see('#btn-settings')), `${size}: Settings is not on the top bar`);
    await ck('#btn-menu'); T.ok(await see('#btn-settings') && await see('#btn-guide') && await see('#btn-notes') && await see('#btn-music'), `${size}: Menu holds Settings, Guide, Notifications and Music`);
    const cut = await pg.evaluate(() => { const b = document.getElementById('menubox').getBoundingClientRect(); return b.left < 0 || b.right > innerWidth; }); T.ok(!cut, `${size}: Menu fits`);
    // John, 1 Jan 2027: the Music button lost its word while music played, and Notifications was cut short beside its 9+
    const words = await pg.evaluate(() => { const was = document.getElementById('btn-music').className, d = document.getElementById('notedot'), dt = d.textContent, dh = d.hidden, bad = []; document.getElementById('btn-music').classList.add('on'); d.hidden = false; d.textContent = '9+';
      const c = document.createElement('canvas').getContext('2d'); let n = 0;
      for (const b of document.querySelectorAll('#menubox .iconbtn')) { if (!b.offsetParent) continue; n++; const a = getComputedStyle(b, '::after'), t = b.dataset.l; c.font = a.fontWeight + ' ' + a.fontSize + ' ' + a.fontFamily;
        if (a.content !== JSON.stringify(t)) bad.push(t + ' has no word'); else if (parseFloat(a.width) < c.measureText(t).width - 1) bad.push(t + ' is cut (' + a.width + ' of ' + Math.round(c.measureText(t).width) + ')'); }
      window.__undo = () => { document.getElementById('btn-music').className = was; d.textContent = dt; d.hidden = dh; }; return { n, bad }; });
    await shot('menu'); await pg.evaluate(() => window.__undo()); T.ok(words.n >= 5 && !words.bad.length, `${size}: every Menu button shows its whole word, with music on and 9+ waiting (${words.n} buttons; ${words.bad.join(', ') || 'all fine'})`);
    await ck('#btn-settings'); T.ok(await see('#s-close') && !(await see('#menubox')), `${size}: picking Settings closes the Menu`);
    const st = await pg.evaluate(() => [...document.querySelectorAll('#modal details.fold')].map(d => d.open)); T.ok(st.length >= 4 && st.every(o => !o), `${size}: settings are folded (${st.length} groups)`); await ck('#s-close');
    // Notice Board
    const badge = +(await pg.textContent('#todoct')) || 0; await ck('#btn-todo');
    const nb = await pg.evaluate(() => [...document.querySelectorAll('#modal .notice b')].map(b => b.textContent));
    T.ok(nb.some(t => /stat point/.test(t)) && nb.some(t => /Quests/.test(t)) && badge > 0 && badge <= nb.length, `${size}: Notice Board (${badge} waiting: ${nb.join(', ')})`); await shot('board');
    // Mute (Kyvia, 24 Dec 2026): a muted note stays on the board but leaves the red number, also after a reload; it can be undone
    const ct = async () => +(await pg.textContent('#todoct')) || 0, mt = () => pg.locator('#modal .notice', { hasText: 'Kindling' }).locator('.tmute').click();
    await mt(); await w(200); T.ok(await ct() === badge - 1 && await see('#modal .notice.muted'), `${size}: Mute on Kindling takes it off the number (${badge} to ${await ct()})`); await shot('mute');
    await pg.evaluate(() => window.LHDebug.save()); await pg.reload(); await w(2500); await clear(pg); T.ok(await ct() === badge - 1, `${size}: still muted after a reload (${await ct()})`);
    await ck('#btn-todo'); await mt(); await w(200); T.ok(await ct() === badge, `${size}: counting it again brings the number back (${await ct()})`);
    while (await pg.locator('#modal .notice:not(.muted) .tmute').count()) { await pg.locator('#modal .notice:not(.muted) .tmute').first().click(); await w(100); } T.ok(!(await see('#todoct')), `${size}: with every note muted the red number is gone`);
    await pg.evaluate(() => { window.LHDebug.S.todoMute = {}; });
    await pg.locator('#modal .notice', { hasText: 'stat point' }).click(); await w(300); T.ok(await see('#tab-rekindle'), `${size}: the stat point note opens Skills`);
    // Party
    await ck('.tabs [data-tab=party]', 500); await fits('Party'); const pt = await top('#seats .seat');
    if (phone) { T.ok(!(await see('#arena')) && await see('#fstrip'), 'phone: Party is its own page with the fight strip'); T.ok(pt < 250, `phone: party list starts at ${pt}px (was 1,309)`); }
    const hs = await pg.evaluate(() => [...document.querySelectorAll('#seats .seat:not(.empty)')].map(e => e.offsetHeight)); T.ok(hs.length === 5 && Math.max(...hs) < 80, `${size}: heroes are one line each (${hs.join(', ')}px)`);
    await ck('#seats .seat .sopen'); T.ok(await pg.evaluate(() => { const a = [...document.querySelectorAll('#seats .seat')]; return a[0].classList.contains('open') && !a[1].classList.contains('open'); }), `${size}: the arrow opens one hero`);
    T.ok(!(await see('#f-recruit')), `${size}: party tools are tucked away`); await ck('#ptools'); T.ok(await see('#f-recruit'), `${size}: Tools shows them`); await ck('#ptools');
    await ck('#tab-party [data-pv=camp]'); T.ok(await see('#tab-camp') && await see('#campbar2 .cbseg'), `${size}: the camp is inside Party`); await fits('Camp');
    // Gear
    await ck('.tabs [data-tab=gear]'); await ck('#tab-gear .subseg [data-v=pack]'); const it = await top('#invgrid [data-item]');
    if (phone) T.ok(it < 420, `phone: first pack item at ${it}px (was 1,751)`);
    T.ok(!(await see('[data-invs=sort]')), `${size}: filters are folded`); await ck('[data-gfold=f]'); T.ok(await see('[data-invs=sort]'), `${size}: Filter opens them`); await fits('Pack'); await ck('[data-gfold=f]');
    // Town
    await ck('.tabs [data-town]', 600); const tw = await pg.evaluate(() => ({ p: document.querySelectorAll('#townbox .tplace').length, s: document.querySelectorAll('#townbox .tsign').length })); T.ok(tw.p >= 6 && tw.s === 5, `${size}: Town has ${tw.p} places and ${tw.s} signs`); await shot('town'); await fits('Town');
    for (const t of ['dash', 'market', 'guild', 'ring', 'codex']) { await ck('[data-tsign=' + t + ']', 400); const body = await pg.evaluate(t => { const e = document.getElementById('tab-' + t); return !e.hidden && e.textContent.trim().length > 20; }, t); T.ok(body && await see('#townback'), `${size}: the ${t} sign opens a filled page with a way back`); await fits(t); await ck('#townback'); }
    await ck('[data-tsign=codex]'); await ck('#codexseg [data-cx=journal]'); const jr = await pg.evaluate(() => { const d = [...document.querySelectorAll('#journal details.fold')]; return { n: d.length, open: d.filter(x => x.open).length }; }); T.ok(jr.n > 2 && jr.open <= 1, `${size}: Journal is folded (${jr.n} parts, ${jr.open} open)`);
    if (phone) { await ck('#fstrip'); T.ok(await see('#arena'), 'phone: the strip goes back to the fight'); }
    // Tutorial: every step that can show finds what it points at, on screen
    const steps = []; for (let i = 0; i < 14; i++) {
      await pg.evaluate(i => { const S = window.LHDebug.S, m = document.getElementById('modal'); if (!m.hidden) { delete m.dataset.lock; m.hidden = true; } S.tut = { i, done: false }; }, i); await w(1600);
      const r = await pg.evaluate(() => { const c = document.getElementById('coach'), b = c.getBoundingClientRect(); return c.hidden ? null : b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight + 1 || 'step ' + (window.LHDebug.S.tut.i + 1) + ' at ' + [b.left, b.top, b.right, b.bottom].map(Math.round); }); if (r !== null) steps.push(r); await shot('tut' + i); }
    T.ok(steps.length >= 9 && steps.every(x => x === true), `${size}: tutorial steps show on screen (${steps.length} of 14 fit this save; off: ${steps.filter(x => x !== true).join('; ') || 'none'})`);
    await pg.evaluate(() => { window.LHDebug.S.tut.done = true; });
    T.ok(!errs.length, `${size}: no page errors (${errs.slice(0, 2).join('; ')})`); await ctx.close();
  }));
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
