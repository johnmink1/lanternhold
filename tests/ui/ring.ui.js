// node tests/ui/ring.ui.js [shots-dir]
// v185 Ember Ring overhaul, against the real server code: the refund notice, scouting with real odds, changing an outfit
// (buy, wear, swap, upgrade, take off), teammates by class with a borrowed look, orders, forging, saved outfits, a team
// battle, a duel, an NPC team, a Gauntlet run and its board. Nothing may overflow, throw or name the old kit.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib'), W = require('./ringworld');
const T = suite('ember ring'), eq = (a, b, m) => T.ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ': got ' + JSON.stringify(a))), shots = process.argv[2];
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'necro', 'Test', 'tide'); s.grand = { ring: 1, boss: 1 }; s.floor = 20; s.maxFloor = s.maxFloorEver = 20; return s; };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    const tag = size + ': ';
    W.reset({ ll: 900, k: '3.2.0.0.0', ck: { nlost1: '2.0.0' }, fe: 200, bp: ['grave.0', 'wind.3', 'dawnbell'], tl: [{ id: 'greaves', c: 'tank', n: 'Greaves' }, { id: 'you' }, { id: 'nold', c: 'healer', n: 'Mirela' }] });
    const { ctx, pg, errs } = await boot(br, url, size, mk, { api: W.api, ls: { 'lanternhold.session.v1': W.session } });
    await pg.waitForTimeout(1200); await clear(pg);
    const click = async s => { await pg.waitForSelector(s, { timeout: 5000, state: 'attached' }); await pg.evaluate(s => document.querySelector(s).click(), s); await pg.waitForTimeout(250); };
    const text = () => pg.evaluate(() => document.getElementById('ringbox').innerText);
    const fits = async n => { const o = await pg.evaluate(() => { const b = document.getElementById('ringbox'), r = b.getBoundingClientRect(), bad = [...b.querySelectorAll('*')].filter(x => { const q = x.getBoundingClientRect(); return q.width && (q.right > r.right + 1 || q.left < r.left - 1); }).slice(0, 3).map(x => x.className || x.tagName); return bad; }); T.ok(!o.length, tag + n + ' fits its width ' + o.join()); };
    const shot = async n => { await fits(n); if (shots) { await pg.evaluate(() => { let e = document.getElementById('ringbox'); while (e && e !== document.body) { e.style.overflow = 'visible'; e.style.maxHeight = 'none'; e.style.height = 'auto'; e = e.parentElement; } }); await (await pg.$('#ringbox')).screenshot({ path: `${shots}/${n}-${size}.png` }); } };
    await click('[data-tab="ring"]'); await pg.waitForSelector('.rgtabs');
    // refund: 3 ranks (60+90+120) + 2 (60+90) hero, 2 (40+60) companion = 520
    T.ok(/paid back:\s*520 Laurels/.test(await text()), tag + 'the refund is shown once'); eq(+W.row('u1').ll.N, 1420, tag + 'and paid');
    await click('[data-rrfd]'); T.ok(!/paid back/.test(await text()), tag + 'and can be closed');
    await shot('fight-team');
    eq(await pg.$$eval('[data-rscout^="team:"]', l => l.length), 4, tag + 'four teams to scout');
    await click('[data-rscout="team:' + W.pid('e') + '"]'); await pg.waitForFunction(() => /you win about/.test(document.getElementById('ringbox').innerText));
    T.ok(/Tough fight/.test(await text()) && /4 Thornguard/.test(await text()), tag + 'a forged team reads as a tough fight, with its gear'); await shot('scout');
    // the Armory from the scout screen
    await click('[data-rwho="0"]'); T.ok(/Dressing for Tobias/.test(await text()), tag + 'the Armory remembers the foe');
    await click('[data-rslot="1"]'); await click('[data-rbuy="stone"]'); let me = JSON.parse((await W.handle('u1', 'POST', '/kit', '{"a":"line","tm":0}')).body), row = () => ({ tm: JSON.parse(W.row('u1').tm.S), gi: JSON.parse(W.row('u1').gi.S), ll: +W.row('u1').ll.N, fe: +W.row('u1').fe.N });
    T.ok(row().tm[0].g[1] === 5 && row().ll === 1300, tag + 'bought and worn in one tap'); await shot('armory-slot');
    await click('[data-rup="5"]'); eq(row().gi.find(g => g[0] === 5)[3], 1, tag + 'upgraded');
    await click('[data-rwear="2"]'); T.ok(row().tm[0].g[1] === 2 && row().tm[1].g[1] === 5, tag + 'wearing a teammate’s piece swaps the two');
    await click('[data-roff]'); eq(row().tm[0].g[1], 0, tag + 'taken off');
    await pg.selectOption('[data-rset="c"]', 'paladin'); await pg.waitForTimeout(300); eq(row().tm[0].c, 'paladin', tag + 'teammates change class freely');
    await pg.selectOption('[data-rset="o"]', 'guard'); await pg.waitForTimeout(300); eq(row().tm[0].o, 'guard', tag + 'and take orders');
    await click('[data-rmove]'); eq(row().tm.map(e => e.you ? 'you' : e.c).join(), 'healer,you,paladin', tag + 'and move'); await click('[data-rslot="1"]'); await shot('armory');
    await click('details[data-k="saved"] summary'); await click('[data-rsave="0"]'); eq(JSON.parse(W.row('u1').ou.S)[0].tm.length, 3, tag + 'outfit saved');
    T.ok(await pg.evaluate(() => document.querySelector('details[data-k="saved"]').open), tag + 'an open fold stays open'); 
    // the Forge
    await click('[data-rv="forge"]'); await shot('forge'); await click('[data-rforge="grave.0"]'); eq(row().fe, 140, tag + 'forged for 60 iron'); T.ok(/You own 1/.test(await text()), tag + 'and counted');
    await click('details[data-k="spare"] summary'); await click('[data-rscrap="5"], [data-rscrap="6"]'); T.ok(row().fe > 140, tag + 'spare gear breaks down into iron');
    await click('[data-rv="skills"]'); await shot('skills'); T.ok(!/Strong against|Weak against/.test(await text()), tag + 'no class circle any more');
    for (const v of ['team', 'duel', 'climb']) { await click('[data-rv="top"]'); await click('[data-rtop="' + v + '"]'); await shot('top-' + v); }
    T.ok(/Wrenna/.test(await text()) && /Stage 9/.test(await text()), tag + 'the Gauntlet board shows who climbed highest');
    // fights: strong gear, so results are known
    const fams = ['bulwark', 'blood', 'grave'], gi = []; for (let f = 0; f < 3; f++) for (let s = 0; s < 4; s++) gi.push([gi.length + 1, fams[f], s, 5, 1]);
    Object.assign(W.row('u1'), W.av({ gi, tm: [{ c: 'tank', g: [1, 2, 3, 4], o: 'std' }, { you: 1, g: [5, 6, 7, 8], o: 'std' }, { c: 'healer', g: [9, 10, 11, 12], o: 'std' }] }));
    const fight = async (sub, sel) => { await click('[data-rv="fight"]'); await click('[data-rsub="' + sub + '"]'); await pg.waitForTimeout(300); await click(sel); await pg.waitForFunction(() => /you win about/.test(document.getElementById('ringbox').innerText)); await click('[data-rfight]'); await pg.waitForSelector('#tm-skip, #rd-skip'); await pg.waitForTimeout(700); if (shots && sub === 'climb') await pg.screenshot({ path: `${shots}/battle-${size}.png` }); return end(); };
    const end = async () => { await click('#tm-skip, #rd-skip'); await pg.waitForTimeout(300); const t = await pg.evaluate(() => document.getElementById('modalbody').innerText); if (shots) await pg.screenshot({ path: `${shots}/result-${size}.png` }); return t; };
    await click('[data-rv="fight"]'); await click('[data-rsub="npc"]'); await shot('fight-npc'); eq(await pg.$$eval('[data-rscout^="npc:"]', l => l.length), 6, tag + 'five NPC teams and a champion');
    let t = await fight('team', '[data-rscout^="team:"]'); T.ok(/team rating/.test(t) && /Ring iron/.test(t) && /You\s+Them/.test(t), tag + 'a team battle ends with rewards and what each side did'); await click('#tm-skip');
    t = await fight('duel', '[data-rscout^="duel:"]'); T.ok(/rating/.test(t) && /Laurels/.test(t), tag + 'a duel too'); await click('#rd-skip');
    t = await fight('npc', '[data-rscout="npc:d0"]'); T.ok(!/rating/.test(t), tag + 'NPC teams move no rating'); await click('#tm-skip');
    await click('[data-rsub="climb"]'); await shot('fight-gauntlet');
    t = await fight('climb', '[data-rscout^="climb:"]'); T.ok(/Gauntlet, stage 1/.test(t), tag + 'the climb starts at stage 1');
    let n = 1; while (/Victory/i.test(t) && n < 40) { n++; T.ok(new RegExp('On to stage ' + n, 'i').test(t), tag + 'on to stage ' + n); await click('#tm-skip'); await pg.waitForSelector('[data-rfight]:not([disabled])'); await click('[data-rfight]'); await pg.waitForSelector('#tm-skip'); t = await end(); }
    T.ok(n >= 3 && /climb ends at stage/.test(t), tag + 'and ends at the first loss (stage ' + n + ')'); await click('#tm-skip'); await pg.waitForTimeout(500);
    T.ok(new RegExp('Stage ' + (n - 1)).test(await text()), tag + 'the best stage shows on the board'); await shot('gauntlet-after');
    T.ok(!/Ringwarden|Resolve|Edge\b|Mastery/.test(await text()), tag + 'no old kit words left');
    eq(errs, [], tag + 'no page errors'); await ctx.close();
  }
  // a server from before the overhaul: a short note, no errors
  const old = async (r, u) => /\/arena/.test(u) ? r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ me: { id: 'x', c: 'necro', r: 1000, tr: 1000, k: [0, 0, 0, 0, 0], s: {}, dw: 0, dl: 0 }, foes: [], top: [] }) }).then(() => 1) : undefined;
  const { pg, errs } = await boot(br, url, 'phone', mk, { api: old, ls: { 'lanternhold.session.v1': W.session } }); await pg.waitForTimeout(1200); await clear(pg);
  await pg.evaluate(() => document.querySelector('[data-tab="ring"]').click()); await pg.waitForTimeout(800);
  T.ok(/being rebuilt/.test(await pg.evaluate(() => document.getElementById('ringbox').innerText)), 'an older server: says it opens again soon'); eq(errs, [], 'and throws nothing');
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
