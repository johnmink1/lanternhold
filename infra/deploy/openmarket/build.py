"""Builds infra/deploy/openmarket/server.sh and the bundles it deploys (infra/deploy/openmarket/dist/*.js).
Usage: COMMIT=<sha of the commit holding dist/> ESBUILD='npx --yes esbuild' python3 infra/deploy/openmarket/build.py
Run once to make dist/, commit it, then run again with COMMIT set to that commit and commit the script."""
import hashlib, os, subprocess, shlex
here = os.path.dirname(os.path.abspath(__file__)); infra = os.path.join(here, '..', '..'); dist = os.path.join(here, 'dist')
esb = shlex.split(os.environ.get('ESBUILD', 'esbuild')); commit = os.environ.get('COMMIT', 'COMMIT')
# function: (source, md5 of the live code it replaces: market v210, loot and exchange v143).
FN = [('lanternhold-market', 'lambda/market.js', 'a329f557a3bc2c74e843714505a909df'), ('lanternhold-loot', 'lambda/loot.js', '337c587c620f85d9f0e8c0afac50cf3b'), ('lanternhold-exchange', 'lambda/exchange.js', '5d12513b79458f5c57735334a680e105')]
os.makedirs(dist, exist_ok=True); get, chk = [], []
for fn, src, live in FN:
    code = subprocess.check_output(esb + [os.path.join(infra, src), '--bundle', '--minify', '--platform=node', '--format=cjs', '--external:@aws-sdk/*', '--log-level=warning'])
    open(os.path.join(dist, fn + '.js'), 'wb').write(code); md5 = hashlib.md5(code).hexdigest(); print(fn, len(code), 'bytes', md5)
    get.append('get %s.js %s' % (fn, md5)); chk.append('check %s %s %s' % (fn, md5, live))
open(os.path.join(here, 'server.sh'), 'w').write('''# Lanternhold open Market (John, 1 Jan 2027): heroes can buy gear listed on later Riftfall tiers, and a hero can be paid at most
# 4 hours of their own income a day by other tiers, over gear, boss shards and Sigils together.
# Paste into AWS CloudShell BEFORE the game release that has it. The cap on shards and Sigils starts at once; gear waits for the release.
# Updates lanternhold-market, -loot and -exchange. Loot and exchange also get read access to heroes and saves. No new tables or routes.
# Off switch for the open gear Market: Admin tab, Market between Riftfall tiers.
# Code comes from GitHub at commit ''' + commit + ''' and is checked by md5. Every live function must be a
# version this script expects BEFORE anything changes; each is backed up to ~/lhbak. Safe to run twice. Prints the undo.
set -e
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1
TS=$(date -u +%Y%m%d%H%M%S); mkdir -p ~/lhbak ~/lhopenmarket && cd ~/lhopenmarket && rm -rf new live && mkdir new live
RAW=https://raw.githubusercontent.com/johnmink1/lanternhold/''' + commit + '''/infra/deploy/openmarket/dist/
sum() { md5sum < "$1" | cut -c1-32; }
get() { curl -sf -o "new/$1" "${RAW}$1" && [ "$(sum "new/$1")" = "$2" ] || { echo "$1: download failed or changed. Stopping; nothing changed."; exit 1; }; }
echo "1/3 fetching the new code"
''' + '\n'.join(get) + '''
echo "2/3 checking the live code"
DO=""; UNDO=""; BAD=""
check() { curl -sf -o ~/lhbak/$1-$TS.zip "$(aws lambda get-function --function-name $1 --query Code.Location --output text)"; mkdir -p live/$1; unzip -q -o ~/lhbak/$1-$TS.zip -d live/$1
  L=$(sum live/$1/index.js); if [ "$L" = "$2" ]; then echo "$1: already the new code"; elif [ "$L" = "$3" ]; then DO="$DO $1"; else echo "$1: live code is not the version this script expects ($L)."; BAD=1; fi; }
''' + '\n'.join(chk) + '''
[ -z "$BAD" ] || { echo "Stopping; nothing changed. Send Claude everything above."; exit 1; }
echo "3/3 settings, then code"
arn() { aws dynamodb describe-table --table-name $1 --query Table.TableArn --output text; }
HT=$(arn lanternhold-heroes); ST=$(arn lanternhold-saves); [ -n "$HT" ] && [ -n "$ST" ]
for F in lanternhold-loot lanternhold-exchange; do
  ROLE=$(aws lambda get-function-configuration --function-name $F --query Role --output text | awk -F/ '{print $NF}')
  aws iam put-role-policy --role-name "$ROLE" --policy-name lanternhold-openmarket --policy-document "{\\"Version\\":\\"2012-10-17\\",\\"Statement\\":[{\\"Effect\\":\\"Allow\\",\\"Action\\":\\"dynamodb:GetItem\\",\\"Resource\\":[\\"$HT\\",\\"$ST\\"]}]}"
  aws lambda get-function-configuration --function-name $F --query Environment --output json > ~/lhbak/$F-env-$TS.json
  python3 -c "import json,sys; v=(json.load(open(sys.argv[1])) or {}).get('Variables',{}); v['HEROES']='lanternhold-heroes'; v['SAVES']='lanternhold-saves'; print(json.dumps({'Variables':v}))" ~/lhbak/$F-env-$TS.json > env-$F.json
  aws lambda update-function-configuration --function-name $F --environment file://env-$F.json >/dev/null
  aws lambda wait function-updated --function-name $F
  echo "$F: settings ready"
done
sleep 12 # the new read access takes a few seconds to reach the functions
for F in $DO; do
  rm -rf zip $F.zip && mkdir zip && cp new/$F.js zip/index.js && (cd zip && zip -q ../$F.zip index.js)
  aws lambda update-function-code --function-name $F --zip-file fileb://$F.zip >/dev/null
  aws lambda wait function-updated --function-name $F
  UNDO="$UNDO\\naws lambda update-function-code --region us-east-1 --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"
  echo "updated $F"
done
B=https://nyu3u8gc73.execute-api.us-east-1.amazonaws.com
for R in market shards sigils; do curl -s -o /dev/null -w "$R %{http_code}\\n" "$B/$R"; done
echo "(401 means up and asking for sign-in)"
echo -e "done. Backups in ~/lhbak (*-$TS.zip). Undo:$UNDO"
''')
