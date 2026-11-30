// Release check: did every PR meant for this release really land in the build?
// (30 Nov 2026: PR #127, the steady foe card, was meant for v147 and was missing from the merged build.)
//
//   node tests/landed.js --prs 127,128 [--ref origin/main]   check these PRs against a ref (default origin/main)
//   node tests/landed.js --pr 140 [--ref <sha>]              a release PR: checks it, every PR merged into its branch,
//                                                           and every #number its description names (default ref: its
//                                                           merge commit once merged, else its head)
//   add --local to check against the files in this working tree instead of a ref
//
// Every line a PR adds (skipping blanks, lone brackets and build stamps) must be found, trimmed, in the same file at the
// ref. Missing lines are printed per PR. A line that was later changed on purpose shows up too: read the list, and only
// ship when every missing line is explained.
const { execSync } = require('child_process'), fs = require('fs'), path = require('path');
const REPO = 'johnmink1/lanternhold', ROOT = path.join(__dirname, '..');
const sh = c => execSync(c, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });
const gh = p => JSON.parse(sh(`gh api '${p}'`));
const args = process.argv.slice(2), arg = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const SKIP_FILE = /(^|\/)version\.json$|\.png$|\.svg$|\.mp3$|\.zip$/;
const TRIVIAL = l => !l || /^[\s{}()[\];,]*$/.test(l) || /lh-build \d+|[?&]v=\d{8,}|"build":\s*"?\d+|LH_BUILD = "\d+"/.test(l) || l.length < 4;

let prs = (arg('--prs') || '').split(',').filter(Boolean).map(Number), ref = arg('--ref');
const rel = arg('--pr');
if (rel) {
  const p = gh(`repos/${REPO}/pulls/${rel}`);
  prs.push(+rel);
  for (const m of (p.body || '').matchAll(/#(\d{2,5})\b/g)) prs.push(+m[1]);
  for (let pg = 1; pg < 10; pg++) {
    const l = gh(`repos/${REPO}/pulls?state=closed&base=${encodeURIComponent(p.head.ref)}&per_page=100&page=${pg}`);
    for (const x of l) if (x.merged_at) prs.push(x.number);
    if (l.length < 100) break;
  }
  if (!ref) ref = p.merged_at ? p.merge_commit_sha : p.head.sha;
}
prs = [...new Set(prs)].filter(n => n > 0);
if (!prs.length) { console.log('Name the PRs: --prs 127,128 or --pr <release PR>'); process.exit(2); }
const local = args.includes('--local');
ref = ref || 'origin/main';
if (!local) { try { sh(`git fetch -q origin ${/^[0-9a-f]{40}$/.test(ref) ? ref : ref.replace(/^origin\//, '')}`); } catch (e) {} }
const cache = {};
function fileAt(f) {
  if (f in cache) return cache[f];
  let t = null;
  try { t = local ? fs.readFileSync(path.join(ROOT, f), 'utf8') : sh(`git show ${ref}:${f}`); } catch (e) { t = null; }
  return (cache[f] = t == null ? null : new Set(t.split('\n').map(x => x.trim())));
}
// Lines a PR removes, so a line one PR added and a later PR in the list took out reads as replaced, not lost.
const removedBy = {}, filesOf = {};
function prFiles(n) {
  if (filesOf[n]) return filesOf[n];
  let files = [];
  for (let pg = 1; pg < 30; pg++) { const l = gh(`repos/${REPO}/pulls/${n}/files?per_page=100&page=${pg}`); files = files.concat(l); if (l.length < 100) break; }
  for (const f of files) for (const raw of (f.patch || '').split('\n')) if (raw.startsWith('-') && !raw.startsWith('---')) (removedBy[f.filename + '\0' + raw.slice(1).trim()] = removedBy[f.filename + '\0' + raw.slice(1).trim()] || []).push(n);
  return (filesOf[n] = files);
}
for (const n of prs) { try { prFiles(n); } catch (e) {} }
let bad = 0;
console.log(`Checking ${prs.length} PR(s) against ${local ? 'the working tree' : ref}`);
for (const n of prs.sort((a, b) => a - b)) {
  let p;
  try { p = gh(`repos/${REPO}/pulls/${n}`); } catch (e) { console.log(`#${n}: not a pull request, skipped`); continue; }
  const files = prFiles(n);
  let total = 0, replaced = 0; const miss = [];
  for (const f of files) {
    if (SKIP_FILE.test(f.filename) || f.status === 'removed' || !f.patch) continue;
    const have = fileAt(f.filename);
    for (const raw of f.patch.split('\n')) {
      if (!raw.startsWith('+') || raw.startsWith('+++')) continue;
      const l = raw.slice(1).trim(); if (TRIVIAL(l)) continue;
      total++;
      if (have && have.has(l)) continue;
      const later = (removedBy[f.filename + '\0' + l] || []).filter(x => x > n);
      if (later.length) { replaced++; continue; }
      miss.push(f.filename + ': ' + (l.length > 140 ? l.slice(0, 140) + '…' : l));
    }
  }
  const state = p.merged_at ? 'merged' : p.state;
  if (!miss.length) console.log(`ok   #${n} (${state}) ${p.title}: all ${total} added lines are in the build` + (replaced ? ` (${replaced} replaced by a later PR in this list)` : ''));
  else {
    bad++;
    console.log(`MISS #${n} (${state}) ${p.title}: ${miss.length} of ${total} added lines are not in the build`);
    for (const m of miss.slice(0, 12)) console.log('       ' + m);
    if (miss.length > 12) console.log(`       … and ${miss.length - 12} more`);
  }
}
console.log(bad ? `${bad} PR(s) did not fully land. Check each missing line before shipping.` : 'Every PR landed.');
process.exit(bad ? 1 : 0);
