/* lh-build 202701021631 */
/* The Daily Delve's window (v211): today's page, the run, and the day's table. The rules are in delve.js, which the server
   replays (infra/lambda/delve.js). ui.js hands over what this needs (LHDelveUI(env)) and calls strip(), open() and tick(). */
(function (root) {
  'use strict';
  const D = root.LHDelve; if (!D) return;
  root.LHDelveUI = env => {
    const { L, SP, RIG, BEAST, icon, esc, fmt, toast, flog, modal, closeModal, save, sfx, classTag, whoLink, helpQ, call, signedIn, canSign, HCS, calm } = env;
    const S = () => env.S, $ = id => document.getElementById(id), place = n => ['1st', '2nd', '3rd'][n - 1] || n + 'th', plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
    // srv: the last answer for today. off: server clock minus this device's. no: the server has no Delve yet. st: the run on screen.
    const V = { srv: null, at: 0, err: 0, no: 0, off: 0, job: null, st: null, sp: null, day: 0, drill: 0, m: '', busy: 0, msg: '', an: null, seen: 0 };
    const now = () => Date.now() + V.off, online = () => signedIn() && !V.no, mine = () => S().delve || {};
    // The day being played: today, or yesterday's run until an hour past midnight UTC if it was already begun.
    const runDay = () => { const t = D.dayOf(now()), v = mine(); return v.d === t - 1 && !v.over && v.m && now() < t * D.DAY + D.LATE ? t - 1 : t; };
    const mineOn = d => { const v = mine(); return v.d === d ? v : null; };
    const left = () => { const ms = (D.dayOf(now()) + 1) * D.DAY - now(), h = Math.floor(ms / 36e5); return h >= 1 ? plural(h, 'hour') : plural(Math.max(1, Math.ceil(ms / 6e4)), 'minute'); };
    const other = () => V.srv && V.srv.me && !!V.srv.me.hc !== !!HCS; // the account's other save (Normal or Hardcore) ran it

    // ---------- the server ----------
    async function load(force) {
      if (!signedIn()) { V.srv = null; return; }
      if (V.job) return V.job; if (!force && Date.now() - V.at < (V.err ? 3e4 : 6e4)) return;
      V.at = Date.now();
      return (V.job = call('GET', '/delve').then(j => { V.srv = j; V.err = V.no = 0; V.off = Math.abs(j.now - Date.now()) > 5000 ? j.now - Date.now() : 0; adopt(j.me); }, e => { if (e && e.status === 404) { V.no = 1; V.err = 0; V.srv = null; } else V.err = 1; }).then(() => { V.job = null; }));
    }
    // The run the server holds wins over this device's, so a second device carries on where the first stopped.
    function adopt(me) {
      if (!me || other()) return; const v = mine();
      if (v.d === me.d && (v.m || '').indexOf(me.m) === 0) { v.up = me.m.length; if (v.m.length > me.m.length) sync(); return; }
      if (v.d > me.d || V.busy) return; const sp = D.spec(me.d), s = D.replay(sp, me.m); if (!s) return;
      fresh(me.d); Object.assign(mine(), { m: me.m, up: me.m.length }); if (V.st && !V.drill && V.day === me.d) { V.st = s; V.m = me.m; } if (s.over) finish(me.d, sp, s, true); save();
    }
    const fresh = d => { const o = mine(); S().delve = { d, m: '', up: -1, won: o.won, best: o.best, last: o.last, paidDay: o.paidDay }; };
    let sending = null;
    function sync() {
      const v = mine(); if (!online() || sending || v.d == null || other() || v.up >= (v.m || '').length || v.stop) return sending || Promise.resolve(true);
      const d = v.d, m = v.m || '';
      return (sending = call('POST', '/delve', { v: D.VER, d, m }).then(j => {
        const c = mine(); if (c.d !== d) return true;
        if (j.ok) { c.up = m.length; V.srv = Object.assign(V.srv || {}, j.board || {}); V.err = 0; }
        else if (j.why === 'moves') { V.srv = Object.assign(V.srv || {}, { me: Object.assign({ d }, j.me) }); c.m = ''; c.up = -1; adopt(Object.assign({ d }, j.me)); } else { c.stop = 1; V.msg = j.why === 'version' ? 'The game has an update. Reload to send your score.' : j.why === 'late' ? 'That day is over, so this run is not on its board.' : ''; }
        save(); return j.ok;
      }, e => { if (e && e.status === 404) V.no = 1; else if (e && e.status === 403) { mine().stop = 1; V.msg = 'Your hero is not on the boards yet, so only you can see this score.'; } else V.err = 1; return V.no; }).then(ok => { sending = null; return ok; }));
    }
    function finish(d, sp, s, quiet) {
      const sc = D.score(sp, s), rooms = D.roomsDone(s), p = L.delveEnd(S(), d, rooms, sc); save(); if (!p) return;
      V.pay = p; flog('loot', 'Daily Delve: <b>' + fmt(sc) + '</b> points, ' + plural(rooms, 'room') + ' cleared'); if (!quiet) sync().then(() => load(true)).then(() => paint());
    }
    // Yesterday's business: a run left unfinished is paid for the rooms it cleared, and a finished one learns its place.
    let settling = 0;
    function tidy() {
      const s = S(), v = s.delve; if (!v || !s.hero) return;
      if (v.d != null && v.m && !v.over && runDay() !== v.d && !(V.st && !V.drill)) { const sp = D.spec(v.d), r = D.replay(sp, v.m); if (r) finish(v.d, sp, r, true); else v.over = 1; }
      const q = v.last; if (!Array.isArray(q) || settling || now() < (q[0] + 1) * D.DAY + D.LATE + 3e5) return;
      const done = srv => { const t = D.table(q[0], srv, { name: s.hero.name, v: q[1], r: q[2] }); if (!L.delvePlace(s, q[0], t.me)) return; save(); toast('lantern', 'Daily Delve: ' + place(t.me) + ' of ' + t.n, 'Your score was ' + fmt(q[1]) + '. Today’s Delve is open.', t.me <= 3 ? 'feat' : ''); };
      if (!online()) { done(null); return; }
      settling = 1; call('GET', '/delve?d=' + q[0]).then(j => { settling = 0; done(j); }, e => { settling = 0; if (e && e.status === 404) { V.no = 1; done(null); } });
    }
    let last = 0;
    function tick() { if (!S().hero || !L.canUse(S(), 'delve')) return; if (Date.now() - last < 2e4) return; last = Date.now(); const v = mine(); if (signedIn() && !V.no && Date.now() - V.at > 15 * 6e4) load(); if (v.m && !v.over && v.up < v.m.length) sync(); else if (v.over && v.up < (v.m || '').length) sync(); tidy(); }

    // ---------- pictures ----------
    const foeOf = (sp, n) => { const r = sp.rooms[n], b = L.BIOMES[sp.reg]; if (r.boss) return { n: b.boss, art: ['golem', 'wyrm', 'lich'][sp.reg % 3], hue: b.hue, big: 1 }; const c = L.ROSTERS[sp.reg][r.k]; return { n: c[1], art: c[2], hue: (c[6] == null ? b.hue : c[6]) + (c[5] ? '~~' + c[5] : ''), size: L.SIZE_X[c[4]] || 1 }; };
    function scene(cv, get) { // get() -> { sp, n, act, both } while the window shows this canvas
      const W = 340, H = 168, k = Math.min(3, (root.devicePixelRatio || 1) * 1.4), c = cv.getContext('2d'), t0 = performance.now(); cv.width = W * k; cv.height = H * k;
      const still = (n, hue, x, h, flip) => { const im = SP.render(n, 3, hue); if (!im || !im.height) return; const w = im.width / im.height * h; c.save(); c.translate(x, 158); if (flip) c.scale(-1, 1); c.imageSmoothingEnabled = false; c.drawImage(im, -w / 2, -h, w, h); c.restore(); };
      const draw = at => {
        if (!cv.isConnected || $('modal').hidden) return; requestAnimationFrame(draw); if (document.hidden) return; const g = get(); if (!g) return;
        const t = (at - t0) / 1000, up = env.rigUp(), late = t > 1.5, a = V.an, q = a ? (at - a.t0) / 1000 : 9, o = { t, calm: calm() ? 0.3 : 1 }; c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, W, H);
        const hx = g.both ? 92 : 170, acts = []; if (a && g.both) { if (a.mv) acts.push([a.mv, q - a.hit]); if (a.hurt && q > a.foe) acts.push(['hurt', q - a.foe]); }
        const fellH = g.both && a && a.fall && q > a.foe + 0.15;
        if (!(up && RIG.has(g.sp.cls) && RIG.draw(c, g.sp.cls, 0, hx, 158, 0.78, Object.assign({ acts, down: fellH, flash: a && a.hurt && q > a.foe && q < a.foe + 0.09 }, o))) && (!up || late)) still(g.sp.cls, 0, hx, 116);
        if (!g.both) return; const f = foeOf(g.sp, g.n), B = up && BEAST && BEAST.has(f.art) && BEAST.C[f.art], gr = B && (B.grid || [80, 150, 1]), aw = f.big ? 200 : 160, u = f.big ? 0.82 : 0.92 * f.size, fa = [];
        if (a) { if (a.struck && q > a.hit) fa.push([a.down ? 'fall' : 'hurt', q - a.hit]); if (a.bite && !a.down) fa.push([a.bite, q - a.foe]); }
        if (a && a.down && q > a.hit + 1) return;
        if (!(B && BEAST.draw(c, f.art, f.hue, 250 - (gr[0] - aw / 2) * u, 158, u / gr[2], Object.assign({ flip: 1, shadow: true, acts: fa, flash: a && a.struck && q > a.hit && q < a.hit + 0.08 }, o))) && (!up || late)) still(f.art, f.hue, 250, f.big ? 128 : 100 * f.size, true);
      };
      requestAnimationFrame(draw);
    }

    // ---------- today's page ----------
    const rowsHtml = (t, k) => '<ol class="lboard cupboard dvboard">' + t.rows.slice(0, k).map((p, i) => '<li class="' + (i < 3 ? 'top' + (i + 1) : '') + (p.me ? ' me' : '') + '"><span class="lbr">' + (i + 1) + '</span><span class="lbn"><b>' + (p.npc || p.me ? esc(p.name) : whoLink(p.name, p.cls, p.hc)) + '</b> ' + (p.npc ? '<small>Townsfolk</small>' : p.me ? '<small>You</small>' : '') + '</span><span class="dvr">' + (p.r === D.ROOMS ? 'All 8 rooms' : plural(p.r, 'room')) + '</span><span class="lbf"><b>' + fmt(p.v) + '</b></span></li>').join('') + '</ol>' + (t.me > k ? '<p class="note small">You are ' + place(t.me) + ' of ' + t.n + '.</p>' : '');
    const mySpot = d => { const v = mineOn(d); return v && v.over ? { name: S().hero.name, cls: S().hero.cls, v: v.at, r: v.r } : null; };
    const today = d => D.table(d, V.srv && V.srv.d === d ? V.srv : null, other() ? null : mySpot(d));
    const payText = p => '+' + fmt(p.gold) + ' gold and ' + fmt(p.dust) + ' Dust';
    const skills = sp => '<ul class="dvkit">' + D.HERO[sp.cls].sk.map((k, i) => '<li><b>' + k[0] + '</b><span>' + k[3] + '</span><small>Rests ' + D.rest(sp, { less: [0, 0, 0] }, i) + ' turns</small></li>').join('') + '</ul>';
    function lobby() {
      const d = runDay(), sp = D.spec(d), v = mineOn(d), oth = other(), t = today(d), won = mine().won || [0, 0, 0], full = L.delvePay(S(), D.ROOMS);
      const go = oth ? '<p class="dvdone">Your ' + (HCS ? 'Normal' : 'Hardcore') + ' hero ran today’s Delve. It is one run a day for each account.</p>' : v && v.over ? '<div class="dvdone"><b>' + fmt(v.at) + ' points</b><span>' + (v.r === D.ROOMS ? 'All eight rooms' : plural(v.r, 'room') + ' of ' + D.ROOMS) + (t.me ? ', ' + place(t.me) + ' of ' + t.n : '') + '</span><small>The next Delve opens in ' + left() + '.</small></div>' :
        '<button class="btn dvgo" data-dv="go">' + (v && v.m ? 'Carry on your run' : 'Begin today’s run') + '</button><p class="note small dvonce">One run a day. You can stop and carry on later. Closes in ' + left() + '.</p>';
      return '<div class="dvscene whoscene"><canvas aria-hidden="true"></canvas><div class="dvwho"><b>' + esc(sp.who) + '</b>' + classTag(sp.cls) + '</div></div>' +
        '<div class="dvtwist">' + icon('flare') + '<span><b>Today’s twist: ' + sp.tw.n + '</b><small>' + sp.tw.d + '</small></span></div>' + (V.msg ? '<p class="note">' + V.msg + '</p>' : '') + go +
        '<details class="fold"' + (v && v.over ? '' : ' open') + '><summary>' + esc(sp.who) + '’s skills<small>' + fmt(D.HERO[sp.cls].hp) + ' health, ' + D.HERO[sp.cls].atk + ' attack</small></summary>' + skills(sp) + '</details>' +
        '<h3 class="sub">Today’s table</h3>' + rowsHtml(t, 8) + (V.err ? '<p class="note small">Other players could not load right now.</p>' : V.no ? '<p class="note small">Other players’ scores open soon.</p>' : !signedIn() && canSign ? '<p class="note small">Sign in to put your score on the board.</p>' : '') +
        '<h3 class="sub">Rewards</h3><p class="note">Every room pays gold and Dust, whatever your place. All eight: <b>' + payText(full) + '</b>.' + (won.some(Boolean) ? ' Your days on top: ' + won.map((n, i) => n ? n + '× ' + place(i + 1) : '').filter(Boolean).join(', ') + '.' : '') + (mine().best ? ' Your best score: ' + fmt(mine().best) + '.' : '') + '</p>' +
        '<details class="fold"><summary>How it works</summary><ul class="dvhow"><li>Everyone gets the same hero, rooms, twist and finds. Your own hero level and gear don’t count.</li><li>You take turns with the foe, and you can see what it will do next. <b>Guard</b> before a heavy blow.</li><li>A skill rests after use. Guard makes skills rest faster.</li><li>Wounds stay between rooms. After each room you heal ' + D.REST + '% and pick one of three finds.</li><li>There is no luck: the same moves always end the same way.</li><li>A room is worth 100 points. Clear all eight for up to 200 more for health left, and 2 for every turn under 90.</li><li>Townsfolk play by the same rules and make room as real players join.</li></ul></details>' +
        '<button class="btn ghost dvdrill" data-dv="drill">Practice on yesterday’s Delve</button><p class="note small">Practice doesn’t score or pay.</p>';
    }

    // ---------- the run ----------
    const pips = (sp, s) => '<div class="dvpips" role="img" aria-label="Room ' + (s.n + 1) + ' of ' + D.ROOMS + '">' + sp.rooms.map((r, i) => '<i class="' + (i < D.roomsDone(s) ? 'done' : i === s.n ? 'on' : '') + (r.boss ? ' boss' : r.elite ? ' elite' : '') + '"></i>').join('') + '</div>';
    const bar = (v, m, sh, cls) => '<div class="dvbar ' + cls + '"><i style="width:' + Math.max(0, Math.min(100, v / m * 100)).toFixed(1) + '%"></i><span>' + fmt(Math.max(0, v)) + ' / ' + fmt(m) + (sh > 0 ? ' <em>+' + fmt(sh) + ' ward</em>' : '') + '</span></div>';
    const chips = l => l.filter(Boolean).map(x => '<em class="' + (x[1] || '') + '">' + x[0] + '</em>').join('');
    function bars(sp, s, h) {
      const f = s.foe, fo = foeOf(sp, s.n), r = sp.rooms[s.n];
      return '<div><b>' + esc(sp.who) + '</b>' + bar(h ? h.hp : s.hp, s.max, s.sh, 'you') + '<p>' + chips([s.pn > 0 && ['Poison ' + s.po + ' × ' + s.pn, 'bad'], s.un > 0 && ['+' + s.up + '% × ' + s.un, 'good'], s.mn > 0 && ['Skeletons × ' + s.mn, 'good'], s.bn > 0 && ['Block ' + s.bt + '%', 'good'], s.f.wind && !s.back && ['Second Wind', 'good']]) + '</p></div>' +
        '<div><b>' + esc(fo.n) + '</b>' + bar(h ? h.foe : f.hp, f.max, f.hp > 0 ? f.sh : 0, 'them') + '<p>' + chips([r.boss ? ['Guardian', 'rank'] : r.elite && ['Elite', 'rank'], f.dn > 0 && ['Burn ' + f.dot + ' × ' + f.dn, 'good'], f.fn > 0 && ['Poison ' + f.fg + ' × ' + f.fn, 'good'], f.mn > 0 && ['Marked +' + f.mk + '%', 'good'], f.wn > 0 && ['Weak −' + f.wk + '%', 'good'], f.ro > 0 && ['Hits +' + f.ro + '%', 'bad'], f.up && ['Rises once', 'bad'], f.hp > 0 && f.t > 11 && ['Losing patience', 'bad']]) + '</p></div>';
    }
    const INTENT_TEXT = { venom: '+ poison', ward: 'protects itself', mend: 'heals itself', roar: 'hits harder after', howl: 'slows your skills' };
    function nexts(sp, s) { const n = sp.tw.id === 'dark' ? 1 : D.SIGHT; return '<small>Its next ' + (n > 1 ? 'moves' : 'move') + '</small><ol>' + Array.from({ length: n }, (_, k) => { const id = D.intent(sp, s, k), v = D.blow(sp, s, k), e = D.INTENT[id]; return '<li class="' + id + (k ? '' : ' now') + (v >= s.hp + s.sh && !k ? ' dead' : '') + '">' + icon(e.i) + '<span><b>' + e.n + (v ? ' ' + fmt(v) : '') + '</b>' + (INTENT_TEXT[id] ? '<small>' + INTENT_TEXT[id] + '</small>' : '') + '</span></li>'; }).join('') + '</ol>'; }
    function buttons(sp, s) {
      const h = D.HERO[sp.cls], off = V.busy ? ' disabled' : '', guard = Math.min(95, D.GUARD + (s.f.bulwark || 0));
      const hit = m => { const c = D.copy(s), ev = []; c.foe.hp = c.foe.max = 1e9; c.foe.sh = 0; D.act(sp, c, m, ev); const e = ev.find(x => x.k === 'strike'); return e ? e.v : 0; }; // the real number, every find and twist counted
      return '<div class="dvacts"><button class="dva main" data-dm="a"' + off + '>' + icon('sword') + '<span><b>Strike</b><small>' + fmt(hit('a')) + ' damage</small></span></button><button class="dva main" data-dm="g"' + off + '>' + icon('shield') + '<span><b>Guard</b><small>Block ' + guard + '%, rest skills</small></span></button>' +
        h.sk.map((k, i) => { const cd = s.cd[i], v = k[2].d ? hit(String(i + 1)) : 0; return '<button class="dva' + (cd ? ' rest' : '') + '" data-dm="' + (i + 1) + '"' + (cd ? ' disabled' : off) + '><span><b>' + k[0] + (v && !cd ? ' <i>' + fmt(v) + '</i>' : '') + '</b><small>' + (cd ? 'Ready in ' + plural(cd, 'turn') : k[3]) + '</small></span></button>'; }).join('') + '</div>';
    }
    const picks = (sp, s) => '<h3 class="sub dvpick">Room ' + (s.n + 1) + ' cleared. Take one.</h3><div class="dvfinds">' + sp.offers[s.n].map((o, i) => { const f = D.FINDS[o.id]; return '<button class="dva find" data-dm="' + D.PICKS[i] + '">' + icon(f.i) + '<span><b>' + f.n + '</b><small>' + f.d(o.v, D.HERO[sp.cls].sk[o.sk][0]) + '</small></span></button>'; }).join('') + '</div>';
    function ending(sp, s) {
      const sc = D.score(sp, s), r = D.roomsDone(s), t = V.drill ? null : today(V.day), p = V.pay;
      return '<div class="dvend"><h3>' + (s.over === 2 ? 'The Delve is clear' : esc(sp.who) + ' falls in room ' + (s.n + 1)) + '</h3><b class="dvsc">' + fmt(sc) + '<small> points</small></b><p>' + (s.over === 2 ? 'All eight rooms in ' + s.turns + ' turns, with ' + Math.floor(s.hp * 100 / s.max) + '% health left.' : plural(r, 'room') + ' cleared in ' + plural(s.turns, 'turn') + '.') + '</p>' +
        (V.drill ? '<p class="note">That was practice.</p>' : (p ? '<p class="dvpay">' + payText(p) + '</p>' : '') + '<p>' + (t.me ? 'You are <b>' + place(t.me) + ' of ' + t.n + '</b> so far.' : '') + '</p>') + '<button class="btn" data-dv="back">' + (V.drill ? 'Back' : 'See the table') + '</button>' + (V.drill ? '<button class="btn ghost" data-dv="drill">Again</button>' : '') + '</div>';
    }
    function runHtml() {
      const sp = V.sp, s = V.st;
      return '<div class="dvtop">' + pips(sp, s) + '<span class="dvtw" data-tip="' + esc(sp.tw.d) + '"><b>' + sp.tw.n + '</b><small>' + sp.tw.d + '</small></span></div><div class="dvscene whoscene run"><canvas aria-hidden="true"></canvas><div class="dvfloat" aria-hidden="true"></div>' + (V.drill ? '<span class="dvtag">Practice</span>' : '') + '</div><div class="dvbars" id="dvbars"></div><p class="dvlog" id="dvlog" aria-live="polite">You can see what it will do next.</p><div class="dvnext" id="dvnext"></div><div id="dvact"></div>';
    }
    function panel(h) { // everything under the picture
      const sp = V.sp, s = V.st, b = $('dvbars'); if (!b) return; const p = document.querySelector('.dvpips'); if (p) p.outerHTML = pips(sp, s);
      b.innerHTML = bars(sp, s, h); const fight = !s.pick && !s.over; $('dvnext').hidden = !fight && !V.busy; if (fight && !h) $('dvnext').innerHTML = nexts(sp, s);
      const a = $('dvact'); if (h) { a.querySelectorAll('button').forEach(x => { x.disabled = true; }); return; } a.innerHTML = s.over ? ending(sp, s) : s.pick ? picks(sp, s) : buttons(sp, s);
      if (V.key) { const q = a.querySelector('[data-dm="' + V.key + '"]:not(:disabled)') || a.querySelector('button:not(:disabled)'); if (q) q.focus({ preventScroll: true }); }
    }
    const SAY = { strike: e => fmt(e.v) + ' damage', heal: e => 'Healed ' + fmt(e.v), guard: () => 'You guard', price: e => 'The skill cost ' + fmt(e.v) + ' health', bones: e => 'Skeletons hit for ' + fmt(e.v), burn: e => 'Burned for ' + fmt(e.v), rise: () => 'It gets back up', stun: () => 'It loses its move', hit: e => e.v ? 'It hits you for ' + fmt(e.v) + (e.x ? ', ' + fmt(e.x) + ' stopped' : '') : 'You take nothing', heavy: e => e.v ? 'A heavy blow for ' + fmt(e.v) + (e.x ? ', ' + fmt(e.x) + ' stopped' : '') : 'You take nothing', thorn: e => 'It takes ' + fmt(e.v) + ' back', poison: e => 'Poison takes ' + fmt(e.v), ward: () => 'It wards itself', mend: () => 'It heals', roar: () => 'It will hit harder', howl: () => 'Your skills rest longer', wind: () => 'Second Wind: you get back up', rest: e => 'You rest and heal ' + fmt(e.v) };
    const FOE_EV = { hit: 1, heavy: 1, ward: 1, mend: 1, stun: 1 };
    function pop(txt, side, cls) { const b = document.querySelector('.dvfloat'); if (!b) return; const e = document.createElement('b'); e.className = side + ' ' + (cls || ''); e.textContent = txt; e.style.marginLeft = (b.childElementCount % 3 - 1) * 16 + 'px'; b.appendChild(e); setTimeout(() => e.remove(), 900); }
    function move(m, key) {
      const sp = V.sp, s = V.st; if (V.busy || !s || s.over) return; if (!V.drill && !mineOn(V.day)) return;
      const h0 = { hp: s.hp, foe: s.foe.hp }, pick = s.pick, ev = []; if (!D.act(sp, s, m, ev)) return; V.m += m; V.key = key ? m : '';
      if (!V.drill) { mine().m = V.m; save(); if (s.pick || s.over) sync(); }
      if (pick) { V.an = null; sfx.buy(); $('dvlog').textContent = ''; const c = document.querySelector('.dvscene.run'); if (c) { c.classList.remove('in'); void c.offsetWidth; c.classList.add('in'); } panel(); return; }
      const cut = ev.findIndex(e => FOE_EV[e.k]), one = cut < 0 ? ev : ev.slice(0, cut), two = cut < 0 ? [] : ev.slice(cut), bite = two.find(e => e.k === 'hit' || e.k === 'heavy'), hitAt = calm() ? 0.05 : 0.32, foeAt = calm() ? 0.25 : 0.85;
      const strikes = one.some(e => e.k === 'strike' || e.k === 'bones' || e.k === 'burn'), skill = one.some(e => e.k === 'skill');
      V.an = { t0: performance.now(), hit: hitAt, foe: foeAt, mv: skill ? 'skill' : m === 'a' ? 'attack' : '', struck: strikes, down: ev.some(e => e.k === 'down'), bite: bite ? (bite.k === 'heavy' ? 'skill' : 'attack') : two.some(e => e.k === 'ward' || e.k === 'mend') ? 'skill' : '', hurt: bite && bite.v > 0, fall: s.over === 1 };
      V.busy = 1; const tok = V.an, ok = () => V.an === tok && $('dvbars'); panel(h0);
      const show = l => { for (const e of l) { if (e.k === 'strike' || e.k === 'bones' || e.k === 'burn' || e.k === 'thorn') pop('−' + fmt(e.v), 'r', e.k === 'strike' ? 'hit' : 'soft'); else if (e.k === 'heal' || e.k === 'rest') pop('+' + fmt(e.v), 'l', 'good'); else if (e.k === 'hit' || e.k === 'heavy') pop(e.v ? '−' + fmt(e.v) : 'Blocked', 'l', e.v ? 'bad' : ''); else if (e.k === 'poison' || e.k === 'price') pop('−' + fmt(e.v), 'l', 'soft'); else if (e.k === 'stun') pop('Stunned', 'r'); else if (e.k === 'rise') pop('Rises', 'r'); } const t = l.map(e => SAY[e.k] && SAY[e.k](e)).filter(Boolean); if (t.length && $('dvlog')) $('dvlog').textContent = t.join('. ') + '.'; };
      setTimeout(() => { if (!ok()) return; show(one); if (strikes) sfx.hit(skill); else sfx.thud(); $('dvbars').innerHTML = bars(sp, s, { hp: h0.hp, foe: Math.min(h0.foe, Math.max(0, s.foe.hp)) }); }, hitAt * 1e3);
      const end = two.length ? foeAt : hitAt + 0.35; if (two.length) setTimeout(() => { if (!ok()) return; show(two); if (bite) bite.v ? sfx.thud() : sfx.buy(); $('dvbars').innerHTML = bars(sp, s, { hp: s.hp, foe: s.foe.hp }); }, foeAt * 1e3);
      setTimeout(() => { if (V.an !== tok) return; V.busy = 0; if (s.over) { if (!V.drill) finish(V.day, sp, s); s.over === 2 ? sfx.relic() : sfx.fail(); } else if (s.pick) sfx.coin(); if ($('dvbars')) panel(); }, (end + (s.over || s.pick ? 0.45 : 0.12)) * 1e3);
    }
    async function begin(drill) {
      const d = drill ? D.dayOf(now()) - 1 : runDay(); V.msg = ''; V.pay = null; V.an = null; V.busy = 0;
      if (!drill) {
        const v = mineOn(d); if (v && v.over || other()) { paint(true); return; }
        if (!v) { fresh(d); save(); }
        if (online() && mine().up < 0) { const b = document.querySelector('[data-dv="go"]'); if (b) { b.disabled = true; b.textContent = 'Opening the door...'; } const ok = await sync(); if (!$('dvbody')) return; if (!ok && !mine().stop && !mine().m) { V.msg = 'The server did not answer, so your run has not started. Try again in a moment.'; paint(true); return; } if (mine().over || other()) { paint(true); return; } }
        V.m = mine().m || '';
      } else V.m = '';
      V.drill = drill ? 1 : 0; V.day = d; V.sp = D.spec(d); V.st = D.replay(V.sp, V.m) || D.begin(V.sp); paint(true);
    }
    function paint(top) {
      const b = $('dvbody'); if (!b) return; const m = $('modalbody'), sub = m.querySelector('.maphead small'), y = m.scrollTop; if (V.st && !top && $('dvbars')) { if (V.st.over && !V.busy) panel(); return; }
      b.classList.toggle('running', !!V.st); if (sub) sub.hidden = !!V.st; b.innerHTML = V.st ? runHtml() : lobby(); const cv = b.querySelector('canvas'); if (V.st) { panel(); scene(cv, () => V.st && { sp: V.sp, n: V.st.n, both: 1 }); } else { const sp = D.spec(runDay()); scene(cv, () => V.st ? null : { sp }); } m.scrollTop = top ? 0 : y;
    }
    function open() {
      if (!L.canUse(S(), 'delve')) { toast('lantern', 'The Daily Delve', 'Opens at hero level ' + L.unlockOf('delve').lv + '.'); return; }
      V.st = null; V.drill = 0; V.busy = 0; V.an = null; V.msg = ''; tidy();
      modal('<div class="maphead"><div><h2>Daily Delve' + helpQ('events', 'The Daily Delve') + '</h2><small>One short run a day, the same for everyone.</small></div><button class="iconbtn" id="dv-x" aria-label="Close">&times;</button></div><div class="dvwrap" id="dvbody"></div>', md => {
        md.classList.add('dvsheet'); md.querySelector('#dv-x').onclick = closeModal;
        md.querySelector('#dvbody').addEventListener('click', e => { const t = e.target.closest('[data-dv],[data-dm]'); if (!t || t.disabled) return; if (t.dataset.dm) { move(t.dataset.dm, e.detail === 0); return; } const k = t.dataset.dv; if (k === 'go') begin(false); else if (k === 'drill') begin(true); else { V.st = null; V.drill = 0; paint(true); } });
        paint(true); load(true).then(() => { if (!V.st) paint(); });
      });
    }
    const brief = () => { const d = runDay(), sp = D.spec(d), v = mineOn(d); if (other()) return { s: 'Your other hero ran it today', done: 1, sp }; if (v && v.over) { const t = today(d); return { s: fmt(v.at) + ' points, ' + place(t.me) + ' of ' + t.n + '. Next one in ' + left(), done: 1, sp }; } return { s: (v && v.m ? 'Your run is waiting. ' : '') + sp.who + ', ' + L.CLASSES[sp.cls].name + '. ' + sp.tw.n, sp, half: v && v.m ? 1 : 0 }; };
    const strip = () => { if (!S().hero || !L.canUse(S(), 'delve')) return ''; const b = brief(); return '<button class="cupstrip dvstrip' + (b.done ? ' dim' : '') + '" data-delve>' + icon('lantern') + '<span><b>Daily Delve</b><small>' + esc(b.s) + '</small></span><em>' + (b.done ? 'See' : b.half ? 'Carry on' : 'Play') + '</em></button>'; };
    return { open, strip, brief, tick, load, V };
  };
})(typeof self !== 'undefined' ? self : this);
