"""Builds infra/deploy/v174/embers.sh and the bundles it deploys (infra/deploy/v174/dist/*.js).
Usage: COMMIT=<sha of the commit holding dist/> ESBUILD='npx --yes esbuild' python3 infra/deploy/v174/build.py
Run once to make dist/, commit it, then run again with COMMIT set to that commit and commit the script."""
import hashlib, os, subprocess, shlex
here = os.path.dirname(os.path.abspath(__file__)); infra = os.path.join(here, '..', '..')
esb = shlex.split(os.environ.get('ESBUILD', 'esbuild')); commit = os.environ.get('COMMIT', 'COMMIT')
# function: (source, md5 of the live code this script replaces: the v165 save bundle John ran 6 Dec 2026)
FN = {
  'lanternhold-save':   ('lambda/save.js',   'c9ea97426725fde5720aabcdee1182e9'),  # also accepts live ee684545 (#174 bundle, #175 never reached save)
}
os.makedirs(os.path.join(here, 'dist'), exist_ok=True)
rows = []
for fn, (src, live) in FN.items():
    code = subprocess.check_output(esb + [os.path.join(infra, src), '--bundle', '--minify', '--platform=node', '--format=cjs', '--external:@aws-sdk/*', '--log-level=warning'])
    open(os.path.join(here, 'dist', fn + '.js'), 'wb').write(code)
    rows.append((fn, hashlib.md5(code).hexdigest(), live, len(code)))
raw = 'https://raw.githubusercontent.com/johnmink1/lanternhold/' + commit + '/infra/deploy/v174/dist/'
names = ' '.join(r[0] for r in rows)
out = ['''# Lanternhold v174 server: the save check allows NP+ Rekindles to pay x(1 + tier) Embers (John, 9 Dec 2026: "Embers only").
# Paste into AWS CloudShell (us-east-1). Run it BEFORE the v174 game ships, or NP+ players' saves after a Rekindle get
# flagged for Embers. Only one line of the save check changes; everything else is the code live since 6 Dec 2026.
# Code comes from GitHub at commit ''' + commit + ''' and is checked by md5. The live function must be exactly the
# v165 version (or already this one) BEFORE anything changes; it is backed up to ~/lhbak. Safe to run twice.
# Prints the undo command at the end.
set -e
TS=$(date -u +%Y%m%d%H%M); mkdir -p ~/lhbak ~/lhv174 && cd ~/lhv174
RAW=''' + raw + '''
echo "1/3 fetching the new code"''']
for fn, md5, live, n in rows:
    out.append('curl -sf -o ' + fn + '.js "${RAW}' + fn + '.js" && [ "$(md5sum < ' + fn + '.js | cut -c1-32)" = "' + md5 + '" ] || { echo "' + fn + ': download failed or changed. Stopping; nothing changed."; exit 1; }')
out.append('echo "2/3 checking the live code"\nDO=""\nUNDO=""')
for fn, md5, live, n in rows:
    out.append('''F=''' + fn + '''
curl -s -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live-$F && mkdir live-$F && unzip -q -o ~/lhbak/$F-$TS.zip -d live-$F
L=$(md5sum < live-$F/index.js | cut -c1-32)
if [ "$L" = "''' + md5 + '''" ]; then echo "$F: already v174"; elif [ "$L" = "''' + live + '''" ]; then DO="$DO $F"; else echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1; fi''')
out.append('''echo "3/3 updating code"
for F in $DO; do
  rm -f $F.zip index.js && cp $F.js index.js && zip -qj $F.zip index.js
  aws lambda update-function-code --function-name $F --zip-file fileb://$F.zip >/dev/null
  aws lambda wait function-updated --function-name $F
  UNDO="$UNDO\\naws lambda update-function-code --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"
  echo "updated $F"
done
B=https://nyu3u8gc73.execute-api.us-east-1.amazonaws.com
curl -s -o /dev/null -w "save %{http_code}\\n" "$B/save"
echo "(401 means up and asking for sign-in)"
echo -e "done. Backup in ~/lhbak (*-$TS.*). Undo:$UNDO"''')
open(os.path.join(here, 'embers.sh'), 'w').write('\n'.join(out) + '\n')
for fn, md5, live, n in rows: print(fn, n, 'bytes', md5)
