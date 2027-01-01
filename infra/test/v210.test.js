// NODE_PATH=infra/test/mock node infra/test/v210.test.js
// Market and mail keep the hero stat on a ring or trinket, and only there.
const assert = require('assert'), fs = require('fs'), path = require('path');
for (const f of ['market', 'mail']) {
  const src = fs.readFileSync(path.join(__dirname, '../lambda/' + f + '.js'), 'utf8');
  const head = src.match(/^const CLS = .*$/m)[0], set = src.match(/^const SET = .*$/m)[0], fn = src.match(/^function item\(i\) \{[\s\S]*?^\}/m)[0];
  const item = new Function(head + set + fn + 'return item;')(), it = o => Object.assign({ cls: 'mage', slot: 'ring', rar: 'epic', ilvl: 50, up: 0, en: 'a1', hs: 'lck' }, o);
  assert.equal(item(it()).hs, 'lck'); assert.equal(item(it({ slot: 'neck', rar: 'rare', hs: 'str' })).hs, 'str');
  for (const o of [{ slot: 'head' }, { rar: 'fine' }, { hs: 'zzz' }, { hs: { a: 1 } }, { hs: undefined }]) assert.equal(item(it(o)).hs, undefined, f + JSON.stringify(o));
  assert.ok(!('hs' in JSON.parse(JSON.stringify(item(it({ hs: undefined }))))), 'ordinary gear is stored as before');
  console.log('ok  ' + f + ' keeps hero stats');
}
assert.equal((fs.readFileSync(path.join(__dirname, '../lambda/market.js'), 'utf8').match(/hs: 1, listings/g) || []).length, 2); console.log('ok  the market says it keeps them');
