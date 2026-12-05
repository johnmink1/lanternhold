"""One-time seed for the v164 world boss personal best (run by boss-pb.sh in CloudShell, table name as argument).
Each hero's best single assault from past weekend bosses goes on row w='pb' s=<pid>, only where it beats what is
there. The preview event (2026-11-23, monsters'-worth scores) is left out. On 2026-11-27 the server switched to
best-12 lists 2 hours in (v137): the one row that had fought by then (135.1B) had its earlier assaults merged into one
entry, so that entry is left out too. Prints every hero it seeds."""
import sys, json, re, boto3
from boto3.dynamodb.conditions import Attr
t = boto3.resource('dynamodb').Table(sys.argv[1])
best, kw = {}, {}
while True:
    r = t.scan(**kw)
    for i in r['Items']:
        w, s = i.get('w', ''), i.get('s', '')
        if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', w) or w == '2026-11-23' or s == '#' or s.startswith('a#'): continue
        try: b = [float(x) for x in json.loads(i['b'])] if 'b' in i else ([float(i['score'])] if 'score' in i else [])
        except Exception: continue
        if w == '2026-11-27': b = [x for x in b if not (135.0e9 <= x <= 135.2e9)]
        if not b: continue
        v = int(max(b))
        if v > 0 and v > best.get(s, (0,))[0]: best[s] = (v, w, i)
    if 'LastEvaluatedKey' not in r: break
    kw['ExclusiveStartKey'] = r['LastEvaluatedKey']
n = 0
for s, (v, w, i) in sorted(best.items(), key=lambda x: -x[1][0]):
    item = {'w': 'pb', 's': s, 'pb': v, 'ev': w, 'at': int(i.get('last', 0)), 'nm': i.get('nm', '?'), 'c': i.get('c', '?')}
    if 'hc' in i: item['hc'] = 1
    try:
        t.put_item(Item=item, ConditionExpression=Attr('pb').not_exists() | Attr('pb').lt(v)); n += 1
        print('  %-20s %16s  (%s)' % (item['nm'], f'{v:,}', w))
    except t.meta.client.exceptions.ConditionalCheckFailedException: pass
print('seeded', n, 'personal bests')
