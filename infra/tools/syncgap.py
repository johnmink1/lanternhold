# Read-only: how stale cloud saves get. Run in CloudShell: python3 syncgap.py [since-ISO]
# Every PUT /save writes one alog row (save.js logSave), so the gaps between rows are the gaps between syncs.
# Tail (v153): when a device comes back after 10+ min away, the play time its first sync adds on top of the last one
# before the break is play that never reached the server at close.  python3 syncgap.py <since-ISO> [until-ISO]
# A gap with play time inside it (stats.playTime grew) is time the player played while the server held an older copy.
import sys, json, boto3
from datetime import datetime
SINCE = int(datetime.fromisoformat(sys.argv[1] if len(sys.argv) > 1 else '2026-11-30T22:30:00+00:00').timestamp() * 1000)
UNTIL = int(datetime.fromisoformat(sys.argv[2]).timestamp() * 1000) if len(sys.argv) > 2 else 1 << 62
tails = []
lam, db = boto3.client('lambda'), boto3.client('dynamodb')
env = lam.get_function_configuration(FunctionName='lanternhold-admin')['Environment']['Variables']
HEROES, TRADE = env['HEROES'], env['TRADE']
def b36(n):
    d = '0123456789abcdefghijklmnopqrstuvwxyz'; o = ''
    while n: n, r = divmod(n, 36); o = d[r] + o
    return o
def pct(a, p): return a[min(len(a) - 1, int(p * len(a)))] if a else 0
heroes = [h for p in db.get_paginator('scan').paginate(TableName=HEROES) for h in p['Items'] if int(h.get('seen', {}).get('N', 0)) >= SINCE]
allg, tot_play, tot_late, tot_rows = [], 0, 0, 0
for h in heroes:
    pid = h['pid']['S']; nm = h.get('name', {'S': '?'})['S'] + (' HC' if h.get('hc') else '')
    rows, k = [], None
    while True:
        q = dict(TableName=TRADE, KeyConditionExpression='pk = :p AND sk >= :a', ExpressionAttributeValues={':p': {'S': 'alog#' + pid}, ':a': {'S': b36(SINCE)}}, ProjectionExpression='#a, s, dv', ExpressionAttributeNames={'#a': 'at'})
        if k: q['ExclusiveStartKey'] = k
        r = db.query(**q); rows += r['Items']; k = r.get('LastEvaluatedKey')
        if not k: break
    rows = [r for r in rows if int(r['at']['N']) < UNTIL]; rows.sort(key=lambda r: int(r['at']['N'])); tot_rows += len(rows)
    gaps, play, late, worst, devs = [], 0, 0, (0, 0, 0), set()
    for a, b in zip(rows, rows[1:]):
        sa, sb = json.loads(a['s']['S']), json.loads(b['s']['S'])
        devs.add(b.get('dv', {}).get('S', ''))
        if sa.get('cr') != sb.get('cr'): continue
        dt = (int(b['at']['N']) - int(a['at']['N'])) / 1000; dp = max(0, sb.get('pt', 0) - sa.get('pt', 0))
        if dt > 600 and a.get('dv', {}).get('S') == b.get('dv', {}).get('S'): tails.append(min(dp, 3600)); continue
        if dp < 30: continue  # nothing played between these two syncs (idle or away): not stale in a way that matters
        gaps.append(dt); play += dp
        if dt > 300: late += dp
        if dt > worst[0]: worst = (dt, dp, int(b['at']['N']))
    gaps.sort(); allg += gaps; tot_play += play; tot_late += late
    if gaps:
        print('%-18s rows=%5d played=%6.1fh syncs-with-play=%5d gap med=%4ds p90=%5ds max=%6ds (played %5ds in it, ended %s) played-in-gaps>5min=%4.1f%% devices=%d' % (
            nm[:18], len(rows), play / 3600, len(gaps), pct(gaps, .5), pct(gaps, .9), worst[0], worst[1], datetime.utcfromtimestamp(worst[2] / 1000).strftime('%d %H:%M'), 100 * late / max(play, 1), len(devs)))
allg.sort()
print('\nALL: heroes=%d rows=%d (%.1f syncs/min over the window) gaps-with-play=%d med=%ds p90=%ds p99=%ds max=%ds; play inside gaps >5 min: %.1f%% of %.1fh' % (
    len(heroes), tot_rows, tot_rows / max(1, (datetime.utcnow().timestamp() * 1000 - SINCE) / 60000), len(allg), pct(allg, .5), pct(allg, .9), pct(allg, .99), allg[-1] if allg else 0, 100 * tot_late / max(tot_play, 1), tot_play / 3600))
tails.sort()
print('TAIL at close: breaks=%d median=%ds p90=%ds max=%ds mean=%.0fs; over 30 s: %d (%.0f%%)' % (len(tails), pct(tails, .5), pct(tails, .9), tails[-1] if tails else 0, sum(tails) / max(1, len(tails)), sum(1 for t in tails if t > 30), 100 * sum(1 for t in tails if t > 30) / max(1, len(tails))))
