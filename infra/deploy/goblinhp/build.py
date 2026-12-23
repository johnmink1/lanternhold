"""Builds infra/deploy/goblinhp/goblinhp.sh and the bundles it deploys (infra/deploy/goblinhp/dist/*.js).
Usage: COMMIT=<sha of the commit holding dist/> ESBUILD='npx --yes esbuild' python3 infra/deploy/goblinhp/build.py
Run once to make dist/, commit it, then run again with COMMIT set to that commit and commit the script."""
import hashlib, os, subprocess, shlex
here = os.path.dirname(os.path.abspath(__file__)); infra = os.path.join(here, '..', '..')
esb = shlex.split(os.environ.get('ESBUILD', 'esbuild')); commit = os.environ.get('COMMIT', 'COMMIT')
# function: (source, md5 of the live code this script replaces)
FN = {
  'lanternhold-gulp':   ('lambda/gulp.js',   '2fd2b1852838e0e573d01a6ada10d217'),  # the v143 bundles, run 27 Nov 2026
  'lanternhold-goblin': ('lambda/goblin.js', '5c2fd35457e7314d1534c8589e7d6949'),
}
os.makedirs(os.path.join(here, 'dist'), exist_ok=True)
rows = []
for fn, (src, live) in FN.items():
    code = subprocess.check_output(esb + [os.path.join(infra, src), '--bundle', '--minify', '--platform=node', '--format=cjs', '--external:@aws-sdk/*', '--log-level=warning'])
    open(os.path.join(here, 'dist', fn + '.js'), 'wb').write(code)
    rows.append((fn, hashlib.md5(code).hexdigest(), live, len(code)))
raw = 'https://raw.githubusercontent.com/johnmink1/lanternhold/' + commit + '/infra/deploy/goblinhp/dist/'
names = ' '.join(r[0] for r in rows)
out = ['''# Lanternhold Golden Loot Goblin health fix (23 Dec 2026). Kyvia, 15 Dec: "I didn't even scratch his health."
# The server sized the goblin on the old foe curve, far above the game's since Acts Two to Four opened. Now it uses the
# game's curve, and a full assault is 2 monsters' worth of the hero's deepest floor, so 3 good assaults per NP+ hero online.
# Paste into AWS CloudShell. Only lanternhold-gulp and lanternhold-goblin change.
# Code comes from GitHub at commit ''' + commit + ''' and is checked by md5. Both live functions must be exactly the
# v143 version (or already this one) BEFORE anything changes; they are backed up to ~/lhbak. Safe to run twice.
# Prints the undo command at the end.
set -e
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1
TS=$(date -u +%Y%m%d%H%M); mkdir -p ~/lhbak ~/lhgoblinhp && cd ~/lhgoblinhp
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
if [ "$L" = "''' + md5 + '''" ]; then echo "$F: already the goblin fix"; elif [ "$L" = "''' + live + '''" ]; then DO="$DO $F"; else echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1; fi''')
out.append('''echo "3/3 updating code"
for F in $DO; do
  rm -f $F.zip index.js && cp $F.js index.js && zip -qj $F.zip index.js
  aws lambda update-function-code --function-name $F --zip-file fileb://$F.zip >/dev/null
  aws lambda wait function-updated --function-name $F
  UNDO="$UNDO\\naws lambda update-function-code --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"
  echo "updated $F"
done
B=https://nyu3u8gc73.execute-api.us-east-1.amazonaws.com
for p in "GET gulp" "POST goblin/hit"; do curl -s -o /dev/null -X ${p% *} -w "$p %{http_code}\\n" "$B/${p#* }"; done
echo "(401 means up and asking for sign-in)"
echo -e "done. Backup in ~/lhbak (*-$TS.*). Undo:$UNDO"''')
open(os.path.join(here, 'goblinhp.sh'), 'w').write('\n'.join(out) + '\n')
for fn, md5, live, n in rows: print(fn, n, 'bytes', md5)
