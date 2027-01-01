// Lanternhold alerts. This service worker only shows alerts. It must NEVER get a fetch handler or a cache: without one it
// cannot touch how the game loads, so it can never leave a player on an old build after a release (tests/alerts.test.js checks).
// The server sends only a kind (k), how many (n) and whether it is the Hardcore hero (hc); the words live here.
const TEXT = {
  exp: n => n > 1 ? [n + ' expeditions are back', 'See how they went at the Guild Hall.'] : ['Your expedition is back', 'See how it went at the Guild Hall.'],
  egg: n => n > 1 ? [n + ' eggs are ready to hatch', 'They are warm and wobbling in the Hatchery.'] : ['Your egg is ready to hatch', 'It is warm and wobbling in the Hatchery.'],
  away: () => ['Your party has stopped to rest', 'They have earned all they can while you are away. Come and collect.'],
  boss: () => ['The world boss is here', 'Every hero fights it together this weekend.'],
  siege: () => ['The Siege of the Hold has begun', 'Three gates need defenders. Every player can help.'],
  cup: () => ['Marlow’s Cup has begun', 'A week of fishing by hand. Your best five fish count.'],
  fest: () => ['A festival has begun', 'Its quest line is at the top of the Guild tab.'],
  test: () => ['Alerts are on', 'This is how Lanternhold will reach you.'],
};
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
const games = async () => (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter(c => /^\/(index\.html)?$/.test(new URL(c.url).pathname));
// Apple takes the permission away from apps that receive an alert and show nothing, so there it always shows.
const APPLE = /iPhone|iPad|Macintosh/.test(self.navigator.userAgent) && !/Chrome|Firefox|Edg/.test(self.navigator.userAgent);
self.addEventListener('push', e => e.waitUntil((async () => {
  let d = {}; try { d = e.data.json() || {}; } catch (x) {}
  const k = Object.prototype.hasOwnProperty.call(TEXT, d.k) ? d.k : '', t = k ? TEXT[k](Number(d.n) || 1) : ['Lanternhold', 'Something is waiting for you at the Hold.'];
  // Someone looking at the game already sees it there.
  if (k !== 'test' && !APPLE && (await games()).some(c => c.visibilityState === 'visible')) return;
  await self.registration.showNotification(t[0], { body: t[1] + (d.hc ? ' (Hardcore)' : ''), tag: 'lh-' + (k || 'x') + (d.hc ? '-hc' : ''), icon: '/app/icon-192.png', badge: '/app/badge-96.png', data: { k } });
})()));
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const k = (e.notification.data || {}).k || '';
  e.waitUntil((async () => {
    const c = (await games())[0];
    if (c) { try { await c.focus(); } catch (x) {} c.postMessage({ lhgo: k }); return; }
    await self.clients.openWindow('/?go=' + encodeURIComponent(k));
  })());
});
