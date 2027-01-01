"""Builds infra/deploy/season1/server.sh and the bundles it deploys (infra/deploy/season1/dist/*.js).
Usage: COMMIT=<sha of the commit holding dist/> ESBUILD='npx --yes esbuild' python3 infra/deploy/season1/build.py
Run once to make dist/, commit it, then run again with COMMIT set to that commit and commit the script."""
import hashlib, json, os, subprocess, shlex
here = os.path.dirname(os.path.abspath(__file__)); infra = os.path.join(here, '..', '..')
esb = shlex.split(os.environ.get('ESBUILD', 'esbuild')); commit = os.environ.get('COMMIT', 'COMMIT')
# function: (source, md5 of the live code this script may replace). Takes over from v209/server.sh whether or not that was run.
FN = {
  'lanternhold-save': ('lambda/save.js', '4136ca5d637efc5db4b872b813c78101 7b0bea455ae8775622efe83638c66b4c 0e294288659ac27b22cd209060c9bf32 0324f5b69c84af8d3a900c0d45ddf0fb aaf4d2ef099b260bada9d135fd5adec0'),
  'lanternhold-hof':  ('lambda/hof.js',  'b2641f3f06157e9393047758158daefd a1e28d9845cbc70bf80654d944b012e0 2a088b465ae31090c1959073afabc6cf 291d5da618981b7139c4b4ec7ef18b3d'),
  'lanternhold-heroes': ('lambda/heroes.js', '4f1aa0ebd34118879ab0daa2f6562f81'),
  'lanternhold-season': ('lambda/season.js', ''),  # new
}
os.makedirs(os.path.join(here, 'dist'), exist_ok=True)
rows = []
for fn, (src, live) in FN.items():
    code = subprocess.check_output(esb + [os.path.join(infra, src), '--bundle', '--minify', '--platform=node', '--format=cjs', '--external:@aws-sdk/*', '--log-level=warning'])
    open(os.path.join(here, 'dist', fn + '.js'), 'wb').write(code)
    rows.append((fn, hashlib.md5(code).hexdigest(), live, len(code)))
# The record write that save.js makes after the lock, tried on a hero that does not exist: the service must understand it
# and then refuse it on the condition.
sx, sv = json.loads(subprocess.check_output(['node', '-e', 'const s=require("./seasons");process.stdout.write(JSON.stringify(s.stamp(s.S1_END)))'], cwd=os.path.join(infra, 'lambda')))
probe = json.dumps({'TableName': 'lanternhold-heroes', 'Key': {'pid': {'S': 'season-check'}}, 'UpdateExpression': 'SET hf=:h, c0=if_not_exists(c0,:c)' + sx,
  'ConditionExpression': 'attribute_exists(#n) AND attribute_not_exists(ban)', 'ExpressionAttributeNames': {'#n': 'name'}, 'ExpressionAttributeValues': dict({':h': {'S': '{}'}, ':c': {'N': '1'}}, **sv)})
raw = 'https://raw.githubusercontent.com/johnmink1/lanternhold/' + commit + '/infra/deploy/season1/dist/'
out = ['''# Lanternhold v211: the end of Season 1 (John, 1 Jan 2027: "Build the full plan"). Run by January 20, 2027.
# Paste into AWS CloudShell. Locks the season boards at the end of Jan 24 Eastern, starts Season 2 counting on Feb 1, and adds the
# winners list to the Admin tab. Nothing is given to anyone by this script. Also does everything v209/server.sh does.
# New: Lambda lanternhold-season with its own role, routes GET /season, GET and POST /admin/season. No new tables.
# Code comes from GitHub at commit ''' + commit + ''' and is checked by md5. The live functions must be versions this script
# expects BEFORE anything changes; they are backed up to ~/lhbak. Safe to run twice. Prints the undo command at the end.
set -e
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1 AWS_PAGER=""
API=nyu3u8gc73; B=https://$API.execute-api.us-east-1.amazonaws.com; SE=lanternhold-season; ROLE=lanternhold-season-role
TS=$(date -u +%Y%m%d%H%M%S); mkdir -p ~/lhbak ~/lhseason1 && cd ~/lhseason1
ACC=$(aws sts get-caller-identity --query Account --output text)
RAW=''' + raw + '''
echo "1/4 fetching the new code"''']
for fn, md5, live, n in rows:
    out.append('curl -sf -o ' + fn + '.js "${RAW}' + fn + '.js" && [ "$(md5sum < ' + fn + '.js | cut -c1-32)" = "' + md5 + '" ] || { echo "' + fn + ': download failed or changed. Stopping; nothing changed."; exit 1; }')
out.append('echo "2/4 checking the live code"\nDO=""\nUNDO=""')
out.append("cat > probe.json <<'J'\n" + probe + "\nJ\nP=$(aws dynamodb update-item --cli-input-json file://probe.json 2>&1 || true)\ncase \"$P\" in *ConditionalCheckFailed*) ;; *) echo \"the database refused the season stamp: $P\"; echo \"Stopping; nothing changed. Ask Claude.\"; exit 1;; esac")
for fn, md5, live, n in rows:
    if not live: continue
    out.append('F=' + fn + '''
curl -s -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live-$F && mkdir live-$F && unzip -q -o ~/lhbak/$F-$TS.zip -d live-$F
L=$(md5sum < live-$F/index.js | cut -c1-32)
if [ "$L" = "''' + md5 + '''" ]; then echo "$F: already this code"; elif case " ''' + live + ''' " in *" $L "*) true;; *) false;; esac; then DO="$DO $F"; else echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1; fi''')
out.append('''echo "3/4 the season function"
TAB=arn:aws:dynamodb:us-east-1:$ACC:table
POOL=$(aws lambda get-function-configuration --function-name lanternhold-hof --query Environment.Variables.POOL --output text)
if ! aws iam get-role --role-name $ROLE >/dev/null 2>&1; then
  aws iam create-role --role-name $ROLE --assume-role-policy-document '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]}' >/dev/null
  aws iam attach-role-policy --role-name $ROLE --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
  NEWROLE=1
fi
aws iam put-role-policy --role-name $ROLE --policy-name season --policy-document "{\\"Version\\":\\"2012-10-17\\",\\"Statement\\":[{\\"Effect\\":\\"Allow\\",\\"Action\\":\\"dynamodb:Scan\\",\\"Resource\\":\\"$TAB/lanternhold-heroes\\"},{\\"Effect\\":\\"Allow\\",\\"Action\\":[\\"dynamodb:Query\\",\\"dynamodb:GetItem\\",\\"dynamodb:PutItem\\"],\\"Resource\\":\\"$TAB/lanternhold-worldboss\\"},{\\"Effect\\":\\"Allow\\",\\"Action\\":\\"dynamodb:Query\\",\\"Resource\\":\\"$TAB/lanternhold-trade\\"},{\\"Effect\\":\\"Allow\\",\\"Action\\":\\"dynamodb:UpdateItem\\",\\"Resource\\":\\"$TAB/lanternhold-wallets\\"},{\\"Effect\\":\\"Allow\\",\\"Action\\":\\"cognito-idp:ListUsersInGroup\\",\\"Resource\\":\\"arn:aws:cognito-idp:us-east-1:$ACC:userpool/$POOL\\"}]}"
[ -n "$NEWROLE" ] && { echo "waiting 15 s for the new role"; sleep 15; }
rm -f $SE.zip index.js && cp $SE.js index.js && zip -qj $SE.zip index.js
ENV="Variables={HEROES=lanternhold-heroes,BOSS=lanternhold-worldboss,TRADE=lanternhold-trade,WALLETS=lanternhold-wallets,POOL=$POOL}"
if aws lambda get-function --function-name $SE >/dev/null 2>&1; then
  aws lambda update-function-configuration --function-name $SE --environment "$ENV" >/dev/null; aws lambda wait function-updated --function-name $SE
  aws lambda update-function-code --function-name $SE --zip-file fileb://$SE.zip >/dev/null
else
  aws lambda create-function --function-name $SE --runtime nodejs22.x --handler index.handler --memory-size 256 --timeout 29 --role arn:aws:iam::$ACC:role/$ROLE --environment "$ENV" --zip-file fileb://$SE.zip >/dev/null
fi
aws lambda wait function-active-v2 --function-name $SE; aws lambda wait function-updated --function-name $SE
ARN=arn:aws:lambda:us-east-1:$ACC:function:$SE
INT=$(aws apigatewayv2 get-integrations --api-id $API --query "Items[?IntegrationUri=='$ARN'].IntegrationId" --output text)
[ -z "$INT" ] && INT=$(aws apigatewayv2 create-integration --api-id $API --integration-type AWS_PROXY --integration-uri $ARN --payload-format-version 2.0 --query IntegrationId --output text)
aws lambda add-permission --function-name $SE --statement-id apigw-season --action lambda:InvokeFunction --principal apigateway.amazonaws.com --source-arn "arn:aws:execute-api:us-east-1:$ACC:$API/*/*/*" >/dev/null 2>&1 || true
AUTH=$(aws apigatewayv2 get-routes --api-id $API --query "Items[?RouteKey=='POST /admin/grant'].AuthorizerId" --output text)
route() { [ -n "$(aws apigatewayv2 get-routes --api-id $API --query "Items[?RouteKey=='$1'].RouteId" --output text)" ] || aws apigatewayv2 create-route --api-id $API --route-key "$1" --target "integrations/$INT" "${@:2}" >/dev/null; }
route 'GET /season' --authorization-type NONE
route 'GET /admin/season' --authorization-type JWT --authorizer-id $AUTH
route 'POST /admin/season' --authorization-type JWT --authorizer-id $AUTH
echo "4/4 updating code"
for F in $DO; do
  rm -f $F.zip index.js && cp $F.js index.js && zip -qj $F.zip index.js
  aws lambda update-function-code --function-name $F --zip-file fileb://$F.zip >/dev/null
  aws lambda wait function-updated --function-name $F
  UNDO="$UNDO\\naws lambda update-function-code --region us-east-1 --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"
  echo "updated $F"
done
sleep 3
curl -s "$B/season" | grep -q '"run":\\[{' && echo "season boards are up" || echo "season: no boards yet, tell Claude"
curl -s -o /dev/null -w "admin list %{http_code}, " "$B/admin/season"; curl -s -o /dev/null -w "save %{http_code} (401 means up and asking for sign-in)\\n" "$B/save"
curl -s "$B/hof" | grep -q '"fish"' && echo "hof has the fishing boards" || echo "hof: no fishing boards yet, tell Claude"
echo -e "done. Backup in ~/lhbak (*-$TS.*). Undo:$UNDO"''')
open(os.path.join(here, 'server.sh'), 'w').write('\n'.join(out) + '\n')
for fn, md5, live, n in rows: print(fn, n, 'bytes', md5)
