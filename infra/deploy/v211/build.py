"""Builds infra/deploy/v211/siege.sh and the bundle it deploys (infra/deploy/v211/dist/*.js).
Usage: COMMIT=<sha of the commit holding dist/> ESBUILD='npx --yes esbuild' python3 infra/deploy/v211/build.py
Run once to make dist/, commit it, then run again with COMMIT set to that commit and commit the script."""
import hashlib, os, subprocess, shlex
here = os.path.dirname(os.path.abspath(__file__)); infra = os.path.join(here, '..', '..'); dist = os.path.join(here, 'dist')
esb = shlex.split(os.environ.get('ESBUILD', 'esbuild')); commit = os.environ.get('COMMIT', 'COMMIT')
# function: (source, md5 of the live code it replaces: the v164/v165 build)
FN = [('lanternhold-worldboss', 'lambda/worldboss.js', 'e61992228dc7ca23e3046a7333715a61')]
os.makedirs(dist, exist_ok=True); get, chk = [], []
for fn, src, live in FN:
    code = subprocess.check_output(esb + [os.path.join(infra, src), '--bundle', '--minify', '--platform=node', '--format=cjs', '--external:@aws-sdk/*', '--log-level=warning'])
    open(os.path.join(dist, fn + '.js'), 'wb').write(code); md5 = hashlib.md5(code).hexdigest(); print(fn, len(code), 'bytes', md5)
    get.append('get %s.js %s' % (fn, md5)); chk.append('check %s %s %s' % (fn, md5, live))
open(os.path.join(here, 'siege.sh'), 'w').write('''# Lanternhold Siege of the Hold: the server part of the monthly event (John, 1 Jan 2027). Paste into AWS CloudShell
# BEFORE the game with the Siege goes live. Updates lanternhold-worldboss and adds three addresses to the game's API:
# GET /siege, POST /siege/defend, POST /siege/claim. No new tables or permissions. World boss weekends work as before.
# Code comes from GitHub at commit ''' + commit + ''' and is checked by md5. The live function must be a
# version this script expects BEFORE anything changes; it is backed up to ~/lhbak. Safe to run twice. Prints the undo.
set -e
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1
TS=$(date -u +%Y%m%d%H%M%S); mkdir -p ~/lhbak ~/lhv211 && cd ~/lhv211 && rm -rf new live && mkdir new live
RAW=https://raw.githubusercontent.com/johnmink1/lanternhold/''' + commit + '''/infra/deploy/v211/dist/
sum() { md5sum < "$1" | cut -c1-32; }
get() { curl -sf -o "new/$1" "${RAW}$1" && [ "$(sum "new/$1")" = "$2" ] || { echo "$1: download failed or changed. Stopping; nothing changed."; exit 1; }; }
echo "1/3 fetching the new code"
''' + '\n'.join(get) + '''
echo "2/3 checking the live code"
DO=""; UNDO=""; BAD=""
check() { curl -sf -o ~/lhbak/$1-$TS.zip "$(aws lambda get-function --function-name $1 --query Code.Location --output text)"; mkdir -p live/$1; unzip -q -o ~/lhbak/$1-$TS.zip -d live/$1
  L=$(sum live/$1/index.js); if [ "$L" = "$2" ]; then echo "$1: already the new code"; elif [ "$L" = "$3" ]; then DO="$DO $1"; else echo "$1: live code is not the version this script expects ($L)."; BAD=1; fi; }
''' + '\n'.join(chk) + '''
API=$(aws apigatewayv2 get-apis --query "Items[?Name=='lanternhold-api'].ApiId | [0]" --output text); [ "$API" = "None" ] && API=nyu3u8gc73
INT=$(aws apigatewayv2 get-routes --api-id $API --query "Items[?RouteKey=='GET /boss'].Target" --output text)
AUTH=$(aws apigatewayv2 get-routes --api-id $API --query "Items[?RouteKey=='GET /boss'].AuthorizerId" --output text)
case "$INT" in integrations/?*) ;; *) echo "The world boss address was not found in the API."; BAD=1;; esac
case "$AUTH" in ""|None) echo "The sign-in check was not found in the API."; BAD=1;; esac
[ -z "$BAD" ] || { echo "Stopping; nothing changed. Send Claude everything above."; exit 1; }
echo "3/3 updating code and adding addresses"
for F in $DO; do
  rm -rf zip $F.zip && mkdir zip && cp new/$F.js zip/index.js && (cd zip && zip -q ../$F.zip index.js)
  aws lambda update-function-code --function-name $F --zip-file fileb://$F.zip >/dev/null
  aws lambda wait function-updated --function-name $F
  UNDO="$UNDO\\naws lambda update-function-code --region us-east-1 --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"
  echo "updated $F"
done
for RK in 'GET /siege' 'POST /siege/defend' 'POST /siege/claim'; do
  if [ -z "$(aws apigatewayv2 get-routes --api-id $API --query "Items[?RouteKey=='$RK'].RouteId" --output text)" ]; then
    aws apigatewayv2 create-route --api-id $API --route-key "$RK" --authorization-type JWT --authorizer-id "$AUTH" --target "$INT" >/dev/null; echo "added $RK"
  else echo "$RK is already there"; fi
done
sleep 3
B=https://nyu3u8gc73.execute-api.us-east-1.amazonaws.com
for R in boss siege; do curl -s -o /dev/null -w "$R %{http_code}\\n" "$B/$R"; done
echo "(401 means up and asking for sign-in)"
echo -e "done. Backups in ~/lhbak (*-$TS.zip). Undo (the new addresses can stay):$UNDO"
''')
