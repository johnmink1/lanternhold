"""Writes infra/deploy/v211/all.sh: the one AWS paste for v211. It runs the season, Delve + Siege, alerts and open Market scripts, each
fetched from COMMIT and checked by md5. Usage: COMMIT=<pushed commit that holds the four server.sh> python3 infra/deploy/v211/build_all.py"""
import hashlib, os
here = os.path.dirname(os.path.abspath(__file__)); commit = os.environ['COMMIT']
parts = [('season1', 'Season boards, fishing boards'), ('delve', 'Daily Delve and Siege of the Hold'), ('alerts', 'Phone alerts'), ('openmarket', 'One Market for every Riftfall tier')]
get = '\n'.join('get %s %s' % (p, hashlib.md5(open(os.path.join(here, '..', p, 'server.sh'), 'rb').read()).hexdigest()) for p, _ in parts)
run = '\n'.join("part %s '%s'" % p for p in parts)
open(os.path.join(here, 'all.sh'), 'w').write('''# Lanternhold v211: every server step in one paste, for AWS CloudShell. Run it BEFORE the game update, by January 14, 2027.
# It fetches four scripts from GitHub at one fixed commit, checks each by md5, then runs them one after another:
#   season1  season boards and rewards list; also brings save, hof and heroes up to v209 (fishing boards, pets in chat)
#   delve    Daily Delve and Siege of the Hold (use this instead of v211/siege.sh)
#   alerts   phone alerts
#   openmarket  one Market for every Riftfall tier, and the daily gold cap on gear, boss shards and Sigils (the cap starts at once)
# Each one backs up what it replaces to ~/lhbak and changes nothing if the live code is not a version it expects. If one stops, the
# others still run: they don't depend on each other. Safe to run again. Each prints its own undo.
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1 AWS_PAGER=""
D=~/lhv211; mkdir -p $D; SUM=""; BAD=0
get() { curl -sf -o $D/$1.sh https://raw.githubusercontent.com/johnmink1/lanternhold/@C@/infra/deploy/$1/server.sh && [ "$(md5sum < $D/$1.sh | cut -c1-32)" = "$2" ] || { echo "$1: download failed or changed. Stopping; nothing changed. Run the line again."; exit 1; }; }
part() { echo; echo "===== $2 ====="; if bash $D/$1.sh; then SUM="$SUM\\n  OK       $2"; else SUM="$SUM\\n  STOPPED  $2"; BAD=1; fi; }
@GET@
@RUN@
echo; echo "===== v211 server steps ====="; echo -e "$SUM"
[ $BAD = 0 ] && echo "All four are done. Tell Claude it says done." || echo "Something stopped. Send Claude everything above."
'''.replace('@C@', commit).replace('@GET@', get).replace('@RUN@', run))
