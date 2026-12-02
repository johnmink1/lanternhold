# Seed Kyvia's Hold works price with her NP+1 income (John, 2 Dec 2026, decision card: "Seed her NP+1 income (save edit)").
# v158 kept the week's best income per NP+ tier and pruned her NP+1 days when she started NP+2 at 12:59 UTC 2 Dec, so her
# remaining Hold works were priced off floor-1 NP+2 income. v159 counts every tier; this puts her NP+1 days back.
# Source: her 2 Dec daily snapshot (taken on NP+1). Cross-check: The Great Campfire (48 h) cost her 10.9T at 12:58 UTC.
# Run in AWS CloudShell: python3 kyvia-hold-seed.py         (dry run)
#                        APPLY=1 python3 kyvia-hold-seed.py (backs up the save item to ~/lhbak, then writes)
import os, json, gzip, base64, time, boto3
PID = 'e695f1f606a55c95'
APPLY = os.environ.get('APPLY') == '1'
lam, ddb, idp = boto3.client('lambda'), boto3.client('dynamodb'), boto3.client('cognito-idp')
env = lam.get_function_configuration(FunctionName='lanternhold-admin')['Environment']['Variables']
SAVES, HEROES, TRADE, POOL = env['SAVES'], env['HEROES'], env['TRADE'], env['POOL']
def unpack(raw): return json.loads(gzip.decompress(base64.b64decode(raw[4:])).decode() if raw.startswith('gz1:') else raw)
hero = ddb.get_item(TableName=HEROES, Key={'pid': {'S': PID}})['Item']
sub = next(a['Value'] for a in idp.admin_get_user(UserPoolId=POOL, Username=hero['u']['S'])['UserAttributes'] if a['Name'] == 'sub')
item = ddb.get_item(TableName=SAVES, Key={'userId': {'S': sub}})['Item']
raw = item['data']['S']; gz = raw.startswith('gz1:'); s = unpack(raw)
snaps = ddb.query(TableName=TRADE, KeyConditionExpression='pk = :p', ExpressionAttributeValues={':p': {'S': 'snap#' + PID}})['Items']
seed = {}
for sn in snaps:
    d = unpack(sn['data']['S']); p = d.get('pip') or {}
    for x in (p.get('best') or []) + [p.get('lock') or {}]:
        if isinstance(x, dict) and x.get('t') == 1 and isinstance(x.get('v'), (int, float)) and x['v'] > 0 and x.get('d'):
            seed[x['d']] = max(seed.get(x['d'], 0), x['v'])
# Only days the v158 history could have held (it shipped 2 Dec), so her price matches what the Campfire cost her.
cut = max(time.strftime('%Y-%m-%d', time.gmtime(time.time() - 6 * 86400)), os.environ.get('SINCE', '2026-12-01'))
seed = {d: v for d, v in seed.items() if d >= cut}
p = s.setdefault('pip', {}); best = [x for x in (p.get('best') or []) if isinstance(x, dict)]
print('player', hero.get('name', {}).get('S'), 'np', s.get('np'), 'updated', item['updated']['N'], 'dv', item.get('dv', {}).get('S'))
print('reno', list((s.get('reno') or {}).keys()), 'gold', s.get('gold'))
print('pip.best now', best)
print('NP+1 days from snapshots', seed)
print('Campfire cross-check: 10.9T / 48 h = %.3g gold/s' % (10.9e12 / 48 / 3600))
if not seed: print('STOP: no NP+1 income found in her snapshots.'); raise SystemExit
if s.get('np') != 2: print('STOP: save is not on NP+2.'); raise SystemExit
add = [{'d': d, 't': 1, 'v': v} for d, v in sorted(seed.items()) if not any(x.get('d') == d and x.get('t') == 1 for x in best)]
new = sorted(best + add, key=lambda x: x['d'])[-14:]
print('pip.best after', new)
if not APPLY: print('dry run only. APPLY=1 to write.'); raise SystemExit
os.makedirs(os.path.expanduser('~/lhbak'), exist_ok=True)
bk = os.path.expanduser('~/lhbak/kyvia-holdseed-%s.json' % time.strftime('%Y%m%d%H%M'))
json.dump(item, open(bk, 'w')); print('backup', bk)
p['best'] = new
s['stats']['playTime'] = s['stats'].get('playTime', 0) + 30  # newer than her device copy, so a reload takes this one
out = json.dumps(s, separators=(',', ':'))
data = 'gz1:' + base64.b64encode(gzip.compress(out.encode())).decode() if gz else out
ddb.update_item(TableName=SAVES, Key={'userId': {'S': sub}}, UpdateExpression='SET #d = :d, updated = :u, dv = :v',
    ExpressionAttributeNames={'#d': 'data'}, ExpressionAttributeValues={':d': {'S': data}, ':u': {'N': str(int(time.time() * 1000))}, ':v': {'S': 'admin-fix'}})
print('written. Her open game pauses on its next save ("Playing on another device"); Play here loads this save.')
print('undo: python3 -c "import json,boto3;boto3.client(\'dynamodb\').put_item(TableName=\'%s\',Item=json.load(open(\'%s\')))"' % (SAVES, bk))
