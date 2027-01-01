// Draws the app icons from the lantern in icon.svg:  node lanternhold/app/icons.js   (needs Playwright; only run it when the icon changes)
const { chromium } = require('playwright'), path = require('path');
const art = '<path d="M12 6h8M16 3v3M11 9h10l2 3v11l-2 3H11l-2-3V12z" fill="none" stroke="C1" stroke-width="2" stroke-linejoin="round"/><path d="M16 12.5c-2.4 3-3.4 5-3.4 6.6a3.4 3.4 0 0 0 6.8 0c0-1.6-1-3.6-3.4-6.6z" fill="C2"/>';
const core = '<path d="M16 16.5c-1 1.3-1.4 2.2-1.4 2.8a1.4 1.4 0 0 0 2.8 0c0-.6-.4-1.5-1.4-2.8z" fill="#fff1c2"/>';
const gold = art.replace('C1', '#e9c98a').replace('C2', '#ffb347') + core, white = art.replace('C1', '#fff').replace('C2', '#fff');
const glow = '<defs><radialGradient id="g" cx=".5" cy=".57" r=".5"><stop offset="0" stop-color="#6b3f12"/><stop offset="1" stop-color="#1d1610"/></radialGradient></defs>';
// k = how large the lantern is: phones crop maskable icons to a circle of 80%, so those keep more room around it
const pic = (bg, a, k) => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="100%" height="100%">' + bg + '<g transform="translate(16 16) scale(' + k + ') translate(-16 -14.5)">' + a + '</g></svg>';
const full = glow + '<rect width="32" height="32" fill="url(#g)"/>', round = glow + '<rect width="32" height="32" rx="7" fill="url(#g)"/>';
const OUT = [['icon-192.png', 192, pic(round, gold, 1)], ['icon-512.png', 512, pic(round, gold, 1)], ['maskable-512.png', 512, pic(full, gold, 0.82)], ['apple-180.png', 180, pic(full, gold, 0.95)], ['badge-96.png', 96, pic('', white, 1.15)]];
(async () => {
  const b = await chromium.launch();
  for (const [f, n, svg] of OUT) {
    const p = await b.newPage({ viewport: { width: n, height: n }, deviceScaleFactor: 1 });
    await p.setContent('<body style="margin:0;background:transparent">' + svg + '</body>'); await p.screenshot({ path: path.join(__dirname, f), omitBackground: true }); await p.close();
  }
  await b.close();
})();
