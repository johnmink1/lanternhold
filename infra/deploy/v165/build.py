"""Builds infra/deploy/v165/server.sh and the bundles it deploys (infra/deploy/v165/dist/*.js).
Usage: COMMIT=<sha of the commit holding dist/> ESBUILD='npx --yes esbuild' python3 infra/deploy/v165/build.py
Run once to make dist/, commit it, then run again with COMMIT set to that commit and commit the script.
v164 server = world boss personal best (worldboss + seed_pb.py) and the Embers board (save writes hf.em, hof ranks it).
v165 adds board ties (save writes hf.fa, hof breaks feat ties by it). It does everything v164/server.sh does, so it
works whether or not that one ran first (it accepts the pre-v164 and the v164 live code)."""
import hashlib, os, subprocess, shlex
here = os.path.dirname(os.path.abspath(__file__)); infra = os.path.join(here, '..', '..')
esb = shlex.split(os.environ.get('ESBUILD', 'esbuild')); commit = os.environ.get('COMMIT', 'COMMIT')
# function: (source, md5s of the live code this script may replace)
FN = {
  'lanternhold-worldboss': ('lambda/worldboss.js', ['5a21129c83ff42e54365653ebe98cd02', '905ddfdaf905820df1781a0d902c7c0d']),  # v143 / v144 (v164 = this)
  'lanternhold-save':      ('lambda/save.js',      ['20de413af5cdd026e8092ba3d5e537b8', '0e6ca67666191e6a3325d24ce018def2', 'fa21c75f8449bea5191d59b242c8ba33', 'ee684545446bf2c0cbc76eafec77d6b5']),  # v161 / v164 / v165 (first pin)
  'lanternhold-hof':       ('lambda/hof.js',       ['3c7a16f16ae066401728bce54bfad7db', '918e17ee0ca45b3ba3efd58ce3bb5b6a', '291d5da618981b7139c4b4ec7ef18b3d']),  # v143 / v164
}
KEEP = ('lanternhold-worldboss',)  # v166: save.js (Ascension check, fas) and hof.js (fas ties) changed
os.makedirs(os.path.join(here, 'dist'), exist_ok=True)
rows = []
for fn, (src, live) in FN.items():
    keep = os.path.join(here, 'dist', fn + '.js')
    if fn in KEEP and os.path.exists(keep): code = open(keep, 'rb').read()  # source unchanged since b406d0f: keep those exact bytes
    else:
        code = subprocess.check_output(esb + [os.path.join(infra, src), '--bundle', '--minify', '--platform=node', '--format=cjs', '--external:@aws-sdk/*', '--log-level=warning'])
        open(keep, 'wb').write(code)
    rows.append((fn, hashlib.md5(code).hexdigest(), live, len(code)))
raw = 'https://raw.githubusercontent.com/johnmink1/lanternhold/' + commit + '/infra/deploy/v165/'
out = ['''# Lanternhold v164 + v165 + v166 server (John, 5-6 Dec 2026). Paste into AWS CloudShell (us-east-1). Needs John's go.
# Run this INSTEAD of infra/deploy/v164/server.sh (or after it: it accepts either). Server only; no game change needed.
#   1. World boss personal best (Kyvia's idea, John: "roll it into the next update"): every assault also keeps the
#      hero's best single assault ever (row w='pb'); GET /boss shows it. Rank, Sigils, loot and the bar are unchanged.
#      Then a one-time seed of personal bests from past weekends (preview event left out).
#   2. Embers board (John: "add in a leaderboard for top embers"): each synced save copies Embers earned, all time
#      (to spend + spent) into the hero's Hall of Fame numbers; GET /hof adds the top 10 (Normal and Hardcore apart,
#      admins left out like the rest of the Hall of Fame). A hero shows up after their next sync.
#   3. Board ties (Kyvia, 5 Dec 2026): two heroes with the same feat count now rank by who reached it first (each synced
#      save copies its newest feat's time, hf.fa; from then on the server stamps its own time, fas). Before, ties went
#      to whoever started their hero first.
#   4. v166 Ascension save check: a save whose hero is Epic or Legendary must have reached the floor and spent the Embers
#      Ascending costs (200, then 800 more); otherwise it is held like any other edited save.
# No new tables, routes or permissions. Code comes from GitHub at commit ''' + commit + ''' and is
# checked by md5. Each live function must be the version this script expects (or already this one) BEFORE anything
# changes; all are backed up to ~/lhbak. Safe to run twice. Prints the undo commands at the end.
set -e
TS=$(date -u +%Y%m%d%H%M); mkdir -p ~/lhbak ~/lhv165 && cd ~/lhv165
RAW=''' + raw + '''
echo "1/4 fetching the new code"''']
for fn, md5, live, n in rows:
    out.append('curl -sf -o ' + fn + '.js "${RAW}dist/' + fn + '.js" && [ "$(md5sum < ' + fn + '.js | cut -c1-32)" = "' + md5 + '" ] || { echo "' + fn + ': download failed or changed. Stopping; nothing changed."; exit 1; }')
out.append('curl -sf -o seed.py "${RAW}seed_pb.py" || { echo "seed: download failed. Stopping; nothing changed."; exit 1; }')
out.append('echo "2/4 checking the live code"\nDO=""\nUNDO=""')
for fn, md5, live, n in rows:
    out.append('''F=''' + fn + '''
curl -s -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live-$F && mkdir live-$F && unzip -q -o ~/lhbak/$F-$TS.zip -d live-$F
L=$(md5sum < live-$F/index.js | cut -c1-32)
case "$L" in
  ''' + md5 + ''') echo "$F: already up to date";;
  ''' + '|'.join(live) + ''') DO="$DO $F";;
  *) echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1;;
esac''')
out.append('''echo "3/4 updating code"
for F in $DO; do
  rm -f $F.zip index.js && cp $F.js index.js && zip -qj $F.zip index.js
  aws lambda update-function-code --function-name $F --zip-file fileb://$F.zip >/dev/null
  aws lambda wait function-updated --function-name $F
  UNDO="$UNDO\\naws lambda update-function-code --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"
  echo "updated $F"
done
echo "4/4 seeding personal bests from past weekends"
TB=$(aws lambda get-function-configuration --function-name lanternhold-worldboss --query Environment.Variables.BOSS --output text)
python3 seed.py "$TB"
B=https://nyu3u8gc73.execute-api.us-east-1.amazonaws.com
curl -s -o /dev/null -w "boss %{http_code}\\n" "$B/boss"
curl -s -o /dev/null -w "save %{http_code}\\n" "$B/save"
echo "(401 means up and asking for sign-in)"
curl -s "$B/hof" | python3 -c "import sys,json; j=json.load(sys.stdin); print('hof embers list:', 'yes' if 'embers' in j else 'NO (cached, check again in 2 min)')"
echo -e "done. Backup in ~/lhbak (*-$TS.*). Undo:$UNDO"
echo "(the pb rows, hf.em and hf.fa can stay; the old code never reads them)"''')
open(os.path.join(here, 'server.sh'), 'w').write('\n'.join(out) + '\n')
for fn, md5, live, n in rows: print(fn, n, 'bytes', md5)
