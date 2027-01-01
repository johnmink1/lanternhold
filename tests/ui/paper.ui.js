// node tests/ui/paper.ui.js   (SHOTS=dir to save screenshots)
// v207 the parchment page: paper.css is up to date with style.css, panels are parchment and their buttons and scenes are not,
// the frames leave the header's buttons free to tap, and no main screen has text that is hard to read (contrast.js).
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const scan = require('./contrast'), fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const T = suite('the parchment page');
const mk = L => { const s = L.newState(); s.kindling = 22; L.startGame(s, 'multi', 'mage', 'Wren', 'tide'); s.hxp = 3e9; s.levels.you = 700; s.maxFloor = s.maxFloorEver = 184; s.floor = 32; s.autoAdvance = false; s.gold = 4e9; s.dust = 5200; s.embers = 640;
  const by = {}; L.MEMBERS.forEach(m => { if (!m.uniq && !by[m.cls]) by[m.cls] = m.id; }); ['tank', 'healer', 'rogue', 'necro'].forEach((c, i) => { if (!s.unlocked.includes(by[c])) s.unlocked.push(by[c]); s.levels[by[c]] = 700; L.seat(s, by[c], i + 1); });
  for (let i = 0; i < 24; i++) s.bag.push(L.rollGear(s, 120)); return s; };
(async () => {
  const css = path.join(__dirname, '../../lanternhold/paper.css'), strip = s => s.replace(/^\/\* lh-build \w+ \*\/\n/, ''), was = fs.readFileSync(css, 'utf8');
  execSync('python3 -B ' + path.join(__dirname, '../../lanternhold/paper.py')); const now = fs.readFileSync(css, 'utf8'); fs.writeFileSync(css, was); T.ok(strip(was) === strip(now), 'paper.css is made from this style.css (python3 lanternhold/paper.py)');
  const { srv, url } = await serve(), br = await chromium.launch();
  await Promise.all(['desktop', 'phone', 'desktop dark', 'phone dark'].map(async size => {
    const dark = / dark/.test(size), { ctx, pg, errs } = await boot(br, url, size.split(' ')[0], mk, { ls: dark ? { lh_dark: 'on' } : {} }); pg.setDefaultTimeout(5000); await pg.waitForTimeout(800); await clear(pg);
    const bad = [], miss = []; let seen = 0;
    const at = async (n, f) => { try { await f(); await pg.waitForTimeout(500); seen++; for (const x of await pg.evaluate(scan)) bad.push(`${n}: "${x.t}" ${x.c} (${x.k})`); if (process.env.SHOTS) await pg.screenshot({ path: `${process.env.SHOTS}/paper-${n}-${size.replace(' ', '-')}.png` }); } catch (e) { miss.push(n + ': ' + e.message.split('\n')[0]); } };
    const tab = t => pg.click('.tabs [data-tab=' + t + ']'), town = async t => { await clear(pg); await pg.click('.tabs [data-town]'); await pg.waitForTimeout(150); if (t) await pg.click('[data-tsign=' + t + ']'); };
    const menu = async q => { await clear(pg); await pg.click('#btn-menu'); await pg.waitForTimeout(150); if (q) await pg.click(q); };
    const place = async t => { await town(); await pg.locator('.tplace', { hasText: t }).first().click(); };
    const sch = await pg.evaluate(() => { const g = q => { const e = document.querySelector(q); return e && getComputedStyle(e).colorScheme; }; return [g('.panel'), g('.foe'), g('#abilities'), g('#modal .sheet'), g('.top'), g('.arena'), g('#abilities .skill'), g('.panel .btn.ghost')].join(); });
    T.ok(sch === (dark ? 'dark,dark,dark,dark,dark,dark,dark,dark' : 'light,light,light,light,dark,dark,dark,dark'), `${size}: panels are ${dark ? 'dark' : 'parchment'}, buttons and the fight stay dark (${sch})`);
    const hit = await pg.evaluate(() => ['#prev', '#next', '#btn-map'].filter(q => { const e = document.querySelector(q), r = e.getBoundingClientRect(); return [r.top + 3, r.bottom - 3].some(y => !e.contains(document.elementFromPoint(r.left + r.width / 2, y))); })); T.ok(!hit.length, `${size}: the frame covers no header button (${hit})`);
    await at('fight', async () => {}); await at('party', () => tab('party')); await at('camp', () => pg.click('#tab-party [data-pv=camp]'));
    await pg.waitForFunction(() => [...document.querySelectorAll('.cbseg')].some(x => x.offsetWidth), null, { timeout: 15000 });
    const seg = await pg.evaluate(() => { const g = [...document.querySelectorAll('.cbseg')].find(x => x.offsetWidth), b = [...g.children].map(x => x.getBoundingClientRect()), f = g.getBoundingClientRect();
      return { n: b.length, w: [...g.children].every(x => { const c = getComputedStyle(x); return c.borderTopWidth === '1px' && c.borderLeftWidth === '1px' && c.borderRightWidth === '0px'; }), edge: b.filter(r => r.right < f.right - 2 && !b.some(o => o !== r && Math.abs(o.top - r.top) < 2 && Math.abs(o.left - r.right) < 1.5)).length }; });
    T.ok(seg.n > 3 && seg.w && !seg.edge, `${size}: the lines between the camp buttons meet (${JSON.stringify(seg)})`);
    await at('gear', () => tab('gear')); await at('pack', () => pg.click('#tab-gear .subseg [data-v=pack]')); await at('item', () => pg.locator('#invgrid [data-item]').first().click()); await clear(pg);
    await at('skills', () => tab('rekindle')); await at('web', () => pg.click('#tab-rekindle .subseg button:nth-child(2)')); await at('rekindle', () => pg.click('#tab-rekindle .subseg button:nth-child(3)'));
    await at('town', () => town()); for (const t of ['dash', 'market', 'guild', 'ring', 'codex']) await at(t, () => town(t));
    for (const c of await pg.$$eval('#codexseg [data-cx]', l => l.map(x => x.dataset.cx))) await at('codex-' + c, () => pg.click('#codexseg [data-cx=' + c + ']'));
    await at('board', async () => { await clear(pg); await pg.click('#btn-todo'); }); await clear(pg); await at('menu', () => menu()); await pg.click('#btn-menu');
    await at('settings', () => menu('#btn-settings')); await at('guide', () => menu('#btn-guide')); await at('bell', async () => { await menu('#btn-notes'); await pg.waitForTimeout(1500); }); await clear(pg);
    await at('map', () => pg.evaluate(() => document.getElementById('btn-map').click())); await clear(pg);
    for (const p of ['Store', 'Enchanter', 'Hatchery', 'Fishing', 'Kitchen', 'Hold works']) await at('at-' + p.split(' ')[0], () => place(p));
    T.ok(!miss.length, `${size}: ${seen} screens opened (${miss.slice(0, 3).join('; ')})`);
    const u = [...new Set(bad)]; T.ok(!u.length, `${size}: no hard-to-read text (${u.length}: ${u.slice(0, process.env.ALL ? 99 : 6).join('; ')})`);
    await clear(pg); await menu('#btn-settings'); const flip = () => pg.evaluate(() => { document.getElementById('s-dark').click(); return [document.documentElement.classList.contains('dark') ? 'on' : 'off', localStorage.getItem('lh_dark'), getComputedStyle(document.querySelector('.panel')).colorScheme].join(); });
    const f1 = await flip(), f2 = await flip(), want = ['on,on,dark', 'off,off,light']; T.ok((dark ? [f2, f1] : [f1, f2]).join() === want.join(), `${size}: the Settings switch turns dark mode on and off at once (${f1} ${f2})`); await clear(pg);
    const over = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth); T.ok(over <= 0, `${size}: nothing runs off the side (${over}px)`);
    T.ok(!errs.length, `${size}: no script errors ${errs.slice(0, 2).join(' ')}`); await ctx.close();
  }));
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
