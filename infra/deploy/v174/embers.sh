# Lanternhold v174 server: the save check allows NP+ Rekindles to pay x(1 + tier) Embers (John, 9 Dec 2026: "Embers only").
# Paste into AWS CloudShell (us-east-1). Run it BEFORE the v174 game ships, or NP+ players' saves after a Rekindle get
# flagged for Embers. Only one line of the save check changes; everything else is the code live since 6 Dec 2026.
# Code comes from GitHub at commit b2465563fc2f2554584c0132c753cbc5a2409d28 and is checked by md5. The live function must be exactly the
# v165 version (or already this one) BEFORE anything changes; it is backed up to ~/lhbak. Safe to run twice.
# Prints the undo command at the end.
set -e
TS=$(date -u +%Y%m%d%H%M); mkdir -p ~/lhbak ~/lhv174 && cd ~/lhv174
RAW=https://raw.githubusercontent.com/johnmink1/lanternhold/b2465563fc2f2554584c0132c753cbc5a2409d28/infra/deploy/v174/dist/
echo "1/3 fetching the new code"
curl -sf -o lanternhold-save.js "${RAW}lanternhold-save.js" && [ "$(md5sum < lanternhold-save.js | cut -c1-32)" = "dc69ed84e2d643a687fbf51f13d050fc" ] || { echo "lanternhold-save: download failed or changed. Stopping; nothing changed."; exit 1; }
echo "2/3 checking the live code"
DO=""
UNDO=""
F=lanternhold-save
curl -s -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live-$F && mkdir live-$F && unzip -q -o ~/lhbak/$F-$TS.zip -d live-$F
L=$(md5sum < live-$F/index.js | cut -c1-32)
if [ "$L" = "dc69ed84e2d643a687fbf51f13d050fc" ]; then echo "$F: already v174"; elif [ "$L" = "c9ea97426725fde5720aabcdee1182e9" ] || [ "$L" = "ee684545446bf2c0cbc76eafec77d6b5" ]; then DO="$DO $F"; else echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1; fi
echo "3/3 updating code"
for F in $DO; do
  rm -f $F.zip index.js && cp $F.js index.js && zip -qj $F.zip index.js
  aws lambda update-function-code --function-name $F --zip-file fileb://$F.zip >/dev/null
  aws lambda wait function-updated --function-name $F
  UNDO="$UNDO\naws lambda update-function-code --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"
  echo "updated $F"
done
B=https://nyu3u8gc73.execute-api.us-east-1.amazonaws.com
curl -s -o /dev/null -w "save %{http_code}\n" "$B/save"
echo "(401 means up and asking for sign-in)"
echo -e "done. Backup in ~/lhbak (*-$TS.*). Undo:$UNDO"
