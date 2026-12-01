"""Builds infra/deploy/v156/server.sh and the bundles it deploys (infra/deploy/v156/dist/*.js).
Usage: COMMIT=<sha of the commit holding dist/> ESBUILD='npx --yes esbuild' python3 infra/deploy/v156/build.py
Run once to make dist/, commit it, then run again with COMMIT set to that commit and commit the script."""
import hashlib, os, subprocess, shlex
here = os.path.dirname(os.path.abspath(__file__)); infra = os.path.join(here, '..', '..')
esb = shlex.split(os.environ.get('ESBUILD', 'esbuild')); commit = os.environ.get('COMMIT', 'COMMIT')
# function: (source, md5 of the live code this script replaces: v142 name hotfix / v148 one live slot)
FN = {
  'lanternhold-heroes': ('lambda/heroes.js', 'c0394b83701824eebe89cb9e366c6294'),
  'lanternhold-save':   ('lambda/save.js',   '81d258aad941faaa082bf46f11b72af6'),
}
os.makedirs(os.path.join(here, 'dist'), exist_ok=True)
rows = []
for fn, (src, live) in FN.items():
    code = subprocess.check_output(esb + [os.path.join(infra, src), '--bundle', '--minify', '--platform=node', '--format=cjs', '--external:@aws-sdk/*', '--log-level=warning'])
    open(os.path.join(here, 'dist', fn + '.js'), 'wb').write(code)
    rows.append((fn, hashlib.md5(code).hexdigest(), live, len(code)))
raw = 'https://raw.githubusercontent.com/johnmink1/lanternhold/' + commit + '/infra/deploy/v156/dist/'
names = ' '.join(r[0] for r in rows)
out = ['''# Lanternhold v156 server: two cheat holes from the 1 Dec dev-tools audit (John, 1 Dec 2026: "ok fix it").
# Paste into AWS CloudShell (us-east-1). Needs John's go. Works with the live game and with v156; nothing for players to do.
#   heroes  the floor on a hero row is capped at the deepest floor of the last save the save check trusted (a console
#           call could claim floor 401 and open NP+, and raise Market/Mail item caps and the world boss/goblin caps).
#           Gets env SAVES=lanternhold-saves and read access (GetItem) to the saves table.
#   save    Erase progress / Hardcore start over keep the save check's history (ck), so an edited upload after an
#           erase is still measured; the erased game is kept as a snapshot an admin can restore.
# Code comes from GitHub at commit ''' + commit + ''' and is checked by md5. Each live function must be exactly the
# version we expect (or already this one) BEFORE anything changes; it is backed up to ~/lhbak. Safe to run twice.
# Prints the undo commands at the end.
set -e
TS=$(date -u +%Y%m%d%H%M); mkdir -p ~/lhbak ~/lhv156 && cd ~/lhv156
RAW=''' + raw + '''
echo "1/4 fetching the new code"''']
for fn, md5, live, n in rows:
    out.append('curl -sf -o ' + fn + '.js "${RAW}' + fn + '.js" && [ "$(md5sum < ' + fn + '.js | cut -c1-32)" = "' + md5 + '" ] || { echo "' + fn + ': download failed or changed. Stopping; nothing changed."; exit 1; }')
out.append('echo "2/4 checking the live code"\nDO=""')
for fn, md5, live, n in rows:
    out.append('''F=''' + fn + '''
curl -s -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live-$F && mkdir live-$F && unzip -q -o ~/lhbak/$F-$TS.zip -d live-$F
L=$(md5sum < live-$F/index.js | cut -c1-32)
if [ "$L" = "''' + md5 + '''" ]; then echo "$F: already v156"; elif [ "$L" = "''' + live + '''" ]; then DO="$DO $F"; else echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1; fi''')
out.append('''echo "3/4 heroes: read access to the saves table"
ST=$(aws dynamodb describe-table --table-name lanternhold-saves --query Table.TableArn --output text)
ROLE=$(aws lambda get-function-configuration --function-name lanternhold-heroes --query Role --output text | awk -F/ '{print $NF}')
aws iam put-role-policy --role-name "$ROLE" --policy-name lanternhold-v156-SAVES --policy-document "{\\"Version\\":\\"2012-10-17\\",\\"Statement\\":[{\\"Effect\\":\\"Allow\\",\\"Action\\":\\"dynamodb:GetItem\\",\\"Resource\\":\\"$ST\\"}]}"
UNDO="\\naws iam delete-role-policy --role-name $ROLE --policy-name lanternhold-v156-SAVES"
echo "4/4 updating code"
for F in $DO; do
  rm -f $F.zip index.js && cp $F.js index.js && zip -qj $F.zip index.js
  aws lambda update-function-code --function-name $F --zip-file fileb://$F.zip >/dev/null
  aws lambda wait function-updated --function-name $F
  UNDO="$UNDO\\naws lambda update-function-code --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"
  echo "updated $F"
done
# SAVES last: until it is set the new heroes code behaves exactly like the old one.
aws lambda get-function-configuration --function-name lanternhold-heroes --query Environment > env-h.json
cp env-h.json ~/lhbak/lanternhold-heroes-env-$TS.json
python3 -c "import json; e=json.load(open('env-h.json')) or {}; v=e.get('Variables',{}); v['SAVES']='lanternhold-saves'; print(json.dumps({'Variables':v}))" > env2-h.json
sleep 10 # let the new IAM permission settle
aws lambda update-function-configuration --function-name lanternhold-heroes --environment file://env2-h.json >/dev/null
aws lambda wait function-updated --function-name lanternhold-heroes
echo "heroes: SAVES set"
UNDO="\\naws lambda update-function-configuration --function-name lanternhold-heroes --environment file://$HOME/lhbak/lanternhold-heroes-env-$TS.json$UNDO"
B=https://nyu3u8gc73.execute-api.us-east-1.amazonaws.com
for p in heroes save; do curl -s -o /dev/null -w "$p %{http_code}\\n" "$B/$p"; done
echo "(401 means up and asking for sign-in)"
echo -e "done. Backups in ~/lhbak (*-$TS.*). Undo:$UNDO"''')
open(os.path.join(here, 'server.sh'), 'w').write('\n'.join(out) + '\n')
for fn, md5, live, n in rows: print(fn, n, 'bytes', md5)
