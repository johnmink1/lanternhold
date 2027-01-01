/* lh-build 202701010756 */
/* Start-up code that must run before the page draws. Kept out of index.html because Discord's Activity frame
   forbids inline scripts (its CSP allows only 'self' and its own nonce), which silently turned off every inline
   script there, including the one that loads discord/boot.js. */
try{if(localStorage.getItem("lh_dark")==="on")document.documentElement.classList.add("dark")}catch(e){}
/* Lanternhold moved to lanternhold.born2gamellc.com. On the old address, hand this device's progress over in the
   URL hash and go there; the new address restores it before the game starts. Sign-in tokens never travel. */
(function () {
  var NEW = 'https://lanternhold.born2gamellc.com/', SAVE = 'lanternhold.save.v1';
  var KEYS = [SAVE, 'lanternhold.epoch', 'lanternhold.muted', 'lanternhold.wiped', 'lh_ref'];
  var ls; try { ls = window.localStorage; } catch (e) { return; }
  var pt = function (s) { try { return (JSON.parse(s).stats || {}).playTime || 0; } catch (e) { return -1; } };
  if (location.hostname === 'tools.born2develop.com') {
    // Let a store sign-in or checkout that returns here finish first; the next visit moves.
    if (/^#code=|[?&]store=/.test(location.hash + location.search)) return;
    var go = function () {
      var o = {}; KEYS.forEach(function (k) { var v = ls.getItem(k); if (v != null) o[k] = v; });
      location.replace(NEW + location.search + '#lhmove=' + encodeURIComponent(JSON.stringify(o)));
    };
    // Only move once the new address can restore saves.
    fetch(NEW + 'index.html', { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; })
      .then(function (t) { if (t.indexOf('lhmove') > 0) go(); }).catch(function () {});
    return;
  }
  if (location.hash.indexOf('#lhmove=') !== 0) return;
  try {
    var o = JSON.parse(decodeURIComponent(location.hash.slice(8)));
    Object.keys(o).forEach(function (k) {
      if (KEYS.indexOf(k) < 0 || typeof o[k] !== 'string') return;
      var cur = ls.getItem(k);
      if (k === SAVE ? pt(o[k]) > pt(cur || '') : cur == null) ls.setItem(k, o[k]);
    });
  } catch (e) {}
  history.replaceState(null, '', location.pathname + location.search);
})();
/* Where a new player came from, kept once in lh_ref and sent with their hero (server field rf). A ?ref= tag wins;
   without one, the referring site's name is used. Players who already have a save are not tagged. */
try{(function(){var ls=localStorage;if(ls.getItem("lh_ref")||ls.getItem("lanternhold.save.v1"))return;
var r=new URLSearchParams(location.search).get("ref"),h="";
if(!(r&&/^[a-z0-9_-]{1,24}$/i.test(r))){r="";try{h=new URL(document.referrer).hostname.toLowerCase().replace(/^www\./,"")}catch(e){}
if(!h||/(^|\.)lanternhold\.born2gamellc\.com$|born2develop\.com$/.test(h))return;
var M=[[/reddit\.com$|redd\.it$/,"reddit"],[/itch\.io$|itch\.zone$|hwcdn\.net$/,"itch"],[/newgrounds\.com$|ngfiles\.com$/,"newgrounds"],[/gamejolt\.(com|net)$/,"gamejolt"],[/crazygames\./,"crazygames"],[/facebook\.com$|^fb\.(com|me)$/,"facebook"],[/instagram\.com$/,"instagram"],[/discord(app)?\.com$/,"discord"],[/(^|\.)google\./,"google"],[/bing\.com$/,"bing"],[/duckduckgo\.com$/,"duckduckgo"],[/^t\.co$|^(x|twitter)\.com$/,"x"],[/tiktok\.com$/,"tiktok"],[/youtube\.com$|^youtu\.be$/,"youtube"],[/^war\.born2gamellc\.com$/,"war"],[/born2gamellc\.com$/,"website"]];
for(var i=0;i<M.length&&!r;i++)if(M[i][0].test(h))r=M[i][1];
if(!r)r=("web-"+h.replace(/[^a-z0-9]+/g,"-")).slice(0,24).replace(/-+$/,"")}
ls.setItem("lh_ref",r.toLowerCase())})()}catch(e){}
/* Inside Discord (Activity frame), or localhost with ?discord=mock: load the Discord SDK and the Activity glue (discord/boot.js). */
/* Where the game thinks it runs, shown small on the sign-in form when the page is inside a frame (Discord support, 1 Jan 2027). */
window.LH_WHERE={host:location.hostname,framed:(function(){try{return window.top!==window}catch(e){return true}})(),fid:/[?&]frame_id=/.test(location.search),loader:0};
(function(){var v=((document.currentScript&&document.currentScript.src||'').match(/[?&]v=(\w+)/)||[])[1]||Date.now();
if(/\.discordsays\.com$/.test(location.hostname)||(/^(localhost|127\.0\.0\.1)$/.test(location.hostname)&&/[?&]discord=mock\b/.test(location.search))){window.LH_WHERE.loader=1;document.write('<script src="discord/sdk.js?v='+v+'"><\/script><script src="discord/boot.js?v='+v+'"><\/script>');}
/* Google Fonts on the website only: Discord's frame blocks outside hosts, and discord/boot.js serves the fonts there. */
else document.write('<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">');})();
