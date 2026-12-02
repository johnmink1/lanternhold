# Read-only log sweep for the log-watch thread. Run in CloudShell: python3 sweep.py [since-ISO]
import json, gzip, base64, time, sys, re, boto3
from datetime import datetime, timezone
SINCE = int(datetime.fromisoformat(sys.argv[1] if len(sys.argv) > 1 else '2026-12-01T00:00:00+00:00').timestamp() * 1000)
lam, db = boto3.client('lambda'), boto3.client('dynamodb')
env = lam.get_function_configuration(FunctionName='lanternhold-admin')['Environment']['Variables']
SAVES, HEROES, TRADE, POOL = env['SAVES'], env['HEROES'], env['TRADE'], env['POOL']
def b36(n):
    d = '0123456789abcdefghijklmnopqrstuvwxyz'; o = ''
    while n: n, r = divmod(n, 36); o = d[r] + o
    return o
def big(v):
    v = float(v or 0); a = abs(v)
    for s, m in (('Qa', 1e15), ('T', 1e12), ('B', 1e9), ('M', 1e6), ('K', 1e3)):
        if a >= m: return '%.1f%s' % (v / m, s)
    return '%d' % v
hm = lambda ms: time.strftime('%d %H:%M:%S', time.gmtime(ms / 1000))
heroes = [h for p in db.get_paginator('scan').paginate(TableName=HEROES) for h in p['Items']]
act = [h for h in heroes if int(h.get('seen', {}).get('N', 0)) >= SINCE]
KW = re.compile(r'curio|salvag|scrap|disench|guardian|reforg|casket|coffer|pouch|built|renov|statue|fount|garden|tower|bath|trim|moth|market|mail|sold|bought|gift|sigil|relic|pip|gulp|goblin|rekindle|np\+', re.I)
for h in sorted(act, key=lambda h: -int(h['seen']['N'])):
    pid = h['pid']['S']; nm = h.get('name', h.get('bn', {'S': '?'}))['S']
    rows = []; k = None
    while True:
        q = dict(TableName=TRADE, KeyConditionExpression='pk = :p AND sk >= :a', ExpressionAttributeValues={':p': {'S': 'alog#' + pid}, ':a': {'S': b36(SINCE)}})
        if k: q['ExclusiveStartKey'] = k
        r = db.query(**q); rows += r['Items']; k = r.get('LastEvaluatedKey')
        if not k: break
    rows.sort(key=lambda r: int(r['at']['N']))
    print('\n=== %s %s %s lv%s fl%s rows=%d' % (nm, pid, 'HC' if h.get('hc') else '', h.get('lv', {}).get('N'), h.get('fl', {}).get('N'), len(rows)))
    prev = None; seen = set(); taps = 0
    for r in rows:
        at = int(r['at']['N']); s = json.loads(r['s']['S'])
        try: bh = json.loads(r['bh']['S']) if 'bh' in r else {}
        except Exception: bh = {}
        taps += bh.get('tp', 0)
        if prev and s.get('cr') == prev.get('cr'):
            dt = (at - prev['_at']) / 1000; dg = s['g'] - prev['g']; de = s['ge'] - prev['ge']; spent = de - dg
            dx = s['x'] - prev['x']; dd = s.get('d', 0) - prev.get('d', 0)
            notes = []
            if spent > max(1e6, 0.3 * max(prev['g'], 1)): notes.append('spent ' + big(spent))
            if dg < -1e6 and de >= 0 and spent > 0.5 * prev['g']: pass
            if de > 0 and dt > 0 and de > 50 * max(1, abs(prev.get('_rate', 0))) * dt and prev.get('_rate'): notes.append('gold jump %s in %ds' % (big(de), dt))
            if dd > 0 and prev.get('d', 0) > 0 and dd > 2 * prev['d']: notes.append('dust %s->%s' % (big(prev['d']), big(s['d'])))
            if dx > 0 and prev['x'] > 0 and dx > prev['x']: notes.append('xp x%.1f' % (s['x'] / prev['x']))
            if s.get('np') != prev.get('np'): notes.append('np %s->%s' % (prev.get('np'), s.get('np')))
            if s.get('rk') != prev.get('rk'): notes.append('rekindle')
            if s.get('b', 0) - prev.get('b', 0) > 60: notes.append('bag +%d' % (s['b'] - prev['b']))
            if dt > 20 and de > 0: s['_rate'] = de / dt
            else: s['_rate'] = prev.get('_rate', 0)
            if notes: print('  %s g=%s ge+%s dt=%ds f=%s np=%s | %s' % (hm(at), big(s['g']), big(de), dt, s.get('f'), s.get('np'), '; '.join(notes)))
        elif prev: print('  %s NEW HERO/created changed' % hm(at))
        s['_at'] = at; prev = s
        txt = r.get('a', {}).get('S', '')
        for m in re.findall(r'"((?:[^"\\]|\\.){6,180})"', txt):
            if KW.search(m) and m not in seen:
                seen.add(m); print('    > %s %s' % (hm(at), m[:170]))
    if prev: print('  last %s g=%s ge=%s x=%s f=%s np=%s d=%s taps=%d' % (hm(prev['_at']), big(prev['g']), big(prev['ge']), big(prev['x']), prev.get('f'), prev.get('np'), big(prev.get('d', 0)), taps))
