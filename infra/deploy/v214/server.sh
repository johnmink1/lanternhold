# Lanternhold v214: Hesper's Cook-Off and the cooking boards (John, 2 Jan 2027). Run AFTER v211/all.sh, before the first cook-off.
# Paste into AWS CloudShell. Changes two functions (lanternhold-save, lanternhold-hof). No new tables, routes or roles.
# Code comes from GitHub at commit f43f196a541c5412771ba816027e7e2a5b50b83a, checked by md5. Both live functions must be the version this script
# expects BEFORE anything changes; they are backed up to ~/lhbak. Safe to run twice. Prints the undo lines at the end.
set -e
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1 AWS_PAGER=""
B=https://nyu3u8gc73.execute-api.us-east-1.amazonaws.com; RAW=https://raw.githubusercontent.com/johnmink1/lanternhold/f43f196a541c5412771ba816027e7e2a5b50b83a/infra/deploy/v214/dist/
TS=$(date -u +%Y%m%d%H%M%S); mkdir -p ~/lhbak ~/lhv214 && cd ~/lhv214; DO=""; UNDO=""
echo "1/3 fetching the new code"
curl -sf -o lanternhold-save.js "${RAW}lanternhold-save.js" && [ "$(md5sum < lanternhold-save.js | cut -c1-32)" = "9e9cf964ef8145ec582b4037fa6bb5b5" ] || { echo "lanternhold-save: download failed or changed. Stopping; nothing changed."; exit 1; }
curl -sf -o lanternhold-hof.js "${RAW}lanternhold-hof.js" && [ "$(md5sum < lanternhold-hof.js | cut -c1-32)" = "64549ca30f95ee8ede6eec00e64c92d4" ] || { echo "lanternhold-hof: download failed or changed. Stopping; nothing changed."; exit 1; }
echo "2/3 checking the live code"
F=lanternhold-save
curl -sf -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live-$F && mkdir live-$F && unzip -q -o ~/lhbak/$F-$TS.zip -d live-$F
L=$(md5sum < live-$F/index.js | cut -c1-32)
case "$L" in 9e9cf964ef8145ec582b4037fa6bb5b5) echo "$F: already this code";; 75d11d3a8a489ed5e689e7ec16f450ee) DO="$DO $F";; *) echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1;; esac
F=lanternhold-hof
curl -sf -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live-$F && mkdir live-$F && unzip -q -o ~/lhbak/$F-$TS.zip -d live-$F
L=$(md5sum < live-$F/index.js | cut -c1-32)
case "$L" in 64549ca30f95ee8ede6eec00e64c92d4) echo "$F: already this code";; b6da425fb50ee176f1e0203132d9f854) DO="$DO $F";; *) echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1;; esac
echo "3/3 updating"
for F in $DO; do
  rm -f $F.zip index.js && cp $F.js index.js && zip -qj $F.zip index.js
  aws lambda update-function-code --function-name $F --zip-file fileb://$F.zip >/dev/null; aws lambda wait function-updated --function-name $F
  UNDO="$UNDO\naws lambda update-function-code --region us-east-1 --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"; echo "updated $F"
done
sleep 3
curl -s -o /dev/null -w "save %{http_code} (401 means up and asking for sign-in)\n" "$B/save"
curl -s "$B/hof" | grep -q '"cook"' && echo "hof has the cooking boards" || echo "hof: no cooking boards yet, tell Claude"
echo -e "done. Undo:$UNDO"
