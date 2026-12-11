# Read-only v161 Ember check (Hold works + Gilded Casket for Embers). Run in CloudShell: python3 embers.py [since-ISO]
import sys, json, gzip, base64, hashlib, boto3
from datetime import datetime, timezone
SINCE = int(datetime.fromisoformat(sys.argv[1] if len(sys.argv) > 1 else '2026-12-03T13:55:00+00:00').timestamp() * 1000)
lam, db = boto3.client('lambda'), boto3.client('dynamodb')
env = lam.get_function_configuration(FunctionName='lanternhold-save')['Environment']['Variables']
TABLE, TRADE = env['TABLE'], env['TRADE']
pidOf = lambda s: hashlib.sha256(('lh:' + s).encode()).hexdigest()[:16]
def b36(n):
    d = '0123456789abcdefghijklmnopqrstuvwxyz'; o = ''
    while n: n, r = divmod(n, 36); o = d[r] + o
    return o
def unpack(d):
    if d.startswith('gz1:'): d = gzip.decompress(base64.b64decode(d[4:])).decode()
    return json.loads(d)
def big(v):
    v = float(v or 0)
    for s, m in (('Qa', 1e15), ('T', 1e12), ('B', 1e9), ('M', 1e6), ('K', 1e3)):
        if abs(v) >= m: return '%.1f%s' % (v / m, s)
    return '%d' % v
out = []
for p in db.get_paginator('scan').paginate(TableName=TABLE):
    for i in p['Items']:
        d = i.get('data', {}).get('S'); upd = int(i.get('updated', {}).get('N', 0))
        if not d or upd < SINCE: continue
        try: s = unpack(d)
        except Exception: continue
        if 'emberSpend' not in s: continue
        sub = i['userId']['S']; pid = pidOf(sub)
        rows, k = [], None
        while True:
            q = dict(TableName=TRADE, KeyConditionExpression='pk = :p AND sk >= :a', ExpressionAttributeValues={':p': {'S': 'alog#' + pid}, ':a': {'S': b36(SINCE)}})
            if k: q['ExclusiveStartKey'] = k
            r = db.query(**q); rows += r['Items']; k = r.get('LastEvaluatedKey')
            if not k: break
        pts = []
        for r in rows:
            try: pts.append((int(r['at']['N']), json.loads(r['s']['S'])))
            except Exception: pass
        pts.sort(key=lambda x: x[0])
        earned = 0; play = 0; prev = None; rks = 0
        for at, x in pts:
            if prev and x.get('cr') == prev.get('cr'):
                dpt = x.get('pt', 0) - prev.get('pt', 0)
                if 0 < dpt < 7200: play += dpt
                drk = x.get('rk', 0) - prev.get('rk', 0)
                if drk > 0: rks += drk; earned += max(0, x.get('e', 0) - prev.get('e', 0))
            prev = x
        t = s.get('stats') or {}
        out.append(dict(n=(s.get('hero') or {}).get('name', '?') + (' HC' if s.get('hc') else ''), np=s.get('np', 0), fl=s.get('maxFloorEver', 0),
            e=int(s.get('embers', 0)), es=int(s.get('emberSpend', 0)), ex=int(s.get('emberSpent', 0)), rk=rks, earned=earned, h=play / 3600,
            heart=(s.get('relics') or {}).get('heart', 0), works=len([k for k in (s.get('reno') or {}) if s['reno'][k]]) + len([k for k in (s.get('hold') or {}) if s['hold'][k]]),
            cask=(s.get('pip') or {}).get('emb', 0) // 120, gold=s.get('gold', 0)))
print('%-18s %4s %5s %7s %7s %7s %4s %6s %6s %6s %5s %4s %4s %8s' % ('hero', 'np', 'floor', 'embers', 'tospend', 'spent', 'rk', 'earned', 'play_h', 'emb/h', 'heart', 'wks', 'cask', 'gold'))
for o in sorted(out, key=lambda o: -o['earned']):
    print('%-18s %4d %5d %7d %7d %7d %4d %6d %6.1f %6.1f %5d %4d %4d %8s' % (o['n'][:18], o['np'], o['fl'], o['e'], o['es'], o['ex'], o['rk'], o['earned'], o['h'], o['earned'] / o['h'] if o['h'] > 0.2 else 0, o['heart'], o['works'], o['cask'], big(o['gold'])))
fl = []
for p in db.get_paginator('query').paginate(TableName=TRADE, KeyConditionExpression='pk = :p', ExpressionAttributeValues={':p': {'S': 'heldidx'}}):
    for i in p['Items']:
        if int(i['at']['N']) >= SINCE and any(w in i.get('flags', {}).get('S', '') for w in ('"ember"', '"buy"')): fl.append(i['sk']['S'] + ' ' + i['flags']['S'][:300])
print('\nember/buy save-check flags since: %d' % len(fl)); [print(' ', f) for f in fl]
