"""Builds infra/deploy/v214/server.sh and the code it deploys (dist/lanternhold-save.js, dist/lanternhold-hof.js).
Usage: COMMIT=<sha of the commit holding dist/> ESBUILD='npx --yes esbuild' python3 infra/deploy/v214/build.py
Run once to make dist/, commit it, then run again with COMMIT set to that commit and commit the script."""
import hashlib, os, subprocess, shlex
here = os.path.dirname(os.path.abspath(__file__)); infra = os.path.join(here, '..', '..')
esb = shlex.split(os.environ.get('ESBUILD', 'esbuild')); commit = os.environ.get('COMMIT', 'COMMIT')
# function: (source, md5 of the live code it may replace: what v211/all.sh, through season1/server.sh, left there)
FN = {'lanternhold-save': ('lambda/save.js', '75d11d3a8a489ed5e689e7ec16f450ee'), 'lanternhold-hof': ('lambda/hof.js', 'b6da425fb50ee176f1e0203132d9f854')}
os.makedirs(os.path.join(here, 'dist'), exist_ok=True); rows = []
for fn, (src, live) in FN.items():
    code = subprocess.check_output(esb + [os.path.join(infra, src), '--bundle', '--minify', '--platform=node', '--format=cjs', '--external:@aws-sdk/*', '--log-level=warning'])
    open(os.path.join(here, 'dist', fn + '.js'), 'wb').write(code); rows.append((fn, hashlib.md5(code).hexdigest(), live, len(code)))
out = ['''# Lanternhold v214: Hesper's Cook-Off and the cooking boards (John, 2 Jan 2027). Run AFTER v211/all.sh, before the first cook-off.
# Paste into AWS CloudShell. Changes two functions (lanternhold-save, lanternhold-hof). No new tables, routes or roles.
# Code comes from GitHub at commit ''' + commit + ''', checked by md5. Both live functions must be the version this script
# expects BEFORE anything changes; they are backed up to ~/lhbak. Safe to run twice. Prints the undo lines at the end.
set -e
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1 AWS_PAGER=""
B=https://nyu3u8gc73.execute-api.us-east-1.amazonaws.com; RAW=https://raw.githubusercontent.com/johnmink1/lanternhold/''' + commit + '''/infra/deploy/v214/dist/
TS=$(date -u +%Y%m%d%H%M%S); mkdir -p ~/lhbak ~/lhv214 && cd ~/lhv214; DO=""; UNDO=""
echo "1/3 fetching the new code"''']
for fn, md5, live, n in rows: out.append('curl -sf -o ' + fn + '.js "${RAW}' + fn + '.js" && [ "$(md5sum < ' + fn + '.js | cut -c1-32)" = "' + md5 + '" ] || { echo "' + fn + ': download failed or changed. Stopping; nothing changed."; exit 1; }')
out.append('echo "2/3 checking the live code"')
for fn, md5, live, n in rows: out.append('F=' + fn + '''
curl -sf -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live-$F && mkdir live-$F && unzip -q -o ~/lhbak/$F-$TS.zip -d live-$F
L=$(md5sum < live-$F/index.js | cut -c1-32)
case "$L" in ''' + md5 + ''') echo "$F: already this code";; ''' + live + ''') DO="$DO $F";; *) echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1;; esac''')
out.append('''echo "3/3 updating"
for F in $DO; do
  rm -f $F.zip index.js && cp $F.js index.js && zip -qj $F.zip index.js
  aws lambda update-function-code --function-name $F --zip-file fileb://$F.zip >/dev/null; aws lambda wait function-updated --function-name $F
  UNDO="$UNDO\\naws lambda update-function-code --region us-east-1 --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"; echo "updated $F"
done
sleep 3
curl -s -o /dev/null -w "save %{http_code} (401 means up and asking for sign-in)\\n" "$B/save"
curl -s "$B/hof" | grep -q '"cook"' && echo "hof has the cooking boards" || echo "hof: no cooking boards yet, tell Claude"
echo -e "done. Undo:$UNDO"''')
open(os.path.join(here, 'server.sh'), 'w').write('\n'.join(out) + '\n')
for r in rows: print(r[0], r[3], 'bytes', r[1])
