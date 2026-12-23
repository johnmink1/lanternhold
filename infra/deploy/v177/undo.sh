# Undo for infra/deploy/v177/paths.sh: puts lanternhold-save back to the 15 Dec 2026 re-anchor build. Paste into AWS CloudShell.
# Needed because paths.sh ran twice in one minute on 23 Dec 2026, so its second backup (the new code) replaced the first.
# Changes the function only if it runs the v177 build now, and saves a copy of that first.
set -e
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1
F=lanternhold-save; TS=$(date -u +%Y%m%d%H%M%S); mkdir -p ~/lhbak ~/lhv177undo && cd ~/lhv177undo
curl -sf -o index.js https://raw.githubusercontent.com/johnmink1/lanternhold/5c5b8ec5e7b513ee5d99d133ed13039b042f4ade/infra/deploy/reanchor/dist/lanternhold-save.js && [ "$(md5sum < index.js | cut -c1-32)" = "a9a3c27980dd260c0e0f933995f20b3e" ] || { echo "Download failed or changed. Stopping; nothing changed."; exit 1; }
curl -sf -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live && mkdir live && unzip -q -o ~/lhbak/$F-$TS.zip -d live
L=$(md5sum < live/index.js | cut -c1-32)
if [ "$L" = "a9a3c27980dd260c0e0f933995f20b3e" ]; then echo "$F: already the re-anchor build. Nothing to do."; exit 0; fi
[ "$L" = "cc1fa96f62faae991589ff916c19b0bd" ] || { echo "$F: live code is not v177 ($L). Stopping; nothing changed. Ask Claude."; exit 1; }
rm -f $F.zip && zip -qj $F.zip index.js
aws lambda update-function-code --function-name $F --zip-file fileb://$F.zip >/dev/null
aws lambda wait function-updated --function-name $F
echo "done: $F is back on the 15 Dec build. Copy of v177 in ~/lhbak/$F-$TS.zip"
