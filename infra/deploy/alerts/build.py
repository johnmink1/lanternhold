"""Builds infra/deploy/alerts/server.sh and the bundle it deploys (infra/deploy/alerts/dist/lanternhold-push.js).
Usage: COMMIT=<sha of the commit holding dist/> ESBUILD='npx --yes esbuild' python3 infra/deploy/alerts/build.py
Run once to make dist/, commit it, then run again with COMMIT set to that commit and commit the script."""
import hashlib, os, subprocess, shlex
here = os.path.dirname(os.path.abspath(__file__)); infra = os.path.join(here, '..', '..'); dist = os.path.join(here, 'dist')
esb = shlex.split(os.environ.get('ESBUILD', 'esbuild')); commit = os.environ.get('COMMIT', 'COMMIT')
os.makedirs(dist, exist_ok=True)
code = subprocess.check_output(esb + [os.path.join(infra, 'lambda/push.js'), '--bundle', '--minify', '--platform=node', '--format=cjs', '--external:@aws-sdk/*', '--log-level=warning'])
open(os.path.join(dist, 'lanternhold-push.js'), 'wb').write(code); md5 = hashlib.md5(code).hexdigest(); print(len(code), 'bytes', md5)
open(os.path.join(here, 'server.sh'), 'w').write(r'''# Lanternhold phone alerts: one new function (lanternhold-push), its role, two signed-in routes (GET and POST /push) and a timer
# that runs it every 2 minutes. Paste into AWS CloudShell, before or after the game goes live: until it runs, the game hides alerts.
# Nothing that is live today is changed. Alerts are kept in the existing lanternhold-trade table. Cost: inside the free tier.
# Code comes from GitHub at commit @COMMIT@ and is checked by md5. Safe to run twice: it keeps the alert key it made the first
# time (a new key would silence every phone that already said yes). The key is made here and never leaves AWS.
set -e
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1
F=lanternhold-push; API=nyu3u8gc73; R=us-east-1; ACC=$(aws sts get-caller-identity --query Account --output text)
mkdir -p ~/lhalerts && cd ~/lhalerts && rm -rf zip push.zip && mkdir zip
echo "1/5 fetching the code"
curl -sf -o zip/index.js "https://raw.githubusercontent.com/johnmink1/lanternhold/@COMMIT@/infra/deploy/alerts/dist/lanternhold-push.js" && [ "$(md5sum < zip/index.js | cut -c1-32)" = "@MD5@" ] || { echo "download failed or changed. Stopping; nothing changed."; exit 1; }
(cd zip && zip -q ../push.zip index.js)
AUTH=$(aws apigatewayv2 get-routes --api-id $API --query "Items[?RouteKey=='GET /boss'].AuthorizerId" --output text)
[ -n "$AUTH" ] && [ "$AUTH" != None ] || { echo "could not find the sign-in check the other routes use. Stopping; nothing changed."; exit 1; }
TRADE=$(aws dynamodb describe-table --table-name lanternhold-trade --query Table.TableArn --output text)
echo "2/5 role"
if ! aws iam get-role --role-name $F-role >/dev/null 2>&1; then
  aws iam create-role --role-name $F-role --assume-role-policy-document '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]}' >/dev/null
  aws iam attach-role-policy --role-name $F-role --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
  echo "waiting 15 s for the new role"; sleep 15
fi
# only its own rows: push#... (devices) and pushdue (coming alerts)
aws iam put-role-policy --role-name $F-role --policy-name push-rows --policy-document "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":[\"dynamodb:Query\",\"dynamodb:PutItem\",\"dynamodb:DeleteItem\"],\"Resource\":\"$TRADE\",\"Condition\":{\"ForAllValues:StringLike\":{\"dynamodb:LeadingKeys\":[\"push#*\",\"pushdue\"]}}}]}"
echo "3/5 function"
if aws lambda get-function --function-name $F >/dev/null 2>&1; then
  aws lambda update-function-code --function-name $F --zip-file fileb://push.zip >/dev/null
else
  (umask 077; node -e 'const k=require("crypto").generateKeyPairSync("ec",{namedCurve:"P-256"}).privateKey.export({format:"jwk"});console.log(JSON.stringify({Variables:{TRADE:"lanternhold-trade",VAPID:JSON.stringify({x:k.x,y:k.y,d:k.d})}}))' > env.json)
  aws lambda create-function --function-name $F --runtime nodejs22.x --handler index.handler --memory-size 256 --timeout 30 --role arn:aws:iam::$ACC:role/$F-role --environment file://env.json --zip-file fileb://push.zip >/dev/null || { rm -f env.json; echo "could not make the function. Run the script again in a minute."; exit 1; }
  rm -f env.json
fi
aws lambda wait function-active-v2 --function-name $F; aws lambda wait function-updated --function-name $F
ARN=arn:aws:lambda:$R:$ACC:function:$F
echo "4/5 routes"
INT=$(aws apigatewayv2 get-integrations --api-id $API --query "Items[?IntegrationUri=='$ARN'].IntegrationId" --output text)
[ -n "$INT" ] || INT=$(aws apigatewayv2 create-integration --api-id $API --integration-type AWS_PROXY --integration-uri $ARN --payload-format-version 2.0 --query IntegrationId --output text)
aws lambda add-permission --function-name $F --statement-id apigw-push --action lambda:InvokeFunction --principal apigateway.amazonaws.com --source-arn "arn:aws:execute-api:$R:$ACC:$API/*/*/push" >/dev/null 2>&1 || true
for RK in "GET /push" "POST /push"; do
  [ -n "$(aws apigatewayv2 get-routes --api-id $API --query "Items[?RouteKey=='$RK'].RouteId" --output text)" ] || aws apigatewayv2 create-route --api-id $API --route-key "$RK" --authorization-type JWT --authorizer-id "$AUTH" --target "integrations/$INT" >/dev/null
done
echo "5/5 timer"
RULE=$(aws events put-rule --name $F-timer --schedule-expression "rate(2 minutes)" --description "Lanternhold: send the phone alerts that are due" --query RuleArn --output text)
aws lambda add-permission --function-name $F --statement-id timer --action lambda:InvokeFunction --principal events.amazonaws.com --source-arn "$RULE" >/dev/null 2>&1 || true
aws events put-targets --rule $F-timer --targets "Id=push,Arn=$ARN" >/dev/null
aws lambda invoke --function-name $F --cli-binary-format raw-in-base64-out --payload '{}' out.json --query FunctionError --output text; cat out.json; echo
curl -s -o /dev/null -w "push %{http_code}\n" "https://$API.execute-api.$R.amazonaws.com/push"
echo "(None, then due/sent/gone/fail counts, then 401 = all good: up and asking for sign-in)"
echo "done. To stop all alerts: aws events disable-rule --region us-east-1 --name $F-timer"
'''.replace('@COMMIT@', commit).replace('@MD5@', md5))
