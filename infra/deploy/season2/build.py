"""Builds infra/deploy/season2/server.sh and the code it deploys (dist/lanternhold-season.js).
Usage: COMMIT=<sha of the commit holding dist/> ESBUILD='npx --yes esbuild' python3 infra/deploy/season2/build.py
Run once to make dist/, commit it, then run again with COMMIT set to that commit and commit the script."""
import hashlib, os, subprocess, shlex
here = os.path.dirname(os.path.abspath(__file__)); infra = os.path.join(here, '..', '..')
esb = shlex.split(os.environ.get('ESBUILD', 'esbuild')); commit = os.environ.get('COMMIT', 'COMMIT')
LIVE = 'c3102b6f9ecbdc9f8643180a5720ccb0'  # lanternhold-season as v211/all.sh (season1/server.sh) leaves it
code = subprocess.check_output(esb + [os.path.join(infra, 'lambda/season.js'), '--bundle', '--minify', '--platform=node', '--format=cjs', '--external:@aws-sdk/*', '--log-level=warning'])
os.makedirs(os.path.join(here, 'dist'), exist_ok=True); open(os.path.join(here, 'dist', 'lanternhold-season.js'), 'wb').write(code)
md5 = hashlib.md5(code).hexdigest()
open(os.path.join(here, 'server.sh'), 'w').write(r'''# Lanternhold v213: Season 2 rewards (John, 1 Jan 2027: "Build the full plan"). Run AFTER v211/all.sh, by January 28, 2027.
# Paste into AWS CloudShell. Changes one function (lanternhold-season), lets it read one hero at a time, and adds the route
# POST /season/claim. Nothing is given to anyone by this script. Code comes from GitHub at commit @COMMIT@, checked by md5.
# The live code must be the version this script expects BEFORE anything changes; it is backed up to ~/lhbak. Safe to run twice.
set -e
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1 AWS_PAGER=""
API=nyu3u8gc73; B=https://$API.execute-api.us-east-1.amazonaws.com; F=lanternhold-season; ROLE=lanternhold-season-role
TS=$(date -u +%Y%m%d%H%M%S); mkdir -p ~/lhbak ~/lhseason2 && cd ~/lhseason2
echo "1/3 fetching the new code"
curl -sf -o $F.js https://raw.githubusercontent.com/johnmink1/lanternhold/@COMMIT@/infra/deploy/season2/dist/$F.js && [ "$(md5sum < $F.js | cut -c1-32)" = "@MD5@" ] || { echo "download failed or changed. Stopping; nothing changed."; exit 1; }
echo "2/3 checking the live code"
URL=$(aws lambda get-function --function-name $F --query Code.Location --output text 2>/dev/null) || { echo "the season function is not there yet: run the v211 line first. Stopping; nothing changed."; exit 1; }
curl -sf -o ~/lhbak/$F-$TS.zip "$URL"; rm -rf live && mkdir live && unzip -q -o ~/lhbak/$F-$TS.zip -d live
L=$(md5sum < live/index.js | cut -c1-32)
case "$L" in @MD5@) echo "already this code";; @LIVE@) ;; *) echo "live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1;; esac
INT=$(aws apigatewayv2 get-routes --api-id $API --query "Items[?RouteKey=='GET /season'].Target" --output text)
AUTH=$(aws apigatewayv2 get-routes --api-id $API --query "Items[?RouteKey=='POST /admin/season'].AuthorizerId" --output text)
case "$INT" in integrations/*) ;; *) echo "the season route is missing: run the v211 line first. Stopping; nothing changed."; exit 1;; esac
[ -n "$AUTH" ] && [ "$AUTH" != None ] || { echo "no sign-in check found on the season routes. Stopping; nothing changed. Ask Claude."; exit 1; }
echo "3/3 updating"
ACC=$(aws sts get-caller-identity --query Account --output text)
aws iam put-role-policy --role-name $ROLE --policy-name season2 --policy-document "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":\"dynamodb:GetItem\",\"Resource\":\"arn:aws:dynamodb:us-east-1:$ACC:table/lanternhold-heroes\"}]}"
if [ "$L" != "@MD5@" ]; then
  rm -f $F.zip index.js && cp $F.js index.js && zip -qj $F.zip index.js
  aws lambda update-function-code --function-name $F --zip-file fileb://$F.zip >/dev/null; aws lambda wait function-updated --function-name $F
fi
[ -n "$(aws apigatewayv2 get-routes --api-id $API --query "Items[?RouteKey=='POST /season/claim'].RouteId" --output text)" ] || aws apigatewayv2 create-route --api-id $API --route-key 'POST /season/claim' --target "$INT" --authorization-type JWT --authorizer-id $AUTH >/dev/null
sleep 3
curl -s "$B/season" | grep -q '"list":\[{' && echo "season boards are up" || echo "season: no answer yet, tell Claude"
curl -s -o /dev/null -w "claim %{http_code} (401 means up and asking for sign-in)\n" -X POST "$B/season/claim"
echo "done. Undo: aws lambda update-function-code --region us-east-1 --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"
'''.replace('@COMMIT@', commit).replace('@MD5@', md5).replace('@LIVE@', LIVE))
print('lanternhold-season', len(code), 'bytes', md5)
