# Read-only: which device synced which save (Normal / Hardcore) for one player. python3 acctsync.py <pid> [since-ISO]
import sys, json, gzip, base64, hashlib, boto3
from datetime import datetime, timezone
PID = sys.argv[1]; SINCE = int(datetime.fromisoformat(sys.argv[2] if len(sys.argv) > 2 else '2026-11-30T00:00:00+00:00').timestamp() * 1000)
lam, db = boto3.client('lambda'), boto3.client('dynamodb')
env = lam.get_function_configuration(FunctionName='lanternhold-save')['Environment']['Variables']
TABLE, TRADE = env['TABLE'], env['TRADE']
pidOf = lambda s: hashlib.sha256(('lh:' + s).encode()).hexdigest()[:16]
hm = lambda ms: datetime.fromtimestamp(ms / 1000, timezone.utc).strftime('%d %H:%M:%S')
sub = next(i['userId']['S'] for p in db.get_paginator('scan').paginate(TableName=TABLE, ProjectionExpression='userId') for i in p['Items'] if pidOf(i['userId']['S']) == PID)
def unpack(d):
    if d.startswith('gz1:'): d = gzip.decompress(base64.b64decode(d[4:])).decode()
    return json.loads(d)
def hero(s): h = s.get('hero') or {}; t = s.get('stats') or {}; return '%s/%s cr=%s pt=%.1fh deepest=%s maxThisRun=%s at=%s np=%s pl=%s rk=%s full=%s hc=%s lastSeen=%s' % (h.get('name'), h.get('cls'), s.get('created'), t.get('playTime', 0) / 3600, s.get('maxFloorEver'), s.get('maxFloor'), s.get('floor'), s.get('np'), (s.get('levels') or {}).get('you'), t.get('rekindles'), s.get('fullStory', s.get('story', {}).get('full') if isinstance(s.get('story'), dict) else None), 'Y' if s.get('hc') else 'N', hm(int(s.get('lastSeen') or 0)))
def b36(n):
    d = '0123456789abcdefghijklmnopqrstuvwxyz'; o = ''
    while n: n, r = divmod(n, 36); o = d[r] + o
    return o
for slot, s in (('NORMAL', sub), ('HARDCORE', sub + '#hc')):
    it = db.get_item(TableName=TABLE, Key={'userId': {'S': s}}).get('Item')
    print('\n##### %s pid=%s' % (slot, pidOf(s)))
    if not it: print('  no row'); continue
    print('  stored: updated=%s dv=%s ls=%s | %s' % (hm(int(it['updated']['N'])), it.get('dv', {}).get('S'), it.get('ls', {}).get('S'), hero(unpack(it['data']['S'])) if it.get('data', {}).get('S') else 'EMPTY'))
    rows, k = [], None
    while True:
        q = dict(TableName=TRADE, KeyConditionExpression='pk = :p AND sk >= :a', ExpressionAttributeValues={':p': {'S': 'alog#' + pidOf(s)}, ':a': {'S': b36(SINCE)}})
        if k: q['ExclusiveStartKey'] = k
        r = db.query(**q); rows += r['Items']; k = r.get('LastEvaluatedKey')
        if not k: break
    rows.sort(key=lambda r: int(r['at']['N']))
    run = None
    def flush():
        if run: print('  %s -> %s dv=%-10s n=%4d cr=%s pt %.2fh->%.2fh f %s->%s np=%s g=%.3g' % (hm(run['a']), hm(run['b']), run['dv'], run['n'], run['cr'], run['pt0'] / 3600, run['pt1'] / 3600, run['f0'], run['f1'], run['np'], run['g']))
    for r in rows:
        sn = json.loads(r['s']['S']); dv = r.get('dv', {}).get('S', ''); at = int(r['at']['N'])
        if run and run['dv'] == dv and run['cr'] == sn.get('cr') and at - run['b'] < 3 * 3600e3:
            run.update(b=at, n=run['n'] + 1, pt1=sn.get('pt', 0), f1=sn.get('f'), g=sn.get('g', 0))
        else:
            flush(); run = dict(a=at, b=at, dv=dv, n=1, cr=sn.get('cr'), pt0=sn.get('pt', 0), pt1=sn.get('pt', 0), f0=sn.get('f'), f1=sn.get('f'), np=sn.get('np'), g=sn.get('g', 0))
        if r.get('ck'): print('    held %s %s' % (hm(at), r['ck']['S'][:200]))
    flush()
    sn = db.query(TableName=TRADE, KeyConditionExpression='pk = :p', ExpressionAttributeValues={':p': {'S': 'snap#' + pidOf(s)}}, ProjectionExpression='sk, #a, #s', ExpressionAttributeNames={'#a': 'at', '#s': 'sum'})['Items']
    for x in sn[-8:]: print('  snap %s at %s %s' % (x['sk']['S'], hm(int(x['at']['N'])), x.get('sum', {}).get('S', '')))
