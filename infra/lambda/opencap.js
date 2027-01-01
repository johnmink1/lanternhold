// The gold cap on Market sales between Riftfall tiers (John, 1 Jan 2027: "Open it, with a gold cap").
// A hero can be paid at most CAP_H hours of their own income a UTC day by heroes on other tiers, all sales together.
// Income comes from the saves the server trusts (ck on the save row, savecheck.js): gold earned on this tier over the
// kept points (one an hour, the last 72 hours played), spread over real time and never over less than a day, so a good
// hour or a fresh tier cannot inflate it. No trusted save on this tier means a cap of 0: the listing stays on its own tier.
// Sale gold counts as earned in the game, so selling can lift the cap, by a fifth at most (4 h in 24 h).
'use strict';
const CAP_H = 4, MIN_H = 24;
function dayCap(ck, now, np) {
  const p = (ck && Array.isArray(ck.pts) && ck.pts) || [], l = p[p.length - 1];
  if (!l || (l.np | 0) !== (np | 0)) return 0;
  const a = p.find(x => (x.np | 0) === (l.np | 0) && x.cr === l.cr), h = Math.max(MIN_H, (now - a.at) / 36e5);
  const c = Math.floor((l.ge - a.ge) / h * CAP_H);
  return c > 0 ? c : 0;
}
module.exports = { CAP_H, MIN_H, dayCap };
