// node tests/alerts.test.js   Installing and alerts must never change how the game loads.
const fs = require('fs'), path = require('path'), { suite } = require('./lib'), T = suite('phone app and alerts');
const G = path.join(__dirname, '../lanternhold'), rd = f => fs.readFileSync(path.join(G, f), 'utf8');
const sw = rd('sw.js').replace(/^\s*\/\/.*$/gm, ''), ui = rd('ui.js'), m = JSON.parse(rd('manifest.webmanifest')), push = fs.readFileSync(path.join(__dirname, '../infra/lambda/push.js'), 'utf8');
T.ok(!/fetch|caches|importScripts|respondWith/.test(sw), 'the service worker has no fetch handler and no cache, so it cannot serve an old build');
T.ok((ui.match(/serviceWorker\.register\(/g) || []).length === 1 && /register\('\/sw\.js', \{ updateViaCache: 'none' \}\)/.test(ui), 'it is registered in one place, for alerts');
T.ok(m.display === 'standalone' && m.start_url === '/' && m.scope === '/' && m.icons.some(i => i.purpose === 'maskable'), 'the manifest opens the live game');
const size = f => { const b = fs.readFileSync(path.join(G, f)); return b.readUInt32BE(16) + 'x' + b.readUInt32BE(20); };
T.ok(m.icons.every(i => size(i.src) === i.sizes) && size('app/apple-180.png') === '180x180', 'every icon is there at its size');
const kinds = (0, eval)(push.match(/KINDS = (\[[^\]]+\])/)[1]); T.ok(kinds.every(k => new RegExp('\\b' + k + ': ').test(sw)), 'sw.js has words for every kind the server sends');
process.exit(T.done() ? 1 : 0);
