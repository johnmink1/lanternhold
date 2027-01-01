// Browser helpers for the UI checks (tests/ui/*.ui.js). Uses the pre-installed Playwright; serves lanternhold/ itself.
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../../lanternhold');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
function serve() {
  return new Promise(ok => {
    const srv = http.createServer((q, r) => {
      const p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html'));
      if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); }
      r.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(r);
    }).listen(0, '127.0.0.1', () => ok({ srv, url: 'http://127.0.0.1:' + srv.address().port + '/index.html' }));
  });
}
// A secret title is earned by playing between 3 and 4 AM, so a run in that hour uses another time zone.
const TZ = new Date().getUTCHours() === 3 ? 'America/New_York' : 'UTC';
const SIZES = { desktop: { viewport: { width: 1280, height: 800 } }, phone: devices['iPhone 13'] };
// `make(L)` runs in the page and returns the save (a state object). Extra localStorage keys go in `ls`.
// `api(route, url, body)` answers calls to the game's API (default: 404, i.e. signed out or nothing stored).
async function boot(br, base, size, make, { ls = {}, api, slot = '' } = {}) {
  const ctx = await br.newContext(Object.assign({ deviceScaleFactor: 1, timezoneId: TZ }, SIZES[size]));
  await ctx.route(/execute-api|cognito|war\.born2game|googleapis|gstatic|wixapis|discord/, async r => {
    const u = r.request().url();
    if (/googleapis|gstatic/.test(u)) return r.abort();
    if (api) { const res = await api(r, u, r.request().postData()); if (res) return; }
    return r.fulfill({ status: 404, body: '' });
  });
  const errs = [];
  let pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(base);
  const sv = await pg.evaluate(src => { const L = window.LH, s = (0, eval)('(' + src + ')')(L);
    s.tut = { i: 99, done: true }; s.seenNotes = s.notesShown = 9999; s.story = { seen: {}, queue: [] }; (L.STORY || []).forEach(b => s.story.seen[b.id] = Date.now());
    return JSON.stringify(s); }, make.toString());
  await ctx.addInitScript(([sv, ls, slot]) => {
    if (sessionStorage.getItem('lhtest')) return; sessionStorage.setItem('lhtest', '1');
    localStorage.clear(); localStorage.setItem(slot === 'hc' ? 'lanternhold.save.hc' : 'lanternhold.save.v1', sv); localStorage.setItem('lh_intro', '9'); localStorage.setItem('lh_slot', slot);
    for (const k in ls) localStorage.setItem(k, typeof ls[k] === 'string' ? ls[k] : JSON.stringify(ls[k]));
  }, [sv, ls, slot]);
  const p2 = await ctx.newPage(); p2.on('pageerror', e => errs.push(e.message));
  await p2.goto(base); await pg.close(); pg = p2;
  await pg.waitForFunction(() => window.LHDebug && window.LHDebug.S && window.LHDebug.S.hero, null, { timeout: 15000 });
  if (process.env.CONTRAST) { // hard-to-read text on every screen this check opens
    const seen = new Set(), put = (_, l) => { for (const x of l) if (!seen.has(x.k)) { seen.add(x.k); fs.appendFileSync(process.env.CONTRAST, JSON.stringify(Object.assign({ size, by: path.basename(process.argv[1]) }, x)) + '\n'); } };
    await ctx.exposeBinding('__contrast', put); const go = src => { const f = (0, eval)('(' + src + ')'); clearInterval(window.__ct); window.__ct = setInterval(() => { try { const r = f(); if (r.length) window.__contrast(r); } catch (e) { console.error(e); } }, 250); };
    const src = require('./contrast').toString(); await ctx.addInitScript(s => addEventListener('load', () => { const f = (0, eval)('(' + s + ')'); setInterval(() => { try { const r = f(); if (r.length) window.__contrast(r); } catch (e) {} }, 250); }), src); await pg.evaluate(go, src);
  }
  return { ctx, pg, errs };
}
// Closes any pop-up and coach mark so the screen under it can be measured.
const clear = pg => pg.evaluate(() => { const m = document.getElementById('modal'); if (m) { delete m.dataset.lock; m.hidden = true; } const c = document.getElementById('coach'); if (c) c.hidden = true; const t = document.getElementById('toasts'); if (t) t.style.display = 'none'; });
module.exports = { chromium, serve, boot, clear, SIZES };
