// node tests/ui/seasonboards.ui.js [shots-dir]
// v211 season boards (John, 1 Jan 2027: "Build the full plan"): Codex > Leaderboard > Season before the lock, locked, and with
// Season 2 open; "opens soon" on an old server; the reward pop-up shows once; the admin sees the winners and gives the rewards.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('season boards');
const shots = process.argv[2], J = (r, b, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(b) }).then(() => 1);
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const SESS = { id: 'x.' + b64({ sub: 'u1', email: 'a@example.com', 'cognito:groups': '[admins]' }) + '.x', exp: Date.now() + 36e5, refresh: 'r', email: 'a@example.com' };
const nm = ['Promiethius', 'Kyvia', 'BobSixtyFour', 'Test', 'Wren'], cl = ['tank', 'rogue', 'healer', 'mage', 'necro'], row = (k, f) => nm.map((name, i) => ({ name, cls: cl[i], ...f(Math.round(k / (i + 1)), i) }));
const B1 = { run: row(390, (v, i) => ({ v, np: [2, 2, 1, 0, 0][i] })), boss: row(237985, v => ({ v })), em: row(67707, v => ({ v })), wb: row(9.9e12, v => ({ v })), cls: Object.fromEntries(cl.map((c, i) => [c, { name: nm[i], cls: c, v: 900 - i }])), hc: [{ name: 'Grimm', cls: 'tank', v: 61, np: 0 }] };
const B2 = { run: row(40, v => ({ v })), boss: row(900, v => ({ v })), em: [], wb: row(10, v => ({ v })), hc: [] };
const one = x => ({ end: Date.UTC(2027, 0, 25, 5), locked: false, paid: false, ...B1, ...x }), two = { start: Date.UTC(2027, 1, 1, 5), end: Date.UTC(2027, 3, 26, 4), on: false };
const MK = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Test', 'covenant'); return s; };
const CASES = {
  live: [{ one: one(), two }, /Season 1 ends January 24/, 6], locked: [{ one: one({ locked: true }), two }, /Season 2 boards open February 1/, 6],
  second: [{ one: one({ locked: true, paid: true }), two: { ...two, on: true, ...B2 } }, /Runs to April 25. Everyone started at zero on February 1/, 11], old: [null, /open soon/, 0] };
async function view(br, url, size, k) {
  const [j, re, n] = CASES[k], api = (r, u) => (/\/season/.test(u) ? J(r, j || {}, j ? 200 : 404) : 0);
  const { ctx, pg, errs } = await boot(br, url, size, MK, { api }); await clear(pg);
  await pg.evaluate(() => { document.querySelector('[data-tab="codex"]').click(); document.querySelector('#codexseg [data-cx="board"]').click(); document.querySelector('#lbseg [data-lb="season"]').click(); });
  await pg.waitForFunction(() => /open soon|Season 1/.test(document.getElementById('boardtop').textContent), null, { timeout: 8000 }).catch(() => {});
  const r = await pg.evaluate(() => { const b = document.getElementById('boardtop'), seg = document.getElementById('lbseg'); const o = { t: b.textContent, n: b.querySelectorAll('.hofd').length, me: b.querySelectorAll('.hofd.me').length, wide: document.documentElement.scrollWidth - innerWidth, seg: seg.scrollWidth - seg.clientWidth };
    b.querySelectorAll('.hof').forEach(h => h.querySelectorAll('details').forEach((d, i) => d.open = i < 2)); b.scrollIntoView(); o.cut = [...b.querySelectorAll('.hofd[open] li em')].filter(e => e.offsetParent && e.getBoundingClientRect().right > b.getBoundingClientRect().right + 1).length; return o; });
  T.ok(re.test(r.t) && (k === 'second' ? r.n >= n : r.n === n), `${size} ${k}: ${r.n} boards, "${r.t.slice(0, 70)}"`);
  if (j) T.ok(r.me > 0 && /Riftfall 2, floor 390/.test(r.t), `${size} ${k}: own rows marked`);
  T.ok(r.wide <= 0 && r.seg <= 1 && !r.cut, `${size} ${k}: fits the screen (${r.wide}/${r.seg}/${r.cut})`);
  T.ok(!/\bLevel\b/.test(r.t) && !/NaN|undefined/.test(r.t), `${size} ${k}: wording`);
  if (shots && j) await pg.locator('#cx-board').screenshot({ path: `${shots}/season-${k}-${size}.png` });
  T.ok(!errs.length, `${size} ${k}: no page errors ${errs.join(' | ')}`); await ctx.close();
}
async function gift(br, url, size) {
  const sent = []; let paid = 0;
  const win = d => ({ end: 1, locked: true, paid, emblems: 14, boards: {}, drop: d ? [{ id: 'b'.repeat(16), name: 'Kyvia' }] : [], win: [{ id: 'a'.repeat(16), name: 'Promiethius', cls: 'tank', wins: ['boss:1', 'run:2', 'cls:tank'], items: ['t.first1', 'f.first1'], flags: [] }].concat(d ? [] : [{ id: 'b'.repeat(16), name: 'Kyvia', cls: 'rogue', wins: ['run:1', 'hc:1'], items: ['t.first1', 'f.first1'], flags: ['Taps are even'] }]) });
  const api = (r, u, b) => { const m = r.request().method();
    if (/\/admin\/season/.test(u)) { if (m === 'POST') { sent.push(JSON.parse(b)); paid = Date.now(); return J(r, { ok: true, n: 14, win: 1 }); } return m === 'GET' ? J(r, win(/drop=b/.test(u))) : 0; }
    if (/\/admin\/players/.test(u)) return J(r, { players: [{ id: 'a'.repeat(16), name: 'Promiethius', cls: 'tank', level: 9, floor: 9 }] });
    if (/\/profile(\?|$)/.test(u) && m === 'GET') return J(r, { bal: 5, own: ['f.plain', 't.first1', 'f.first1', 'e.first1'], pf: null, wl: '', wv: false }); };
  const { ctx, pg, errs } = await boot(br, url, size, MK, { api, ls: { [KEY]: SESS } });
  const seen = await pg.waitForFunction(() => /You won a Season 1 board/.test(document.getElementById('modal').textContent) && !document.getElementById('modal').hidden, null, { timeout: 20000 }).then(() => 1, () => 0);
  T.ok(seen, `${size}: the reward pop-up shows`);
  if (shots) await pg.screenshot({ path: `${shots}/season-gift-${size}.png` });
  if (seen) { await pg.click('#s1-w'); await pg.waitForSelector('[data-et="f"]', { timeout: 8000 }); await pg.click('[data-et="f"]');
    T.ok(await pg.evaluate(() => /First Incursion\s*Season 1/.test(document.querySelector('[data-cos="first1"]').textContent)), `${size}: the frame can be worn`); await pg.click('[data-cos="first1"]');
    if (shots) await pg.screenshot({ path: `${shots}/season-wear-${size}.png` }); }
  T.ok(await pg.evaluate(() => !!window.LHDebug.S.s1Gift), `${size}: shown once`);
  await clear(pg); await pg.evaluate(() => document.querySelector('[data-tab="admin"]').click());
  await pg.waitForSelector('.adm-season', { timeout: 8000 }); await pg.evaluate(() => document.querySelector('.adm-season').scrollIntoView());
  const t = await pg.evaluate(() => document.querySelector('.adm-season').textContent);
  T.ok(/On the Watch list: Taps are even/.test(t) && /Guardian slayers, 1st · Deepest run, 2nd/.test(t), `${size}: winners with flags`);
  if (shots) await pg.locator('.adm-season').screenshot({ path: `${shots}/season-admin-${size}.png` });
  await pg.evaluate(() => document.querySelectorAll('[data-sdrop]')[1].click()); await pg.waitForFunction(() => /Left out/.test(document.querySelector('.adm-season').textContent), null, { timeout: 5000 });
  await pg.evaluate(() => document.getElementById('adm-sgive').click()); await pg.click('#sg-yes');
  await pg.waitForFunction(() => /rewards given/.test((document.querySelector('.adm-season') || {}).textContent), null, { timeout: 8000 }).catch(() => {});
  T.ok(sent.length === 1 && sent[0].drop.join() === 'b'.repeat(16), `${size}: rewards sent once, with the dropped hero`);
  T.ok(!errs.length, `${size}: no page errors ${errs.join(' | ')}`); await ctx.close();
}
const KEY = (require('fs').readFileSync(require('path').join(__dirname, '../../lanternhold/ui.js'), 'utf8').match(/TOK_KEY = '([^']+)'/) || [])[1];
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  const jobs = []; for (const s of ['desktop', 'phone']) { for (const k in CASES) jobs.push(() => view(br, url, s, k)); jobs.push(() => gift(br, url, s)); }
  await Promise.all([0, 1, 2].map(async () => { while (jobs.length) await jobs.shift()().catch(e => T.ok(false, e.message.slice(0, 300))); }));
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
