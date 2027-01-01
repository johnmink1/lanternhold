"""Builds infra/deploy/v210/trade.sh and the two bundles it deploys (infra/deploy/v210/dist/*.js).
Usage: COMMIT=<sha of the commit holding dist/> ESBUILD='npx --yes esbuild' python3 infra/deploy/v210/build.py
Run once to make dist/, commit it, then run again with COMMIT set to that commit and commit the script."""
import hashlib, os, subprocess, shlex
here = os.path.dirname(os.path.abspath(__file__)); infra = os.path.join(here, '..', '..'); dist = os.path.join(here, 'dist')
esb = shlex.split(os.environ.get('ESBUILD', 'esbuild')); commit = os.environ.get('COMMIT', 'COMMIT')
# function: (source, md5 of the live code it replaces: the v199 build). Mail goes first: the game opens trading when the
# Market says it keeps hero stats, so mail has to keep them by then.
FN = [('lanternhold-mail', 'lambda/mail.js', '8762f683aa8d62e749456ba096878a9e'), ('lanternhold-market', 'lambda/market.js', '6fa646e7db858e017296c91350b3d6fc')]
os.makedirs(dist, exist_ok=True); get, chk = [], []
for fn, src, live in FN:
    code = subprocess.check_output(esb + [os.path.join(infra, src), '--bundle', '--minify', '--platform=node', '--format=cjs', '--external:@aws-sdk/*', '--log-level=warning'])
    open(os.path.join(dist, fn + '.js'), 'wb').write(code); md5 = hashlib.md5(code).hexdigest(); print(fn, len(code), 'bytes', md5)
    get.append('get %s.js %s' % (fn, md5)); chk.append('check %s %s %s' % (fn, md5, live))
open(os.path.join(here, 'trade.sh'), 'w').write('''# Lanternhold hero stat gear: lets players sell and send rings and trinkets that carry a hero stat.
# Paste into AWS CloudShell, before or after the game with these pieces goes live. Updates lanternhold-mail and -market only.
# No new tables, routes or permissions. Until it runs, the game keeps these pieces untradeable.
# Code comes from GitHub at commit ''' + commit + ''' and is checked by md5. Both live functions must be a
# version this script expects BEFORE anything changes; each is backed up to ~/lhbak. Safe to run twice. Prints the undo.
set -e
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1
TS=$(date -u +%Y%m%d%H%M%S); mkdir -p ~/lhbak ~/lhv210 && cd ~/lhv210 && rm -rf new live && mkdir new live
RAW=https://raw.githubusercontent.com/johnmink1/lanternhold/''' + commit + '''/infra/deploy/v210/dist/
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
echo "3/3 updating code"
for F in $DO; do
  rm -rf zip $F.zip && mkdir zip && cp new/$F.js zip/index.js && (cd zip && zip -q ../$F.zip index.js)
  aws lambda update-function-code --function-name $F --zip-file fileb://$F.zip >/dev/null
  aws lambda wait function-updated --function-name $F
  UNDO="$UNDO\\naws lambda update-function-code --region us-east-1 --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"
  echo "updated $F"
done
B=https://nyu3u8gc73.execute-api.us-east-1.amazonaws.com
for R in market mail; do curl -s -o /dev/null -w "$R %{http_code}\\n" "$B/$R"; done
echo "(401 means up and asking for sign-in)"
echo -e "done. Backups in ~/lhbak (*-$TS.zip). Undo:$UNDO"
''')
