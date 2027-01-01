# Lanternhold v211: every server step in one paste, for AWS CloudShell. Run it BEFORE the game update, by January 14, 2027.
# It fetches four scripts from GitHub at one fixed commit, checks each by md5, then runs them one after another:
#   season1  season boards and rewards list; also brings save, hof and heroes up to v209 (fishing boards, pets in chat)
#   delve    Daily Delve and Siege of the Hold (use this instead of v211/siege.sh)
#   alerts   phone alerts
#   openmarket  one Market for every Riftfall tier, and the daily gold cap on gear, boss shards and Sigils (the cap starts at once)
# Each one backs up what it replaces to ~/lhbak and changes nothing if the live code is not a version it expects. If one stops, the
# others still run: they don't depend on each other. Safe to run again. Each prints its own undo.
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1 AWS_PAGER=""
D=~/lhv211; mkdir -p $D; SUM=""; BAD=0
get() { curl -sf -o $D/$1.sh https://raw.githubusercontent.com/johnmink1/lanternhold/ada7c58cb498d111a2f363b709e90b72e4686891/infra/deploy/$1/server.sh && [ "$(md5sum < $D/$1.sh | cut -c1-32)" = "$2" ] || { echo "$1: download failed or changed. Stopping; nothing changed. Run the line again."; exit 1; }; }
part() { echo; echo "===== $2 ====="; if bash $D/$1.sh; then SUM="$SUM\n  OK       $2"; else SUM="$SUM\n  STOPPED  $2"; BAD=1; fi; }
get season1 7f4aacf3215bf11226a869a425ef1900
get delve 91cc09be8daf55c619a30b23b58b53d3
get alerts c164667fd0f9497e7bebe5a62f8a34a9
get openmarket 2e6983a2cc729c6c7643f77ae29ea006
part season1 'Season boards, fishing boards'
part delve 'Daily Delve and Siege of the Hold'
part alerts 'Phone alerts'
part openmarket 'One Market for every Riftfall tier'
echo; echo "===== v211 server steps ====="; echo -e "$SUM"
[ $BAD = 0 ] && echo "All four are done. Tell Claude it says done." || echo "Something stopped. Send Claude everything above."
