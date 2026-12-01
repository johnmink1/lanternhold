# Read-only: hourly hero XP / Dust / gold-earned per player from the activity log, to spot farming spikes.
# Run in CloudShell: python3 hourly.py 2026-11-29T00:00:00+00:00
import json, sys, time, re, boto3, statistics
from datetime import datetime
SINCE = int(datetime.fromisoformat(sys.argv[1]).timestamp() * 1000)
lam, db = boto3.client('lambda'), boto3.client('dynamodb')
env = lam.get_function_configuration(FunctionName='lanternhold-admin')['Environment']['Variables']
HEROES, TRADE = env['HEROES'], env['TRADE']
def b36(n):
    d = '0123456789abcdefghijklmnopqrstuvwxyz'; o = ''
    while n: n, r = divmod(n, 36); o = d[r] + o
    return o
def big(v):
    v = float(v or 0); a = abs(v)
    for s, m in (('T', 1e12), ('B', 1e9), ('M', 1e6), ('K', 1e3)):
        if a >= m: return '%.1f%s' % (v / m, s)
    return '%d' % v
heroes = [h for p in db.get_paginator('scan').paginate(TableName=HEROES) for h in p['Items'] if int(h.get('seen', {}).get('N', 0)) >= SINCE]
SALV = re.compile(r'(Salvaged|Scrapped|Smelted|Discard|Curio|Pip)[^"]{0,80}', re.I)
for h in heroes:
    pid = h['pid']['S']; nm = h.get('name', h.get('bn', {'S': '?'}))['S'] + (' HC' if h.get('hc') else '')
    rows = []; k = None
    while True:
        q = dict(TableName=TRADE, KeyConditionExpression='pk = :p AND sk >= :a', ExpressionAttributeValues={':p': {'S': 'alog#' + pid}, ':a': {'S': b36(SINCE)}})
        if k: q['ExclusiveStartKey'] = k
        r = db.query(**q); rows += r['Items']; k = r.get('LastEvaluatedKey')
        if not k: break
    rows.sort(key=lambda r: int(r['at']['N']))
    B = {}; prev = None; sal = {}
    for r in rows:
        at = int(r['at']['N']); s = json.loads(r['s']['S']); hr = at // 3600000
        for m in SALV.findall(r.get('a', {}).get('S', '')):
            sal[m.split(':')[0]] = sal.get(m.split(':')[0], 0) + 1
        if prev and s.get('cr') == prev.get('cr') and s.get('np') == prev.get('np'):
            b = B.setdefault(hr, {'x': 0, 'd': 0, 'ge': 0, 'fl': set(), 'f': 0})
            b['x'] += max(0, s['x'] - prev['x']); b['d'] += max(0, s.get('d', 0) - prev.get('d', 0)); b['ge'] += max(0, s['ge'] - prev['ge'])
            b['fl'].add(s.get('fl', 0)); b['f'] = s.get('f', 0)
        prev = s
    if not B: continue
    mx = statistics.median([b['x'] for b in B.values() if b['x'] > 0] or [1]); md = statistics.median([b['d'] for b in B.values() if b['d'] > 0] or [1])
    print('\n== %s rows=%d hours=%d medXP/h=%s medDust/h=%s  salvage-lines=%s' % (nm, len(rows), len(B), big(mx), big(md), dict(list(sal.items())[:6])))
    for hr in sorted(B):
        b = B[hr]
        if b['x'] > 4 * mx or b['d'] > 5 * md:
            fl = sorted(b['fl'])
            print('  %s xp+%s dust+%s gold+%s floors %s-%s (deepest %s)' % (time.strftime('%d %H:00', time.gmtime(hr * 3600)), big(b['x']), big(b['d']), big(b['ge']), fl[0], fl[-1], b['f']))
