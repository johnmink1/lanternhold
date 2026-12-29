// NODE_PATH=infra/test/mock node infra/test/chatwords.test.js — chat stars out blocked words but leaves everyday words that hold one
// (Kyvia, 29 Dec 2026: "scrape" came out as "sc****"). Runs the source and the bundle John deploys.
const assert = require('assert'); process.env.TABLE = 'chat'; process.env.HEROES = 'heroes'; global.__KEYS = { chat: ['pk', 'sk'], heroes: ['pid'] };
let n = 0; const ok = (a, b) => { assert.strictEqual(a, b); n++; };
(async () => {
  for (const f of ['../chat/index.js', '../deploy/chat-words/dist/lanternhold-chat.js']) {
    const { handler } = require(f); let u = 0;
    const post = async (text, name = 'Testa') => { const r = await handler({ routeKey: 'POST /chat', requestContext: { authorizer: { jwt: { claims: { sub: f + u++ } } } }, body: JSON.stringify({ ch: 'global', text, name, cls: 'mage' }) }); return r.statusCode === 200 ? [...global.__DDB.chat.values()].find(i => i.sk.S === JSON.parse(r.body).id).text.S : JSON.parse(r.body).error; };
    for (const t of ["Can barely scrape by in the 300's", 'SCRAPED, scraper: skyscrapers', 'grapes on the parapet', 'a peacock in the cockpit', 'cockatrice and cockroaches']) ok(await post(t), t);
    ok(await post('what the fuck'), 'what the ****'); ok(await post('Bullshit!'), 'Bull****!'); ok(await post('scrapefuck'), 'sc********'); ok(await post('rape scrape'), '**** scrape'); ok(await post('dickhead'), '****head');
    ok(await post('hi', 'Shithead'), 'name'); ok(await post('see www.x.com'), 'links');
  }
  console.log('all ' + n + ' chat word checks passed');
})().catch(e => { console.error(e); process.exit(1); });
