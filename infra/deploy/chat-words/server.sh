# Lanternhold chat word fix (Kyvia, 29 Dec 2026): chat no longer stars out part of everyday words like "scrape" or "parapet".
# Blocked words themselves, names and links work as before. Code-only update of lanternhold-chat; paste into AWS CloudShell, any time.
# The live function must be exactly the last deployed version (v142 HC tag, or already this one). It is backed up to ~/lhbak. Safe to run twice.
set -e
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1
F=lanternhold-chat; NEW=283af1ec5cfd568b62799b2a93459dbe; TS=$(date -u +%Y%m%d%H%M%S); mkdir -p ~/lhbak ~/lhchatw && cd ~/lhchatw && rm -rf live f.zip index.js
curl -sf -o index.js https://raw.githubusercontent.com/johnmink1/lanternhold/eaef71e2fe6d840dba4ab29dc08a06eaf0093b4d/infra/deploy/chat-words/dist/lanternhold-chat.js && [ "$(md5sum < index.js | cut -c1-32)" = "$NEW" ] || { echo "download failed or changed. Stopping; nothing changed."; exit 1; }
curl -sf -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
unzip -q -o ~/lhbak/$F-$TS.zip -d live; L=$(md5sum < live/index.js | cut -c1-32)
if [ "$L" = "$NEW" ]; then echo "already done"; exit 0; fi
[ "$L" = "0bcbdf7ab517b1273462d1cc58134805" ] || { echo "live $F is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1; }
zip -q f.zip index.js
aws lambda update-function-code --function-name $F --zip-file fileb://f.zip >/dev/null
aws lambda wait function-updated --function-name $F
curl -s -o /dev/null -w "chat %{http_code} (401 = up)\n" https://nyu3u8gc73.execute-api.us-east-1.amazonaws.com/chat
echo "done. Undo: aws lambda update-function-code --region us-east-1 --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"
