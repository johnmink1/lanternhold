"""Builds infra/deploy/delve/server.sh and the code it deploys (infra/deploy/delve/dist/lanternhold-worldboss.js).
Usage: ESBUILD='npx --yes esbuild' python3 infra/deploy/delve/build.py            (makes dist/; commit it)
       COMMIT=<that commit> python3 infra/deploy/delve/build.py                   (writes server.sh; commit it)
The bundle holds lanternhold/delve.js and the Siege's infra/lambda/siege.js (PR #274 changes the same function), so build
again whenever either one changes."""
import hashlib, os, shlex, subprocess
here = os.path.dirname(os.path.abspath(__file__)); infra = os.path.join(here, '..', '..'); commit = os.environ.get('COMMIT'); F = 'lanternhold-worldboss'
out = os.path.join(here, 'dist', F + '.js'); os.makedirs(os.path.dirname(out), exist_ok=True)
if not commit:
    open(out, 'wb').write(subprocess.check_output(shlex.split(os.environ.get('ESBUILD', 'esbuild')) + [os.path.join(infra, 'lambda/worldboss.js'), '--bundle', '--minify', '--platform=node', '--format=cjs', '--external:@aws-sdk/*', '--log-level=warning']))
code = open(out, 'rb').read(); new = hashlib.md5(code).hexdigest(); old = 'e61992228dc7ca23e3046a7333715a61'; siege = '04c4c7313f5175d6b5d3d773c1eb1a5f'  # v165, and the Siege's own script (PR #274)
print(F, len(code), 'bytes', new)
if commit: open(os.path.join(here, 'server.sh'), 'w').write('''# Lanternhold Daily Delve and Siege of the Hold: one paste for both (they share a function). Use it INSTEAD of siege.sh, or
# after it. Paste into AWS CloudShell, before the game with the Siege goes live.
# Updates lanternhold-worldboss (the world boss stays the same) and adds five routes: GET and POST /delve,
# GET /siege, POST /siege/defend and POST /siege/claim. Gives that function more memory, because it replays each run to score it.
# No new tables or permissions. Until it runs, players can play the Delve against the townsfolk only.
# Code comes from GitHub at commit %(commit)s and is checked by md5. The live function must be
# the version this script expects BEFORE anything changes; it is backed up to ~/lhbak. Safe to run twice. Prints the undo.
set -e
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1
F=%(F)s; API=nyu3u8gc73; NEW=%(new)s; OLD=%(old)s; SIEGE=%(siege)s
TS=$(date -u +%%Y%%m%%d%%H%%M%%S); mkdir -p ~/lhbak ~/lhdelve && cd ~/lhdelve && rm -rf new live && mkdir new live
sum() { md5sum < "$1" | cut -c1-32; }
echo "1/4 fetching the new code"
curl -sf -o new/index.js https://raw.githubusercontent.com/johnmink1/lanternhold/%(commit)s/infra/deploy/delve/dist/$F.js && [ "$(sum new/index.js)" = "$NEW" ] || { echo "download failed or changed. Stopping; nothing changed."; exit 1; }
echo "2/4 checking the live code"
curl -sf -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"; unzip -q -o ~/lhbak/$F-$TS.zip -d live; L=$(sum live/index.js)
INT=$(aws apigatewayv2 get-routes --api-id $API --query "Items[?RouteKey=='GET /boss'].Target" --output text)
AUTH=$(aws apigatewayv2 get-routes --api-id $API --query "Items[?RouteKey=='GET /boss'].AuthorizerId" --output text)
case "$INT" in integrations/*) ;; *) echo "the GET /boss route was not found. Stopping; nothing changed. Send Claude everything above."; exit 1;; esac
echo "3/4 updating code"
if [ "$L" = "$NEW" ]; then echo "$F: already the new code"
elif [ "$L" = "$OLD" ] || [ "$L" = "$SIEGE" ]; then
  aws lambda update-function-configuration --function-name $F --memory-size 512 --timeout 15 >/dev/null; aws lambda wait function-updated --function-name $F
  (cd new && zip -q ../$F.zip index.js); aws lambda update-function-code --function-name $F --zip-file fileb://$F.zip >/dev/null; aws lambda wait function-updated --function-name $F; echo "updated $F"
  UNDO="aws lambda update-function-code --region us-east-1 --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"
else echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Send Claude everything above."; exit 1; fi
echo "4/4 routes"
for R in "GET /delve" "POST /delve" "GET /siege" "POST /siege/defend" "POST /siege/claim"; do
  if [ -n "$(aws apigatewayv2 get-routes --api-id $API --query "Items[?RouteKey=='$R'].RouteId" --output text)" ]; then echo "$R: already there"
  else aws apigatewayv2 create-route --api-id $API --route-key "$R" --authorization-type JWT --authorizer-id "$AUTH" --target "$INT" >/dev/null; echo "$R: added"; fi
done
sleep 5
B=https://$API.execute-api.us-east-1.amazonaws.com
for R in boss delve siege; do curl -s -o /dev/null -w "$R %%{http_code}\\n" "$B/$R"; done
echo "(401 means up and asking for sign-in)"
echo "done. Backup in ~/lhbak ($F-$TS.zip). Undo: ${UNDO:-nothing to undo}"
''' % dict(F=F, commit=commit, new=new, old=old, siege=siege))
