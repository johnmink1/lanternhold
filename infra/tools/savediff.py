# Read-only: what changed in one player's save around a Rekindle. python3 chipp.py <name-part>
import sys, json, gzip, base64, hashlib, boto3
from datetime import datetime, timezone
NAME = sys.argv[1].lower()
lam, db = boto3.client('lambda'), boto3.client('dynamodb')
env = lam.get_function_configuration(FunctionName='lanternhold-save')['Environment']['Variables']
TABLE, TRADE = env['TABLE'], env['TRADE']
pidOf = lambda s: hashlib.sha256(('lh:' + s).encode()).hexdigest()[:16]
hm = lambda ms: datetime.fromtimestamp(int(ms) / 1000, timezone.utc).strftime('%d %H:%M:%S')
def unpack(d):
    if d.startswith('gz1:'): d = gzip.decompress(base64.b64decode(d[4:])).decode()
    return json.loads(d)
def un2(x):
    try: return unpack(x)
    except Exception:
        try: return json.loads(gzip.decompress(base64.b64decode(x)).decode())
        except Exception: return json.loads(x)
found = []
for p in db.get_paginator('scan').paginate(TableName=TABLE):
    for i in p['Items']:
        d = i.get('data', {}).get('S')
        if not d: continue
        try: s = unpack(d)
        except Exception: continue
        n = ((s.get('hero') or {}).get('name') or '')
        if NAME in n.lower(): found.append((i['userId']['S'], s, i))
def summ(s):
    bag = s.get('bag') or []; rc = {}
    for it in bag: rc[it.get('rar')] = rc.get(it.get('rar'), 0) + 1
    worn = sum(len(v or {}) for v in (s.get('gear') or {}).values())
    st = s.get('stats') or {}
    return dict(gold='%.3g' % (s.get('gold') or 0), dust='%.3g' % (s.get('dust') or 0), embers=s.get('embers'), emberSpend=s.get('emberSpend'), emberSpent=s.get('emberSpent'), kindling=s.get('kindling'),
      floor=s.get('floor'), maxFloor=s.get('maxFloor'), maxFloorEver=s.get('maxFloorEver'), np=s.get('np'), heroRar=s.get('heroRar'), rekindles=st.get('rekindles'), playH=round(st.get('playTime', 0) / 3600, 2),
      bag=len(bag), bagRar=rc, worn=worn, gearWho=sorted((s.get('gear') or {}).keys()), unlocked=s.get('unlocked'), party=s.get('party'), levels=s.get('levels'),
      relics=len(s.get('relics') or {}) if isinstance(s.get('relics'), dict) else s.get('relics'), curios=len(s.get('curios') or []), reno=s.get('reno'), hold=s.get('hold'),
      pets=len(((s.get('pets') or {}).get('list')) or []), eggs=len(((s.get('pets') or {}).get('eggs')) or []), hires=list((s.get('hires') or {}).keys()) if isinstance(s.get('hires'), dict) else s.get('hires'),
      skills=s.get('skills'), boh=s.get('boh'), autoScrap=s.get('autoScrap'), jobs=s.get('jobs'), lastSave=s.get('lastSave') or s.get('saved'))
def sizes(s): return {k: len(json.dumps(v)) for k, v in s.items()}
for sub, cur, item in found:
    pid = pidOf(sub)
    print('\n######## %s pid=%s updated=%s dv=%s' % ((cur.get('hero') or {}).get('name'), pid, hm(item['updated']['N']), item.get('dv', {}).get('S')))
    print('CURRENT', json.dumps(summ(cur), default=str))
    snaps = db.query(TableName=TRADE, KeyConditionExpression='pk = :p', ExpressionAttributeValues={':p': {'S': 'snap#' + pid}})['Items']
    print('snaps:', [(x['sk']['S'], hm(x['at']['N'])) for x in snaps][-12:])
    for x in snaps[-3:]:
        try: s = un2(x['data']['S'])
        except Exception as e: print('snap', x['sk']['S'], 'unreadable', e); continue
        print('SNAP %s at %s' % (x['sk']['S'], hm(x['at']['N'])), json.dumps(summ(s), default=str))
        a, b = sizes(s), sizes(cur)
        ch = sorted(((k, a.get(k, 0), b.get(k, 0)) for k in set(a) | set(b) if a.get(k) != b.get(k)), key=lambda t: -abs(t[1] - t[2]))
        print('  key size changes snap->current:', ch[:40])
        if x is snaps[-1]:
            ob = {it.get('uid'): it for it in (s.get('bag') or [])}; nb = {it.get('uid') for it in (cur.get('bag') or [])}
            gone = [ob[u] for u in ob if u not in nb]
            print('  items in snap but not now: %d' % len(gone))
            for it in gone[:60]: print('    ', it.get('rar'), it.get('slot'), it.get('cls'), 'ilvl', it.get('ilvl'), 'up', it.get('up'), 'lk', it.get('lk'), it.get('name') or it.get('set') or it.get('jset') or '')
            og = s.get('gear') or {}; ng = cur.get('gear') or {}
            print('  gear snap:', {k: len(v or {}) for k, v in og.items()}, ' now:', {k: len(v or {}) for k, v in ng.items()})
            lost_comp = [u for u in (s.get('unlocked') or []) if u not in (cur.get('unlocked') or [])]
            print('  companions gone:', lost_comp)
    # activity log today
    rows, k = [], None
    since = int(datetime(2026, 12, 7, tzinfo=timezone.utc).timestamp() * 1000)
    def b36(n):
        d = '0123456789abcdefghijklmnopqrstuvwxyz'; o = ''
        while n: n, r = divmod(n, 36); o = d[r] + o
        return o
    while True:
        q = dict(TableName=TRADE, KeyConditionExpression='pk = :p AND sk >= :a', ExpressionAttributeValues={':p': {'S': 'alog#' + pid}, ':a': {'S': b36(since)}})
        if k: q['ExclusiveStartKey'] = k
        r = db.query(**q); rows += r['Items']; k = r.get('LastEvaluatedKey')
        if not k: break
    rows.sort(key=lambda r: int(r['at']['N']))
    print('alog rows today:', len(rows))
    prev = None
    for r in rows:
        sn = json.loads(r['s']['S']); acts = json.loads(r.get('a', {}).get('S', '[]') or '[]')
        line = 'g=%.3g fl=%s f=%s bag=%s emb=%s rk=%s dv=%s' % (sn.get('g', 0), sn.get('fl'), sn.get('f'), sn.get('b'), sn.get('e'), sn.get('rk'), r.get('dv', {}).get('S'))
        interesting = [a for a in acts if any(w in json.dumps(a).lower() for w in ('rekindl', 'scrap', 'sold', 'sell', 'lost', 'import', 'new game', 'reset', 'merge', 'np'))]
        if r.get('ck') or interesting or (prev and prev != (sn.get('b'), sn.get('rk'))):
            print(' ', hm(r['at']['N']), line, ('HELD ' + r['ck']['S'][:200]) if r.get('ck') else '')
            for a in interesting[:12]: print('      ', json.dumps(a)[:220])
        prev = (sn.get('b'), sn.get('rk'))
    held = db.get_item(TableName=TRADE, Key={'pk': {'S': 'held#' + pid}, 'sk': {'S': '0'}}).get('Item')
    print('held save row:', bool(held), hm(held['at']['N']) if held and 'at' in held else '')
