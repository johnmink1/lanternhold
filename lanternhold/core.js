/* lh-build 202701021631 */
/* Lanternhold: An Idle Descent — game rules and state (no DOM). v2: party of five, foes strike back, story. */
(function (root) {
  'use strict';

  const VERSION = 2;
  const FOES_PER_FLOOR = 8;
  const BOSS_EVERY = 5;
  const BASE_LANTERN = 30;
  const COST_GROWTH = Math.pow(1.07, 0.4);
  const REKINDLE_FLOOR = 75;
  const PARTY_SIZE = 5;
  const REVIVE_TIME = 15;
  const RETRY_AFTER = 75, WIPE_HOLD = 3;
  const FOE_GAP = 0.75;  // seconds before the next foe steps up, so an overpowered party cannot chain hundreds of kills a second
  const FOE_GAP_MAX = 5000; // ms: any longer wait for the next foe is a clock mistake, never a real gap

  // ---------- classes ----------
  const CLASSES = {
    tank:   { name: 'Tank',        hp: 40, dps: 0.6, armor: 0.35, color: '#9fb6c8',
              ability: { id: 'wall',  name: 'Shield Wall',  cd: 30, dur: 8,  desc: 'Takes 70% less damage for 8s and holds the foe’s attention.' } },
    healer: { name: 'Healer',      hp: 24, dps: 0.3, heal: 1.1, color: '#8fcf6a',
              ability: { id: 'hymn',  name: 'Lantern Hymn', cd: 28, dur: 0,  desc: 'Heals the whole party for 45% and lifts one fallen ally back up.' } },
    rogue:  { name: 'Rogue',       hp: 20, dps: 2.2, dodge: 0.25, color: '#e2c36a',
              ability: { id: 'stab',  name: 'Backstab',     cd: 12, dur: 0,  desc: 'Strikes for 12 seconds’ worth of damage at once.' } },
    mage:   { name: 'Mage',        hp: 16, dps: 1.7, color: '#ff8a5a',
              ability: { id: 'storm', name: 'Ember Storm',  cd: 22, dur: 6,  desc: 'Calls down fire: the Mage deals 4x damage for 6s.' } },
    necro:  { name: 'Necromancer', hp: 20, dps: 1.0, drain: 0.12, color: '#b58cff',
              ability: { id: 'raise', name: 'Raise Dead',   cd: 30, dur: 20, desc: 'Raises 3 skeletons for 20s. They fight and soak up blows.' } },
    // v139 (John, 27 Nov 2026): the first Sigil class. A sidegrade, not an upgrade: a little of tank, healer and fighter,
    // tuned in the sim to reach floor 75 within 5% of the other classes.
    paladin: { name: 'Paladin',    hp: 30, dps: 0.9, armor: 0.2, heal: 0.35, color: '#f3ead0',
              ability: { id: 'oath',  name: 'Oath of Dawn', cd: 30, dur: 6,  desc: 'Heals the party for 25% and the party takes 30% less damage for 6s.' } },
    // v199 (John, 30 Dec 2026: "a ranger (archer), and a bard (party buffs). These need to be unlocked via sigils"): two more
    // Sigil classes, sidegrades like the Paladin. The Ranger marks its prey, so the whole party hits it harder. The Bard hits
    // softly and plays one of three songs (SONGS) for the party all the time; Crescendo makes the song swell for a while.
    ranger: { name: 'Ranger',      hp: 19, dps: 1.7, dodge: 0.1, color: '#a9d46a',
              ability: { id: 'volley', name: 'Marked Volley', cd: 18, dur: 6, desc: 'Strikes for 8 seconds’ worth of damage and marks the foe: it takes 15% more damage for 6s.' } },
    bard:   { name: 'Bard',        hp: 22, dps: 1.0, color: '#ff9fc4',
              ability: { id: 'crescendo', name: 'Crescendo', cd: 30, dur: 8, desc: 'Your song grows to 3 times its strength for 8s, and the party heals for 10%.' } },
  };
  // CLASS_ORDER: the first five classes (story companions, kin traits, loot for an empty party). HERO_CLASSES adds the Sigil
  // classes. PAID_CLASS: Sigil price to PLAY one as your own hero, once per account (wallet item 'cls_<id>'). Since v201
  // anyone can hire them at the Guild Hall: HIRE_CLASSES is what the Hall rolls from, each class equally often.
  const CLASS_ORDER = ['tank', 'healer', 'rogue', 'mage', 'necro'];
  const HERO_CLASSES = CLASS_ORDER.concat(['paladin', 'ranger', 'bard']);
  const HIRE_CLASSES = HERO_CLASSES;
  // Training price step by class (x the companion's base cost). The first five are the old 1 + 0.6 per place in CLASS_ORDER.
  const TRAIN_K = { tank: 1, healer: 1.6, rogue: 2.2, mage: 2.8, necro: 3.4, paladin: 1.6, ranger: 2.2, bard: 2.8 };
  const PAID_CLASS = { paladin: 1000, ranger: 500, bard: 500 };
  const OATH_HEAL = 0.25, OATH_SHIELD = 0.3, OATH_SET = 0.45;
  const VOLLEY_SEC = 8, VOLLEY_MARK = 0.15, VOLLEY_SET = 0.25, SWELL = 3, SWELL_SET = 4, SWELL_HEAL = 0.1;
  // The Bard's songs. One plays at a time while the Bard is on their feet; v is its steady strength, Crescendo multiplies it.
  // Stored as s.song (the id). Songs never stack with another player's: a borrowed Bard brings none (buildCard).
  const SONGS = [
    { id: 'valor',   name: 'Song of Valor',   icon: 'sword',  k: 'pdps',   v: 0.1,   what: 'party damage' },
    { id: 'shelter', name: 'Song of Shelter', icon: 'shield', k: 'guard',  v: 0.08,  what: 'less damage taken' },
    { id: 'solace',  name: 'Song of Solace',  icon: 'cross',  k: 'hregen', v: 0.004, what: 'party healing a second' },
  ];

  // ---------- recruits ----------
  // tier scales stats and cost; later recruits are stronger alternatives.
  const MEMBERS = [
    { id: 'oduya',   name: 'Oduya',     title: 'Covenant Gravewarden', side: 'covenant', cls: 'tank',   tier: 0, hue: 0,    bio: 'Oduya was posted to the Hold by the Iron Covenant twenty years ago and told to hold the stair. Nobody ever came to relieve her, so she never left. She speaks rarely, and only in short orders.', line: 'Iron Covenant to the bone. Has held worse lines than this. Twice.' },
    { id: 'moss',    name: 'Moss',      title: 'Mercy Corps Medic',    side: 'mercy',    cls: 'healer', tier: 0, hue: 0,    bio: 'A Mercy Corps field medic who followed the war underground because that was where people were bleeding. She is kind, stubborn and a little bit frightening with a needle.', line: 'Mercy Corps patches up anyone who bleeds. Even you.' },
    { id: 'kestrel', name: 'Kestrel',   title: 'Unsworn Cutpurse',     side: 'unsworn',  cls: 'rogue',  tier: 0, hue: 0,    bio: "An Unsworn thief from the Hold's lower streets. She came down for the lantern's price and stayed because, for once, nobody was paying her to leave.", line: 'Sworn to no alliance. Loyal to whoever is paying today.' },
    { id: 'wren',    name: 'Wren',      title: 'Ascendancy Apprentice', side: 'radiant', cls: 'mage',   tier: 0, hue: 0,    bio: 'A third-circle scholar of the Radiant Ascendancy, chasing a master who went down a year ago. She is brilliant, impatient, and sets things on fire when she is nervous.', line: 'Radiant Ascendancy scholar. Looking for her master. Burning things meanwhile.' },
    { id: 'vael',    name: 'Vael',      title: 'Tide Deserter',        side: 'tide',     cls: 'necro',  tier: 0, hue: 0,    bio: "Once Wren's master and an Ascendancy researcher. The Rift changed him, the Devouring Tide recruited him, and he walked away from both. The dead listen to him now.", line: 'Walked out of the Devouring Tide. Nobody walks out of the Tide.' },
    { id: 'ashe',    name: 'Sir Ashe',  title: 'Covenant Cinder Knight', side: 'covenant', cls: 'tank', tier: 1, hue: -30,  bio: 'A Covenant knight of the Forge Garrison who held the Cinder Forges alone for forty years. His armour never cooled. Neither did his temper.', line: 'Held the Forges for the Covenant for forty years. Still burning.' },
    { id: 'oracle',  name: 'The Pale Oracle', title: 'Ascendancy Seer', side: 'radiant', cls: 'healer', tier: 1, hue: 160, bio: 'An Ascendancy seer who stayed in the drowned archive to watch the Rift. She has seen most of the ways this ends and chooses to help anyway.', line: 'Has watched the Rift for the Ascendancy since before the war. Knows how this ends.' },
    { id: 'varga',   name: 'Varga',     title: 'Tide Knife for Hire',  side: 'tide',     cls: 'rogue',  tier: 1, hue: 150,  bio: "Kestrel's older sister and a knife for hire who took Tide coin and Thessaly's coin at the same time. Family won in the end, narrowly.", line: 'Kestrel’s sister. Took Tide coin. Charges double for family.' },
    { id: 'brann',   name: 'Brann',     title: 'Covenant Runesmith',   side: 'covenant', cls: 'mage',   tier: 1, hue: 180,  bio: 'The Covenant runesmith who carved the seal-wards around the lantern. He knows exactly what they hold in and is trying to make up for it.', line: 'Carved the seal-wards that keep the Rift shut. Regrets some of them.' },
    { id: 'hollow',  name: 'The Hollow King', title: 'The First Bearer', side: 'unsworn', cls: 'necro', tier: 1, hue: 60, bio: 'The very first lantern-bearer, fed to the seal before the Grand War had a name. He came back hollow and crowned. He wants his name back.', line: 'The first lantern-bearer. Fed to the seal. Came back anyway.' },
    // Unique Legendaries (John, 26 Nov 2026): one of each, found at the Guild Hall, through a side quest, on the
    // adventure or (Thistle) by a rare rescue. Each has a small extra bonus while working their own camp post (UNIQ).
    { id: 'greaves', name: 'Marshal Greaves', title: 'Covenant Drillmaster', side: 'covenant', cls: 'tank', tier: 1, uniq: 1, hue: 20, bio: 'A Covenant drillmaster who trained three generations of stair guards. Retired twice. Bored both times.', line: 'Drills anyone who sits still long enough.' },
    { id: 'alder',   name: 'Sister Alder', title: 'Mercy Corps Field Surgeon', side: 'mercy', cls: 'healer', tier: 1, uniq: 1, hue: 90, bio: 'The Mercy Corps surgeon who runs the aid tents on the Lantern Deep front. She has stitched up soldiers from every banner, sometimes in the same afternoon.', line: 'Has patched up every banner in the war. Twice.' },
    { id: 'pell',    name: 'Tinker Pell', title: 'Unsworn Lockwright', side: 'unsworn', cls: 'rogue', tier: 1, uniq: 1, hue: 200, bio: 'A cheerful Unsworn lockwright who lost her toolkit somewhere below floor sixty. She can open anything, as long as she has her picks back.', line: 'Opens any lock. Asks permission first. Usually.' },
    { id: 'ilse',    name: 'Magister Ilse', title: 'Ascendancy Archivist', side: 'radiant', cls: 'mage', tier: 1, uniq: 1, hue: 260, bio: 'An Ascendancy archivist chasing the torn pages of an old guardian bestiary. Every guardian you fell gives her another page.', line: 'Knows where every guardian is weakest. It is in the footnotes.' },
    { id: 'grimsby', name: 'Grimsby the Lampwright', title: 'Unsworn Lampwright', side: 'unsworn', cls: 'necro', tier: 1, uniq: 1, hue: 110, bio: 'An old lampwright who has lived beside the deep stair longer than anyone remembers. He talks to his lamps. Sometimes they listen.', line: 'Has never let a lamp go out. Not for long.' },
    { id: 'corra',   name: 'Dame Corra', title: 'Covenant Rearguard', side: 'covenant', cls: 'tank', tier: 1, uniq: 1, hue: 330, bio: 'The Covenant knight who walks last in every column. Ambushers who try her once rarely try again.', line: 'Walks at the back so nobody else has to.' },
    { id: 'bramble', name: 'Bramble', title: 'Tide Treasure Hunter', side: 'tide', cls: 'rogue', tier: 1, uniq: 1, hue: 40, bio: 'A Tide treasure hunter who sold maps of the deep vaults to anyone who would pay. Then she found out the maps were right.', line: 'Every locked door is a promise.' },
    { id: 'thistle', name: 'Thistle', title: 'Mercy Corps Scout', side: 'mercy', cls: 'rogue', tier: 1, uniq: 1, hue: 140, bio: 'A Mercy Corps scout who went looking for lost travellers and got caged by a monster instead. If you find him, he will never forget it.', line: 'Finds the lost. Got lost once. Knows how it feels.' },
  ];
  const LORE_COUNT = 10; // the story companions (Full Roster feat); the unique Legendaries come after them
  // The Grand War alliances, as they appear on the Lantern Deep front.
  const SIDES = {
    covenant: { name: 'Iron Covenant',       motto: 'Hold the line.',            color: '#9fb4c8', perk: '+15% party health',  desc: 'Seal the Rift at any cost. The Hold was a Covenant fortress once.' },
    radiant:  { name: 'Radiant Ascendancy',  motto: 'Rise beyond.',              color: '#ffd36b', perk: '+12% party damage',  desc: 'Harness the Rift’s light and climb past what mortals were meant to be.' },
    tide:     { name: 'Devouring Tide',      motto: 'Everything feeds the Tide.', color: '#d06bff', perk: '+15% gold',          desc: 'Open the Rift and let it swallow the Reach. Their warbands own the deep.' },
    mercy:    { name: 'Mercy Corps',         motto: 'No one left in the dark.',  color: '#8fcf6a', perk: '+15% healing',       desc: 'Medics who cross every line of the war. Nobody strikes at the Corps. Mostly.' },
    unsworn:  { name: 'Unsworn',             motto: 'My own banner.',            color: '#c9b38a', perk: '+5% health, damage and gold', desc: 'No alliance, no orders. The Rift does not care whose side you are on.' },
  };
  const SIDE_ORDER = ['covenant', 'radiant', 'tide', 'mercy', 'unsworn'];
  const sideOf = s => (s.hero && s.hero.side) || null;
  // Mercy's Blessing: real-world donations to the Grand War's Mercy Corps light it for every player (the server keeps the clock).
  const MERCY_FX = { gold: 0.10, hp: 0.10, heal: 0.20 };
  const mercyOn = s => !!(s && s.mercy && s.mercy > Date.now());
  // Victor's Banner (John, 24 Nov 2026): heroes under the banner of the alliance that won the last crowned Grand War
  // season (it holds the Nexus) get +8% damage, health, healing and gold, and fallen allies get back up in 10 seconds
  // instead of 15. It lasts until the next season is crowned. The war site's /api/nexus.json decides; the game keeps
  // the answer in s.warWin = { side, season }. The war calls the Ascendancy what the game calls 'radiant'.
  const WARWIN_FX = { dps: 0.08, hp: 0.08, heal: 0.08, gold: 0.08 };
  const WARWIN_REVIVE = 10;
  const WAR_KEY = { covenant: 'covenant', ascendancy: 'radiant', tide: 'tide' };
  const warWinOn = s => !!(s && s.warWin && s.warWin.side && sideOf(s) === s.warWin.side);
  const reviveMs = s => (warWinOn(s) ? WARWIN_REVIVE : REVIVE_TIME) * 1000 * (postOn(s, 'alder') ? 1 - UNIQ_ALDER : 1);
  // v125 Two-Headed Coin (Pip's Curio): a fallen hero has a 25% chance to be back up in 3 seconds.
  const downAt = (s, now) => now + (s && s.hc && !safeOn(s) ? HC_DYING * 1000 : fxOnW(s, 'coin') && Math.random() < 0.25 ? 3000 : reviveMs(s));
  // Banner lantern (John, 2026-11-24): the more Grand War territories your banner holds right now, the bigger its buff:
  // +1% damage, health, healing and gold per territory, up to +15%. s.warLive = { held: { side: n }, total, week } comes
  // from the war site's /api/nexus.json and refreshes every 15 minutes.
  const TERR_PER = 0.01, TERR_MAX = 0.15, TERR_KEYS = { dps: 1, hp: 1, heal: 1, gold: 1 };
  const terrHeld = s => (s && s.warLive && s.warLive.held && s.warLive.held[sideOf(s)]) || 0;
  const terrBonus = s => Math.min(TERR_MAX, TERR_PER * terrHeld(s));
  const sidePerk = (s, k) => sidePerk0(s, k) * (mercyOn(s) ? 1 + (MERCY_FX[k] || 0) : 1) * (warWinOn(s) ? 1 + (WARWIN_FX[k] || 0) : 1) * (TERR_KEYS[k] ? 1 + terrBonus(s) : 1);
  // Banner kin: every other party member who marches under your banner amplifies your banner perk by 40%.
  const KIN_AMP = 0.4;
  const bannerKin = s => { const d = sideOf(s); if (!d || !s.party) return 0; let n = 0; for (const id of s.party) { if (!id || id === 'you') continue; const m = memberById(id); if (m && m.side === d) n++; } return n; };
  const sidePerk0 = (s, k) => { const d = sideOf(s); if (!d) return 1;
    const v = d === 'unsworn' ? (k === 'heal' ? 1 : 1.05) : (({ covenant: { hp: 1.15 }, radiant: { dps: 1.12 }, tide: { gold: 1.15 }, mercy: { heal: 1.15 } }[d][k]) || 1);
    return 1 + (v - 1) * (1 + KIN_AMP * bannerKin(s)); };
  const TIER = [{ cost: 10, stat: 1 }, { cost: 1320, stat: 2.6e4 }];
  const NPC_POWER = 0.7;   // story companions are always weaker than real players' heroes
  const GUEST_SLOTS_SOLO = 0;
  // Dynamic members: your own hero ('you') and other players' heroes recruited from the board.
  const dyn = {};
  function registerHero(s) {
    if (s.hero) dyn.you = { id: 'you', name: s.hero.name, title: (SIDES[s.hero.side] ? SIDES[s.hero.side].name + ' ' : '') + 'Lantern-bearer', cls: s.hero.cls, tier: 0, hue: 0, player: true, line: 'That\u2019s you.' };
    for (const id in s.hires || {}) { const h = s.hires[id]; if (h.m) dyn[id] = npcMember(h.m); }
    for (const g of s.guests || []) dyn[g.id] = { id: g.id, name: g.name, title: 'Recruited player', cls: g.cls, side: g.side || null, tier: 0, hue: 0, player: true, guest: true, line: 'Another delver, lending you their strength.' };
  }
  const memberById = id => dyn[id] || MEMBERS.find(m => m.id === id);
  const isGuest = (s, id) => !!(dyn[id] && dyn[id].guest);
  const MILESTONES = [10, 25, 50, 75, 100, 125, 150, 175, 200, 250, 300, 350, 400, 450, 500, 600, 700, 800, 900, 1000];
  // v175 (John, 23 Dec 2026, after Kyvia's "past level 1000 you get like 5% DPS every 100 levels"): the jumps used to stop
  // at 1,000, so 100 more power levels gave x1.04 damage for 15x the gold. They now go on every 100 power levels.
  for (let t = 1100; t <= 3000; t += 100) MILESTONES.push(t);

  const BIOMES = [
    { name: 'The Lamplit Cellars',     adj: ['Cellar', 'Dusty', 'Damp'],             hue: 0,   bg: ['#2a1d14', '#120c08'], accent: '#e9a447', boss: 'The Cellar Glutton',
      war: { side: 'tide', units: ['Tide Scavenger', 'Tide Looter'] } },
    { name: 'Mosswater Crypts',        adj: ['Mossy', 'Sodden', 'Rotting'],          hue: 70,  bg: ['#16261b', '#080f0a'], accent: '#8fcf6a', boss: 'Grandmother Rot',
      war: { side: 'tide', units: ['Tide Gravehound', 'Rot Acolyte'] } },
    { name: 'The Glimmer Fungus Deep', adj: ['Glowcap', 'Sporeling', 'Lurid'],       hue: 220, bg: ['#1f1530', '#0b0714'], accent: '#c78bff', boss: 'The Mycelial Choir',
      war: { side: 'radiant', units: ['Ascendant Sporecaller', 'Radiant Prospector'] } },
    { name: 'Saltbone Galleries',      adj: ['Salt-crusted', 'Bleached', 'Brittle'], hue: 170, bg: ['#20272b', '#0b0f12'], accent: '#b9d6de', boss: 'Ossuary Prime',
      war: { side: 'covenant', units: ['Lost Covenant Sentry', 'Hollow Warden'] } },
    { name: 'The Cinder Forges',       adj: ['Smouldering', 'Ashen', 'Slag'],        hue: -25, bg: ['#33140c', '#140604'], accent: '#ff7a3d', boss: 'Furnace-Heart',
      war: { side: 'radiant', units: ['Ascendant Forgeborn', 'Radiant War-Engine'] } },
    { name: 'The Drowned Archive',     adj: ['Drowned', 'Brine', 'Pallid'],          hue: 160, bg: ['#0f2130', '#050c14'], accent: '#6cc4e8', boss: 'The Sunken Magister',
      war: { side: 'radiant', units: ['Drowned Adept', 'Ascendant Lightweaver'] } },
    { name: 'Hollow Roots',            adj: ['Rootbound', 'Barkskin', 'Gnarled'],    hue: 40,  bg: ['#22200f', '#0d0c05'], accent: '#d8c26a', boss: 'The Root Mother',
      war: { side: 'tide', units: ['Tide Rootfiend', 'Devourer Brood'] } },
    { name: 'The Starless Vault',      adj: ['Void-touched', 'Starless', 'Umbral'],  hue: 250, bg: ['#141022', '#05040b'], accent: '#9aa6ff', boss: 'The Unlit',
      war: { side: 'tide', units: ['Riftspawn', 'Nyxborn Herald'] } },
    // Below the Vault: the second half of Act One. Each region has its own monster and a signature trick.
    { name: 'The Glass Wastes',       adj: ['Glassy', 'Prismatic', 'Shard-backed'], hue: 190, bg: ['#1a2830', '#070d12'], accent: '#7fd6e8', boss: 'The Glass Regent',
      war: { side: 'radiant', units: ['Radiant Glass-Reaper', 'Ascendant Lens-Mage'] }, foe: { id: 'shard', name: 'Glass Crawler' }, mod: 'ward' },
    { name: 'The Ironbound Bastion',  adj: ['Rusted', 'Iron-sworn', 'Riveted'],     hue: 0,   bg: ['#26241f', '#0c0b09'], accent: '#c9b38a', boss: 'Marshal Ironvow',
      war: { side: 'covenant', units: ['Covenant Holdout', 'Bastion Pikeman'] }, foe: { id: 'sentinel', name: 'Iron Husk' }, mod: 'cleave' },
    { name: 'The Weeping Aqueduct',   adj: ['Weeping', 'Silted', 'Brackish'],       hue: 150, bg: ['#10242a', '#050d10'], accent: '#5fd0c0', boss: 'The Brine Matriarch',
      war: { side: 'tide', units: ['Tide Drinker', 'Devourer Leech'] }, foe: { id: 'eel', name: 'Sluice Eel' }, mod: 'regen' },
    { name: 'The Bone Orchard',       adj: ['Pale', 'Root-white', 'Marrow'],        hue: 30,  bg: ['#2a2620', '#0f0d0a'], accent: '#e8dcc0', boss: 'The Orchard Keeper',
      war: { side: 'tide', units: ['Tide Gravepicker', 'Marrow Brood'] }, foe: { id: 'thorn', name: 'Thornling' }, mod: 'venom' },
    { name: 'Stormglass Spire',       adj: ['Charged', 'Stormlit', 'Humming'],      hue: 210, bg: ['#151a33', '#060813'], accent: '#9ab8ff', boss: 'The Ascendant Prism',
      war: { side: 'radiant', units: ['Ascendant Stormcaller', 'Radiant Spire-Guard'] }, foe: { id: 'prism', name: 'Storm Lens' }, mod: 'swift' },
    { name: 'The Nexus Scar',         adj: ['Scarred', 'Warborn', 'Tri-banner'],    hue: -40, bg: ['#2b1420', '#10060b'], accent: '#ff6a8a', boss: 'The Threefold Warhost',
      war: { side: 'covenant', units: ['Covenant Breacher', 'Bastion Deserter'] }, foe: { id: 'hound', name: 'Rift Hound' }, mod: 'enrage' },
    { name: 'The Rift Threshold',     adj: ['Unmade', 'Starborn', 'Hollow-lit'],    hue: 260, bg: ['#0e0a1f', '#030208'], accent: '#c9a6ff', boss: 'The Lampmother',
      war: { side: 'tide', units: ['Nyxborn Reaver', 'Rift Herald'] }, foe: { id: 'riftling', name: 'Riftling' }, mod: 'ward' },
    // ---------- Act Two: The Keeperless Lantern (floors 151-230, John 30 Nov 2026) ----------
    { name: 'The Lampless Stair',     adj: ['Wickless', 'Guttered', 'Sooted'],      hue: 20,  bg: ['#231a16', '#0b0807'], accent: '#d98c5f', boss: 'The Wick-Eater', act: 2,
      war: { side: 'tide', units: ['Tide Wick-Thief', 'Gutter Brood'] }, mod: 'enrage' },
    { name: 'The Gutterlight Halls',  adj: ['Gutterlit', 'Dripping', 'Amber'],      hue: 35,  bg: ['#2a2212', '#0e0b05'], accent: '#f0c25a', boss: 'Warden-Captain Hesk', act: 2,
      war: { side: 'covenant', units: ['Covenant Lamp-Guard', 'Hall Warden'] }, mod: 'cleave' },
    { name: 'The Murmuring Locks',    adj: ['Murmuring', 'Sluiced', 'Brass-bound'], hue: 175, bg: ['#102528', '#040c0d'], accent: '#5fc7c9', boss: 'The Lockmaster', act: 2,
      war: { side: 'tide', units: ['Tide Lock-Breaker', 'Undertow Brood'] }, mod: 'regen' },
    { name: 'The Cantor Vaults',      adj: ['Chanting', 'Gilded', 'Echoing'],       hue: 280, bg: ['#211633', '#0a0612'], accent: '#d6a6ff', boss: 'The Cantor Unending', act: 2,
      war: { side: 'radiant', units: ['Ascendant Cantor', 'Radiant Vault-Keeper'] }, mod: 'ward' },
    { name: 'The Hollow Court',       adj: ['Courtly', 'Ash-hung', 'Crownless'],    hue: 300, bg: ['#24172a', '#0c060f'], accent: '#c98fd6', boss: 'The Steward of Ash', act: 2,
      war: { side: 'tide', units: ['Tide Courtier', 'Ashen Herald'] }, mod: 'venom' },
    { name: 'The Wardwright’s Gallery', adj: ['Rune-cut', 'Half-carved', 'Chiselled'], hue: 200, bg: ['#162433', '#060b12'], accent: '#7fb8f0', boss: 'The Unfinished Ward', act: 2,
      war: { side: 'covenant', units: ['Covenant Runecarver', 'Gallery Sentinel'] }, mod: 'swift' },
    { name: 'The Nightbloom Fen',     adj: ['Nightbloom', 'Mired', 'Fragrant'],     hue: 320, bg: ['#26132a', '#0d050f'], accent: '#ff8fd0', boss: 'Mother Nightbloom', act: 2,
      war: { side: 'tide', units: ['Tide Fenstalker', 'Bloom Brood'] }, mod: 'venom' },
    { name: 'The Rootgate',           adj: ['Root-veined', 'Nexus-lit', 'Ancient'], hue: 55,  bg: ['#24230f', '#0b0b04'], accent: '#e8d86a', boss: 'The Rootwarden', act: 2,
      war: { side: 'radiant', units: ['Ascendant Rootseeker', 'Radiant Gatebreaker'] }, mod: 'enrage' },
    // ---------- Act Three: The War Comes Down (floors 231-310) ----------
    { name: 'The Marching Stair',     adj: ['Trampled', 'Drum-shaken', 'Banner-hung'], hue: -10, bg: ['#2b1715', '#0f0706'], accent: '#ff8a6a', boss: 'Field-Marshal Corrow', act: 3,
      war: { side: 'covenant', units: ['Covenant Vanguard', 'Iron Drummer'] }, mod: 'cleave' },
    { name: 'The Warrens of the Three Banners', adj: ['Tri-banner', 'Contested', 'Barricaded'], hue: -35, bg: ['#2a1420', '#0e060b'], accent: '#ff7aa0', boss: 'The Banner-Eater', act: 3,
      war: { side: 'tide', units: ['Tide Raider', 'Banner Brood'] }, mod: 'enrage' },
    { name: 'The Lens Foundry',       adj: ['Ground-glass', 'Polished', 'Refracting'], hue: 185, bg: ['#142a30', '#050e11'], accent: '#8fe8f0', boss: 'Grand Lensmaster Ilvar', act: 3,
      war: { side: 'radiant', units: ['Ascendant Lens-Grinder', 'Radiant Glasswright'] }, mod: 'ward' },
    { name: 'The Tidewrack Docks',    adj: ['Tarred', 'Wrecked', 'Rope-strung'],    hue: 160, bg: ['#0f2622', '#040d0b'], accent: '#4fd1a8', boss: 'Admiral Gullet', act: 3,
      war: { side: 'tide', units: ['Tide Corsair', 'Dockside Devourer'] }, mod: 'regen' },
    { name: 'The Forking Dark',       adj: ['Forking', 'Twinned', 'Uncertain'],     hue: 240, bg: ['#151a30', '#05060f'], accent: '#a3b4ff', boss: 'The Two-Road Seer', act: 3,
      war: { side: 'radiant', units: ['Ascendant Pathfinder', 'Radiant Oracle-Guard'] }, mod: 'swift' },
    { name: 'The Sealed Library',     adj: ['Sealed', 'Inked', 'Forbidden'],        hue: 265, bg: ['#1d1530', '#08060f'], accent: '#b89cff', boss: 'The Archivist Below', act: 3,
      war: { side: 'radiant', units: ['Ascendant Archivist', 'Radiant Censor'] }, mod: 'ward' },
    { name: 'The Coinvaults',         adj: ['Coin-heaped', 'Ledgered', 'Gilt'],     hue: 45,  bg: ['#2b2410', '#0f0c04'], accent: '#ffd45a', boss: 'The Tallyman', act: 3,
      war: { side: 'tide', units: ['Tide Paymaster', 'Coin Brood'] }, mod: 'venom' },
    { name: 'The Undercellars',       adj: ['Flooded', 'Oil-black', 'Cracked'],     hue: 10,  bg: ['#261a12', '#0c0805'], accent: '#ffb257', boss: 'The Maw of the Tide', act: 3,
      war: { side: 'tide', units: ['Tide Breacher', 'Devourer Maw'] }, mod: 'enrage' },
    // ---------- Act Four: The Last Surge (floors 311-400) ----------
    { name: 'The Waking Rift',        adj: ['Waking', 'Surging', 'Starlit'],        hue: 255, bg: ['#120e26', '#04030b'], accent: '#b9a6ff', boss: 'The Surgeborn', act: 4,
      war: { side: 'tide', units: ['Nyxborn Surger', 'Rift Herald'] }, mod: 'swift' },
    { name: 'The Unlit’s Throat',     adj: ['Breathless', 'Lightless', 'Hushed'],   hue: 230, bg: ['#0c0d1c', '#020208'], accent: '#8f9cff', boss: 'The Voice of the Unlit', act: 4,
      war: { side: 'tide', units: ['Nyxborn Whisperer', 'Hushed Brood'] }, mod: 'ward' },
    { name: 'The Covenant Deepworks', adj: ['Iron-sealed', 'Bulwarked', 'Oathbound'], hue: 15, bg: ['#26231e', '#0c0b09'], accent: '#e0c48f', boss: 'The Last Marshal', act: 4,
      war: { side: 'covenant', units: ['Covenant Oathkeeper', 'Deepworks Bulwark'] }, mod: 'cleave' },
    { name: 'The Ascendant Ladder',   adj: ['Ascending', 'Blinding', 'Haloed'],     hue: 50,  bg: ['#2a2614', '#0d0c05'], accent: '#fff0a0', boss: 'The Luminary Ascendant', act: 4,
      war: { side: 'radiant', units: ['Ascendant Luminary', 'Radiant Rung-Guard'] }, mod: 'swift' },
    { name: 'The Tide’s Gullet',      adj: ['Gulping', 'Bottomless', 'Brine-dark'], hue: 165, bg: ['#0c2120', '#030a0a'], accent: '#3fc9b0', boss: 'The Devourer Prime', act: 4,
      war: { side: 'tide', units: ['Tide Devourer', 'Gullet Brood'] }, mod: 'regen' },
    { name: 'The Field of Lanterns',  adj: ['Lantern-lit', 'Quiet', 'Remembering'], hue: 30,  bg: ['#2a2218', '#0e0b07'], accent: '#ffc98a', boss: 'The Lantern Shepherd', act: 4,
      war: { side: 'covenant', units: ['Covenant Mourner', 'Lantern Ward'] }, mod: 'venom' },
    { name: 'The Unsworn Roads',      adj: ['Crossroad', 'Toll-marked', 'Wandering'], hue: 90, bg: ['#1c2414', '#080b05'], accent: '#b8e07a', boss: 'The Ferryman of Debts', act: 4,
      war: { side: 'tide', units: ['Tide Toll-Taker', 'Road Brood'] }, mod: 'enrage' },
    { name: 'The Nexus Root',         adj: ['Rooted', 'Nexus-bright', 'Thrumming'], hue: 290, bg: ['#22102a', '#0b040e'], accent: '#e59cff', boss: 'The Rootheart Sentinel', act: 4,
      war: { side: 'radiant', units: ['Ascendant Root-Claimant', 'Radiant Root-Holder'] }, mod: 'ward' },
    { name: 'The Nyx Heart',          adj: ['Heartbeat', 'Rift-born', 'Final'],     hue: 270, bg: ['#160a24', '#05020b'], accent: '#d7b0ff', boss: 'The Nyx Heart', act: 4,
      war: { side: 'tide', units: ['Nyxborn Champion', 'Heartspawn'] }, mod: 'enrage' },
  ];
  // Act One ends with the guardian on this floor.
  // Acts Two to Four (John, 30 Nov 2026: "build in Acts 2 - 4 ... All of these need to open up Dec 4th"). The whole story,
  // floors 151 to STORY_END, opens at ACT_TWO_AT (Fri 4 Dec 2026, midnight Eastern). Admins, and players an admin turns
  // "Full story" on for (wallet item STORY_ITEM), get it early: the page calls setEarly(true). It is never saved, so a
  // save edit cannot open it. Past STORY_END the Eternal Crystal (Eternal mode) goes on forever once a hero opens it.
  const ACT_ONE_END = 150, ACT_TWO_AT = Date.UTC(2026, 11, 4, 5), STORY_END = 400, STORY_ITEM = 'x.story';
  const ACTS = [
    { n: 1, name: 'The First Incursion', a: 1, z: 150 },
    { n: 2, name: 'The Keeperless Lantern', a: 151, z: 230 },
    { n: 3, name: 'The War Comes Down', a: 231, z: 310 },
    { n: 4, name: 'The Last Surge', a: 311, z: 400 },
  ];
  const actOf = f => f > STORY_END ? 5 : (ACTS.find(a => f >= a.a && f <= a.z) || ACTS[0]).n;
  let EARLY = false;
  function setEarly(v) { EARLY = !!v; }
  const isEarly = () => EARLY;
  const actTwoOpen = now => EARLY || (now || Date.now()) >= ACT_TWO_AT;
  // ---------- Eternal mode: the Crystal (John, 30 Nov 2026) ----------
  // After the finale a hero can open the Eternal Crystal instead of starting NP+ or rekindling: floors past STORY_END go on
  // forever, each one harder than the last (crystalHp / crystalAtk on top of the normal curve, and an extra monster trick
  // every CRYSTAL_MOD_EVERY crystal floors). John picked "leaderboard and looks only": the Crystal adds no power. Crystal
  // depth = deepest floor - STORY_END; it ranks on its own leaderboard (the floor the server already keeps).
  const CRYSTAL_HP = 1.02, CRYSTAL_ATK = 1.012, CRYSTAL_MOD_EVERY = 25, CRYSTAL_MARKS = [10, 25, 50, 100, 150, 200, 300, 500];
  const crystalOpen = s => !!(s && s.crystal && s.crystal.at);
  const storyDone = s => !!(s && s.story && STORY.some(b => b.fin && s.story.seen[b.id]));
  const canOpenCrystal = s => !!(s && s.hero) && storyDone(s) && !crystalOpen(s) && actTwoOpen();
  function openCrystal(s, now) { if (!canOpenCrystal(s)) return false; s.crystal = { at: now || Date.now(), best: 0 }; s.lore.crystal = s.lore.crystal || Date.now(); return true; }
  const crystalDepth = f => Math.max(0, (f || 0) - STORY_END);
  // Leaderboard and looks only (John, 30 Nov 2026): Crystal floors pay gold and drop gear as floor STORY_END does.
  const lootF = f => Math.min(f, STORY_END);
  function crystalBest(s, events) {
    if (!crystalOpen(s)) return; const d = crystalDepth(s.maxFloorEver - 1), was = s.crystal.best || 0; if (d <= was) return;
    s.crystal.best = d; const m = CRYSTAL_MARKS.filter(x => x > was && x <= d).pop(); if (m) events && events.push({ type: 'crystalmark', depth: m });
  }
  // How deep a hero may go: Act One's seal before the story opens, the Nyx Heart until the Crystal is opened.
  const floorCap = s => !actTwoOpen() ? ACT_ONE_END : crystalOpen(s) ? Infinity : STORY_END;
  // Monster tricks. Deeper foes carry more of them, and guardians always do past floor 20.
  const MODS = {
    enrage: { name: 'Enrages', desc: 'Hits much harder below 30% health' },
    ward:   { name: 'Warded', desc: 'Raises a magic ward every 12 seconds that soaks up damage' },
    regen:  { name: 'Regenerates', desc: 'Heals itself over time' },
    venom:  { name: 'Venomous', desc: 'Its hits poison, dealing damage over time' },
    cleave: { name: 'Cleaves', desc: 'Its hits also strike the next hero in line' },
    swift:  { name: 'Swift', desc: 'Attacks harder and faster' },
    shield: { name: 'Shielded', desc: 'Fights behind a shield: your party deals far less damage until it breaks. Tap the foe to break it fast; it also wears down on its own' },
  };
  const MOD_KEYS = Object.keys(MODS).filter(k => k !== 'shield');
  // NP+ marks (John, 26 Nov 2026: "in NP+2 the mobs should have resistances"). From NP+NP_MARK_TIER monsters can carry
  // resistances and auras that a party has to be built around: swap classes in, heal through rot, wear Piercing.
  // Kept out of MOD_KEYS so a first playthrough never sees them. Rolled in makeFoe (npMark), used by npMarkMult/npHealCut.
  const NP_MODS = {
    stone:  { name: 'Stoneskin',   desc: 'Hide like rock: Tanks, Rogues, Paladins and Rangers deal 60% less damage to it (Riftfall)' },
    runed:  { name: 'Spellproof',  desc: 'Runes drink magic: Mages, Necromancers, Healers and Bards deal 60% less damage to it (Riftfall)' },
    plague: { name: 'Plague Aura', desc: 'Its rot cuts all healing and life steal on your party by 60% (Riftfall)' },
    iron:   { name: 'Ironclad',    desc: 'Heavy plate: takes only 10% damage from a hero without Piercing. Piercing gear and Rogues break through (90% Piercing lets 91% through), and skeletons use their Necromancer’s Piercing (Riftfall)' },
  };
  Object.assign(MODS, NP_MODS);
  const NP_MOD_KEYS = Object.keys(NP_MODS), NP_MARK_TIER = 2, NP_RESIST = 0.6, NP_PLAGUE = 0.6, NP_IRON = 0.1, ROGUE_PIERCE = 0.25;
  const PHYS_CLS = { tank: 1, rogue: 1, paladin: 1, ranger: 1 }, MAGIC_CLS = { mage: 1, necro: 1, healer: 1, bard: 1 };
  // Shielded foes (John, 2026-11-24): while the shield is up the party deals SHIELD_CUT less damage. Every tap knocks
  // SHIELD_TAP off it (a critical tap twice that), and it wears away by itself in SHIELD_DECAY seconds so idle players
  // are never stuck. Guardians raise it once more at half health.
  const SHIELD_FLOOR = 12, SHIELD_CHANCE = 0.08, SHIELD_BOSS_CHANCE = 0.4, SHIELD_CUT = 0.65, SHIELD_TAP = 0.1, SHIELD_DECAY = { foe: 14, boss: 16 };
  // Special attacks (John, 2026-11-24): guardians, and some monsters, wind up a big move every so often.
  // kind 'all' hits the whole party, 'splash' hits a hero and the ones beside them, 'pos' marks one spot in the line
  // (tanks cannot draw it away). A dot leaves a burn or poison that keeps ticking for DOT_FIGHTS fights.
  const SPECIALS = {
    slam:    { name: 'Ground Slam',     kind: 'all',    mult: 0.24,  cc: 'stun', desc: 'Slams the ground and hits the whole party. Some heroes are stunned' },
    breath:  { name: 'Fire Breath',     kind: 'all',    mult: 0.18,  dot: 'burn',   desc: 'Breathes fire over the whole party and sets them burning' },
    mark:    { name: 'Death Mark',      kind: 'pos',    mult: 1.32,  desc: 'Marks one spot in your line, then strikes it hard. Tanks cannot draw it away' },
    gorge:   { name: 'Belly Flop',      kind: 'splash', mult: 0.72,  cc: 'stun', desc: 'Crashes onto a hero and the heroes beside them and stuns the one it lands on' },
    rotcloud:{ name: 'Rot Cloud',       kind: 'all',    mult: 0.12,  dot: 'poison', desc: 'Breathes rot over the whole party and poisons them' },
    spores:  { name: 'Choking Spores',  kind: 'all',    mult: 0.09, dot: 'poison', desc: 'Fills the air with spores that poison the whole party' },
    bonespear:{ name: 'Bone Spear',     kind: 'pos',    mult: 1.44,  desc: 'Hurls a spear at one spot in your line' },
    magma:   { name: 'Magma Wave',      kind: 'all',    mult: 0.21, dot: 'burn',   desc: 'Floods the floor with magma: hits everyone and burns' },
    tidal:   { name: 'Tidal Crash',     kind: 'all',    mult: 0.3,  cc: 'stun', desc: 'A wall of water hits the whole party. Some heroes are stunned' },
    roots:   { name: 'Grasping Roots',  kind: 'pos',    mult: 0.96,  dot: 'poison', desc: 'Roots burst up under one spot in your line and poison it' },
    void:    { name: 'Void Mark',       kind: 'pos',    mult: 1.56,  desc: 'Marks one spot in your line with the void, then strikes it' },
    shards:  { name: 'Shard Storm',     kind: 'splash', mult: 0.66,  desc: 'Bursts into glass that hits a hero and the heroes beside them' },
    charge:  { name: 'Shield Charge',   kind: 'splash', mult: 0.78,  cc: 'disarm', desc: 'Charges into the line, hitting a hero and the heroes beside them, and knocks the weapon from the one it hits' },
    beam:    { name: 'Prism Beam',      kind: 'pos',    mult: 1.44,  dot: 'burn',   desc: 'Focuses a beam on one spot in your line and burns it' },
    volley:  { name: 'Arrow Volley',    kind: 'all',    mult: 0.21, desc: 'Looses a volley that hits the whole party' },
    eclipse: { name: 'Eclipse',         kind: 'all',    mult: 0.24,  dot: 'burn',   desc: 'Puts out the light: hits everyone and burns' },
    acid:    { name: 'Acid Spit',       kind: 'splash', mult: 0.48,  dot: 'poison', desc: 'Spits acid on a hero and the heroes beside them' },
    dive:    { name: 'Dive',            kind: 'pos',    mult: 0.96,  desc: 'Dives at one spot in your line, often the back' },
    wail:    { name: 'Wail',            kind: 'all',    mult: 0.15, desc: 'A wail that hurts the whole party' },
    venombite:{ name: 'Venom Bite',     kind: 'pos',    mult: 0.72,  dot: 'poison', desc: 'Bites one spot in your line and poisons it' },
    lash:    { name: 'Disarming Lash',  kind: 'pos',    mult: 0.66,  cc: 'disarm', desc: 'Whips one spot in your line and tears the weapon away' },
  };
  // guardian signature moves by region, and the move each guardian body uses on the in-between boss floors
  const BOSS_SPECIAL = ['gorge', 'rotcloud', 'spores', 'bonespear', 'magma', 'tidal', 'roots', 'void', 'shards', 'charge', 'tidal', 'rotcloud', 'beam', 'volley', 'eclipse',
    'magma', 'charge', 'tidal', 'spores', 'eclipse', 'shards', 'rotcloud', 'roots', 'charge', 'volley', 'beam', 'tidal', 'void', 'bonespear', 'gorge', 'magma',
    'void', 'eclipse', 'charge', 'beam', 'rotcloud', 'spores', 'gorge', 'shards', 'eclipse'];
  const BODY_SPECIAL = { golem: 'slam', wyrm: 'breath', lich: 'mark' };
  const FOE_SPECIAL = { slime: 'acid', bat: 'dive', ghost: 'wail', eye: 'mark', shroom: 'spores', rat: 'venombite', thorn: 'lash', eel: 'tidal', sentinel: 'slam', prism: 'beam', hound: 'dive', riftling: 'void', shard: 'shards', beetle: 'charge', crab: 'gorge', moth: 'beam',
    wick: 'breath', bell: 'wail', tome: 'mark', banner: 'charge', maw: 'gorge', foundry: 'beam', nyxling: 'void', toad: 'lash', coffer: 'gorge', cloak: 'wail', stag: 'charge' };
  const SPECIAL_FLOOR = 8, SPECIAL_CHANCE = 0.3, SPECIAL_WARN = 1.5, DOT_FIGHTS = 3;
  const DOTS = { burn: { name: 'Burning', dps: 0.05 }, poison: { name: 'Poisoned', dps: 0.035 } };
  // Who a burn or poison hurts most (John, 2026-11-24): fire eats cloth, plate shrugs some of it off;
  // poison bites everyone harder, except necromancers, who live with rot and mostly ignore it.
  const DOT_VS = { burn: { healer: 2, mage: 2, necro: 2, tank: 0.75 }, poison: { necro: 0.25, tank: 1.25, rogue: 1.25, healer: 1.25, mage: 1.25, paladin: 1.25, ranger: 1.25, bard: 1.25 } };
  const dotMult = (id, k) => { const m = memberById(id); return (m && DOT_VS[k] && DOT_VS[k][m.cls]) || 1; };
  // Stun: the hero cannot attack, heal or use abilities for a few seconds. Disarm: the hero fights with bare hands
  // (35% damage, half healing, no abilities) until it picks its weapon back up. Tanks shake both off twice as fast.
  const CC = { stun: { name: 'Stunned', sec: 3 }, disarm: { name: 'Disarmed', sec: 8, dmg: 0.35, heal: 0.5 } };
  const ccOf = (s, id, now) => { const c = s.cc && s.cc[id]; return c && c.until > (now || s.clock || Date.now()) ? c : null; };
  const stunned = (s, id, now) => { const c = ccOf(s, id, now); return !!(c && c.k === 'stun'); };
  const disarmed = (s, id, now) => { const c = ccOf(s, id, now); return !!(c && c.k === 'disarm'); };
  function addCC(s, id, k, now, events, short) {
    const m = memberById(id); if (!m) return;
    if (m.cls === 'tank' && abilityActive(s, id, now)) return; // Shield Wall holds firm
    let sec = CC[k].sec * (m.cls === 'tank' ? 0.5 : 1) * (short ? 0.67 : 1);
    s.cc = s.cc || {}; const cur = ccOf(s, id, now);
    if (cur && cur.k === 'stun' && k === 'disarm') return; // a stun already holds them; keep it simple
    s.cc[id] = { k, until: now + sec * 1000 }; qEv(s, 'cc');
    events && events.push({ type: 'cc', id, k, sec });
  }
  function rollSpecial(f, boss, elite, sprite, b, r) {
    if (boss) return (f % 10 === 0 && BOSS_SPECIAL[Math.floor((f - 1) / 10) % BOSS_SPECIAL.length]) || BODY_SPECIAL[sprite] || 'slam';
    if (f < SPECIAL_FLOOR) return null;
    if (elite) return r() < 0.6 ? 'volley' : null;
    const sp = FOE_SPECIAL[sprite];
    return sp && r() < SPECIAL_CHANCE ? sp : null;
  }
  const ELITE_CHANCE = 0.12;
  const FOES = [
    { id: 'slime', name: 'Gloop' }, { id: 'rat', name: 'Gnawer' }, { id: 'bat', name: 'Flitterwing' },
    { id: 'skeleton', name: 'Rattlebones' }, { id: 'eye', name: 'Watcher' }, { id: 'shroom', name: 'Capling' }, { id: 'ghost', name: 'Wisp' },
  ];
  const BOSS_SPRITES = ['golem', 'wyrm', 'lich'];
  // Creature home zones (John, 27 Nov 2026): every region has its own roster of 8 creatures, each a variant of one of
  // the drawn bodies (fam). Spawns come from the region's roster ROSTER_HOME of the time, the rest are wanderers from
  // the regions next door. Rarity sets the weight. Bestiary mastery, specials and hunts follow the family (the body).
  // Row: [id, name, fam, rarity c/u/r/v, size s/m/l, overlay, hue (absolute; null = the region's), fluff]
  const ROSTER_HOME = 0.8, RAR_W = { c: 30, u: 14, r: 4, v: 1 }, RAR_NAME = { c: 'Common', u: 'Uncommon', r: 'Rare', v: 'Very rare' };
  const SIZE_X = { s: 0.85, m: 1, l: 1.2 };
  const FAMILY = { slime: 'Gloop', rat: 'Gnawer', bat: 'Flitterwing', skeleton: 'Rattlebones', eye: 'Watcher', shroom: 'Capling', ghost: 'Wisp',
    shard: 'Glass Crawler', sentinel: 'Iron Husk', eel: 'Sluice Eel', thorn: 'Thornling', prism: 'Storm Lens', hound: 'Rift Hound', riftling: 'Riftling',
    beetle: 'Beetle', moth: 'Moth', crab: 'Crab',
    // Acts Two to Four (v146, John 30 Nov 2026: new creatures with new artwork that match the story)
    wick: 'Wickling', bell: 'Cantor Bell', tome: 'Tomeling', banner: 'Warbanner', maw: 'Tidemaw', foundry: 'Foundry Golem', nyxling: 'Nyxling',
    toad: 'Fen Croaker', coffer: 'Coffer', cloak: 'Hollow Cloak', stag: 'Rootstag' };
  const ROSTERS = [
    [ // 0 The Lamplit Cellars
      ['slime', 'Gloop', 'slime', 'c', 'm', '', 0, 'Lamp oil left too long near the Rift grows hungry. Gloops are what it becomes. Harmless alone, ruinous in barrels.'],
      ['rat', 'Gnawer', 'rat', 'c', 'm', '', 0, 'The Hold’s rats went down for the oil and came back up bigger. The Tide uses them as scouts now.'],
      ['wickbeetle', 'Wick Beetle', 'beetle', 'c', 'm', '', 0, 'Beetles that nest in old lamp wicks. Their shells hold a little warmth, so the Hold’s children carry them about in winter.'],
      ['lampmoth', 'Lampmoth', 'moth', 'u', 's', '', 20, 'Lampmoths circle any flame bigger than a candle. They mean no harm, but there are always a great many of them.'],
      ['caskgloop', 'Cask Gloop', 'slime', 'u', 'm', 'plate', 30, 'A Gloop that soaked into a cider cask and kept its shape, hoops and all. It still sloshes when it moves.'],
      ['pantryrobber', 'Pantry Robber', 'rat', 'u', 's', '', 20, 'Small, quick and always carrying something it should not. Every cellar in the Hold has lost a cheese to one.'],
      ['cellarking', 'Cellar King', 'rat', 'r', 'l', 'crown', 0, 'The biggest Gnawer anyone has seen, wearing a thimble for a crown. The others bring it the best crumbs.'],
      ['goldengloop', 'Golden Gloop', 'slime', 'v', 'm', 'spots', -70, 'A Gloop that swallowed a coin purse and turned the colour of it. Delvers say seeing one means the lantern will burn long tonight.'],
    ],
    [ // 1 Mosswater Crypts
      ['ghost', 'Wisp', 'ghost', 'c', 'm', '', 0, 'A wisp is the warmth a person leaves behind. The Pale Oracle says she can tell whose by the colour.'],
      ['boggloop', 'Bog Gloop', 'slime', 'c', 'm', 'moss', null, 'A Gloop that sat in crypt water until moss grew on it. It does not seem to mind.'],
      ['mossbones', 'Mossbones', 'skeleton', 'c', 'm', 'moss', null, 'Old bones wrapped in moss like a blanket. They creak less than other skeletons, and they smell of rain.'],
      ['cryptflitter', 'Crypt Flitter', 'bat', 'u', 's', '', null, 'Little bats that roost in the crypt alcoves. They count delvers as they pass and squeak the total.'],
      ['cryptcrab', 'Crypt Crab', 'crab', 'u', 'm', 'moss', null, 'Shell-backed scuttlers that carry candle stubs on their backs. Nobody knows where they find them.'],
      ['mosswatcher', 'Moss Watcher', 'eye', 'u', 'm', 'moss', null, 'A Watcher grown over with moss, like a stone left in a stream. It still sees everything.'],
      ['lanternwisp', 'Lantern Wisp', 'ghost', 'r', 'l', 'spots', 40, 'A wisp that still remembers holding a light. It drifts ahead of delvers as if showing them the way.'],
      ['rotbloom', 'Rot Bloom', 'shroom', 'v', 'l', 'crown', 60, 'Grandmother Rot’s favourite. It is very old, very slow, and very sure of itself.'],
    ],
    [ // 2 The Glimmer Fungus Deep
      ['shroom', 'Capling', 'shroom', 'c', 'm', '', 0, 'They walk on their roots and sing in a pitch only the dead can hear. The Choir is what happens when enough of them agree.'],
      ['glowcap', 'Glowcap Drifter', 'shroom', 'c', 's', 'spots', null, 'Tiny Caplings that float on their own spores. They glow brighter when they are happy, which is rarely near delvers.'],
      ['sporemoth', 'Spore Moth', 'moth', 'c', 'm', 'spots', null, 'Its wings are dusted with glowing spores. Where it lands, a new Capling sprouts a week later.'],
      ['luridgloop', 'Lurid Gloop', 'slime', 'u', 'm', 'spots', null, 'A Gloop that ate too many glowcaps. Now it lights up the tunnel, which makes it very easy to find.'],
      ['glimmerbeetle', 'Glimmer Beetle', 'beetle', 'u', 'm', 'crystal', null, 'Beetles that grow tiny glass crystals on their backs, like a garden. They are proud of them.'],
      ['sporewing', 'Sporewing', 'bat', 'u', 'm', 'spots', null, 'A Flitterwing that roosts upside down in glowcap fields. It sneezes a lot.'],
      ['sporematron', 'Spore Matron', 'shroom', 'r', 'l', 'moss', 300, 'A Capling as tall as a door. Smaller Caplings sprout from her shoulders and hop off when she walks.'],
      ['choirherald', 'Choir Herald', 'shroom', 'v', 'l', 'crown', 40, 'The voice that leads the Mycelial Choir. When it sings, every Capling on the floor turns to listen.'],
    ],
    [ // 3 Saltbone Galleries
      ['skeleton', 'Rattlebones', 'skeleton', 'c', 'm', '', 0, 'Most wear the tatters of lantern-bearer coats or Covenant iron. Vael says they are not angry. They are lost.'],
      ['saltcrab', 'Salt Crab', 'crab', 'c', 'm', 'barnacle', null, 'Crabs that walked in from an underground sea long gone. They still wave their claws at the tide that is not there.'],
      ['brinebones', 'Brine Bones', 'skeleton', 'c', 'm', 'barnacle', null, 'Skeletons crusted white with salt. They crunch when they walk, so you always hear them coming.'],
      ['bleachwing', 'Bleachwing', 'bat', 'u', 'm', '', 170, 'A Flitterwing bleached pale by the salt air. It is hard to see against the white walls.'],
      ['saltwatcher', 'Salt Watcher', 'eye', 'u', 'm', 'crystal', null, 'Salt crystals grow around this Watcher like frost on a window. It does not blink. None of them do.'],
      ['bonegnawer', 'Bone Gnawer', 'rat', 'u', 'm', '', null, 'Gnawers that moved into the galleries for the bones. They polish each one before they hide it.'],
      ['drummer', 'Covenant Drummer', 'skeleton', 'r', 'l', 'plate', null, 'A skeleton in Covenant iron, still beating time on its ribs. The others march when it plays.'],
      ['gallerywarden', 'Gallery Warden', 'ghost', 'v', 'l', 'chain', 170, 'A wisp wearing chains of salt. It counts every delver who passes and never loses track.'],
    ],
    [ // 4 The Cinder Forges
      ['slaggloop', 'Slag Gloop', 'slime', 'c', 'm', 'ember', null, 'Molten slag that cooled into a Gloop. It is warm to the touch, so please do not touch it.'],
      ['cinderbeetle', 'Cinder Beetle', 'beetle', 'c', 'm', 'ember', null, 'Beetles that eat soot and glow orange from the inside. Forge workers used them as night-lights.'],
      ['ashwing', 'Ashwing', 'bat', 'c', 'm', 'ember', null, 'A Flitterwing that flies through smoke without coughing. Its wings leave little trails of sparks.'],
      ['sootgnawer', 'Soot Gnawer', 'rat', 'u', 'm', '', null, 'Gnawers black with soot from nose to tail. Only their eyes give them away in the dark.'],
      ['kilncrab', 'Kiln Crab', 'crab', 'u', 'm', 'ember', null, 'A crab that lives inside old kilns. Its shell is baked hard as pottery.'],
      ['furnaceeye', 'Furnace Eye', 'eye', 'u', 'm', 'ember', null, 'A Watcher that stares into the forge fires until its eye glows. It is not as scary as it looks. Mostly.'],
      ['forgehand', 'Forge Hand', 'skeleton', 'r', 'l', 'plate', null, 'Bones in a smith’s apron, still hammering on nothing. Ascendancy smiths left it working and never came back.'],
      ['moltenheart', 'Molten Heart', 'slime', 'v', 'l', 'ember', null, 'A Gloop that fell into the Furnace-Heart and climbed back out glowing. It is warm enough to toast bread on.'],
    ],
    [ // 5 The Drowned Archive
      ['eye', 'Watcher', 'eye', 'c', 'm', '', 0, 'Nobody has seen a Watcher blink. Moss thinks they report to the Ascendancy. Kestrel thinks Moss worries too much.'],
      ['inkwisp', 'Inkwisp', 'ghost', 'c', 'm', 'spots', 200, 'Spilled ink from the drowned books that still wants to write. It leaves little letters wherever it floats.'],
      ['archivecrab', 'Archive Crab', 'crab', 'c', 'm', 'barnacle', null, 'Crabs that file things. Nobody knows what they file, or where, but they are very busy.'],
      ['inkgloop', 'Ink Gloop', 'slime', 'u', 'm', '', 200, 'A Gloop made of spilled ink. Delvers who fight one go home with blue hands for a week.'],
      ['pagemoth', 'Page Moth', 'moth', 'u', 'm', '', null, 'Moths that eat old paper and fly in the shapes of the letters they ate.'],
      ['dampflitter', 'Damp Flitter', 'bat', 'u', 's', 'barnacle', null, 'A small, soggy bat. It shakes itself dry on whoever stands nearest.'],
      ['readinglens', 'Reading Lens', 'eye', 'r', 'l', 'crystal', null, 'A Watcher that wears a reading glass. It stares at delvers as if checking their names against a list.'],
      ['sunkenscribe', 'Sunken Scribe', 'ghost', 'v', 'l', 'chain', 140, 'The Sunken Magister’s last apprentice, still taking notes. It writes down everything you do.'],
    ],
    [ // 6 Hollow Roots
      ['bat', 'Flitterwing', 'bat', 'c', 'm', '', 0, 'Drawn to any light. A lantern-bearer learns to love them, because they always fly toward the way out.'],
      ['rootcap', 'Rootcap', 'shroom', 'c', 'm', 'leaf', null, 'A Capling that grew on a tree root instead of the ground. It walks with a slight lean.'],
      ['barkbeetle', 'Bark Beetle', 'beetle', 'c', 'm', 'leaf', null, 'Its shell looks just like bark. Delvers lean on them by accident more often than you would think.'],
      ['rootgnawer', 'Root Gnawer', 'rat', 'u', 'm', 'moss', null, 'Gnawers that chew tunnels through the roots. The Root Mother does not like them at all.'],
      ['hollowmoth', 'Hollow Moth', 'moth', 'u', 'm', 'leaf', null, 'Its wings are shaped like dry leaves. It hides in plain sight until a lantern comes close.'],
      ['sapgloop', 'Sap Gloop', 'slime', 'u', 'm', '', -80, 'Tree sap that wandered off. It is very sticky and very slow, and it smells of honey.'],
      ['knotwatcher', 'Knot Watcher', 'eye', 'r', 'l', 'leaf', null, 'A Watcher that grew inside a knot of old wood. The bark around it is shaped like an eyelid that never closes.'],
      ['rootbloom', 'Root Mother’s Bloom', 'shroom', 'v', 'l', 'crown', 100, 'A flower the Root Mother grew to watch the tunnels for her. It turns to follow anything warm.'],
    ],
    [ // 7 The Starless Vault
      ['voidwatcher', 'Void Watcher', 'eye', 'c', 'm', 'spots', null, 'A Watcher from the dark below the lantern. Its eye shows stars that are not in any sky.'],
      ['umbralwisp', 'Umbral Wisp', 'ghost', 'c', 'm', '', null, 'A wisp so dim you only see it when it passes in front of something brighter.'],
      ['starlessflitter', 'Starless Flitter', 'bat', 'c', 'm', '', null, 'Bats that have never seen daylight, and never will. They are fond of lanterns all the same.'],
      ['nightmoth', 'Night Moth', 'moth', 'u', 'm', 'spots', null, 'Its wings carry little dots of starlight. It is the only moth that flies away from the lantern.'],
      ['umbralgloop', 'Umbral Gloop', 'slime', 'u', 'm', '', null, 'A Gloop of pure shadow. It swallows light the way other Gloops swallow lamp oil.'],
      ['vaultsentry', 'Vault Sentry', 'skeleton', 'u', 'm', 'plate', null, 'A skeleton still guarding a vault door that no longer exists. It takes the job very seriously.'],
      ['starshell', 'Starshell', 'crab', 'r', 'l', 'crystal', null, 'A crab with a shell full of tiny stars. Nobody knows where it found them, and it will not say.'],
      ['lastlight', 'Last Light', 'ghost', 'v', 'l', 'spots', 30, 'A wisp from the very first lantern carried into the Vault. It is the only light the Unlit has never put out.'],
    ],
    [ // 8 The Glass Wastes
      ['shard', 'Glass Crawler', 'shard', 'c', 'm', '', null, 'Splinters of Rift-glass that learned to walk. They reflect the light you carry and throw it back as a ward.'],
      ['prismmite', 'Prism Mite', 'shard', 'c', 's', '', 300, 'Glass Crawlers no bigger than a teacup. They travel in clinking crowds.'],
      ['glassmoth', 'Glass Moth', 'moth', 'c', 'm', 'crystal', null, 'A moth with see-through wings. When it flies past a lantern it throws rainbows on the walls.'],
      ['shardcrab', 'Shard Crab', 'crab', 'u', 'm', 'crystal', null, 'A crab that wears a broken bottle for a shell. It picks a bigger one each year.'],
      ['glassgloop', 'Glass Gloop', 'slime', 'u', 'm', 'crystal', null, 'A Gloop that swallowed so much Rift-glass it started to sparkle. It spits it back out when angry.'],
      ['glintflitter', 'Glint Flitter', 'bat', 'u', 'm', 'crystal', null, 'Bats with glass in their wings. They dive at anything shiny, including your helmet.'],
      ['mirroreye', 'Mirror Eye', 'eye', 'r', 'l', 'crystal', null, 'A Watcher with a mirror for an eye. When it looks at you, you see yourself looking back.'],
      ['facet', 'Regent’s Facet', 'shard', 'v', 'l', 'crown', 40, 'A shard that broke off the Glass Regent. It still thinks it is in charge.'],
    ],
    [ // 9 The Ironbound Bastion
      ['sentinel', 'Iron Husk', 'sentinel', 'c', 'm', '', null, 'Empty Covenant armour, still on patrol. They swing wide, as they were drilled to, and hit whoever stands beside you too.'],
      ['rusthusk', 'Rust Husk', 'sentinel', 'c', 'm', 'chain', null, 'An Iron Husk that has stood in the damp too long. It squeaks at every step.'],
      ['rivetgnawer', 'Rivet Gnawer', 'rat', 'c', 'm', 'plate', null, 'Gnawers that chew the rivets out of old armour and wear the plates themselves.'],
      ['bastionbones', 'Bastion Bones', 'skeleton', 'u', 'm', 'plate', null, 'Covenant soldiers who held the wall until the end, and then kept holding it.'],
      ['ironbeetle', 'Iron Beetle', 'beetle', 'u', 'm', 'plate', null, 'A beetle that grows a shell of real iron. Bastion smiths used to trade them for nails.'],
      ['oathwisp', 'Oath Wisp', 'ghost', 'u', 'm', '', null, 'All that is left of a promise someone made on these walls. It still means to keep it.'],
      ['watchpost', 'Watch-Post Eye', 'eye', 'r', 'l', 'plate', null, 'A Watcher fitted with an iron visor by the Covenant. It was put on guard duty and never relieved.'],
      ['standard', 'Last Standard', 'sentinel', 'v', 'l', 'crown', null, 'An Iron Husk still carrying the Bastion’s banner. It will not lower it for anyone.'],
    ],
    [ // 10 The Weeping Aqueduct
      ['eel', 'Sluice Eel', 'eel', 'c', 'm', '', null, 'They swim up the aqueduct against the current. A cut eel knits itself shut if you let it rest.'],
      ['silteel', 'Silt Eel', 'eel', 'c', 's', '', 30, 'Young eels that hide in the mud of the channels. They nibble boots.'],
      ['aqueductcrab', 'Aqueduct Crab', 'crab', 'c', 'm', 'barnacle', null, 'Crabs that ride the current down the aqueduct and walk all the way back up for another go.'],
      ['brackishgloop', 'Brackish Gloop', 'slime', 'u', 'm', 'barnacle', null, 'A Gloop of salty channel water. Barnacles grow on it, which it finds annoying.'],
      ['dripcap', 'Drip Cap', 'shroom', 'u', 'm', 'moss', null, 'A Capling that grows under the dripping arches. Its spores come out as a fine mist.'],
      ['weepingflitter', 'Weeping Flitter', 'bat', 'u', 'm', '', null, 'A bat that cries like the aqueduct. It is not sad. That is just how it talks.'],
      ['ribboneel', 'Ribbon Eel', 'eel', 'r', 'l', 'spots', 260, 'A long, bright eel that the Brine Matriarch keeps close. It glows when she calls.'],
      ['weepingwisp', 'Weeping Wisp', 'ghost', 'v', 'l', 'spots', 150, 'The sound the aqueduct makes when it weeps. Delvers hear it long before they see it.'],
    ],
    [ // 11 The Bone Orchard
      ['thorn', 'Thornling', 'thorn', 'c', 'm', '', null, 'Seedlings of the Bone Orchard that walked away from their trees. Their barbs carry a slow venom that keeps working after the fight.'],
      ['bramblesprout', 'Bramble Sprout', 'thorn', 'c', 's', 'leaf', null, 'A Thornling only a few days old. It is all prickles and no manners.'],
      ['marrowcap', 'Marrow Cap', 'shroom', 'c', 'm', 'leaf', 0, 'Pale Caplings that grow in the orchard soil. They hum along with the wind through the branches.'],
      ['orchardgnawer', 'Orchard Gnawer', 'rat', 'u', 'm', '', null, 'Gnawers that steal the orchard’s white fruit. The Keeper chases them off with his shears.'],
      ['blossommoth', 'Blossom Moth', 'moth', 'u', 'm', 'leaf', null, 'A moth that looks just like a white blossom until it flies off your shoulder.'],
      ['orchardbones', 'Orchard Bones', 'skeleton', 'u', 'm', 'leaf', null, 'Bones with roots growing through them. They tend the trees and do not like visitors.'],
      ['petalwisp', 'Petal Wisp', 'ghost', 'r', 'l', 'leaf', 320, 'A wisp that wears a crown of petals. It drifts from tree to tree, as if visiting old friends.'],
      ['elderthorn', 'Elder Thorn', 'thorn', 'v', 'l', 'crown', 60, 'The oldest Thornling in the orchard. The others still wait for it before they do anything.'],
    ],
    [ // 12 Stormglass Spire
      ['prism', 'Storm Lens', 'prism', 'c', 'm', '', null, 'Shards of the Spire that caught a lightning stroke and kept it. They strike before you see them move.'],
      ['sparklens', 'Spark Lens', 'prism', 'c', 's', 'spots', 60, 'A small Storm Lens, still learning. It crackles when it is excited, which is always.'],
      ['stormwing', 'Stormwing', 'bat', 'c', 'm', 'spots', null, 'A bat that rides the Spire’s lightning. Its fur stands straight up.'],
      ['thundereye', 'Thunder Eye', 'eye', 'u', 'm', 'spots', null, 'A Watcher charged with storm. When it marks you, your hair stands on end first.'],
      ['staticgloop', 'Static Gloop', 'slime', 'u', 'm', 'spots', null, 'A Gloop full of static. Everything it touches gets a small, annoying shock.'],
      ['boltmoth', 'Bolt Moth', 'moth', 'u', 'm', 'spots', null, 'Moths that fly toward lightning instead of lanterns. Nobody knows how they survive it.'],
      ['chargedshard', 'Charged Shard', 'shard', 'r', 'l', 'spots', null, 'A Glass Crawler that climbed the Spire and got struck. It has been buzzing ever since.'],
      ['choirprism', 'Choir Prism', 'prism', 'v', 'l', 'crown', 300, 'The lens the Spire’s choir tunes to. It hums one note, perfectly, forever.'],
    ],
    [ // 13 The Nexus Scar
      ['hound', 'Rift Hound', 'hound', 'c', 'm', '', null, 'Bred by no alliance, followed by all of them. Wounding one only makes it angry.'],
      ['scarpup', 'Scar Pup', 'hound', 'c', 's', '', null, 'A young Rift Hound. It already growls like a big one, and it is very proud of that.'],
      ['warbornbones', 'Warborn Bones', 'skeleton', 'c', 'm', 'plate', null, 'Skeletons from all three alliances, still fighting each other when nobody is looking.'],
      ['scargnawer', 'Scar Gnawer', 'rat', 'u', 'm', '', null, 'Gnawers that follow the armies for dropped rations. They know every side’s marching songs.'],
      ['bannereye', 'Banner Eye', 'eye', 'u', 'm', '', null, 'A Watcher that floats over the battle lines, keeping score for nobody.'],
      ['scarcap', 'Scar Cap', 'shroom', 'u', 'm', 'ember', null, 'A Capling that grows in scorched ground. Its spores smell of smoke.'],
      ['threefoldhusk', 'Threefold Husk', 'sentinel', 'r', 'l', 'chain', -40, 'Three suits of armour from three alliances, chained into one. They argue about which way to walk.'],
      ['warhosthound', 'Warhost Hound', 'hound', 'v', 'l', 'crown', 40, 'The hound that runs ahead of the Threefold Warhost. Every other hound in the Scar follows it.'],
    ],
    [ // 14 The Rift Threshold
      ['riftling', 'Riftling', 'riftling', 'c', 'm', '', null, 'Small pieces of the Rift that wandered up toward the lantern. They are curious. They are also very hard to hurt.'],
      ['riftmote', 'Rift Mote', 'riftling', 'c', 's', 'spots', null, 'A Riftling so small it fits in a cupped hand. Please do not try.'],
      ['starbornwisp', 'Starborn Wisp', 'ghost', 'c', 'm', 'spots', null, 'A wisp made of starlight from the far side of the Rift. It is a long way from home.'],
      ['riftmoth', 'Rift Moth', 'moth', 'u', 'm', 'spots', null, 'Moths that flew through the Rift and came back strange. Their wings show other places.'],
      ['unmadegloop', 'Unmade Gloop', 'slime', 'u', 'm', 'spots', null, 'A Gloop that is not quite finished. Bits of it flicker in and out.'],
      ['hollowflitter', 'Hollow-lit Flitter', 'bat', 'u', 'm', '', null, 'Bats lit from the inside by Rift light. They look like flying lanterns.'],
      ['thresholdeye', 'Threshold Eye', 'eye', 'r', 'l', 'crystal', null, 'A Watcher that looks through the Rift instead of at you. That is somehow worse.'],
      ['firstspark', 'Firstspark', 'riftling', 'v', 'l', 'crown', 40, 'A Riftling that has almost become a star. It hums a tune every delver seems to know.'],
    ],
    // ---------- Act Two ----------
    [ // 15 The Lampless Stair
      ['wickgnawer', 'Wick Gnawer', 'rat', 'c', 'm', 'ember', null, 'Gnawers that chew lantern wicks for the last of the warmth in them. Their whiskers are always singed.'],
      ['soothbat', 'Soot Flitter', 'bat', 'c', 'm', '', null, 'Bats grown black on lamp smoke. They follow any light down the stair, hoping it is the old one.'],
      ['gutterwisp', 'Guttering Wickling', 'wick', 'c', 'm', 'ember', 0, 'A candle stub that got up and walked when its lamp went out. It flickers when you look at it and steadies when you do not.'],
      ['stairbeetle', 'Stair Beetle', 'beetle', 'u', 'm', 'plate', null, 'Beetles that roll lamp stubs up and down the steps all day. Nobody knows where they are taking them.'],
      ['oilgloop', 'Lamp-oil Gloop', 'slime', 'u', 'm', 'spots', 30, 'A Gloop that slid down from the Hold’s oil stores. It burns if you are careless, and it is always careless.'],
      ['emberwatcher', 'Ember Watcher', 'eye', 'u', 'm', 'ember', null, 'A Watcher that guards the last lit step. It closes its eye when the stair goes dark, and waits.'],
      ['wicklord', 'Wick Lord', 'rat', 'r', 'l', 'crown', 10, 'The biggest of the wick-chewers, crowned with a melted candle. It has eaten more light than any lantern-bearer has carried.'],
      ['lastflame', 'The Last Flame', 'wick', 'v', 'l', 'spots', 40, 'A wickling that burns exactly like the old lantern. Delvers who see it stop, just for a moment, to warm their hands.'],
    ],
    [ // 16 The Gutterlight Halls
      ['amberbones', 'Amber Bones', 'skeleton', 'c', 'm', 'plate', null, 'Covenant guards set in amber where the lantern-light ran down the walls. They crack loose one joint at a time.'],
      ['drippeye', 'Drip Wickling', 'wick', 'c', 'm', '', 20, 'A candle that hangs from the ceiling by its own wax, like a drop of lamp-light about to fall. It never quite does.'],
      ['hallcrab', 'Hall Crab', 'crab', 'c', 'm', 'plate', null, 'Crabs that wear dropped Covenant helmets for shells. They salute, in their way, by clacking.'],
      ['lightmoth', 'Gutter Moth', 'moth', 'u', 'm', 'spots', 40, 'Moths that drink the light running in the gutters. They glow amber for a day afterwards.'],
      ['lampguard', 'Lamp-guard Husk', 'sentinel', 'u', 'l', 'chain', null, 'Empty armour that still walks the halls, lighting lamps that went out a hundred years ago.'],
      ['ambergloop', 'Amber Gloop', 'slime', 'u', 'm', 'crystal', 40, 'A Gloop that set like amber and kept moving anyway. Things are stuck inside it. Some of them are coins.'],
      ['hallmarshal', 'Hall Marshal', 'banner', 'r', 'l', 'plate', 30, 'A Covenant officer’s standard, still giving orders in a voice like a closing door.'],
      ['gildedwarden', 'Gilded Warden', 'skeleton', 'v', 'l', 'crown', 45, 'The oldest guard in the halls, gilded head to toe by a century of dripping light. It has not moved from its post since the lantern was lit.'],
    ],
    [ // 17 The Murmuring Locks
      ['lockeel', 'Lock Eel', 'eel', 'c', 'm', '', null, 'Eels that ride the water through the locks, up and down, all day. They murmur when the gates close.'],
      ['sluicecrab', 'Sluice Crab', 'crab', 'c', 'm', 'barnacle', null, 'Crabs that cling to the lock gates and nip at anything that tries to open them.'],
      ['murmurgloop', 'Murmur Croaker', 'toad', 'c', 'm', 'barnacle', null, 'A toad that sits on the lock gates and croaks back whatever the water whispers.'],
      ['brassbeetle', 'Brass Beetle', 'beetle', 'u', 'm', 'plate', 45, 'Beetles with shells like old brass fittings. Lockkeepers used them to find leaks.'],
      ['undertow', 'Undertow Maw', 'maw', 'u', 'm', 'barnacle', null, 'A maw that waits just under the water with a little light on a stalk. It pulls at ankles, gently at first.'],
      ['locksentry', 'Lock Sentry', 'sentinel', 'u', 'l', 'barnacle', null, 'Armour bolted to the lock wall to guard it, now covered in barnacles and still guarding.'],
      ['gatekeeper', 'The Gatekeeper Eel', 'eel', 'r', 'l', 'chain', 190, 'An eel so long it wraps the whole lock twice. It decides when the gates open, and it is in no hurry.'],
      ['murmurqueen', 'Murmur Queen', 'eel', 'v', 'l', 'crown', 200, 'The voice under every murmur in the locks. When she sings, the water rises to listen.'],
    ],
    [ // 18 The Cantor Vaults
      ['cantorcap', 'Cantor Cap', 'shroom', 'c', 'm', 'spots', null, 'Caplings taught by the Ascendancy to hold a single note for a week. They are very proud and very tired.'],
      ['choirwisp', 'Choir Bell', 'bell', 'c', 'm', '', null, 'A small bell that hums under its breath. Get enough of them together and the walls start to hum back.'],
      ['vaultlens', 'Vault Lens', 'prism', 'c', 'm', '', null, 'A Storm Lens that tunes the cantors’ voices into light. It bends every song into a beam.'],
      ['gildmoth', 'Gilded Moth', 'moth', 'u', 'm', 'crystal', 50, 'Moths with gold-leaf wings, bred to carry hymns between the vaults. They hum in harmony.'],
      ['hymnwatcher', 'Hymn Watcher', 'eye', 'u', 'm', 'crystal', null, 'A Watcher that keeps time for the cantors. It blinks on the beat, the only Watcher that blinks at all.'],
      ['echoshard', 'Echo Crawler', 'shard', 'u', 'm', 'spots', null, 'A Glass Crawler that rings like a bell when struck. Strike it twice and it rings in harmony.'],
      ['precentor', 'The Precentor', 'shroom', 'r', 'l', 'crown', 290, 'The Capling that leads the morning hymn. It has led it every morning for three hundred years.'],
      ['unendingnote', 'The Unending Note', 'bell', 'v', 'l', 'crown', 0, 'A great bell that was struck once, a century ago, and never stopped ringing. Delvers who hear it find themselves humming for days.'],
    ],
    [ // 19 The Hollow Court
      ['courtbones', 'Courtier Bones', 'skeleton', 'c', 'm', 'chain', null, 'Skeletons in court finery, still bowing to a throne nobody sits on.'],
      ['ashwisp', 'Ash Wisp', 'ghost', 'c', 'm', 'ember', null, 'A wisp of a court that burned. It still dances a slow, polite step.'],
      ['courtgnawer', 'Court Gnawer', 'rat', 'c', 'm', '', null, 'Gnawers fat on a banquet that was never cleared. They have very good manners for rats.'],
      ['heraldeye', 'Herald Banner', 'banner', 'u', 'm', 'chain', null, 'A court banner that announces every visitor by a name it remembers wrong.'],
      ['velvetmoth', 'Velvet Moth', 'moth', 'u', 'm', '', 300, 'Moths that ate the court’s tapestries and took on their colours.'],
      ['thronecrab', 'Throne Crab', 'crab', 'u', 'm', 'crown', 300, 'A crab that found a tiny crown and has never once taken it off. The others let it.'],
      ['ashknight', 'Ash Knight', 'sentinel', 'r', 'l', 'ember', 300, 'The Hollow King’s champion, still guarding his chair. It remembers his old name, but it will not say it.'],
      ['emptycrown', 'The Empty Crown', 'cloak', 'v', 'l', 'crown', 300, 'A royal cloak that floats where a king should be, wearing his crown. It tilts, now and then, as if listening.'],
    ],
    [ // 20 The Wardwright's Gallery
      ['runecrawler', 'Rune Crawler', 'shard', 'c', 'm', 'spots', null, 'Glass Crawlers with runes half-carved into their backs. They itch where the carving stopped.'],
      ['chiselrat', 'Chisel Gnawer', 'rat', 'c', 'm', '', null, 'Gnawers that sharpen their teeth on carving stones. Their bite leaves neat little runes.'],
      ['galleryeye', 'Gallery Ledger', 'tome', 'c', 'm', 'crystal', null, 'A book of every ward ever carved here. It flaps along the gallery checking each one for mistakes, and it has found a great many.'],
      ['wardhusk', 'Ward Husk', 'sentinel', 'u', 'l', 'chain', null, 'Armour carved all over with seal-wards, sent to test them by walking into them.'],
      ['runeinkgloop', 'Ink Gloop', 'slime', 'u', 'm', 'spots', 220, 'A Gloop of carving ink that crawled out of its pot. It leaves half-finished runes wherever it goes.'],
      ['dustmoth', 'Stone-dust Moth', 'moth', 'u', 's', '', 200, 'Grey moths that live in the dust of a thousand carved stones. They sneeze runes.'],
      ['mastercarver', 'The Master Carver', 'sentinel', 'r', 'l', 'crown', 210, 'The armour of the wardwright who taught Brann. It is still carving, though its hands are empty.'],
      ['livingward', 'The Living Ward', 'shard', 'v', 'l', 'crown', 220, 'A seal-ward that finished carving itself. It is the only one in the gallery that is not hungry.'],
    ],
    [ // 21 The Nightbloom Fen
      ['bloomcap', 'Nightbloom Cap', 'shroom', 'c', 'm', 'leaf', null, 'Caplings that open only in the dark. They smell lovely, which is exactly the problem.'],
      ['fenthorn', 'Fen Thornling', 'thorn', 'c', 'm', 'leaf', null, 'Thornlings that wandered into the fen and put down shallow roots. Their barbs smell of flowers.'],
      ['mirebeetle', 'Mire Beetle', 'beetle', 'c', 'm', 'moss', null, 'Beetles that carry little gardens of fen moss on their backs.'],
      ['bloommoth', 'Bloom Moth', 'moth', 'u', 'm', 'spots', 330, 'Moths that pollinate the nightblooms by moonlight. Their dust makes delvers sleepy.'],
      ['fenflitter', 'Fen Croaker', 'toad', 'u', 'm', 'leaf', null, 'Toads that sit among the blooms and look like stones until they move.'],
      ['petalgloop', 'Petal Croaker', 'toad', 'u', 'm', 'leaf', 330, 'A fat toad wearing a crown of fallen petals. It is pretty and sticky and does not want to be hugged.'],
      ['thornmatron', 'Thorn Matron', 'thorn', 'r', 'l', 'crown', 320, 'A Thornling as tall as a tree, with blooms for eyes. Every barb in the fen grew from her.'],
      ['moonbloom', 'The Moonbloom', 'shroom', 'v', 'l', 'spots', 280, 'A single flower the size of a tent. It opens once a year. Delvers who see it open never forget the colour.'],
    ],
    [ // 22 The Rootgate
      ['gateroot', 'Gate Thornling', 'thorn', 'c', 'm', 'moss', null, 'Thornlings grown from the great root itself. They are warm, like something alive is underneath.'],
      ['rootwisp', 'Root Wisp', 'ghost', 'c', 'm', 'leaf', null, 'Wisps that travel up and down the root like sap. They glow brighter closer to the Nexus.'],
      ['nexusmote', 'Nexus Mote', 'riftling', 'c', 's', 'spots', 60, 'A Riftling lit gold instead of violet. The Nexus’s light runs in it.'],
      ['rootcrab', 'Root Crab', 'crab', 'u', 'm', 'moss', null, 'Crabs that live between the root’s folds. They are very good at not being found.'],
      ['gatehound', 'Gate Stag', 'stag', 'u', 'm', '', null, 'A stag of living root that sleeps across the gate. It does not need to wake up to stop you.'],
      ['rootwatcher', 'Root Watcher', 'eye', 'u', 'm', 'moss', null, 'A Watcher grown into the root like a knot in wood. It has seen every bearer pass, and every alliance follow.'],
      ['firstroot', 'The First Root', 'stag', 'r', 'l', 'crown', 0, 'The oldest shoot of the great root, walking on four legs. It was here before the Hold, before the lantern, before the war.'],
      ['nexusseed', 'Nexus Seed', 'riftling', 'v', 'l', 'crown', 50, 'A seed of pure Nexus light. Nobody knows what it would grow into, and nobody is brave enough to plant it.'],
    ],
    // ---------- Act Three ----------
    [ // 23 The Marching Stair
      ['drumbones', 'Drum Bones', 'skeleton', 'c', 'm', 'plate', null, 'Skeletons that keep the marching beat. They have not missed a step in years.'],
      ['camphound', 'Camp Hound', 'hound', 'c', 'm', '', null, 'Hounds that follow the armies down the stair for the scraps. Every warband claims them.'],
      ['ration', 'Ration Gnawer', 'rat', 'c', 'm', '', null, 'Gnawers that raid the supply lines. Quartermasters of all three alliances have put a price on them.'],
      ['bannermoth', 'Banner Moth', 'moth', 'u', 'm', 'spots', -10, 'Moths that eat the dye out of war banners, so every flag on the stair is fading.'],
      ['siegebeetle', 'Siege Beetle', 'beetle', 'u', 'l', 'plate', null, 'Beetles big enough to carry supplies, and stubborn enough to carry them the wrong way.'],
      ['vanguardhusk', 'Vanguard Standard', 'banner', 'u', 'l', 'plate', null, 'A Covenant standard sent down first to clear the way. It is still clearing it.'],
      ['warbeast', 'The Warbeast', 'hound', 'r', 'l', 'chain', -20, 'A war-hound bred by all three alliances, in turn. It is loyal to whoever fed it last.'],
      ['ironcolumn', 'The Iron Column', 'sentinel', 'v', 'l', 'crown', -10, 'An entire file of armour welded into one marching soldier. It sings marching songs from all three alliances at once.'],
    ],
    [ // 24 The Warrens of the Three Banners
      ['warrenrat', 'Warren Gnawer', 'rat', 'c', 'm', '', null, 'Gnawers that dug the warrens long before the armies came. Now three flags fly over their tunnels.'],
      ['tribones', 'Tri-banner Bones', 'skeleton', 'c', 'm', 'chain', null, 'Soldiers from three alliances who fell in the same tunnel and got their bones mixed up.'],
      ['barricap', 'Barricade Cap', 'shroom', 'c', 'm', 'moss', null, 'Caplings that grow over the barricades. Both sides think the other planted them.'],
      ['skirmeye', 'Skirmish Eye', 'eye', 'u', 'm', '', -30, 'A Watcher that spies for whichever alliance is winning this hour.'],
      ['warrencrab', 'Warren Crab', 'crab', 'u', 'm', 'plate', null, 'Crabs that wear dented helmets from three different armies, one on top of the other.'],
      ['flagflitter', 'Turncoat Banner', 'banner', 'u', 'm', '', -40, 'A captured banner that changes its colours whenever the fighting turns.'],
      ['bannerhound', 'Banner Hound', 'hound', 'r', 'l', 'crown', -35, 'A hound that tears down every flag it finds. The only soldier in the warrens with no side at all.'],
      ['threecrown', 'Three-Crowned Gnawer', 'rat', 'v', 'l', 'crown', -40, 'A Gnawer wearing three tiny crowns, one for each alliance. It rules the warrens, as far as it is concerned.'],
    ],
    [ // 25 The Lens Foundry
      ['lensshard', 'Lens Crawler', 'shard', 'c', 'm', 'crystal', null, 'Glass Crawlers ground smooth by Ascendancy wheels. Light bends wrong around them.'],
      ['grindbeetle', 'Grinder Beetle', 'beetle', 'c', 'm', 'crystal', null, 'Beetles that polish Rift-glass with their shells. The Foundry pays them in sugar.'],
      ['focusmoth', 'Focus Moth', 'moth', 'c', 'm', 'spots', 190, 'Moths that gather the Foundry’s stray light into one burning point.'],
      ['annealprism', 'Annealed Lens', 'prism', 'u', 'm', 'crystal', null, 'A Storm Lens cooled slowly in the Foundry kilns. It hits slower and much, much harder.'],
      ['glasswatch', 'Lens Grinder', 'foundry', 'u', 'm', 'crystal', null, 'A Foundry golem with a lens where its heart should be. It can see through walls, and it tells the Ascendancy.'],
      ['slaggloopf', 'Glass-slag Gloop', 'slime', 'u', 'm', 'crystal', 180, 'A Gloop of molten glass that never quite cooled. It is beautiful, and it is very hot.'],
      ['riftglass', 'Rift-glass Golem', 'foundry', 'r', 'l', 'crown', 0, 'A Foundry golem built from raw Rift-glass and brass. The Foundry’s best lenses were cut in its chest.'],
      ['perfectlens', 'The Perfect Lens', 'prism', 'v', 'l', 'crown', 170, 'The lens the Ascendancy spent a century grinding. Look through it and you see every sector of the Reach at once.'],
    ],
    [ // 26 The Tidewrack Docks
      ['dockeel', 'Dock Eel', 'eel', 'c', 'm', 'barnacle', null, 'Eels that live under the Tide’s pontoons and eat whatever falls off the barges.'],
      ['wrackcrab', 'Wrack Crab', 'crab', 'c', 'm', 'barnacle', null, 'Crabs that pick through shipwrecks for buttons. They are building something with them.'],
      ['tarloop', 'Tar Gloop', 'slime', 'c', 'm', '', 20, 'A Gloop of ship’s tar. Step in one and you will be there a while.'],
      ['ropebat', 'Rigging Flitter', 'bat', 'u', 'm', '', null, 'Bats that hang in the rigging of underground ships that will never sail anywhere.'],
      ['bargebones', 'Barge Bones', 'skeleton', 'u', 'm', 'barnacle', null, 'Tide oarsmen still rowing barges that sank long ago.'],
      ['lanterneel', 'Lantern Maw', 'maw', 'u', 'm', 'spots', null, 'A maw with a light on a stalk. The Tide uses them to guide barges, and to lure delvers.'],
      ['harbourmaster', 'The Harbourmaster', 'crab', 'r', 'l', 'crown', 160, 'A crab the size of a rowing boat, wearing a Tide officer’s hat. It collects a toll from everything.'],
      ['wreckwyrm', 'The Wreck Eel', 'eel', 'v', 'l', 'chain', 150, 'An eel that swallowed a ship whole and wears its chains. It still has the cargo.'],
    ],
    [ // 27 The Forking Dark
      ['twinwisp', 'Twin Wisp', 'ghost', 'c', 'm', 'spots', null, 'Wisps that split in two at every fork in the tunnel, then argue about which one is real.'],
      ['forkhound', 'Fork Hound', 'hound', 'c', 'm', '', null, 'Hounds that always know which way you will go. They are waiting there already.'],
      ['pathmote', 'Path Mote', 'riftling', 'c', 's', '', null, 'Riftlings that glow brighter down the right road. Nobody has worked out which road that is.'],
      ['seereye', 'Seer’s Eye', 'eye', 'u', 'm', 'crystal', 230, 'A Watcher that sees two futures and cannot decide which to look at.'],
      ['doubtmoth', 'Doubt Moth', 'moth', 'u', 'm', 'spots', 250, 'Moths that flutter between two lights and never land on either.'],
      ['signpost', 'Crossroads Cloak', 'cloak', 'u', 'l', 'chain', null, 'An empty traveller’s cloak at a crossroads, pointing both ways at once.'],
      ['tworoad', 'The Two-Headed Hound', 'hound', 'r', 'l', 'crown', 240, 'A hound with one head on each road. It always wins, because it always went both ways.'],
      ['futurespark', 'The Future Spark', 'riftling', 'v', 'l', 'crown', 230, 'A Riftling from a tomorrow that has not happened yet. It looks at your party like it already knows how this ends.'],
    ],
    [ // 28 The Sealed Library
      ['pagewisp', 'Forbidden Tome', 'tome', 'c', 'm', '', null, 'Books full of words nobody was ever allowed to read. They rustle when they move.'],
      ['inkbeetle', 'Ink Beetle', 'beetle', 'c', 'm', 'spots', 270, 'Beetles that crawl through books and leave little ink trails behind them, like footnotes.'],
      ['bookgnawer', 'Book Gnawer', 'rat', 'c', 'm', '', null, 'Gnawers that ate their way through the forbidden shelves. They know things now, and they hate it.'],
      ['censoreye', 'Censor Eye', 'eye', 'u', 'm', 'chain', 260, 'A Watcher that guards the sealed shelves. It blacks out anything you try to read.'],
      ['vellummoth', 'Vellum Moth', 'moth', 'u', 'm', '', 40, 'Pale moths with words printed on their wings, a sentence each. Catch enough and you can read a page.'],
      ['librarybones', 'Librarian Bones', 'skeleton', 'u', 'm', 'chain', null, 'The library’s last keepers, still shushing anyone who comes in.'],
      ['indexer', 'The Indexer', 'skeleton', 'r', 'l', 'crown', 265, 'A skeleton that knows where every book is shelved. It will tell you, for a price you will not like.'],
      ['lastpage', 'The Last Page', 'tome', 'v', 'l', 'crown', 260, 'The last book of Vael’s research, alive and very anxious to be read.'],
    ],
    [ // 29 The Coinvaults
      ['coingloop', 'Coin Gloop', 'slime', 'c', 'm', 'spots', 45, 'A Gloop that sat on a coin pile so long it turned to gold. It jingles.'],
      ['vaultrat', 'Vault Coffer', 'coffer', 'c', 'm', '', 0, 'Strongboxes that guard the Tide’s gold. They are paid in it, and they never spend it.'],
      ['ledgerbat', 'Ledger Tome', 'tome', 'c', 'm', '', 40, 'Ledgers that fly between the vaults carrying receipts. They lose about half their pages on the way.'],
      ['tallycrab', 'Tally Crab', 'crab', 'u', 'm', 'crown', 45, 'Crabs that count coins with their claws, clack by clack, all day long.'],
      ['giltbeetle', 'Gilt Beetle', 'beetle', 'u', 'm', 'spots', 50, 'Beetles with gold shells. Thieves have tried to steal them. The beetles stole back.'],
      ['debtwisp', 'Debt Wisp', 'ghost', 'u', 'm', 'chain', 45, 'A wisp chained to a debt it can never pay. It follows anyone who owes the Tide money.'],
      ['paymaster', 'The Paymaster', 'sentinel', 'r', 'l', 'crown', 45, 'Tide armour stuffed with coin. It pays every warband in the Deep, and docks their wages.'],
      ['goldengnawer', 'The Golden Gnawer', 'rat', 'v', 'l', 'crown', 50, 'A Gnawer made of solid gold. Kestrel has tried to pocket it four times.'],
    ],
    [ // 30 The Undercellars
      ['floodgloop', 'Flood Gloop', 'slime', 'c', 'm', 'barnacle', null, 'Tide water and lamp oil in one Gloop. It is not supposed to be possible. It does not care.'],
      ['breachrat', 'Breach Gnawer', 'rat', 'c', 'm', '', null, 'Gnawers that came up with the Tide flood. They are frightened, and frightened Gnawers bite.'],
      ['crackbeetle', 'Crack Beetle', 'beetle', 'c', 'm', 'ember', null, 'Beetles that live in the cracks of the lantern’s base. They have never been so busy.'],
      ['blackeel', 'Oil-black Eel', 'eel', 'u', 'm', '', 10, 'Eels that swim through spilled lamp oil. They leave rainbow trails behind them.'],
      ['cellarwisp', 'Cellar Wickling', 'wick', 'u', 'm', 'ember', 0, 'A candle from the Lamplit Cellars, fleeing downward from the flood.'],
      ['maweye', 'Flood Maw', 'maw', 'u', 'm', '', 0, 'A maw that swam up the Tide’s flood into the cellars. It is looking for the lantern.'],
      ['floodking', 'The Flood King', 'rat', 'r', 'l', 'crown', 10, 'The Cellar King’s grandson, come home on a wave of Tide water to reclaim his throne.'],
      ['cracklight', 'The Crack of Light', 'riftling', 'v', 'l', 'crown', 20, 'Light leaking from the cracked lantern, given a body. It is trying to get back inside.'],
    ],
    // ---------- Act Four ----------
    [ // 31 The Waking Rift
      ['surgemote', 'Surge Mote', 'riftling', 'c', 's', 'spots', null, 'Riftlings shaken loose by the surge. There are more of them every hour.'],
      ['wakingwisp', 'Waking Nyxling', 'nyxling', 'c', 'm', 'spots', null, 'Nyxlings that slept in the Rift for a thousand years and have just opened their eyes.'],
      ['starhound', 'Star Hound', 'hound', 'c', 'm', 'spots', null, 'Rift Hounds made of the dark between stars. They run without touching the ground.'],
      ['surgemoth', 'Surge Moth', 'moth', 'u', 'm', 'crystal', null, 'Moths blown in on the surge. Their wings crackle with Rift-light.'],
      ['wakingeye', 'Waking Eye', 'eye', 'u', 'm', 'crystal', null, 'A Watcher that has only just learned to see. It stares at everything, delighted.'],
      ['riftshard', 'Rift Crawler', 'shard', 'u', 'm', 'spots', null, 'Glass Crawlers made of fresh Rift-glass, still warm from the surge.'],
      ['surgeborn', 'Surge Colossus', 'nyxling', 'r', 'l', 'chain', 250, 'A Nyxling grown huge on the surge, still wearing the chains of the old seal.'],
      ['dawnmote', 'The Rift’s First Dawn', 'riftling', 'v', 'l', 'crown', 40, 'The first light that ever came out of the Rift. It is still looking for somewhere to land.'],
    ],
    [ // 32 The Unlit's Throat
      ['hushwisp', 'Hush Nyxling', 'nyxling', 'c', 'm', '', 230, 'Nyxlings that swallow sound. In the Throat, your party cannot hear its own footsteps.'],
      ['breathmote', 'Breath Mote', 'riftling', 'c', 's', '', 230, 'A piece of the Unlit’s breath, small and cold and curious.'],
      ['darkflitter', 'Dark Flitter', 'bat', 'c', 'm', '', 230, 'Bats that fly by the Unlit’s whisper instead of by sound.'],
      ['hushcap', 'Hush Bell', 'bell', 'u', 'm', 'spots', 230, 'A bell that hangs in perfect darkness and rings in perfect silence.'],
      ['voiceeye', 'Voice Watcher', 'eye', 'u', 'm', 'crystal', 220, 'A Watcher that listens instead of looking. It hears what your party is thinking.'],
      ['throathound', 'Throat Hound', 'hound', 'u', 'm', '', 225, 'Hounds that guard the Unlit’s words. They growl in a language nobody has spoken in an age.'],
      ['echoofwords', 'The Echo of Words', 'ghost', 'r', 'l', 'chain', 235, 'Every word the Unlit ever wanted to say, chained into one wisp.'],
      ['firstword', 'The First Word', 'riftling', 'v', 'l', 'crown', 240, 'The first word the Unlit ever spoke. Nobody can repeat it, but everybody understands it.'],
    ],
    [ // 33 The Covenant Deepworks
      ['bulwarkbones', 'Bulwark Bones', 'skeleton', 'c', 'm', 'plate', null, 'Covenant engineers who built the Deepworks and refused to leave it.'],
      ['rivethusk', 'Rivet Husk', 'sentinel', 'c', 'l', 'plate', null, 'Armour riveted into the walls as a last line. It steps out when the line is crossed.'],
      ['shodbeetle', 'Iron-shod Beetle', 'beetle', 'c', 'm', 'plate', 20, 'Beetles that the Covenant shod in iron. They clank in formation.'],
      ['oatheye', 'Oath Banner', 'banner', 'u', 'm', 'plate', null, 'A Deepworks banner that remembers every oath sworn under it, and every one broken.'],
      ['forgecrab', 'Forge Crab', 'crab', 'u', 'm', 'ember', null, 'Crabs that live in the Deepworks forges and come out glowing.'],
      ['sealwisp', 'Seal Wisp', 'ghost', 'u', 'm', 'chain', 20, 'The warmth of Covenant soldiers who held the seal with their own hands.'],
      ['oathkeeper', 'The Oathkeeper', 'sentinel', 'r', 'l', 'crown', 25, 'The armour of the first Covenant soldier to swear "hold the line". It is still holding.'],
      ['ironheart', 'The Iron Heart', 'sentinel', 'v', 'l', 'ember', 15, 'Armour with a forge burning where its heart should be. Every Covenant smith in the Reach dreams of it.'],
    ],
    [ // 34 The Ascendant Ladder
      ['rungwisp', 'Rung Bell', 'bell', 'c', 'm', 'spots', 50, 'Bells hung on every rung of the Ladder. Each one rings a little higher than the last.'],
      ['haloprism', 'Halo Lens', 'prism', 'c', 'm', 'crystal', 50, 'Storm Lenses that ring the Ladder like halos. Each one hums a little higher than the last.'],
      ['lightmote', 'Light Mote', 'riftling', 'c', 's', 'spots', 55, 'Riftlings bleached gold by the Ladder’s glare.'],
      ['ascentmoth', 'Ascent Moth', 'moth', 'u', 'm', 'crystal', 55, 'Moths that fly straight up forever. Some of them have been climbing for years.'],
      ['blindeye', 'Blinding Eye', 'eye', 'u', 'm', 'crystal', 50, 'A Watcher so bright you cannot look at it. That is the point.'],
      ['rungshard', 'Rung Warden', 'foundry', 'u', 'm', 'crystal', 50, 'A brass golem that keeps the rungs in good repair. Step on one it has not checked and it steps back.'],
      ['luminary', 'The Lesser Luminary', 'prism', 'r', 'l', 'crown', 45, 'An Ascendancy scholar who climbed so high he became light. He is not sure it was worth it.'],
      ['topmostrung', 'The Topmost Rung', 'shard', 'v', 'l', 'crown', 55, 'The last step of the Ladder. Nobody who has stood on it has come back down to tell what is above.'],
    ],
    [ // 35 The Tide's Gullet
      ['gulleteel', 'Gullet Eel', 'eel', 'c', 'm', '', null, 'Eels that swim down the Gullet forever and never reach the bottom.'],
      ['brinegloop', 'Deep Brine Gloop', 'slime', 'c', 'm', 'barnacle', null, 'A Gloop of the darkest Tide water. It drinks the light around it.'],
      ['devourcrab', 'Devourer Crab', 'crab', 'c', 'm', 'barnacle', null, 'Crabs that eat anything, including other crabs, including themselves on bad days.'],
      ['hungermoth', 'Hunger Moth', 'moth', 'u', 'm', '', 160, 'Moths that eat light instead of flying to it. Lanterns dim when they pass.'],
      ['tidebones', 'Tide-drowned Bones', 'skeleton', 'u', 'm', 'barnacle', null, 'Bones of every army the Tide has swallowed, still marching downward.'],
      ['gulletwatcher', 'Gullet Maw', 'maw', 'u', 'm', 'barnacle', 170, 'A maw at the bottom of the Gullet, looking up at everything that falls.'],
      ['gorger', 'The Gorger', 'eel', 'r', 'l', 'crown', 165, 'An eel that has eaten a Tide warband, a Covenant fort and an Ascendancy lens. It is still hungry.'],
      ['emptiness', 'The Hunger Itself', 'maw', 'v', 'l', 'crown', 160, 'What is left when the Tide has eaten everything: a mouth, and a little light. It is very quiet, and very patient.'],
    ],
    [ // 36 The Field of Lanterns
      ['lanternmoth', 'Field Lampmoth', 'moth', 'c', 'm', 'spots', 30, 'Lampmoths that circle the field’s lanterns, one moth for each bearer.'],
      ['memorywisp', 'Memory Wisp', 'ghost', 'c', 'm', 'spots', 30, 'The warmth of a bearer who never came home. They are gentle, and a little lost.'],
      ['fieldbeetle', 'Field Beetle', 'beetle', 'c', 'm', 'leaf', 30, 'Beetles that tend the grass around the lanterns, so every one can be seen.'],
      ['mourncap', 'Mourning Cap', 'shroom', 'u', 'm', 'leaf', 25, 'Caplings that grow where bearers fell. They sing the name of whoever is buried beneath them.'],
      ['medicwisp', 'Medic’s Cloak', 'cloak', 'u', 'm', 'leaf', 120, 'Cloaks in Mercy Corps green, still checking every lantern for anyone who can be saved.'],
      ['wardbeetle', 'Lantern Ward', 'beetle', 'u', 'm', 'plate', 30, 'Beetles that carry tiny lanterns on their backs, keeping the field lit.'],
      ['bearersghost', 'The First Bearer', 'cloak', 'r', 'l', 'crown', 35, 'The cloak of the first bearer of all, standing watch over the others. It nods to every delver who passes.'],
      ['everlantern', 'The Everlantern', 'wick', 'v', 'l', 'crown', 35, 'A candle that lit itself from all the lanterns on the field. It burns on nothing at all.'],
    ],
    [ // 37 The Unsworn Roads
      ['tollrat', 'Toll Gnawer', 'rat', 'c', 'm', '', 85, 'Gnawers that charge a crumb to pass. Pay them, it is easier.'],
      ['roadhound', 'Road Hound', 'hound', 'c', 'm', '', 90, 'Hounds that walk the roads between alliances, belonging to none of them.'],
      ['wanderwisp', 'Wanderer’s Cloak', 'cloak', 'c', 'm', 'leaf', 90, 'The cloaks of travellers who swore no oath. They drift wherever they like.'],
      ['peddlercrab', 'Peddler Crab', 'crab', 'u', 'm', 'spots', 85, 'Crabs that carry little packs of goods to trade. Their prices are terrible.'],
      ['milestone', 'Milestone Husk', 'sentinel', 'u', 'l', 'moss', 90, 'Armour that stands at every mile of the Roads, counting how far you have come.'],
      ['roadmoth', 'Road Moth', 'moth', 'u', 'm', 'leaf', 95, 'Moths that follow travellers from one road to the next, hoping for a lantern.'],
      ['ferryhound', 'The Ferry Hound', 'hound', 'r', 'l', 'chain', 80, 'The Ferryman’s hound. It knows every debt on the Roads, and who owes it.'],
      ['freecoin', 'The Free Coin', 'coffer', 'v', 'l', 'crown', 0, 'A strongbox that swallowed a coin nobody owned. It answers to no one, which is the whole idea.'],
    ],
    [ // 38 The Nexus Root
      ['rootmote', 'Root Mote', 'riftling', 'c', 's', 'spots', 290, 'Riftlings lit by the Nexus from below. They hum the same note as the Nexus up top.'],
      ['nexusthorn', 'Nexus Thornling', 'thorn', 'c', 'm', 'crystal', 290, 'Thornlings that grew from the Nexus root itself. Their barbs glow.'],
      ['heartwisp', 'Heartroot Wisp', 'ghost', 'c', 'm', 'crystal', 290, 'Wisps that pulse in time with the Nexus. You can feel the beat in your teeth.'],
      ['nexuseye', 'Nexus Eye', 'eye', 'u', 'm', 'crystal', 300, 'A Watcher that looks up through the root and sees every alliance fighting over it.'],
      ['rootshard', 'Root Crawler', 'shard', 'u', 'm', 'crystal', 290, 'Glass Crawlers grown on the Nexus root like frost.'],
      ['claimhound', 'Claim Banner', 'banner', 'u', 'm', 'chain', 285, 'Banners the alliances planted to stake their claim. Now they guard it from everyone.'],
      ['rootheart', 'The Root Stag', 'stag', 'r', 'l', 'crystal', 290, 'A great stag grown over with Nexus crystal. Nobody remembers which alliance it served.'],
      ['nexusbloom', 'The Nexus Bloom', 'shroom', 'v', 'l', 'crown', 300, 'A Capling that flowered on the root. It sings the song every alliance has been fighting over.'],
    ],
    [ // 39 The Nyx Heart
      ['heartmote', 'Heart Mote', 'riftling', 'c', 's', 'spots', 270, 'Riftlings born with every beat of the Nyx Heart.'],
      ['nyxhound', 'Nyx Hound', 'hound', 'c', 'm', 'spots', 270, 'Hounds of the Heart. They are made of the same dark as the Rift itself.'],
      ['nyxwisp', 'Nyxling', 'nyxling', 'c', 'm', 'spots', 275, 'Little pieces of the Heart’s dark that remember being stars.'],
      ['heartshard', 'Heart Crawler', 'shard', 'u', 'm', 'crystal', 270, 'Glass Crawlers that crack off the Heart with every beat.'],
      ['nyxeye', 'Nyx Eye', 'eye', 'u', 'm', 'crystal', 265, 'A Watcher that has watched the whole war from the inside of the Rift.'],
      ['nyxmoth', 'Nyx Moth', 'moth', 'u', 'm', 'crystal', 280, 'Moths that fly toward the Heart instead of the lantern. Nobody blames them.'],
      ['heartguard', 'Heartguard', 'sentinel', 'r', 'l', 'crown', 270, 'The last armour standing between the Reach and the Heart. It is not sure which side it is guarding.'],
      ['lastspark', 'The Last Spark', 'riftling', 'v', 'l', 'crown', 40, 'The Firstspark, grown up. It hums the same tune, only now you know the words.'],
    ],
  ];
  // Field notes: a second page of lore that opens after enough of a kind are defeated (John, 27 Nov 2026).
  const LORE_AT = { c: 25, u: 10, r: 3, v: 1 };
  // Creature details (John, 27 Nov 2026): defeats needed to learn its strength, then its special attack.
  const REVEAL = { c: [5, 15], u: [3, 6], r: [1, 2], v: [1, 1] };
  const CREATURE_LORE = {
    "slime": "Oduya keeps a bucket by the stair for Gloops. She says the trick is to scoop, not swing.",
    "rat": "Kestrel once trained a Gnawer to fetch coins. It learned, then kept them.",
    "wickbeetle": "When a Wick Beetle\u2019s glow fades, an old lamp somewhere in the Hold has gone out. Children leave crumbs by the cellar door to keep them bright.",
    "lampmoth": "Lampmoth wings leave a fine gold dust. Mercy Corps medics brush it onto bandages, because the moths always find their way back to whoever wears them.",
    "caskgloop": "Nobody admits to leaving the cask open. The cider was very good, everyone agrees.",
    "pantryrobber": "Every Pantry Robber has a hoard. The biggest one ever found held forty spoons, a boot and a Covenant medal.",
    "cellarking": "The thimble crown was Moss\u2019s. She noticed it missing the week she arrived and has decided it looks better on him.",
    "goldengloop": "Old delvers tip their caps when one passes. Nobody remembers who started it, but nobody wants to be the one who stops.",
    "ghost": "Wisps gather where people once sat by a fire. The Mosswater crypts are full of them, which says something kind about whoever was buried there.",
    "boggloop": "Bog Gloops grow a new layer of moss every season. Count the rings and you know how long it has been since anyone came down here.",
    "mossbones": "Vael says these were gardeners. They still tug at weeds when they think no one is looking.",
    "cryptflitter": "Their squeaks match the number of delvers exactly. Mercy Corps scouts use them to check nobody has been left behind.",
    "cryptcrab": "Follow a Crypt Crab long enough and it leads you to a shrine full of candle stubs, each one lit. Nobody has ever seen who lights them.",
    "mosswatcher": "The moss on a Watcher grows only on the side facing the stair. Kestrel says it is watching for something coming down.",
    "lanternwisp": "If a Lantern Wisp drifts ahead of you, follow it. It has never once led a delver the wrong way.",
    "rotbloom": "Grandmother Rot planted it the year the crypts flooded. It has outlived every gardener who tried to dig it up.",
    "shroom": "Caplings sing in rounds. Wren tried to write the tune down and ran out of paper on the third verse.",
    "glowcap": "On quiet nights in the Deep the Glowcap Drifters rise all at once, like lanterns let go on a festival night.",
    "sporemoth": "Spore Moths and Caplings help each other. The moths carry the spores, and the Caplings sing them to sleep.",
    "luridgloop": "Ascendancy prospectors once followed Lurid Gloops to find the richest glowcap beds. The Gloops ate the beds first.",
    "glimmerbeetle": "Each Glimmer Beetle grows crystals in its own colour. Two beetles with the same colour are said to be siblings.",
    "sporewing": "A Sporewing sneeze can start a whole new glowcap patch. The Deep would be much darker without them.",
    "sporematron": "Every Capling in the Deep can trace its roots back to a Spore Matron. They are the grandmothers of the Choir.",
    "choirherald": "The Herald only sings when the whole Choir is listening. Delvers who have heard it say the tune stays with them for days.",
    "skeleton": "Some Rattlebones still carry letters in their coat pockets. Moss reads them out loud before the party moves on.",
    "saltcrab": "Salt Crabs remember the sea that dried up. Hold one to your ear and you can almost hear waves.",
    "brinebones": "The salt keeps them strong. Oduya respects that. She says the Covenant would have liked them.",
    "bleachwing": "Bleachwings are almost invisible against the gallery walls. Delvers learn to listen for the flap instead.",
    "saltwatcher": "The crystals on a Salt Watcher grow a hair\u2019s width each year. The oldest ones look like chandeliers.",
    "bonegnawer": "Bone Gnawers sort their treasure by size. Their nests are tidier than most barracks.",
    "drummer": "The Drummer keeps the old Covenant marching beat. Oduya catches herself stepping in time and frowns about it.",
    "gallerywarden": "The Warden counted every Covenant soldier who walked into the galleries. It is still waiting for the same number to walk out.",
    "slaggloop": "Slag Gloops pool in the forge channels where the metal once ran. They keep the old furnaces warm for nobody.",
    "cinderbeetle": "Forge workers kept Cinder Beetles in glass jars by their beds. Some jars are still glowing, on shelves nobody has dusted in years.",
    "ashwing": "Ashwings nest in chimneys. When the Forges smoke again, it is usually because a flock just landed.",
    "sootgnawer": "Kestrel\u2019s favourite Gnawer. She says anyone who stays that dirty on purpose is a professional.",
    "kilncrab": "Kiln Crabs crack their shells every spring and bake a new one. The old shells make very good bowls.",
    "furnaceeye": "Wren insists the Furnace Eye winked at her. Moss pointed out that Watchers cannot blink. Wren has not let it go.",
    "forgehand": "The Forge Hand is still finishing an order from the Ascendancy. Nobody has the heart to tell it the buyer is gone.",
    "moltenheart": "Mercy Corps cooks have been known to warm a pot of soup beside a sleeping Molten Heart. It does not seem to mind sharing.",
    "eye": "Watchers float in pairs in the Archive, one above each reading table. Whoever studied here was never alone, and never unobserved.",
    "inkwisp": "If you can read what an Inkwisp writes, it is usually a shopping list. The scribes were people too.",
    "archivecrab": "Archive Crabs sort fallen pages by colour, then by size, then start again. They have been at it for a hundred years.",
    "inkgloop": "An Ink Gloop splatter dries into the shape of a word. Wren has collected nine so far and thinks they spell a recipe.",
    "pagemoth": "Catch a Page Moth and its wings show the last book it ate. Most were very boring.",
    "dampflitter": "The Damp Flitter is the only bat in the Archive that likes being wet. The others think it is showing off.",
    "readinglens": "The list the Reading Lens checks is real. It is the Archive\u2019s library card ledger, and almost everyone on it has overdue books.",
    "sunkenscribe": "The Scribe\u2019s notes on your party are surprisingly kind. It underlined the part where you helped someone.",
    "bat": "Flitterwings roost in Hollow Roots by the thousand. At dusk they pour up toward the Hold like smoke going the right way.",
    "rootcap": "Rootcaps lean toward water. Lost delvers have followed them to a spring more than once.",
    "barkbeetle": "Bark Beetles do not mind being leaned on. They just walk off slowly, taking your elbow with them.",
    "rootgnawer": "The Root Mother sends Thornlings after Root Gnawers. The Gnawers send their cousins to the Bone Orchard in return. It has been a long feud.",
    "hollowmoth": "Hollow Moths fall like leaves when a lantern swings past. Delvers who stop to watch say it is the prettiest thing in the Roots.",
    "sapgloop": "A Sap Gloop left in the sun turns into amber. Kestrel sold one to a jeweller and swears it twitched on the counter.",
    "knotwatcher": "The Knot Watcher has been in its tree so long the tree has grown a second ring of bark around it, like a hood.",
    "rootbloom": "The Bloom turns toward anything warm. Delvers who stand very still have watched it follow their lantern across the whole cavern.",
    "voidwatcher": "The stars in a Void Watcher\u2019s eye move. Wren is mapping them, slowly, and refuses to say what she thinks they are.",
    "umbralwisp": "Umbral Wisps are shy. Shade your lantern and they come closer, curious about the people who brought light down here.",
    "starlessflitter": "Starless Flitters cannot see colour. They know your lantern by its warmth, and they are always glad of it.",
    "nightmoth": "Night Moths fly toward the dark because they are carrying starlight to it. At least, that is what the Mercy Corps tells children.",
    "umbralgloop": "An Umbral Gloop that swallows a lantern spits it back out lit. Nobody can explain this.",
    "vaultsentry": "The Sentry asks every delver for the password. Nobody knows it. It lets them through anyway, sighing.",
    "starshell": "Starshells trade stars with each other. The oldest ones have the dimmest stars, because they gave the bright ones away.",
    "lastlight": "The Last Light is small and steady. Delvers who see it say they felt braver for the rest of the delve.",
    "shard": "Glass Crawlers sing when they move, a high clinking note. A whole field of them sounds like wind chimes in a storm.",
    "prismmite": "Prism Mites gather on any shiny surface. A Covenant shield left in the Wastes was found covered in hundreds, like a mosaic.",
    "glassmoth": "A Glass Moth\u2019s rainbows point toward water. In the Wastes, that is the most useful thing a moth can do.",
    "shardcrab": "Shard Crabs carry their old bottles to the young ones when they move house. Nothing in the Wastes goes to waste.",
    "glassgloop": "Ascendancy lens-grinders once harvested Glass Gloops for their polish. The Gloops did not appreciate it.",
    "glintflitter": "Kestrel keeps a pocketful of buttons to throw at Glint Flitters. It works every time.",
    "mirroreye": "Some delvers say the reflection in the Mirror Eye looks a little older. Nobody stays long enough to check.",
    "facet": "The Facet still gives orders in the Regent\u2019s voice. The other Crawlers ignore it, politely.",
    "sentinel": "Iron Husks salute Oduya when she passes. She salutes back, every time, and does not talk about it.",
    "rusthusk": "Rust Husks squeak loudest when it is about to rain on the surface. Bastion soldiers used them as weather vanes.",
    "rivetgnawer": "A Rivet Gnawer in full plate is very proud and very slow. It is hard not to cheer for it.",
    "bastionbones": "Bastion Bones still change the guard at midnight. If you stand on the wall then, one will hand you a spear.",
    "ironbeetle": "Iron Beetles moult once a decade. Bastion smiths used the old shells to patch the gates.",
    "oathwisp": "An Oath Wisp follows anyone who makes a promise on the walls. Be careful what you swear in the Bastion.",
    "watchpost": "The Watch-Post Eye still reports to an officer who left long ago. Every hour it says: all quiet.",
    "standard": "The banner is so faded nobody can read its colours. The Husk carrying it remembers them perfectly.",
    "eel": "Sluice Eels swim up the aqueduct every night and drift back down every morning. It is the most dependable thing in the deep.",
    "silteel": "Silt Eels are harmless, but they do like boots. Mercy Corps medics tie their laces twice down here.",
    "aqueductcrab": "Aqueduct Crabs have worn a groove in the stone from walking back up. It took them three hundred years.",
    "brackishgloop": "Brackish Gloops scrape their barnacles off against the arches. That is why the aqueduct walls are so smooth.",
    "dripcap": "Drip Caps drink so much mist they glow faintly blue. Wren calls them the aqueduct\u2019s night-lights.",
    "weepingflitter": "The Weeping Flitter\u2019s cry is a greeting. Answer it and it will circle you twice before flying off.",
    "ribboneel": "When the Brine Matriarch calls, the Ribbon Eels light the whole channel. It looks like a road made of lanterns.",
    "weepingwisp": "The Weeping Wisp is not sad. Moss thinks it is the aqueduct remembering when it was full of clean water.",
    "thorn": "Thornlings are seedlings that got restless. Plant one in good soil and it will settle down and grow into a tree. Probably.",
    "bramblesprout": "Bramble Sprouts poke delvers for fun. It is how young Thornlings learn what is soft.",
    "marrowcap": "Marrow Caps hum the same note as the orchard wind. On calm days they hum it anyway, so the trees do not feel lonely.",
    "orchardgnawer": "The white fruit of the orchard tastes of honey and chalk. Orchard Gnawers think it is worth any number of shears.",
    "blossommoth": "Blossom Moths only land on people who are standing still. Delvers sometimes stop just to see if one will choose them.",
    "orchardbones": "Orchard Bones water the trees with their own helmets. They have never once missed a day.",
    "petalwisp": "The Petal Wisp visits every tree in the orchard once a year. The trees it visits flower first.",
    "elderthorn": "The Elder Thorn remembers when the orchard was a garden. It is the only one who still calls it that.",
    "prism": "Storm Lenses hum before they strike. Delvers who listen for the hum keep their eyebrows.",
    "sparklens": "Spark Lenses chase each other up and down the Spire like children in a corridor. They leave scorch marks everywhere.",
    "stormwing": "A Stormwing\u2019s fur crackles when it lands. Every other bat in the Spire refuses to roost next to one.",
    "thundereye": "The Thunder Eye\u2019s mark leaves a little star-shaped scorch. Some delvers keep it as a badge.",
    "staticgloop": "Static Gloops stick to the walls by themselves. Ascendancy students used them to hang notes.",
    "boltmoth": "Bolt Moths fly into lightning and come out faster. Nobody has ever caught one, and many have tried.",
    "chargedshard": "The Charged Shard climbed the Spire on purpose. Wren respects that kind of ambition.",
    "choirprism": "The Spire choir tuned to the Prism for a hundred years. When it hums, the whole tower answers.",
    "hound": "Rift Hounds follow whichever army is winning. Lately they have been following the delvers.",
    "scarpup": "Scar Pups chew on dropped banners from every side. They do not care whose colours they ruin.",
    "warbornbones": "Warborn Bones from different alliances fight each other until a delver arrives. Then, for a while, they fight together.",
    "scargnawer": "Scar Gnawers sing the marching songs of all three armies, badly and all at once.",
    "bannereye": "The Banner Eye keeps score for every battle in the Scar. By its count, nobody is winning.",
    "scarcap": "Scar Caps grow where the fighting was worst. Mercy Corps medics say that means even the Scar can heal.",
    "threefoldhusk": "The Threefold Husk argues with itself in three accents. On good days it agrees on which foot to start with.",
    "warhosthound": "Every hound in the Scar follows the Warhost Hound, and the Warhost Hound follows the loudest drum.",
    "riftling": "Riftlings come up toward the lantern to see what light is. Vael says they go back down and tell the others.",
    "riftmote": "Rift Motes gather on lantern glass like moths. Wipe them off gently. They are very young.",
    "starbornwisp": "The Starborn Wisp has seen the far side of the Rift. If you listen closely, it is humming a lullaby from there.",
    "riftmoth": "A Rift Moth\u2019s wings show other places. Delvers have seen meadows, oceans and once, very briefly, the Hold itself.",
    "unmadegloop": "Unmade Gloops flicker between colours they have not chosen yet. Wren is betting on blue.",
    "hollowflitter": "Hollow-lit Flitters guide lost Riftlings back toward the dark. They are kinder than they look.",
    "thresholdeye": "The Threshold Eye has never looked at a delver directly. Moss thinks it is being polite.",
    "firstspark": "The Firstspark\u2019s tune is the one every delver\u2019s mother hummed. Nobody can explain how it knows."
  };
  const CREATURES = [];
  ROSTERS.forEach((list, r) => list.forEach(([id, name, fam, rar, size, ov, hue, text]) => CREATURES.push({ id, name, fam, r, rar, size, ov, hue: hue == null ? null : hue, text, lore: CREATURE_LORE[id] || '' })));
  const creatureById = id => CREATURES.find(c => c.id === id);
  const creatureHue = c => c.hue == null ? BIOMES[c.r].hue : c.hue;
  // Where a creature shows up: its home region, and the regions next door it wanders into.
  const creatureRegions = c => [c.r - 1, c.r + 1].filter(x => x >= 0 && x < ROSTERS.length);
  const rosterOf = f => Math.floor((f - 1) / 10) % ROSTERS.length;
  function pickCreature(f, r) {
    const home = rosterOf(f);
    let rn = home;
    if (r() >= ROSTER_HOME) { const nb = [home - 1, home + 1].filter(x => x >= 0 && x < ROSTERS.length); rn = nb[Math.floor(r() * nb.length)]; }
    const list = CREATURES.filter(c => c.r === rn), tot = list.reduce((a, c) => a + RAR_W[c.rar], 0);
    let x = r() * tot;
    for (const c of list) { x -= RAR_W[c.rar]; if (x < 0) return c; }
    return list[0];
  }
  // Chance that a normal spawn on floor f is this creature (for the Bestiary and the wiki).
  function creatureOdds(c, rn) {
    const share = (from, w) => { const list = CREATURES.filter(x => x.r === from), tot = list.reduce((a, x) => a + RAR_W[x.rar], 0); return w * RAR_W[c.rar] / tot; };
    if (c.r === rn) return share(rn, ROSTER_HOME);
    if (Math.abs(c.r - rn) !== 1) return 0;
    const nb = [rn - 1, rn + 1].filter(x => x >= 0 && x < ROSTERS.length).length;
    return share(c.r, (1 - ROSTER_HOME) / nb);
  }
  // Families that live (home or wandering) somewhere in floors a..b.
  function famsIn(a, b) { const out = new Set(), fl = []; for (let f = Math.max(1, a); f < b; f += 10) fl.push(f); fl.push(Math.max(1, b)); for (const f of fl) { const rn = rosterOf(f); for (const c of CREATURES) if (creatureOdds(c, rn) > 0) out.add(c.fam); } return out; }

  const RELICS = [
    { id: 'locket',   name: "Miner's Locket",          desc: '+6% gold per level',                    per: 0.06 },
    { id: 'crown',    name: 'Ashen Circlet',           desc: '+4% party damage per level',            per: 0.04 },
    { id: 'whet',     name: 'Grim Whetstone',          desc: '+25% strike damage per level',           per: 0.25 },
    { id: 'hourglass',name: 'Cracked Hourglass',       desc: '+10% ability duration per level',        per: 0.10 },
    { id: 'lamp',     name: 'Lamp of the First Delve', desc: '+3s lantern time per level',             per: 3 },
    { id: 'moth',     name: 'Moth-wing Charm',         desc: '+0.1% treasure chest chance per level (max 2%)', per: 0.001 },
    { id: 'ledger',   name: 'Ledger of Old Debts',     desc: '-1% training costs per level (max 25%)', per: 0.01 },
    { id: 'dice',     name: 'Bone Dice',               desc: '+2% critical strike chance per level',   per: 0.02 },
    { id: 'lens',     name: 'Deepglass Lens',          desc: '+6% damage to guardians per level',     per: 0.06 },
    { id: 'heart',    name: 'Ember Heart',             desc: '+5% Embers on rekindle per level',       per: 0.05 },
    { id: 'bell',     name: "Sleepwalker's Bell",      desc: '+8% gold while away per level',         per: 0.08 },
    { id: 'tooth',    name: 'Gilded Rat Tooth',        desc: '+12% gold from chests per level',        per: 0.12 },
    { id: 'ward',     name: 'Wardstone Shard',         desc: '+4% party health per level',            per: 0.04 },
    { id: 'censer',   name: 'Brass Censer',            desc: '+5% healing per level',                 per: 0.05 },
    { id: 'anchor',   name: 'Lodestone Anchor',        desc: '-20% formation shuffle time per level (max 80%)', per: 0.2 },
  ];

  const FEATS = [
    { id: 'f5',    name: 'First Steps',       desc: 'Reach floor 5',              test: s => s.maxFloorEver >= 5 },
    { id: 'f10',   name: 'Below the Cellars', desc: 'Reach floor 10',             test: s => s.maxFloorEver >= 10 },
    { id: 'f25',   name: 'Spore Season',      desc: 'Reach floor 25',             test: s => s.maxFloorEver >= 25 },
    { id: 'f50',   name: 'Through the Fire',  desc: 'Reach floor 50',             test: s => s.maxFloorEver >= 50 },
    { id: 'f81',   name: 'The Lantern’s Secret', desc: 'Reach the Unlit below the Vault', test: s => !!s.story.seen.end },
    { id: 'act1',  name: 'Lampbreaker', desc: 'Finish Act One', test: s => !!s.story.seen.act1 },
    { id: 'f100',  name: 'Iron and Oath', desc: 'Reach floor 100', test: s => s.maxFloorEver >= 100 },
    { id: 'f120',  name: 'Deeper Than Maps',  desc: 'Reach floor 120',            test: s => s.maxFloorEver >= 120 },
    // Acts Two to Four (30 Nov 2026)
    { id: 'f200',  name: 'The Court Remembers', desc: 'Reach floor 200',          test: s => s.maxFloorEver >= 200 },
    { id: 'act2',  name: 'Keeper of the Root', desc: 'Finish Act Two',            test: s => !!s.story.seen.act2 },
    { id: 'f275',  name: 'Between the Banners', desc: 'Reach floor 275',          test: s => s.maxFloorEver >= 275 },
    { id: 'act3',  name: 'The Crack in the Lantern', desc: 'Finish Act Three',    test: s => !!s.story.seen.act3 },
    { id: 'f350',  name: 'Up the Ladder, Down the Gullet', desc: 'Reach floor 350', test: s => s.maxFloorEver >= 350 },
    { id: 'end',   name: 'The Breaking',      desc: 'Finish the story at the Nyx Heart', test: s => storyDone(s) },
    // The Crystal: looks only (John picked it 30 Nov 2026), so these never add the +1% feat damage.
    { id: 'fest_night', name: 'Keeper of the Longest Night', desc: 'Finish the Longest Night festival', look: true, test: () => false },
    { id: 'xmas26', name: 'Twelve Lights', desc: 'Finish the Christmas Road, 2026', look: true, test: () => false },
    { id: 'fest_thaw', name: 'First Thaw', desc: 'Finish the Thaw festival', look: true, test: () => false },
    { id: 'fest_summer', name: 'Ember Games Champion', desc: 'Finish the Midsummer Ember Games', look: true, test: () => false },
    { id: 'fest_harvest', name: 'Last Harvest', desc: 'Finish the Harvest of the Bone Orchard', look: true, test: () => false },
    { id: 'year1', name: 'One Year in the Deep', desc: 'Played Lanternhold in its first year (from Nov 22, 2027)', look: true, test: s => Date.now() >= Date.UTC(2027, 10, 22) && (s.created || Date.now()) < Date.UTC(2027, 10, 22) },
    { id: 'cr10',  name: 'Into the Crystal',  desc: 'Reach crystal depth 10',     look: true, test: s => !!s.crystal && (s.crystal.best || 0) >= 10 },
    { id: 'cr50',  name: 'Facets Without End', desc: 'Reach crystal depth 50',    look: true, test: s => !!s.crystal && (s.crystal.best || 0) >= 50 },
    { id: 'cr100', name: 'Eternal',           desc: 'Reach crystal depth 100',    look: true, test: s => !!s.crystal && (s.crystal.best || 0) >= 100 },
    { id: 'k100',  name: 'Pest Control',      desc: 'Defeat 100 foes',            test: s => s.stats.kills >= 100 },
    { id: 'k5k',   name: 'Monster Ledger',    desc: 'Defeat 5,000 foes',          test: s => s.stats.kills >= 5000 },
    { id: 'b10',   name: 'Giant Slayer',      desc: 'Defeat 10 guardians',        test: s => s.stats.bossKills >= 10 },
    { id: 'c500',  name: 'Busy Hands',        desc: 'Strike 500 times',           test: s => s.stats.clicks >= 500 },
    { id: 'full',  name: 'A Full Table',      desc: 'Fill all five party seats',  test: s => s.party.filter(Boolean).length >= 5 },
    { id: 'h100',  name: 'Veteran',           desc: 'Train a companion to power level 100', test: s => Object.values(s.levels).some(l => l >= 100) },
    { id: 'hall',  name: 'Full Roster',       desc: 'Meet all ten companions',    test: s => s.unlocked.length >= LORE_COUNT || metComps(s).length >= LORE_COUNT },
    { id: 'guest', name: 'Strength in Numbers', desc: 'Recruit another player\u2019s hero', test: s => (s.guests || []).length >= 1 },
    { id: 'heal',  name: 'Not Today',         desc: 'Lift 25 fallen allies with the Lantern Hymn', test: s => s.stats.revives >= 25 },
    { id: 'r1',    name: 'Relighting',        desc: 'Rekindle the lantern once',  test: s => s.stats.rekindles >= 1 },
    { id: 'rel5',  name: 'Curio Cabinet',     desc: 'Find 5 different relics',    test: s => Object.keys(s.relics).length >= 5 },
    { id: 'chest', name: 'Lucky Find',        desc: 'Open 25 treasure chests',    test: s => s.stats.chests >= 25 },
    { id: 'gold',  name: 'Hoarder',           desc: 'Earn 100,000 gold in total', test: s => s.stats.goldEarned >= 1e5 },
    // the hard ones (John, 2026-11-25): several rekindles, top gear, and the Lampmother alone
    { id: 'r5',    name: 'Ash and Ember',     desc: 'Rekindle the lantern 5 times', test: s => s.stats.rekindles >= 5 },
    { id: 'r25',   name: 'The Undying Flame', desc: 'Rekindle the lantern 25 times', test: s => s.stats.rekindles >= 25 },
    { id: 'b500',  name: 'Jailbreaker',       desc: 'Defeat 500 guardians',       test: s => s.stats.bossKills >= 500 },
    { id: 'relall',name: 'Reliquary',         desc: 'Find every relic',           test: s => RELICS.every(r => s.relics[r.id] > 0) },
    { id: 'up10',  name: 'Masterwork',        desc: 'Wear +10 gear in every open slot on your hero', test: s => maxedKit(s, 'you') },
    { id: 'pup10', name: 'Forged Company',    desc: 'Fill all five seats with heroes wearing +10 gear in every open slot', test: s => s.party.filter(Boolean).length >= PARTY_SIZE && s.party.every(id => id && maxedKit(s, id)) },
    { id: 'solo',  name: 'Lone Lantern',      desc: 'Defeat the Lampmother with only your own hero in the party', test: s => (s.stats.soloLamp || 0) >= 1 },
    { id: 'np3',   name: 'Again, and Deeper', desc: 'Start Riftfall 3', test: s => (s.np || 0) >= 3 },
    { id: 'np10',  name: 'Lantern Eternal',   desc: 'Reach the last tier, Riftfall 10',  test: s => (s.np || 0) >= 10 },
    // hidden (John, 26 Nov 2026): only one player can ever hold it. The server records the first to start NP+1
    // and adds the title 't.dawn' to their wallet; loadProfile in ui.js grants the feat from that. Never listed until earned.
    { id: 'dawn',  name: 'The First Dawn',    desc: 'The first delver ever to begin Riftfall 1', hidden: true, test: () => false },
  ];
  const LOOK_FEATS = {}; for (const f of FEATS) if (f.look) LOOK_FEATS[f.id] = 1;
  // every open gear spot on a hero holds an item upgraded to +10
  function maxedKit(s, id) {
    const g = s.gear && s.gear[id]; if (!g) return false;
    const ps = openPos(s, id);
    return ps.length > 0 && ps.every(p => { const it = g[p] && itemOf(s, g[p]); return !!(it && (it.up || 0) >= UP_MAX); });
  }

  // ---------- story ----------
  // Each beat fires once when its condition holds. `join` adds a recruit (and seats them if there is room).
  const STORY = [
    { id: 'intro', ch: 1, when: s => true, title: 'The Last Lantern',
      lines: [
        ['Narrator', 'lamp', 'The Grand War rages across the Shattered Reach. Thirteen sectors burn while the alliances fight over the Nexus. Nobody remembers the Hold.'],
        ['Narrator', 'lamp', 'But under the Hold, the Nyx Rift bled through the stone long ago. A single lantern has kept that wound shut ever since.'],
        ['Old Thessaly', 'lamp', 'The lantern is guttering, child. When it goes out, the Rift opens, and every warband in the Reach will come down my stair to claim it.'],
        ['Old Thessaly', 'lamp', 'Carry this light down. Find what feeds the flame. And take Oduya. The Iron Covenant left her here to hold the line, and she has never once stepped back.'],
        ['Oduya', 'tank', 'Stay behind my shield. Strike when they look at me. Hold the line.'],
      ], join: 'oduya', goal: 'Descend into the Lamplit Cellars' },
    { id: 'moss', ch: 1, when: s => s.maxFloorEver >= 3, title: 'A Voice in the Barrels',
      lines: [
        ['Moss', 'healer', 'Oh, thank the roots. A Tide scavenger chased me into this barrel two days ago. The rats have opinions about me.'],
        ['Moss', 'healer', 'Mercy Corps, field medic. We go wherever the war bleeds, and it is bleeding down here. So are you, by the way. Hold still.'],
      ], join: 'moss', goal: 'Reach floor 5 and face what guards the stair' },
    { id: 'kestrel', ch: 1, when: s => s.maxFloorEver >= 6, title: 'Light Fingers',
      lines: [
        ['Kestrel', 'rogue', 'Lovely lantern. A Tide quartermaster would pay a fortune for it. Shame if someone already had their hand on it.'],
        ['Oduya', 'tank', 'Put it back.'],
        ['Kestrel', 'rogue', 'Fine, fine. I am Unsworn, I go where the coin is. And right now the coin is wherever you lot are going.'],
      ], join: 'kestrel', goal: 'Defeat the Cellar Glutton on floor 10' },
    { id: 'glutton', ch: 1, when: s => s.maxFloorEver >= 11, title: 'What the Glutton Swallowed',
      lines: [
        ['Kestrel', 'rogue', 'Something in its belly... a Tide war-order. "The Hold’s seal weakens. Everything feeds the Tide." They know.'],
        ['Kestrel', 'rogue', 'And this. An old map, signed by a lantern-bearer from forty years ago.'],
        ['Moss', 'healer', 'That name is on the memorial in the Hold. They went down and never came back.'],
        ['Oduya', 'tank', 'Then we are not the first, and the Tide is already below us. Keep moving.'],
      ], goal: 'Push into the Mosswater Crypts' },
    { id: 'wren', ch: 2, when: s => s.maxFloorEver >= 13, title: 'The Apprentice',
      lines: [
        ['Wren', 'mage', 'Do NOT step on the glowing tiles. I spent all morning on those wards.'],
        ['Wren', 'mage', 'Radiant Ascendancy, third circle. My master came down here to study the Rift’s light a year ago. The Ascendancy says the Rift can lift us beyond mortal. I just want him back.'],
        ['Oduya', 'tank', 'The Ascendancy wants the Rift open. The Covenant wants it shut.'],
        ['Kestrel', 'rogue', 'And she sets things on fire, which is the bit that matters. She is coming with us.'],
      ], join: 'wren', goal: 'Reach Grandmother Rot on floor 20' },
    { id: 'rot', ch: 2, when: s => s.maxFloorEver >= 21, title: 'Grandmother Rot',
      lines: [
        ['Moss', 'healer', 'I knew her. She ran the first Mercy Corps tent on this front, before the Tide got to her. She taught me every remedy I know.'],
        ['Moss', 'healer', 'She said the Hold sends people down to keep the lantern lit. I thought she meant they carried oil.'],
        ['Oduya', 'tank', 'What else would they carry?'],
      ], goal: 'Find a way through the Glimmer Fungus Deep' },
    { id: 'vael', ch: 3, when: s => s.maxFloorEver >= 24, title: 'The Starless Walker',
      lines: [
        ['Vael', 'necro', 'You walk loudly for people who want to live. I can help. The dead down here owe me favours.'],
        ['Moss', 'healer', 'That is a Devouring Tide sigil on your cloak. Absolutely not.'],
        ['Vael', 'necro', 'Was. I tore it off once I saw what the Tide does with the Rift. Everything feeds the Tide. I decided I would rather not.'],
        ['Wren', 'mage', '...Master?'],
        ['Vael', 'necro', 'Hello, Wren. You grew up. The Ascendancy sent me to study the Rift. It studied me back. I am sorry I did not write.'],
      ], join: 'vael', goal: 'Silence the Mycelial Choir on floor 30' },
    { id: 'choir', ch: 3, when: s => s.maxFloorEver >= 31, title: 'What the Choir Sang',
      lines: [
        ['Vael', 'necro', 'The spores grow on Rift-light. They remember everyone who passed. They sang the names of the lantern-bearers. All of them.'],
        ['Vael', 'necro', 'None of the names came back up. Not one.'],
        ['Kestrel', 'rogue', 'I liked this job better when it was about gold.'],
      ], goal: 'Cross the Saltbone Galleries' },
    { id: 'bones', ch: 4, when: s => s.maxFloorEver >= 36, title: 'Bones That Speak',
      lines: [
        ['Oduya', 'tank', 'Covenant armour. An entire company of it. They held this gallery to the last soldier.'],
        ['Vael', 'necro', 'Let me ask the bones. Quietly now.'],
        ['A lantern-bearer’s skull', 'necro', 'The lantern is not a light. It is a seal on the Rift. It burns on what is given to it.'],
        ['Oduya', 'tank', 'Given. Or who.'],
      ], goal: 'Defeat Ossuary Prime on floor 40' },
    { id: 'ashe', ch: 5, when: s => s.maxFloorEver >= 42, title: 'The Burning Knight',
      lines: [
        ['Sir Ashe', 'tank', 'Iron Covenant, Forge Garrison. Forty years I have held these forges against Ascendancy war-engines. Thessaly sent me down with a lantern too.'],
        ['Sir Ashe', 'tank', 'She told me I was the last bearer she would ever need. I will walk with you. If she lied to me, I would like to hear her say it.'],
      ], join: 'ashe', goal: 'Put out Furnace-Heart on floor 50' },
    { id: 'oracle', ch: 6, when: s => s.maxFloorEver >= 52, title: 'The Drowned Seer',
      lines: [
        ['The Pale Oracle', 'healer', 'The Ascendancy flooded this archive trying to pry the Rift open from below. I stayed to watch what came through.'],
        ['The Pale Oracle', 'healer', 'I have seen you arrive a hundred times. In most of them you turn back here. In the rest, the one who carries the lantern sits on a throne in the dark.'],
        ['The Pale Oracle', 'healer', 'I will heal you either way. Rise beyond, little bearer.'],
      ], join: 'oracle', goal: 'Face the Sunken Magister on floor 60' },
    { id: 'varga', ch: 7, when: s => s.maxFloorEver >= 63, title: 'Family Business',
      lines: [
        ['Varga', 'rogue', 'Little sister. The Tide paid me to make sure you never reached the Vault. Thessaly paid me to make sure you did.'],
        ['Kestrel', 'rogue', 'And?'],
        ['Varga', 'rogue', 'And they both pay badly. I am switching to family. Mind the roots, they bite.'],
      ], join: 'varga', goal: 'Cut down the Root Mother on floor 70' },
    { id: 'brann', ch: 7, when: s => s.maxFloorEver >= 68, title: 'Runes on the Roots',
      lines: [
        ['Brann', 'mage', 'These seal-wards are mine. The Covenant sent me to carve them for Thessaly before I understood what they hold in, and what they eat.'],
        ['Brann', 'mage', 'Let me help you read them. It is the least I owe.'],
      ], join: 'brann', goal: 'Enter the Starless Vault' },
    { id: 'king', ch: 8, when: s => s.maxFloorEver >= 74, title: 'The Hollow King',
      lines: [
        ['The Hollow King', 'necro', 'So the Lampmother sent another one. Did she tell you I was the monster?'],
        ['The Hollow King', 'necro', 'Every bearer she sends down feeds the seal. Every one keeps the Rift shut, and keeps her young. I was the first she fed it, before the Grand War had a name.'],
        ['Oduya', 'tank', '...Then we have been carrying our own pyre. Holding the line with our own bodies.'],
        ['The Hollow King', 'necro', 'Let me come with you. I want my name back, and she has it.'],
      ], join: 'hollow', goal: 'Reach the Unlit on floor 80' },
    { id: 'end', ch: 8, when: s => s.maxFloorEver >= 81, title: 'The Lantern’s Secret',
      lines: [
        ['The Unlit', 'boss', 'You are the first to reach me with your own light still burning. I am the Nyx Rift’s breath. The Tide wants to drink me. The Ascendancy wants to wear me.'],
        ['Old Thessaly', 'lamp', 'You were not supposed to come this far, child. The seal needs feeding. If it fails, this front falls, and the war comes through the Rift into every sector of the Reach.'],
        ['Wren', 'mage', 'Then we will find it something else to burn.'],
        ['The Unlit', 'boss', 'The seal has a root, far below the Vault. Follow it, and you will find where she plants her bearers.'],
      ], goal: 'Cross the Glass Wastes to floor 90' },
    { id: 'glass', ch: 9, when: s => s.maxFloorEver >= 83, title: 'Below the Bottom of the Map',
      lines: [
        ['Brann', 'mage', 'No map goes below the Vault. Then again, no map admitted the Vault was there.'],
        ['Brann', 'mage', 'This glass is the Rift, cooled. The Ascendancy grinds it into lenses. Whoever rules here sees every sector at once.'],
        ['Kestrel', 'rogue', 'Then let us break the glasses.'],
      ], goal: 'Shatter the Glass Regent on floor 90' },
    { id: 'bastion', ch: 10, when: s => s.maxFloorEver >= 92, title: 'The Iron Covenant Holds',
      lines: [
        ['Oduya', 'tank', 'That is a Covenant banner. The Ironbound Bastion. It fell into the Rift in the first year of the war, and they never stopped holding it.'],
        ['Oduya', 'tank', 'Marshal Ironvow sealed the gates from the inside. Hold the line, he said. He never said for how long.'],
      ], goal: 'Relieve Marshal Ironvow on floor 100' },
    { id: 'aqueduct', ch: 11, when: s => s.maxFloorEver >= 102, title: 'Where the Tide Drinks',
      lines: [
        ['Varga', 'rogue', 'The Tide built this aqueduct to drink the Rift dry. Every drop that runs here was somebody’s warmth.'],
        ['Moss', 'healer', 'Mercy Corps markers on the walls. Someone was still triaging the wounded down here. They held out longer than anyone should have.'],
      ], goal: 'Drain the Brine Matriarch on floor 110' },
    { id: 'orchard', ch: 12, when: s => s.maxFloorEver >= 112, title: 'The Bone Orchard',
      lines: [
        ['The Hollow King', 'necro', 'These trees grow from the bearers she fed. I can hear every one of them.'],
        ['The Hollow King', 'necro', 'Corvane. That was my name. It is carved into the third root. Thank you, bearer. I will carry it the rest of the way.'],
      ], goal: 'Lay the Orchard Keeper to rest on floor 120' },
    { id: 'spire', ch: 13, when: s => s.maxFloorEver >= 122, title: 'Stormglass',
      lines: [
        ['Wren', 'mage', 'My master’s spire. The Radiant Ascendancy has pulled light out of the Rift from up here for years.'],
        ['Wren', 'mage', 'If they master the Rift, they rule every sector of the Reach. I used to think that was the whole point of the war.'],
      ], goal: 'Break the Ascendant Prism on floor 130' },
    { id: 'scar', ch: 14, when: s => s.maxFloorEver >= 132, title: 'The Nexus Scar',
      lines: [
        ['Narrator', 'lamp', 'Here the Nexus runs close enough to touch. All three alliances have warbands in the scar, and none of them is winning.'],
        ['The Pale Oracle', 'healer', 'This is the moment I saw. One road ends on a throne in the dark. The other ends with the lantern breaking.'],
      ], goal: 'Survive the Threefold Warhost on floor 140' },
    { id: 'threshold', ch: 15, when: s => s.maxFloorEver >= 142, title: 'The Rift Threshold',
      lines: [
        ['Old Thessaly', 'lamp', 'You should have stayed in the cellars, child. Every seal needs a keeper. I was going to let you choose to become one.'],
        ['Kestrel', 'rogue', 'We are choosing. Just not the way you hoped.'],
      ], goal: 'Face the Lampmother on floor 150' },
    { id: 'act1', ch: 15, when: s => s.maxFloorEver >= 151, title: 'The Lampmother Falls',
      lines: [
        ['The Lampmother', 'lamp', 'Without me the seal breaks at the next surge. The Rift will open into every sector of the Reach. Is that what you wanted?'],
        ['The Unlit', 'boss', 'It wanted to breathe. Now it will.'],
        ['Narrator', 'lamp', 'End of Act One. The seal still holds, for now. Below the Threshold a stair goes down that no map has ever shown.'],
      ], goal: 'Descend the Lampless Stair' },
    // ---------- Act Two: The Keeperless Lantern (John, 30 Nov 2026) ----------
    { id: 'warden', ch: 16, act: 2, when: s => s.maxFloorEver >= 152, title: 'The Keeperless Lantern',
      lines: [
        ['Narrator', 'lamp', 'Act Two. Without its Lampmother the lantern gutters, and the whole Hold can see it from the square.'],
        ['Oduya', 'tank', 'The town held a vote while we were down here. They want you to keep the lantern. They are calling you Warden.'],
        ['Kestrel', 'rogue', 'Congratulations. The job pays nothing and the last one tried to feed us to a lamp.'],
        ['Moss', 'healer', 'Then we do it differently. Nobody gets fed to anything. We find another way to keep it lit.'],
        ['The Hollow King', 'necro', 'There is a stair below the Threshold that she never let anyone walk. Whatever she was hiding, it is down there.'],
      ], goal: 'Descend the Lampless Stair to floor 160' },
    { id: 'wickeater', ch: 16, act: 2, when: s => s.maxFloorEver >= 161, title: 'The Last Wick',
      lines: [
        ['Varga', 'rogue', 'It ate the wick. The actual wick. That thing has been chewing on the lantern from underneath for years.'],
        ['Brann', 'mage', 'And the flame is still burning without it. That should not be possible. Unless the light never came from the wick at all.'],
        ['Oduya', 'tank', 'Then where does it come from?'],
        ['Brann', 'mage', 'Below. Keep going.'],
      ], goal: 'Walk the Gutterlight Halls' },
    { id: 'hesk', ch: 17, act: 2, when: s => s.maxFloorEver >= 163, title: 'Captain of the Halls',
      lines: [
        ['Warden-Captain Hesk', 'tank', 'Halt. These halls are the Lampmother’s. Nobody walks them without her word.'],
        ['Oduya', 'tank', 'She is gone, Captain. We were there.'],
        ['Warden-Captain Hesk', 'tank', 'Then you will forgive me if I need to see it for myself. Draw.'],
      ], goal: 'Get past Warden-Captain Hesk on floor 170' },
    { id: 'locks', ch: 18, act: 2, when: s => s.maxFloorEver >= 172, title: 'Carving Without Feeding',
      lines: [
        ['Brann', 'mage', 'I carved these wards to eat bearers. I want to carve new ones that eat nothing at all.'],
        ['Wren', 'mage', 'A seal that feeds on nothing would be the greatest working in the Reach. The Ascendancy says it is impossible.'],
        ['Brann', 'mage', 'The Ascendancy also said there was nothing below the Vault. Hold the lock gates. I need a quiet hour and a very sharp chisel.'],
      ], goal: 'Open the Murmuring Locks to floor 180' },
    { id: 'cantor', ch: 19, act: 2, when: s => s.maxFloorEver >= 182, title: 'The Singing Vaults',
      lines: [
        ['Wren', 'mage', 'My teachers sang here. They thought if the Rift heard the right song it would open like a door.'],
        ['Vael', 'necro', 'It heard. It sang back. That is how I ended up with the dead for company.'],
        ['The Pale Oracle', 'healer', 'One of the songs is about you, Warden. It does not end yet. That is a good sign.'],
      ], goal: 'Silence the Cantor Unending on floor 190' },
    { id: 'court', ch: 20, act: 2, when: s => s.maxFloorEver >= 192, title: 'The Court Without a King',
      lines: [
        ['The Hollow King', 'necro', 'I know this hall. The banquet was for me. I left in the middle of it to carry a lantern down a stair.'],
        ['The Hollow King', 'necro', 'Corvane, they called me. King of nothing but a tear in the ground. I was going to be gone an hour.'],
        ['Moss', 'healer', 'You are home now. Late, but home.'],
      ], goal: 'Lay the Steward of Ash to rest on floor 200' },
    { id: 'gallery', ch: 21, act: 2, when: s => s.maxFloorEver >= 202, title: 'The Wardwright’s Notes',
      lines: [
        ['Brann', 'mage', 'My teacher’s gallery. Every ward I ever carved, she drew here first. And look. A note in the margin, in her hand.'],
        ['Brann', 'mage', '"A seal can be fed by light freely given. It does not need a life. It needs a promise." She knew. She knew all along.'],
        ['Kestrel', 'rogue', 'Freely given light. So, what, we ask nicely?'],
        ['Brann', 'mage', 'We ask everyone. Every alliance. That is the hard part.'],
      ], goal: 'Break the Unfinished Ward on floor 210' },
    { id: 'fen', ch: 22, act: 2, when: s => s.maxFloorEver >= 212, title: 'Flowers in the Dark',
      lines: [
        ['Varga', 'rogue', 'Tide scouts everywhere in this fen. They are not fighting. They are mapping.'],
        ['Kestrel', 'rogue', 'Mapping what?'],
        ['Varga', 'rogue', 'The way up. Not to the Hold. Past it. To the Nexus.'],
      ], goal: 'Uproot Mother Nightbloom on floor 220' },
    { id: 'rootgate', ch: 23, act: 2, when: s => s.maxFloorEver >= 222, title: 'Where the First Lantern Was Lit',
      lines: [
        ['The Hollow King', 'necro', 'Here. I remember now. This is where I lit the first lantern. Not up in the Hold. Here, at the root.'],
        ['The Hollow King', 'necro', 'Thessaly carried the flame up the stair and built the Hold around it, so nobody would ever come looking down here.'],
        ['Wren', 'mage', 'Looking for what?'],
        ['The Hollow King', 'necro', 'For the tree. Put your hand on the root, Warden. Feel which way it runs.'],
      ], goal: 'Face the Rootwarden on floor 230' },
    { id: 'act2', ch: 23, act: 2, when: s => s.maxFloorEver >= 231, title: 'The Nexus’s Root',
      lines: [
        ['Narrator', 'lamp', 'The root runs up. Not to the Hold, but past it, through every sector of the Reach, to the Nexus at its heart.'],
        ['The Pale Oracle', 'healer', 'The Deep is not a back door to the Nexus. It is the Nexus’s root. Whoever holds the root holds the war.'],
        ['Oduya', 'tank', 'And every alliance just found out.'],
        ['Narrator', 'lamp', 'End of Act Two. Above, the drums have started. The war is coming down.'],
      ], goal: 'Hold the Marching Stair' },
    // ---------- Act Three: The War Comes Down ----------
    { id: 'march', ch: 24, act: 3, when: s => s.maxFloorEver >= 232, title: 'The War Comes Down',
      lines: [
        ['Narrator', 'lamp', 'Act Three. The alliances believe in the Deep now. Their armies march down the stair past the Hold, and the Hold is caught between them.'],
        ['Sir Ashe', 'tank', 'Covenant drums. I know that beat. They are marching to take the root and seal it, with or without the Hold.'],
        ['Kestrel', 'rogue', 'And right behind them, Ascendancy lanterns and Tide war-horns. Lovely. A parade.'],
        ['Oduya', 'tank', 'Then we hold the line. Not for any banner. For the Hold.'],
      ], goal: 'Break Field-Marshal Corrow’s march on floor 240' },
    { id: 'banners', ch: 25, act: 3, when: s => s.maxFloorEver >= 242, title: 'Three Banners',
      lines: [
        ['Varga', 'rogue', 'Every tunnel here has changed hands three times since breakfast.'],
        ['Moss', 'healer', 'And every side has wounded. The Mercy Corps tents are full. Nobody here asks which banner you fought for.'],
        ['Moss', 'healer', 'Warden, whatever happens at the root, promise me we bring them all home.'],
      ], goal: 'Starve the Banner-Eater on floor 250' },
    { id: 'foundry', ch: 26, act: 3, when: s => s.maxFloorEver >= 252, title: 'Rift-glass',
      lines: [
        ['Wren', 'mage', 'They are grinding the Rift into lenses. Every lens sees a different sector. The Ascendancy wants to watch the whole war at once.'],
        ['Brann', 'mage', 'Rift-glass takes a ward better than anything I have ever carved. With enough of it, we could carve a seal that never needs feeding.'],
        ['Kestrel', 'rogue', 'So we steal it. Finally, a plan I like.'],
      ], goal: 'Shatter Grand Lensmaster Ilvar on floor 260' },
    { id: 'docks', ch: 27, act: 3, when: s => s.maxFloorEver >= 262, title: 'Follow the Coin',
      lines: [
        ['Varga', 'rogue', 'These barges are full of Hold silver. The Tide has been buying the Deep a floor at a time.'],
        ['Kestrel', 'rogue', 'Buying it from who?'],
        ['Varga', 'rogue', 'Whoever needed coin more than they needed the Hold. Follow the money far enough and you find the plan.'],
      ], goal: 'Sink Admiral Gullet on floor 270' },
    { id: 'call_covenant', side: 'covenant', ch: 28, act: 3, when: s => s.maxFloorEver >= 272, title: 'The Covenant Calls',
      lines: [
        ['Covenant Envoy', 'tank', 'Warden. The Iron Covenant asks you to stand with us at the root. Help us seal the Nexus forever.'],
        ['Oduya', 'tank', 'Forever is what Thessaly promised too. And she fed it bearers.'],
        ['Covenant Envoy', 'tank', 'Then show us another way to hold the line. We will listen. We have been holding it alone for a long time.'],
      ], goal: 'Walk the Forking Dark to floor 280' },
    { id: 'call_radiant', side: 'radiant', ch: 28, act: 3, when: s => s.maxFloorEver >= 272, title: 'The Ascendancy Calls',
      lines: [
        ['Ascendant Envoy', 'mage', 'Warden. The Radiant Ascendancy asks you to climb with us. The Nexus is a ladder, and you are already halfway up.'],
        ['Wren', 'mage', 'I wanted this my whole life. Now I want to know what is at the top before I climb.'],
        ['Ascendant Envoy', 'mage', 'Then come and look. Rise beyond, Warden. We will save you a rung.'],
      ], goal: 'Walk the Forking Dark to floor 280' },
    { id: 'call_tide', side: 'tide', ch: 28, act: 3, when: s => s.maxFloorEver >= 272, title: 'The Tide Calls',
      lines: [
        ['Tide Envoy', 'boss', 'Warden. Everything feeds the Tide, and the Tide feeds everything. Open the root with us and the Reach is remade.'],
        ['Varga', 'rogue', 'I took their coin for years. They always mean what they say. That is the frightening part.'],
        ['Tide Envoy', 'boss', 'The old seal ate people. We only want to let the dark breathe. Think about who the real monster was.'],
      ], goal: 'Walk the Forking Dark to floor 280' },
    { id: 'call_mercy', side: 'mercy', ch: 28, act: 3, when: s => s.maxFloorEver >= 272, title: 'The Mercy Corps Calls',
      lines: [
        ['Mercy Corps Field Lead', 'healer', 'Warden. We fly no banner, but we have a request. Whatever happens at the root, nobody gets left in the dark.'],
        ['Moss', 'healer', 'That is all we have ever asked. Every alliance. Every wounded soldier. Every lost companion.'],
        ['Mercy Corps Field Lead', 'healer', 'Then we will be with you, all the way down, carrying stretchers.'],
      ], goal: 'Walk the Forking Dark to floor 280' },
    { id: 'call_unsworn', side: 'unsworn', ch: 28, act: 3, when: s => s.maxFloorEver >= 272, title: 'Nobody Calls',
      lines: [
        ['Kestrel', 'rogue', 'Three envoys came looking for us today. I told them all you were out.'],
        ['Kestrel', 'rogue', 'You swore no oath, Warden. Neither did I. Whatever we decide at the root, we decide for ourselves.'],
        ['The Hollow King', 'necro', 'I swore an oath once. Look where it got me. Keep your hands free a while longer.'],
      ], goal: 'Walk the Forking Dark to floor 280' },
    { id: 'library', ch: 29, act: 3, when: s => s.maxFloorEver >= 282, title: 'Vael’s Research',
      lines: [
        ['Wren', 'mage', 'Master. These are your notes. You worked out how the seal could be fed without a life. Why did you never tell anyone?'],
        ['Vael', 'necro', 'Because the Ascendancy would have used it to open the Rift, not close it. I hid the truth to keep it safe.'],
        ['Wren', 'mage', 'Then I am done choosing between the Ascendancy and the truth. I choose the truth. Teach me.'],
      ], goal: 'Close the Archivist Below’s book on floor 290' },
    { id: 'coin', ch: 30, act: 3, when: s => s.maxFloorEver >= 292, title: 'The Tide’s Plan',
      lines: [
        ['Varga', 'rogue', 'Found it. The Tide is not trying to break the seal from below. It is going up, through the Lamplit Cellars, to crack the lantern itself.'],
        ['Kestrel', 'rogue', 'The cellars. Where we started. With the Gloops and the barrels.'],
        ['Oduya', 'tank', 'Then we go back the fast way. Down. Hold the line.'],
      ], goal: 'Settle the Tallyman’s accounts on floor 300' },
    { id: 'undercellar', ch: 31, act: 3, when: s => s.maxFloorEver >= 302, title: 'Under the Cellars',
      lines: [
        ['Moss', 'healer', 'I can hear the Hold above us. The market bell. Children. They have no idea the Tide is right under their feet.'],
        ['Sir Ashe', 'tank', 'Forty years I held the Forges for that bell. I will hold it a little longer.'],
      ], goal: 'Stop the Maw of the Tide on floor 310' },
    { id: 'act3', ch: 31, act: 3, when: s => s.maxFloorEver >= 311, title: 'The Lantern Cracks',
      lines: [
        ['Narrator', 'lamp', 'The Maw falls, but its flood has already reached the Lamplit Cellars. Above, the whole Hold hears it: a sound like ice on a winter pond.'],
        ['Brann', 'mage', 'The lantern. It cracked. The seal is still holding, but it will not hold through the next surge.'],
        ['The Unlit', 'boss', 'Then come down to me, Warden, before the surge does. It is time we talked.'],
        ['Narrator', 'lamp', 'End of Act Three. The Rift is waking.'],
      ], goal: 'Ride the Waking Rift down' },
    // ---------- Act Four: The Last Surge ----------
    { id: 'surge', ch: 32, act: 4, when: s => s.maxFloorEver >= 312, title: 'The Last Surge',
      lines: [
        ['Narrator', 'lamp', 'Act Four. The lantern is cracked and the Rift is waking. Every alliance races for the Nexus root beneath the Hold.'],
        ['The Pale Oracle', 'healer', 'This is the road I saw. I never saw the end of it. For the first time in a hundred years, I do not know what happens next.'],
        ['Kestrel', 'rogue', 'Honestly? That is the most cheerful thing you have ever said.'],
      ], goal: 'Calm the Surgeborn on floor 320' },
    { id: 'unlit', ch: 33, act: 4, when: s => s.maxFloorEver >= 322, title: 'The Unlit Speaks',
      lines: [
        ['The Unlit', 'boss', 'Every alliance has asked what I am worth. Nobody has asked what I want.'],
        ['Moss', 'healer', 'Then I am asking. What do you want?'],
        ['The Unlit', 'boss', 'To stop being a wound. To be a place again. The lantern held me shut like a cork in a bottle. I would rather be a window.'],
        ['Wren', 'mage', 'A seal that is a window, not a cork. Brann, that is your ward.'],
      ], goal: 'Quiet the Voice of the Unlit on floor 330' },
    { id: 'deepworks', ch: 34, act: 4, when: s => s.maxFloorEver >= 332, title: 'The Covenant’s Last Fortress',
      lines: [
        ['Oduya', 'tank', 'The Covenant built all of this around the root to keep it shut. Every rivet is somebody’s oath.'],
        ['Sir Ashe', 'tank', 'The Covenant’s chapter ends here, one way or another. Hold the line, Oduya. But choose which line.'],
      ], goal: 'Relieve the Last Marshal on floor 340' },
    { id: 'ladder', ch: 35, act: 4, when: s => s.maxFloorEver >= 342, title: 'The Ascendancy’s Ladder',
      lines: [
        ['Wren', 'mage', 'The Ladder. The Ascendancy built a stair of light up the root. Every rung is someone who climbed and never came down.'],
        ['Vael', 'necro', 'I nearly became a rung. Climb if you must, Wren, but keep one hand on the rail.'],
      ], goal: 'Bring down the Luminary Ascendant on floor 350' },
    { id: 'gullet', ch: 36, act: 4, when: s => s.maxFloorEver >= 352, title: 'The Tide’s Gullet',
      lines: [
        ['Varga', 'rogue', 'This is where the Tide eats. It has been swallowing the Deep a floor at a time.'],
        ['Kestrel', 'rogue', 'Remind me why we are walking into its mouth?'],
        ['Varga', 'rogue', 'Because family does not leave the Hold to be eaten. Come on, little sister.'],
      ], goal: 'Starve the Devourer Prime on floor 360' },
    { id: 'field', ch: 37, act: 4, when: s => s.maxFloorEver >= 362, title: 'The Field of Lanterns',
      lines: [
        ['Moss', 'healer', 'Every lantern in this field is a bearer who never came home. The Mercy Corps has been keeping them lit for a hundred years.'],
        ['Moss', 'healer', 'Grandmother Rot’s is here. I am lighting it again.'],
        ['The Hollow King', 'necro', 'And mine. Leave it dark, Moss. I am still using it.'],
      ], goal: 'Ease the Lantern Shepherd on floor 370' },
    { id: 'roads', ch: 38, act: 4, when: s => s.maxFloorEver >= 372, title: 'The Unsworn Roads',
      lines: [
        ['Kestrel', 'rogue', 'Roads for people with no banner. My kind of country. Every toll is a favour, every favour is a story.'],
        ['The Ferryman of Debts', 'boss', 'Every crossing costs something, Warden. The Nexus will cost someone. Who pays?'],
      ], goal: 'Pay the Ferryman of Debts on floor 380' },
    { id: 'root', ch: 39, act: 4, when: s => s.maxFloorEver >= 382, title: 'The King’s Offer',
      lines: [
        ['The Hollow King', 'necro', 'I know who pays. I was the first seal. Let me be the last one. Not fed to it this time. By choice.'],
        ['Oduya', 'tank', 'No. Nobody else goes into the lantern. That was the whole point.'],
        ['The Hollow King', 'necro', 'That was your point. Mine was getting my name back, and I have it. Let a king choose his own ending.'],
        ['The Pale Oracle', 'healer', 'Every road from here ends at the Heart. Which banner you carry decides what you do when you reach it.'],
      ], goal: 'Break the Rootheart Sentinel on floor 390' },
    { id: 'oath_covenant', side: 'covenant', ch: 40, act: 4, when: s => s.maxFloorEver >= 392, title: 'Hold the Line',
      lines: [
        ['Oduya', 'tank', 'The Covenant wants it sealed. So do I. But not with a life. With iron, and Rift-glass, and everyone’s oath at once.'],
        ['Brann', 'mage', 'A lantern forged from the Nexus itself. It could hold forever, and feed on nothing.'],
      ], goal: 'Reach the Nyx Heart on floor 400' },
    { id: 'oath_radiant', side: 'radiant', ch: 40, act: 4, when: s => s.maxFloorEver >= 392, title: 'Rise Beyond',
      lines: [
        ['Wren', 'mage', 'The Ascendancy wants to climb. So do I. But not over anyone. I want a ladder everyone can use.'],
        ['Vael', 'necro', 'Then make it wide, Wren. Wide enough for the whole Reach.'],
      ], goal: 'Reach the Nyx Heart on floor 400' },
    { id: 'oath_tide', side: 'tide', ch: 40, act: 4, when: s => s.maxFloorEver >= 392, title: 'Let It Breathe',
      lines: [
        ['Varga', 'rogue', 'The Tide wants the Rift open. You fly their banner, Warden. Are you going to let it breathe?'],
        ['Moss', 'healer', 'If the dark comes through, the Hold has to be ready to be the light. Every lamp. Every stretcher.'],
      ], goal: 'Reach the Nyx Heart on floor 400' },
    { id: 'oath_mercy', side: 'mercy', ch: 40, act: 4, when: s => s.maxFloorEver >= 392, title: 'No One Left Behind',
      lines: [
        ['Moss', 'healer', 'The Mercy Corps never wanted the Nexus. We wanted everyone home. Every bearer, every soldier, every companion.'],
        ['Kestrel', 'rogue', 'Even me?'],
        ['Moss', 'healer', 'Especially you. You still owe me a cheese.'],
      ], goal: 'Reach the Nyx Heart on floor 400' },
    { id: 'oath_unsworn', side: 'unsworn', ch: 40, act: 4, when: s => s.maxFloorEver >= 392, title: 'No Oath, No Master',
      lines: [
        ['Kestrel', 'rogue', 'No alliance gets the Nexus. Not because we beat them. Because it was never theirs.'],
        ['The Hollow King', 'necro', 'Then let it be nobody’s. I know how. I have been practising for a very long time.'],
      ], goal: 'Reach the Nyx Heart on floor 400' },
    // ---------- Finale: The Breaking. The ending follows the hero's own alliance. ----------
    { id: 'finale_covenant', side: 'covenant', ch: 41, act: 4, fin: 'The Long Watch', when: s => s.maxFloorEver >= 401, title: 'The Nexus Is Sealed',
      lines: [
        ['Narrator', 'lamp', 'At the Last Surge, you stand at the Nyx Heart with the Iron Covenant at your back.'],
        ['Brann', 'mage', 'Now. Every oath, every rivet, every shard of Rift-glass. Into the ward.'],
        ['Narrator', 'lamp', 'The Covenant forges a new lantern from the Nexus itself. It burns on promises, and it will never be fed a bearer again.'],
        ['Oduya', 'tank', 'The line holds. And this time nobody had to stand in front of it alone.'],
        ['Narrator', 'lamp', 'The Deep becomes a fortress, and the Hold its gate. Ending: The Long Watch.'],
        ['The Unlit', 'boss', 'Where my heart beat, a crystal grows. Inside it, the Deep goes on forever. Come and see how far you can climb, Warden.'],
      ], goal: 'Open the Eternal Crystal' },
    { id: 'finale_radiant', side: 'radiant', ch: 41, act: 4, fin: 'The Climb', when: s => s.maxFloorEver >= 401, title: 'The Nexus Is Ruled',
      lines: [
        ['Narrator', 'lamp', 'At the Last Surge, you stand at the Nyx Heart with the Radiant Ascendancy at your back.'],
        ['Wren', 'mage', 'Not a crown. A ladder. Wide enough for everyone.'],
        ['Narrator', 'lamp', 'The Nexus’s light pours up the root and becomes a stair. The Deep fills with light from the Heart to the Hold.'],
        ['Vael', 'necro', 'You did it, Wren. You rose beyond, and you brought the rest of us with you.'],
        ['Narrator', 'lamp', 'The Ascendancy rules the Nexus, and its light belongs to everyone who climbs. Ending: The Climb.'],
        ['The Unlit', 'boss', 'Where my heart beat, a crystal grows. Inside it, the Deep goes on forever. Come and see how far you can climb, Warden.'],
      ], goal: 'Open the Eternal Crystal' },
    { id: 'finale_tide', side: 'tide', ch: 41, act: 4, fin: 'The Dark Year', when: s => s.maxFloorEver >= 401, title: 'The Nexus Breaks',
      lines: [
        ['Narrator', 'lamp', 'At the Last Surge, you stand at the Nyx Heart with the Devouring Tide at your back.'],
        ['The Unlit', 'boss', 'Thank you, Warden. I can breathe.'],
        ['Narrator', 'lamp', 'The Nexus breaks open and the dark rolls out across the Reach. Every sector goes quiet. Every sector but one.'],
        ['Moss', 'healer', 'The Hold is still lit. Every lamp, every window. Open the gates. Anyone who walks toward the light gets a bed and a bowl of soup.'],
        ['Narrator', 'lamp', 'The Tide remakes the Reach, and the Hold becomes the last light left burning. Ending: The Dark Year.'],
        ['The Unlit', 'boss', 'Where my heart beat, a crystal grows. Inside it, the Deep goes on forever. Come and see how far you can climb, Warden.'],
      ], goal: 'Open the Eternal Crystal' },
    { id: 'finale_mercy', side: 'mercy', ch: 41, act: 4, fin: 'The Long Mending', when: s => s.maxFloorEver >= 401, title: 'No One Left in the Dark',
      lines: [
        ['Narrator', 'lamp', 'At the Last Surge, you stand at the Nyx Heart with the Mercy Corps at your back, carrying stretchers.'],
        ['Moss', 'healer', 'We are not here to win it. We are here to mend it.'],
        ['Narrator', 'lamp', 'Medics from every front pour into the Deep. The wound in the world is stitched shut, one careful stitch at a time, and the Rift heals into a scar.'],
        ['Narrator', 'lamp', 'Every lost companion is carried home. Every lantern in the field is brought up the stair and hung in the Hold.'],
        ['The Hollow King', 'necro', 'Even mine. Fine. Light it. I suppose I am home.'],
        ['Narrator', 'lamp', 'No alliance holds the Nexus, and nobody is left in the dark. Ending: The Long Mending.'],
        ['The Unlit', 'boss', 'Where my heart beat, a crystal grows. Inside it, the Deep goes on forever. Come and see how far you can climb, Warden.'],
      ], goal: 'Open the Eternal Crystal' },
    { id: 'finale_unsworn', side: 'unsworn', ch: 41, act: 4, fin: 'The King’s Bargain', when: s => s.maxFloorEver >= 401, title: 'No One Holds It',
      lines: [
        ['Narrator', 'lamp', 'At the Last Surge, you stand at the Nyx Heart with no banner at all.'],
        ['The Hollow King', 'necro', 'My turn, Warden. Not fed. Chosen. Tell the Hold my name was Corvane, and that I kept my promise.'],
        ['Narrator', 'lamp', 'The Hollow King steps into the Heart and becomes the seal. The Nexus holds, and nobody rules it.'],
        ['Kestrel', 'rogue', 'No alliance won. Which means, for once, everybody did.'],
        ['Narrator', 'lamp', 'The Deep belongs to no one, and its roads are open to all. Ending: The King’s Bargain.'],
        ['The Unlit', 'boss', 'Where my heart beat, a crystal grows. Inside it, the Deep goes on forever. Come and see how far you can climb, Warden.'],
      ], goal: 'Open the Eternal Crystal' },
  ];

  function newState() {
    return {
      v: VERSION,
      econ: 2, gold: 0, floor: 1, foeIdx: 0, maxFloor: 1, maxFloorEver: 1,
      mode: null, hero: null, guests: [],
      unlocked: [], levels: {}, party: [null, null, null, null, null],
      hp: {}, down: {}, abil: {}, minions: [], items: { draught: 1, oil: 0 }, campUntil: 0, jobs: {},
      skills: {}, kindling: 0, bagUps: 0, autoScrap: { on: false, r: ['common'], up: false, pt: false }, unlocks: {}, kup: {}, autoTrain: {},
      relics: {}, relUp: {}, embers: 0, emberSpend: 0, emberSpent: 0, feats: {}, heroRar: 'rare', ladV: 1,
      bag: [], gear: {}, lore: { hold: 1 },
      story: { seen: {}, queue: [] },
      autoAdvance: true, autoCast: true, retryAt: 0, formation: 1, formationManual: false,
      foe: null, lantern: 0, foeSwing: 0,
      stats: { kills: 0, bossKills: 0, clicks: 0, chests: 0, goldEarned: 0, rekindles: 0, playTime: 0, crits: 0, wipes: 0, revives: 0 },
      settings: { sound: true, buy: 1, notation: 'short' },
      lastSeen: Date.now(), created: Date.now(), pace: 3, grand: {}, mast: {}, mastE: {}, gone: {}, pendingJoin: null, rosterUps: 0,
    };
  }

  // ---------- formulas ----------
  const isBossFloor = f => f % BOSS_EVERY === 0;
  const biomeOf = f => BIOMES[Math.floor((f - 1) / 10) % BIOMES.length];
  const depthCycle = f => Math.floor((f - 1) / (10 * BIOMES.length));
  // Economy scale: every power curve is the old curve raised to POW, which keeps the same pacing
  // with much smaller numbers (floor 45 gold drops in the tens instead of tens of thousands).
  const ECON_AT = Date.UTC(2026, 10, 23, 5);  // letters and listings older than this were priced in old gold
  const POW = 0.4, TOUGH_POW = 0.9;  // difficulty past floor 15 keeps more of its old bite so the pace matches the old curve
  const EMBER_PER = 0.04, EMBER_HP = 0.016, FEAT_PER = 0.01;
  function rawHp(f) {
    let hp = Math.pow(1.22, f - 1);
    if (f > 60) hp *= Math.pow(1.03, f - 60);
    if (f > 140) hp *= Math.pow(1.04, f - 140);
    return hp;
  }
  const baseHp = f => 10 * Math.pow(rawHp(f), POW);
  // Converts gold saved before the rescale into today's gold: the same number of training levels for a hero of level L.
  const regold = (g, L) => g * Math.pow(COST_GROWTH / 1.07, Math.max(0, L || 0));
  // Difficulty curve: the first floors are gentle, then monsters toughen faster than the gold they drop.
  const rawTough = f => (f <= 10 ? 0.8 + 0.02 * f : 1) * (f > 15 ? Math.pow(1.012, f - 15) : 1) * (f > 40 ? Math.pow(1.012, f - 40) : 1);
  const tough = f => Math.pow(rawTough(f), TOUGH_POW);
  // Acts Two to Four and the Crystal (John, 30 Nov 2026: "this needs to be a year long game... so the floors need to be
  // hard", and picked about a year for top players to finish Act Four). Past Act One every floor adds DEEP_HP[act] more
  // health and DEEP_ATK[act] more damage on top of the old curve, compounding; gold keeps the old curve (the server's save
  // checks know it). Act One is untouched. Tuned with the pacing sim: see docs/HANDOFF.md "Acts Two to Four".
  // Tuned with the sim (v146): the old curve alone grows foe health 3.6x every ten floors, which past floor 150 would
  // take a top player far longer than a year, so each act eases it per floor, after a one-time step at the seal.
  // Target (John picked "about a year"): Act Two done ~7 weeks after it opens, Act Three ~5 months, Act Four ~11 months.
  const DEEP_STEP_HP = 3.6, DEEP_STEP_ATK = 2;
  const DEEP_HP = { 2: 0.952, 3: 0.952, 4: 0.952, 5: CRYSTAL_HP }, DEEP_ATK = { 2: 0.955, 3: 0.955, 4: 0.955, 5: CRYSTAL_ATK };
  const deepLog = {};
  function deepMult(f, tab) {
    if (f <= ACT_ONE_END) return 1;
    const key = (tab === DEEP_HP ? 'h' : 'a') + f; if (deepLog[key] != null) return deepLog[key];
    let lg = 0; for (const a of ACTS.slice(1).concat([{ n: 5, a: STORY_END + 1, z: Infinity }])) { if (f < a.a) break; lg += Math.log(tab[a.n]) * (Math.min(f, a.z) - a.a + 1); }
    return (deepLog[key] = Math.exp(lg) * (tab === DEEP_HP ? DEEP_STEP_HP : DEEP_STEP_ATK));
  }
  const deepHp = f => deepMult(f, DEEP_HP), deepAtk = f => deepMult(f, DEEP_ATK);
  const foeHp = (f, boss) => baseHp(f) * tough(f) * deepHp(f) * (boss ? 9 : 1);
  // Gold dials (John, 26 Nov 2026: deep-floor gold ran away, ~8-11% more a floor compounding). Past GOLD_SOFT_FLOOR
  // gold per kill grows a flat GOLD_SOFT_RATE a floor; GOLD_RATE scales all foe gold. Upgrade/salvage prices follow.
  const GOLD_SOFT_FLOOR = 100, GOLD_SOFT_RATE = 1.06, GOLD_RATE = 1;
  const rawGold = f => 1 + baseHp(f) / 40;
  const foeGold = (f, boss) => GOLD_RATE * (f > GOLD_SOFT_FLOOR ? rawGold(GOLD_SOFT_FLOOR) * Math.pow(GOLD_SOFT_RATE, f - GOLD_SOFT_FLOOR) : rawGold(f)) * (boss ? 5 : 1);
  // Foe damage per second. Grows a little slower than foe health, so a well-kept party can hold.
  const foeDps = (f, boss) => deepAtk(f) * 1.1 * Math.pow(Math.pow(1.205, f - 1) * (f > 60 ? Math.pow(1.025, f - 60) : 1) * Math.sqrt(rawTough(f)), POW) * (boss ? 2.2 : 1);
  const FOE_SWING = 1.6;

  // ---------- raising relics with Dust (v209) ----------
  // John, 1 Jan 2027, after Kyvia's "Rekindling is 99% of my power": lasting power that does not come from Rekindling. He
  // picked "Build it, keep half". One raise a day on a found relic, a second once RAISE_WINS Expeditions are won that day.
  // Raises live in s.relUp, apart from found levels (s.relics): a Rekindle keeps both, a New Playthrough wipes found levels
  // and keeps half the raises. Each relic stops at RAISE_CAP by act; the Lamp at 5, since lantern time alone made guardians
  // 6 to 7 times easier. Ember Heart is left out: it would feed Rekindling, and the server checks it.
  const RAISE_CAP = [10, 15, 20, 25, 25], RAISE_OWN = { lamp: 5 }, RAISE_NO = { heart: 1 }, RAISE_WINS = 3, RAISE_BASE = 10;
  const relicUps = (s, id) => (s.relUp && s.relUp[id]) | 0;
  const relicLv = (s, id) => ((s.relics || {})[id] || 0) + relicUps(s, id);
  const raiseCap = (s, id) => RAISE_NO[id] ? 0 : Math.min(RAISE_OWN[id] || Infinity, RAISE_CAP[actOf(s.maxFloorEver || 1) - 1]);
  // Dust for the next raise: RAISE_BASE x the Dust a locked chest pays at your deepest floor, 20% more per raise already on it.
  const raiseCost = (s, id) => Math.round(RAISE_BASE * (10 + 1.2 * lootF(Math.max(1, s.maxFloorEver || 1))) * (1 + relicUps(s, id) / 5));
  function raisesToday(s, now) {
    const t = now || Date.now(), n = s.evd && s.evd.d === new Date(t).toISOString().slice(0, 10) ? s.evd.n : {}, wins = n.expw || 0, max = 1 + (wins >= RAISE_WINS ? 1 : 0);
    return { used: n.raise || 0, max, left: Math.max(0, max - (n.raise || 0)), wins };
  }
  // 'ok', or why not: 'none' (not found yet), 'never', 'full' (the effect is at its limit), 'cap', 'day' or 'dust'.
  function raiseWhy(s, id, now) {
    const r = RELICS.find(x => x.id === id); if (!r || !(s.relics || {})[id]) return 'none';
    if (RAISE_NO[id]) return 'never';
    const top = (RELIC_FX[id] || [])[2]; if (top && relicVal(s, id) >= top - 1e-9) return 'full';
    if (relicUps(s, id) >= raiseCap(s, id)) return 'cap';
    if (!raisesToday(s, now).left) return 'day';
    return (s.dust || 0) < raiseCost(s, id) ? 'dust' : 'ok';
  }
  function raiseRelic(s, id, now) {
    if (raiseWhy(s, id, now) !== 'ok') return 0;
    const c = raiseCost(s, id); s.dust -= c; s.relUp = s.relUp || {}; s.relUp[id] = relicUps(s, id) + 1; evUse(s, 'raise', now || Date.now());
    s.stats.raised = (s.stats.raised || 0) + 1; return c;
  }
  // What a New Playthrough carries over: half of each relic's raises, rounded up.
  const raiseHalf = s => { const o = {}; for (const k in s.relUp || {}) { const n = Math.ceil(relicUps(s, k) / 2); if (n > 0) o[k] = n; } return o; };
  function relicVal(s, id) { const r = RELICS.find(x => x.id === id); return relicLv(s, id) * r.per; }
  function milestoneMult(lvl, g) { const a = g ? g[0] : 2, b = g ? g[1] : 3; let m = 1; for (const t of MILESTONES) if (lvl >= t) m *= (t >= 200 ? b : a); return m; }
  function nextMilestone(lvl) { return MILESTONES.find(t => t > lvl) || null; }

  const lvl = (s, id) => { if (isGuest(s, id)) { const g = s.guests.find(x => x.id === id); return g ? g.level : 0; } return s.levels[id] || 0; };
  // Borrowed player heroes (John, 26 Nov 2026: "borrowed heroes should bring their gear, stats and all"). Each hero's game
  // publishes a build card (buildCard: steady damage, health, healing, Piercing with its own gear, stats, skills and
  // bonuses). A borrowed copy fights with that card, scaled down so it is never more than GUEST_CAP x your own hero's
  // steady damage or health. Each player hero seated adds FRIEND_PER party damage and gold, up to FRIEND_MAX of them.
  const GUEST_CAP = 2, FRIEND_PER = 0.05, FRIEND_MAX = 2;
  const guestRec = (s, id) => isGuest(s, id) ? (s.guests || []).find(x => x.id === id) : null;
  const cardOf = (s, id) => { const g = guestRec(s, id); return g && g.bp && g.bp.d >= 0 ? g.bp : null; };
  let gkCache = { s: null, t: -1, v: {} };
  // v132 (John, 26 Nov 2026: separate caps): damage ('d') and health ('h') are each capped on their own, so a hero with
  // big health still hits up to GUEST_CAP x your damage. Healing (no kind) keeps the stricter shared factor.
  function guestK(s, id, kind) {
    const bp = cardOf(s, id); if (!bp) return 1;
    const t = s.clock || 0; if (gkCache.s !== s || gkCache.t !== t) gkCache = { s, t, v: {} };
    let c = gkCache.v[id];
    if (c == null) {
      gkCache.v[id] = { d: 1, h: 1 }; // guards re-entry while your own numbers are worked out
      const fed = 1 - hunger(s), yd = s.hero ? steadyDps(s, 'you') / fed : 0, yh = s.hero ? maxHpOf(s, 'you') / fed : 0; // the cap as if fed: hunger is taken off once, where the card is used
      c = gkCache.v[id] = { d: bp.d > 0 ? Math.max(0, Math.min(1, GUEST_CAP * yd / bp.d)) : 1, h: bp.h > 0 ? Math.max(0, Math.min(1, GUEST_CAP * yh / bp.h)) : 1 };
    }
    return kind === 'd' ? c.d : kind === 'h' ? c.h : Math.min(c.d, c.h);
  }
  const friendsSeated = s => Math.min(FRIEND_MAX, (s.party || []).filter(id => id && isGuest(s, id)).length);
  const friendMult = s => 1 + FRIEND_PER * friendsSeated(s);
  function costDiscount(s) { return Math.min(0.25, relicVal(s, 'ledger')) + Math.min(0.15, campTrait(s, 'train')); }
  function memberBaseCost(m, s) { return m.id === 'you' ? 8 * HERO_T[heroRar(s)].cm : TIER[m.tier].cost * (m.rar ? npcRar(m.rar).cm : 1) * (TRAIN_K[m.cls] || 1); }
  // NP+ training (John, 26 Nov 2026): gold costs x(1 + NP_TRAIN x tier). From NP+NP_TDUST_TIER, Healers, Necromancers
  // and Mages also pay Dust for every power level past NP_TDUST_LV: NP_TDUST x (tier - 1) x level / 100 each.
  const NP_TRAIN = 0.5, NP_TDUST = 5, NP_TDUST_TIER = 2, NP_TDUST_LV = 100, CASTER_CLS = { mage: 1, healer: 1, necro: 1, bard: 1 };
  const npTrainMult = s => 1 + NP_TRAIN * npFoeTier(s, s && s.maxFloor);
  function trainDust(s, id, n) {
    const t = npFoeTier(s, s && s.maxFloor), m = memberById(id); if (t < NP_TDUST_TIER || !m || !CASTER_CLS[m.cls] || !(n > 0)) return 0;
    const a = Math.max(NP_TDUST_LV + 1, lvl(s, id) + 1), b = lvl(s, id) + n; if (b < a) return 0;
    return Math.ceil(NP_TDUST * (t - 1) / 100 * (a + b) * (b - a + 1) / 2);
  }
  function trainCost(s, id, n) {
    const m = memberById(id), L = lvl(s, id), r = COST_GROWTH;
    return memberBaseCost(m, s) * Math.pow(r, L) * (Math.pow(r, n) - 1) / (r - 1) * (1 - costDiscount(s)) * npTrainMult(s);
  }
  function maxAffordable(s, id) {
    const m = memberById(id), L = lvl(s, id), r = COST_GROWTH;
    const unit = memberBaseCost(m, s) * Math.pow(r, L) * (1 - costDiscount(s)) * npTrainMult(s);
    if (s.gold < unit) return 0;
    let n = Math.max(0, Math.floor(Math.log(s.gold * (r - 1) / unit + 1) / Math.log(r)));
    if (n && trainDust(s, id, n) > (s.dust || 0)) { let lo = 0, hi = n; while (lo < hi) { const md = (lo + hi + 1) >> 1; if (trainDust(s, id, md) <= (s.dust || 0)) lo = md; else hi = md - 1; } n = lo; }
    return n;
  }

  function featCount(s) { let n = 0; for (const k in s.feats) if (!LOOK_FEATS[k]) n++; return n; }
  function emberMult(s) { return 1 + EMBER_PER * s.embers; }
  // ---------- New Playthrough (NP+, John 25 Nov 2026, docs/NP-PLUS.md) ----------
  // After the floor 150 guardian a hero can start over at the next tier, NP+1 to NP+10. Each tier makes foes
  // foes tougher (npFoeHp/npFoeAtk), gear drops NP_ILVL x tier higher, and gives +NP_PER x tier damage, health and gold.
  // The server (infra/lambda/np.js) grants NP_SIGILS once per tier, at least NP_GAP apart, and owns the tier.
  const NP_MAX = 10, NP_ILVL = 0.1, NP_PER = 0.02, NP_SIGILS = 25, NP_GAP = 7 * 864e5, NP_LOCK = 864e5;
  function npTier(s) { return Math.max(0, Math.min(NP_MAX, (s && s.np) | 0)); }
  function npT(s) { return npTier(s) || undefined; }
  // v125 (John 26 Nov 2026: NP+ must make players build gear, stats and party combos, not blast through): foe health
  // x(1 + NP_HP x tier) on floor 1, growing with depth by (1 + NP_HP_DEPTH x tier x floor); damage half as steep.
  // NP+1: health x2 on floor 1, x5 by floor 150. NP+10: x11 on floor 1, about x176 by floor 150.
  const NP_HP = 1, NP_HP_DEPTH = 0.01, NP_ATK = 0.5, NP_ATK_DEPTH = 0.005;
  // Early NP+ (John, 30 Nov 2026): a tier started before Acts Two to Four opened (npAt < ACT_TWO_AT) was a run back
  // through Act One, so its foes, gold, training prices and marks are NP+ only up to floor 150. Past that the hero meets
  // the same Acts Two to Four as everyone, keeping the tier's own perks (npBonus, npIlvl, Sigils, feats).
  const npEarly = s => npTier(s) > 0 && !!(s && s.npAt) && s.npAt < ACT_TWO_AT;
  const npFoeTier = (s, f) => npEarly(s) && (f || 1) > ACT_ONE_END ? 0 : npTier(s);
  function npFoeHp(s, f) { const n = npFoeTier(s, f); return n ? (1 + NP_HP * n) * (1 + NP_HP_DEPTH * n * Math.max(1, f || 1)) : 1; }
  function npFoeAtk(s, f) { const n = npFoeTier(s, f); return n ? (1 + NP_ATK * n) * (1 + NP_ATK_DEPTH * n * Math.max(1, f || 1)) : 1; }
  function npFoe(s) { return npFoeHp(s, s && s.floor); }
  function npBonus(s) { return 1 + NP_PER * npTier(s); }
  // NP+ foes drop gold x(1 + NP_HP x tier), matching their floor-1 health bump, so training keeps pace with the tougher fights.
  function npGold(s) { return 1 + NP_HP * npFoeTier(s, s && s.floor); }
  function npIlvl(s, f) { f = lootF(f); return npTier(s) ? Math.round(f * (1 + NP_ILVL * npTier(s))) : f; }
  // Gear from an earlier tier can't be worn (no stashing gear on an alt before starting over).
  function npOld(s, it) { return !!it && ((it.t | 0) < npTier(s)); }
  function abilityActive(s, id, now) { const a = s.abil[id]; return !!(a && a.until > now); }
  const scale = (s, id) => { const m = memberById(id), L = lvl(s, id); return Math.pow(L * milestoneMult(L, m.rar ? npcRar(m.rar).g : null) * TIER[m.tier].stat * (id === 'you' ? HERO_T[heroRar(s)].st : m.player ? 1 : (m.pow || NPC_POWER)), POW); };

  function maxHpOf(s, id) {
    const bp = cardOf(s, id); if (bp) return Math.max(1, bp.h * guestK(s, id, 'h') * (1 - hunger(s)));
    const m = memberById(id);
    return Math.max(1, CLASSES[m.cls].hp * scale(s, id) * (1 - hunger(s)) * (1 + relicVal(s, 'ward')) * (1 + petVal(s, 'php') + fishVal(s, 'php')) * (1 + titleVal(s, 'php')) * (1 + masteryVal(s, 'hp')) * (1 + EMBER_HP * s.embers) * npBonus(s) * gearMult(s, id, 'hp') * sidePerk(s, 'hp') * (1 + campBonus(s, 'hp')) * (1 + sk(s, 'php') + (id === 'you' ? sk(s, 'hp') : 0)) * (1 + renoVal(s, 'hp') + (fxOnW(s, 'globe') ? 0.05 : 0) + (fxOnW(s, 'g2') ? 0.05 : 0) + (fxOnW(s, 'xstar') ? 0.05 : 0)));
  }
  // The Lantern Keeper (John, 2026-11-24): while the store owner's verified account is online, every hero gets
  // +KEEPER to damage, healing, gold, hero XP and gear finds. The page learns it from the server (s.keeper.until).
  const KEEPER = 0.25;
  const keeperOn = s => !!(s.keeper && s.keeper.until > (s.clock || Date.now()));
  const keeperMult = s => keeperOn(s) ? 1 + KEEPER : 1;
  // v182 Rallying Light (John, 25 Dec 2026: "Add the party bonus"): past floor 25 a party with a Tank, Healer or Paladin
  // hero beat ever weaker guardians than one with a Rogue or Necromancer hero, since NPCs fill those roles. While your own
  // hero is one of the three, the party deals LEAD[class] more damage: nothing up to LEAD_FROM on the deepest floor, all
  // of it from LEAD_FULL. Companions never give it, and build cards leave it out, so a borrowed hero brings none.
  const LEAD = { tank: 0.1, healer: 0.4, paladin: 0.4, bard: 0.2 }, LEAD_FROM = 25, LEAD_FULL = 75, LEAD_NAME = 'Rallying Light';
  function leadBonus(s) {
    if (!s.party || !s.party.includes('you')) return 0;
    return (LEAD[heroCls(s)] || 0) * Math.max(0, Math.min(1, ((s.maxFloorEver || 1) - LEAD_FROM) / (LEAD_FULL - LEAD_FROM)));
  }
  function partyMult(s) { return (1 - hunger(s)) * (1 + (asetParty(s) ? ASET_PDPS : 0)) * (1 + leadBonus(s)) * (1 + songVal(s, 'pdps')) * friendMult(s) * keeperMult(s) * emberMult(s) * npBonus(s) * (1 + masteryVal(s, 'dps')) * (1 + kup(s, 'edge')) * (1 + FEAT_PER * featCount(s)) * (1 + relicVal(s, 'crown')) * sidePerk(s, 'dps') * (1 + campBonus(s, 'dps')) * (1 + sk(s, 'pdps')) * (1 + petVal(s, 'pdps') + fishVal(s, 'pdps')) * (1 + titleVal(s, 'pdps')) * (1 + curioColl(s) + renoVal(s, 'dps') + (fxOnW(s, 'g0') ? 0.05 : 0) + (fxOnW(s, 'xstar') ? 0.05 : 0)); }
  // Your own hero hits harder as a tank or healer, so every class can carry a run at a similar pace.
  const HERO_DPS = { tank: 3, healer: 5, paladin: 2, bard: 1.5 };
  // ---------- the Bard's songs (v199) ----------
  const songOf = s => SONGS.find(x => x.id === s.song) || SONGS[0];
  // Who sings (v201): your own hero if they are a Bard on their feet, else the first of your companions who is. One song
  // plays for the party however many Bards stand in it, and only the singer's Crescendo makes it swell. If the singer
  // falls, the next Bard takes the song up. A hired Bard sings at HIRE_SONG of the strength of one you play yourself: at full
  // strength a hired Bard was worth 13 to 16% on a floor 150 guardian over any other hire, a must-have instead of a choice.
  const HIRE_SONG = 0.6, songK = id => (id && id !== 'you' ? HIRE_SONG : 1);
  function singerOf(s) {
    const can = id => id && !(s.down && s.down[id]) && lvl(s, id) > 0 && (id === 'you' ? heroCls(s) === 'bard' : (memberById(id) || {}).cls === 'bard' && !isGuest(s, id));
    if (!s.party) return null; if (s.party.includes('you') && can('you')) return 'you';
    return s.party.find(can) || null;
  }
  const singing = s => !!singerOf(s);
  // The song's steady strength for one stat (0 when another song, or none, is playing).
  const songVal = (s, k) => { const x = songOf(s); if (x.k !== k) return 0; const id = singerOf(s); return id ? x.v * songK(id) : 0; };
  // How many times stronger Crescendo makes it: class set, the Forge and ability power count.
  const swellK = (s, id) => { id = id || singerOf(s) || 'you'; return 1 + ((setBonus(s, id) >= 3 ? SWELL_SET : SWELL) + powVal(s, id, 'swell') - 1) * abPow(s, id); };
  // Its strength right now, with Crescendo. Damage taken never drops by more than half from a song.
  const songNow = (s, k, now) => { let v = songVal(s, k); if (!v) return 0; const id = singerOf(s); if (abilityActive(s, id, now || s.clock || Date.now())) v *= swellK(s, id); return k === 'guard' ? Math.min(0.5, v) : v; };
  // Extra damage from Crescendo on top of the steady song, which is already in partyMult.
  const songSwell = (s, now) => { const v = songVal(s, 'pdps'); return v ? (1 + songNow(s, 'pdps', now)) / (1 + v) : 1; };
  function setSong(s, id) { if (!SONGS.some(x => x.id === id)) return false; s.song = id; return true; }
  const songText = (x, k) => (x.k === 'guard' ? Math.round(Math.min(0.5, x.v * k) * 100) + '% ' : (x.k === 'pdps' ? '+' : '') + Math.round(x.v * k * 1000) / 10 + '% ') + x.what;
  function memberDps(s, id, now) {
    if (!id || s.down[id] || !lvl(s, id)) return 0;
    const bp = cardOf(s, id);
    if (bp) { const cc = s.cc && ccOf(s, id, now); return bp.d * guestK(s, id, 'd') * (1 - hunger(s)) * (cc ? (cc.k === 'stun' ? 0 : CC.disarm.dmg) : 1) * (1 - ghostSap(s, 'dps', now)) * (1 - hazCut(s, id, 'gloom')) * wbMult(s, id); }
    const m = memberById(id), c = CLASSES[m.cls];
    let d = c.dps * scale(s, id) * partyMult(s) * gearMult(s, id, 'dps');
    if (id === 'you') { d *= (HERO_DPS[m.cls] || 1) * Math.max(0.05, 1 + sk(s, 'dps')); const fu = fxOn(s, 'fury', now); if (fu) d *= fu; }
    { const ra = fxOn(s, 'rally', now || Date.now()); if (ra) d *= 1 + ra; }
    d *= songSwell(s, now);
    if (m.cls === 'mage' && abilityActive(s, id, now)) d *= stormK(s, id);
    else if (m.cls === 'mage') d *= 1 + powVal(s, id, 'ember');
    else if (m.cls === 'necro') { const v = powVal(s, id, 'lead'); if (v) d *= 1 + v * s.minions.filter(x => x.by === id && x.until > now && x.hp > 0).length; }
    d *= (1 + wearVal(s, id, 'crit') + (m.cls === 'healer' ? 0 : wearVal(s, id, 'power'))) * (s.foe && (s.foe.boss || s.foe.world) ? 1 + wearVal(s, id, 'boss') : 1);
    const cc = s.cc && ccOf(s, id, now); if (cc) d *= cc.k === 'stun' ? 0 : CC.disarm.dmg;
    return d * (1 - ghostSap(s, 'dps', now)) * (1 - hazCut(s, id, 'gloom')) * wbMult(s, id);
  }
  function minionDps(s, now) {
    const live = s.minions.filter(x => x.until > now && x.hp > 0);
    return live.reduce((a, x) => a + x.dps, 0);
  }
  // Skeletons break Ironclad with their Necromancer's Piercing (Kyvia, Discord 4 Dec 2026: they used none, so a
  // 90% Piercing Necro still lost most skeleton damage to Ironclad foes).
  function minionHitDps(s, now) {
    let d = 0; const mult = {};
    for (const x of s.minions) if (x.until > now && x.hp > 0) {
      const k = x.by || '';
      if (!(k in mult)) mult[k] = npMarkCls(s, 'necro', x.by && memberById(x.by) ? pierceOf(s, x.by) : 0) * (1 - hazCut(s, x.by, 'gloom'));
      d += x.dps * mult[k];
    }
    return d;
  }
  function totalDps(s, now) {
    let d = 0; for (const id of s.party) d += memberDps(s, id, now);
    return d + minionHitDps(s, now);
  }
  // Damage meter (Kyvia, Discord 26 Nov 2026): who really deals the damage, counting abilities, skeletons and taps.
  // Display only: a fading 30 s average of damage that landed, kept off the save and never read by the game rules.
  const METER_TAU = 30, meters = new WeakMap();
  function meterAdd(s, key, amt, now) {
    if (!(amt > 0)) return;
    let m = meters.get(s); if (!m) { m = { at: now, src: {} }; meters.set(s, m); }
    const e = m.src[key] || (m.src[key] = { v: 0, t: now });
    e.v = e.v * Math.exp(-Math.max(0, now - e.t) / 1000 / METER_TAU) + amt; e.t = Math.max(e.t, now);
  }
  // [{ key, dps }] strongest first. key is a party member id, 'skel', 'tap' or 'auto'.
  function damageMeter(s, now) {
    const m = meters.get(s); if (!m) return [];
    now = now || Date.now();
    const warm = 1 - Math.exp(-Math.max(1000, now - m.at) / 1000 / METER_TAU);
    return Object.keys(m.src).map(key => { const e = m.src[key]; return { key, dps: e.v * Math.exp(-Math.max(0, now - e.t) / 1000 / METER_TAU) / (METER_TAU * warm) }; })
      .filter(x => x.dps > 0.01).sort((a, b) => b.dps - a.dps);
  }
  function meterReset(s) { meters.delete(s); }
  // How much of a party member's damage gets through the foe's NP+ marks (1 when it has none).
  function npMarkCls(s, cls, pierce) {
    const m = s.foe && s.foe.mods; if (!m || !m.length || s.foe.world) return 1;
    let x = 1;
    if (m.includes('stone') && PHYS_CLS[cls]) x *= 1 - NP_RESIST;
    if (m.includes('runed') && MAGIC_CLS[cls]) x *= 1 - NP_RESIST;
    if (m.includes('iron')) x *= NP_IRON + (1 - NP_IRON) * Math.min(1, pierce || 0);
    return x;
  }
  const pierceOf = (s, id) => { const m = memberById(id), bp = cardOf(s, id); return Math.min(1, (bp ? bp.pc || 0 : wearVal(s, id, 'pierce')) + (m && m.cls === 'rogue' ? ROGUE_PIERCE : 0)); };
  function npMarkMult(s, id) { const m = memberById(id); return m ? npMarkCls(s, m.cls, pierceOf(s, id)) : 1; }
  // ---------- Rekindle paths (v177, John, 23 Dec 2026: "Build it as designed") ----------
  // Each Rekindle can set out on one path until the next: s.path = its id, or '' for none. Every path trades one reward
  // for a harder run. World bosses, the Ember Ring and Expeditions ignore them. Tuned by simulation: 20 h on any path left
  // a party within 4 floors of none (docs/HANDOFF.md), so a change here needs a new run of that simulation.
  const PATHS = [
    { id: 'greed', name: 'Path of Greed', icon: 'coin', color: '#f5c242', gold: 1, bossHp: 0.2, bossAtk: 0.25,
      up: 'Twice the gold, also while you are away', down: 'Guardians have 20% more health and hit 25% harder', tip: 'Bring your hardest hitters' },
    { id: 'ember', name: 'Path of Embers', icon: 'flame', color: '#ff8a3d', ember: 0.15, heal: 0.35, oil: 0.25,
      up: '15% more Embers from this run', down: '25% less lantern time and 35% weaker healing', tip: 'Bring a Tank and lantern gear' },
    { id: 'hunt', name: 'Path of the Hunt', icon: 'bow', color: '#8fcf6a', rolls: 1, foeHp: 0.15, foeAtk: 0.25,
      up: 'Every kill rolls for gear twice, set pieces included', down: 'Ordinary monsters have 15% more health and hit 25% harder', tip: 'Bring a Tank and a Healer' },
  ];
  const pathById = id => PATHS.find(p => p.id === id) || null;
  const pathOf = s => (s && s.path && pathById(s.path)) || null;
  // One number of the path in force right now; 0 with no path, against a world boss or on the Christmas Road (foe.xm).
  const pathVal = (s, k) => { const p = pathOf(s); return p && !(s.foe && (s.foe.world || s.foe.xm)) ? p[k] || 0 : 0; };
  const pathHeal = s => 1 - pathVal(s, 'heal');
  function pathFoe(s, foe) {
    if (!foe || !pathOf(s) || foe.world || foe.wounded || foe.lock || foe.chest || foe.goblin) return foe;
    const p = pathOf(s), h = 1 + ((foe.boss ? p.bossHp : p.foeHp) || 0);
    foe.hp *= h; foe.max *= h; foe.atk *= 1 + ((foe.boss ? p.bossAtk : p.foeAtk) || 0);
    return foe;
  }
  // ---------- Hazard rooms (v188, John, 28 Dec 2026: "random floors that bring an ability... more like rooms", "auras and
  // such to protect the party, or add protections to gear", "rings that add protection as well") ----------
  // Now and then a floor is a hazard room: one rule holds for its eight fights. Only a floor you walk on to can be one
  // (travelling or falling back lands on a calm floor, so hopping floors can't fish for rooms), and never a guardian
  // floor, a world boss, the Christmas Road or away time. s.room = { f, k }, k '' for a calm floor.
  // Protection is per hero and works on their own share of the hazard: a Paladin's aura (while one stands in the
  // party it covers everyone against every hazard, two don't stack) plus warded gear they wear. v189 (John, 28 Dec 2026):
  // "the auras I want for the paladin only... everyone else has to get it from equipment".
  const HAZ_FLOOR = 12, HAZ_CHANCE = 0.2, HAZ_PAY = 0.3, HAZ_AURA = 0.25, HAZ_CAP = 0.8, HAZ_RING = 0.2, HAZ_ARMOR = 0.12, HAZ_UP = 0.01;
  const HAZ_LOW = 0.15; // a furnace never burns anyone below this share of their health, so a room alone can't kill (Hardcore, idle play)
  const HAZ_DROP = 0.1, HAZ_DROP_RING = 0.6;
  const HAZARDS = [
    { id: 'burn', name: 'Furnace Room', icon: 'flame', color: '#ff8a4c', v: 0.012, ward: 'Fireproof', what: 'burn damage', say: v => 'Burns everyone for ' + (Math.round(v * 1000) / 10) + '% of their health a second' },
    { id: 'wither', name: 'Withering Room', icon: 'leaf', color: '#b6d05c', v: 0.4, ward: 'Lifebound', what: 'healing loss', say: v => 'Healing, health regen and life steal are ' + Math.round(v * 100) + '% weaker' },
    { id: 'drain', name: 'Draining Room', icon: 'flare', color: '#7fb4ff', v: 0.5, ward: 'Wellspring', what: 'mana and stamina loss', say: v => 'Mana and stamina come back ' + Math.round(v * 100) + '% slower' },
    { id: 'gloom', name: 'Smothering Room', icon: 'eye', color: '#b79cff', v: 0.2, ward: 'Lamplit', what: 'damage loss', say: v => 'The dark cuts damage by ' + Math.round(v * 100) + '%' },
    { id: 'crush', name: 'Crushing Room', icon: 'shield', color: '#ff7a88', v: 0.25, ward: 'Steadfast', what: 'extra damage taken', say: v => 'Monster hits land ' + Math.round(v * 100) + '% harder' },
  ];
  const HAZ_BY = {}; for (const h of HAZARDS) HAZ_BY[h.id] = h;
  // Strength by depth: 60% where rooms start, full at the end of Act One, half as much again by the end of the story.
  const hazDepth = f => 0.6 + 0.4 * Math.max(0, Math.min(1, (f - HAZ_FLOOR) / (ACT_ONE_END - HAZ_FLOOR))) + 0.5 * Math.max(0, Math.min(1, (f - ACT_ONE_END) / (STORY_END - ACT_ONE_END)));
  // The hazard in force right now, or null.
  const hazardOn = s => (rwOn(s) ? (s.wb.dry ? null : HAZ_BY[s.wb.hz] || null) : s.room && s.room.k && s.room.f === s.floor && !isBossFloor(s.floor) && !(s.foe && (s.foe.world || s.foe.xm)) && !(s.wb && s.wb.until > (s.clock || Date.now())) && !(s.xmas && s.xmas.on) && HAZ_BY[s.room.k] || null);
  // v196 (John, 29 Dec 2026: "NP +4 should have more occurances of the hazard levels and they should hit harder so players
  // focus on auras"): from NP+4 rooms come more often and hit harder, more with every tier after it. A share that is lost
  // (healing, mana, damage) stops at HAZ_MAX, so a room never shuts anything off.
  const HAZ_NP = 4, HAZ_NP_CHANCE = 0.35, HAZ_NP_CHANCE_UP = 0.05, HAZ_NP_HIT = 1.5, HAZ_NP_HIT_UP = 0.1, HAZ_MAX = 0.9;
  const hazChance = t => (t >= HAZ_NP ? HAZ_NP_CHANCE + HAZ_NP_CHANCE_UP * (t - HAZ_NP) : HAZ_CHANCE);
  const hazHit = t => (t >= HAZ_NP ? HAZ_NP_HIT + HAZ_NP_HIT_UP * (t - HAZ_NP) : 1);
  const hazFull = (s, h) => { if (rwOn(s)) return h.v; const v = h.v * hazDepth(s.floor) * hazHit(npFoeTier(s, s.floor)); return h.id === 'crush' ? v : Math.min(HAZ_MAX, v); };
  const palUp = s => s.party.some(id => id && !(s.down && s.down[id]) && lvl(s, id) > 0 && memberById(id).cls === 'paladin');
  const hazAura = s => (palUp(s) ? HAZ_AURA : 0);
  // v201 (John, 31 Dec 2026: "the paladin should have the auro for part protection"): the aura also cuts the damage the whole
  // party takes from hits in every fight. Played, hired or borrowed alike; two Paladins don't stack.
  const PAL_GUARD = 0.1, palGuard = s => (palUp(s) ? PAL_GUARD : 0);
  const wardVal = it => (it && HAZ_BY[it.wr] ? (it.slot === 'ring' ? HAZ_RING : HAZ_ARMOR) + HAZ_UP * (it.up || 0) : 0);
  // v214: a soup made for the room shields everyone too. And the cooking step of the Riftfall ladder (John, 29 Dec 2026): from HAZ_SEEP_NP
  // hazards seep through, so gear, auras and pets together hold less, unless the party has had that room's soup.
  const HAZ_SEEP_NP = 6, HAZ_SEEP = 0.1, HAZ_SEEP_UP = 0.02, seepAt = t => (t >= HAZ_SEEP_NP ? HAZ_SEEP + HAZ_SEEP_UP * (t - HAZ_SEEP_NP) : 0);
  const hazSeep = (s, k) => (safeOn(s) || !fishOpen(s) || soupOn(s, k) ? 0 : seepAt(npFoeTier(s, s.floor)));
  const hazProt = (s, id, k) => { const b = soupOn(s, k); return Math.max(0, Math.min(HAZ_CAP, hazAura(s) + petAura(s) + wearVal(s, id, 'wr_' + k) + (b ? b.v : 0)) - hazSeep(s, k)); };
  // What is left of hazard k for one hero: 0 when that hazard isn't here.
  function hazCut(s, id, k) { const h = hazardOn(s); return h && h.id === k ? hazFull(s, h) * (1 - hazProt(s, id, k)) : 0; }
  // Called when the next foe is due: the first fight of a floor decides what kind of floor it is.
  function rollRoom(s, now, rng, events) {
    if (s.room && s.room.f === s.floor) return;
    s.room = { f: s.floor, k: '' };
    if (s.foeIdx || s.floor < HAZ_FLOOR || isBossFloor(s.floor) || (s.wb && s.wb.until > now) || (s.xmas && s.xmas.on)) return;
    const r = rng || Math.random; if (r() >= hazChance(npFoeTier(s, s.floor))) return;
    const h = HAZARDS[Math.floor(r() * HAZARDS.length)]; s.room.k = h.id;
    autoSoup(s, h.id, events); events && events.push({ type: 'room', k: h.id, first: !s.stats.roomsIn }); s.stats.roomsIn = (s.stats.roomsIn || 0) + 1;
  }
  // Clearing the room can turn up a warded piece: an extra find, so ordinary drops never become bound.
  function hazardClear(s, now, rng, events) {
    const h = hazardOn(s); if (!h) return;
    const r = rng || Math.random; s.stats.rooms = (s.stats.rooms || 0) + 1;
    soupUse(s, h.id, events); events && events.push({ type: 'roomclear', k: h.id });
    if (r() < HAZ_DROP && evOk(s, 'ward', now)) { evUse(s, 'ward', now); packFind(s, makeWard(s, s.floor, h.id, r), events, { f: s.floor }); }
  }
  function makeWard(s, f, k, rng) {
    const r = rng || Math.random, cl = Array.from(new Set(s.party.filter(id => id && !isGuest(s, id)).map(id => memberById(id).cls))), cls = cl[Math.floor(r() * cl.length)] || 'tank';
    const slot = r() < HAZ_DROP_RING ? 'ring' : ['head', 'chest', 'legs', 'feet'][Math.floor(r() * 4)];
    const it = { uid: Date.now().toString(36) + (uidSeq++), cls, slot, rar: r() < 0.25 ? 'epic' : 'rare', ilvl: npIlvl(s, f), up: 0, t: npT(s), wr: k };
    return normItem(rollEnch(it, r));
  }
  const npHealCut = s => (s.foe && !s.foe.world && s.foe.mods && s.foe.mods.includes('plague') ? 1 - NP_PLAGUE : 1);
  function healPerSec(s, id) { return healPerSec0(s, id) * npHealCut(s) * (1 - hazCut(s, id, 'wither')); }
  function healPerSec0(s, id) {
    if (!id || s.down[id]) return 0;
    return steadyHeal(s, id) * (1 - ghostSap(s, 'heal')) * (s.cc && ccOf(s, id) ? (ccOf(s, id).k === 'stun' ? 0 : CC.disarm.heal) : 1);
  }
  // A healer's heal/s before anything that comes and goes (down, stunned, disarmed, a Ghost Lantern, a Plague mark).
  // v132: the Training Grounds table uses this, so a healer who was down or stunned when it opened no longer shows "-".
  function steadyHeal(s, id) {
    if (!id || !lvl(s, id)) return 0;
    const bp = cardOf(s, id); if (bp) return CLASSES[memberById(id).cls].heal ? (bp.hl || 0) * guestK(s, id) * pathHeal(s) : 0;
    const m = memberById(id), hb = m && CLASSES[m.cls].heal; if (!hb) return 0;
    return (hb * scale(s, id) * gearMult(s, id, 'heal') * (1 + wearVal(s, id, 'heal')) * (1 + relicVal(s, 'censer')) * (1 + petVal(s, 'pheal') + fishVal(s, 'pheal')) * (1 + titleVal(s, 'pheal')) * (1 + EMBER_HP * s.embers) * (1 + FEAT_PER * featCount(s)) * sidePerk(s, 'heal') * (1 + campBonus(s, 'heal')) * (1 + sk(s, 'pheal') + (id === 'you' ? sk(s, 'heal') : 0))) * keeperMult(s) * pathHeal(s);
  }
  // Mana and stamina (John, 2026-11-24). Healers, mages and necromancers run on mana; rogues and tanks on stamina.
  // Every ability costs some. A healer also spends mana to heal: run dry and it stops healing and only attacks
  // until it has regained RES_WAKE, then heals again. Regen comes from the class, the hero's cooldown skills and gear.
  const RES_KIND = { healer: 'mana', mage: 'mana', necro: 'mana', rogue: 'stamina', tank: 'stamina', paladin: 'stamina', ranger: 'stamina', bard: 'mana' };
  const RES_MAX = 100, RES_REGEN = { mana: 3.5, stamina: 5 }, AB_COST = 30, SPEC_COST = 25, HEAL_DRAIN = 4.5, RES_WAKE = 30;
  const resKind = id => { const m = memberById(id); return m ? RES_KIND[m.cls] : null; };
  function resOf(s, id) { s.res = s.res || {}; const v = s.res[id]; return v == null || !(v >= 0) ? RES_MAX : Math.min(RES_MAX, v); }
  function resRegen(s, id) { const k = resKind(id); return k ? RES_REGEN[k] * (1 + wearVal(s, id, 'regen') + (id === 'you' ? Math.min(0.5, sk(s, 'cd')) : 0)) * (1 - hazCut(s, id, 'drain')) : 0; }
  function spendRes(s, id, n) { const v = resOf(s, id); if (v < n) return false; s.res[id] = v - n; return true; }
  const oom = (s, id) => !!(s.oom && s.oom[id]);
  function clickDamage(s, now) { return (1 + totalDps(s, now) * 0.05) * (1 + relicVal(s, 'whet')) * (1 + titleVal(s, 'tap')); }
  // What one tap hits for from the party's steady damage (no timed buffs), for the Training Grounds (v132).
  function steadyClick(s) { let d = 0; for (const id of s.party) d += steadyDps(s, id); return (1 + d * 0.05) * (1 + relicVal(s, 'whet')) * (1 + titleVal(s, 'tap')); }
  const goldMult = s => goldBase(s) * (1 + pathVal(s, 'gold'));
  // Gold bonuses without the Rekindle path: for prices, wages, quest rewards, Expeditions and festivals.
  function goldBase(s) { return friendMult(s) * keeperMult(s) * emberMult(s) * npBonus(s) * (1 + masteryVal(s, 'gold')) * (1 + gearGold(s)) * (1 + kup(s, 'purse')) * (1 + relicVal(s, 'locket')) * sidePerk(s, 'gold') * (1 + campBonus(s, 'gold')) * (1 + sk(s, 'gold')) * (1 + titleVal(s, 'gold')); }
  function critChance(s) { return 0.04 + petFx(s, 'shade') + relicVal(s, 'dice') + petVal(s, 'crit') + titleVal(s, 'crit') + sk(s, 'crit') + (fxOnW(s, 'die') ? 0.06 : 0) + (fxOnW(s, 'g1') ? 0.03 : 0); }
  function lanternTime(s) { return (BASE_LANTERN + kup(s, 'oil') + relicVal(s, 'lamp') + petVal(s, 'lamp') + titleVal(s, 'lamp') + campBonus(s, 'lamp') + sk(s, 'lantern') + (fxOnW(s, 'glass') ? 10 : 0) + powParty(s, 'lamp')) * (1 - pathVal(s, 'oil')); }
  // Capped (v124 fix): the Moth-wing Charm had no cap, so a hero who kept re-beating the Lampmother stacked it past
  // 97 levels and every fight became a Treasure Chest (Chipplin, 25 Nov 2026: +380M gold a second at floor 149/150).
  // v125 (John, 25 Nov 2026: "Chests should have a really low spawn rate... All events should have a low spawn rate.
  // Even a percentage a day cap would be good on top of it"): base 3% -> 1%, charm +2% max, 4% total, plus EV_DAY caps.
  const CHEST_BASE = 0.01, MOTH_MAX = 0.02, CHEST_MAX = 0.04;
  function chestChance(s) { return Math.min(CHEST_MAX, CHEST_BASE + Math.min(MOTH_MAX, relicVal(s, 'moth')) + sk(s, 'chest')); }
  // Daily caps on random events, per hero, reset at UTC midnight like the daily quests. Once a cap is hit that event
  // stops showing up until tomorrow (a normal foe takes its place). The Admin event spawner ignores the caps.
  const EV_DAY = { chest: 40, pack: 60, lock: 20, goblin: 6, ghost: 12, merchant: 8, mercy: 6, relic: 5, egg: 3, ward: 6, fgear: 6, pgear: 5, game: 60, herb: 60, spice: 12 };
  function evDay(s, now) {
    const d = new Date(now || s.clock || Date.now()).toISOString().slice(0, 10);
    if (!s.evd || s.evd.d !== d) s.evd = { d, n: {} };
    return s.evd;
  }
  // relic: repeat-guardian relics a day (John picked this 26 Nov 2026 after the PvE audit: farming a beaten guardian paid ~58 relic levels an hour).
  const evOk = (s, k, now) => (evDay(s, now).n[k] || 0) < EV_DAY[k];
  function evUse(s, k, now) { const e = evDay(s, now); e.n[k] = (e.n[k] || 0) + 1; }
  // Today's limits (John, 27 Nov 2026: "is there a way I can see my allocation for that day so I'm not just grinding?").
  // What each daily cap has used so far, for the Quest book and the Dashboard. Every cap turns over at UTC midnight.
  const EV_NAME = { relic: ['Relics from repeat guardians', 'A first clear (the kill that opens the way down) rolls a 35% chance and never counts.'], chest: ['Treasure chests', ''], lock: ['Locked chests', ''],
    pack: ['Monster packs', ''], goblin: ['Loot Goblins', ''], ghost: ['Ghost Lanterns', ''], merchant: ['Wandering merchants', ''], mercy: ['Mercy Corps rescues and wounded', ''], egg: ['Hatchery eggs found', 'From guardians, treasure chests and expeditions. World boss and festival eggs never count.'], ward: ['Warded gear found', 'From clearing hazard rooms.'], fgear: ['Gear pulled up while fishing', ''], pgear: ['Pet gear found', 'From guardians, treasure chests and Alliance elites. The world boss piece never counts.'], game: ['Deep Game for the kitchen', 'Mostly from animals in the Deep.'], herb: ['Herbs for the kitchen', 'From any ordinary monster. Each region has its own.'], spice: ['Rift Pepper for the kitchen', 'From elites and guardians.'] };
  function dayLimits(s, now) {
    const t = now || Date.now(), d = new Date(t).toISOString().slice(0, 10), n = s.evd && s.evd.d === d ? s.evd.n : {};
    const out = Object.keys(EV_NAME).filter(k => k === 'egg' || k === 'pgear' ? hatchOpen(s) : k === 'fgear' || k === 'game' || k === 'herb' || k === 'spice' ? fishOpen(s) : k !== 'ward' || (s.maxFloorEver || 1) >= HAZ_FLOOR).map(k => ({ k, name: EV_NAME[k][0], note: EV_NAME[k][1], used: Math.min(EV_DAY[k], n[k] || 0), max: EV_DAY[k] }));
    if (Object.keys(s.relics || {}).length) { const r = raisesToday(s, t); out.splice(1, 0, { k: 'raise', name: 'Relic raises', note: 'Codex, Relics. Win ' + RAISE_WINS + ' Expeditions in a day for a second one.', used: r.used, max: r.max }); }
    if (npPlus(s)) out.push({ k: 'press', name: 'Dust Press', note: 'Dust pressed at the Enchanter.', used: PRESS_DAY - Math.max(0, pressLeft(s, t)), max: PRESS_DAY });
    if (fishOpen(s)) out.push({ k: 'fgold', name: 'Fishmonger', note: 'Minutes of your income Marlow pays for whole fish.', used: Math.min(FISH_GOLD_DAY / 60, Math.round((FISH_GOLD_DAY - fishGoldLeft(s, t)) / 60)), max: FISH_GOLD_DAY / 60 });
    return { list: out, reset: Date.parse(d + 'T00:00:00Z') + 864e5 };
  }
  // ---------- The Hatchery (v162, John 3 Dec 2026: "a hatchery where they can collect animal eggs and raise them...
  // a bonus depending on the egg class") ----------
  // Eggs drop from guardians, treasure chests, Hard+ expeditions, world boss weekends and festivals (EV_DAY.egg a day,
  // festivals and the first egg aside). An egg warms in a nest on a real-time timer, hatches into a pet, and the pet
  // grows (Hatchling, Young, Grown) from fighting time while it walks with the party, or from Dust treats (PET_TREAT_DAY
  // a day). The walking pet gives its kind's bonus by rarity and stage; every different pet grown (kind + rarity) adds
  // PET_COLL party damage. Pets stay through Rekindle and NP+ (NP_KEEP), never give gold, and do nothing in the Ember
  // Ring (ui.js ringBuild sets them aside). Hardcore has its own Hatchery (its own save). Design + sim: Claude Doc
  // "Lanternhold Hatchery design" (3 Dec 2026).
  const PET_KINDS = [
    { id: 'ember', egg: 'Ember egg', pet: 'Drakeling', k: 'pdps', u: '%', v: [0.02, 0.03, 0.05, 0.07, 0.10], what: 'party damage' },
    { id: 'stone', egg: 'Stone egg', pet: 'Shellback', k: 'php', u: '%', v: [0.02, 0.03, 0.05, 0.07, 0.10], what: 'party health' },
    { id: 'bloom', egg: 'Bloom egg', pet: 'Lantern-moth', k: 'pheal', u: '%', v: [0.03, 0.05, 0.07, 0.10, 0.14], what: 'party healing' },
    { id: 'shade', egg: 'Shade egg', pet: 'Owlet', k: 'crit', u: '%', v: [0.005, 0.01, 0.015, 0.02, 0.03], what: 'critical chance' },
    { id: 'gild', egg: 'Gilded egg', pet: 'Magpie', k: 'loot', u: '%', v: [0.03, 0.05, 0.07, 0.10, 0.14], what: 'gear finds' },
    { id: 'glow', egg: 'Glow egg', pet: 'Glow-newt', k: 'lamp', u: 's', v: [1, 2, 3, 4, 6], what: 'lantern time on guardians' },
  ];
  // Festival pets: looks only, no bonus, not in the collection count. art = the sprite they share, hue = its tint.
  const PET_LOOKS = { frost: { id: 'frost', egg: 'Frost egg', pet: 'Frost Owlet', art: 'shade', hue: 320, fest: 'night26' },
    deer: { id: 'deer', egg: 'Jingle egg', pet: 'Reindeer Calf', art: 'deer', hue: 0, fest: 'xmas26' },
    snow: { id: 'snow', egg: 'Snow egg', pet: 'Snowling Pup', art: 'snow', hue: 0, fest: 'xmas26b' },
    thaw: { id: 'thaw', egg: 'Thaw egg', pet: 'Brook-newt', art: 'glow', hue: 290, fest: 'thaw27' },
    otter: { id: 'otter', egg: 'Otter egg', pet: 'Meltwater Otter', art: 'otter', hue: 0, fest: 'sea2' } };
  const PET_RAR = [
    { id: 'common', n: 'Common', h: 1, grow: 2 }, { id: 'fine', n: 'Uncommon', h: 3, grow: 6 }, { id: 'rare', n: 'Rare', h: 6, grow: 12 },
    { id: 'epic', n: 'Epic', h: 12, grow: 24 }, { id: 'legend', n: 'Legendary', h: 24, grow: 72 },
  ];
  const PET_STAGE = [{ n: 'Hatchling', at: 0, k: 0.4 }, { n: 'Young', at: 0.35, k: 0.7 }, { n: 'Grown', at: 1, k: 1 }];
  const PET_AURA = { epic: 0.08, legend: 0.12 }; // share of every hazard blocked, Grown
  const PET_COLL = 0.003, PET_EGGS_MAX = 12, PET_TREAT_DAY = 6, PET_TREAT_S = 1800, PET_HLV = 10, PET_NEST2 = 151;
  const PET_CH = { boss: 0.02, chest: 0.01, exp: 0.10 };
  const petKind = id => PET_KINDS.find(k => k.id === id) || PET_LOOKS[id] || null;
  const petRarI = r => Math.max(0, PET_RAR.findIndex(x => x.id === r));
  const hatchOpen = s => !!s && (s.hero ? heroLv(s) >= PET_HLV : (s.maxFloorEver || 1) >= 20);
  // Once earned, the second nest stays (John, 31 Dec 2026). A New Playthrough puts maxFloorEver back to 1, but nobody
  // starts one without beating floor 150 first, so any tier above 0 has earned it.
  const petNests = s => 1 + ((s.maxFloorEver || 1) >= PET_NEST2 || npTier(s) > 0 ? 1 : 0);
  function petsOf(s) {
    const p = s.pets = s.pets && typeof s.pets === 'object' ? s.pets : {};
    if (!Array.isArray(p.eggs)) p.eggs = []; if (!Array.isArray(p.nest)) p.nest = []; if (!Array.isArray(p.list)) p.list = [];
    if (!p.got || typeof p.got !== 'object') p.got = {}; p.n = p.n | 0;
    return p;
  }
  const petStage = pt => { const r = PET_RAR[petRarI(pt.r)], f = Math.min(1, (pt.g || 0) / (r.grow * 3600)); return f >= 1 ? 2 : f >= PET_STAGE[1].at ? 1 : 0; };
  const petGrowPct = pt => Math.min(1, (pt.g || 0) / (PET_RAR[petRarI(pt.r)].grow * 3600));
  const petWalker = s => { const p = s.pets; if (!p || !p.walk || !Array.isArray(p.list)) return null; return p.list.find(x => x.id === p.walk) || null; };
  // The walking pet's bonus for stat k (same keys as the Perks tab), plus the collection bonus on party damage.
  function petVal(s, k) {
    if (!s || !s.pets || s.pets.off) return 0;
    let v = 0; const w = petWalker(s), kd = w && PET_KINDS.find(x => x.id === w.k);
    if (kd && kd.k === k) v += kd.v[petRarI(w.r)] * PET_STAGE[petStage(w)].k * petBonusK(s, w);
    if (k === 'pdps') v += PET_COLL * petCollCount(s);
    return v;
  }
  // v191 (John, 29 Dec 2026: "epic pets that have a stat and a aura that does a small protection"): the walking pet, from
  // Epic up, also shields the whole party from a little of every hazard room, on top of the Paladin's aura and warded gear.
  const petAuraOf = (pt, stage) => (PET_KINDS.some(x => x.id === pt.k) ? (PET_AURA[pt.r] || 0) * PET_STAGE[stage == null ? petStage(pt) : stage].k : 0);
  function petAura(s) { const w = s.pets && !s.pets.off ? petWalker(s) : null; return w ? petAuraOf(w) : 0; }
  const petAuraText = v => 'Aura: blocks ' + (Math.round(v * 1000) / 10) + '% of every hazard';
  const petCollCount = s => { const g = s.pets && s.pets.got; if (!g) return 0; let n = 0; for (const key in g) { const [k, r] = key.split('_'); if (PET_KINDS.some(x => x.id === k) && PET_RAR.some(x => x.id === r)) n++; } return Math.min(n, PET_KINDS.length * PET_RAR.length); };
  // Rarity odds by depth: deeper floors roll better eggs. Legendary only from floor 231 (and the world boss).
  function petRollRar(s, f, r, boost) {
    const w = f > 230 ? [30, 30, 22, 13, 5] : f > 150 ? [40, 32, 18, 10, 0] : f > 100 ? [55, 30, 15, 0, 0] : f > 75 ? [65, 28, 7, 0, 0] : [78, 22, 0, 0, 0];
    let t = w.reduce((a, b) => a + b, 0), x = r() * t; for (let i = 0; i < w.length; i++) { if ((x -= w[i]) < 0) return PET_RAR[i].id; }
    return PET_RAR[0].id;
  }
  // Each region leans to one egg kind (60%); the rest are any kind.
  function petRollKind(s, f, r) { return r() < 0.6 ? PET_KINDS[regionNo(f) % PET_KINDS.length].id : PET_KINDS[Math.floor(r() * PET_KINDS.length)].id; }
  function addEgg(s, k, rar, src, events, now) {
    const p = petsOf(s); if (p.eggs.length >= PET_EGGS_MAX) { events && events.push({ type: 'eggfull', k, r: rar }); return null; }
    const e = { id: 'e' + (++p.n), k, r: rar, at: now || Date.now(), src: src || '' };
    p.eggs.push(e); s.stats.eggs = (s.stats.eggs || 0) + 1;
    events && events.push({ type: 'egg', egg: e });
    return e;
  }
  // A random find: src is 'boss', 'chest' or 'exp'. Counts toward EV_DAY.egg.
  function eggFind(s, src, f, rng, events, now) {
    if (!hatchOpen(s) || s.mode === 'solo' && !s.hero) return null;
    const r = rng || Math.random;
    if (r() >= (PET_CH[src] || 0) || !evOk(s, 'egg', now)) return null;
    if (petsOf(s).eggs.length >= PET_EGGS_MAX) return null;
    evUse(s, 'egg', now); if (!evOk(s, 'egg', now)) events && events.push({ type: 'daycap', k: 'egg' });
    return addEgg(s, petRollKind(s, f, r), petRollRar(s, f, r), src, events, now);
  }
  // The first egg, once, when the Hatchery opens.
  function petFirstEgg(s, events, now) { const p = petsOf(s); if (p.first || !hatchOpen(s)) return null; p.first = now || Date.now(); return addEgg(s, 'ember', 'common', 'first', events, now); }
  // World boss weekend: one egg per player who fought; rarity rises with phases broken (0..10). Outside the day cap.
  function eggBoss(s, phases, rng, events, now) {
    if (!hatchOpen(s)) return null; const r = rng || Math.random, ph = Math.max(0, Math.min(10, phases | 0));
    const w = [Math.max(5, 50 - ph * 5), 30, 10 + ph * 2, 6 + ph * 2, 2 + ph], t = w.reduce((a, b) => a + b, 0); let x = r() * t, i = 0; for (; i < 4; i++) { if ((x -= w[i]) < 0) break; }
    return addEgg(s, PET_KINDS[Math.floor(r() * PET_KINDS.length)].id, PET_RAR[i].id, 'wb', events, now);
  }
  // The festival's looks-only egg, once per festival (p.fg). It used to be lost for good when the festival was claimed with a
  // full basket or below hero level 10, as after a New Playthrough (Kyvia, 25 Dec 2026). Now it waits: tick calls this until it fits.
  function eggFest(s, events, now) {
    let got = null;
    for (const f of FESTIVALS) {
      if (!s.feats[f.feat]) continue;
      const lk = Object.values(PET_LOOKS).find(x => x.fest === f.id); if (!lk) continue;
      const p = petsOf(s); if (!p.fg || typeof p.fg !== 'object') p.fg = {};
      if (p.fg[lk.id]) continue;
      if ([...p.eggs, ...p.nest, ...p.list].some(x => x.k === lk.id) || (p.seen && p.seen[lk.id + '_common'])) { p.fg[lk.id] = 1; continue; }
      if (!hatchOpen(s) || p.eggs.length >= PET_EGGS_MAX) continue;
      got = addEgg(s, lk.id, 'common', 'gift', events, now); p.fg[lk.id] = 1;
    }
    return got;
  }
  // The festival egg still waiting for room or for the Hatchery to open, or null.
  const eggFestWaits = s => { const f = FESTIVALS.find(x => { const lk = s.feats[x.feat] && Object.values(PET_LOOKS).find(q => q.fest === x.id); return lk && !(petsOf(s).fg || {})[lk.id]; }); return f ? Object.values(PET_LOOKS).find(q => q.fest === f.id) : null; };
  const hatchMs = e => (PET_LOOKS[e.k] ? 1 : PET_RAR[petRarI(e.r)].h) * 3600e3;
  function nestEgg(s, eggId, now) {
    const p = petsOf(s); if (p.nest.length >= petNests(s)) return { ok: false, why: 'Every nest is warming an egg' };
    const i = p.eggs.findIndex(e => e.id === eggId); if (i < 0) return { ok: false, why: 'No such egg' };
    const e = p.eggs.splice(i, 1)[0]; now = now || Date.now(); e.warm = now; e.done = now + hatchMs(e);
    p.nest.push(e); return { ok: true, egg: e };
  }
  function unnestEgg(s, eggId) {
    const p = petsOf(s), i = p.nest.findIndex(e => e.id === eggId); if (i < 0 || p.eggs.length >= PET_EGGS_MAX) return false;
    const e = p.nest.splice(i, 1)[0]; delete e.warm; delete e.done; p.eggs.push(e); return true;
  }
  const PET_NAME_MAX = 16;
  // Hatches a warm egg whose time is up. name: what the player called it (the UI runs the name filter).
  function hatchEgg(s, eggId, name, now) {
    const p = petsOf(s), i = p.nest.findIndex(e => e.id === eggId); now = now || Date.now();
    if (i < 0 || p.nest[i].done > now) return null;
    const e = p.nest.splice(i, 1)[0], kd = petKind(e.k);
    const pt = { id: 'p' + (++p.n), k: e.k, r: e.r, name: String(name || '').replace(/[<>&"]/g, '').trim().slice(0, PET_NAME_MAX) || kd.pet, g: 0, at: now };
    p.list.push(pt); s.stats.hatched = (s.stats.hatched || 0) + 1;
    if (!p.walk) p.walk = pt.id;
    return pt;
  }
  const scrapEggDust = e => 5 + 10 * petRarI(e.r);
  function scrapEgg(s, eggId) { const p = petsOf(s), i = p.eggs.findIndex(e => e.id === eggId); if (i < 0) return 0; const e = p.eggs.splice(i, 1)[0], d = scrapEggDust(e); s.dust = (s.dust || 0) + d; return d; }
  // v164 release (John, 5 Dec 2026, picked "Release for Dust" for Kyvia's repeat-pet post): a hatched pet can be
  // released for the same Dust as scrapping its egg, so a hatch never pays more than a scrap. The Pet Log keeps the
  // find (p.seen) and the Grown mark (p.got), so the collection bonus never drops. A walking pet stops walking.
  function releasePet(s, id) {
    const p = petsOf(s), i = p.list.findIndex(x => x.id === id); if (i < 0) return 0;
    const pt = p.list.splice(i, 1)[0], d = scrapEggDust(pt);
    if (!p.seen || typeof p.seen !== 'object') p.seen = {}; p.seen[pt.k + '_' + pt.r] = 1;
    if (p.walk === id) p.walk = null;
    s.dust = (s.dust || 0) + d; s.stats.released = (s.stats.released || 0) + 1; return d;
  }
  function petWalk(s, id) { const p = petsOf(s); if (id && !p.list.some(x => x.id === id)) return false; p.walk = id || null; return true; }
  function petRename(s, id, name) { const pt = petsOf(s).list.find(x => x.id === id), n = String(name || '').replace(/[<>&"]/g, '').trim().slice(0, PET_NAME_MAX); if (!pt || !n) return false; pt.name = n; return true; }
  // Growth: seconds of fighting while walking (tick), and Dust treats (half an hour each, PET_TREAT_DAY a day).
  function petGrow(s, sec) {
    const w = petWalker(s); if (!w || PET_LOOKS[w.k]) return null;
    const need = PET_RAR[petRarI(w.r)].grow * 3600, st0 = petStage(w), lv0 = petLv(w), over = sec - Math.min(sec, Math.max(0, need - (w.g || 0)));
    if (lv0 >= PET_LV_MAX) return null;
    if ((w.g || 0) < need) w.g = Math.min(need, (w.g || 0) + sec);
    if (over > 0) w.x = Math.min(PET_LV_S[PET_LV_MAX], (+w.x || 0) + over);
    const st1 = petStage(w), lv1 = petLv(w);
    if (st1 === 2 && st0 < 2) { const p = petsOf(s), key = w.k + '_' + w.r; if (!p.got[key]) p.got[key] = Date.now(); }
    return st1 > st0 || lv1 > lv0 ? { pet: w, stage: st1, up: st1 > st0, lv: lv1 } : null;
  }
  const petTreatCost = s => Math.round(20 + Math.min(STORY_END, s.maxFloorEver || 1) * 1.5);
  function petTreatsLeft(s, now) { const d = new Date(now || Date.now()).toISOString().slice(0, 10), t = petsOf(s).treat; return PET_TREAT_DAY - (t && t.d === d ? t.n : 0); }
  function petTreat(s, id, now) {
    const p = petsOf(s), pt = p.list.find(x => x.id === id); now = now || Date.now();
    if (!pt || PET_LOOKS[pt.k]) return { ok: false, why: 'No such pet' };
    if (petLv(pt) >= PET_LV_MAX) return { ok: false, why: 'Already at the highest pet level' };
    if (petTreatsLeft(s, now) <= 0) return { ok: false, why: 'No treats left today' };
    const c = petTreatCost(s); if ((s.dust || 0) < c) return { ok: false, why: 'Not enough Dust' };
    s.dust -= c; const d = new Date(now).toISOString().slice(0, 10); p.treat = p.treat && p.treat.d === d ? p.treat : { d, n: 0 }; p.treat.n++;
    const w0 = p.walk; p.walk = id; const up = petGrow(s, PET_TREAT_S); p.walk = w0;
    return { ok: true, cost: c, up };
  }
  // ---------- Pet levels, pet attacks and pet gear (v200, John, 30 Dec 2026) ----------
  // John: "a special pet attack that has a long cooldown. each pet with their own ability that reflects their type", "let the
  // pet level as well... the longer it is with you or feeding it dusts help level it", then forged pet gear any pet can wear and
  // pet-specific drops "that have rarity.. all the way to mythic".
  // Pet level 1 to 10 is the old growing up (10 = Grown), so no pet lost anything. After that pt.x counts seconds walked or fed.
  const PET_LV_GROWN = 10, PET_LV_MAX = 50, PET_LV_ATK = 0.3, PET_LV_BONUS = 0.1;
  const PET_LV_S = (() => { const a = []; let t = 0; for (let n = 0; n <= PET_LV_MAX; n++) { a[n] = t; if (n >= PET_LV_GROWN) t += (1 + 0.4 * (n - PET_LV_GROWN)) * 3600; } return a; })();
  function petLv(pt) {
    if (!pt || PET_LOOKS[pt.k]) return 0;
    const g = petGrowPct(pt); if (g < 1) return 1 + Math.floor(g * (PET_LV_GROWN - 1));
    const x = +pt.x || 0; let n = PET_LV_GROWN; while (n < PET_LV_MAX && x >= PET_LV_S[n + 1]) n++; return n;
  }
  // Progress to the next pet level: { f: 0..1, s: seconds of walking left }.
  function petLvNext(pt) {
    const n = petLv(pt); if (!n || n >= PET_LV_MAX) return null;
    if (n < PET_LV_GROWN) { const need = PET_RAR[petRarI(pt.r)].grow * 3600, a = need * (n - 1) / 9, b = need * n / 9; return { f: Math.max(0, Math.min(1, ((pt.g || 0) - a) / (b - a))), s: Math.max(0, b - (pt.g || 0)) }; }
    const a = PET_LV_S[n], b = PET_LV_S[n + 1], x = +pt.x || 0; return { f: Math.max(0, Math.min(1, (x - a) / (b - a))), s: Math.max(0, b - x) };
  }
  const petLvK = pt => Math.max(0, petLv(pt) - PET_LV_GROWN) / (PET_LV_MAX - PET_LV_GROWN);

  // Pet gear: { id, k, s, r, up, fg }. k = the only pet kind that can wear it ('' = forged, any pet), s = slot. It lives in
  // s.pets.gear, never in the pack, so it can't be traded and no server sees it. A pet wears it by id: pt.w[slot].
  const PG_SLOTS = [{ id: 'collar', n: 'Collar' }, { id: 'harness', n: 'Harness' }, { id: 'charm', n: 'Charm' }];
  const PG_RAR = [
    { id: 'common', v: 0.03, lv: 1, up: 5, scrap: 1 }, { id: 'fine', v: 0.05, lv: 1, up: 10, scrap: 3 }, { id: 'rare', v: 0.08, lv: 5, up: 20, scrap: 8 },
    { id: 'epic', v: 0.11, lv: 10, up: 40, scrap: 20 }, { id: 'legend', v: 0.15, lv: 20, up: 80, scrap: 60 }, { id: 'mythic', v: 0.2, lv: 30, up: 160, scrap: 160 },
  ];
  const PG_CH = { boss: 0.04, chest: 0.02, elite: 0.02 }, PG_MAX = 40, PG_UP = 0.05, PG_MYTHIC_FLOOR = 231;
  const PG_WORD = { ember: ['Cinder', 'Kilnheart'], stone: ['Shellbound', 'Worldshell'], bloom: ['Moonpetal', 'Moonmother'], shade: ['Nightfeather', 'Duskwing'], gild: ['Trinket', 'Hoardlight'], glow: ['Glimmer', 'Starwell'] };
  // Forged pieces fit any pet: a Rare trio to start with, and one of the two Mythic sets (John: "have 2 pet mythic sets. One forged
  // only... and one that can only be found through drops per pet"). The biggest satchel holds 1,000 parts, so Mythics cost that.
  const PG_FORGE = [
    { id: 'pf1', s: 'collar', r: 'rare', name: 'Wayfarer’s Collar' }, { id: 'pf2', s: 'harness', r: 'rare', name: 'Wayfarer’s Harness' }, { id: 'pf3', s: 'charm', r: 'rare', name: 'Wayfarer’s Whistle' },
    { id: 'pf4', s: 'collar', r: 'mythic', name: 'Longroad Collar' }, { id: 'pf5', s: 'harness', r: 'mythic', name: 'Longroad Harness' }, { id: 'pf6', s: 'charm', r: 'mythic', name: 'Longroad Bell' },
  ];
  const PG_PARTS = { rare: 150, mythic: 1000 }, PG_FDUST = { rare: 200, mythic: 5000 };
  // Set bonuses for Mythic pieces of the same set. Forged: 2 = +10% own bonus, 3 = +15% attack. Found: 2 = +10% attack, 3 = charm power x1.5.
  const PG_SET = { f2: 0.1, f3: 0.15, d2: 0.1, d3: 1.5 };
  const pgRar = r => PG_RAR.find(x => x.id === r) || PG_RAR[0];
  function petGearOf(s) { const p = petsOf(s); if (!Array.isArray(p.gear)) p.gear = []; return p.gear; }
  const pgById = (s, id) => (id && petGearOf(s).find(g => g.id === id)) || null;
  const pgName = g => { const f = g.fg && PG_FORGE.find(x => x.s === g.s && x.r === g.r); return (f ? f.name : (PG_WORD[g.k] || ['Plain', 'Plain'])[g.r === 'mythic' ? 1 : 0] + ' ' + (PG_SLOTS.find(x => x.id === g.s) || PG_SLOTS[0]).n) + (g.up ? ' +' + g.up : ''); };
  const pgVal = g => pgRar(g.r).v * (1 + PG_UP * Math.max(0, Math.min(UP_MAX, g.up | 0)));
  const pgFits = (g, pt) => !!g && !!pt && !PET_LOOKS[pt.k] && (g.fg ? true : g.k === pt.k) && petLv(pt) >= pgRar(g.r).lv;
  const pgWearer = (s, id) => petsOf(s).list.find(pt => pt.w && Object.keys(pt.w).some(k => pt.w[k] === id)) || null;
  function pgWorn(s, pt, slot) { const g = pt && pt.w && pgById(s, pt.w[slot]); return g && g.s === slot && pgFits(g, pt) ? g : null; }
  const pgWornV = (s, pt, slot) => { const g = pgWorn(s, pt, slot); return g ? pgVal(g) : 0; };
  // Mythic pieces worn from one set: { fg, n } (three slots, so only one set can reach two).
  function pgSet(s, pt) { let f = 0, d = 0; for (const x of PG_SLOTS) { const g = pgWorn(s, pt, x.id); if (g && g.r === 'mythic') { if (g.fg) f++; else d++; } } return f >= d ? { fg: true, n: f } : { fg: false, n: d }; }
  const pgSetName = (k, fg) => (fg ? 'Longroad' : PG_WORD[k][1]) + ' set';
  const pgSetText = (k, fg) => fg ? ['+' + PG_SET.f2 * 100 + '% to the pet’s own bonus', '+' + PG_SET.f3 * 100 + '% attack strength'] : ['+' + PG_SET.d2 * 100 + '% attack strength', 'The charm’s power is half again as strong'];
  // What the walking pet's own bonus is multiplied by: pet level past Grown and its harness.
  const petBonusK = (s, pt) => 1 + PET_LV_BONUS * petLvK(pt) + pgWornV(s, pt, 'harness') + (x => x.fg && x.n >= 2 ? PG_SET.f2 : 0)(pgSet(s, pt));
  function wearPetGear(s, petId, gid) {
    const pt = petsOf(s).list.find(x => x.id === petId), g = pgById(s, gid); if (!pgFits(g, pt)) return false;
    const w = pgWearer(s, gid); if (w) delete w.w[g.s];
    if (!pt.w || typeof pt.w !== 'object') pt.w = {}; pt.w[g.s] = gid; return true;
  }
  // v203: the strongest gear this pet could wear now, set bonuses counted, as the pieces to put on (empty = nothing better).
  // It draws on loose pieces and on what other pets of the same kind wear, never on a different kind's forged pieces.
  function pgBest(s, petId) {
    const pt = petsOf(s).list.find(x => x.id === petId); if (!pt || PET_LOOKS[pt.k]) return [];
    const own = PG_SLOTS.map(x => pgWorn(s, pt, x.id)), pool = petGearOf(s).filter(g => { if (!pgFits(g, pt)) return false; const w = pgWearer(s, g.id); return !w || w.k === pt.k; });
    const score = c => { const m = c.filter(g => g && g.r === 'mythic'), f = m.filter(g => g.fg).length, d = m.length - f; return c.reduce((a, g) => a + (g ? pgVal(g) : 0), 0) + (f >= 2 ? PG_SET.f2 : 0) + (f >= 3 ? PG_SET.f3 : 0) + (d >= 2 ? PG_SET.d2 : 0) + (d >= 3 ? pgVal(c[2]) * (PG_SET.d3 - 1) : 0); };
    const top = l => l.sort((a, b) => pgVal(b) - pgVal(a))[0] || null;
    const opts = PG_SLOTS.map((x, i) => { const l = pool.filter(g => g.s === x.id); return [own[i], top(l.slice()), top(l.filter(g => g.r === 'mythic' && g.fg)), top(l.filter(g => g.r === 'mythic' && !g.fg))].filter((g, j, a) => g && a.indexOf(g) === j).concat(l.length || own[i] ? [] : [null]); });
    let best = own, bs = score(own);
    for (const a of opts[0]) for (const b of opts[1]) for (const c of opts[2]) { const v = score([a, b, c]); if (v > bs + 1e-9) { bs = v; best = [a, b, c]; } }
    return best.filter((g, i) => g && g !== own[i]);
  }
  function wearPetBest(s, petId) { const l = pgBest(s, petId); let n = 0; for (const g of l) if (wearPetGear(s, petId, g.id)) n++; return n; }
  function takePetGear(s, petId, slot) { const pt = petsOf(s).list.find(x => x.id === petId); if (!pt || !pt.w || !pt.w[slot]) return false; delete pt.w[slot]; return true; }
  const pgDust = g => pgRar(g.r).scrap;
  function scrapPetGear(s, id) { const l = petGearOf(s), i = l.findIndex(g => g.id === id); if (i < 0 || l[i].fg || pgWearer(s, id)) return 0; const d = pgDust(l[i]); l.splice(i, 1); s.dust = (s.dust || 0) + d; return d; }
  const pgSpare = s => petGearOf(s).filter(g => !g.fg && !g.up && (g.r === 'common' || g.r === 'fine') && !pgWearer(s, g.id));
  function scrapPetSpare(s) { const l = pgSpare(s); let d = 0; for (const g of l) d += scrapPetGear(s, g.id); return { n: l.length, dust: d }; }
  // Upgrades cost Dust, and forged pieces forge parts on top, at the same steps as any forged gear.
  const pgUpDust = g => pgRar(g.r).up * ((g.up | 0) + 1);
  const pgUpParts = g => (g.fg ? Math.ceil((PG_PARTS[g.r] || 0) * ((g.up | 0) + 1) / (UP_MAX * (UP_MAX + 1) / 2)) : 0);
  function upPetGear(s, id) {
    const g = pgById(s, id); if (!g || (g.up | 0) >= UP_MAX) return false; const d = pgUpDust(g), p = pgUpParts(g), f = forgeOf(s);
    if ((s.dust || 0) < d || f.p < p) return false;
    s.dust -= d; if (p) f.p = Math.round((f.p - p) * 100) / 100; g.up = (g.up | 0) + 1; return true;
  }
  // One of each forged piece; '' = can be made. Mythics wait for a pet that could wear them.
  function pgForgeWhy(s, id) {
    const rc = PG_FORGE.find(x => x.id === id); if (!rc || !hatchOpen(s)) return 'closed'; if (petGearOf(s).some(g => g.fg && g.s === rc.s && g.r === rc.r)) return 'made';
    if (!petsOf(s).list.some(pt => petLv(pt) >= pgRar(rc.r).lv)) return 'lv';
    const c = PG_PARTS[rc.r], f = forgeOf(s); return satchelOf(s).cap < c ? 'satchel' : f.p < c ? 'parts' : (s.dust || 0) < PG_FDUST[rc.r] ? 'dust' : '';
  }
  function forgePetGear(s, id) {
    if (pgForgeWhy(s, id)) return null; const rc = PG_FORGE.find(x => x.id === id), f = forgeOf(s);
    f.p = Math.round((f.p - PG_PARTS[rc.r]) * 100) / 100; s.dust -= PG_FDUST[rc.r];
    const g = { id: 'g' + (++petsOf(s).n), k: '', s: rc.s, r: rc.r, up: 0, fg: 1 }; petGearOf(s).push(g); pgAutoWear(s, g); return g;
  }
  function pgAutoWear(s, g) { const w = petWalker(s); if (w && !(w.w && pgById(s, w.w[g.s])) && pgFits(g, w)) wearPetGear(s, w.id, g.id); }
  // A full box turns its weakest loose piece to Dust, or the find itself when nothing loose is weaker.
  function addPetGear(s, k, slot, r, src, events) {
    const l = petGearOf(s), g = { id: 'g' + (++petsOf(s).n), k, s: slot, r, up: 0 };
    if (l.length >= PG_MAX) { const w = l.filter(x => !x.fg && !pgWearer(s, x.id)).concat(g).sort((a, b) => pgVal(a) - pgVal(b))[0], d = pgDust(w); s.dust = (s.dust || 0) + d; if (w === g) { events && events.push({ type: 'pgear', g, src, dust: d }); return null; } l.splice(l.indexOf(w), 1); }
    l.push(g); pgAutoWear(s, g); events && events.push({ type: 'pgear', g, src }); return g;
  }
  // Rarity odds by depth, like eggs. Mythics: 1 in 50 finds from floor PG_MYTHIC_FLOOR, 1 in 200
  // from floor 151, and the world boss piece. A Mythic find fills a slot of that kind's set you don't own yet.
  const pgOdds = f => f >= PG_MYTHIC_FLOOR ? [28, 30, 22, 13, 5, 2] : f > 150 ? [38, 32, 19, 9.5, 1, 0.5] : f > 100 ? [52, 31, 14, 3, 0, 0] : f > 50 ? [62, 30, 8, 0, 0, 0] : [78, 22, 0, 0, 0, 0];
  const pgRoll = (w, r) => { let x = r() * w.reduce((a, b) => a + b, 0), i = 0; for (; i < w.length - 1; i++) if ((x -= w[i]) < 0) break; return PG_RAR[i].id; };
  const pgSlot = (s, k, rar, r) => { const own = petGearOf(s), l = rar === 'mythic' ? PG_SLOTS.filter(x => !own.some(g => !g.fg && g.k === k && g.s === x.id && g.r === 'mythic')) : PG_SLOTS, a = l.length ? l : PG_SLOTS; return a[Math.floor(r() * a.length)].id; };
  function petGearFind(s, src, f, rng, events, now) {
    const r = rng || Math.random; if (!hatchOpen(s) || r() >= (PG_CH[src] || 0) || !evOk(s, 'pgear', now)) return null;
    evUse(s, 'pgear', now); if (!evOk(s, 'pgear', now)) events && events.push({ type: 'daycap', k: 'pgear' });
    const k = petRollKind(s, f, r), rar = pgRoll(pgOdds(f), r); return addPetGear(s, k, pgSlot(s, k, rar, r), rar, src, events);
  }
  // World boss weekend: one piece with the egg, outside the day cap. 2% Mythic, up to 12% with all ten phases broken.
  const pgBossOdds = ph => [Math.max(5, 45 - ph * 4), 27, 16 + ph, 7 + ph, 3 + ph, 2 + ph];
  function petGearBoss(s, phases, rng, events) {
    if (!hatchOpen(s)) return null; const r = rng || Math.random, w = petWalker(s), k = w && !PET_LOOKS[w.k] && r() < 0.5 ? w.k : PET_KINDS[Math.floor(r() * PET_KINDS.length)].id;
    const rar = pgRoll(pgBossOdds(Math.max(0, Math.min(10, phases | 0))), r); return addPetGear(s, k, pgSlot(s, k, rar, r), rar, 'wb', events);
  }

  // Pet attacks. One shared cooldown (swapping pets never gives a second attack). v = strength by rarity when Grown, sec = how
  // long it lasts, tw = what a Mythic charm for that kind adds. dmg kinds are worth v seconds of the party's steady damage.
  // They sit out the world boss, so assault scores and personal bests stay comparable, and the Ember Ring runs on the server.
  const PET_CD = 120, PET_DAZE_MAX = 12;
  const PET_ATK = {
    ember: { n: 'Cinder Breath', v: [1.5, 2, 2.7, 3.4, 4.2], sec: 6, tw: 0.08 },
    stone: { n: 'Shell Wall', v: [0.12, 0.16, 0.2, 0.25, 0.3], sec: 8, tw: 3 },
    bloom: { n: 'Moonlit Dust', v: [0.12, 0.16, 0.2, 0.25, 0.3], sec: 8, tw: 0.015 },
    shade: { n: 'Silent Swoop', v: [1.1, 1.5, 2, 2.6, 3.2], crit: [0.05, 0.07, 0.09, 0.12, 0.15], sec: 10, tw: 0.4 },
    gild: { n: 'Shiny Snatch', v: [0.2, 0.3, 0.4, 0.5, 0.6], sec: 15, tw: 6 },
    glow: { n: 'Blinding Flash', v: [1, 1.3, 1.7, 2.1, 2.6], sec: 0, tw: 0.6 },
  };
  // The numbers for one pet right now: { v, crit, sec, tw, cd }.
  function petAtkNum(s, pt) {
    const a = pt && PET_ATK[pt.k]; if (!a) return null;
    const i = petRarI(pt.r), st = pgSet(s, pt), k = PET_STAGE[petStage(pt)].k * (1 + PET_LV_ATK * petLvK(pt) + pgWornV(s, pt, 'collar') + (st.fg ? (st.n >= 3 ? PG_SET.f3 : 0) : st.n >= 2 ? PG_SET.d2 : 0)), ch = pgWorn(s, pt, 'charm');
    const tw = ch && !ch.fg ? a.tw * pgVal(ch) / 0.2 * (!st.fg && st.n >= 3 ? PG_SET.d3 : 1) : 0, v = a.v[i] * k;
    return { n: a.n, v: pt.k === 'glow' ? v + tw : v, crit: a.crit ? a.crit[i] * k : 0, sec: pt.k === 'glow' ? v + tw : a.sec + (pt.k === 'stone' || pt.k === 'gild' ? tw : 0), tw, cd: PET_CD * (1 - (ch && ch.fg ? pgVal(ch) : 0)) };
  }
  function petAtkText(s, pt) {
    const x = petAtkNum(s, pt); if (!x) return ''; const o = v => String(Math.round(v * 10) / 10), p = v => o(v * 100) + '%';
    if (pt.k === 'ember') return 'Breathes fire for ' + o(x.v) + 's of party damage: half at once, half over ' + x.sec + 's' + (x.tw ? '. The foe takes ' + p(x.tw) + ' more damage while it burns' : '');
    if (pt.k === 'stone') return 'The party takes ' + p(x.v) + ' less damage for ' + o(x.sec) + 's';
    if (pt.k === 'bloom') return 'Heals the party for ' + p(x.v) + ' of its health and clears burns and poison' + (x.tw ? ', then heals ' + p(x.tw) + ' a second for ' + x.sec + 's' : '');
    if (pt.k === 'shade') return 'Strikes for ' + o(x.v) + 's of party damage' + (x.tw ? ', ' + p(x.tw) + ' more below half health' : '') + ', then +' + p(x.crit) + ' critical chance for ' + x.sec + 's';
    if (pt.k === 'gild') return '+' + p(x.v) + ' gear finds for ' + o(x.sec) + 's';
    return 'For ' + o(x.v) + 's the foe can’t act and the lantern doesn’t burn down';
  }
  const pgText = (g) => { const v = pgVal(g), p = x => Math.round(x * 1000) / 10 + '%', tw = PET_ATK[g.k] ? PET_ATK[g.k].tw * v / 0.2 : 0, o = Math.round(tw * 10) / 10;
    if (g.s === 'collar') return '+' + p(v) + ' attack strength'; if (g.s === 'harness') return '+' + p(v) + ' to the pet’s own bonus';
    if (g.fg) return 'The attack is ready ' + p(v) + ' sooner';
    return { ember: 'Cinder Breath: the foe takes ' + p(tw) + ' more damage while it burns', stone: 'Shell Wall lasts ' + o + 's longer', bloom: 'Moonlit Dust also heals ' + p(tw) + ' a second for 8s', shade: 'Silent Swoop hits ' + p(tw) + ' harder below half health', gild: 'Shiny Snatch lasts ' + o + 's longer', glow: 'Blinding Flash lasts ' + o + 's longer' }[g.k] || ''; };
  // The running effect: s.pets.fx = { k, v, tw, until }. Capped here, so an edited save gains nothing.
  const PET_FX_MAX = { ember: 1, stone: 0.55, bloom: 1, shade: 0.3, gild: 1.2, glow: 1 }, PET_TW_MAX = { ember: 0.18, bloom: 0.034 };
  function petFxOf(s, k, now) { const f = s.pets && s.pets.fx; if (!f || f.k !== k) return null; now = now || s.clock || Date.now(); return f.until > now && f.until <= now + 40000 ? f : null; }
  function petFx(s, k, now) { const f = petFxOf(s, k, now); return f ? Math.max(0, Math.min(PET_FX_MAX[k], +f.v || 0)) : 0; }
  function petTwist(s, k, now) { const f = petFxOf(s, k, now); return f ? Math.max(0, Math.min(PET_TW_MAX[k] || 0, +f.tw || 0)) : 0; }
  // One second of the party's steady damage: no timed buffs, so an attack can't be saved up for an Ember Storm.
  const petBase = s => { let d = 0; for (const id of s.party) if (id && !s.down[id]) d += steadyDps(s, id) * npMarkMult(s, id) * (1 - hazCut(s, id, 'gloom')); return d; };
  // Seconds until the attack is ready. A stamp too far ahead is a clock mistake.
  function petCdLeft(s, now) { const p = s.pets; if (!p || !p.atk) return 0; const l = (p.atk - (now || Date.now())) / 1000; return l > PET_CD ? 0 : Math.max(0, l); }
  // '' when the walking pet can attack right now.
  function petAtkWhy(s, now) {
    const w = petWalker(s); if (!w || s.pets.off || !PET_ATK[w.k]) return 'none';
    if (resting(s, now) || visiting(s)) return 'rest'; if (s.wb || (s.foe && s.foe.world)) return 'world'; if (petCdLeft(s, now) > 0) return 'cd';
    return !s.foe || (s.foeGap || 0) > now || s.foe.wounded || s.foe.lock || nexusOn(s) || !alive(s).length ? 'foe' : '';
  }
  function petAttack(s, now, rng, events) {
    now = now || Date.now(); if (petAtkWhy(s, now)) return false;
    const w = petWalker(s), x = petAtkNum(s, w), p = s.pets, foe = s.foe;
    p.atk = now + x.cd * 1000; s.stats.petAtks = (s.stats.petAtks || 0) + 1;
    let d = 0; p.fx = { k: w.k, v: 1, tw: x.tw, until: now + Math.min(x.sec, w.k === 'glow' ? PET_DAZE_MAX : 40) * 1000 };
    if (w.k === 'ember') { d = petBase(s) * x.v / 2; p.fx.v = Math.min(1, x.v / 2 / x.sec); }
    else if (w.k === 'shade') { d = petBase(s) * x.v * (foe.hp < foe.max * 0.5 ? 1 + x.tw : 1); p.fx.v = x.crit; }
    else if (w.k === 'stone' || w.k === 'gild') p.fx.v = x.v;
    else if (w.k === 'bloom') { healParty(s, x.v * npHealCut(s) * pathHeal(s), true); s.poison = {}; s.dots = {}; }
    events && events.push({ type: 'petatk', k: w.k, name: x.n, pet: w.name, dmg: d, sec: x.sec });
    if (foe.boss && beastTierOn(s, foe) && foe.gb !== 'bit' && foe.gb !== 'gone') { foe.gb = 'gone'; events && events.push({ type: 'gbeast', k: 'gone', pet: w.name }); }
    if (d) damageFoe(s, d, now, rng, events, 'pet');
    return true;
  }
  // Auto skills: worth spending right now?
  function petWants(s, now) {
    const w = petWalker(s), foe = s.foe; if (!w || !foe || foe.chest) return false;
    if (foe.boss && beastTierOn(s, foe) && !foe.gb) return false; // keep it for the guardian's beast
    if (foe.gb === 'warn') return true;
    const big = foe.boss || foe.hp > petBase(s) * 6, low = k => s.party.some(id => id && !s.down[id] && (s.hp[id] || 0) < maxHpOf(s, id) * k);
    switch (w.k) {
      case 'stone': return low(0.6);
      case 'bloom': return low(0.5);
      case 'gild': return true;
      case 'glow': return foe.boss ? foe.hp > petBase(s) * 6 : low(0.4);
    }
    return big;
  }
  function petTick(s, dt, now, rng, events) {
    if (!s.pets || !s.pets.walk) return;
    if (s.autoCast && petCdLeft(s, now) <= 0 && !petAtkWhy(s, now) && petWants(s, now)) petAttack(s, now, rng, events);
    if (!s.foe || s.foe.world || s.foe.wounded || s.foe.lock) return;
    const b = petFx(s, 'ember', now); if (b) damageFoe(s, petBase(s) * b * dt, now, rng, events, 'pet');
    const g = petTwist(s, 'bloom', now); if (g) healParty(s, g * npHealCut(s) * pathHeal(s) * dt, true);
  }
  // From NP+5 a guardian brings a beast of its own (John's rule, 29 Dec 2026: every new mechanic makes a later New Playthrough
  // harder). It growls GB_WARN seconds in and GB_BITE seconds in it snaps up lantern time. Any pet attack before that chases it off.
  const GB_NP = 5, GB_WARN = 8, GB_BITE = 14;
  const beastTierOn = (s, foe) => !!foe && foe.boss && !foe.world && !foe.xm && npFoeTier(s, s.floor) >= GB_NP;
  const beastLoss = n => (n >= GB_NP ? 4 + (n - GB_NP) : 0);
  function foeBeast(s, dt, events) {
    const foe = s.foe; if (!beastTierOn(s, foe) || foe.gb === 'gone' || foe.gb === 'bit') return;
    foe.gbT = (foe.gbT || 0) + dt;
    if (!foe.gb && foe.gbT >= GB_WARN) { foe.gb = 'warn'; events && events.push({ type: 'gbeast', k: 'warn', sec: GB_BITE - GB_WARN }); }
    else if (foe.gb === 'warn' && foe.gbT >= GB_BITE) { foe.gb = 'bit'; const n = beastLoss(npFoeTier(s, s.floor)); s.lantern += n; events && events.push({ type: 'gbeast', k: 'bit', sec: n }); }
  }
  // Every pet kind and rarity in the Pet Log: have = hatched at some time, grown = its bonus is earned, egg = an unhatched egg is
  // waiting. An egg is not "have": it was, and players scrapped eggs they still needed (Kyvia, 30 Dec 2026).
  function petLog(s) {
    const p = petsOf(s), out = [];
    for (const k of PET_KINDS) for (const r of PET_RAR) { const key = k.id + '_' + r.id; out.push({ k: k.id, r: r.id, grown: !!p.got[key], have: !!(p.seen && p.seen[key]) || p.list.some(x => x.k === k.id && x.r === r.id), egg: p.eggs.concat(p.nest).some(x => x.k === k.id && x.r === r.id) }); }
    return out;
  }
  // What an egg is worth to the Pet Log: 'need' = no such pet here and never grown, 'have' = one is growing, 'grown' = done, '' = looks only.
  function eggNeed(s, e) {
    if (!PET_KINDS.some(x => x.id === e.k)) return ''; const p = petsOf(s);
    return p.got[e.k + '_' + e.r] ? 'grown' : p.list.some(x => x.k === e.k && x.r === e.r) ? 'have' : 'need';
  }
  const petBonusText = (k, r, stage) => { const kd = PET_KINDS.find(x => x.id === k); if (!kd) return 'Looks only'; const v = kd.v[petRarI(r)] * (stage == null ? 1 : PET_STAGE[stage].k); return '+' + (kd.u === 's' ? (Math.round(v * 10) / 10) + 's ' : (Math.round(v * 1000) / 10) + '% ') + kd.what; };
  // ---------- Fishing (v191, John 29 Dec 2026: "a thing that levels on its own... gear you equip for it... a tackle box...
  // lures... lots of different fish... fish have length and weight... different poles... ability to enchant poles... a lucky
  // fishing hat... fish rarity", and "leveling fishing allows you to fish in higher level pools in the dungeons... and it
  // increases your chance [to] catch") ----------
  // Pools sit in the dungeon's regions: each needs its floor reached once (f.deep, kept through a New Playthrough) and a
  // fishing level. A line in the water gets a bite every FISH_EVERY seconds, also while away (at most FISH_AWAY), until the
  // basket is full; a bite is landed by chance (fishChance). FISH_CASTS a day can be cast by hand for better odds, bigger
  // fish and double fishing XP. Everything it needs is bought with Scales, its own money; pole enchants cost Dust. A fish is sold
  // whole for gold (capped a day) or cleaned for Scales and fillets to cook. Each kind caught adds FISH_COLL hero XP.
  // "luck also helps fishing... pull gear from fishing... a Mythic set for fishing that you can only get by fishing": the
  // hero's Luck stat adds to rare fish luck, FISH_LOOT of landed fish bring up a piece of ordinary gear (EV_DAY.fgear a day),
  // and Deep Pearls (from Legendary fish, Epic trophies and finished pools) make the five Tidecaller pieces.
  // s.fish survives Rekindle and NP+ (NP_KEEP). Nothing here touches the Ember Ring. Hardcore has its own (its own save).
  const FISH_HLV = 5, FISH_MAX = 60, FISH_EVERY = 600, FISH_AWAY = 24 * 3600, FISH_CASTS = 30, FISH_COLL = 0.001, FISH_FIND = 1 / 1200, FISH_LOOT = 1 / 40, PEARL_COST = 40, PEARL_LV = 30, PEARL_POOL = 3;
  const FISH_W = [62, 26, 9, 2.6, 0.4], FISH_XP = [10, 16, 30, 75, 250], FISH_PAY = [4, 8, 18, 50, 200];
  const FISH_POOLS = [
    { id: 'cis', n: 'Cellar Cistern', f: 1, lv: 1, hue: 190 }, { id: 'mos', n: 'Mosswater Pool', f: 11, lv: 5, hue: 130 },
    { id: 'fun', n: 'Glimmer Shallows', f: 21, lv: 10, hue: 170 }, { id: 'cin', n: 'The Quenching Pools', f: 41, lv: 15, hue: 20 },
    { id: 'arc', n: 'The Drowned Stacks', f: 51, lv: 20, hue: 215 }, { id: 'wee', n: 'The Weeping Basin', f: 101, lv: 26, hue: 200 },
    { id: 'sto', n: 'Stormglass Tarn', f: 121, lv: 32, hue: 255 }, { id: 'loc', n: 'The Murmuring Locks', f: 171, lv: 38, hue: 160 },
    { id: 'fen', n: 'Nightbloom Fen', f: 211, lv: 44, hue: 290 }, { id: 'tid', n: 'Tidewrack Harbor', f: 261, lv: 50, hue: 225 },
    // Only by boat (v209, Marlow's orders). `boat` is the boat it takes, `k` how deep it counts for Scales and XP (poolNo).
    { id: 'lak', n: 'The Still Lake', f: 31, lv: 12, hue: 205, boat: 1, k: 3 }, { id: 'bla', n: 'Blackwater Reach', f: 151, lv: 30, hue: 265, boat: 2, k: 6.5 },
    { id: 'sea', n: 'The Lightless Sea', f: 301, lv: 54, hue: 235, boat: 3, k: 10 },
  ];
  // Weight in pounds = FISH_SHAPE x length in inches cubed, give or take 12%.
  const FISH_SHAPE = { dace: 3.2e-4, carp: 6.5e-4, pike: 2.4e-4, eel: 0.6e-4, sun: 8e-4, cat: 4.5e-4, puff: 11e-4, ray: 5e-4, angler: 9e-4, sail: 2.8e-4 };
  // name | shape | body color | second color | shortest and longest, inches | meal (d damage, h health, m healing, x hero XP, l gear finds)
  // Eight to a pool, in this order of rarity: three Common, two Uncommon, one Rare, one Epic, one Legendary.
  const FISH_ORDER = [0, 0, 0, 1, 1, 2, 3, 4];
  const FISH = [
    ['Cellar Dace|dace|9fb4b0|e8d9a8|3|7|h', 'Rain-barrel Minnow|dace|7fa7c4|dfeaf0|2|5|x', 'Cobble Carp|carp|8d7a5c|c9b48a|8|18|h', 'Wickfin|sun|d9a441|fff0b8|4|9|d', 'Pipe Eel|eel|5f6b5a|a8b48c|14|30|m', 'Copper Loach|cat|b8683a|f0b27a|6|14|l', 'Lamplit Trout|pike|e0b04a|7a4a2a|12|26|x', 'Old Bucket Tom|cat|6b5a78|f2c14e|24|48|d'],
    ['Mossback Chub|carp|6f8f4f|c4d48c|6|14|h', 'Reed Darter|dace|8fb05f|f0e6a0|3|6|x', 'Pond Lantern|sun|c9b04a|6f8f3a|4|8|m', 'Crypt Catfish|cat|5a6b55|a5b89a|14|32|h', 'Duckweed Pike|pike|4f8a55|d2e08a|16|34|d', 'Gravel Puffer|puff|a89a78|e8dcb8|4|10|l', 'Emerald Sailfin|sail|2fae7a|f2e08a|14|28|x', 'Grandfather Moss|carp|3f6b3a|c8f08a|28|46|m'],
    ['Sporefin|dace|b48fd0|f0d8ff|3|7|x', 'Glowbelly|sun|7ad0c0|e8fff4|4|9|m', 'Cap Loach|cat|c08a7a|f4d0c0|6|13|h', 'Spotted Glimmer|pike|5fb8b0|fff2a0|12|24|l', 'Fungus Ray|ray|8a7ab8|d8c8ff|12|26|h', 'Violet Hatchet|sun|9a5fd0|ffd0f8|5|11|d', 'Inkcap Angler|angler|4a3f78|8af0e0|14|30|x', 'The Glimmer Queen|sail|c86ae0|fff6b0|24|44|l'],
    ['Cinder Smelt|dace|d0603a|ffc080|4|8|d', 'Slag Carp|carp|7a5048|ff9a5a|10|22|h', 'Soot Darter|dace|5a5050|ffa050|3|7|x', 'Bellows Puffer|puff|c87848|ffe0a0|6|13|d', 'Anvil Bream|sun|8a8a92|ffb060|8|17|h', 'Molten Eel|eel|e8552a|ffe07a|22|46|d', 'Forge Pike|pike|b03a2a|ffd060|22|42|l', 'Emberscale King|carp|f07a2a|fff0a0|30|52|d'],
    ['Inkfin|dace|3f5a8a|b8d0f0|4|8|x', 'Page Turner|ray|d8c8a0|8a7050|8|18|x', 'Vellum Flounder|sun|e0d4b0|a08a60|8|18|m', 'Bookworm Eel|eel|a07a5a|f0e0c0|18|38|x', 'Archive Cod|carp|5f7fa8|d8e8f8|14|30|h', 'Marginalia|sail|6a9ad0|ffe8a0|10|22|l', 'Drowned Scribe|angler|2f4a78|a8f0ff|18|36|x', 'The First Edition|ray|c89a3a|fff8d8|32|58|x'],
    ['Teardrop Dace|dace|8ac0e0|f0faff|4|9|m', 'Aqueduct Roach|carp|7a98a8|d0e4ec|8|17|h', 'Sluice Darter|pike|6ab0c0|e0f8f8|8|16|d', 'Weeping Loach|cat|5a88b0|b8e0ff|10|22|m', 'Archway Bream|sun|a0b0b8|f0e8d0|10|20|h', 'Saltwillow Eel|eel|78b8a8|e8ffe8|26|54|m', 'Mourning Sail|sail|4a68b0|d8d0ff|24|48|m', 'Lady of the Basin|pike|9adcf0|ffffff|40|68|m'],
    ['Sparkfin|dace|7a78e0|fff08a|4|9|d', 'Glass Tetra|sun|a8d8f0|e8f8ff|3|7|l', 'Thunder Chub|carp|5a5a90|d0c8ff|12|24|h', 'Static Puffer|puff|8a80d8|fff4a0|7|15|d', 'Prism Pike|pike|78c8e8|ffc0f0|20|40|l', 'Storm Ray|ray|4a4a98|a0e8ff|24|50|d', 'Lightning Eel|eel|f0e050|7a60e0|36|72|d', 'Tempest Sail|sail|6040d0|fff890|44|80|d'],
    ['Lockgate Minnow|dace|6a9a88|d8f0e0|3|7|x', 'Whisper Carp|carp|88a898|e0ecd8|12|26|m', 'Toll Perch|sun|b0984a|f0e4a8|8|17|l', 'Mutter Cat|cat|4f7068|a8d8c0|20|44|h', 'Chain Pickerel|pike|7a8a70|e8e0a0|18|38|d', 'Echo Angler|angler|2f5a58|8affd0|20|40|x', 'Keyhole Ray|ray|c0a050|3a5a50|28|56|l', 'The Lockkeeper|cat|3a4a48|ffd86a|50|88|h'],
    ['Petalfin|sun|e08ac0|fff0f8|4|9|m', 'Night Dace|dace|4a4078|d8b8f8|4|9|x', 'Bog Loach|cat|6a5a48|c8b080|10|22|h', 'Dream Puffer|puff|b088e0|ffe8ff|8|17|m', 'Orchid Sail|sail|d060b0|ffe08a|18|36|l', 'Moonpetal Eel|eel|c8c0f0|fff8d0|34|70|m', 'Fen Lurker|angler|38305a|ff9af0|26|50|d', 'The Midnight Bloom|sail|8a30c0|ffb8f0|46|84|x'],
    ['Harbor Herring|dace|7088a8|e8f4ff|6|12|h', 'Barnacle Bream|sun|98907a|e8e0c8|10|21|h', 'Rope Eel|eel|a08858|e8d8a8|28|56|d', 'Wreck Cod|carp|587898|c0d8e8|20|42|m', 'Anchor Ray|ray|485870|a8c0d8|34|66|h', 'Figurehead Pike|pike|b07848|ffe0a8|34|62|l', 'Ghostlight Angler|angler|203858|a0ffe8|34|64|x', 'The Tide Mother|ray|2a58a0|f0fcff|72|120|d'],
    ['Lakelight Smelt|dace|a8c8d8|f4fbff|4|9|m', 'Oarblade Bream|sun|b09868|f0e0b8|9|18|h', 'Silt Carp|carp|7a7058|c8b888|11|23|h', 'Ripple Ray|ray|6a98b0|d0ecf8|12|26|x', 'Driftwood Pike|pike|8a6a48|e0c898|18|38|d', 'Mirror Perch|sun|c0d4e0|ffffff|8|17|l', 'Undertow Eel|eel|3a6078|98e0f0|28|58|m', 'The Lake’s Regret|sail|4a7898|ffe0a0|32|58|x'],
    ['Inkwater Dace|dace|3a3458|b0a8e8|4|9|x', 'Coal Loach|cat|4a4448|c09078|11|24|d', 'Ferryman’s Chub|carp|68607a|d8d0e8|14|28|h', 'Lantern Snapper|sun|d08838|fff0a8|11|22|d', 'Hollow Eel|eel|584878|d0b8ff|30|62|m', 'Widow Ray|ray|302840|e88ab0|26|52|l', 'Blackwater Angler|angler|281c38|ffb870|28|56|x', 'Old Toll-Taker|cat|584060|ffd890|54|92|l'],
    ['Lightless Herring|dace|485878|c8d8ff|7|14|h', 'Brine Puffer|puff|7888a8|f0f4ff|10|20|m', 'Keel Bream|sun|605878|d0c8f0|12|24|h', 'Abyss Cod|carp|384868|a0c0f0|24|48|d', 'Cable Eel|eel|686070|e0d0b0|34|70|x', 'Starless Sail|sail|302858|e0c0ff|36|68|l', 'Trench Angler|angler|181830|80ffd8|38|72|d', 'What the Dark Kept|angler|201030|fff0b0|76|128|x'],
  ].flatMap((l, p) => l.map((t, i) => { const a = t.split('|'); return { id: FISH_POOLS[p].id + i, pool: FISH_POOLS[p].id, n: a[0], r: FISH_ORDER[i], sh: a[1], c: '#' + a[2], c2: '#' + a[3], a: +a[4], b: +a[5], m: a[6] }; }));
  // Wild fish (v209): two more to a pool that bite only at night or in one kind of weather (w). Same fields, then w and rarity.
  // They are not needed to finish a pool, never wanted by the daily price, and townsfolk in the Cup never land them.
  [
    ['Moonlit Gudgeon|dace|8890c0|f0f0ff|5|10|x|night|1', 'Gutterspout|pike|6a90a8|d8f0ff|10|22|m|rain|2'], ['Owl Carp|carp|7a6848|f0d898|12|24|h|night|1', 'Mistwort Ray|ray|a0b8a0|f0fff0|12|24|m|fog|2'],
    ['Nightcap Sunny|sun|6858a8|f8d0ff|5|10|l|night|1', 'Spore-rain Darter|dace|c8a0e0|fff8c0|5|10|x|rain|2'], ['Banked Ember|puff|a03828|ffd080|7|14|d|night|1', 'Steamback|cat|a8a0a0|ffe0d0|14|30|h|fog|2'],
    ['Candle-end Loach|cat|d8b878|fff4d0|9|20|x|night|1', 'The Blotted Page|ray|283858|f0e8d0|20|40|l|storm|3'], ['Vesper Bream|sun|7880b8|ffe8d0|10|20|m|night|1', 'Downpour Trout|pike|58a0c8|f0ffff|18|38|m|rain|2'],
    ['Afterglow Tetra|sun|b088f0|fff0a0|4|9|l|night|1', 'Thunderhead|cat|484880|fff860|30|60|d|storm|3'], ['Hush Eel|eel|506860|c8f0d8|24|50|x|night|1', 'Gatefog Perch|sun|b0c0b8|ffffff|9|18|l|fog|2'],
    ['Duskpetal|sail|7838a0|ffc8e0|14|28|m|night|1', 'Rainbloom|puff|e090d0|fffff0|10|20|m|rain|2'], ['Wharf Lurker|cat|404860|d0d8f0|26|52|h|night|1', 'The Gale Rider|sail|6088b8|fffff0|44|80|d|storm|3'],
    ['Star-counter|dace|505890|fff8c0|6|12|x|night|1', 'Fogbound Pike|pike|98a8b0|f8ffff|22|44|l|fog|2'], ['Ferry Bell|sun|a87840|ffe8a0|10|20|l|night|1', 'Blackrain Ray|ray|202848|90b8f0|28|56|d|rain|2'],
    ['Sleepless Cod|carp|587090|f8e8c8|26|52|h|night|1', 'The Drowned Thunder|eel|3040a0|fff890|60|118|d|storm|3'],
  ].forEach((l, p) => l.forEach((t, i) => { const a = t.split('|'); FISH.push({ id: FISH_POOLS[p].id + (8 + i), pool: FISH_POOLS[p].id, n: a[0], r: +a[8], sh: a[1], c: '#' + a[2], c2: '#' + a[3], a: +a[4], b: +a[5], m: a[6], w: a[7] }); }));
  const FISH_SHORE = FISH_POOLS.filter(p => !p.boat);
  const FISH_BY = {}; for (const x of FISH) FISH_BY[x.id] = x;
  // Fishing stats: spd bites come faster, hook chance to land, luck rarer fish, size longer fish, xp fishing XP, twin a second
  // fish on the same bite, save the lure is not used up.
  const FISH_STATS = { spd: 'faster bites', hook: 'chance to land a fish', luck: 'rare fish luck', size: 'fish size', xp: 'fishing XP', twin: 'chance of a second fish', save: 'chance to keep the lure' };
  const FISH_POLES = [
    { id: 'willow', n: 'Willow Switch', r: 0, lv: 1, cost: 0, s: {}, d: 'A bent branch and some string. It works.' },
    { id: 'ash', n: 'Ash Pole', r: 0, lv: 4, cost: 150, s: { hook: 0.04, spd: 0.05 }, d: 'Straight, plain and honest.' },
    { id: 'cane', n: 'Cane Fly Pole', r: 1, lv: 9, cost: 700, s: { spd: 0.2, luck: 0.05 }, d: 'Light and quick. Bites come fast.' },
    { id: 'iron', n: 'Ironwood Pole', r: 1, lv: 15, cost: 2000, s: { size: 0.3, hook: 0.1 }, d: 'Heavy as an oar. Big fish respect it.' },
    { id: 'glow', n: 'Glowcap Pole', r: 2, lv: 21, cost: 5000, s: { luck: 0.3, hook: 0.06, spd: 0.1 }, d: 'Rare fish follow the light.' },
    { id: 'ember', n: 'Emberline Pole', r: 2, lv: 28, cost: 11000, s: { spd: 0.35, hook: 0.08, luck: 0.15 }, d: 'The line is warm, and the water knows it.' },
    { id: 'storm', n: 'Stormglass Pole', r: 3, lv: 36, cost: 24000, s: { size: 0.4, luck: 0.3, hook: 0.12, spd: 0.15 }, d: 'It hums before a big one.' },
    { id: 'lamp', n: 'The Lampwright’s Pole', r: 4, lv: 46, cost: 60000, s: { spd: 0.35, luck: 0.45, size: 0.35, hook: 0.15 }, d: 'A little lantern hangs where the bell should be.' },
    { id: 'tide', n: 'Tidecaller', r: 5, lv: PEARL_LV, pearls: PEARL_COST, s: { spd: 0.4, luck: 0.55, size: 0.45, hook: 0.18 }, d: 'It leans toward the water by itself.' },
  ];
  // Tackle boxes: how many lures you can carry and how many fish the basket holds.
  const FISH_BOXES = [
    { n: 'Tin Box', r: 0, lv: 1, cost: 0, lures: 20, fish: 30 }, { n: 'Oak Tackle Box', r: 0, lv: 6, cost: 300, lures: 50, fish: 45 },
    { n: 'Brass Tackle Box', r: 1, lv: 14, cost: 1600, lures: 100, fish: 60 }, { n: 'Folding Tackle Box', r: 2, lv: 24, cost: 7000, lures: 200, fish: 80 },
    { n: 'Harbormaster’s Chest', r: 3, lv: 38, cost: 25000, lures: 400, fish: 100 },
  ];
  // Fishing gear, four slots. cost 0 with find: 1 turns up on the line only (FISH_FIND a bite, twice that by hand).
  const FISH_SLOTS = { hat: 'Hat', vest: 'Vest', boots: 'Boots', net: 'Net' };
  const FISH_GEAR = [
    { id: 'hat1', sl: 'hat', n: 'Straw Hat', r: 0, lv: 3, cost: 120, s: { luck: 0.05 } }, { id: 'hat2', sl: 'hat', n: 'Waxed Cap', r: 1, lv: 12, cost: 1100, s: { luck: 0.08, xp: 0.08 } },
    { id: 'hat3', sl: 'hat', n: 'Lamplit Hat', r: 2, lv: 27, cost: 8500, s: { luck: 0.15, xp: 0.12 } }, { id: 'hat4', sl: 'hat', n: 'Lucky Fishing Hat', r: 4, find: 1, s: { luck: 0.3, xp: 0.1 }, d: 'Three hooks in the brim and one good story each.' },
    { id: 'vest1', sl: 'vest', n: 'Patched Vest', r: 0, lv: 5, cost: 220, s: { size: 0.08 } }, { id: 'vest2', sl: 'vest', n: 'Pocket Vest', r: 1, lv: 14, cost: 1700, s: { size: 0.12, save: 0.1 } },
    { id: 'vest3', sl: 'vest', n: 'Oilskin Coat', r: 2, lv: 30, cost: 11000, s: { size: 0.2, save: 0.15 } }, { id: 'vest4', sl: 'vest', n: 'Grandmother’s Fishing Vest', r: 4, find: 1, s: { size: 0.3, save: 0.25 }, d: 'Eleven pockets. There is a sandwich in one of them.' },
    { id: 'boots1', sl: 'boots', n: 'Tarred Boots', r: 0, lv: 7, cost: 400, s: { spd: 0.05 } }, { id: 'boots2', sl: 'boots', n: 'Marsh Waders', r: 1, lv: 18, cost: 3200, s: { spd: 0.1 } },
    { id: 'boots3', sl: 'boots', n: 'Stillwater Boots', r: 2, lv: 34, cost: 15000, s: { spd: 0.15, hook: 0.02 } }, { id: 'boots4', sl: 'boots', n: 'Boots That Never Leak', r: 4, find: 1, s: { spd: 0.22, hook: 0.04 }, d: 'Nobody has ever found out how.' },
    { id: 'net1', sl: 'net', n: 'Hand Net', r: 0, lv: 2, cost: 80, s: { hook: 0.05 } }, { id: 'net2', sl: 'net', n: 'Silk Net', r: 1, lv: 20, cost: 4200, s: { hook: 0.08, twin: 0.03 } },
    { id: 'net3', sl: 'net', n: 'Moonsilver Net', r: 2, lv: 40, cost: 21000, s: { hook: 0.1, twin: 0.07 } }, { id: 'net4', sl: 'net', n: 'Net of Plenty', r: 4, find: 1, s: { hook: 0.12, twin: 0.14 }, d: 'It always comes up a little fuller than it should.' },
    { id: 'hat5', sl: 'hat', n: 'Tidecaller’s Crown', r: 5, lv: PEARL_LV, pearls: PEARL_COST, s: { luck: 0.4, xp: 0.2 } }, { id: 'vest5', sl: 'vest', n: 'Tidecaller’s Mantle', r: 5, lv: PEARL_LV, pearls: PEARL_COST, s: { size: 0.4, save: 0.35 } },
    { id: 'boots5', sl: 'boots', n: 'Tidecaller’s Treads', r: 5, lv: PEARL_LV, pearls: PEARL_COST, s: { spd: 0.3, hook: 0.05 } }, { id: 'net5', sl: 'net', n: 'Tidecaller’s Net', r: 5, lv: PEARL_LV, pearls: PEARL_COST, s: { hook: 0.15, twin: 0.18 } },
  ];
  // The Mythic fishing set (pole, hat, vest, boots, net): bonuses at 2, 3 and all 5 pieces worn.
  const FISH_SET = { n: 'Tidecaller', two: 0.2, three: 40, five: 0.5, text: [[2, '+20% rare fish luck'], [3, 'Your basket holds 40 more fish'], [5, 'Meals are 50% stronger']] };
  // One lure is used per bite. Bread is free and never runs out.
  const FISH_LURES = [
    { id: 'bread', n: 'Bread Ball', r: 0, lv: 1, cost: 0, s: {} }, { id: 'grub', n: 'Glow Grub', r: 0, lv: 2, cost: 2, s: { hook: 0.08 } },
    { id: 'spin', n: 'Brass Spinner', r: 0, lv: 5, cost: 3, s: { spd: 0.25 } }, { id: 'jig', n: 'Heavy Jig', r: 1, lv: 8, cost: 4, s: { size: 0.4 } },
    { id: 'fly', n: 'Feather Fly', r: 1, lv: 13, cost: 5, s: { xp: 0.3 } }, { id: 'efly', n: 'Ember Fly', r: 2, lv: 20, cost: 8, s: { luck: 0.35 } },
    { id: 'moon', n: 'Moonsilver Minnow', r: 2, lv: 31, cost: 14, s: { luck: 0.4, size: 0.25 } }, { id: 'spoon', n: 'The Golden Spoon', r: 3, lv: 42, cost: 24, s: { luck: 0.7, hook: 0.1 } },
  ];
  // Pole enchants: v per tier, tiers 1 to 5. One on a pole, two on Epic and Legendary poles. They cost Dust.
  const FISH_ENCH = [
    { id: 'swift', n: 'Swift Current', k: 'spd', v: 0.05 }, { id: 'sure', n: 'Sure Hook', k: 'hook', v: 0.02 }, { id: 'fort', n: 'Fisher’s Fortune', k: 'luck', v: 0.06 },
    { id: 'deep', n: 'Deep Water', k: 'size', v: 0.08 }, { id: 'lore', n: 'Old Stories', k: 'xp', v: 0.06 }, { id: 'twin', n: 'Twin Tail', k: 'twin', v: 0.02 }, { id: 'thrift', n: 'Thrifty Line', k: 'save', v: 0.08 },
  ];
  const FISH_TIERS = 5, FISH_ENCH_DUST = [3, 8, 20, 50, 120];
  // Fillets, one kind per meal bonus (a fish's m), and what each bonus is. Cooking (John, 29 Dec 2026: "a new fisher in town?
  // turn the fish for gold.. or clean/scale them so you can cook with them? then make a cooking mechanic"): a whole fish
  // sells to Marlow the fishmonger for gold, or is cleaned into Scales and fillets, never both. His gold is counted in
  // seconds of the player's own steady income (pipRate) and stops at FISH_GOLD_DAY seconds a UTC day.
  const FISH_FIL = { d: { n: 'Fiery', k: 'pdps', what: 'party damage', c: '#e8683a' }, h: { n: 'Hearty', k: 'php', what: 'party health', c: '#b8885a' }, m: { n: 'Tender', k: 'pheal', what: 'party healing', c: '#7ac0a0' }, x: { n: 'Bright', k: 'xp', what: 'hero XP', c: '#8aa8e8' }, l: { n: 'Lucky', k: 'loot', what: 'gear finds', c: '#e0b840' } };
  const FISH_FIL_N = [1, 2, 4, 9, 25], FISH_FIL_MAX = 999, FISH_GOLD_S = [10, 18, 40, 100, 400], FISH_GOLD_DAY = 1200, FISH_WISH = 3;
  // ---------- Dungeon ingredients (v214, John, 2 Jan 2027: "I like 1 to 5": monsters drop meat, herbs and spices by region, so
  // cooking isn't only about fish) ----------
  // Ordinary monsters drop one now and then (INGR_CH): the region's herb, or game (mostly from animals, GAME_FAMS). Elites
  // and guardians can drop Rift Pepper. Each has a day's limit (EV_DAY game, herb, spice). Held in s.fish.ing. The five herbs take
  // turns region by region, and each is for the soup against one kind of hazard room.
  const INGR = { g: { n: 'Deep Game', c: '#b8604a' }, p: { n: 'Rift Pepper', c: '#e0463a' }, burn: { n: 'Frostmint', c: '#7fd0c8' }, wither: { n: 'Kingsroot', c: '#c0a050' }, drain: { n: 'Springcress', c: '#6ab84a' }, gloom: { n: 'Lampbloom', c: '#f0c040' }, crush: { n: 'Ironbark', c: '#8a7a6a' } };
  const INGR_CH = 1 / 7, GAME_FAMS = ['rat', 'beetle', 'moth', 'bat', 'crab', 'eel', 'hound', 'toad', 'stag'], PEPPER_CH = 0.1;
  // Recipes: r look, lv cooking level, need fillets (FISH_FIL keys) and dungeon ingredients (INGR keys), k the bonuses, v each one's size before cooking level (+COOK_PER a level).
  // A soup has w instead: the hazard it is made for, v the share of it kept off the whole party for the next SOUP_ROOMS such rooms.
  // One cooking makes 2 servings, 3 if it comes off the fire in the gold, 1 if singed. Cooking XP is the fillets used.
  const COOK_MAX = 30, COOK_PER = 0.01, FISH_MEAL_MS = 30 * 60e3;
  // The pantry (v195, John, 30 Dec 2026: "lets make it upgradable"): bought with Scales, gated by cooking level (lv).
  // hold: servings kept, h: hours you can eat ahead.
  const PANTRIES = [{ n: 'Bread Shelf', r: 0, lv: 1, cost: 0, hold: 30, h: 2 }, { n: 'Pine Larder', r: 0, lv: 8, cost: 400, hold: 36, h: 3 }, { n: 'Cold Cellar', r: 1, lv: 15, cost: 2000, hold: 44, h: 4 },
    { n: 'Smokehouse', r: 2, lv: 22, cost: 7000, hold: 52, h: 6 }, { n: 'Winter Vault', r: 3, lv: 30, cost: 18000, hold: 60, h: 8 }];
  // Auto-eat (v195, John: "an auto eat function that you can use for sigils"): owned on the account as AUTOEAT_ITEM (looks.js).
  const AUTOEAT_ITEM = 'u.autoeat', AUTOEAT_COST = 300;
  const DISHES = [
    ['Ember Chowder', 'Hearty Stew', 'Healing Broth', 'Scholar’s Supper', 'Finder’s Fry'].map((n, i) => ({ n, r: 0, lv: [1, 1, 2, 3, 4][i], c: 4, v: 0.02 })),
    ['Smoked Cinder Steaks', 'Miner’s Fish Pie', 'Willowbark Bisque', 'Candle-end Noodles', 'Magpie Skewers'].map((n, i) => ({ n, r: 2, lv: 8 + i, c: 10, v: 0.035 })),
    ['Dragon Pepper Roast', 'Giant’s Platter', 'Moonwater Consomme', 'Archivist’s Feast', 'Golden Fin Banquet'].map((n, i) => ({ n, r: 3, lv: 20 + i, c: 24, v: 0.06 })),
  ].flatMap(l => l.map((x, i) => { const m = 'dhmxl'[i]; return { id: m + x.r, n: x.n, r: x.r, lv: x.lv, need: { [m]: x.c }, k: [m], v: x.v }; })).concat([
    { id: 'watch', n: 'Night Watch Supper', r: 2, lv: 14, need: { d: 8, h: 8 }, k: ['d', 'h'], v: 0.03 },
    { id: 'road', n: 'Wanderer’s Hotpot', r: 2, lv: 17, need: { x: 8, l: 8 }, k: ['x', 'l'], v: 0.03 },
    { id: 'hunt0', n: 'Camp Skewers', r: 0, lv: 2, need: { g: 5 }, k: ['d'], v: 0.02 },
    { id: 'hunt2', n: 'Hunter’s Pot', r: 2, lv: 10, need: { g: 10, p: 1 }, k: ['h', 'm'], v: 0.03 },
    { id: 'hunt3', n: 'Warden’s Roast', r: 3, lv: 22, need: { g: 20, p: 3 }, k: ['d', 'h'], v: 0.045 },
    { id: 'long', n: 'The Long Table', r: 4, lv: 28, need: { d: 12, h: 12, m: 12, x: 12, l: 12 }, k: ['d', 'h', 'm', 'x', 'l'], v: 0.03 },
  ]).concat([['burn', 'Frostmint Soup', 'Glacier Bisque'], ['wither', 'Kingsroot Broth', 'Evergreen Stew'], ['drain', 'Springcress Soup', 'Wellwater Stew'], ['gloom', 'Lampbloom Soup', 'Lanternlight Stew'], ['crush', 'Ironbark Broth', 'Bulwark Stew']].flatMap(([w, a, b], i) => [
    { id: 's1' + w, n: a, r: 1, lv: 3 + i, need: { g: 3, [w]: 3 }, k: [], w, v: 0.12 }, { id: 's3' + w, n: b, r: 3, lv: 16 + i, need: { g: 5, [w]: 8, p: 1 }, k: [], w, v: 0.22 }])).sort((a, b) => a.lv - b.lv);
  const by = (list, id) => list.find(x => x.id === id) || null;
  // Signature dishes (v214): cooking the same dish DISH_STARS times earns its stars, each worth STAR_PER more strength. s.fish.mast = { dish: times }.
  const DISH_STARS = [10, 50, 200], STAR_PER = 0.05, SOUP_ROOMS = 5, SOUP_MAX = 20;
  // ---------- Weather and time of day at the pools (v209, John, 1 Jan 2027: "rain, fog and night change what bites, and some
  // fish only show up in certain conditions") ----------
  // Worked out from the clock, the same for every player, nothing saved. Each pool has its own weather, a new roll every
  // SKY_MS. Day and night are the same everywhere: SKY_DAY is 5 hours, the last 2 of them night, so night comes at a
  // different hour each day and nobody always misses it. `s` is added to the fishing stats.
  const SKY_MS = 3 * 36e5, SKY_DAY = 5 * 36e5, SKY_NIGHT = 3 * 36e5, SKY_WILD = 0.5;
  const FISH_SKY = { clear: { n: 'Clear', p: 0.46, s: {} }, rain: { n: 'Rain', p: 0.27, s: { spd: 0.15 } }, fog: { n: 'Fog', p: 0.19, s: { luck: 0.15 } }, storm: { n: 'Storm', p: 0.08, s: { size: 0.3, luck: 0.1, hook: -0.05 } } };
  const NIGHT_S = { luck: 0.1 };
  const skyRoll = (pool, n) => { let h = 2166136261; for (const c of pool + ':' + n) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; h = Math.imul(h ^ h >>> 15, 2246822507) >>> 0; h = Math.imul(h ^ h >>> 13, 3266489909) >>> 0; let x = ((h ^ h >>> 16) >>> 0) / 4294967296; for (const k in FISH_SKY) if ((x -= FISH_SKY[k].p) < 0) return k; return 'clear'; };
  // { w weather, night, end: when this weather's roll ends, next: the weather after it, flip: when day turns to night or back }
  function fishSky(pool, now) {
    now = now || Date.now(); const n = Math.floor(now / SKY_MS), d = Math.floor(now / SKY_DAY) * SKY_DAY, night = now - d >= SKY_NIGHT;
    return { w: skyRoll(pool, n), night, end: (n + 1) * SKY_MS, next: skyRoll(pool, n + 1), flip: d + (night ? SKY_DAY : SKY_NIGHT) };
  }
  const skyHas = (sky, w) => w === 'night' ? sky.night : sky.w === w;
  // From NP+ROUGH_NP fish are harder to land in any weather but clear. Every boat takes a third of it off.
  const ROUGH_NP = 5, ROUGH = 0.1, ROUGH_UP = 0.02;
  const roughWater = s => { const t = npTier(s); return t >= ROUGH_NP ? (ROUGH + ROUGH_UP * (t - ROUGH_NP)) * (1 - boatOf(s) / FISH_BOATS.length) : 0; };
  // Fishing stats in a pool's weather right now.
  function fishStatsAt(s, now, pool) {
    const st = fishStats(s), k = fishSky(pool || fishOf(s).pool, now), add = o => { for (const x in o) st[x] += o[x]; };
    add(FISH_SKY[k.w].s); if (k.night) add(NIGHT_S); if (k.w !== 'clear') st.hook -= roughWater(s); return st;
  }
  const fishOpen = s => !!(s && s.hero) && (heroLv(s) >= FISH_HLV || !!(s.fish && +s.fish.at > 0));
  function fishOf(s) {
    const f = s.fish = s.fish && typeof s.fish === 'object' && !Array.isArray(s.fish) ? s.fish : {}, ob = k => { if (!f[k] || typeof f[k] !== 'object' || Array.isArray(f[k])) f[k] = {}; };
    ob('poles'); ob('own'); ob('gear'); ob('lures'); ob('log'); ob('fil'); ob('pan'); ob('ing'); ob('mast'); ob('soup'); if (!Array.isArray(f.bag)) f.bag = [];
    if (!f.poles.willow) f.poles.willow = []; if (!by(FISH_POLES, f.pole) || !f.poles[f.pole]) f.pole = 'willow';
    if (!by(FISH_LURES, f.lure)) f.lure = 'bread'; if (!by(FISH_POOLS, f.pool)) f.pool = 'cis';
    f.x = +f.x > 0 ? +f.x : 0; f.sc = +f.sc > 0 ? +f.sc : 0; f.pr = Math.max(0, f.pr | 0); f.box = Math.max(0, Math.min(FISH_BOXES.length - 1, f.box | 0));
    f.cx = +f.cx > 0 ? +f.cx : 0; f.deep = Math.max(f.deep | 0, s.maxFloorEver || 1);
    return f;
  }
  const fishNeed = lv => Math.round(38 * Math.pow(lv, 2) + 40);
  function fishLevel(s) { let x = (s.fish && +s.fish.x) || 0, lv = 1; while (lv < FISH_MAX && x >= fishNeed(lv)) { x -= fishNeed(lv); lv++; } return { lv, into: lv >= FISH_MAX ? 0 : x, need: lv >= FISH_MAX ? 0 : fishNeed(lv) }; }
  const fishLv = s => fishLevel(s).lv;
  // Why a pool can't be fished yet: '' (open), 'boat', 'floor' or 'lv'.
  const poolWhy = (s, p) => p.boat > boatOf(s) ? 'boat' : fishOf(s).deep < p.f ? 'floor' : fishLv(s) < p.lv ? 'lv' : '';
  const fishSetN = s => { const f = s.fish; if (!f) return 0; let n = f.pole === 'tide' && f.poles && f.poles.tide ? 1 : 0; for (const sl in FISH_SLOTS) { const id = f.gear && f.gear[sl]; if (id === sl + '5' && f.own && f.own[id]) n++; } return n; };
  const fishBox = s => { const b = FISH_BOXES[fishOf(s).box]; return fishSetN(s) >= 3 ? Object.assign({}, b, { fish: b.fish + FISH_SET.three }) : b; };
  const fishSlots = p => p.r >= 3 ? 2 : 1;
  const fishLure = s => { const f = fishOf(s); return f.lure !== 'bread' && !(f.lures[f.lure] > 0) ? FISH_LURES[0] : by(FISH_LURES, f.lure); };
  // Everything worn, added up. Values come from the tables, never from the save.
  function fishStats(s) {
    const f = fishOf(s), out = { spd: 0, hook: 0, luck: 0, size: 0, xp: 0, twin: 0, save: 0 }, add = o => { for (const k in o) out[k] += o[k]; };
    const p = by(FISH_POLES, f.pole); add(p.s);
    (Array.isArray(f.poles[f.pole]) ? f.poles[f.pole] : []).slice(0, fishSlots(p)).forEach(e => { const x = e && by(FISH_ENCH, e[0]); if (x) out[x.k] += x.v * Math.max(0, Math.min(FISH_TIERS, e[1] | 0)); });
    for (const sl in FISH_SLOTS) { const g = by(FISH_GEAR, f.gear[sl]); if (g && g.sl === sl && f.own[g.id]) add(g.s); }
    if (fishSetN(s) >= 2) out.luck += FISH_SET.two;
    out.luck += Math.max(0, statVal(s, 'fish')); // the hero's Luck stat
    add(fishLure(s).s); return out;
  }
  // Chance to land a bite: better with every fishing level past the pool's own, harder for rarer fish.
  function fishChance(s, pool, r, q, st) { const p = by(FISH_POOLS, pool || fishOf(s).pool); st = st || fishStats(s); return Math.max(0.1, Math.min(0.97, 0.6 + 0.012 * (fishLv(s) - p.lv) + st.hook - 0.05 * (r || 0) + (q === 2 ? 0.35 : q === 1 ? 0.15 : 0))); }
  const fishEvery = (s, st) => FISH_EVERY / (1 + (st || fishStats(s)).spd);
  const fishOdds = luck => { const w = FISH_W.map((x, i) => x * (1 + luck * i * 0.6)), t = w.reduce((a, b) => a + b, 0); return w.map(x => x / t); };
  const FISH_GRADE = ['Small', 'Fair', 'Big', 'Trophy'];
  const fishGrade = (sp, len) => { const x = (len - sp.a) / (sp.b - sp.a); return x >= 0.85 ? 3 : x >= 0.65 ? 2 : x >= 0.3 ? 1 : 0; };
  const poolNo = id => { const i = FISH_POOLS.findIndex(p => p.id === id); return i < 0 ? 0 : FISH_POOLS[i].k || i; };
  // What a fish in the basket ([species, inches, pounds]) sells for, in Scales.
  function fishPay(e) { const sp = FISH_BY[e[0]]; if (!sp) return 0; const x = Math.max(0, Math.min(1, (e[1] - sp.a) / (sp.b - sp.a))); return Math.round(FISH_PAY[sp.r] * (0.7 + 0.6 * x) * (1 + 0.25 * poolNo(sp.pool)) * (x >= 0.85 ? 2 : 1)); }
  // One bite. q: null on the idle line; by hand 0 missed, 1 good, 2 perfect. Returns { got: [...], lost, find }.
  function fishBite(s, q, now, r, st, events) {
    const f = fishOf(s), pool = by(FISH_POOLS, f.pool), hand = q != null, lure = fishLure(s), out = { got: [], lost: null, find: null, loot: 0, pearls: 0, xp: 0 }, lv0 = fishLv(s), sky = fishSky(pool.id, now);
    if (lure.id !== 'bread' && r() >= st.save) { f.lures[lure.id]--; if (!(f.lures[lure.id] > 0)) { delete f.lures[lure.id]; events && events.push({ type: 'fishlure', lure }); } }
    s.stats.fishBites = (s.stats.fishBites || 0) + 1;
    const n = r() < st.twin ? 2 : 1, odds = fishOdds(st.luck);
    for (let i = 0; i < n; i++) {
      let x = r(), ri = 0; while (ri < 4 && (x -= odds[ri]) >= 0) ri++;
      const wild = FISH.filter(x => x.w && x.pool === pool.id && x.r === ri && skyHas(sky, x.w));
      const list = wild.length && r() < SKY_WILD ? wild : FISH.filter(q2 => q2.pool === pool.id && q2.r === ri && !q2.w), sp = list[Math.min(list.length - 1, Math.floor(r() * list.length))];
      if (q === 0 || r() >= fishChance(s, pool.id, ri, q, st)) { if (!i) out.lost = sp; out.xp += FISH_XP[ri] * 0.2; continue; }
      const z = Math.pow(1 - (r() + r() + r()) / 3, 1 + st.size + (q === 2 ? 0.25 : 0)), len = Math.round((sp.a + (sp.b - sp.a) * (1 - z)) * 10) / 10;
      const w = Math.max(0.001, Math.round(FISH_SHAPE[sp.sh] * len * len * len * (0.88 + 0.24 * r()) * 1000) / 1000), e = [sp.id, len, w], g = fishGrade(sp, len);
      const lg = f.log[sp.id], isNew = !lg, best = !!lg && (len > lg[1] || w > lg[2]);
      f.log[sp.id] = lg ? [lg[0] + 1, Math.max(lg[1], len), Math.max(lg[2], w)] : [1, len, w];
      s.stats.fish = (s.stats.fish || 0) + 1; if (g === 3) s.stats.fishTrophy = (s.stats.fishTrophy || 0) + 1;
      out.xp += FISH_XP[ri] * (g === 3 ? 1.5 : 1) * (isNew ? 3 : 1);
      const c = { sp, len, w, g, isNew, best, sold: 0, cup: hand ? cupEnter(s, e, now) : 0 };
      if (ri === 4 || ri === 3 && g === 3) out.pearls++;
      if (isNew && !sp.w && FISH.every(y => y.w || y.pool !== pool.id || f.log[y.id])) { out.pearls += PEARL_POOL; events && events.push({ type: 'fishpool', pool }); }
      if (f.auto && !hand && ri === 0 && !isNew && g < 3 && !orderWants(s, sp.id) || f.bag.length >= fishBox(s).fish) c.sold = cutFish(f, e).sc; else f.bag.push(e);
      out.got.push(c);
      if (isNew || ri === 4 || g === 3) events && events.push({ type: 'fish', c, hand });
    }
    out.xp = Math.round(out.xp * (1 + 0.3 * poolNo(pool.id)) * (1 + st.xp) * (hand ? 2 : 1)); f.x += out.xp;
    f.pr += out.pearls;
    if (out.got.length && r() < FISH_LOOT * (hand ? 2 : 1) && evOk(s, 'fgear', now)) { evUse(s, 'fgear', now); const it = rollGear(s, Math.max(1, s.maxFloor || 1), { boost: 0.5 }, r); out.loot = it; events && events.push({ type: 'fishloot', item: it }); packFind(s, it, events, { f: s.maxFloor || 1 }); }
    const left = FISH_GEAR.filter(g => g.find && !f.own[g.id]);
    if (q !== 0 && left.length && r() < FISH_FIND * (hand ? 2 : 1)) { out.find = left[Math.floor(r() * left.length)]; f.own[out.find.id] = 1; if (!f.gear[out.find.sl]) f.gear[out.find.sl] = out.find.id; events && events.push({ type: 'fishgear', gear: out.find }); }
    const lv1 = fishLv(s); if (lv1 > lv0) events && events.push({ type: 'fishlv', lv: lv1, pools: FISH_POOLS.filter(p => p.lv > lv0 && p.lv <= lv1 && f.deep >= p.f) });
    return out;
  }
  // ---------- Marlow's Cup, the monthly fishing contest (v209, John, 1 Jan 2027: "a fishing event once a month for the
  // largest fish & rarity. Or another metric. put in NPC opponents as well if there isn't enough people playing. Have a top 3
  // for prizing") ----------
  // From the 15th to the 21st of every month, UTC (CUP_FROM, CUP_DAYS). Only fish landed by hand count: everyone has the same
  // FISH_CASTS a day, and the idle line can't win it. A fish scores cupPts: its rarity (CUP_BASE) times how big it is for its
  // own kind, so every pool is as good as the next. A score is the best CUP_BEST fish.
  // s.fish.cup = { '2027-01': { e: [[species, inches, pounds]...] best first, cl: prize place, seen } }, the last CUP_KEEP months.
  // s.fish.won = [golds, silvers, bronzes]. Real players come from GET /hof `fish.cups` (save.js copies the entry, hof.js
  // ranks it). Townsfolk fill the table up to CUP_FIELD; the best of them leave first as real anglers enter.
  // Results are final CUP_GRACE after the end (save.js takes late syncs until then).
  const CUP_FROM = 15, CUP_DAYS = 7, CUP_BEST = 5, CUP_FIELD = 8, CUP_KEEP = 3, CUP_GRACE = 65 * 60e3, CUP_BASE = [100, 160, 260, 450, 900];
  // Prizes by place (the last row is for everyone else with a full score of CUP_BEST fish): Deep Pearls, and Scales per fishing level.
  const CUP_PRIZE = [{ pr: 15, sc: 60 }, { pr: 10, sc: 40 }, { pr: 6, sc: 25 }, { pr: 2, sc: 10 }];
  // Best first. c casts a day, h chance to land, l rare fish luck, z size. Changing a row changes past results too.
  const CUP_FOLK = [
    { n: 'Old Netta Quill', c: 30, h: 0.95, l: 1.3, z: 0.9 }, { n: 'Bargeman Tull', c: 30, h: 0.9, l: 1.1, z: 0.8 }, { n: 'Dorrit of the Locks', c: 28, h: 0.85, l: 0.7, z: 0.5 },
    { n: 'Brother Osric', c: 24, h: 0.8, l: 0.5, z: 0.4 }, { n: 'Cook Hesper', c: 16, h: 0.75, l: 0.3, z: 0.2 }, { n: 'Fenwick Gill', c: 10, h: 0.7, l: 0.1, z: 0.1 },
    { n: 'The Ropewalk Twins', c: 6, h: 0.65, l: 0.05, z: 0 }, { n: 'Little Pim', c: 3, h: 0.6, l: 0, z: 0 },
  ];
  // The contest running at `now`, or else the next one. m is its id (year and month).
  const cupAt = now => contestAt(CUP_FROM, now);
  // Any monthly contest that starts on day `from` and runs CUP_DAYS (the Cup, and the cook-off).
  function contestAt(from, now) {
    const d = new Date(now || Date.now()), of = (y, mo) => { const a = Date.UTC(y, mo, from); return { m: new Date(a).toISOString().slice(0, 7), start: a, end: a + CUP_DAYS * 864e5 }; };
    let c = of(d.getUTCFullYear(), d.getUTCMonth()); if (+d >= c.end) c = of(d.getUTCFullYear(), d.getUTCMonth() + 1);
    c.live = +d >= c.start && +d < c.end; return c;
  }
  // A contest by its month id.
  function cupOf(m, from) { const a = Date.parse(m + '-' + String(from || CUP_FROM).padStart(2, '0') + 'T00:00:00Z'); return { m, start: a, end: a + CUP_DAYS * 864e5 }; }
  const cupFinal = (m, now) => (now || Date.now()) >= cupOf(m).end + CUP_GRACE;
  function cupPts(e) { const sp = e && FISH_BY[e[0]]; if (!sp) return 0; return Math.round(CUP_BASE[sp.r] * (0.5 + 0.5 * Math.max(0, Math.min(1, (e[1] - sp.a) / (sp.b - sp.a))))); }
  const cupSum = l => l.reduce((a, e) => a + cupPts(e), 0);
  const cupRow = (s, m) => { const c = s.fish && s.fish.cup, r = c && typeof c === 'object' && c[m]; return r && Array.isArray(r.e) ? r : null; };
  const cupScore = (s, m) => { const r = cupRow(s, m); return r ? cupSum(r.e) : 0; };
  // Enters one landed fish. Returns the points it added to the score (0 when it was not good enough).
  function cupEnter(s, e, now) {
    const c = cupAt(now); if (!c.live) return 0;
    const f = s.fish, all = f.cup = f.cup && typeof f.cup === 'object' && !Array.isArray(f.cup) ? f.cup : {}, r = cupRow(s, c.m) || (all[c.m] = { e: [] }), a = cupSum(r.e);
    r.e = r.e.concat([e.slice(0, 3)]).sort((x, y) => cupPts(y) - cupPts(x)).slice(0, CUP_BEST);
    for (const k of Object.keys(all).sort().slice(0, -CUP_KEEP)) delete all[k];
    return cupSum(r.e) - a;
  }
  // What the townsfolk have landed by `now`: the same casts for every player, drawn from the month and the angler's name.
  function cupFolk(m, now) {
    const c = cupOf(m), t = Math.min(c.end, now || Date.now());
    return CUP_FOLK.map(q => {
      let h = 2166136261; for (const ch of m + q.n) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
      const r = () => { h = (h + 0x6D2B79F5) >>> 0; let x = Math.imul(h ^ h >>> 15, 1 | h); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
      const odds = fishOdds(q.l), pool = FISH_SHORE[Math.floor(r() * FISH_SHORE.length)].id; let e = [];
      for (let i = 0; i < q.c * CUP_DAYS; i++) {
        const at = c.start + (i + r()) / (q.c * CUP_DAYS) * (c.end - c.start); let x = r(), ri = 0; while (ri < 4 && (x -= odds[ri]) >= 0) ri++;
        const list = FISH.filter(y => y.pool === pool && y.r === ri && !y.w), sp = list[Math.floor(r() * list.length)], z = Math.pow(1 - (r() + r() + r()) / 3, 1 + q.z), ok = r() < q.h - 0.05 * ri;
        if (ok && at <= t) { const len = Math.round((sp.a + (sp.b - sp.a) * (1 - z)) * 10) / 10; e.push([sp.id, len, Math.round(FISH_SHAPE[sp.sh] * len * len * len * 1000) / 1000]); }
      }
      e = e.sort((a, b) => cupPts(b) - cupPts(a)).slice(0, CUP_BEST); return { name: q.n, npc: 1, v: cupSum(e), e };
    });
  }
  // The table. srv: the server's { n, top: [{ name, cls, v, e }], v: [every score] } for this month, or null. Your own row
  // always comes from your save. Returns { rows: best first, me: your place or 0, n: anglers in all }.
  const cupTable = (s, m, srv, now) => contestTable(s, cupRow(s, m), cupScore(s, m), cupFolk(m, now), srv);
  // row: your entry ({ e }) and my its score, people: the townsfolk, strongest first.
  function contestTable(s, row, my, people, srv) {
    const name = s.hero && s.hero.name, top = (srv && srv.top) || [], mine = top.find(p => p.name === name) || (my && top.find(p => p.v === my && JSON.stringify(p.e) === JSON.stringify(row.e))) || null, vs = ((srv && srv.v) || top.map(p => p.v)).slice();
    if (mine) { const i = vs.indexOf(mine.v); if (i >= 0) vs.splice(i, 1); }
    // Your score can be on the server without a row in its top ten (you came 11th or lower).
    else if (my && srv && srv.v && srv.v.length > top.length) { const i = vs.lastIndexOf(my); if (i >= top.length) vs.splice(i, 1); }
    const folk = people.slice(people.length - Math.max(0, CUP_FIELD - vs.length - (my ? 1 : 0))).filter(p => p.v > 0);
    const rows = top.filter(p => p !== mine).concat(folk, my ? [{ name, cls: s.hero.cls, v: my, e: row.e, me: 1 }] : []).sort((a, b) => b.v - a.v || (b.me | 0) - (a.me | 0) || (a.npc | 0) - (b.npc | 0));
    return { rows, me: my ? 1 + vs.filter(v => v > my).length + folk.filter(p => p.v > my).length : 0, n: vs.length + folk.length + (my ? 1 : 0) };
  }
  const cupPrize = (s, place, full) => { const p = place >= 1 && place <= 3 ? CUP_PRIZE[place - 1] : full ? CUP_PRIZE[3] : null; return p ? { pr: p.pr, sc: p.sc * fishLv(s) } : null; };
  // Finished contests you entered and have not collected, oldest first.
  const cupOwed = (s, now) => Object.keys((s.fish && s.fish.cup) || {}).sort().filter(m => { const r = cupRow(s, m); return r && r.e.length && !r.cl && cupFinal(m, now); });
  function cupClaim(s, m, srv, now) {
    const r = cupRow(s, m); if (!r || !r.e.length || r.cl) return { ok: false, why: 'Nothing to collect' }; if (!cupFinal(m, now)) return { ok: false, why: 'The judges are still counting' };
    const t = cupTable(s, m, srv, now), p = cupPrize(s, t.me, r.e.length >= CUP_BEST), f = fishOf(s); r.cl = t.me;
    if (t.me <= 3) { f.won = Array.isArray(f.won) ? f.won : [0, 0, 0]; f.won[t.me - 1] = (f.won[t.me - 1] | 0) + 1; }
    if (p) { f.pr += p.pr; f.sc += p.sc; }
    return { ok: true, place: t.me, n: t.n, prize: p };
  }
  // The idle line. Runs from tick, so time away is settled on the first tick back.
  function fishTick(s, now, rng, events) {
    if (!fishOpen(s)) return 0;
    const f0 = s.fish;
    if (!f0 || !(+f0.at > 0)) { fishOf(s).at = now; events && events.push({ type: 'fishopen' }); return 0; }
    if (!(f0.at <= now)) { f0.at = now; return 0; } // the clock went back
    if (now - f0.at < FISH_EVERY * 1000 / 4) return 0;
    const f = fishOf(s), r = rng || Math.random; let n = 0;
    if (now - f.at > FISH_AWAY * 1000) f.at = now - FISH_AWAY * 1000;
    for (;;) {
      if (f.bag.length >= fishBox(s).fish) { if (!f.full) { f.full = 1; events && events.push({ type: 'fishfull' }); } f.at = now; break; }
      f.full = 0; const st = fishStatsAt(s, f.at), ms = fishEvery(s, st) * 1000; if (now - f.at < ms) break;
      f.at += ms; fishBite(s, null, f.at, r, st, events); n++;
    }
    return n;
  }
  const fishDay = now => new Date(now || Date.now()).toISOString().slice(0, 10);
  function castsLeft(s, now) { const h = fishOf(s).hand, d = fishDay(now); return FISH_CASTS - (h && h.d === d ? h.n : 0); }
  // A cast by hand counts when it is made, so closing the window on a bad one does not give it back.
  function fishCast(s, now) {
    if (!fishOpen(s)) return { ok: false, why: 'Fishing opens at hero level ' + FISH_HLV };
    const f = fishOf(s), d = fishDay(now); if (castsLeft(s, now) <= 0) return { ok: false, why: 'No casts left today' };
    if (f.bag.length >= fishBox(s).fish) return { ok: false, why: 'Your basket is full' };
    f.hand = f.hand && f.hand.d === d ? f.hand : { d, n: 0 }; f.hand.n++; f.cast = 1; return { ok: true };
  }
  function fishReel(s, q, now, rng, events) { const f = fishOf(s); if (!f.cast) return null; f.cast = 0; return fishBite(s, q === 2 ? 2 : q === 1 ? 1 : 0, now || Date.now(), rng || Math.random, fishStatsAt(s, now), events); }
  function setPool(s, id, now) { const p = by(FISH_POOLS, id); if (!p || poolWhy(s, p)) return false; const f = fishOf(s); if (f.pool !== id) { f.pool = id; f.at = now || Date.now(); } return true; }
  function setLure(s, id) { const f = fishOf(s); if (!by(FISH_LURES, id) || id !== 'bread' && !(f.lures[id] > 0)) return false; f.lure = id; return true; }
  // The tackle shop. k: 'pole', 'gear', 'box' or 'lure' (n at a time).
  function fishBuy(s, k, id, n) {
    const f = fishOf(s), lv = fishLv(s), pay = c => { if (f.sc < c) return false; f.sc -= c; return true; };
    const x = k === 'pole' ? by(FISH_POLES, id) : k === 'gear' ? by(FISH_GEAR, id) : k === 'lure' ? by(FISH_LURES, id) : k === 'box' ? FISH_BOXES[f.box + 1] : null;
    if (!x || x.find || k === 'lure' && !x.cost) return { ok: false, why: 'Not for sale' };
    if (k === 'pole' && f.poles[id] || k === 'gear' && f.own[id]) return { ok: false, why: 'You own this' };
    if (lv < x.lv) return { ok: false, why: 'Needs fishing level ' + x.lv };
    if (k === 'lure') {
      n = Math.min(Math.max(1, n | 0), fishBox(s).lures - luresHeld(s)); if (n <= 0) return { ok: false, why: 'Your tackle box is full' };
      n = Math.min(n, Math.floor(f.sc / x.cost)); if (n <= 0) return { ok: false, why: 'Not enough Scales' };
      pay(n * x.cost); f.lures[id] = (f.lures[id] || 0) + n; if (fishLure(s).id === 'bread') f.lure = id; return { ok: true, n };
    }
    if (x.pearls) { if (f.pr < x.pearls) return { ok: false, why: 'Not enough Deep Pearls' }; f.pr -= x.pearls; } else if (!pay(x.cost)) return { ok: false, why: 'Not enough Scales' };
    if (k === 'pole') { f.poles[id] = []; if (by(FISH_POLES, f.pole).r <= x.r) f.pole = id; } else if (k === 'gear') { f.own[id] = 1; const w = by(FISH_GEAR, f.gear[x.sl]); if (!w || w.r < x.r) f.gear[x.sl] = id; } else f.box++;
    return { ok: true, x };
  }
  const luresHeld = s => { const l = fishOf(s).lures; return FISH_LURES.reduce((a, x) => a + Math.max(0, l[x.id] | 0), 0); };
  function fishWear(s, k, id) {
    const f = fishOf(s); if (k === 'pole') { if (!f.poles[id] || !by(FISH_POLES, id)) return false; f.pole = id; return true; }
    const g = by(FISH_GEAR, id); if (!g || !f.own[id]) return false; f.gear[g.sl] = f.gear[g.sl] === id ? null : id; return true;
  }
  // Pole enchants. Raising one costs the next tier; a different one in the same slot starts again at tier 1.
  const poleEnchDust = (s, tier) => Math.round((20 + Math.min(STORY_END, s.maxFloorEver || 1) * 1.5) * FISH_ENCH_DUST[Math.max(0, Math.min(FISH_TIERS, tier) - 1)]);
  function enchPole(s, pole, slot, id) {
    const f = fishOf(s), p = by(FISH_POLES, pole), x = by(FISH_ENCH, id); if (!p || !f.poles[pole] || !x || slot < 0 || slot >= fishSlots(p)) return { ok: false, why: 'Not possible' };
    const l = Array.isArray(f.poles[pole]) ? f.poles[pole] : (f.poles[pole] = []), cur = l[slot], t = cur && cur[0] === id ? cur[1] + 1 : 1;
    if (l.some((e, i) => i !== slot && e && e[0] === id)) return { ok: false, why: 'Already on this pole' }; if (t > FISH_TIERS) return { ok: false, why: 'Already at the top tier' };
    if (slot > l.length) return { ok: false, why: 'Fill the first slot first' };
    const c = poleEnchDust(s, t); if ((s.dust || 0) < c) return { ok: false, why: 'Not enough Dust' };
    s.dust -= c; l[slot] = [id, t]; return { ok: true, tier: t, cost: c };
  }
  // Cleaning a fish: Scales, and fillets of its kind (more from rarer and bigger fish).
  const fishFillets = e => { const sp = FISH_BY[e[0]]; return sp ? Math.round(FISH_FIL_N[sp.r] * [1, 1, 1.5, 2][fishGrade(sp, e[1])]) : 0; };
  const filletsOf = (s, m) => Math.max(0, Math.min(FISH_FIL_MAX, fishOf(s).fil[m] | 0));
  function cutFish(f, e) { const sp = FISH_BY[e[0]], sc = fishPay(e), n = fishFillets(e); f.sc += sc; if (sp) f.fil[sp.m] = Math.min(FISH_FIL_MAX, Math.max(0, f.fil[sp.m] | 0) + n); return { sc, n }; }
  // Which fish a tap means: a species id, 'common' for every Common, or 'all'.
  const fishPick = (e, sp) => { const x = FISH_BY[e[0]]; return !x || sp === 'all' || sp === 'common' && x.r === 0 || e[0] === sp; };
  function cleanFish(s, sp) {
    const f = fishOf(s), out = { n: 0, pay: 0, fil: 0 };
    f.bag = f.bag.filter(e => { if (!fishPick(e, sp)) return true; const c = cutFish(f, e); out.n++; out.pay += c.sc; out.fil += c.n; return false; });
    if (out.n) f.full = 0; return out;
  }
  // ---------- Marlow's orders and the boats (v209, John, 1 Jan 2027: "daily and weekly requests for certain fish, which earn
  // you a boat that reaches new water") ----------
  // Three orders a UTC day and three a week (from Monday), written on first look from the pools the player can fish and kept in
  // s.fish.ord = { d: { k: day, l: [order] }, w: { k: week, l: [order] } }. An order: t what it asks ('sp' a kind, 'r' that
  // rarity or better, 'big' a Big one from a pool, 'p' anything from a pool, 'w' a wild fish), n how many, h handed in, sc its pay.
  // Fish are handed over from the basket, a few at a time if need be. Each daily order is a stamp; a whole week is
  // ORDER_WEEK stamps and ORDER_PEARLS. Stamps (s.fish.st) are never spent: FISH_BOATS come at a number of them.
  const ORDER_PAY = 3, ORDER_WEEK = 5, ORDER_PEARLS = 1;
  const FISH_BOATS = [{ n: 'Patched Rowboat', at: 15 }, { n: 'Lantern Skiff', at: 75 }, { n: 'The Long Patience', at: 180 }];
  const fishStamps = s => Math.max(0, (s.fish && s.fish.st) | 0), boatOf = s => FISH_BOATS.filter(b => fishStamps(s) >= b.at).length;
  const weekEnd = now => weekStart(weekNo(now || Date.now()) + 1);
  function orderMake(s, week, seed) {
    let h = 2166136261; for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    const r = n => { h = (Math.imul(h, 1664525) + 1013904223) >>> 0; return Math.floor((h >>> 8) / 16777216 * n); };
    const open = FISH_POOLS.filter(p => !poolWhy(s, p)).sort((a, b) => a.lv - b.lv).slice(-3), pool = () => open[r(open.length)], pay = (p, ri, n) => Math.round(FISH_PAY[ri] * (1 + 0.25 * poolNo(p.id)) * n * ORDER_PAY);
    const kind = ri => { const p = pool(), l = FISH.filter(x => x.pool === p.id && x.r === ri && !x.w); return [p, l[r(l.length)].id]; }, a = pool(), b = pool();
    if (week) return [{ t: 'p', p: a.id, n: 12, sc: pay(a, 0, 12) }, { t: 'r', r: 2, n: 3, sc: pay(b, 2, 3) }, { t: 'w', n: 2, sc: pay(b, 1, 4) }].map(o => Object.assign(o, { h: 0 }));
    const [p0, c] = kind(0), [p1, u] = kind(1), x = r(2);
    return [{ t: 'sp', id: c, n: 3, sc: pay(p0, 0, 3) }, { t: 'sp', id: u, n: 1, sc: pay(p1, 1, 1) }, x ? { t: 'r', r: 2, n: 1, sc: pay(a, 2, 1) } : { t: 'big', p: a.id, n: 1, sc: pay(a, 1, 1) }].map(o => Object.assign(o, { h: 0 }));
  }
  const orderOk = o => o && typeof o === 'object' && o.n > 0 && o.h >= 0 && o.sc >= 0 && (o.t === 'sp' ? !!FISH_BY[o.id] : o.t === 'r' ? o.r >= 0 && o.r < 5 : o.t === 'w' || (o.t === 'big' || o.t === 'p') && !!by(FISH_POOLS, o.p));
  function fishOrders(s, now) {
    now = now || Date.now(); const f = fishOf(s), a = f.ord = f.ord && typeof f.ord === 'object' && !Array.isArray(f.ord) ? f.ord : {};
    // Orders a day or two ahead are kept, so a clock that goes back can't bring filled orders round again.
    const ok = (x, k, far) => x && typeof x.k === typeof k && x.k >= k && x.k <= far && Array.isArray(x.l) && x.l.length === 3 && x.l.every(orderOk), d = fishDay(now), w = weekNo(now);
    if (!ok(a.d, d, fishDay(now + 1728e5))) a.d = { k: d, l: orderMake(s, false, d) }; if (!ok(a.w, w, w + 1)) a.w = { k: w, l: orderMake(s, true, 'w' + w) }; return a;
  }
  const orderFits = (o, e) => { const x = FISH_BY[e[0]]; return !!x && (o.t === 'sp' ? x.id === o.id : o.t === 'r' ? x.r >= o.r : o.t === 'w' ? !!x.w : x.pool === o.p && (o.t === 'p' || fishGrade(x, e[1]) >= 2)); };
  // Is this kind named in an order that is still open? (Cleaning Commons as they land leaves those alone.)
  // Only reads what is there: the idle line runs a little behind the clock and must never write yesterday's orders again.
  const orderWants = (s, id) => { const d = s.fish && s.fish.ord && s.fish.ord.d; return !!d && Array.isArray(d.l) && d.l.some(o => orderOk(o) && o.t === 'sp' && o.h < o.n && o.id === id); };
  // How many fish in the basket an order could take now.
  const orderHave = (s, o) => Math.min(o.n - o.h, fishOf(s).bag.filter(e => orderFits(o, e)).length);
  // Hands over what the basket has for order i ('d' today's, 'w' this week's), the least valuable fish first.
  function orderGive(s, k, i, now) {
    const f = fishOf(s), a = fishOrders(s, now)[k === 'w' ? 'w' : 'd'], o = a.l[i]; if (!o || o.h >= o.n) return { ok: false, why: 'Nothing to hand over' };
    const l = f.bag.filter(e => orderFits(o, e)).sort((x, y) => fishPay(x) - fishPay(y)).slice(0, o.n - o.h); if (!l.length) return { ok: false, why: 'Nothing in your basket for this order' };
    f.bag = f.bag.filter(e => !l.includes(e)); f.full = 0; o.h += l.length; const out = { ok: true, n: l.length, done: o.h >= o.n, sc: 0, st: 0, pr: 0, boat: null }, b0 = boatOf(s);
    if (out.done) { out.sc = o.sc; s.stats.fishOrders = (s.stats.fishOrders || 0) + 1; if (k !== 'w') out.st = 1; else if (a.l.every(x => x.h >= x.n)) { out.st = ORDER_WEEK; out.pr = ORDER_PEARLS; } }
    f.sc += out.sc; f.pr += out.pr; f.st = fishStamps(s) + out.st; if (boatOf(s) > b0) out.boat = FISH_BOATS[boatOf(s) - 1]; return out;
  }
  // The fishmonger. Each day he asks for one kind from a pool you can fish and pays FISH_WISH times for it.
  function fishWish(s, now) {
    const d = fishDay(now), f = fishOf(s); if (f.wish && f.wish.d === d && FISH_BY[f.wish.id]) return FISH_BY[f.wish.id];
    const l = FISH.filter(x => x.r < 3 && !x.w && !by(FISH_POOLS, x.pool).boat && !poolWhy(s, by(FISH_POOLS, x.pool))).slice(-12); let h = 7; for (const c of d) h = (h * 31 + c.charCodeAt(0)) % 99991;
    const x = l[h % l.length]; f.wish = { d, id: x.id }; return x;
  }
  const fishSecs = (s, e, now) => { const sp = FISH_BY[e[0]]; if (!sp) return 0; const x = Math.max(0, Math.min(1, (e[1] - sp.a) / (sp.b - sp.a))); return FISH_GOLD_S[sp.r] * (0.7 + 0.6 * x) * (x >= 0.85 ? 2 : 1) * (fishWish(s, now) === sp ? FISH_WISH : 1); };
  const fishRate = s => Math.max(0.2, pipRate(s)), fishGold = (s, e, now) => Math.max(1, Math.round(fishSecs(s, e, now) * fishRate(s)));
  // Seconds of income he can still pay today.
  const fishGoldLeft = (s, now) => { const g = fishOf(s).gd; return g && g.d === fishDay(now) ? Math.max(0, FISH_GOLD_DAY - Math.max(0, +g.s || 0)) : FISH_GOLD_DAY; };
  // Sells whole fish for gold until his purse for the day is empty; what he can't pay for stays in the basket.
  function sellFish(s, sp, now) {
    const f = fishOf(s), d = fishDay(now); let left = fishGoldLeft(s, now), n = 0, gold = 0, kept = 0;
    f.bag = f.bag.filter(e => { if (!fishPick(e, sp)) return true; const c = fishSecs(s, e, now); if (c > left) { kept++; return true; } if (c) { left -= c; gold += fishGold(s, e, now); n++; } return false; });
    f.gd = { d, s: FISH_GOLD_DAY - left }; if (n) { f.full = 0; s.gold += gold; s.stats.goldEarned = (s.stats.goldEarned || 0) + gold; s.stats.fishSold = (s.stats.fishSold || 0) + n; }
    return { n, gold, kept };
  }
  // Cooking. cookStart takes the fillets and puts the dish on; cookDone takes it off (q as for a cast, null = quick cook).
  const cookNeed = lv => Math.round(3.3 * lv * lv + 8);
  function cookLevel(s) { let x = (s.fish && +s.fish.cx) || 0, lv = 1; while (lv < COOK_MAX && x >= cookNeed(lv)) { x -= cookNeed(lv); lv++; } return { lv, into: lv >= COOK_MAX ? 0 : x, need: lv >= COOK_MAX ? 0 : cookNeed(lv) }; }
  const cookLv = s => cookLevel(s).lv, servings = s => { const p = fishOf(s).pan; return DISHES.reduce((a, r) => a + Math.max(0, p[r.id] | 0), 0); };
  // What a recipe needs is either a fillet or a dungeon ingredient.
  const ingOf = (s, k) => Math.max(0, Math.min(FISH_FIL_MAX, fishOf(s).ing[k] | 0)), foodOf = (s, k) => INGR[k] ? ingOf(s, k) : filletsOf(s, k), foodName = k => INGR[k] ? INGR[k].n : FISH_FIL[k].n + ' fillets';
  function foodUse(s, k, n) { const f = fishOf(s); if (INGR[k]) f.ing[k] = Math.max(0, ingOf(s, k) - n); else f.fil[k] = Math.max(0, filletsOf(s, k) - n); }
  const dishTimes = (s, id) => Math.max(0, (s.fish && s.fish.mast && s.fish.mast[id]) | 0), starsAt = n => DISH_STARS.filter(x => n >= x).length, dishStars = (s, id) => starsAt(dishTimes(s, id));
  const signatures = s => DISHES.filter(r => dishStars(s, r.id) >= DISH_STARS.length).length;
  function cookWhy(s, id, plate) {
    const r = by(DISHES, id); if (!r) return 'No such recipe'; if (cookLv(s) < r.lv) return 'Needs cooking level ' + r.lv;
    for (const m in r.need) if (foodOf(s, m) < r.need[m]) return 'Not enough ' + foodName(m);
    return !plate && servings(s) >= pantry(s).hold ? 'Your pantry is full' : '';
  }
  // plate: { sp: season it } cooks the dish for the judges of the cook-off: no servings, one of the day's plates.
  function cookStart(s, id, plate, now) {
    const f = fishOf(s); if (f.stove) cookDone(s, 0); const why = cookWhy(s, id, plate) || (plate ? plateWhy(s, id, plate.sp, now) : ''), r = by(DISHES, id); if (why) return { ok: false, why };
    for (const m in r.need) foodUse(s, m, r.need[m]);
    if (plate) { if (plate.sp) foodUse(s, 'p', 1); const d = fishDay(now); f.cook = { d, n: f.cook && f.cook.d === d ? f.cook.n + 1 : 1 }; }
    f.plate = plate ? { m: offAt(now).m, sp: plate.sp ? 1 : 0 } : null; f.stove = id; return { ok: true, r };
  }
  // acc: for a plate, how close to the middle of the gold it came off, 0 to 100.
  function cookDone(s, q, acc) {
    const f = fishOf(s), r = by(DISHES, f.stove), lv0 = cookLv(s), pl = f.plate; f.stove = null; f.plate = null; if (!r) return null;
    const n = pl ? 0 : q === 2 ? 3 : q === 0 ? 1 : 2; let xp = 0; for (const m in r.need) xp += r.need[m]; xp = Math.round(xp * (q === 2 ? 1.5 : q === 0 ? 0.5 : 1));
    const e = pl && [r.id, Math.max(0, Math.min(100, Math.round(+acc || 0))), pl.sp ? 1 : 0, dishStars(s, r.id)], add = pl ? offEnter(s, pl.m, e) : 0;
    if (n) f.pan[r.id] = Math.max(0, f.pan[r.id] | 0) + n; f.cx += xp; s.stats.meals = (s.stats.meals || 0) + n;
    const s0 = dishStars(s, r.id); f.mast[r.id] = Math.min(99999, dishTimes(s, r.id) + 1);
    return { r, n, xp, q, lv: cookLv(s) > lv0 ? cookLv(s) : 0, star: dishStars(s, r.id) > s0 ? dishStars(s, r.id) : 0, plate: e, pts: e ? offPts(e) : 0, add };
  }
  const pantry = s => PANTRIES[Math.max(0, Math.min(PANTRIES.length - 1, (s.fish && s.fish.shelf) | 0))];
  function pantryUp(s) {
    const f = fishOf(s), x = PANTRIES[PANTRIES.indexOf(pantry(s)) + 1]; if (!x) return { ok: false, why: 'Your pantry is as big as it gets' };
    if (cookLv(s) < x.lv) return { ok: false, why: 'Needs cooking level ' + x.lv }; if (f.sc < x.cost) return { ok: false, why: 'Not enough Scales' };
    f.sc -= x.cost; f.shelf = PANTRIES.indexOf(x); return { ok: true, x };
  }
  // Eats a serving: one meal at a time, and another serving of the same one adds time.
  function eatMeal(s, id, now) {
    const f = fishOf(s), r = by(DISHES, id); now = now || Date.now(); if (!r || !(f.pan[id] > 0)) return { ok: false, why: 'None in the pantry' };
    if (r.w) return soupEat(s, r);
    const m = f.meal, same = m && m.id === id && m.until > now;
    if (same && m.until - now + FISH_MEAL_MS > pantry(s).h * 3600e3 + 1000) return { ok: false, why: 'You are full. A meal can last ' + pantry(s).h + ' hours at most' };
    if (!--f.pan[id]) delete f.pan[id]; f.meal = { id, until: (same ? m.until : now) + FISH_MEAL_MS }; return { ok: true, r, v: mealV(s, r) };
  }
  // What each bonus of a recipe is worth: cooking level, then the Tidecaller set.
  const mealV = (s, r) => r.v * (1 + COOK_PER * (cookLv(s) - 1)) * (1 + STAR_PER * dishStars(s, r.id)) * (!r.w && fishSetN(s) >= 5 ? 1 + FISH_SET.five : 1);
  // ---------- Soups against hazard rooms (v214) ----------
  // A soup is not a meal: it sits beside one, does nothing for hunger, and counts rooms instead of minutes. s.fish.soup = { hazard: { id, n } }:
  // the next n rooms of that kind are weaker for the whole party, borrowed heroes too. Nothing in Rising Water or the Siege.
  function soupOf(s, k) { const x = s.fish && s.fish.soup && typeof s.fish.soup === 'object' ? s.fish.soup[k] : null, r = x && by(DISHES, x.id), n = x ? Math.min(SOUP_MAX, x.n | 0) : 0; return r && r.w === k && n > 0 ? { r, n, v: mealV(s, r) } : null; }
  const soupOn = (s, k) => (safeOn(s) ? null : soupOf(s, k));
  function soupEat(s, r) {
    const f = fishOf(s), c = soupOf(s, r.w), same = c && c.r === r;
    if (same && c.n + SOUP_ROOMS > SOUP_MAX) return { ok: false, why: 'That is enough soup for ' + c.n + ' rooms already' };
    if (c && !same && c.v > mealV(s, r)) return { ok: false, why: 'A stronger soup is still working' };
    if (!--f.pan[r.id]) delete f.pan[r.id]; f.soup[r.w] = { id: r.id, n: (same ? c.n : 0) + SOUP_ROOMS }; return { ok: true, r, v: mealV(s, r), soup: f.soup[r.w].n };
  }
  // Auto-eat also opens a soup on the way into the room it is made for, the plainest first.
  function autoSoup(s, k, events) { if (!autoEats(s) || soupOf(s, k)) return; const f = fishOf(s), r = DISHES.filter(x => x.w === k && f.pan[x.id] > 0).sort((a, b) => a.r - b.r)[0]; if (r && soupEat(s, r).ok && events) events.push({ type: 'fishate', r, left: servings(s) }); }
  function soupUse(s, k, events) { const c = soupOn(s, k); if (!c) return; s.fish.soup[k].n = c.n - 1; if (c.n === 1) { delete s.fish.soup[k]; events && events.push({ type: 'soupout', r: c.r }); } }
  // A monster's share for the kitchen. Called for every kill outside the safe fights.
  const herbAt = f => HAZARDS[Math.floor((Math.max(1, f) - 1) / 10) % HAZARDS.length].id;
  function ingrFind(s, foe, f, now, r, events) {
    if (!fishOpen(s) || foe.world || foe.chest || foe.goblin || foe.wounded) return;
    const add = (k, cap) => { if (!evOk(s, cap, now)) return; evUse(s, cap, now); const g = fishOf(s).ing, first = !s.stats.ingr; g[k] = Math.min(FISH_FIL_MAX, ingOf(s, k) + 1); s.stats.ingr = (s.stats.ingr || 0) + 1; events && events.push({ type: 'ingr', k, first }); };
    if ((foe.elite || foe.boss) && r() < PEPPER_CH) add('p', 'spice');
    if (r() < INGR_CH) { const game = r() < (GAME_FAMS.includes(foe.sprite) ? 0.6 : 0.25); add(game ? 'g' : herbAt(f), game ? 'game' : 'herb'); }
  }
  // ---------- Town orders (v214): townsfolk ask for dishes, and spare servings can always be given away ----------
  // Three a UTC day from the last TOWN_PICK recipes you learned: s.fish.town = { k: day, l: [{ id, n, h, sc, who }], g: servings given }.
  // Pay is Scales for what went into the dish; all three add a Rift Pepper. Any serving can go to the town table, which pays for the
  // first TOWN_GIVE a day and after that only makes room in the pantry.
  const TOWN_WHO = ['The night watch', 'The schoolroom', 'The Guild Hall', 'The healers', 'The lamplighters', 'Pip’s wagon', 'The Archivist', 'The masons', 'The ferry crew', 'The new arrivals'], TOWN_PICK = 8, TOWN_PAY = 2, TOWN_GIVE = 6;
  const servePay = (s, r) => { let n = 0; for (const k in r.need) n += r.need[k]; const best = FISH_POOLS.reduce((a, p) => poolWhy(s, p) ? a : Math.max(a, poolNo(p.id)), 0); return n / 2 * TOWN_PAY * (1 + 0.25 * best); };
  const givePay = (s, r) => Math.max(1, Math.round(servePay(s, r) / 4));
  function townOrders(s, now) {
    const f = fishOf(s), d = fishDay(now), a = f.town, ok = a && typeof a === 'object' && a.k >= d && a.k <= fishDay((now || Date.now()) + 1728e5) && Array.isArray(a.l) && a.l.length === 3 && a.l.every(o => o && by(DISHES, o.id) && o.n > 0 && o.h >= 0 && o.sc >= 0 && TOWN_WHO.includes(o.who));
    if (ok) return a;
    let h = 2166136261; for (const c of 'town' + d) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    const r = n => { h = (Math.imul(h, 1664525) + 1013904223) >>> 0; return Math.floor((h >>> 8) / 16777216 * n); }, lv = cookLv(s), list = DISHES.filter(x => x.lv <= lv).slice(-TOWN_PICK), who = TOWN_WHO.slice();
    const l = [0, 1, 2].map(i => { const x = list.length > 1 ? list.splice(r(list.length), 1)[0] : list[0], n = 1 + r(x.r >= 3 ? 2 : 3); return { id: x.id, n, h: 0, sc: Math.round(servePay(s, x) * n), who: who.splice(r(who.length), 1)[0] }; });
    return f.town = { k: d, l, g: 0 };
  }
  function townGive(s, i, now) {
    const f = fishOf(s), a = townOrders(s, now), o = a.l[i], n = o ? Math.min(o.n - o.h, Math.max(0, f.pan[o.id] | 0)) : 0; if (!o || o.h >= o.n) return { ok: false, why: 'Nothing to hand over' }; if (!(n > 0)) return { ok: false, why: 'None in the pantry' };
    f.pan[o.id] -= n; if (!f.pan[o.id]) delete f.pan[o.id]; o.h += n; const done = o.h >= o.n, all = done && a.l.every(x => x.h >= x.n);
    if (done) { f.sc += o.sc; s.stats.townOrders = (s.stats.townOrders || 0) + 1; } if (all) f.ing.p = Math.min(FISH_FIL_MAX, ingOf(s, 'p') + 1); return { ok: true, n, done, all, sc: done ? o.sc : 0 };
  }
  const giveLeft = (s, now) => Math.max(0, TOWN_GIVE - Math.max(0, townOrders(s, now).g | 0));
  function mealGive(s, id, now) {
    const f = fishOf(s), r = by(DISHES, id); if (!r || !(f.pan[id] > 0)) return { ok: false, why: 'None in the pantry' };
    const sc = giveLeft(s, now) > 0 ? givePay(s, r) : 0; f.town.g = (f.town.g | 0) + 1; if (!--f.pan[id]) delete f.pan[id]; f.sc += sc; s.stats.mealsGiven = (s.stats.mealsGiven || 0) + 1; return { ok: true, r, sc };
  }
  // ---------- Hesper's Cook-Off, the monthly cooking contest (v214; John, 1 Jan 2027: cooking gets the same as Marlow's Cup) ----------
  // From the 5th to the 11th of every month, UTC. OFF_PLATES plates a day go to the judges, cooked by hand. A plate [dish, how close to
  // the middle of the gold (0 to 100), seasoned, stars] scores offPts; a score is the best plates of OFF_BEST different dishes.
  // s.fish.off = { '2027-03': { e: [plates], cl: place } }, s.fish.medal = [golds, silvers, bronzes]. Table, townsfolk and prizes work like the Cup's.
  const OFF_FORM = 0.14, OFF_FROM = 5, OFF_PLATES = 2, OFF_BEST = 5, OFF_BASE = [100, 104, 108, 114, 120], OFF_SPICE = 0.05, OFF_STAR = 0.02;
  const OFF_PRIZE = [{ p: 8, sc: 60 }, { p: 5, sc: 40 }, { p: 3, sc: 25 }, { p: 1, sc: 10 }];
  // Strongest first. lv cooking level, c plates a day, h how steady their hand is on a good month (up to OFF_FORM less), sp how often they season, st stars. A new recipe in DISHES changes past results too.
  const OFF_FOLK = [
    { n: 'Madam Orlaith', lv: 30, c: 2, h: 1, sp: 1, st: 3 }, { n: 'Baker Tolliver', lv: 30, c: 2, h: 1, sp: 0.9, st: 3 }, { n: 'Sister Wren', lv: 24, c: 2, h: 0.95, sp: 0.5, st: 1 }, { n: 'Dunstan the Cooper', lv: 16, c: 2, h: 0.88, sp: 0.2, st: 0 },
    { n: 'Old Peg Marrow', lv: 12, c: 2, h: 0.85, sp: 0.1, st: 0 }, { n: 'The Brindle Boys', lv: 8, c: 2, h: 0.75, sp: 0, st: 0 }, { n: 'Cadet Finch', lv: 5, c: 1, h: 0.6, sp: 0, st: 0 }, { n: 'Little Pim', lv: 3, c: 1, h: 0.45, sp: 0, st: 0 },
  ];
  const offAt = now => contestAt(OFF_FROM, now), offFinal = (m, now) => (now || Date.now()) >= cupOf(m, OFF_FROM).end + CUP_GRACE;
  const offPts = e => { const r = e && by(DISHES, e[0]); return r ? Math.round(OFF_BASE[r.r] * (0.5 + 0.5 * Math.max(0, Math.min(100, +e[1] || 0)) / 100) * (1 + (e[2] ? OFF_SPICE : 0) + OFF_STAR * Math.max(0, Math.min(DISH_STARS.length, e[3] | 0)))) : 0; };
  const offSum = l => l.reduce((a, e) => a + offPts(e), 0), offRow = (s, m) => { const c = s.fish && s.fish.off, r = c && typeof c === 'object' && c[m]; return r && Array.isArray(r.e) ? r : null; }, offScore = (s, m) => { const r = offRow(s, m); return r ? offSum(r.e) : 0; };
  // The best plate of each dish, best first.
  const offBest = l => l.slice().sort((a, b) => offPts(b) - offPts(a)).filter((e, i, q) => offPts(e) && q.findIndex(x => x[0] === e[0]) === i).slice(0, OFF_BEST);
  const platesLeft = (s, now) => { const c = fishOf(s).cook; return offAt(now).live ? Math.max(0, OFF_PLATES - (c && c.d === fishDay(now) ? Math.max(0, c.n | 0) : 0)) : 0; };
  function plateWhy(s, id, sp, now) { if (!offAt(now).live) return 'The cook-off is not on'; if (platesLeft(s, now) <= 0) return 'No plates left today'; const r = by(DISHES, id); return sp && ingOf(s, 'p') < 1 + (r.need.p || 0) ? 'Not enough Rift Pepper to season it' : ''; }
  function offEnter(s, m, e) {
    const f = s.fish, all = f.off = f.off && typeof f.off === 'object' && !Array.isArray(f.off) ? f.off : {}, r = offRow(s, m) || (all[m] = { e: [] }), a = offSum(r.e); if (r.cl) return 0;
    r.e = offBest(r.e.concat([e])); for (const k of Object.keys(all).sort().slice(0, -CUP_KEEP)) delete all[k]; return offSum(r.e) - a;
  }
  function offFolk(m, now) {
    const c = cupOf(m, OFF_FROM), t = Math.min(c.end, now || Date.now());
    return OFF_FOLK.map(q => {
      let h = 2166136261; for (const ch of 'off' + m + q.n) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
      const r = () => { h = (h + 0x6D2B79F5) >>> 0; let x = Math.imul(h ^ h >>> 15, 1 | h); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
      const know = DISHES.filter(x => x.lv <= q.lv).slice(-9), e = [], hand = q.h - OFF_FORM * r();
      for (let i = 0; i < q.c * CUP_DAYS; i++) { const at = c.start + (i + r()) / (q.c * CUP_DAYS) * (c.end - c.start), x = know[Math.floor(r() * know.length)], acc = Math.round(100 * (1 - (1 - hand) * (r() + r()))), sp = r() < q.sp ? 1 : 0; if (at <= t) e.push([x.id, Math.max(0, acc), sp, q.st]); }
      const b = offBest(e); return { name: q.n, npc: 1, v: offSum(b), e: b };
    });
  }
  const offTable = (s, m, srv, now) => contestTable(s, offRow(s, m), offScore(s, m), offFolk(m, now), srv);
  const offPrize = (s, place, full) => { const p = place >= 1 && place <= 3 ? OFF_PRIZE[place - 1] : full ? OFF_PRIZE[3] : null; return p ? { p: p.p, sc: p.sc * cookLv(s) } : null; };
  const offOwed = (s, now) => Object.keys((s.fish && s.fish.off) || {}).sort().filter(m => { const r = offRow(s, m); return r && r.e.length && !r.cl && offFinal(m, now); });
  function offClaim(s, m, srv, now) {
    const r = offRow(s, m); if (!r || !r.e.length || r.cl) return { ok: false, why: 'Nothing to collect' }; if (!offFinal(m, now)) return { ok: false, why: 'The judges are still tasting' };
    const t = offTable(s, m, srv, now), p = offPrize(s, t.me, r.e.length >= OFF_BEST), f = fishOf(s); r.cl = t.me; if (!t.me) return { ok: false, why: 'Nothing to collect' };
    if (t.me <= 3) { f.medal = Array.isArray(f.medal) ? f.medal : [0, 0, 0]; f.medal[t.me - 1] = (f.medal[t.me - 1] | 0) + 1; }
    if (p) { f.ing.p = Math.min(FISH_FIL_MAX, ingOf(s, 'p') + p.p); f.sc += p.sc; } return { ok: true, place: t.me, n: t.n, prize: p };
  }
  const fishMeal = (s, now) => { const m = s.fish && s.fish.meal, r = m && by(DISHES, m.id); now = now || Date.now(); return r && !r.w && m.until > now && m.until < now + pantry(s).h * 3600e3 + 6e4 ? { m: r, v: mealV(s, r), left: m.until - now } : null; };
  // v196 (John, 29 Dec 2026: every new mechanic makes a later New Playthrough harder, this one "at NP+4"): from NP+4 the
  // Deep is cold, and a party with no meal has less damage and health, more with every tier. Any meal keeps it away.
  const HUNGER_NP = 4, HUNGER = 0.1, HUNGER_UP = 0.02, hungerAt = t => t >= HUNGER_NP ? HUNGER + HUNGER_UP * (t - HUNGER_NP) : 0;
  const hunger = s => { const c = hungerAt(npFoeTier(s, s && s.floor)); return c && fishOpen(s) && !fishMeal(s) ? c : 0; };
  // Auto-eat takes the dish you last ate, then the plainest one left, so the best dishes wait for you to pick them.
  const autoEats = s => !!(s && s.autoeat && s.fish && !s.fish.noauto);
  const nextDish = s => { const f = fishOf(s), l = DISHES.filter(r => !r.w && f.pan[r.id] > 0), m = f.meal && l.find(r => r.id === f.meal.id); return m || l.sort((a, b) => a.r - b.r || a.lv - b.lv)[0] || null; };
  function autoEat(s, now, events) {
    if (!autoEats(s) || s.awayQ > 0 || fishMeal(s, now)) return null; // time away is settled first (awayMeals)
    const r = nextDish(s); if (!r) return null; eatMeal(s, r.id, now); if (events) events.push({ type: 'fishate', r, left: servings(s) }); return r;
  }
  // Time away, cut up by what the party was eating: [[dish id or null, seconds], ...]. away: seconds since the game last
  // ran, sec: how many of them the party was out (the offline window). Auto-eat opens servings for those seconds only.
  function awayMeals(s, away, sec, now) {
    const out = []; if (!s.fish || !(sec > 0)) return [[null, Math.max(0, sec || 0)]];
    const f = fishOf(s), t0 = now - away * 1000, end = t0 + sec * 1000; let t = t0;
    const eat = (id, to) => { const n = (Math.min(end, to) - t) / 1000; if (n > 0) { out.push([id, n]); t += n * 1000; } };
    if (f.meal && (by(DISHES, f.meal.id) || { w: 1 }).w == null && f.meal.until > t0 && f.meal.until < t0 + pantry(s).h * 3600e3 + 6e4) eat(f.meal.id, f.meal.until);
    if (autoEats(s)) for (let r; end - t > 1 && (r = nextDish(s));) { if (!--f.pan[r.id]) delete f.pan[r.id]; f.meal = { id: r.id, until: t + FISH_MEAL_MS }; eat(r.id, f.meal.until); }
    if (end - t > 1) out.push([null, (end - t) / 1000]); return out;
  }
  const fishKinds = s => { const l = s.fish && s.fish.log; if (!l) return 0; let n = 0; for (const x of FISH) if (l[x.id]) n++; return n; };
  // The bonus for stat k (Perks tab keys): the meal, plus the fish log's hero XP.
  function fishVal(s, k) { if (!s || !s.fish) return 0; const m = fishMeal(s); return (m && m.m.k.some(x => FISH_FIL[x].k === k) ? m.v : 0) + (k === 'xp' ? FISH_COLL * fishKinds(s) : 0); }

  function abilityDuration(s, ab) { return ab.dur * (1 + relicVal(s, 'hourglass')); }

  // ---------- Skill trees ----------
  // Each class has three branches of four skills; the fourth teaches a new ability. Your own hero uses the tree for their class.
  // Kindling comes only from rekindling. Ranks cost 1, 2 and 3 points by tier, and a skill
  // needs the one above it in its branch first. A full tree costs 48 points.
  // n: name, k: effect, v: per rank, r: max ranks, d: description ({v} is the rank total).
  const SK = (n, k, v, r, d) => ({ n, k, v, r, d });
  const SKILL_TREES = {
    tank: [
      { b: 'Bastion', s: [SK('Iron Hide', 'hp', 0.10, 3, '+{v} health for your hero'), SK('Hold the Line', 'guard', 0.04, 3, 'Party takes {v} less damage'), SK('Unbreakable', 'power', 0.5, 1, 'Shield Wall blocks 85% of damage instead of 70%')] },
      { b: 'Vanguard', s: [SK('Shield Bash', 'dps', 0.15, 3, '+{v} damage for your hero'), SK('Rallying Cry', 'pdps', 0.05, 3, '+{v} party damage'), SK('Bulwark Charge', 'cd', 0.3, 1, 'Shield Wall comes back 30% sooner')] },
      { b: 'Warden', s: [SK('Stalwart Company', 'php', 0.05, 3, '+{v} party health'), SK('Lantern Bearer', 'lantern', 2, 3, '+{v}s lantern time on guardians'), SK('Long Watch', 'dur', 0.5, 1, 'Shield Wall lasts 50% longer')] },
    ],
    healer: [
      { b: 'Grace', s: [SK('Gentle Hands', 'heal', 0.10, 3, '+{v} healing from your hero'), SK('Mending Light', 'pheal', 0.05, 3, '+{v} party healing'), SK('Second Dawn', 'revive', 2, 1, 'Lantern Hymn lifts two more fallen allies')] },
      { b: 'Vigil', s: [SK('Blessed Ward', 'php', 0.05, 3, '+{v} party health'), SK('Sanctuary', 'guard', 0.03, 3, 'Party takes {v} less damage'), SK('Swelling Hymn', 'power', 0.5, 1, 'Lantern Hymn heals 50% more')] },
      { b: 'Wayfarer', s: [SK('Alms', 'gold', 0.08, 3, '+{v} gold'), SK('Lamplight Song', 'lantern', 2, 3, '+{v}s lantern time on guardians'), SK('Quick Breath', 'cd', 0.3, 1, 'Lantern Hymn comes back 30% sooner')] },
    ],
    rogue: [
      { b: 'Shadow', s: [SK('Light Feet', 'dodge', 0.03, 3, '+{v} dodge chance for your hero'), SK('Quick Hands', 'dps', 0.15, 3, '+{v} damage for your hero'), SK('Vanish', 'cd', 0.35, 1, 'Backstab comes back 35% sooner')] },
      { b: 'Fortune', s: [SK('Sticky Fingers', 'gold', 0.08, 3, '+{v} gold'), SK('Keen Eye', 'loot', 0.06, 3, '+{v} gear drop chance'), SK('Lockpick', 'chest', 0.01, 1, '+1% treasure chest chance')] },
      { b: 'Edge', s: [SK('Find the Gap', 'crit', 0.02, 3, '+{v} critical strike chance'), SK('Coordinated Strike', 'pdps', 0.04, 3, '+{v} party damage'), SK('Killing Blow', 'power', 1, 1, 'Backstab hits twice as hard')] },
    ],
    mage: [
      { b: 'Fire', s: [SK('Kindle', 'dps', 0.15, 3, '+{v} damage for your hero'), SK('Fan the Flames', 'pdps', 0.05, 3, '+{v} party damage'), SK('Inferno', 'power', 0.5, 1, 'Ember Storm burns 50% hotter')] },
      { b: 'Arcane', s: [SK('Flowing Mana', 'cd', 0.08, 3, 'Ember Storm comes back {v} sooner'), SK('Lingering Fire', 'dur', 0.15, 3, 'Ember Storm lasts {v} longer'), SK('Overcharge', 'crit', 0.05, 1, '+5% critical strike chance')] },
      { b: 'Ward', s: [SK('Glyph of Warding', 'php', 0.05, 3, '+{v} party health'), SK('Runic Shield', 'guard', 0.03, 3, 'Party takes {v} less damage'), SK('Lantern Sigil', 'lantern', 4, 1, '+4s lantern time on guardians')] },
    ],
    necro: [
      { b: 'Grave', s: [SK('Bone Craft', 'power', 0.15, 3, 'Skeletons hit {v} harder'), SK('Restless Dead', 'dur', 0.15, 3, 'Skeletons last {v} longer'), SK('Ossuary', 'minion', 2, 1, 'Raise Dead calls two more skeletons')] },
      { b: 'Blight', s: [SK('Rot', 'dps', 0.15, 3, '+{v} damage for your hero'), SK('Withering Curse', 'pdps', 0.05, 3, '+{v} party damage'), SK('Soul Harvest', 'cd', 0.3, 1, 'Raise Dead comes back 30% sooner')] },
      { b: 'Pact', s: [SK('Grave Gold', 'gold', 0.08, 3, '+{v} gold'), SK('Death’s Ledger', 'loot', 0.06, 3, '+{v} gear drop chance'), SK('Deathless', 'php', 0.10, 1, '+10% party health')] },
    ],
    paladin: [
      { b: 'Dawn', s: [SK('Dawnlight', 'heal', 0.10, 3, '+{v} healing from your hero'), SK('Shared Light', 'pheal', 0.05, 3, '+{v} party healing'), SK('Radiant Oath', 'power', 0.5, 1, 'Oath of Dawn heals 50% more')] },
      { b: 'Aegis', s: [SK('Blessed Plate', 'hp', 0.10, 3, '+{v} health for your hero'), SK('Shelter', 'guard', 0.03, 3, 'Party takes {v} less damage'), SK('Long Vow', 'dur', 0.5, 1, 'Oath of Dawn lasts 50% longer')] },
      { b: 'Crusade', s: [SK('Hammer of Dawn', 'dps', 0.15, 3, '+{v} damage for your hero'), SK('Banner of Light', 'pdps', 0.04, 3, '+{v} party damage'), SK('Swift Oath', 'cd', 0.3, 1, 'Oath of Dawn comes back 30% sooner')] },
    ],
    ranger: [
      { b: 'Hawkeye', s: [SK('Steady Aim', 'dps', 0.15, 3, '+{v} damage for your hero'), SK('Keen Sight', 'crit', 0.02, 3, '+{v} critical strike chance'), SK('Heavy Draw', 'power', 0.5, 1, 'Marked Volley hits 50% harder')] },
      { b: 'Trapper', s: [SK('Trip Lines', 'guard', 0.03, 3, 'Party takes {v} less damage'), SK('Field Craft', 'php', 0.05, 3, '+{v} party health'), SK('Quick Nock', 'cd', 0.3, 1, 'Marked Volley comes back 30% sooner')] },
      { b: 'Pathfinder', s: [SK('Trail Signs', 'loot', 0.06, 3, '+{v} gear drop chance'), SK('Pack Tactics', 'pdps', 0.04, 3, '+{v} party damage'), SK('Long Hunt', 'dur', 0.5, 1, 'The mark lasts 50% longer')] },
    ],
    bard: [
      { b: 'Valor', s: [SK('Bright Strings', 'dps', 0.15, 3, '+{v} damage for your hero'), SK('Stirring Verse', 'pdps', 0.05, 3, '+{v} party damage'), SK('Standing Ovation', 'power', 0.5, 1, 'Crescendo lifts your song 50% more')] },
      { b: 'Solace', s: [SK('Gentle Refrain', 'pheal', 0.05, 3, '+{v} party healing'), SK('Lullaby', 'php', 0.05, 3, '+{v} party health'), SK('Held Note', 'dur', 0.5, 1, 'Crescendo lasts 50% longer')] },
      { b: 'Wit', s: [SK('Cutting Verse', 'guard', 0.03, 3, 'Party takes {v} less damage'), SK('Passing the Hat', 'gold', 0.08, 3, '+{v} gold'), SK('Quick Tempo', 'cd', 0.3, 1, 'Crescendo comes back 30% sooner')] },
    ],
  };
  // Specializations: the fourth skill of each branch teaches your hero a new active ability.
  // fx: burst (seconds of the hero's damage at once), shield (party takes less damage), vuln (foe takes more damage),
  // fury (hero damage multiplier), heal (party heal), cleanse (cures poison), strip (breaks wards).
  const AB = (id, name, cd, dur, desc, fx) => ({ id, name, cd, dur, desc, fx });
  const SPECS = {
    tank: [AB('roar', 'Taunting Roar', 40, 10, 'The party takes 40% less damage for 10s.', { shield: 0.4 }),
      AB('slam', 'Shield Slam', 18, 0, 'Strikes for 10 seconds of damage and shatters any ward.', { burst: 10, strip: 1 }),
      AB('bastion', 'Last Bastion', 60, 6, 'Heals the party for 30% and blocks 60% of damage for 6s.', { heal: 0.3, shield: 0.6 })],
    healer: [AB('purify', 'Purify', 15, 0, 'Cures all poison and burns and heals the party for 25%.', { cleanse: 1, heal: 0.25 }),
      AB('sanctum', 'Sanctified Ground', 45, 12, 'The party takes 30% less damage for 12s.', { shield: 0.3 }),
      AB('smite', 'Radiant Smite', 25, 8, 'The foe takes 30% more damage for 8s.', { vuln: 0.3 })],
    rogue: [AB('flurry', 'Shadow Flurry', 25, 6, 'Your hero deals triple damage for 6s.', { fury: 3 }),
      AB('venomblade', 'Envenomed Blade', 30, 10, 'The foe takes 25% more damage for 10s.', { vuln: 0.25 }),
      AB('smoke', 'Smoke Bomb', 40, 6, 'The party takes 50% less damage for 6s.', { shield: 0.5 })],
    mage: [AB('barrage', 'Arcane Barrage', 20, 0, 'Strikes for 15 seconds of damage at once.', { burst: 15 }),
      AB('frost', 'Frost Nova', 35, 8, 'Slows the foe: the party takes 50% less damage for 8s.', { shield: 0.5 }),
      AB('lance', 'Rift Lance', 25, 0, 'Shatters any ward and strikes for 8 seconds of damage.', { burst: 8, strip: 1 })],
    necro: [AB('bonewall', 'Bone Wall', 35, 10, 'The party takes 35% less damage for 10s.', { shield: 0.35 }),
      AB('harvest', 'Soul Reap', 30, 0, 'Strikes for 6 seconds of damage and heals the party for 20%.', { burst: 6, heal: 0.2 }),
      AB('curse', 'Grave Curse', 30, 8, 'The foe takes 30% more damage for 8s.', { vuln: 0.3 })],
    paladin: [AB('consecrate', 'Consecrate', 20, 0, 'Cures all poison and burns and heals the party for 20%.', { cleanse: 1, heal: 0.2 }),
      AB('aegis', 'Aegis of Dawn', 45, 10, 'The party takes 35% less damage for 10s.', { shield: 0.35 }),
      AB('judgment', 'Judgment', 22, 0, 'Strikes for 8 seconds of damage and shatters any ward.', { burst: 8, strip: 1 })],
    ranger: [AB('piercing', 'Piercing Shot', 20, 0, 'Shatters any ward and strikes for 10 seconds of damage.', { burst: 10, strip: 1 }),
      AB('snare', 'Snare Trap', 38, 8, 'The foe is caught: the party takes 40% less damage for 8s.', { shield: 0.4 }),
      AB('focus', 'Hunter’s Focus', 28, 6, 'Your hero deals 2.5x damage for 6s.', { fury: 2.5 })],
    bard: [AB('anthem', 'War Anthem', 45, 10, 'The party deals 25% more damage for 10s.', { rally: 0.25 }),
      AB('chorus', 'Soothing Chorus', 24, 0, 'Cures all poison and burns and heals the party for 25%.', { cleanse: 1, heal: 0.25 }),
      AB('dissonance', 'Dissonance', 30, 8, 'The foe takes 25% more damage for 8s.', { vuln: 0.25 })],
  };
  for (const c in SKILL_TREES) SKILL_TREES[c].forEach((br, bi) => { const a = SPECS[c][bi]; br.s.push(Object.assign(SK(a.name, 'abil', 0, 1, 'New ability: ' + a.desc), { ab: a })); });
  // Give every skill a stable id like 'tank.1.2' (branch 1, tier 2).
  for (const c in SKILL_TREES) SKILL_TREES[c].forEach((br, bi) => br.s.forEach((k, ti) => { k.id = c + '.' + bi + '.' + ti; k.tier = ti; k.cls = c; k.branch = bi; }));
  // ---------- v173 deep skill tree (John, 7 Dec 2026 mockup; picked 9 Dec 2026 with Kyvia's NP+2 feedback) ----------
  // Every old skill keeps its place, id and effect (the trunk), so saves need no migration. After each branch's third
  // skill the branch forks into two paths: path A (two small nodes and a keystone) and path B (two small nodes, a
  // notable and a new ability). Three bridge nodes link neighbouring branches. Costs: small 1, notable 3, ability 4,
  // keystone 5 Kindling; keystones need an Epic or Legendary hero (Ascension). A full tree is 48 (old) + 51 (deep).
  // Small nodes use the same effect keys as the old tree; 'hregen' (party heals a share of its health a second) is new.
  // Abilities: up to 3 on the bar (4 for a Legendary hero); the rest wait on the bench (s.specOff).
  const DS = {
    hd: ['dps', 0.05, '+{v} damage for your hero'], pd: ['pdps', 0.02, '+{v} party damage'], ph: ['php', 0.03, '+{v} party health'],
    hh: ['hp', 0.06, '+{v} health for your hero'], gd: ['guard', 0.015, 'Party takes {v} less damage'], ar: ['guard', 0.015, 'Armor: party takes {v} less damage'],
    rg: ['hregen', 0.002, 'Party heals {v} of its health a second'], cr: ['crit', 0.01, '+{v} critical strike chance'], cd: ['cd', 0.04, 'Abilities and mana recharge {v} faster'],
    mn: ['cd', 0.04, 'Mana, stamina and abilities recharge {v} faster'], du: ['dur', 0.08, 'Your class ability lasts {v} longer'], go: ['gold', 0.03, '+{v} gold'],
    lo: ['loot', 0.02, '+{v} gear drop chance'], he: ['heal', 0.05, '+{v} healing from your hero'], pl: ['pheal', 0.02, '+{v} party healing'],
    dg: ['dodge', 0.01, '+{v} dodge chance for your hero'], ln: ['lantern', 1, '+{v}s lantern time on guardians'], sk: ['power', 0.06, 'Skeletons hit {v} harder'],
  };
  const DEEP_COST = { s: 1, n: 3, a: 4, k: 5 };
  const DP = (n, s1, s2, x) => ({ n, s: [s1, s2], x });
  const DN = (n, d, fx) => ({ n, d, fx });
  const DEEP_TREES = {
    mage: { br: [
      [DP('Pyre', ['Scorch', 'hd'], ['Cinders', 'cr'], DN('Glass Cannon', 'Hero damage +40%, hero health -25%', [['dps', 0.4], ['hp', -0.25]])),
       DP('Hearthfire', ['Warm Hands', 'rg'], ['Banked Coals', 'ph'], DN('Phoenix Ember', 'Party heals 0.5% of its health a second, +6% party health', [['hregen', 0.005], ['php', 0.06]])),
       AB('meteor', 'Meteor', 30, 0, 'Strikes for 20 seconds of damage at once.', { burst: 20 })],
      [DP('Rift', ['Rift Sight', 'cr'], ['Unstable Mana', 'hd'], DN('Echo Casting', 'Abilities and mana recharge 50% faster, hero health -20%', [['cd', 0.5], ['hp', -0.2]])),
       DP('Tempo', ['Quick Study', 'cd'], ['Mana Spring', 'mn'], DN('Time Fold', 'Abilities recharge 12% faster, Ember Storm lasts 15% longer', [['cd', 0.12], ['dur', 0.15]])),
       AB('haste', 'Haste Sigil', 40, 8, 'The party deals 25% more damage for 8s.', { rally: 0.25 })],
      [DP('Frost', ['Rime', 'ar'], ['Chill', 'gd'], DN('Winter’s Heart', 'Party takes 20% less damage, hero damage -20%', [['guard', 0.2], ['dps', -0.2]])),
       DP('Warding', ['Mending Glyph', 'rg'], ['Spell Ward', 'ar'], DN('Rune Ward', 'Party takes 4% less damage, +6% party health', [['guard', 0.04], ['php', 0.06]])),
       AB('award', 'Arcane Ward', 45, 10, 'Heals the party for 15%, then the party takes 25% less damage for 10s.', { heal: 0.15, shield: 0.25 })],
    ], bridges: [['Spark', 'cr'], ['Steady Mind', 'mn'], ['Ember Wall', 'ph']] },
    tank: { br: [
      [DP('Fortress', ['Plate Drill', 'ar'], ['Stand Firm', 'hh'], DN('Immovable', 'Party takes 25% less damage, hero damage -30%', [['guard', 0.25], ['dps', -0.3]])),
       DP('Second Wind', ['Deep Breath', 'rg'], ['Hardy', 'hh'], DN('Undying', 'Hero health +15%, party heals 0.3% of its health a second', [['hp', 0.15], ['hregen', 0.003]])),
       AB('ironwill', 'Iron Will', 40, 0, 'Heals the party for 30% and cures stuns, poison and burns.', { heal: 0.3, cleanse: 1 })],
      [DP('Breaker', ['Heavy Swing', 'hd'], ['Crack Armor', 'cr'], DN('Berserker', 'Hero damage +50%, hero health -25%', [['dps', 0.5], ['hp', -0.25]])),
       DP('Captain', ['Drill Sergeant', 'pd'], ['Keep Pace', 'cd'], DN('Banner Bearer', '+6% party damage, +3% party health', [['pdps', 0.06], ['php', 0.03]])),
       AB('warcry', 'War Cry', 45, 10, 'The party deals 20% more damage for 10s.', { rally: 0.2 })],
      [DP('Guardian', ['Shelter', 'gd'], ['Sentinel', 'ar'], DN('Martyr', 'Party damage +10%, hero health -20%', [['pdps', 0.1], ['hp', -0.2]])),
       DP('Wayfinder', ['Lamp Oil', 'ln'], ['Camp Cook', 'rg'], DN('Guiding Light', '+4s lantern time on guardians, +3% party health', [['lantern', 4], ['php', 0.03]])),
       AB('rallypt', 'Rally Point', 50, 0, 'Heals the party for 35%.', { heal: 0.35 })],
    ], bridges: [['Grit', 'hh'], ['Formation', 'gd'], ['Comrades', 'ph']] },
    healer: { br: [
      [DP('Mercy', ['Kind Word', 'pl'], ['Steady Hands', 'he'], DN('Overflow', 'Your hero heals 30% more, party health -10%', [['heal', 0.3], ['php', -0.1]])),
       DP('Renewal', ['Spring Water', 'rg'], ['Bloom', 'rg'], DN('Wellspring', 'Party heals 0.5% of its health a second, +3% party healing', [['hregen', 0.005], ['pheal', 0.03]])),
       AB('renew', 'Renew', 35, 0, 'Heals the party for 35%.', { heal: 0.35 })],
      [DP('Sanctum', ['Holy Ground', 'gd'], ['Halo', 'ar'], DN('Pacifist', 'Party takes 25% less damage, hero damage -50%', [['guard', 0.25], ['dps', -0.5]])),
       DP('Radiance', ['Bright Eyes', 'cr'], ['Light Touch', 'pd'], DN('Searing Light', '+5% party damage, +2% critical strike chance', [['pdps', 0.05], ['crit', 0.02]])),
       AB('nova', 'Holy Nova', 25, 0, 'Strikes for 10 seconds of damage and heals the party for 10%.', { burst: 10, heal: 0.1 })],
      [DP('Almoner', ['Tithe', 'go'], ['Charity', 'lo'], DN('Vow of Poverty', 'Party health +20%, gold -30%', [['php', 0.2], ['gold', -0.3]])),
       DP('Hymnal', ['Breath Control', 'mn'], ['Chorus', 'cd'], DN('Encore', 'Abilities recharge 10% faster, +5% healing from your hero', [['cd', 0.1], ['heal', 0.05]])),
       AB('songhaste', 'Song of Haste', 40, 8, 'The party deals 20% more damage for 8s.', { rally: 0.2 })],
    ], bridges: [['Warmth', 'pl'], ['Faith', 'gd'], ['Hope', 'rg']] },
    rogue: { br: [
      [DP('Assassin', ['Cold Blood', 'cr'], ['Twist the Knife', 'hd'], DN('Death Mark', 'Critical strike chance +6%, hero health -20%', [['crit', 0.06], ['hp', -0.2]])),
       DP('Phantom', ['Blur', 'dg'], ['Fade', 'rg'], DN('Untouchable', '+3% dodge chance, +2% critical strike chance', [['dodge', 0.03], ['crit', 0.02]])),
       AB('shadowstep', 'Shadowstep', 30, 0, 'Strikes for 12 seconds of damage at once.', { burst: 12 })],
      [DP('Thief', ['Light Purse', 'go'], ['Fast Pick', 'lo'], DN('Master Thief', 'Gold +15%, treasure chests +1%, hero damage -15%', [['gold', 0.15], ['chest', 0.01], ['dps', -0.15]])),
       DP('Gambler', ['Lucky Coin', 'cr'], ['Odds', 'lo'], DN('Jackpot', '+6% gold, +3% gear drop chance', [['gold', 0.06], ['loot', 0.03]])),
       AB('pickpocket', 'Pickpocket', 120, 0, 'Steals a pouch worth 15 seconds of your usual gold.', { pouch: 15 })],
      [DP('Duelist', ['Riposte', 'dg'], ['Feint', 'cr'], DN('Lone Wolf', 'Hero damage +35%, party health -15%', [['dps', 0.35], ['php', -0.15]])),
       DP('Venom', ['Toxin', 'hd'], ['Weak Spot', 'pd'], DN('Lingering Poison', '+8% damage for your hero, +3% party damage', [['dps', 0.08], ['pdps', 0.03]])),
       AB('knives', 'Fan of Knives', 25, 6, 'Strikes for 8 seconds of damage, then the foe takes 15% more damage for 6s.', { burst: 8, vuln: 0.15 })],
    ], bridges: [['Nimble', 'dg'], ['Opportunist', 'cr'], ['Swift', 'cd']] },
    necro: { br: [
      [DP('Legion', ['Bone Army', 'sk'], ['Cold Bones', 'du'], DN('Army of One', 'Skeletons hit 40% harder, hero health -20%', [['power', 0.4], ['hp', -0.2]])),
       DP('Golem', ['Thick Bone', 'ar'], ['Grave Dirt', 'ph'], DN('Bone Golem', 'Party takes 4% less damage, skeletons hit 10% harder', [['guard', 0.04], ['power', 0.1]])),
       AB('corpse', 'Corpse Burst', 25, 0, 'A skeleton bursts for 12 seconds of damage.', { burst: 12 })],
      [DP('Plague', ['Contagion', 'pd'], ['Fester', 'hd'], DN('Blood Pact', 'Hero damage +30%, hero health -20%', [['dps', 0.3], ['hp', -0.2]])),
       DP('Reaper', ['Scythe', 'cr'], ['Last Rites', 'hd'], DN('Soul Feast', 'Party heals 0.4% of its health a second, +5% damage for your hero', [['hregen', 0.004], ['dps', 0.05]])),
       AB('wither', 'Wither', 30, 8, 'Heals the party for 10%, then the foe takes 20% more damage for 8s.', { vuln: 0.2, heal: 0.1 })],
      [DP('Ledger', ['Old Debts', 'go'], ['Heirloom', 'lo'], DN('Lich', 'Hero health +30%, party healing -15%', [['hp', 0.3], ['pheal', -0.15]])),
       DP('Undying', ['Chill Blood', 'rg'], ['Grave Ward', 'gd'], DN('Death Ward', '+6% party health, party takes 3% less damage', [['php', 0.06], ['guard', 0.03]])),
       AB('shroud', 'Shroud', 40, 8, 'Heals the party for 10%, then the party takes 25% less damage for 8s.', { shield: 0.25, heal: 0.1 })],
    ], bridges: [['Dread', 'sk'], ['Gloom', 'hd'], ['Tomb Gold', 'lo']] },
    paladin: { br: [
      [DP('Sunrise', ['Morning Prayer', 'pl'], ['Warm Light', 'rg'], DN('Blinding Dawn', 'Healing from your hero +30%, hero damage -25%', [['heal', 0.3], ['dps', -0.25]])),
       DP('Beacon', ['Lighthouse', 'ln'], ['Guiding Star', 'he'], DN('Beacon of Hope', '+8% healing from your hero, party heals 0.3% of its health a second', [['heal', 0.08], ['hregen', 0.003]])),
       AB('beacon', 'Dawn Beacon', 40, 0, 'Heals the party for 35%.', { heal: 0.35 })],
      [DP('Bulwark', ['Tower Shield', 'ar'], ['Steadfast', 'hh'], DN('Sacred Oath', 'Oath of Dawn heals 50% more, hero damage -20%', [['power', 0.5], ['dps', -0.2]])),
       DP('Templar', ['Vigil', 'gd'], ['Sanctified', 'rg'], DN('Divine Shield', 'Party takes 4% less damage, +10% health for your hero', [['guard', 0.04], ['hp', 0.1]])),
       AB('layhands', 'Lay on Hands', 45, 0, 'Heals the party for 40%.', { heal: 0.4 })],
      [DP('Zealot', ['Fervor', 'hd'], ['Smite', 'cr'], DN('Holy Wrath', 'Hero damage +35%, Oath of Dawn heals 30% less', [['dps', 0.35], ['power', -0.3]])),
       DP('Herald', ['March', 'pd'], ['Hymn of War', 'cd'], DN('Crusader’s Banner', '+6% party damage, +3% party health', [['pdps', 0.06], ['php', 0.03]])),
       AB('hammer', 'Hammer of Light', 25, 0, 'Strikes for 12 seconds of damage at once.', { burst: 12 })],
    ], bridges: [['Devotion', 'pl'], ['Conviction', 'gd'], ['Valor', 'hd']] },
    ranger: { br: [
      [DP('Marksman', ['Long Sight', 'cr'], ['Broadheads', 'hd'], DN('One Clean Shot', 'Hero damage +40%, hero health -25%', [['dps', 0.4], ['hp', -0.25]])),
       DP('Skirmisher', ['Sidestep', 'dg'], ['Loose Fast', 'cd'], DN('Never Still', '+3% dodge chance, +6% damage for your hero', [['dodge', 0.03], ['dps', 0.06]])),
       AB('arrowrain', 'Rain of Arrows', 30, 0, 'Strikes for 18 seconds of damage at once.', { burst: 18 })],
      [DP('Warden', ['Thorn Fence', 'gd'], ['Hidden Camp', 'ar'], DN('Hold Fire', 'Party takes 20% less damage, hero damage -25%', [['guard', 0.2], ['dps', -0.25]])),
       DP('Herbwise', ['Field Dressing', 'rg'], ['Trail Rations', 'ph'], DN('Living off the Land', 'Party heals 0.4% of its health a second, +4% party health', [['hregen', 0.004], ['php', 0.04]])),
       AB('caltrops', 'Caltrops', 32, 8, 'Strikes for 6 seconds of damage, then the party takes 20% less damage for 8s.', { burst: 6, shield: 0.2 })],
      [DP('Treasure Hunter', ['Sharp Eyes', 'lo'], ['Old Maps', 'go'], DN('Far Afield', 'Gold +15%, gear drop chance +4%, party health -10%', [['gold', 0.15], ['loot', 0.04], ['php', -0.1]])),
       DP('Pack Leader', ['Whistle', 'pd'], ['Night Lantern', 'ln'], DN('Run Together', '+5% party damage, +2s lantern time on guardians', [['pdps', 0.05], ['lantern', 2]])),
       AB('exposed', 'Call the Shot', 32, 8, 'The foe takes 25% more damage for 8s.', { vuln: 0.25 })],
    ], bridges: [['Fletcher', 'hd'], ['Lookout', 'gd'], ['Wayfinding', 'lo']] },
    bard: { br: [
      [DP('Showman', ['Flourish', 'hd'], ['High Note', 'cr'], DN('Solo Act', 'Hero damage +50%, party damage -5%', [['dps', 0.5], ['pdps', -0.05]])),
       DP('War Drums', ['Marching Beat', 'pd'], ['Battle Rhythm', 'cd'], DN('Drumline', '+6% party damage, +3% party health', [['pdps', 0.06], ['php', 0.03]])),
       AB('finale', 'Grand Finale', 40, 6, 'Strikes for 10 seconds of damage, then the party deals 15% more damage for 6s.', { burst: 10, rally: 0.15 })],
      [DP('Hearthsong', ['Warm Voice', 'pl'], ['Soft Strings', 'rg'], DN('Gentle Soul', 'Party health +15%, hero damage -30%', [['php', 0.15], ['dps', -0.3]])),
       DP('Refrain', ['Second Verse', 'du'], ['Humming', 'rg'], DN('Round of Voices', 'Crescendo lasts 15% longer, party heals 0.3% of its health a second', [['dur', 0.15], ['hregen', 0.003]])),
       AB('ballad', 'Ballad of Home', 42, 0, 'Heals the party for 38%.', { heal: 0.38 })],
      [DP('Satirist', ['Heckle', 'gd'], ['Mockery', 'ar'], DN('Last Laugh', 'Party takes 20% less damage, gold -20%', [['guard', 0.2], ['gold', -0.2]])),
       DP('Storyteller', ['Tall Tales', 'go'], ['Loose Lips', 'lo'], DN('Living Legend', '+6% gold, abilities recharge 8% faster', [['gold', 0.06], ['cd', 0.08]])),
       AB('lampoon', 'Lampoon', 36, 8, 'The foe is flustered: the party takes 35% less damage for 8s.', { shield: 0.35 })],
    ], bridges: [['Harmony', 'pl'], ['Quick Wit', 'cd'], ['Curtain Call', 'ph']] },
  };
  // Flat node list per class, with ids like 'mage.0.a1' (branch 0, path A, node 1) and 'mage.x.2' (third bridge).
  const DEEP = {}, DEEP_BY_CLS = {};
  const dSmall = (c, id, n, key, req, extra) => { const [k, v, d] = DS[key]; return Object.assign({ id, n, k, v, r: 1, d, cls: c, t: 's', cost: DEEP_COST.s, req, deep: 1 }, extra || {}); };
  for (const c in DEEP_TREES) {
    const T = DEEP_TREES[c], list = DEEP_BY_CLS[c] = [];
    const put = o => { DEEP[o.id] = o; list.push(o); return o.id; };
    T.br.forEach(([A, B, ab], bi) => {
      const gate = c + '.' + bi + '.2';
      let p = put(dSmall(c, c + '.' + bi + '.a0', A.s[0][0], A.s[0][1], [gate], { branch: bi, path: 'a', pn: A.n }));
      p = put(dSmall(c, c + '.' + bi + '.a1', A.s[1][0], A.s[1][1], [p], { branch: bi, path: 'a', pn: A.n }));
      put({ id: c + '.' + bi + '.a2', n: A.x.n, d: A.x.d, fx: A.x.fx, r: 1, cls: c, t: 'k', cost: DEEP_COST.k, req: [p], deep: 1, branch: bi, path: 'a', pn: A.n });
      p = put(dSmall(c, c + '.' + bi + '.b0', B.s[0][0], B.s[0][1], [gate], { branch: bi, path: 'b', pn: B.n }));
      p = put({ id: c + '.' + bi + '.b1', n: B.x.n, d: B.x.d, fx: B.x.fx, r: 1, cls: c, t: 'n', cost: DEEP_COST.n, req: [p], deep: 1, branch: bi, path: 'b', pn: B.n });
      p = put(dSmall(c, c + '.' + bi + '.b2', B.s[1][0], B.s[1][1], [p], { branch: bi, path: 'b', pn: B.n }));
      put({ id: c + '.' + bi + '.b3', n: ab.name, d: 'New ability: ' + ab.desc, ab, k: 'abil', r: 1, cls: c, t: 'a', cost: DEEP_COST.a, req: [p], deep: 1, branch: bi, path: 'b', pn: B.n });
    });
    T.bridges.forEach(([n, key], i) => put(dSmall(c, c + '.x.' + i, n, key, [c + '.' + i + '.0', c + '.' + ((i + 1) % 3) + '.0'], { branch: -1, bridge: [i, (i + 1) % 3] })));
  }
  // ---------- v174 the Skill Web (John, 9 Dec 2026: "the full tree sort of like path of exile... so they can forge
  // their own path"; picked "One shared web, class start points") ----------
  // One web for every class. Each class starts at its own point near the middle; three spokes run outward through that
  // class's old skills (each old rank is now its own node), its old capstone and ability, then fork into the v173 paths
  // (keystones and new abilities). Crossroads between neighbouring classes and a ring round the Hearth link everything,
  // so any hero can walk into another class's ground. Every node costs 1 Kindling and needs a learned neighbour (your
  // own start counts as learned). Effects that only make sense for one class (its ability's power, length, skeletons,
  // revives) work only for that class. Keystones still need an Ascended hero. Old trees are refunded on load (s.webV).
  const WEB = {}, WEB_LIST = [], WEB_EDGES = [], WEB_ADJ = {};
  const ONLY_KEYS = { power: 1, dur: 1, minion: 1, revive: 1 };
  // The first six classes share the inner ring. Classes added later (v199) start on the far side of a crossroads instead, so no
  // node a player already holds ever moved, changed price or lost a link. WEB_OUT: the class whose crossroads leads there.
  const WEB_ANG = { tank: 0, healer: 60, rogue: 120, mage: 180, necro: 240, paladin: 300, ranger: 90, bard: 270 };
  const WEB_OUT = { ranger: 'healer', bard: 'necro' };
  (function buildWeb() {
    const rad = d => (d - 90) * Math.PI / 180, at = (r, d) => [Math.round(Math.cos(rad(d)) * r), Math.round(Math.sin(rad(d)) * r)];
    const put = o => { o.r = 1; o.web = 1; WEB[o.id] = o; WEB_LIST.push(o); WEB_ADJ[o.id] = WEB_ADJ[o.id] || []; return o.id; };
    const link = (a, b) => { WEB_EDGES.push([a, b]); WEB_ADJ[a].push(b); WEB_ADJ[b].push(a); };
    const small = (key, n) => { const [k, v, d] = DS[key]; return { n, k, v, d, t: 's' }; };
    const hub = put(Object.assign({ id: 'w.hub', x: 0, y: 0 }, small('pd', 'The Hearth')));
    const RING = [['Ember Ring', 'pd'], ['Kindred Ring', 'ph'], ['Coin Ring', 'go'], ['Spark Ring', 'cr'], ['Warding Ring', 'gd'], ['Lamp Ring', 'ln']];
    const ringId = c => 'w.ring.' + c;
    const CORE = HERO_CLASSES.filter(c => !WEB_OUT[c]);
    for (const c of CORE) { const [x, y] = at(95, WEB_ANG[c]), [n, key] = RING[CORE.indexOf(c)]; put(Object.assign({ id: ringId(c), x, y }, small(key, n))); link(hub, ringId(c)); }
    CORE.forEach((c, i) => link(ringId(c), ringId(CORE[(i + 1) % 6])));
    for (const c of HERO_CLASSES) {
      const a0 = WEB_ANG[c], T = SKILL_TREES[c], D = DEEP_TREES[c], st = 'w.' + c + '.s';
      const out = !!WEB_OUT[c], R = out ? { st: 650, base: 700, da: 12, x: 790, xa: 6 } : { st: 170, base: 215, da: 18, x: 300, xa: 9 }; // outer classes: same shape, farther out
      { const [x, y] = at(R.st, a0); put({ id: st, x, y, t: 'start', cls: c, n: CLASSES[c].name + ' start', d: 'Where a ' + CLASSES[c].name + ' begins. Free for ' + CLASSES[c].name + ' heroes.', fx: [['php', 0.03]] }); if (!out) link(st, ringId(c)); }
      const caps = [];
      T.forEach((br, b) => {
        const da = a0 + (b - 1) * R.da; let prev = st, i = 0;
        const step = o => { const [x, y] = at(R.base + i * 38, da); o.x = x; o.y = y; o.cls = c; o.branch = b; o.bn = br.b; const id = put(o); link(prev, id); prev = id; i++; return id; };
        for (const rk of [0, 1]) { const k = br.s[rk]; ['I', 'II', 'III'].forEach((r, j) => step({ id: 'w.' + c + '.' + b + '.' + (rk * 3 + j), n: k.n + ' ' + r, k: k.k, v: k.v, d: k.d, t: 's' })); }
        const cap = br.s[2]; caps[b] = step({ id: 'w.' + c + '.' + b + '.6', n: cap.n, k: cap.k, v: cap.v, d: cap.d, t: 'n' });
        const ab = br.s[3]; step({ id: 'w.' + c + '.' + b + '.7', n: ab.n, d: ab.d, ab: ab.ab, k: 'abil', t: 'a' });
        // v173 paths fork off the capstone, one each side
        const [A, B, nab] = D.br[b], base = R.base + 6 * 38;
        let p = caps[b], r0 = base;
        const fork = (o, j, side) => { const [x, y] = at(r0 + 42 * (j + 1), da + side * (4 + j * 1) * (out ? 0.6 : 1)); Object.assign(o, { x, y, cls: c, branch: b }); const id = put(o); link(p, id); p = id; return id; };
        A.s.forEach(([n, key], j) => fork(Object.assign({ id: 'w.' + c + '.' + b + '.a' + j, pn: A.n }, small(key, n)), j, -1));
        fork({ id: 'w.' + c + '.' + b + '.a2', pn: A.n, n: A.x.n, d: A.x.d, fx: A.x.fx, t: 'k' }, 2, -1);
        p = caps[b];
        fork(Object.assign({ id: 'w.' + c + '.' + b + '.b0', pn: B.n }, small(B.s[0][1], B.s[0][0])), 0, 1);
        fork({ id: 'w.' + c + '.' + b + '.b1', pn: B.n, n: B.x.n, d: B.x.d, fx: B.x.fx, t: 'n' }, 1, 1);
        fork(Object.assign({ id: 'w.' + c + '.' + b + '.b2', pn: B.n }, small(B.s[1][1], B.s[1][0])), 2, 1);
        fork({ id: 'w.' + c + '.' + b + '.b3', pn: B.n, n: nab.name, d: 'New ability: ' + nab.desc, ab: nab, k: 'abil', t: 'a' }, 3, 1);
      });
      // the class's own bridges: spoke 0-1 and 1-2 (third skill of each), the third heads for the crossroads
      D.bridges.slice(0, 2).forEach(([n, key], i) => { const [x, y] = at(R.x, a0 + (i ? R.xa : -R.xa)); const id = put(Object.assign({ id: 'w.' + c + '.x.' + i, x, y, cls: c }, small(key, n))); link(id, 'w.' + c + '.' + i + '.2'); link(id, 'w.' + c + '.' + (i + 1) + '.2'); });
    }
    // crossroads between neighbours: from class c's right spoke to the next class's left spoke, with c's third bridge
    const CROSS = [['Traveller’s Rest', 'rg', 'Wayside Shrine', 'lo'], ['Merchant Road', 'go', 'Old Battlefield', 'hd'], ['Thieves’ Alley', 'cr', 'Quiet Chapel', 'he'],
      ['Arcane Fork', 'cd', 'Bone Market', 'pd'], ['Grave Hollow', 'ph', 'Dawn Road', 'gd'], ['Sun Gate', 'pl', 'Iron March', 'hh']];
    CORE.forEach((c, i) => {
      const nx = CORE[(i + 1) % 6], am = WEB_ANG[c] + 30, [n1, k1, n2, k2] = CROSS[i], [bn, bk] = DEEP_TREES[c].bridges[2];
      const p1 = at(330, am), p2 = at(410, am), p3 = at(490, am);
      const a = put(Object.assign({ id: 'w.cr.' + c + '.0', x: p1[0], y: p1[1] }, small(bk, bn)));
      const b = put(Object.assign({ id: 'w.cr.' + c + '.1', x: p2[0], y: p2[1] }, small(k1, n1)));
      const d = put(Object.assign({ id: 'w.cr.' + c + '.2', x: p3[0], y: p3[1] }, small(k2, n2)));
      link(a, b); link(b, d); link('w.' + c + '.2.2', a); link('w.' + nx + '.0.2', a);
    });
    // an outer class hangs off the end of its crossroads, through its third bridge
    for (const c in WEB_OUT) { const [x, y] = at(570, WEB_ANG[c]), [bn, bk] = DEEP_TREES[c].bridges[2], g = put(Object.assign({ id: 'w.cr.' + c + '.0', x, y }, small(bk, bn))); link('w.cr.' + WEB_OUT[c] + '.2', g); link(g, 'w.' + c + '.s'); }
    for (const k of WEB_LIST) {
      if (ONLY_KEYS[k.k] && k.cls) k.only = k.cls;
      // Same price as the old trees, so an old tree re-placed on the web costs exactly what it did (1 / 2 per rank,
      // capstone 3, ability 4, deep nodes as v173). Linking nodes and other classes' starts cost 1; your own start is yours already.
      const m = /^w\.[a-z]+\.\d\.(\d|[ab]\d)$/.exec(k.id), t = m && m[1];
      k.cost = !t ? 1 : /^\d$/.test(t) ? [1, 1, 1, 2, 2, 2, 3, 4][+t] : DEEP_COST[k.t] || 1;
    }
  })();
  const WEB_START = c => 'w.' + c + '.s';
  const SKILL_FULL = WEB_LIST.reduce((a, k) => a + (k.t === 'start' ? 0 : k.cost), 0);
  const SPEC_SLOTS = 3;
  const skillById = id => WEB[id] || legacySkill(id);
  // Old (v173 and before) per-class tree ids, kept only to re-place old saves on the web.
  const legacySkill = id => { if (DEEP[id]) return DEEP[id]; const [c, b, t] = (id || '').split('.'); const br = SKILL_TREES[c] && SKILL_TREES[c][+b]; return br && br.s[+t]; };
  const heroCls = s => { const h = s.hero && memberById('you'); return h ? h.cls : null; };
  const skillCost = k => k.cost != null ? k.cost : k.tier + 1;
  function skillText(k, rank) {
    const v = k.v * Math.max(1, rank);
    return k.d.replace('{v}', k.k === 'lantern' ? v : Math.round(v * 1000) / 10 + '%');
  }
  // ---------- Grand War auras ----------
  // A verified Grand War commander's hero carries an aura for their class. Its strength follows their war rank
  // (0 Recruit .. 6, the top of the alliance ladder), and war honors add to it. Earned in the war, never bought.
  const AURA_TIER = [0.02, 0.03, 0.04, 0.05, 0.06, 0.08, 0.10];
  const AURAS = {
    tank:   { name: 'Bulwark Aura',  fx: [['guard', 0.5, 'less damage taken by the party'], ['php', 1, 'party health']] },
    healer: { name: 'Mending Aura',  fx: [['pheal', 1.5, 'party healing'], ['php', 0.5, 'party health']] },
    rogue:  { name: 'Shadow Aura',   fx: [['gold', 1.5, 'gold'], ['crit', 0.25, 'critical strike chance']] },
    mage:   { name: 'Ember Aura',    fx: [['pdps', 1, 'party damage'], ['crit', 0.25, 'critical strike chance']] },
    necro:  { name: 'Grave Aura',    fx: [['pdps', 0.75, 'party damage'], ['loot', 1, 'gear drop chance']] },
    paladin: { name: 'Dawn Aura',    fx: [['guard', 0.25, 'less damage taken by the party'], ['pheal', 1, 'party healing']] },
    ranger: { name: 'Hunter’s Aura', fx: [['crit', 0.25, 'critical strike chance'], ['loot', 1.25, 'gear drop chance']] },
    bard:   { name: 'Rousing Aura',  fx: [['pdps', 0.75, 'party damage'], ['pheal', 0.75, 'party healing']] },
  };
  const HONOR_FX = [
    ['Grand Marshal', 'Marshal’s Banner', 'pdps', 0.05, 'party damage'],
    ['Alliance Champion', 'Champion’s Mantle', 'php', 0.05, 'party health'],
    ['Nexus Holder', 'Nexus Tithe', 'gold', 0.10, 'gold'],
  ];
  // s.war: { lv, h: [honor names] } for a verified commander, otherwise absent.
  function warAura(s) {
    const w = s.war, c = heroCls(s);
    if (!w || !c || !AURAS[c]) return null;
    const lv = Math.max(0, Math.min(6, w.lv | 0)), h = Array.isArray(w.h) ? w.h.map(String) : [];
    const vets = h.filter(x => /Season/.test(x)).length, base = AURA_TIER[lv] * (1 + 0.25 * Math.min(4, vets));
    const fx = {}, lines = [];
    for (const [k, m, d] of AURAS[c].fx) { fx[k] = (fx[k] || 0) + base * m; lines.push(fmtPct(base * m) + ' ' + d); }
    for (const [hn, name, k, v, d] of HONOR_FX) if (h.includes(hn)) { fx[k] = (fx[k] || 0) + v; lines.push(name + ': ' + fmtPct(v) + ' ' + d); }
    if (vets) lines.push('Veteran of ' + vets + (vets === 1 ? ' season' : ' seasons') + ': aura ' + fmtPct(0.25 * Math.min(4, vets)) + ' stronger');
    return { name: AURAS[c].name, cls: c, lv, fx, lines };
  }
  const fmtPct = v => '+' + (Math.round(v * 1000) / 10) + '%';
  function auraVal(s, key) { const a = warAura(s); return a && a.fx[key] || 0; }
  // Character sheet: your hero earns XP from every fight and levels up. Each level gives a stat point
  // (two every fifth level). Stats start at 10 like a tabletop character; each point above 10 adds a small
  // party bonus, and the two stats your class favours count half again. Luck touches everything a little.
  const STATS = [
    { id: 'str', name: 'Strength',     short: 'STR', desc: 'party damage',                fx: { pdps: 0.006 } },
    { id: 'dex', name: 'Dexterity',    short: 'DEX', desc: 'critical hits and dodging',   fx: { crit: 0.001, dodge: 0.001 } },
    { id: 'con', name: 'Constitution', short: 'CON', desc: 'party health',                fx: { php: 0.008 } },
    { id: 'int', name: 'Intelligence', short: 'INT', desc: 'ability power and damage',    fx: { power: 0.01, pdps: 0.002 } },
    { id: 'wis', name: 'Wisdom',       short: 'WIS', desc: 'healing and ability cooldowns', fx: { pheal: 0.008, cd: 0.003 } },
    { id: 'cha', name: 'Charisma',     short: 'CHA', desc: 'gold from every fight and lower hire wages', fx: { gold: 0.008 } },
    { id: 'lck', name: 'Luck',         short: 'LCK', desc: 'a little of everything: loot, Forge recipes, chests, crits, gold, Sigils, ambush spoils and rare fish', fx: { loot: 0.005, recipe: 0.005, chest: 0.0002, crit: 0.0005, gold: 0.003, sig: 0.000002, spoils: 0.01, fish: 0.003 } },
  ];
  const STAT_CLASS = { tank: ['str', 'con'], healer: ['wis', 'cha'], rogue: ['dex', 'lck'], mage: ['int', 'wis'], necro: ['int', 'con'], paladin: ['str', 'wis'], ranger: ['dex', 'str'], bard: ['cha', 'int'] };
  const STAT_BASE = 10, STAT_AFFINITY = 1.5, STAT_MAX = 99;
  // Hero XP (pacing v2, John 2026-11-23): steeper, so hero level paces the unlock ladder over weeks, not hours.
  // v3 fit: a steady player reaches level 10 in about 2 hours of play, 15 in about 6, 20 in about 11 and 40 in about 40.
  // Pacing v3 (John, 24 Nov 2026: "the leveling has to be a bit faster"): flatter curve, about 2x faster by level 10
  // and 4-7x faster from level 20 on, and every unlock below comes sooner, so all of the game opens in the first day.
  const XP_A = 160, XP_POW = 1.9;
  const xpNeed = lv => Math.round(XP_A * Math.pow(lv, XP_POW) * Math.pow(Math.min(1, lv / 10), 1.5) + 40);
  const xpNeedOld = lv => Math.round(12 * lv * lv + 20);
  function heroLevel(s) {
    // Heroes from before the character sheet start with XP for half their past fights.
    if (s.hxp == null && s.hero) s.hxp = Math.floor(((s.stats && s.stats.kills) || 0) * (1 + (s.maxFloorEver || 1) / 25) * 0.5);
    let lv = 1, x = s.hxp || 0;
    while (x >= xpNeed(lv)) { x -= xpNeed(lv); lv++; }
    return { lv, xp: x, need: xpNeed(lv) };
  }
  const pointsFor = lv => (lv - 1) + Math.floor(lv / 5);
  const statSpent = s => Object.values(s.attr || {}).reduce((a, b) => a + b, 0);
  const heroPoints = s => pointsFor(heroLevel(s).lv) - statSpent(s);
  const statScore = (s, id) => STAT_BASE + ((s.attr || {})[id] || 0);
  function addStat(s, id, n) {
    n = n || 1;
    if (!STATS.some(x => x.id === id) || heroPoints(s) < n || statScore(s, id) + n > STAT_MAX) return false;
    s.attr = s.attr || {}; s.attr[id] = (s.attr[id] || 0) + n; return true;
  }
  const RESPEC_COST = 50; // Sigils, paid on the server before the client calls resetStats
  function resetStats(s) { s.attr = {}; return true; }

  // ---------- Pacing: hero-level unlocks, region gates, campfire roster, region mastery (John, 2026-11-23) ----------
  // Features open by hero level, which carries over through rekindles, so each one is a goal to build toward.
  const UNLOCKS = [
    { id: 'gear',     lv: 2,  name: 'Gear',              icon: 'bag',    desc: 'Equip the weapons and armor monsters drop.' },
    { id: 'camp',     lv: 3,  name: 'The Campfire',      icon: 'flame',  desc: 'Rest companions at camp, swap your party and train who stays behind.' },
    { id: 'delve',    lv: 4,  name: 'The Daily Delve',   icon: 'lantern', desc: 'One short run a day with a borrowed hero, the same for every player. Find it in Town.' },
    { id: 'map',      lv: 5,  name: 'Map travel',        icon: 'map',    desc: 'Travel back to any floor you have reached from the Map of the Deep.' },
    { id: 'buy',      lv: 5,  name: 'Market: buying',    icon: 'coin',   desc: 'Buy gear other players have listed.' },
    { id: 'jobs',     lv: 6, name: 'Camp jobs',         icon: 'hammer', desc: 'Put resting companions to work. One job to start, then more at hero levels 10, 15, 20, 25 and 30.' },
    { id: 'guild',    lv: 8, name: 'Players Guild',     icon: 'crown',  desc: 'Recruit other players\u2019 heroes into your party.' },
    { id: 'siege',    lv: 6, name: 'Siege of the Hold', icon: 'shield', desc: 'Defend a gate of the town on the last full weekend of each month.' },
    { id: 'ring',     lv: 6, name: 'The Ember Ring',    icon: 'duel',   desc: 'Outfit a team and fight other players and NPCs.' },
    { id: 'sell',     lv: 12, name: 'Market: selling',   icon: 'coin',   desc: 'Sell and send gear, and trade on the Sigil exchange.' },
    { id: 'rekindle', lv: 15, name: 'Rekindling',        icon: 'star',   desc: 'Start a new descent from floor ' + REKINDLE_FLOOR + ' or deeper for Embers and Kindling.' },
    { id: 'boss',     lv: 12, name: 'World boss',        icon: 'skull',  desc: 'Join the weekend assaults on the shared world boss.' },
    { id: 'exp',      lv: 10, name: 'Expeditions',       icon: 'map',    desc: 'Send resting companions out on jobs from the Expedition Board at the Guild Hall.' },
    { id: 'jset',     lv: 18, name: 'Job sets',          icon: 'hammer', desc: 'Guardians and chests start dropping job set pieces.' },
  ];
  const JOB_SLOT_LV = [6, 10, 15, 20, 25, 30];
  // Region trials (John, 2026-11-24, replacing hero-level region gates): to go past a region's guardian into the
  // next region, beat that guardian and defeat TRIAL_ELITES alliance elites in the region. Act One has 15 regions.
  const REGIONS = 40, TRIAL_ELITES = 10; // 15 in Act One, 40 to the end of Act Four
  const ROSTER_BASE = 4, ROSTER_LV = [10, 20, 30], ROSTER_BUY_MAX = 3, ROSTER_COST = 300;
  const ROSTER_ITEMS = ['r.a', 'r.b', 'r.c'];  // one-time Sigil purchases on the wardrobe route
  const heroLv = s => s.hero ? heroLevel(s).lv : 1;
  const unlockOf = id => UNLOCKS.find(u => u.id === id);
  // Hardcore heroes skip the Ember Ring and the world boss at launch (John 27 Nov 2026, plan question 5).
  const HC_OFF = []; // v143 (John, 27 Nov 2026): Hardcore gets everything Normal has, the Ember Ring and world bosses too
  function canUse(s, id) { if (s && s.hc && HC_OFF.includes(id)) return false; const u = unlockOf(id); return !u || !!(s.grand && s.grand[id]) || heroLv(s) >= u.lv; }
  const nextUnlock = s => UNLOCKS.find(u => !canUse(s, u.id) && !(s.hc && HC_OFF.includes(u.id))) || null;
  function newUnlocks(s, before, after) { return UNLOCKS.filter(u => u.lv > before && u.lv <= after && !(s.grand && s.grand[u.id]) && !(s.hc && HC_OFF.includes(u.id))); }
  function jobSlots(s) { const lv = heroLv(s), n = Math.max((s.grand && s.grand.jslots) || 0, JOB_SLOT_LV.filter(x => lv >= x).length); return n ? Math.min(JOBS.length, n + (holdOn(s, 'barracks') >= 3 ? 1 : 0)) : 0; }
  const regionNo = f => Math.min(REGIONS - 1, Math.floor((Math.max(1, f) - 1) / 10));
  function trialOf(s, r) { const g = !!(((s.mast || {})[r] || 0) & 1), e = Math.min(TRIAL_ELITES, (s.mastE || {})[r] || 0); return { guardian: g, elites: e, done: g && e >= TRIAL_ELITES }; }
  // 0 when floor f is open; otherwise the number (1-based) of the region whose trial still has to be finished.
  // Floors you have already reached stay open.
  function regionNeed(s, f) { if (f <= (s.maxFloorEver || 1)) return 0; const r = regionNo(f); if (r < 1 || f > REGIONS * 10) return 0; return trialOf(s, r - 1).done ? 0 : r; }
  const companions = s => s.unlocked.filter(id => id !== 'you' && !shortHire(s, id));
  // Spots at the fire (resting companions). The four party seats beside your hero never count against it
  // (John, 2026-11-24), so the companions you can keep = party seats + fire spots.
  const PARTY_SEATS = PARTY_SIZE - 1;
  function fireCap(s) { const lv = heroLv(s); return ROSTER_BASE + ROSTER_LV.filter(x => lv >= x).length + Math.min(ROSTER_BUY_MAX, s.rosterUps || 0) + [0, 2, 4, 4, 6, 6][holdOn(s, 'barracks')]; }
  const rosterCap = s => PARTY_SEATS + fireCap(s);
  // Story recruits wait here when the campfire is full: keep them by dismissing someone for good, or turn them away.
  function dismissCompanion(s, id) {
    if (!id || id === 'you' || !s.unlocked.includes(id)) return false;
    s.unlocked = s.unlocked.filter(x => x !== id);
    s.party = s.party.map(x => x === id ? null : x);
    if (s.jobs) for (const k in s.jobs) if (s.jobs[k] === id) delete s.jobs[k];
    if (s.autoTrain) delete s.autoTrain[id];
    delete s.gear[id]; delete s.hp[id]; delete s.down[id]; delete s.levels[id];
    s.gone = s.gone || {}; s.gone[id] = Date.now();
    return true;
  }
  function acceptRecruit(s, dismissId) {
    const id = s.pendingJoin; if (!id) return false;
    if (companions(s).length >= rosterCap(s) && !dismissCompanion(s, dismissId)) return false;
    s.pendingJoin = null; return recruit(s, id);
  }
  function declineRecruit(s) { const id = s.pendingJoin; if (!id) return false; s.gone = s.gone || {}; s.gone[id] = Date.now(); s.pendingJoin = null; return true; }
  // ---------- NPC Guild (John, 2026-11-24) ----------
  // Companions beyond the five who find you on the stair are hired at the Guild Hall. Each has a rarity: rarer ones
  // fight harder and work camp jobs better, cost more to hire and draw a bigger hourly wage. Hire costs follow your
  // gold income (minutes of it), so they stay meaningful at any depth. Legendaries are the lore companions.
  // Wages come out of gold every second, offline too; when the gold runs out the priciest hire walks off to the
  // Hall bench (gear stays in your bag) and can be hired back for half price within 3 days.
  const NPC_RAR = [
    { id: 'common',    name: 'Common',    pow: 0.5, cm: 1,    g: [1.8, 2.5],  job: 0,    hireMin: 10,  wage: 0.02, dust: 0,   dustAlt: 0,   lvF: 0.6,  w: 40, color: '#d8cfb8' },
    { id: 'uncommon',  name: 'Uncommon',  pow: 0.7, cm: 1,    g: [1.9, 2.75], job: 0.1,  hireMin: 30,  wage: 0.04, dust: 0,   dustAlt: 0,   lvF: 0.75, w: 30, color: '#8fcf6a' },
    { id: 'rare',      name: 'Rare',      pow: 1.0, cm: 1,    g: [2, 3],      job: 0.25, hireMin: 90,  wage: 0.07, dust: 0,   dustAlt: 120, lvF: 0.9,  w: 18, color: '#6cc4e8' },
    { id: 'epic',      name: 'Epic',      pow: 200, cm: 11.5, g: [2, 3],      job: 0.5,  hireMin: 240, wage: 0.11, dust: 150, dustAlt: 0,   lvF: 1,    w: 9,  color: '#c78bff' },
    { id: 'legendary', name: 'Legendary', pow: 0,   cm: 1,    g: [2, 3],      job: 0,    hireMin: 720, wage: 0.18, dust: 600, dustAlt: 0,   lvF: 1,    w: 3,  color: '#ff8a3d' },
  ];
  const npcRar = id => NPC_RAR.find(r => r.id === id) || NPC_RAR[0];
  // v166 rarity ladder (John, 6 Dec 2026: "for heros we should have common, uncommon, rare, legendary and epic. each with
  // its own power ratings, growth, abilities and cost"; Kyvia, Discord: Legendary hires out-scale your own hero ~5.5x).
  // Each hire rarity has its own power (pow, on top of TIER 0), training cost (cm x TIER 0 cost) and milestone growth (g:
  // x per milestone below / from power level 200). For the same gold: Common 0.75x, Uncommon 0.85x, Rare 1x, Epic ~5x
  // (was 1.2x), Legendary 13-22x (unchanged). Epic levels are rebased once at equal gold (eqLv) so no one loses power.
  // Your own hero starts Rare and can Ascend (ASCEND) to Epic, then Legendary: same gold-equal rebase of its power level.
  const eqLv = (L, from, to) => { const r = COST_GROWTH; if (!(L > 0) || from === to) return L || 0; return Math.max(1, Math.floor(Math.log((Math.pow(r, L) - 1) * from / to + 1) / Math.log(r))); };
  const HERO_T = { rare: { st: 1, cm: 1 }, epic: { st: 200, cm: 11.5 }, legendary: { st: 2.6e4 * 0.7, cm: 132 } };
  const ASCEND = [{ from: 'rare', to: 'epic', floor: 100, embers: 200 }, { from: 'epic', to: 'legendary', floor: 200, embers: 800 }];
  const heroRar = s => (s && HERO_T[s.heroRar]) ? s.heroRar : 'rare';
  const ascendNext = s => ASCEND.find(a => a.from === heroRar(s)) || null;
  // Why the next Ascension is not open yet ('' when it is), or null when your hero is already Legendary.
  function ascendWhy(s) {
    const a = ascendNext(s); if (!a) return null;
    if ((s.maxFloorEver || 0) < a.floor) return 'Beat floor ' + a.floor + ' first';
    if (emberLeft(s) < a.embers) return 'Needs ' + a.embers + ' Embers to spend (you have ' + emberLeft(s) + ')';
    return '';
  }
  function ascend(s) {
    const a = ascendNext(s); if (!a || ascendWhy(s) !== '' || !spendEmbers(s, a.embers)) return false;
    const L = s.levels.you || 1; s.levels.you = eqLv(L, HERO_T[a.from].cm, HERO_T[a.to].cm); s.heroRar = a.to;
    s.stats.ascends = (s.stats.ascends || 0) + 1; qEv(s, 'ascend'); return true;
  }
  const LORE_LEGENDS = ['ashe', 'oracle', 'varga', 'brann', 'hollow'];
  // ---------- unique Legendaries (John, 26 Nov 2026) ----------
  // Eight one-of-a-kind Legendary companions, each with a small extra while they work their own camp post (Thistle:
  // any post). They are hired like the lore Legendaries (Legendary wage) but join in four ways:
  //   guild:  a UNIQ_GUILD chance each Guild Hall rotation that one of them is on offer, for UNIQ_OFFER_MS (paid hire)
  //   quest:  a three-step side quest chain that opens at a floor; finishing it brings them for free
  //   adv:    the first time you beat the guardian on their floor, they join for free
  //   rescue: Thistle is caged by a monster (thistleFoe). Win and he joins free; let it get away and he waits at the Hall.
  // A unique you lose (sent away, walked off) can come back through the Guild Hall roll.
  // Sim (26 Nov 2026, bot on PR #60 economy, 36 h): Drill that also trained job workers raised gold 37-75% (job output
  // grows with power level), so Drill only trains idle companions; then gold and pace stayed within the sim's noise.
  const UNIQ = {
    greaves: { how: 'guild', floor: 60, job: 'quarter', perk: 'Drill', text: 'Up to 3 idle companions at the Campfire each gain 1 power level an hour, never past half your strongest fighter’s power level. Works while you are away.' },
    alder:   { how: 'guild', floor: 40, job: 'herb', perk: 'Field surgeon', text: 'Fallen companions get back up 10% sooner.' },
    pell:    { how: 'quest', floor: 60, job: 'forage', perk: 'Sticky fingers', text: 'Locked chests give 25% more Dust.' },
    ilse:    { how: 'quest', floor: 90, job: 'smith', perk: 'Seal-wards', text: 'The party deals 5% more damage to guardians.' },
    grimsby: { how: 'adv', floor: 100, job: 'lamp', perk: 'Last light', text: 'Once each guardian fight, the lantern relights for 3 seconds after it goes out.' },
    corra:   { how: 'adv', floor: 125, job: 'armor', perk: 'Hold the stair', text: 'Ambushes from behind deal 20% less damage to your party.' },
    bramble: { how: 'adv', floor: 150, job: 'prospect', perk: 'Door money', text: 'Locked doors give 25% more gold.' },
    thistle: { how: 'rescue', floor: 50, job: 'any', perk: 'Scout’s eye', text: 'Works any camp post. Mercy Corps rescues and wounded companions turn up 25% more often (still within the daily limit).' },
  };
  const UNIQ_IDS = Object.keys(UNIQ);
  const LEGENDS = LORE_LEGENDS.concat(UNIQ_IDS);
  const UNIQ_GUILD = 0.05, UNIQ_OFFER_MS = 24 * 3600e3;
  const UNIQ_DRILL_SEC = 3600, UNIQ_DRILL_N = 3, UNIQ_DRILL_CAP = 0.5, UNIQ_ALDER = 0.1, UNIQ_PELL = 0.25, UNIQ_ILSE = 0.05, UNIQ_GRIMSBY = 3, UNIQ_CORRA = 0.2, UNIQ_BRAMBLE = 0.25, UNIQ_THISTLE = 0.25;
  // Thistle's cage: from CAGE_FLOOR every new foe rolls CAGE_BASE x (1 + foes since the last cage / CAGE_GROW), at most
  // CAGE_MAX, times 1.5 for each of a Rogue in the party, the Mercy Corps banner, floor 100 or deeper (at most x3).
  // At ~420 foes an hour with a Rogue along: half find him by ~34 h, 64% by 42 h (no Rogue: ~41 h). The caged foe has 1.5x health and gets away
  // after CAGE_TIME seconds or if the party falls.
  const CAGE_FLOOR = 50, CAGE_BASE = 1e-5, CAGE_GROW = 3000, CAGE_MAX = 0.001, CAGE_TIME = 60;
  const UNIQ_QUESTS = {
    pell: { name: 'Tinker Pell’s lost toolkit', steps: [
      { text: 'Open 3 locked doors or chests', n: 3, st: s => s.stats.locks || 0 },
      { text: 'Open 5 treasure chests', n: 5, st: s => s.stats.chests || 0 },
      { text: 'Defeat 5 guardians', n: 5, st: s => s.stats.bossKills || 0 } ] },
    ilse: { name: 'The Magister’s missing pages', steps: [
      { text: 'Defeat 1,000 foes', n: 1000, st: s => s.stats.kills || 0 },
      { text: 'Rescue or aid a Mercy Corps companion', n: 1, st: s => (s.stats.rescues || 0) + (s.stats.aided || 0) },
      { text: 'Defeat 10 guardians', n: 10, st: s => s.stats.bossKills || 0 } ] },
  };
  const uqOf = s => (s.uq = s.uq || { got: {}, q: {}, tn: 0, dt: 0 });
  // Is this unique Legendary at camp working their own post right now?
  function postOn(s, id) {
    const u = UNIQ[id]; if (!u || !s || !s.jobs || !jobFree(s, id)) return false;
    if (u.job === 'any') { for (const k in s.jobs) if (s.jobs[k] === id) return true; return false; }
    return s.jobs[u.job] === id;
  }
  const uniqWaiting = (s, id) => s.unlocked.includes(id) || ((s.hall && s.hall.offers) || []).some(o => o.id === id) || ((s.hall && s.hall.bench) || []).some(b => b.id === id) || ((s.hall && s.hall.keep) || []).some(o => o.id === id);
  // A unique earns their place (quest, adventure, rescue): they join free, straight to the Campfire if there is room,
  // otherwise they wait at the Guild Hall, free to sign on.
  function uniqArrive(s, id, events, now) {
    now = now || Date.now();
    const q = uqOf(s); q.got[id] = q.got[id] || now;
    if (uniqWaiting(s, id)) return;
    const h = hallState(s, now), o = { id, rar: 'legendary', legend: 1, keep: 1, free: 1 };
    h.offers.push(o);
    const r = companions(s).length < rosterCap(s) ? npcHire(s, id, 'sign', 'gold', now) : { ok: false };
    events && events.push({ type: 'uqjoin', id, name: memberById(id).name, camp: !!r.ok });
  }
  // The Guild Hall roll, once per rotation: a unique whose floor you have reached, or one you had and lost.
  function uniqGuildRoll(s, r, now) {
    const q = uqOf(s), f = s.maxFloorEver || 1;
    const pool = UNIQ_IDS.filter(id => !uniqWaiting(s, id) && (q.got[id] || (UNIQ[id].how === 'guild' && f >= UNIQ[id].floor)));
    if (!pool.length || r() >= UNIQ_GUILD) return null;
    return { id: pool[Math.floor(r() * pool.length)], rar: 'legendary', legend: 1, keep: 1, exp: now + UNIQ_OFFER_MS };
  }
  function uniqQuest(s, id) {
    const Q = UNIQ_QUESTS[id], q = uqOf(s).q[id]; if (!Q || !q) return null;
    if (q.done) return { name: Q.name, done: true, steps: Q.steps.length };
    const st = Q.steps[q.step];
    return { name: Q.name, step: q.step, steps: Q.steps.length, text: st.text, have: Math.min(st.n, st.st(s) - q.base), n: st.n };
  }
  // Drill (Marshal Greaves as Quartermaster): sec of time, in play or away.
  function uniqDrill(s, sec, events) {
    if (!postOn(s, 'greaves')) return 0;
    const q = uqOf(s); q.dt = (q.dt || 0) + sec;
    let n = 0;
    while (q.dt >= UNIQ_DRILL_SEC) {
      q.dt -= UNIQ_DRILL_SEC;
      const top = Math.max(1, ...s.party.filter(Boolean).map(id => lvl(s, id)));
      const cap = Math.floor(top * UNIQ_DRILL_CAP);
      const idle = companions(s).filter(id => id !== 'greaves' && !s.party.includes(id) && !jobOf(s, id) && !isGuest(s, id) && lvl(s, id) < cap)
        .sort((a, b) => lvl(s, a) - lvl(s, b)).slice(0, UNIQ_DRILL_N);
      if (!idle.length) { q.dt = Math.min(q.dt, UNIQ_DRILL_SEC); break; }
      for (const id of idle) { s.levels[id] = lvl(s, id) + 1; n++; }
    }
    if (n) { s.stats.drilled = (s.stats.drilled || 0) + n; events && events.push({ type: 'drill', n }); }
    return n;
  }
  // Every tick: Drill, side quest chains and adventure arrivals.
  function uniqTick(s, dt, now, events) {
    if (!s.hero) return;
    const q = uqOf(s), f = s.maxFloorEver || 1;
    if (q.cageOn && !(s.foe && s.foe.cage)) cageFled(s, events); // the game closed (or the foe vanished) mid-rescue
    uniqDrill(s, dt, events);
    for (const id in UNIQ_QUESTS) {
      if (q.got[id] || f < UNIQ[id].floor) continue;
      const Q = UNIQ_QUESTS[id];
      let c = q.q[id];
      if (!c) { c = q.q[id] = { step: 0, base: Q.steps[0].st(s) }; events && events.push({ type: 'uqquest', id, name: Q.name, text: Q.steps[0].text }); }
      if (c.done) continue;
      const st = Q.steps[c.step];
      if (st.st(s) - c.base >= st.n) {
        c.step++;
        if (c.step >= Q.steps.length) { c.done = 1; uniqArrive(s, id, events, now); }
        else { c.base = Q.steps[c.step].st(s); events && events.push({ type: 'uqstep', id, name: Q.name, text: Q.steps[c.step].text }); }
      }
    }
    for (const id of UNIQ_IDS) if (UNIQ[id].how === 'adv' && !q.got[id] && f > UNIQ[id].floor) uniqArrive(s, id, events, now);
  }
  // Thistle's cage, rolled as each new foe appears.
  function cageMult(s) {
    let m = 1;
    if (s.party.some(id => id && (memberById(id) || {}).cls === 'rogue')) m *= 1.5;
    if (sideOf(s) === 'mercy') m *= 1.5;
    if (s.floor >= 100) m *= 1.5;
    return Math.min(3, m);
  }
  const cageChance = s => Math.min(CAGE_MAX, CAGE_BASE * (1 + (uqOf(s).tn || 0) / CAGE_GROW) * cageMult(s));
  function thistleFoe(s, now, rng) {
    const r = rng || Math.random, f = s.floor;
    if (!s.hero || f < CAGE_FLOOR || isBossFloor(f) || (s.wb && s.wb.until > now)) return null;
    const q = uqOf(s);
    if (q.got.thistle || q.fled || uniqWaiting(s, 'thistle')) return null;
    if (r() >= cageChance(s)) { q.tn = (q.tn || 0) + 1; return null; }
    const foe = makeFoe(s, r); if (foe.boss || foe.chest || foe.goblin || foe.pack || foe.world || foe.lock) return foe;
    q.tn = 0; q.cageOn = 1; s.stats.cages = (s.stats.cages || 0) + 1;
    foe.cage = 'thistle'; foe.cageT = 0; foe.hp *= 1.5; foe.max = foe.hp;
    return foe;
  }
  // The caged foe got away: Thistle slips out later and waits at the Guild Hall (a paid hire).
  function cageFled(s, events) {
    const q = uqOf(s); q.fled = Date.now(); q.cageOn = 0;
    if (!uniqWaiting(s, 'thistle')) hallState(s).offers.push({ id: 'thistle', rar: 'legendary', legend: 1, keep: 1 });
    events && events.push({ type: 'cagefled', name: memberById('thistle').name });
  }
  const NPC_ROTATE = 4 * 3600e3, NPC_OFFERS = 6, NPC_SHORT_MS = 2 * 3600e3, NPC_SHORT_MAX = 2, NPC_BENCH_MS = 3 * 86400e3, NPC_SHORT_PART = 0.25, NPC_REHIRE = 0.5;
  const NPC_NAMES = ['Tamsin', 'Odile', 'Corwin', 'Ysolde', 'Garrick', 'Petra', 'Jory', 'Mirela', 'Halden', 'Sable', 'Fenna', 'Rook', 'Isolt', 'Dacey', 'Orrin', 'Liesl', 'Tobin', 'Maren', 'Cass', 'Ulric', 'Nell', 'Aldous', 'Briar', 'Quill', 'Hesper', 'Joss', 'Wynn', 'Edda', 'Lorcan', 'Merrit', 'Saoirse', 'Dunstan', 'Ilse', 'Torvald', 'Junia', 'Cael'];
  const NPC_JOB = { tank: 'Shieldhand', healer: 'Field Medic', rogue: 'Sellsword', mage: 'Hedge Mage', necro: 'Bonecaller', paladin: 'Dawnsworn', ranger: 'Bowhand', bard: 'Minstrel' };
  const NPC_SIDE = { covenant: 'Covenant', radiant: 'Ascendancy', tide: 'Tide', mercy: 'Mercy Corps', unsworn: 'Unsworn' };
  function npcMember(m) {
    const r = npcRar(m.rar);
    return { id: m.id, name: m.name, title: NPC_SIDE[m.side] + ' ' + NPC_JOB[m.cls], side: m.side, cls: m.cls, tier: 0, hue: m.hue || 0, npc: true, rar: m.rar, pow: r.pow, job: r.job,
      bio: 'A ' + r.name.toLowerCase() + ' hire from the Guild Hall, paid by the hour.', line: 'Hired at the Guild Hall. Works for wages.' };
  }
  const shortHire = (s, id) => !!(s.hires && s.hires[id] && s.hires[id].kind === 'short');
  const npcRarOf = (s, id) => (s.hires && s.hires[id] && s.hires[id].rar) || (LEGENDS.includes(id) ? 'legendary' : null);
  // Gold income per minute, the yardstick for hire costs and wages (cached per save for a couple of seconds).
  // It uses steady damage from your best five (no timed buffs, no one down, empty seats filled from the Campfire),
  // so the price can't be lowered by unseating companions and doesn't swing mid-fight (v119 fix, John 25 Nov 2026).
  function steadyDps(s, id) {
    if (!id || !lvl(s, id)) return 0;
    const bp = cardOf(s, id); if (bp) return bp.d * guestK(s, id, 'd') * (1 - hunger(s));
    const m = memberById(id); if (!m) return 0;
    let d = CLASSES[m.cls].dps * scale(s, id) * partyMult(s) * gearMult(s, id, 'dps');
    if (id === 'you') d *= (HERO_DPS[m.cls] || 1) * (1 + sk(s, 'dps'));
    return d * (1 + wearVal(s, id, 'crit') + (m.cls === 'healer' ? 0 : wearVal(s, id, 'power')));
  }
  function npcIncomeBase(s) {
    const ids = [...new Set(s.unlocked.concat(s.party.filter(Boolean)))].filter(id => !shortHire(s, id));
    // the Bard's song is left out, so seating or benching a Bard never moves hire prices and wages
    const d = ids.map(id => steadyDps(s, id)).sort((a, b) => b - a).slice(0, PARTY_SIZE).reduce((a, x) => a + x, 0) / (1 + songVal(s, 'pdps'));
    if (d <= 0) return 0;
    let f = Math.max(1, s.maxFloor - 1);
    if (isBossFloor(f)) f = Math.max(1, f - 1);
    return Math.min(4, d / (foeHp(f, false) * npFoeHp(s, f))) * foeGold(lootF(f), false) * goldBase(s) * npGold(s) * 0.5 * (1 + relicVal(s, 'bell')) * (1 + titleVal(s, 'away'));
  }
  const incCache = new WeakMap();
  function npcIncomeMin(s, now) {
    now = now || Date.now();
    const c = incCache.get(s);
    if (c && now - c.at <= 2000 && now >= c.at) return c.v;
    const v = Math.max(5, npcIncomeBase(s) * 60); incCache.set(s, { at: now, v }); return v;
  }
  const npcDust = (s, base) => base ? Math.round(base * (1 + (s.maxFloorEver || 1) / 25)) : 0;
  // Spellcasters (mages, necromancers, healers) cost Dust once when they sign on, on top of gold (John, 25 Nov 2026).
  // Nothing costs Dust by the hour. NPC_CASTER_DUST is the least a caster's sign-on takes, before floor scaling.
  const NPC_CASTER = ['mage', 'necro', 'healer'], NPC_CASTER_DUST = { common: 10, uncommon: 25, rare: 60, epic: 150, legendary: 600 };
  function npcCost(s, rar, kind, cls) {
    const r = npcRar(rar), inc = npcIncomeMin(s), gold = Math.round(inc * r.hireMin);
    if (kind === 'short') return { gold: Math.round(gold * NPC_SHORT_PART), dust: 0, dustAlt: 0 };
    if (kind === 'bench') return { gold: Math.round(gold * NPC_REHIRE), dust: 0, dustAlt: 0 };
    return { gold, dust: npcDust(s, NPC_CASTER.includes(cls) ? Math.max(r.dust, NPC_CASTER_DUST[rar] || 0) : r.dust), dustAlt: npcDust(s, r.dustAlt) };
  }
  // Prices are set when a face appears at the Hall (or walks to the bench) and hold until the next rotation, so a
  // price no longer creeps up while you save for it (v119 fix, Tim/John 25 Nov 2026). Anyone who went to the bench
  // before prices were locked (entries not priced at release) comes back free: the full-rate away wages were our bug.
  function npcLock(s, o, bench) {
    if (!bench && o.free) return { gold: 0, dust: 0, dustAlt: 0, free: 1 };
    if (bench || o.until) {
      if (!o.cr) { o.c = { gold: 0, dust: 0, dustAlt: 0, free: 1 }; o.cr = 1; }
    } else if (!o.c || o.ca !== (s.hall && s.hall.at) || o.cv !== 2) { o.c = npcCost(s, o.rar, 'sign', (memberById(o.id) || o).cls); o.ca = s.hall && s.hall.at; o.cv = 2; }
    return o.c;
  }
  // v141 (John, 27 Nov 2026: "only makes sense to have factions work together"): a hire from your hero's own faction
  // costs NPC_SIDE_FEE less to sign on (gold, Dust and the 2 h contract) and NPC_SIDE_WAGE less an hour.
  const NPC_SIDE_FEE = 0.2, NPC_SIDE_WAGE = 0.1;
  const npcSideOf = (s, o) => o && (o.side || ((s.hires && s.hires[o.id] && s.hires[o.id].m) || memberById(o.id) || {}).side) || null;
  const npcKin = (s, o) => { const me = sideOf(s), sd = npcSideOf(s, o); return !!me && me === sd; };
  function npcPrice(s, o, kind, bench) {
    let c = npcLock(s, o, bench);
    if (!bench && !o.until && kind === 'short') c = { gold: Math.round(c.gold * NPC_SHORT_PART), dust: 0, dustAlt: 0 };
    if (!c.free && npcKin(s, o)) { const k = 1 - NPC_SIDE_FEE; c = Object.assign({}, c, { gold: Math.round(c.gold * k), dust: Math.round((c.dust || 0) * k), dustAlt: Math.round((c.dustAlt || 0) * k), kin: 1 }); }
    return c;
  }
  // v120 (John, 25 Nov 2026): a wage is worked out from the hire's own stats, the same rule for every NPC:
  //   wage per hour = base fee (by rarity) x 2.74% more per power level (the training cost curve)
  //                   x (1 + a quarter of their gear damage bonus) x (1 + a quarter of their gear health bonus)
  // Your income and your other companions play no part. Train or gear a hire and their wage goes up with them.
  const NPC_FEE = { common: 15, uncommon: 40, rare: 90, epic: 225, legendary: 600 }, NPC_GEAR_W = 0.25;
  // v166: Epic levels are rebased at equal gold (x cm per level), so the wage scales by cm too and stays where it was.
  function npcWageAt(rar, lv, dpsPct, hpPct) {
    return (NPC_FEE[rar] || NPC_FEE.common) * npcRar(rar).cm * Math.pow(COST_GROWTH, Math.max(1, lv)) * (1 + NPC_GEAR_W * Math.max(0, dpsPct || 0)) * (1 + NPC_GEAR_W * Math.max(0, hpPct || 0));
  }
  // The parts of a hire's wage, for the tooltip: [label, gold an hour].
  function npcWageParts(s, id) {
    const h = s.hires && s.hires[id]; if (!h) return [];
    const lv = lvl(s, id), d = gearMult(s, id, 'dps') - 1, hp = gearMult(s, id, 'hp') - 1, base = npcWageAt(h.rar, 1, 0, 0), atLv = npcWageAt(h.rar, lv, 0, 0), withD = npcWageAt(h.rar, lv, d, 0);
    const w = wageOf(s, h.rar, lv, d, hp), out = [['Base fee', base], ['Power level ' + lv, atLv - base], ['Gear damage', withD - atLv], ['Gear health', w.stat - withD]];
    if (w.capped) out.push(['Capped at ' + Math.round(WAGE_CAP[h.rar] * 100) + '% of income', w.cap - w.stat]);
    const pre = Math.min(w.stat, w.cap), kin = npcKin(s, { id }) ? pre * NPC_SIDE_WAGE : 0;
    if (kin) out.push(['Your own faction ' + Math.round(NPC_SIDE_WAGE * 100) + '%', -kin]);
    if (quarterFree(s, id)) { out.push(['Quartermaster job, no wage', -(pre - kin)]); return out; }
    const k = wageScale(s), raw = pre - kin;
    if (k < 1 && raw > 0) out.push(['All wages capped at ' + (WAGE_TOTAL_CAP >= 1 ? 'your income' : Math.round(WAGE_TOTAL_CAP * 100) + '% of income'), -raw * (1 - k)]);
    if (w.relief > 0) out.push(['Your wage relief ' + Math.round(w.relief * 100) + '%', -raw * k * w.relief]);
    return out;
  }
  // An offer's wage once hired: the power level they would join at, with no gear yet.
  function npcOfferWage(s, o) {
    const lv = o.lv || s.levels[o.id] || (LEGENDS.includes(o.id) ? 1 : 0) || eqLv(Math.max(1, Math.round(Math.max(1, ...s.unlocked.filter(x => x !== 'you' && !LEGENDS.includes(x) && !(s.hires && s.hires[x] && npcRar(s.hires[x].rar).cm > 1)).map(x => lvl(s, x))) * npcRar(o.rar).lvF)), 1, npcRar(o.rar).cm);
    const w = wageOf(s, o.rar, lv, 0, 0), raw = Math.min(w.stat, w.cap) * (npcKin(s, o) ? 1 - NPC_SIDE_WAGE : 1);
    return raw * wageScale(s, raw) * (1 - w.relief); // with them on the bill (v172)
  }
  // v125 (John, 25 Nov 2026): a hire's wage never passes WAGE_CAP of your steady income an hour (the NPC Guild's
  // yardstick, npcIncomeMin), so a party whose power level ran ahead of its floor can still keep one. Below that,
  // the player earns the wage down with the game's own systems (John: push players to stats, camp, gear and
  // region masteries): every region with all three mastery stars, Charisma points and a Quartermaster at camp
  // each take a share off, together at most WAGE_RELIEF_MAX.
  const WAGE_CAP = { common: 0.03, uncommon: 0.06, rare: 0.15, epic: 0.3, legendary: 0.4 };
  const WAGE_RELIEF_MAST = 0.02, WAGE_RELIEF_CHA = 0.004, WAGE_RELIEF_MAX = 0.5;
  function wageRelief(s) {
    let full = 0; for (const r in (s.mast || {})) if (masteryStars(s, r) === 3) full++;
    const cha = ((s.attr || {}).cha || 0) * WAGE_RELIEF_CHA * ((STAT_CLASS[heroCls(s)] || []).includes('cha') ? STAT_AFFINITY : 1);
    const parts = [['Region mastery (' + full + ' full region' + (full === 1 ? '' : 's') + ')', full * WAGE_RELIEF_MAST], ['Charisma', cha], ['Quartermaster at camp', campBonus(s, 'wage')]].filter(x => x[1] > 1e-9);
    return { parts, total: Math.min(WAGE_RELIEF_MAX, parts.reduce((a, x) => a + x[1], 0)) };
  }
  const wageCapAt = (s, rar) => (WAGE_CAP[rar] || WAGE_CAP.common) * npcIncomeMin(s) * 60;
  // The stat wage, the income cap, and what the player's relief takes off: { stat, cap, capped, relief, wage }.
  function wageOf(s, rar, lv, dpsPct, hpPct) {
    const stat = npcWageAt(rar, lv, dpsPct, hpPct), cap = wageCapAt(s, rar), relief = wageRelief(s).total, base = Math.min(stat, cap);
    return { stat, cap, capped: stat > cap, relief, wage: base * (1 - relief) };
  }
  // v161 (John, 3 Dec 2026): whoever works the Quartermaster job draws no wage while on it. The discount grows with the
  // square root of their power level but a wage compounds 2.74% a level, so past about power level 50 each level on
  // the Quartermaster cost more in their own wage than it saved.
  const quarterFree = (s, id) => !!(s.jobs && s.jobs.quarter === id && jobFree(s, id));
  // A hire's own wage before the whole-roster cap. A hire sitting out unpaid (v171) draws nothing.
  // A hire's wage before the whole-roster cap and before relief: their stat wage, held under their own share of
  // income (WAGE_CAP), less the own-faction discount. A hire sitting out unpaid (v171) draws nothing.
  const wageRaw = (s, id, evenOut) => { const h = s.hires && s.hires[id]; if (!h || h.kind === 'short' || (h.out && !evenOut) || quarterFree(s, id)) return 0; const w = wageOf(s, h.rar, lvl(s, id), gearMult(s, id, 'dps') - 1, gearMult(s, id, 'hp') - 1); return Math.min(w.stat, w.cap) * (npcKin(s, { id }) ? 1 - NPC_SIDE_WAGE : 1); };
  // v171 (John, 8 Dec 2026, after his 10 hires out-cost floor 234 overnight): each hire's cap is a share of income, so a
  // full roster could cost more than the party earns. All wages together never pass WAGE_TOTAL_CAP of steady income;
  // past that every wage is scaled down by the same share. v172 (John: 50% made wage management moot): the cap is 100%
  // and wage relief (masteries, Charisma, Quartermaster) comes off AFTER it, so relief always lowers the bill.
  // `extra` is a hire not on the bill yet (an offer, or a hire coming back), so the scale is worked out with them on.
  const WAGE_TOTAL_CAP = 1;
  const wageRawSum = s => Object.keys(s.hires || {}).reduce((a, id) => a + wageRaw(s, id), 0);
  function wageScale(s, extra) {
    const raw = wageRawSum(s) + (extra || 0), cap = WAGE_TOTAL_CAP * npcIncomeMin(s) * 60;
    return raw > cap && raw > 0 ? cap / raw : 1;
  }
  const wagePerHour = (s, id) => { const w = wageRaw(s, id); return w > 0 ? w * wageScale(s) * (1 - wageRelief(s).total) : 0; };
  const wagesPerHour = s => { const raw = wageRawSum(s); return raw > 0 ? raw * wageScale(s) * (1 - wageRelief(s).total) : 0; };
  const legendBeat = id => STORY.find(b => b.join === id);
  function npcReq(s, o) {
    if (o.story) return null; // a story companion you sent back can always be hired again
    if (o.rar === 'legendary') { const b = legendBeat(o.id); return b && !s.story.seen[b.id] ? 'Their part of the story has not reached you yet' : null; }
    if (o.rar === 'uncommon' && heroLv(s) < 10) return 'Hero level 10';
    if (o.rar === 'rare' && (s.maxFloorEver || 1) < 30) return 'Reach floor 30';
    if (o.rar === 'epic' && (heroLv(s) < 18 || (s.maxFloorEver || 1) < 60)) return 'Hero level 18 and floor 60';
    if (o.side && o.need === 'banner' && sideOf(s) !== o.side) return 'Marches only under the ' + NPC_SIDE[o.side] + ' banner';
    return null;
  }
  function rollNpc(s, r, rar) {
    const taken = new Set(Object.keys(s.hires || {}).map(id => (s.hires[id].m || {}).name).filter(Boolean));
    const pool = NPC_NAMES.filter(n => !taken.has(n));
    const cls = HIRE_CLASSES[Math.floor(r() * HIRE_CLASSES.length)], side = SIDE_ORDER[Math.floor(r() * SIDE_ORDER.length)];
    return { id: 'n' + Math.floor(r() * 36 ** 6).toString(36), name: pool[Math.floor(r() * pool.length)] || 'Hireling', cls, side, rar, hue: Math.round(r() * 300 - 60), need: rar !== 'common' && r() < 0.3 ? 'banner' : null };
  }
  // `kept` are the offers that stay through a reroll: never deal a second copy of one of them (Kyvia, 29 Dec 2026).
  function rollOffers(s, r, kept) {
    r = r || Math.random;
    const out = [], free = LORE_LEGENDS.filter(id => !s.unlocked.includes(id) && !(kept || []).some(k => k.id === id) && !(s.hall.bench || []).some(b => b.id === id));
    const tot = NPC_RAR.reduce((a, x) => a + x.w, 0);
    for (let i = 0; i < NPC_OFFERS; i++) {
      let x = r() * tot, rar = NPC_RAR[0];
      for (const q of NPC_RAR) { if (x < q.w) { rar = q; break; } x -= q.w; }
      if (rar.id === 'legendary') {
        const left = free.filter(id => !out.some(o => o.id === id));
        if (!left.length) { rar = npcRar('epic'); } else { out.push({ id: left[Math.floor(r() * left.length)], rar: 'legendary', legend: 1 }); continue; }
      }
      out.push(rollNpc(s, r, rar.id));
    }
    return out;
  }
  function hallState(s, now) {
    now = now || Date.now();
    s.hall = s.hall || { at: 0, offers: [], bench: [], rr: 0 };
    s.hall.bench = (s.hall.bench || []).filter(b => b.until > now);
    const win = Math.floor(now / NPC_ROTATE) * NPC_ROTATE;
    if (s.hall.at !== win || (s.hall.keep || []).length) {
      const kept = (s.hall.offers || []).filter(o => o.keep && !(o.exp && o.exp <= now)).concat(s.hall.keep || []).filter((o, i, a) => !s.unlocked.includes(o.id) && a.findIndex(x => x.id === o.id) === i);
      if (s.hall.at !== win) { s.hall.at = win; s.hall.rr = 0; s.hall.offers = rollOffers(s, null, kept).concat(kept); const u = s.hero && uniqGuildRoll(s, Math.random, now); if (u) s.hall.offers.push(u); }
      else s.hall.offers = s.hall.offers.filter(o => !kept.some(k => k.id === o.id)).concat(kept);
      s.hall.keep = [];
    }
    return s.hall;
  }
  const npcRerollCost = s => npcDust(s, 25) * (1 + ((s.hall && s.hall.rr) || 0));
  function npcReroll(s) {
    const h = hallState(s), c = npcRerollCost(s); if ((s.dust || 0) < c) return false;
    s.dust -= c; s.npcDust = (s.npcDust || 0) + c; h.rr = (h.rr || 0) + 1; const kept = (h.offers || []).filter((o, i, a) => o.keep && a.findIndex(x => x.keep && x.id === o.id) === i); h.offers = rollOffers(s, null, kept).concat(kept); qEv(s, 'reroll'); return true;
  }
  // A lore companion's story beat: they wait at the Guild Hall as a Legendary hire, kept on offer until hired.
  function npcLegendArrives(s, id) {
    const h = hallState(s);
    if (s.unlocked.includes(id)) return;
    const on = h.offers.find(o => o.id === id); if (on) { on.keep = 1; return; } // already dealt by chance: now they stay
    h.offers.push({ id, rar: 'legendary', legend: 1, keep: 1 });
  }
  // kind: 'sign' (takes a roster spot, hourly wage) or 'short' (2 hours, paid up front, no spot needed).
  // pay: 'gold' or 'dust' (Rare only). src: an offer's id, or 'b:<id>' to hire back from the bench.
  function npcHire(s, src, kind, pay, now) {
    now = now || Date.now();
    const h = hallState(s, now);
    let o, bench = null;
    if (typeof src === 'string' && src.startsWith('b:')) { bench = h.bench.find(b => b.id === src.slice(2)); o = bench; }
    else o = h.offers.find(x => x.id === src);
    if (!o || s.unlocked.includes(o.id)) return { ok: false, why: 'Gone' };
    const why = !bench && npcReq(s, o); if (why) return { ok: false, why };
    if (kind === 'short') { if (Object.keys(s.hires || {}).filter(id => shortHire(s, id)).length >= NPC_SHORT_MAX) return { ok: false, why: 'You already have ' + NPC_SHORT_MAX + ' on short contracts' }; }
    else if (companions(s).length >= rosterCap(s)) return { ok: false, why: 'No free spot. Send someone back to the Hall, or take a short contract' };
    const c = npcPrice(s, o, kind, !!bench);
    if (pay === 'dust') { if (!c.dustAlt || (s.dust || 0) < c.dustAlt) return { ok: false, why: 'Not enough Dust' }; s.dust -= c.dustAlt; s.npcDust = (s.npcDust || 0) + c.dustAlt; }
    else { if (s.gold < c.gold || (s.dust || 0) < c.dust) return { ok: false, why: s.gold < c.gold ? 'Not enough gold' : 'Not enough Dust' }; s.gold -= c.gold; s.dust = (s.dust || 0) - c.dust; s.npcDust = (s.npcDust || 0) + c.dust; s.npcGold = (s.npcGold || 0) + c.gold; qSpend(s, 'guild', c.gold); }
    s.hires = s.hires || {};
    const legend = LEGENDS.includes(o.id) || !!o.story;
    s.hires[o.id] = { rar: o.rar, kind: bench ? (bench.kind || 'sign') : kind, at: now, until: (bench ? bench.kind : kind) === 'short' ? now + NPC_SHORT_MS : 0, m: legend ? null : { id: o.id, name: o.name, cls: o.cls, side: o.side, rar: o.rar, hue: o.hue } };
    if (bench && bench.kind === 'short') s.hires[o.id].until = now + NPC_SHORT_MS;
    if (!legend) dyn[o.id] = npcMember(s.hires[o.id].m);
    let lv = bench ? bench.lv : 1;
    if (!bench && !legend) { const best = Math.max(1, ...s.unlocked.filter(x => x !== 'you' && !LEGENDS.includes(x) && !(s.hires && s.hires[x] && npcRar(s.hires[x].rar).cm > 1)).map(x => lvl(s, x))); lv = eqLv(Math.max(1, Math.round(best * npcRar(o.rar).lvF)), 1, npcRar(o.rar).cm); }
    if (!bench && legend && (o.lv || s.levels[o.id])) lv = o.lv || s.levels[o.id];
    s.levels[o.id] = lv;
    if (bench && bench.traits) { s.traits = s.traits || {}; s.traits[o.id] = bench.traits; }
    if (s.gone) delete s.gone[o.id];
    recruit(s, o.id); qEv(s, 'hire', { rar: o.rar, kind: s.hires[o.id].kind });
    if (bench) h.bench = h.bench.filter(b => b !== bench); else h.offers = h.offers.filter(x => x !== o);
    return { ok: true, id: o.id };
  }
  // A hire leaves (sent back, contract over, or unpaid). Their gear stays in your bag; they wait on the bench 3 days.
  function npcRelease(s, id, why, now) {
    now = now || Date.now();
    const hr = s.hires && s.hires[id]; if (!hr) return false;
    const h = hallState(s, now);
    h.bench = h.bench.filter(b => b.id !== id);
    if (why !== 'short') h.bench.push(Object.assign({ id, rar: hr.rar, kind: 'sign', lv: lvl(s, id), traits: s.traits && s.traits[id], until: now + NPC_BENCH_MS, why, c: npcCost(s, hr.rar, 'bench'), cr: 1 }, !hr.m && !LEGENDS.includes(id) ? { legend: 1, story: 1 } : {}, hr.m ? { name: hr.m.name, cls: hr.m.cls, side: hr.m.side, hue: hr.m.hue } : {}));
    s.unlocked = s.unlocked.filter(x => x !== id);
    s.party = s.party.map(x => x === id ? null : x);
    if (s.jobs) for (const k in s.jobs) if (s.jobs[k] === id) delete s.jobs[k];
    if (s.autoTrain) delete s.autoTrain[id];
    delete s.gear[id]; delete s.hp[id]; delete s.down[id]; if (s.traits) delete s.traits[id];
    if (!LEGENDS.includes(id)) delete s.levels[id];
    delete s.hires[id];
    return true;
  }
  // v141 (John, 27 Nov 2026): story companions (the five who find you on the stair, never hired) can be sent back to the
  // Guild Hall to free their spot. They wait there as an ordinary Rare offer (STORY_RAR) at their power level, priced and
  // paid like any hire, and leave with the rest of the offers at the next rotation (or a re-roll). They don't come back
  // through the story after that.
  const STORY_RAR = 'rare';
  const isStoryComp = (s, id) => !!id && id !== 'you' && s.unlocked.includes(id) && !(s.hires && s.hires[id]) && !isGuest(s, id) && !LEGENDS.includes(id) && !!MEMBERS.find(m => m.id === id && !m.uniq);
  function storyRelease(s, id, now) {
    if (!isStoryComp(s, id)) return false;
    const lv = lvl(s, id), h = hallState(s, now || Date.now());
    s.unlocked = s.unlocked.filter(x => x !== id);
    s.party = s.party.map(x => x === id ? null : x);
    if (s.jobs) for (const k in s.jobs) if (s.jobs[k] === id) delete s.jobs[k];
    if (s.autoTrain) delete s.autoTrain[id];
    delete s.gear[id]; delete s.hp[id]; delete s.down[id];
    delete s.levels[id];
    s.gone = s.gone || {}; s.gone[id] = Date.now();
    h.offers = h.offers.filter(o => o.id !== id).concat([{ id, rar: STORY_RAR, legend: 1, story: 1, lv }]);
    return true;
  }
  // Wages every second, offline too (dt in seconds). Short contracts end on time.
  // Away from the game wages run at half rate, so they stay the same share of the (smaller) away income (John, 25 Nov 2026).
  const NPC_AWAY_WAGE = 0.5;
  function payWages(s, dt, now, events, away) {
    if (!s.hires) return;
    for (const id of Object.keys(s.hires)) if (s.hires[id].kind === 'short' && s.hires[id].until <= now) { const nm = (memberById(id) || {}).name; npcRelease(s, id, 'short', now); events && events.push({ type: 'npcleft', id, name: nm, why: 'short' }); }
    // Unpaid wages run up as a debt; past one hour's worth, the priciest hire sits out until you can pay again.
    // v171 (John, 8 Dec 2026, picked "Both"): unpaid hires no longer walk off to the bench. They leave the party and any
    // camp job, draw no wage and can't be seated, and come back on their own (cheapest first, to their old seat if it is
    // free) once the debt is paid and you hold an hour of wages with them back on.
    hiresBack(s, now, events);
    const per = wagesPerHour(s);
    if (per <= 0) { s.owed = 0; return; }
    s.owed = (s.owed || 0) + per * (away ? NPC_AWAY_WAGE : 1) * dt / 3600;
    const pay = Math.min(s.owed, Math.max(0, s.gold)); s.gold -= pay; s.owed -= pay; s.wagesPaid = (s.wagesPaid || 0) + pay;
    // v170: one hire at a time, and the debt left is at most half an hour of the remaining wages.
    if (s.owed > wagesPerHour(s)) {
      const id = Object.keys(s.hires).filter(x => wageRaw(s, x) > 0 && !onExp(s, x)).sort((a, b) => wageRaw(s, b) - wageRaw(s, a))[0];
      if (!id) s.owed = Math.min(s.owed, wagesPerHour(s)); // only hires on an expedition are left: they finish first
      else {
        const nm = (memberById(id) || {}).name, w = wagePerHour(s, id), tot = wagesPerHour(s);
        sitOut(s, id, now); events && events.push({ type: 'npcout', id, name: nm });
        s.owed = Math.max(0, Math.min(s.owed * (1 - w / tot), wagesPerHour(s) * 0.5));
      }
    }
    if (!Object.keys(s.hires).length) s.owed = 0;
  }
  function sitOut(s, id, now) {
    const h = s.hires[id]; if (!h) return;
    h.out = now || Date.now(); h.seat = s.party.indexOf(id);
    s.party = s.party.map(x => x === id ? null : x);
    if (s.jobs) for (const k in s.jobs) if (s.jobs[k] === id) delete s.jobs[k];
  }
  const sittingOut = (s, id) => !!(s.hires && s.hires[id] && s.hires[id].out);
  function hiresBack(s, now, events) {
    if ((s.owed || 0) >= 1) return;
    const out = Object.keys(s.hires || {}).filter(id => s.hires[id].out);
    if (!out.length) return;
    const id = out.sort((a, b) => wageRaw(s, a, 1) - wageRaw(s, b, 1))[0], h = s.hires[id];
    const back = wageRaw(s, id, 1); if (s.gold < (wageRawSum(s) + back) * wageScale(s, back) * (1 - wageRelief(s).total)) return; // an hour of wages with them back on
    const seat = h.seat;
    delete h.out;
    delete h.seat;
    let slot = seat >= 0 && seat < PARTY_SIZE && !s.party[seat] ? seat : s.party.indexOf(null);
    if (slot >= 0) { s.party[slot] = id; if (s.hp[id] == null) s.hp[id] = maxHpOf(s, id); if (!s.formationManual) autoFormation(s); }
    events && events.push({ type: 'npcback', id, name: (memberById(id) || {}).name, seated: slot >= 0 });
  }
  // v118: lore companions you already have stay, on a Legendary wage (no hire fee). New ones are hired at the Hall.
  function npcMigrate(s) {
    s.hires = s.hires || {}; s.hall = s.hall || { at: 0, offers: [], bench: [], rr: 0 };
    // v168: hires who walked off unpaid right after a Rekindle (the wage-debt bug fixed in rekindle) come back free.
    // They left at power level 1, which a hire who was really unpaid for an hour never is after a Rekindle.
    // v168: a story companion sent back to the Hall and hired again (Moss) left the bench entry without a name or a story
    // mark, which blanked the Guild tab and would rehire them as a nameless NPC.
    for (const b of s.hall.bench || []) if (!b.name && !LEGENDS.includes(b.id) && MEMBERS.some(m => m.id === b.id)) { b.legend = 1; b.story = 1; }
    // v170: before the walk-off fix, an hour of unpaid wages sent every hire away in one tick. Hires who left unpaid
    // together with another (within a few seconds) come back free, once per save.
    if (!s.casFree) {
      const un = (s.hall.bench || []).filter(b => b.why === 'unpaid' && b.until);
      const hit = un.filter(b => un.some(x => x !== b && Math.abs(x.until - b.until) < 5000));
      for (const b of hit) { b.c = { gold: 0, dust: 0, dustAlt: 0, free: 1 }; b.cr = 1; b.until = Math.max(b.until, Date.now() + NPC_BENCH_MS); }
      s.casFree = 1;
    }
    if (!s.rkFree) { for (const b of s.hall.bench || []) if (b.why === 'unpaid' && (b.lv || 1) <= 1) { b.c = { gold: 0, dust: 0, dustAlt: 0, free: 1 }; b.cr = 1; b.until = Math.max(b.until || 0, Date.now() + NPC_BENCH_MS); } s.rkFree = 1; }
    if (!s.npcV) {
      for (const id of LEGENDS) if (s.unlocked.includes(id) && !s.hires[id]) s.hires[id] = { rar: 'legendary', kind: 'sign', at: Date.now(), until: 0, m: null, kept: 1 };
      // a lore companion still waiting at a full campfire goes to the Hall instead
      if (s.pendingJoin && LEGENDS.includes(s.pendingJoin)) { s.hall.keep = (s.hall.keep || []).concat([{ id: s.pendingJoin, rar: 'legendary', legend: 1, keep: 1 }]); s.pendingJoin = null; }
      for (const id of LEGENDS) { const b = legendBeat(id); if (b && s.story.seen[b.id] && !s.unlocked.includes(id)) s.hall.keep = (s.hall.keep || []).concat([{ id, rar: 'legendary', legend: 1, keep: 1 }]); }
      s.npcV = 1;
    }
  }
  // Region mastery: three goals in every region, each a small permanent bonus.
  const MASTERY_ELITES = 20, MASTERY_PER = 0.01;
  const MASTERY = [
    { bit: 1, k: 'dps',  name: 'Guardian', desc: 'Beat the region\u2019s guardian', fx: 'party damage' },
    { bit: 2, k: 'hp',   name: 'Warbands', desc: 'Defeat ' + MASTERY_ELITES + ' alliance elites in the region', fx: 'party health' },
    { bit: 4, k: 'gold', name: 'Relic gear', desc: 'Find a piece of the region\u2019s set', fx: 'gold' },
  ];
  function masteryMark(s, r, bit, events) {
    s.mast = s.mast || {}; const had = s.mast[r] || 0; if (had & bit) return;
    s.mast[r] = had | bit; qEv(s, 'mastery'); events && events.push({ type: 'mastery', region: r, goal: MASTERY.find(m => m.bit === bit) });
  }
  function masteryStars(s, r) { const v = (s.mast || {})[r] || 0; return (v & 1 ? 1 : 0) + (v & 2 ? 1 : 0) + (v & 4 ? 1 : 0); }
  // Hero XP from mastery (John, 2026-11-24): every star is +1% hero XP, and a region with all three stars adds +2% more.
  const MASTERY_XP = 0.01, MASTERY_FULL_XP = 0.02;
  function masteryXp(s) { let t = 0; for (const r in (s.mast || {})) { const n = masteryStars(s, r); t += n * MASTERY_XP + (n === 3 ? MASTERY_FULL_XP : 0); } return t; }
  function masteryVal(s, k) { const g = MASTERY.find(m => m.k === k); if (!g) return 0; let n = 0; for (const r in (s.mast || {})) if (s.mast[r] & g.bit) n++; return n * MASTERY_PER; }
  // Saves from before pacing v2 keep their hero level, the features they have already used and their mastery so far.
  function paceMigrate(s) {
    if (s.pace >= 2) return;
    if (s.hero && s.hxp != null) {
      let lv = 1, x = s.hxp; while (x >= xpNeedOld(lv)) { x -= xpNeedOld(lv); lv++; }
      let t = 0; for (let i = 1; i < lv; i++) t += xpNeed(i);
      s.hxp = t + Math.floor(x / xpNeedOld(lv) * xpNeed(lv));
    }
    const g = s.grand = s.grand || {};
    if (s.bag.length || Object.keys(s.gear).some(id => Object.keys(s.gear[id] || {}).length)) g.gear = 1;
    if (companions(s).some(id => !s.party.includes(id)) || s.maxFloorEver > 10) g.camp = 1;
    if (s.maxFloorEver > 10) g.map = 1;
    const nj = Object.keys(s.jobs || {}).length; if (nj) { g.jobs = 1; g.jslots = nj; }
    if ((s.guests || []).length) g.guild = 1;
    if ((s.stats && s.stats.rekindles) || s.embers > 0) g.rekindle = 1;
    if (s.bag.some(it => it.jset)) g.jset = 1;
    s.mast = s.mast || {};
    for (let r = 0; r < REGIONS; r++) if (s.maxFloorEver > r * 10 + 10) s.mast[r] = (s.mast[r] || 0) | 1;
    for (const it of s.bag) if (it.rset != null && it.rset < REGIONS) s.mast[it.rset] = (s.mast[it.rset] || 0) | 4;
    s.pace = 2;
  }
  // Pacing v3 (region trials): anyone held at a level gate gets through. The trial counts as done for every region
  // up to the one they are in, so beating its guardian (again, if need be) opens the next region.
  function trialMigrate(s) {
    if (s.pace >= 3) return;
    s.mastE = s.mastE || {};
    for (let r = 0; r <= regionNo(s.maxFloorEver || 1); r++) s.mastE[r] = Math.max(TRIAL_ELITES, s.mastE[r] || 0);
    s.pace = 3;
  }
  function statVal(s, key) {
    const c = heroCls(s), pri = STAT_CLASS[c] || [];
    let t = 0;
    for (const st of STATS) { const v = st.fx[key], n = v ? ((s.attr || {})[st.id] || 0) + gearPtsOn(s, st.id) : 0; if (v && n) t += v * n * (pri.includes(st.id) ? STAT_AFFINITY : 1); }
    return t;
  }
  // Bestiary mastery (John, 24 Nov 2026): every BEAST_STEP kills of one kind of creature gives +1% damage and +1% hero
  // XP against that kind, up to +10%. Kinds follow the Bestiary pages (foe_<sprite>, or 'boss' for guardians).
  // Counts live in s.bk; an ambush pack counts each foe in it. World bosses and wounded companions don't count.
  const BEAST_STEP = 500, BEAST_PER = 0.01, BEAST_MAX = 10;
  const beastKey = foe => !foe || foe.world || foe.wounded ? null : foe.boss ? 'boss' : 'foe_' + (foe.goblin ? 'goblin' : foe.sprite); // the Loot Grump counts as the Loot Goblin
  const beastTier = (s, key) => Math.min(BEAST_MAX, Math.floor(((s.bk && s.bk[key]) || 0) / BEAST_STEP));
  const beastBonus = (s, foe) => { const k = beastKey(foe); return k ? beastTier(s, k) * BEAST_PER : 0; };
  function gainXp(s, foe, events) {
    if (!s.hero) return 0;
    // A guardian pays its big XP only on the first clear this run; re-killing one you already passed pays like a normal
    // foe (Chipplin, Discord 1 Dec 2026: farming beaten low-floor guardians was 10-35x normal hero XP; John: roll it out).
    const again = foe.boss && !foe.world && s.floor < (s.maxFloor || 1);
    const base = (1 + s.floor / 25) * (foe.boss ? (again ? 1 : 15) : foe.chest ? 2 : foe.elite ? 4 : 1) * (foe.pack ? foe.pack * PACK_XP : 1) * (hazardOn(s) ? 1 + HAZ_PAY : 1);
    const before = heroLevel(s).lv;
    const xp = base * (1 + sk(s, 'xp') + masteryXp(s) + beastBonus(s, foe) + renoVal(s, 'xp') + (fxOnW(s, 'hat') ? 0.15 : 0) + powParty(s, 'xp')) * keeperMult(s);
    s.hxp += xp;
    const after = heroLevel(s).lv;
    if (after > before && events) events.push({ type: 'herolevel', lv: after, from: before, pts: pointsFor(after) - pointsFor(before) });
    return xp;
  }
  // Crafting XP (John, 2026-11-24): enchanting and merging gear also teach your hero. Worth a handful of kills at your
  // deepest floor, scaled by the same XP bonuses as kills.
  const CRAFT_XP = { ench: 8, merge: 6 };
  function craftXp(s, units, events, why) {
    if (!s.hero || !(units > 0)) return 0;
    const before = heroLevel(s).lv, xp = (1 + (s.maxFloorEver || s.floor) / 25) * units * (1 + sk(s, 'xp') + masteryXp(s) + powParty(s, 'xp')) * keeperMult(s);
    s.hxp += xp; const after = heroLevel(s).lv;
    if (after > before && events) events.push({ type: 'herolevel', lv: after, from: before, pts: pointsFor(after) - pointsFor(before) });
    events && events.push({ type: 'craftxp', xp, why });
    return xp;
  }
  // Total of one effect from your hero's tree, Grand War aura and character stats. It only counts while your hero is in the party.
  // Tonics from the Quartermaster: small timed buffs, one of each at a time; drinking again adds time up to an hour.
  const TONIC_CAP = 3600;
  // Sigils buy speed-ups only (John, 2026-11-23); combat tonics and Lantern Oil are gold only. perks.js IP charges the same.
  const ITEM_SIGILS = { draught: 10, t_gold: 20, t_loot: 20, t_xp: 15 };
  const TONICS = [
    { id: 't_fury',   name: 'Draught of Fury',     icon: 'sword',  k: 'pdps',  v: 0.15, min: 10, mult: 3,   desc: '+15% party damage for 10 minutes.' },
    { id: 't_bark',   name: 'Ironbark Tonic',      icon: 'shield', k: 'php',   v: 0.15, min: 10, mult: 3,   desc: '+15% party health for 10 minutes.' },
    { id: 't_mend',   name: 'Mender’s Brew',       icon: 'leaf',   k: 'pheal', v: 0.20, min: 10, mult: 2.5, desc: '+20% healing for 10 minutes.' },
    { id: 't_keen',   name: 'Keen-Eye Elixir',     icon: 'eye',    k: 'crit',  v: 0.05, min: 10, mult: 2.5, desc: '+5% critical hit chance for 10 minutes.' },
    { id: 't_gold',   name: 'Prospector’s Luck',   icon: 'coin',   k: 'gold',  v: 0.15, min: 15, mult: 4,   desc: '+15% gold for 15 minutes.' },
    { id: 't_loot',   name: 'Seeker’s Charm',      icon: 'key',    k: 'loot',  v: 0.15, min: 15, mult: 4,   desc: '+15% gear drops for 15 minutes.' },
    { id: 't_xp',     name: 'Scholar’s Ink',       icon: 'book',   k: 'xp',    v: 0.25, min: 15, mult: 3,   desc: '+25% hero XP for 15 minutes.' },
  ];
  const tonicById = id => TONICS.find(t => t.id === id) || XTONICS.find(t => t.id === id);
  const tonicLeft = (s, id, now) => Math.max(0, (((s.tonic || {})[id] || 0) - (now || Date.now())) / 1000);
  // Lantern Surge: whenever anyone buys a Sigil pack, every player gets +25% gold and +25% hero XP for a while (server clock, s.surge).
  const SURGE_FX = { gold: 0.25, xp: 0.25 };
  const surgeOn = s => !!(s && s.surge && s.surge > Date.now());
  function tonicVal(s, key) {
    const now = Date.now(); let t = (surgeOn(s) ? SURGE_FX[key] || 0 : 0) + (mercyXpOn(s, now) ? RESCUE_FX[key] || 0 : 0) + (mercyAidOn(s, now) ? AID_FX[key] || 0 : 0);
    if (!s.tonic) return t;
    for (const x of TONICS) if (x.k === key && (s.tonic[x.id] || 0) > now) t += x.v;
    for (const x of XTONICS) if (x.k === key && (s.tonic[x.id] || 0) > now) t += x.v;
    return t;
  }
  function drinkTonic(s, id, now) {
    now = now || Date.now(); const t = tonicById(id);
    if (!t || !s.items || !(s.items[id] > 0)) return false;
    if (tonicLeft(s, id, now) + t.min * 60 > TONIC_CAP + 1) return false;
    s.items[id]--; s.tonic = s.tonic || {};
    s.tonic[id] = Math.max(now, s.tonic[id] || 0) + t.min * 60000; qEv(s, 'tonic', { id }); return true;
  }
  // ---------- Companion traits ----------
  // Every story companion rolls three traits the first time they join (kept for good):
  //   a position trait (works while they march in one seat), a kinship trait (works while a given class is in the party),
  //   and a camp trait (works while they rest at the campfire). Rolls have three grades; values stay small.
  const TRAIT_FX = {
    pdps:  { n: 'party damage',  lo: 0.04, hi: 0.10 },
    php:   { n: 'party health',  lo: 0.04, hi: 0.10 },
    pheal: { n: 'healing',       lo: 0.05, hi: 0.12 },
    crit:  { n: 'crit chance',   lo: 0.01, hi: 0.03 },
    gold:  { n: 'gold',          lo: 0.04, hi: 0.10 },
    loot:  { n: 'gear drops',    lo: 0.04, hi: 0.10 },
  };
  const CAMP_TRAITS = {
    job:   { n: 'to their camp job', lo: 0.15, hi: 0.40 },
    train: { n: 'off training costs', lo: 0.02, hi: 0.05 },
    gold:  { n: 'gold',               lo: 0.03, hi: 0.06 },
    rest:  { n: 'faster healing at camp', lo: 0.20, hi: 0.50 },
  };
  const TRAIT_GRADE = ['Common', 'Fine', 'Rare'];
  const POS_TRAIT_NAME = ['Vanguard', 'Shieldmate', 'Anchor', 'Flanker', 'Rearguard'];
  const KIN_TRAIT_NAME = { tank: 'Shield-sworn', healer: 'Mercy-bound', rogue: 'Knife-friend', mage: 'Spell-touched', necro: 'Bone-kin', paladin: 'Dawn-sworn', ranger: 'Trail-friend', bard: 'Song-touched' };
  const CAMP_TRAIT_NAME = { job: 'Hard worker', train: 'Drillmaster', gold: 'Haggler', rest: 'Fire-tender' };
  function rollTrait(table, keys, r) {
    const k = keys[Math.floor(r() * keys.length)], g = r() < 0.6 ? 0 : r() < 0.75 ? 1 : 2, t = table[k];
    const v = t.lo + (t.hi - t.lo) * ((g + r()) / 3);
    return { k, g, v: Math.round(v * 1000) / 1000 };
  }
  function traitsOf(s, id, r) {
    if (!id || id === 'you' || isGuest(s, id) || !s.unlocked.includes(id)) return null;
    s.traits = s.traits || {};
    if (!s.traits[id]) {
      r = r || Math.random;
      const m = memberById(id);
      const pos = Object.assign(rollTrait(TRAIT_FX, Object.keys(TRAIT_FX), r), { at: Math.floor(r() * PARTY_SIZE) });
      const kin = Object.assign(rollTrait(TRAIT_FX, Object.keys(TRAIT_FX), r), { cls: CLASS_ORDER[Math.floor(r() * CLASS_ORDER.length)] });
      // healers get healing kinship, everyone else something they can use
      if (kin.k === 'pheal' && m.cls !== 'healer' && r() < 0.5) kin.k = 'php';
      s.traits[id] = { pos, kin, camp: rollTrait(CAMP_TRAITS, Object.keys(CAMP_TRAITS), r) };
    }
    return s.traits[id];
  }
  // Is each trait working right now?
  function traitState(s, id) {
    const t = traitsOf(s, id); if (!t) return null;
    const i = s.party.indexOf(id), seated = i >= 0;
    const kinOn = seated && s.party.some(x => x && x !== id && memberById(x).cls === t.kin.cls);
    return { t, pos: seated && i === t.pos.at, kin: kinOn, camp: !seated };
  }
  function traitVal(s, key) {
    if (!s.traits) return 0;
    let v = 0;
    for (const id of s.unlocked) {
      const t = s.traits[id]; if (!t) continue;
      const i = s.party.indexOf(id);
      if (i >= 0) {
        if (t.pos.k === key && i === t.pos.at) v += t.pos.v;
        if (t.kin.k === key && s.party.some(x => x && x !== id && memberById(x) && memberById(x).cls === t.kin.cls)) v += t.kin.v;
      } else if (key === 'gold' && t.camp.k === 'gold') v += t.camp.v;
    }
    return v;
  }
  // Camp traits that are not plain stats: training discount (party-wide) and job output / rest speed (own).
  function campTrait(s, k) { let v = 0; if (!s.traits) return 0; for (const id of s.unlocked) { const t = s.traits[id]; if (t && t.camp.k === k && !s.party.includes(id)) v += t.camp.v; } return v; }
  function traitText(kind, t) {
    const fx = (kind === 'camp' ? CAMP_TRAITS : TRAIT_FX)[t.k], pct = t.k === 'crit' ? '+' + (t.v * 100).toFixed(1) + '% ' : '+' + Math.round(t.v * 100) + '% ';
    if (kind === 'pos') return { name: POS_TRAIT_NAME[t.at], when: 'In the ' + POS_NAME[t.at].toLowerCase() + ' seat', fx: pct + fx.n, grade: TRAIT_GRADE[t.g] };
    if (kind === 'kin') return { name: KIN_TRAIT_NAME[t.cls], when: 'With a ' + CLASSES[t.cls].name.toLowerCase() + ' in the party', fx: pct + fx.n, grade: TRAIT_GRADE[t.g] };
    return { name: CAMP_TRAIT_NAME[t.k], when: 'Resting at camp', fx: (t.k === 'train' ? Math.round(t.v * 100) + '% ' : pct) + fx.n, grade: TRAIT_GRADE[t.g] };
  }
  function sk(s, key) { return skBase(s, key) + tonicVal(s, key) + traitVal(s, key) + enchVal(s, key); }
  function skBase(s, key) {
    if (!s.party.includes('you')) return 0;
    if (!s.skills) return auraVal(s, key) + statVal(s, key);
    return auraVal(s, key) + statVal(s, key) + (skTotals(s)[key] || 0);
  }
  // Skill totals by effect key, rebuilt only when the skills object, Kindling or class changes (v173: up to ~60 nodes).
  let skMemo = { o: null, kn: -1, c: null, t: {} };
  function skTotals(s) {
    const c = heroCls(s);
    if (skMemo.o === s.skills && skMemo.kn === s.kindling && skMemo.c === c && skMemo.n === Object.keys(s.skills).length) return skMemo.t;
    const t = {}, st = c && WEB[WEB_START(c)];
    if (st && !s.skills[st.id]) for (const [kk, vv] of st.fx) t[kk] = (t[kk] || 0) + vv;
    for (const id in s.skills) {
      const k = WEB[id], r = s.skills[id]; if (!k || !(r > 0) || (k.only && k.only !== c)) continue;
      if (k.fx) { for (const [kk, vv] of k.fx) t[kk] = (t[kk] || 0) + vv; }
      else if (k.k) t[k.k] = (t[k.k] || 0) + k.v * r;
    }
    skMemo = { o: s.skills, kn: s.kindling, c, n: Object.keys(s.skills).length, t };
    return t;
  }
  // Specialization abilities your hero has learned (only while your hero is in the party).
  function heroSpecs(s) {
    if (!s.skills || !s.party.includes('you')) return [];
    const c = heroCls(s); if (!c) return [];
    return specsLearned(s).filter(a => !(s.specOff && s.specOff[a.id])).slice(0, specSlots(s));
  }
  // Every ability the hero has learned, old ones first (v173); specSlots of them go on the bar.
  function specsLearned(s) {
    const c = heroCls(s); if (!c || !s.skills) return [];
    // v174 web: any ability node you hold, from any class's ground, your own class's first.
    return WEB_LIST.filter(k => k.ab && s.skills[k.id]).sort((a, b) => (a.cls !== c) - (b.cls !== c)).map(k => k.ab);
  }
  const specSlots = s => SPEC_SLOTS + (heroRar(s) === 'legendary' ? 1 : 0);
  // Bench or un-bench a learned ability. Benching frees a bar slot; un-benching only works while a slot is free.
  function toggleSpec(s, abId) {
    if (!specsLearned(s).some(a => a.id === abId)) return false;
    s.specOff = s.specOff || {};
    if (s.specOff[abId]) { if (heroSpecs(s).length >= specSlots(s)) return false; delete s.specOff[abId]; }
    else s.specOff[abId] = 1;
    return true;
  }
  const fxOn = (s, k, now) => { const f = s.fx && s.fx[k]; return f && f.until > now ? f.v : 0; };
  function castSpec(s, abId, now, events) {
    if (s.cc && ccOf(s, 'you', now)) { events && events.push({ type: 'ccblock', id: 'you', k: ccOf(s, 'you', now).k }); return false; }
    if (s.down.you || !lvl(s, 'you')) return false;
    const ab = heroSpecs(s).find(a => a.id === abId); if (!ab) return false;
    const key = 'you:' + ab.id, st = s.abil[key] || { readyAt: 0, until: 0 };
    if (st.readyAt > now) return false;
    if (!spendRes(s, 'you', SPEC_COST)) { events && events.push({ type: 'nores', id: 'you', k: resKind('you') }); return false; }
    st.readyAt = now + ab.cd * 1000 * (1 - Math.min(0.5, sk(s, 'cd')) * 0.5);
    st.until = now + abilityDuration(s, ab) * 1000; s.abil[key] = st; qEv(s, 'spec');
    const fx = ab.fx; s.fx = s.fx || {};
    for (const k of ['shield', 'vuln', 'fury', 'rally']) if (fx[k]) s.fx[k] = { v: fx[k], until: st.until };
    if (fx.pouch) { const g = Math.max(0, pipRate(s) * fx.pouch); s.gold += g; s.stats.goldEarned = (s.stats.goldEarned || 0) + g; events && events.push({ type: 'pouch', gold: g }); }
    if (fx.heal) healParty(s, fx.heal * pathHeal(s), true);
    if (fx.cleanse) { s.poison = {}; s.dots = {}; s.cc = {}; }
    if (fx.strip && s.foe) s.foe.ward = 0;
    let d = 0;
    if (fx.burst) { const c = CLASSES[heroCls(s)]; d = Math.max(c.dps, 1) * scale(s, 'you') * partyMult(s) * gearMult(s, 'you', 'dps') * (1 + sk(s, 'dps')) * fx.burst * (1 - hazCut(s, 'you', 'gloom')) * wbMult(s, 'you'); }
    events && events.push({ type: 'ability', id: 'you', cls: heroCls(s), name: ab.name, fx: ab.fx, dmg: d || undefined });
    if (d) damageFoe(s, d, now, null, events, 'you');
    return true;
  }
  function wantsSpec(s, ab, now) {
    const foe = s.foe; if (!foe || foe.chest) return false;
    const fx = ab.fx;
    if (fx.cleanse) return !!(s.poison && Object.keys(s.poison).length) || !!(s.dots && Object.keys(s.dots).length) || s.party.some(x => x && (s.hp[x] || 0) < maxHpOf(s, x) * 0.5);
    if (fx.strip) return foe.ward > 0 || foe.boss;
    if (fx.shield) return foe.boss || s.party.some(x => x && (s.hp[x] || 0) < maxHpOf(s, x) * 0.6);
    if (fx.heal) return s.party.some(x => x && (s.hp[x] || 0) < maxHpOf(s, x) * 0.6);
    return foe.boss || foe.hp > totalDps(s, now) * 3;
  }
  function skillSpent(s) { let t = 0; for (const id in (s.skills || {})) { const k = skillById(id); if (k) t += skillCost(k) * s.skills[id]; } return t; }
  // v174 web: a node is yours if learned, or if it is your own class's start.
  const webOwned = (s, id, c) => !!((s.skills || {})[id]) || id === WEB_START(c || heroCls(s));
  function canLearn(s, id) {
    const k = WEB[id], c = heroCls(s); if (!k || !c) return 'not';
    if (webOwned(s, id, c)) return 'max';
    if (!WEB_ADJ[id].some(q => webOwned(s, q, c))) return 'locked';
    if (k.t === 'k' && heroRar(s) === 'rare') return 'ascend';
    if ((s.kindling || 0) < skillCost(k)) return 'points';
    return 'ok';
  }
  function learnSkill(s, id) {
    if (canLearn(s, id) !== 'ok') return false;
    const k = WEB[id]; s.kindling -= skillCost(k); s.skills[id] = 1; qEv(s, 'learn'); return true;
  }
  // Cheapest chain of unlearned nodes from what you hold to id (id last), or null. Keystones on the way need Ascension.
  function webPath(s, id) {
    const c = heroCls(s); if (!WEB[id] || !c || webOwned(s, id, c)) return null;
    const asc = heroRar(s) !== 'rare'; if (WEB[id].t === 'k' && !asc) return null;
    const dist = { [id]: WEB[id].cost }, prev = {}, done = {}, q = [id];
    // search backwards from the target to the nearest owned node
    while (q.length) {
      q.sort((a, b) => dist[a] - dist[b]); const u = q.shift(); if (done[u]) continue; done[u] = 1;
      for (const v of WEB_ADJ[u]) {
        if (webOwned(s, v, c)) { const out = [u]; let w = u; while (prev[w]) { w = prev[w]; out.push(w); } return out; }
        const kv = WEB[v]; if (kv.t === 'k' && !asc) continue;
        const nd = dist[u] + kv.cost; if (dist[v] == null || nd < dist[v]) { dist[v] = nd; prev[v] = u; q.push(v); }
      }
    }
    return null;
  }
  const webPathCost = (s, id) => { const p = webPath(s, id); return p ? p.reduce((a, x) => a + WEB[x].cost, 0) : 0; };
  function learnPath(s, id) {
    const p = webPath(s, id); if (!p || (s.kindling || 0) < webPathCost(s, id)) return false;
    for (const x of p) if (!learnSkill(s, x)) return false;
    return true;
  }
  // v174: re-place an old per-class tree (v173 and before) on the web at the same cost; anything left unconnected
  // is refunded as Kindling. Returns the Kindling refunded, or -1 if there was nothing old to move.
  function webMigrate(s, c) {
    const old = s.skills || {}; if (!Object.keys(old).some(id => !WEB[id])) return -1;
    let spent = 0; const want = {};
    for (const id in old) {
      const k = WEB[id] || legacySkill(id), r = old[id] | 0; if (!k || !(r > 0)) continue;
      if (WEB[id]) { spent += k.cost; want[id] = 1; continue; }
      spent += skillCost(k) * Math.min(r, k.r || 1);
      const [cc, b, t] = id.split('.');
      if (b === 'x') { const n = +t; want[n < 2 ? 'w.' + cc + '.x.' + n : 'w.cr.' + cc + '.0'] = 1; }
      else if (/^\d$/.test(t)) { const tt = +t; if (tt < 2) for (let i = 0; i < Math.min(r, 3); i++) want['w.' + cc + '.' + b + '.' + (tt * 3 + i)] = 1; else want['w.' + cc + '.' + b + '.' + (tt + 4)] = 1; }
      else want['w.' + cc + '.' + b + '.' + t] = 1;
    }
    // keep only what links back to the start
    const keep = {}, q = [WEB_START(c)];
    while (q.length) { const u = q.pop(); for (const v of WEB_ADJ[u] || []) if (want[v] && !keep[v]) { keep[v] = 1; q.push(v); } }
    let used = 0; for (const id in keep) used += WEB[id].cost;
    s.skills = keep; s.kindling = (s.kindling || 0) + spent - used; s.webV = 1;
    return spent - used;
  }
  // Items in the pack. Gear someone is wearing lives on them, not in the pack.
  function packCount(s) { let n = 0; for (const it of s.bag) if (!wearer(s, it.uid)) n++; return n; }
  function resetSkills(s) { s.kindling = (s.kindling || 0) + skillSpent(s); s.skills = {}; }
  // Kindling earned by rekindling: 2 at the rekindle floor (75), plus 1 for every 10 floors deeper.
  // After a head start, only the floors climbed since the start count until the party is back near its best (headFull).
  function skillPointsFor(s) {
    if (s.maxFloor < REKINDLE_FLOOR) return 0;
    return headFull(s) ? 2 + Math.floor((s.maxFloor - REKINDLE_FLOOR) / 10) : Math.max(0, Math.floor((s.maxFloor - Math.max(s.headAt, REKINDLE_FLOOR)) / 10));
  }

  function embersFor(s) {
    const f = lootF(s.maxFloor);
    if (f < REKINDLE_FLOOR) return 0;
    // v174 (John, 9 Dec 2026, Kyvia's NP+2 feedback "Embers don't feel impactful"): NP+ Rekindles pay (1 + tier)
    // times the Embers. Embers add linearly, so a 90-Ember Rekindle at 2,000 Embers was +4.4%; at NP+2 it is now +13%.
    const raw = x => Math.pow(Math.max(0, x - 60), 1.25);
    return Math.floor((raw(f) - (headFull(s) ? 0 : raw(s.headAt))) / 10 * (1 + relicVal(s, 'heart')) * (1 + npTier(s)) * (1 + ((pathOf(s) || {}).ember || 0)));
  }
  // ---------- Head start (v175, John, 23 Dec 2026, Kyvia's Discord ask) ----------
  // A Rekindle can begin the next descent deeper for Kindling: 1 per HEAD_STEP floors skipped, at most half the deepest
  // floor of this playthrough, always the first floor of a region. Without the rule below a player could start at floor
  // 151 and Rekindle again at once for floor 151's Embers, so a head-start descent pays in full only from HEAD_FULL of the
  // deepest floor; before that it pays for the floors climbed since the start. (Sim: +34% to +52% Embers an hour; at 0.9 a
  // veteran who Rekindles short of their record earned 24% less than with no head start.) Not in Hardcore: power level 1 on a deep
  // floor would cost the whole party its gear.
  const HEAD_STEP = 10, HEAD_MAX = 0.5, HEAD_FULL = 0.7;
  const headFull = s => !(s.headAt > 1) || s.maxFloor >= headGoal(s);
  const headGoal = s => Math.ceil(HEAD_FULL * (s.maxFloorEver || 1));
  const headCost = f => Math.ceil((f - 1) / HEAD_STEP);
  const headFloor = (s, k) => Math.max(1, Math.min(floorCap(s), Math.floor((s.maxFloorEver || 1) * k / 10) * 10 + 1));
  const headKindling = s => (s.kindling || 0) + skillPointsFor(s);
  // The choices the Rekindle window shows: floor 1, about a quarter and about half of the deepest floor.
  function headStarts(s) {
    if (s.hc) return [1];
    return [1, headFloor(s, HEAD_MAX / 2), headFloor(s, HEAD_MAX)].filter((f, i, a) => a.indexOf(f) === i && f <= HEAD_MAX * (s.maxFloorEver || 1) + 1);
  }


  // ---------- gear ----------
  // Item types. A robe is a chest piece that also covers the legs.
  const SLOTS = ['main', 'off', 'head', 'neck', 'chest', 'robe', 'legs', 'feet', 'ring'];
  // Where gear is worn. The second trinket and rings 2 to 5 are unlocked per character with Kindling.
  const POS = ['main', 'off', 'head', 'neck', 'neck2', 'chest', 'legs', 'feet', 'ring1', 'ring2', 'ring3', 'ring4', 'ring5'];
  const SLOT_NAME = { main: 'Main hand', off: 'Offhand', head: 'Helmet', neck: 'Trinket', neck2: 'Trinket', chest: 'Chest', robe: 'Robe', legs: 'Legs', feet: 'Feet', ring: 'Ring', ring1: 'Ring', ring2: 'Ring', ring3: 'Ring', ring4: 'Ring', ring5: 'Ring' };
  const CLOTH = { healer: 1, mage: 1, necro: 1 };
  const posType = p => p === 'neck2' ? 'neck' : p.slice(0, 4) === 'ring' ? 'ring' : p;
  const fitsPos = (type, pos) => type === posType(pos) || (type === 'robe' && pos === 'chest');
  const BASES = {
    tank:   { main: "Warden's Mace",  off: 'Tower Shield',  head: 'Iron Helm',          neck: 'Tower Sigil',        chest: 'Bulwark Plate',     legs: 'Plated Greaves',     feet: 'Ironshod Boots',    ring: 'Signet of the Hold' },
    healer: { main: 'Willow Staff',   off: 'Tome of Light',    head: 'Wayfarer Circlet', neck: 'Censer Charm',       chest: 'Linen Vestment',    robe: 'Mossweave Robe',     legs: 'Linen Leggings',    feet: 'Wayfarer Sandals',   ring: 'Mossstone Ring' },
    rogue:  { main: 'Twin Fangs',     off: 'Parrying Dagger', head: 'Shadow Hood',      neck: 'Lucky Coin Chain',   chest: 'Shadowhide Jerkin', legs: 'Quiet Breeches',     feet: 'Soft Boots',        ring: 'Cutpurse Ring' },
    mage:   { main: 'Emberwood Wand', off: 'Focus Orb',     head: 'Scholar Circlet',    neck: 'Focus Prism',        chest: 'Cinder Vest',       robe: 'Cinderweave Robe',   legs: 'Ashen Leggings',    feet: 'Ember-step Slippers', ring: 'Spark Ring' },
    paladin: { main: 'Dawn Hammer',   off: 'Sunburst Shield', head: 'Gilded Helm',      neck: 'Dawn Medallion',     chest: 'Gilded Breastplate', legs: 'Gilded Greaves',    feet: 'Pilgrim Sabatons',  ring: 'Oathband' },
    ranger: { main: 'Yew Longbow',    off: 'Hide Quiver',   head: 'Trailhood',          neck: 'Hawk Feather Cord',  chest: 'Forester Jerkin',   legs: 'Forester Breeches', feet: 'Quietstep Boots',   ring: 'Bowstring Ring' },
    bard:   { main: 'Traveller’s Lute', off: 'Songbook',    head: 'Feathered Cap',      neck: 'Tuning Fork',        chest: 'Patchwork Doublet', legs: 'Striped Hose',      feet: 'Dancing Shoes',     ring: 'Silver Plectrum' },
    necro:  { main: 'Bone Scepter',   off: 'Grim Tome',     head: 'Skull Cowl',         neck: 'Cracked Phylactery', chest: 'Grave Harness',     robe: 'Gravecloth Shroud',  legs: 'Bone-laced Leggings', feet: 'Grave Walkers',   ring: 'Bone Ring' },
  };
  // How much of an item's power goes to damage and to health. Healers turn their damage share into healing too.
  const WEIGHT = { main: { dps: 1, hp: 0 }, off: { dps: 0.4, hp: 0 }, head: { dps: 0, hp: 0.4 }, neck: { dps: 0.5, hp: 0.5 }, chest: { dps: 0, hp: 1 }, robe: { dps: 0.2, hp: 1.5 }, legs: { dps: 0, hp: 0.5 }, feet: { dps: 0.2, hp: 0.2 }, ring: { dps: 0.25, hp: 0 } };
  const weightOf = it => it.slot === 'off' && tyOf(it) === 'shield' ? { dps: 0, hp: 0.5 } : WEIGHT[it.slot];
  // Item types (John, 2026-11-24: "make it like an actual dungeon crawler system... give them a purpose"). Weapons and
  // off-hands have a type with its own job; armour goes by weight; rings and trinkets fit anyone. `cls` lists who can
  // use it; `fx` are per-wearer bonuses (crit and power raise the wearer's damage, boss only against bosses and guardians,
  // heal the wearer's healing, then the old per-wearer keys leech, block, def, regen, dodge). Class sets, Legendary sets
  // and the Goblin's sack stay tied to the class they were made for.
  const ITYPES = {
    sword:       { name: 'Sword',           slot: 'main', cls: ['tank', 'rogue', 'paladin'], fx: { leech: 0.02 },               txt: '+2% life steal' },
    dagger:      { name: 'Dagger',          slot: 'main', cls: ['rogue'],                    fx: { crit: 0.05 },                txt: '+5% critical hits' },
    mace:        { name: 'Mace',            slot: 'main', cls: ['tank', 'healer', 'paladin'], fx: { boss: 0.08 },                txt: '+8% damage to bosses and guardians' },
    morningstar: { name: 'Morningstar',     slot: 'main', cls: ['tank'],                     fx: { power: 0.15 },               txt: 'Hardest hitter: +15% damage' },
    staff:       { name: 'Staff',           slot: 'main', cls: ['healer', 'mage'],           fx: { power: 0.1, heal: 0.1 },     txt: '+10% healing or spell power' },
    wand:        { name: 'Wand',            slot: 'main', cls: ['mage', 'necro'],            fx: { regen: 0.1, crit: 0.03 },    txt: '+10% mana regen, +3% critical hits' },
    scepter:     { name: 'Scepter',         slot: 'main', cls: ['necro', 'healer'],          fx: { power: 0.1, heal: 0.1 },     txt: '+10% ability power' },
    shield:      { name: 'Shield',          slot: 'off',  cls: ['tank', 'paladin'],          fx: { block: 0.04 },               txt: '+4% block' },
    parry:       { name: 'Parrying dagger', slot: 'off',  cls: ['rogue'],                    fx: { dodge: 0.03 },               txt: '+3% dodge' },
    tome:        { name: 'Tome',            slot: 'off',  cls: ['healer', 'necro'],          fx: { heal: 0.08, leech: 0.02 },   txt: '+8% healing and life drain' },
    orb:         { name: 'Orb',             slot: 'off',  cls: ['mage'],                     fx: { crit: 0.04 },                txt: '+4% critical hits' },
    bow:         { name: 'Bow',             slot: 'main', cls: ['ranger'],                   fx: { crit: 0.05 },                txt: '+5% critical hits' },
    crossbow:    { name: 'Crossbow',        slot: 'main', cls: ['ranger'],                   fx: { boss: 0.12 },                txt: '+12% damage to bosses and guardians' },
    quiver:      { name: 'Quiver',          slot: 'off',  cls: ['ranger'],                   fx: { power: 0.05, regen: 0.05 },  txt: '+5% damage, +5% stamina regen' },
    lute:        { name: 'Lute',            slot: 'main', cls: ['bard'],                     fx: { regen: 0.1, power: 0.08 },   txt: '+8% damage, +10% mana regen' },
    drum:        { name: 'Drum',            slot: 'main', cls: ['bard'],                     fx: { boss: 0.12 },                txt: '+12% damage to bosses and guardians' },
    songbook:    { name: 'Songbook',        slot: 'off',  cls: ['bard'],                     fx: { crit: 0.04 },                txt: '+4% critical hits' },
    plate:       { name: 'Plate',           slot: 'armor', cls: ['tank', 'paladin'],         fx: { def: 0.01 },                 txt: '+1% defense' },
    leather:     { name: 'Leather',         slot: 'armor', cls: ['rogue', 'ranger', 'bard'], fx: { dodge: 0.01 },               txt: '+1% dodge' },
    cloth:       { name: 'Cloth',           slot: 'armor', cls: ['healer', 'mage', 'necro'], fx: { regen: 0.03 },               txt: '+3% mana regen' },
    jewel:       { name: 'Jewellery',       slot: 'jewel', cls: null,                        fx: {},                            txt: '' },
  };
  const TY_MAIN = { tank: ['mace', 'sword', 'morningstar'], healer: ['staff', 'mace', 'scepter'], rogue: ['dagger', 'sword'], mage: ['wand', 'staff'], necro: ['scepter', 'wand'], paladin: ['mace', 'sword'], ranger: ['bow', 'crossbow'], bard: ['lute', 'drum'] };
  const TY_OFF = { tank: ['shield'], healer: ['tome'], rogue: ['parry'], mage: ['orb'], necro: ['tome'], paladin: ['shield'], ranger: ['quiver'], bard: ['songbook'] };
  const TY_ARMOR = { tank: 'plate', rogue: 'leather', healer: 'cloth', mage: 'cloth', necro: 'cloth', paladin: 'plate', ranger: 'leather', bard: 'leather' };
  function tyOf(it) {
    if (!it) return null;
    if (it.ty && ITYPES[it.ty]) return it.ty;
    if (it.slot === 'ring' || it.slot === 'neck') return 'jewel';
    if (it.slot === 'main') return TY_MAIN[it.cls] ? TY_MAIN[it.cls][0] : 'sword';
    if (it.slot === 'off') return TY_OFF[it.cls] ? TY_OFF[it.cls][0] : 'shield';
    return TY_ARMOR[it.cls] || 'cloth';
  }
  const classLocked = it => !!(it.set || it.wb != null || it.gob || it.rar === 'goblin');
  // Which classes can use an item: null means everyone.
  const usersOf = it => classLocked(it) ? [it.cls] : it.rset != null || it.aset || (it.pw && RECIPE_BY[it.pw] && !RECIPE_BY[it.pw].cls) ? null : (ITYPES[tyOf(it)] || {}).cls || null; // region sets, alliance sets and any-class recipes fit everyone
  const usable = (cls, it) => { const u = usersOf(it); return !u || u.includes(cls); };
  // Old saves used weapon, armor and trinket.
  function normItem(it) {
    if (!it) return it;
    if (it.slot === 'weapon') it.slot = 'main';
    else if (it.slot === 'armor') it.slot = CLOTH[it.cls] && !it.set ? 'robe' : 'chest';
    else if (it.slot === 'trinket') it.slot = 'neck';
    if (it.wb != null && it.rar === 'legend') it.rar = 'mythic'; // v125: world boss gear is Mythic, above Legendary
    if (!it.ty || !ITYPES[it.ty]) it.ty = tyOf(Object.assign({}, it, { ty: null }));
    if (it.hs && !hsFits(it)) delete it.hs;
    if (typeof it.en !== 'string') { if (it.uid) rollEnch(it, seeded(it.uid)); else it.en = ''; }
    else if (enchList(it).length > sockets(it) || !/^([a-m][0-9])*$/.test(it.en)) it.en = enchStr(enchList(it).slice(0, sockets(it)));
    return it;
  }
  const RARITY = [
    { id: 'common', name: 'Common', pct: 0.04, w: 60, prefix: '' },
    { id: 'fine',   name: 'Fine',   pct: 0.08, w: 28, prefix: 'Keen ' },
    { id: 'rare',   name: 'Rare',   pct: 0.14, w: 10, prefix: 'Runed ' },
    { id: 'epic',   name: 'Epic',   pct: 0.24, w: 2,  prefix: 'Lantern-blessed ' },
    { id: 'set',    name: 'Set',    pct: 0.18, w: 0,  prefix: '' },
    { id: 'goblin', name: 'Goblin', pct: 0.26, w: 0,  prefix: '' },
    { id: 'legend', name: 'Legendary', pct: 0.34, w: 0, prefix: '' },
    { id: 'mythic', name: 'Mythic', pct: 0.5, w: 0, prefix: '' },
  ];
  // Region sets (John, 2026-11-23): every region of the Deep drops its own four-piece armor set, for any class.
  // Pieces only drop on that region's floors and only rarely (guardians are the best bet), so a full set is a long
  // grind. Bonuses are flat percentages that never fall behind item level, so a finished set lasts through rekindles.
  // Region pieces are bound to the Hold: they cannot be sold or sent. Stored on the item as rset (region index).
  // k is the two-piece stat: dps, hp, heal (healing for healers, health for everyone else) or gold (whole party).
  const REGION_SETS = [
    { word: 'Wickwarden',   name: 'The Wickwarden’s Watch',  k: 'gold', lore: 'Worn by the cellar-keepers who trimmed the first lantern’s wick.' },
    { word: 'Mosswater',    name: 'Mosswater Shroud',          k: 'hp',   lore: 'Grave-cloth that never quite dries, and never quite tears.' },
    { word: 'Glowcap',      name: 'Glowcap Regalia',           k: 'heal', lore: 'Spun from the fungus that sings. It still hums, softly, when someone is hurt.' },
    { word: 'Saltbone',     name: 'Saltbone Bulwark',          k: 'hp',   lore: 'Plates cut from the bones of the galleries, cured hard in brine.' },
    { word: 'Cinderforged', name: 'Cinderforged Panoply',      k: 'dps',  lore: 'Hammered on Furnace-Heart’s own anvil. It runs warm in any cold.' },
    { word: 'Brinechoir',   name: 'Brinechoir Vestments',      k: 'heal', lore: 'The Sunken Magister’s choir wore these. They still smell of the tide.' },
    { word: 'Rootbound',    name: 'Rootbound Bark',            k: 'hp',   lore: 'Grown, not made, from the Root Mother’s sweeter years.' },
    { word: 'Starless',     name: 'Starless Raiment',          k: 'dps',  lore: 'Cut from the dark of the Vault. Light slides off it.' },
    { word: 'Glasswrought', name: 'Glasswrought Mail',         k: 'dps',  lore: 'Prism-scale armor from the Glass Regent’s court. It throws rainbows when struck.' },
    { word: 'Ironvow',      name: 'Ironvow Plate',             k: 'hp',   lore: 'Marshal Ironvow’s guard swore never to retreat. The plate remembers.' },
    { word: 'Sluicewarden', name: 'Sluicewarden Garb',         k: 'heal', lore: 'Waders and oilcloth from the keepers of the Weeping Aqueduct.' },
    { word: 'Marrowgrove',  name: 'Marrowgrove Harvest',       k: 'gold', lore: 'The Orchard Keeper paid her pickers in bone-white silver. Some of it is sewn in here.' },
    { word: 'Stormglass',   name: 'Stormglass Array',          k: 'dps',  lore: 'Charged crystal set in brass. Hair stands on end near it.' },
    { word: 'Warhost',      name: 'Warhost Trappings',         k: 'dps',  lore: 'Three banners stitched into one coat. Every alliance claims it was theirs first.' },
    { word: 'Lampmother',   name: 'The Lampmother’s Embrace',  k: 'hp',   lore: 'What she wore at the Threshold, before the lantern was lit.' },
    { word: 'Wickless',     name: 'The Wickless Vigil',        k: 'hp',   lore: 'Soot-black plate worn by the stair-keepers after the lantern guttered. It holds heat like a banked fire.' },
    { word: 'Gutterlight',  name: 'Gutterlight Livery',        k: 'gold', lore: 'The amber livery of the Hall Wardens. Light still pools in its folds.' },
    { word: 'Lockwarden',   name: 'Lockwarden’s Oilskins',     k: 'heal', lore: 'Waxed and brass-buckled. The water slides off it, and so do most blows.' },
    { word: 'Cantor',       name: 'Cantor’s Vestments',        k: 'heal', lore: 'Gold-threaded robes that hum one note when the wearer is hurt.' },
    { word: 'Ashcourt',     name: 'Ashcourt Regalia',          k: 'dps',  lore: 'Court finery from a court that burned. It still looks splendid, which annoys everyone.' },
    { word: 'Wardwright',   name: 'The Wardwright’s Apron',    k: 'hp',   lore: 'Carved all over with half-finished wards. Each one finishes itself, slowly, as you wear it.' },
    { word: 'Nightbloom',   name: 'Nightbloom Garland',        k: 'gold', lore: 'Woven from flowers that only open in the dark. It smells wonderful and makes treasure easy to find.' },
    { word: 'Rootgate',     name: 'Rootgate Bark',             k: 'hp',   lore: 'Cut from the great root where it meets the Nexus. It is warm, and very faintly, it beats.' },
    { word: 'Vanguard',     name: 'Vanguard Harness',          k: 'dps',  lore: 'The first armour down the Marching Stair. Every dent is a story somebody else tells.' },
    { word: 'Tribanner',    name: 'Tri-banner Coat',           k: 'dps',  lore: 'Three alliances’ colours sewn into one coat. Wear it and nobody is sure whether to shoot.' },
    { word: 'Lenswright',   name: 'Lenswright’s Array',        k: 'dps',  lore: 'Polished Rift-glass set in silver. It bends light into every strike.' },
    { word: 'Tidewrack',    name: 'Tidewrack Slickers',        k: 'heal', lore: 'Tarred coats from the Tide’s docks. They keep the cold out and the healing in.' },
    { word: 'Twofold',      name: 'The Twofold Road',          k: 'hp',   lore: 'Half of it looks like it is going one way. The other half disagrees.' },
    { word: 'Archivist',    name: 'Archivist’s Mantle',        k: 'heal', lore: 'Ink-stained robes from the Sealed Library. The footnotes are the best part.' },
    { word: 'Tallyman',     name: 'The Tallyman’s Ledger',     k: 'gold', lore: 'Every coin it touches gets counted twice, and the second count is always in your favour.' },
    { word: 'Undercellar',  name: 'Undercellar Barricade',     k: 'hp',   lore: 'Patched together from barrels and lantern iron the night the Tide broke through.' },
    { word: 'Surgeborn',    name: 'Surgeborn Raiment',         k: 'dps',  lore: 'Spun from the first light of the surge. It crackles when you move.' },
    { word: 'Hushed',       name: 'The Hushed Shroud',         k: 'heal', lore: 'Woven in the Unlit’s Throat. Nothing you do in it makes a sound.' },
    { word: 'Oathbound',    name: 'Oathbound Plate',           k: 'hp',   lore: 'Every Covenant oath ever sworn, hammered into one suit. It does not bend.' },
    { word: 'Haloed',       name: 'Haloed Vestments',          k: 'dps',  lore: 'Climbing robes from the Ascendant Ladder. A little halo follows the wearer about.' },
    { word: 'Gullet',       name: 'Gullet-Hide Hoard',         k: 'gold', lore: 'Leather from something the Tide swallowed. The pockets are much deeper than they look.' },
    { word: 'Lanternkeep',  name: 'The Lanternkeeper’s Watch', k: 'heal', lore: 'Mercy Corps green, stitched with a lantern for every bearer brought home.' },
    { word: 'Wayfarer',     name: 'Wayfarer’s Freedom',        k: 'gold', lore: 'Travelling clothes that belong to no alliance. They have never once paid a toll.' },
    { word: 'Nexusroot',    name: 'Nexusroot Panoply',         k: 'dps',  lore: 'Armour grown, not forged, from the Nexus root. It hums with the song every alliance wants.' },
    { word: 'Nyxheart',     name: 'The Nyx Heart’s Mantle',    k: 'hp',   lore: 'What remains of the Heart after the Breaking. It is warm, and it is yours.' },
  ];
  const RSET_SLOTS = ['head', 'chest', 'legs', 'feet'];
  // World boss Legendaries (John, 2026-11-24): each world boss has its own four-piece Legendary set. After an event the
  // server draws one winner (if a Legendary drops) and every boss shard among everyone who fought, one ticket per whole
  // point of boss score (infra/lambda/loot.js). Shards of that boss upgrade its pieces; they trade on the shard market.
  // Pieces are bound to the winner. Stored on the item as wb (boss index, same order as WB_NAMES) and rar 'legend'.
  const WB_SETS = [
    { word: 'Colossus',  name: 'Regalia of the Rift Colossus',  k: 'hp',   piece: { main: 'Crystal Maul',  chest: 'Riftplate',    ring: 'Signet',  neck: 'Heartstone' }, lore: 'Cut from the void crystal of the giant itself. It hums when the Rift stirs.' },
    { word: 'Sovereign', name: 'The Hollow Sovereign’s Court',  k: 'dps',  piece: { main: 'Scepter-Blade', chest: 'Mantle',       ring: 'Crown-Ring', neck: 'Torc' }, lore: 'The Sovereign ruled nothing but echoes. Its court regalia still answers to a command.' },
    { word: 'Nyxmaw',    name: 'Maw-Tooth Panoply',              k: 'heal', piece: { main: 'Fang',          chest: 'Hide',         ring: 'Coil',    neck: 'Tooth' }, lore: 'Pulled from the Maw of the Nyx. It mends what it once would have devoured.' },
    { word: 'Leviathan', name: 'Ashen Leviathan’s Hoard',        k: 'gold', piece: { main: 'Harpoon',       chest: 'Scaleguard',   ring: 'Band',    neck: 'Pearl' }, lore: 'Treasure from the belly of the ash-whale, still warm, still smelling of smoke.' },
    // v125: the Golden Loot Goblin's rings (NP+ only, never from a world boss or the Rift Gate). Five rings, one per
    // ring slot, each with its own power (GG_RINGS); set bonuses in wbBonus. Upgraded with Gilded shards (shards[GG]).
    { word: 'Gilded', name: 'The Golden Goblin’s Hoard', k: 'gg', piece: { ring: 'Ring' }, lore: 'Every ring still smells faintly of mimic. The goblin bit each one to check it was real.' },
  ];
  const GG = 4, WB_BOSSES = 4, GG_DUP = 10;
  const GG_RINGS = [
    { name: 'Grinning Band', fx: 'Party buff: +5% damage' },
    { name: 'Coinbiter Loop', fx: 'Party buff: +3% critical chance' },
    { name: 'Gilt-Tooth Ring', fx: 'Party buff: +5% health' },
    { name: 'Pickpocket’s Coil', fx: 'Party buff: +10% gear finds' },
    { name: 'Goblin King’s Signet', fx: 'Party buff: the Loot Goblin can never steal from your pack' },
  ];
  const GG_TWO = 0.1, GG_THREE = 0.1, GG_FIVE = 0.25;
  const WB_SLOTS = ['main', 'chest', 'ring', 'neck'];
  // v125 (John, 25 Nov 2026): boss gear is Mythic, above Legendary: rare, slow to finish and much stronger than anything
  // else. Upgrades cost twice the shards (110 to reach +10), and each boss only comes round every fourth weekend.
  const WB_PCT = 0.5, WB_TWO = { hp: 0.2, dps: 0.2, heal: 0.2, gold: 0.3 }, WB_FOUR = 0.45;
  const wbUpCost = it => 2 * ((it.up || 0) + 1); // boss shards of that boss to raise a Mythic one level
  const RSET_PIECE = {
    plate:   { head: 'Helm', chest: 'Hauberk',  legs: 'Greaves',   feet: 'Sabatons' },
    leather: { head: 'Hood', chest: 'Jerkin',   legs: 'Breeches',  feet: 'Boots' },
    cloth:   { head: 'Cowl', chest: 'Vestment', legs: 'Leggings',  feet: 'Slippers' },
  };
  const rsetPiece = it => RSET_PIECE[it.cls === 'tank' || it.cls === 'paladin' ? 'plate' : TY_ARMOR[it.cls] === 'leather' ? 'leather' : 'cloth'][it.slot];
  // Two-piece and four-piece bonuses grow with the region's depth. They multiply the wearer's gear bonus.
  const rsetTwo = i => Math.round((REGION_SETS[i].k === 'gold' ? 15 : 8) + i) / 100;
  const rsetFour = i => Math.round(15 + 2 * i) / 100;
  const RSET_PCT = 0.22;
  const regionIndex = f => Math.floor((f - 1) / 10) % BIOMES.length;
  const regionSetAt = f => { const i = regionIndex(f); return i < REGION_SETS.length ? i : -1; };
  // Loot Goblin brag item: a tiny chance on every goblin kill. Party-wide gold find while worn.
  const GOBLIN_SACK_CHANCE = 0.0005, GOBLIN_SACK_GOLD = 0.15;
  const SETS = [
    { id: 'vigil',  cls: 'tank',   name: "Gravewarden's Vigil", pieces: { main: 'Vigil Hammer', chest: 'Vigil Mail', neck: 'Vigil Lantern' },
      two: '+20% health for the wearer', three: 'The wearer’s Shield Wall lasts twice as long', lore: 'Forged for the first Gravewarden, who swore no one would be left behind in the dark.' },
    { id: 'grace',  cls: 'healer', name: "Rootmother's Grace", pieces: { main: 'Grace Bough', chest: 'Grace Bark Robe', neck: 'Grace Seed' },
      two: '+25% healing for the wearer', three: 'Party buff: the wearer’s Lantern Hymn lifts every fallen ally', lore: 'Before the roots went sour, the Root Mother mended anything that bled. Some of her kindness stayed in the wood.' },
    { id: 'night',  cls: 'rogue',  name: "Kestrel's Night", pieces: { main: 'Nightfang', chest: 'Night Cowl', neck: 'Night Coin' },
      two: '+10% dodge for the wearer', three: 'The wearer’s Backstab recovers 40% faster', lore: 'Kestrel swears she did not steal these. Varga swears she did.' },
    { id: 'regalia',cls: 'mage',   name: 'Ashcombe Regalia', pieces: { main: 'Ashcombe Rod', chest: 'Ashcombe Mantle', neck: 'Ashcombe Ember' },
      two: '+25% damage for the wearer', three: 'The wearer’s Ember Storm burns at 6x instead of 4x', lore: 'The robes of the Ashcombe line of fire-scholars. Wren’s master wore them last.' },
    { id: 'crown',  cls: 'necro',  name: 'The Hollow Crown', pieces: { main: 'Hollow Scepter', chest: 'Hollow Regalia', neck: 'Hollow Crown' },
      two: '+30% damage for the wearer’s skeletons', three: 'The wearer’s Raise Dead calls 2 more skeletons', lore: 'A king’s regalia, left in the Vault when its owner was fed to the lantern.' },
    { id: 'dawn',   cls: 'paladin', name: 'Oath of the First Dawn', pieces: { main: 'Dawnbreaker', chest: 'Dawnplate', neck: 'Dawn Reliquary' },
      two: '+20% healing for the wearer', three: 'Party buff: the wearer’s Oath of Dawn shields the party from 45% of damage instead of 30%', lore: 'Worn by the knights who carried the first lantern down, before anyone knew what it was for.' },
    { id: 'trail',  cls: 'ranger', name: 'The Long Trail', pieces: { main: 'Pathfinder’s Bow', chest: 'Trailworn Leathers', neck: 'Wayfinder’s Compass' },
      two: '+20% damage for the wearer', three: 'Party buff: the wearer’s Marked Volley marks for 25% instead of 15%', lore: 'Made for the scouts who mapped the stair by torchlight. The compass points down, always, and nobody has fixed it.' },
    { id: 'troupe', cls: 'bard',   name: 'The First Troupe', pieces: { main: 'Hearthsong Lute', chest: 'Motley of the Troupe', neck: 'Bell of the Last Call' },
      two: '+25% damage for the wearer', three: 'Party buff: the wearer’s Crescendo lifts the song to 4 times instead of 3', lore: 'Six players went down with the first bearers to keep their spirits up. The songs came back even when the players did not.' },
  ];
  // Job sets help a companion's camp job. They drop rarely from guardians and chests from floor 20.
  const JOB_SETS = {
    forage:   { name: 'The Forager’s Kit',       pieces: { head: 'Forager’s Wide Hat',       feet: 'Forager’s Trail Boots',  ring: 'Forager’s Acorn Ring' } },
    smith:    { name: 'Runesmith’s Regalia',     pieces: { head: 'Runesmith’s Glass Visor',  feet: 'Runesmith’s Forge Boots', ring: 'Runesmith’s Etched Band' } },
    herb:     { name: 'The Herbalist’s Satchel', pieces: { head: 'Herbalist’s Sunhat',       feet: 'Mossfoot Sandals',       ring: 'Sprig of Rue Ring' } },
    armor:    { name: 'The Armorer’s Bench',     pieces: { head: 'Armorer’s Work Cap',       feet: 'Hobnail Boots',          ring: 'Armorer’s Thimble' } },
    prospect: { name: 'Prospector’s Luck',       pieces: { head: 'Prospector’s Candle Cap',  feet: 'Streamwader Boots',      ring: 'Gold-dust Ring' } },
    lamp:     { name: 'The Lamplighter’s Vigil', pieces: { head: 'Lamplighter’s Hood',       feet: 'Wickwalker Slippers',    ring: 'Ember Wick Ring' } },
  };
  const JOB_SET_TWO = 0.4, JOB_SET_THREE = 1.0;
  // Rare job affixes: a few pieces of gear also help one camp job when the wearer works it.
  const AFFIX_CHANCE = { fine: 0.02, rare: 0.06, epic: 0.15 };
  const GEAR_CAP = 40, BAG_STEP = 10, BAG_UPS_MAX = 6;
  let uidSeq = 0;
  // v181: Fine and Rare forged gear carries Epic stats, so its power is not paid for with a weak piece (infra/lambda/save.js
  // still counts them as Fine and Rare for the gear rating on the Hall of Fame).
  const FORGE_AS = { fine: 'epic', rare: 'epic' };
  const gearPct = it => (it.wb != null ? WB_PCT : it.rset != null || it.aset ? RSET_PCT : RARITY.find(r => r.id === (it.pw && FORGE_AS[it.rar] || it.rar)).pct) * (1 + 0.03 * it.ilvl) * (1 + 0.2 * it.up);
  // What an item adds, as [label, fraction] pairs.
  function itemStats(it) {
    const p = gearPct(it), w = weightOf(it), out = [];
    if (w.dps) { out.push(['Damage', p * w.dps]); if (it.cls === 'healer') out.push(['Healing', p * w.dps]); }
    if (w.hp) out.push(['Health', p * w.hp]);
    return out;
  }
  const itemScore = it => { const w = weightOf(it); return gearPct(it) * (w.dps + w.hp); };
  function gearName(it) {
    if (it.rar === 'goblin') return 'Loot Goblin’s Sack';
    if (recipeOf(it)) return recipeOf(it).name;
    if (it.wb === GG && GG_RINGS[it.gr]) return GG_RINGS[it.gr].name;
    if (it.cu && curioById(it.cu)) return curioById(it.cu).name;
    if (it.wb != null && WB_SETS[it.wb]) return WB_SETS[it.wb].word + ' ' + WB_SETS[it.wb].piece[it.slot === 'robe' ? 'chest' : it.slot];
    if (it.rset != null && REGION_SETS[it.rset]) return REGION_SETS[it.rset].word + ' ' + rsetPiece(it);
    if (it.aset && ALLY_SETS[it.aset]) return ALLY_SETS[it.aset].word + ' ' + rsetPiece(it);
    if (it.jset) return JOB_SETS[it.jset].pieces[it.slot];
    if (it.set) return SETS.find(x => x.id === it.set).pieces[it.slot];
    return (HAZ_BY[it.wr] ? HAZ_BY[it.wr].ward + ' ' : '') + RARITY.find(r => r.id === it.rar).prefix + baseName(it);
  }
  // A weapon whose type is not its class's usual one gets that type's own name (a tank's Morningstar, a rogue's Sword).
  const TY_BASE = { sword: { tank: 'Knight’s Longsword', rogue: 'Duelist’s Sabre', paladin: 'Oathsworn Blade' }, crossbow: { ranger: 'Ironwood Crossbow' }, drum: { bard: 'Marching Drum' }, mace: { healer: 'Pilgrim’s Mace' }, morningstar: { tank: 'Iron Morningstar' }, staff: { mage: 'Ashwood Staff' }, wand: { necro: 'Bone Wand' }, scepter: { healer: 'Sunlit Scepter' } };
  const baseName = it => (TY_BASE[it.ty] && TY_BASE[it.ty][it.cls]) || BASES[it.cls][it.slot];
  const DROP_W = [['main', 2], ['off', 1.5], ['head', 1.5], ['neck', 1], ['chest', 1.5], ['legs', 1.5], ['feet', 1.5], ['ring', 1.5]];
  function rollSlot(cls, r) {
    let x = r() * 12;
    for (const [t, w] of DROP_W) { x -= w; if (x < 0) return t === 'chest' && CLOTH[cls] && r() < 0.5 ? 'robe' : t; }
    return 'ring';
  }
  function rollGear(s, f, opts, rng) {
    const r = rng || Math.random;
    const classes = Array.from(new Set(s.party.filter(Boolean).map(id => memberById(id).cls)));
    const cls = classes.length ? classes[Math.floor(r() * classes.length)] : CLASS_ORDER[Math.floor(r() * 5)];
    let rar;
    if (opts && opts.set) {
      const set = SETS.find(x => x.cls === cls);
      return rollEnch({ uid: Date.now().toString(36) + (uidSeq++), cls, slot: ['main', 'chest', 'neck'][Math.floor(r() * 3)], rar: 'set', set: set.id, ilvl: npIlvl(s, f), up: 0, t: npT(s) }, r);
    }
    const slot = rollSlot(cls, r);
    // Rarity odds start stingy and open up with depth (d reaches 1 at floor 80).
    const boost = (opts && opts.boost) || 0, d = Math.min(1, f / 80);
    const p = r() + boost * 0.15 * d;
    rar = p > 0.995 - 0.03 * d ? 'epic' : p > 0.94 - 0.08 * d ? 'rare' : p > 0.7 - 0.12 * d ? 'fine' : 'common';
    const it = { uid: Date.now().toString(36) + (uidSeq++), cls, slot, rar, ilvl: npIlvl(s, f), up: 0, t: npT(s) };
    if (slot === 'main') { const l = TY_MAIN[cls] || ['sword']; it.ty = r() < 0.5 ? l[0] : l[Math.floor(r() * l.length)]; }
    if (r() < (AFFIX_CHANCE[rar] || 0)) it.aff = { j: JOB_KEYS[Math.floor(r() * JOB_KEYS.length)], v: Math.round((0.1 + r() * 0.2) * (rar === 'epic' ? 1.5 : 1) * 100) / 100 };
    return rollEnch(rollHs(it, r), r);
  }
  const JOB_KEYS = Object.keys(JOB_SETS);
  // Hero stats on rings and trinkets (John, 1 Jan 2027: "if the hero is wearing that item then it gets + to that stat").
  // it.hs = a STATS id on found Rare and Epic pieces. The points follow from the rarity, so nothing on the item can claim more.
  const HS_PTS = { rare: 2, epic: 4 }, HS_CAP = 20, HS_CHANCE = 1 / 3, HS_ROLL = ['str', 'dex', 'con', 'int', 'wis', 'cha', 'lck', 'lck'];
  const hsFits = it => !!HS_PTS[it.rar] && (it.slot === 'ring' || it.slot === 'neck') && HS_ROLL.includes(it.hs) && !it.pw && !it.cu && !it.set && !it.jset && !it.gob && it.wb == null && it.rset == null && !it.aset;
  // Bulk actions skip pieces with a hero stat unless the player says otherwise (Kyvia, Discord 1 Jan 2027: "Stat-boost epics
  // cannot be mass salvaged"). Even then, one saved in a loadout stays.
  const inLoadout = (s, uid) => (s.loadouts || []).some(l => l && Object.values(l.g || {}).some(g => g && Object.values(g).includes(uid)));
  const hsBulk = (s, it, on) => !it.hs || (!!on && !inLoadout(s, it.uid));
  const hsPts = it => it && it.hs && hsFits(it) ? HS_PTS[it.rar] : 0;
  function rollHs(it, r) { delete it.hs; if (HS_PTS[it.rar] && (it.slot === 'ring' || it.slot === 'neck') && r() < HS_CHANCE) it.hs = HS_ROLL[Math.floor(r() * HS_ROLL.length)]; return it; }
  // What the hero wears now: { stat: points }, at most HS_CAP a stat. Only your own hero has stats.
  let hsMemo = { s: null, k: null, t: 0, v: {} };
  function hsWorn(s) {
    const g = s.gear && s.gear.you; if (!g || !s.bag) return {};
    const now = Date.now(), k = Object.values(g).join(); if (hsMemo.s === s && hsMemo.k === k && now - hsMemo.t < 500) return hsMemo.v;
    const v = {}; for (const p in g) { const it = itemOf(s, g[p]), n = hsPts(it); if (n) v[it.hs] = Math.min(HS_CAP, (v[it.hs] || 0) + n); }
    hsMemo = { s, k, t: now, v }; return v;
  }
  const gearPts = (s, id) => hsWorn(s)[id] || 0;
  // A Campfire Draught keeps a nearly dead guardian waiting while gear changes, so a piece only counts from the next foe:
  // tick() notes what was worn when each foe appeared (foe.hs), and until it falls the lower of then and now counts.
  const hsMark = s => { if (s.foe && !s.foe.hs) s.foe.hs = Object.assign({}, hsWorn(s)); };
  const gearPtsOn = (s, id) => { const n = gearPts(s, id); return n && s.foe && s.foe.hs ? Math.min(n, s.foe.hs[id] || 0) : n; };
  function rollRegionSet(s, f, r) {
    const i = regionSetAt(f); if (i < 0) return null;
    const classes = Array.from(new Set(s.party.filter(Boolean).map(id => memberById(id).cls)));
    const cls = classes.length ? classes[Math.floor(r() * classes.length)] : CLASS_ORDER[Math.floor(r() * 5)];
    return rollEnch({ uid: Date.now().toString(36) + (uidSeq++), cls, slot: RSET_SLOTS[Math.floor(r() * 4)], rar: 'set', rset: i, ilvl: npIlvl(s, f), up: 0, t: npT(s) }, r);
  }
  function rollGoblinSack(s, f, r) {
    return rollEnch({ uid: Date.now().toString(36) + (uidSeq++), cls: heroCls(s) || (s.party.filter(Boolean).map(id => memberById(id).cls)[0]) || 'rogue', slot: 'neck', rar: 'goblin', gob: 1, ilvl: npIlvl(s, f), up: 0, t: npT(s) }, r);
  }
  // Region set drop odds, before Loot bonuses.
  // Set pieces are rarer since v121 (John, 2026-11-25: "they are dropping pretty easily"): every set chance is halved.
  // v125 (John, 2026-11-25: "set items should still be harder to get ... it's becoming common"): region set pieces
  // are halved again (one piece still earns a region's third mastery star) and class and job set pieces drop at a
  // quarter of the v121 rate. Baseline before: John's save had 117 set pieces after 32 h (59 region, 31 class, 27 job),
  // about one per 25 guardians.
  const SET_RATE = 0.25, SET_RATE_KIT = 0.125;
  const RSET_DROP = { boss: 0.025 * SET_RATE, chest: 0.006 * SET_RATE, elite: 0.0015 * SET_RATE, pack: 0.0004 * SET_RATE, foe: 0.00005 * SET_RATE };
  const JSET_BOSS = 0.03 * SET_RATE_KIT, JSET_CHEST = 0.008 * SET_RATE_KIT, CSET_BOSS = 0.06 * SET_RATE_KIT;
  function rollJobSet(s, f, r) {
    const classes = Array.from(new Set(s.party.filter(Boolean).map(id => memberById(id).cls)));
    const cls = classes.length ? classes[Math.floor(r() * classes.length)] : CLASS_ORDER[Math.floor(r() * 5)];
    return rollEnch({ uid: Date.now().toString(36) + (uidSeq++), cls, slot: ['head', 'feet', 'ring'][Math.floor(r() * 3)], rar: 'set', jset: JOB_KEYS[Math.floor(r() * JOB_KEYS.length)], ilvl: npIlvl(s, f), up: 0, t: npT(s) }, r);
  }
  // Lantern Pass: a 30-day convenience pass bought with Sigils. Auto-train, +10 bag slots, +4 hours of offline time. No power.
  const PASS_COST = 500, PASS_DAYS = 30, PASS_BAG = 10, PASS_OFFLINE = 4 * 3600;
  // Lanternholder: the $4.99/month store subscription turns on the same perks for as long as it is paid (s.sub, from the server).
  const passOn = s => !!(s && ((s.pass && s.pass > Date.now()) || (s.passTrial && s.passTrial > Date.now()) || (s.sub && s.sub > Date.now())));
  // Bag of Holding: a one-time 6,500 Sigil buy that removes the pack limit. Convenience only, never power.
  const BOH_COST = 6500;
  const bagCap = s => s.boh ? Infinity : GEAR_CAP + BAG_STEP * (s.bagUps || 0) + (passOn(s) ? PASS_BAG : 0);
  const SET_RANK = RARITY.findIndex(r => r.id === 'set');
  // The first win over a guardian each descent: s.forge.g is the deepest one beaten since the last Rekindle.
  const forgeFirst = (s, foe, f) => f > (forgeOf(s).g || 0) && !foe.world;
  const setLike = it => !!it.pw || !!it.wr || it.rset != null || !!it.aset || !!it.jset || !!it.set || RARITY.findIndex(r => r.id === it.rar) >= SET_RANK;
  // Everything that raises gear finds. Drops and the map's odds both use it, so they can't drift apart (29 Dec 2026).
  const lootMult = s => 1 + campBonus(s, 'loot') + sk(s, 'loot') + petVal(s, 'loot') + petFx(s, 'gild') + fishVal(s, 'loot') + titleVal(s, 'loot') + renoVal(s, 'loot') + (fxOnW(s, 'g3') ? 0.1 : 0) + powParty(s, 'loot') + (keeperOn(s) ? KEEPER : 0);
  function dropGear(s, foe, rng, events) {
    const r = rng || Math.random, f = s.floor, loot = lootMult(s);
    let it = null;
    const rk = foe.boss ? 'boss' : foe.chest ? 'chest' : foe.elite ? 'elite' : foe.pack ? 'pack' : 'foe';
    if (!foe.goblin && r() < RSET_DROP[rk] * loot) it = rollRegionSet(s, f, r);
    if (!it && foe.boss && !foe.world && f >= ASET_FROM && r() < ASET_BOSS * loot) it = rollAllySet(s, f, r);
    // A region or alliance piece is the drop: nothing below may roll over it (Kyvia, 29 Dec 2026: alliance pieces were
    // replaced by the guardian's ordinary gear, always once gear finds passed +67%). Lore and mastery: packFind.
    if (it) { /* keep it */ }
    else if (f >= 20 && canUse(s, 'jset') && (foe.boss ? r() < JSET_BOSS * loot : foe.chest ? r() < JSET_CHEST * loot : false)) it = rollJobSet(s, f, r);
    else if (foe.boss) {
      if (f >= 15 && r() < CSET_BOSS * loot) it = rollGear(s, f, { set: true }, r);
      else if (r() < 0.6 * loot) it = rollGear(s, f, { boost: 1 }, r);
    } else if (foe.chest) { if (r() < 0.4 * loot) it = rollGear(s, f, { boost: 0.5 }, r); }
    else if (foe.pack) { if (r() < (foe.elite ? 0.4 : 0.25) * loot) it = rollGear(s, f, { boost: 0.5 }, r); }
    else if (foe.elite) { if (r() < 0.15 * loot) it = rollGear(s, f, { boost: 0.5 }, r); }
    else if (r() < 0.012 * loot) it = rollGear(s, f, null, r);
    if (!it) return;
    packFind(s, it, events, { f, fp: f < (s.maxFloorEver || 1) - FORGE_NEAR ? 9 : !foe.boss ? 1 : forgeFirst(s, foe, f) ? 2 : 3 });
  }
  // A gear find reaching the pack: monster drops, a Warlord's own drop, the goblin's sack and Expedition finds all go
  // through here (edge-case sweep, 30 Nov 2026: Expeditions sold set pieces on a full pack, a Warlord's drop vanished
  // and the goblin sack pushed packs over the cap). Returns 'kept', 'sold', 'scrap' or 'left' (left behind).
  // o.f = floor for quests (o.q false: not a loot quest find), o.type = the event for a kept find.
  // Full pack (John, 30 Nov 2026): set pieces and rarer are never auto-sold. The weakest spare ordinary piece makes room;
  // if there is none, the find is left behind: not kept, not sold, no gold, and it counts toward nothing.
  function packFind(s, it, events, o) {
    o = o || {}; it.fp = o.fp || 1;
    const spare = x => !x.lk && !wearer(s, x.uid) && !setLike(x), weakest = l => l.sort((a, b) => gearPct(a) - gearPct(b))[0];
    const full = packCount(s) >= bagCap(s), keep = full && setLike(it) && !autoScrapHit(s, it);
    const room = keep ? weakest(s.bag.filter(x => x.rar === 'common' && spare(x))) || weakest(s.bag.filter(spare)) : null;
    if (keep && !room) { events && events.push({ type: 'bagfull', item: it }); return 'left'; }
    if (it.rset != null) { s.lore['rset_' + it.rset] = Date.now(); if (it.rset < REGIONS && o.q !== false) masteryMark(s, it.rset, 4, events); }
    if (o.q !== false) qEv(s, 'loot', { it, f: o.f || s.floor });
    if (autoScrapHit(s, it)) {
      // v179: with the Forge option on, it becomes parts while the satchel has room
      if (s.autoScrap.pt && partsOf(s, it) > 0 && partsRoom(s) > 0) { const n = addParts(s, it); events && events.push({ type: 'autoscrap', item: it, parts: n, gold: 0, dust: 0 }); return 'scrap'; }
      const g = salvageValue(it), d = dustValue(it); s.gold += g; s.dust = (s.dust || 0) + d;
      events && events.push({ type: 'autoscrap', item: it, gold: g, dust: d }); return 'scrap';
    }
    if (keep) { const g = salvageValue(room); s.bag = s.bag.filter(x => x !== room); s.gold += g; events && events.push({ type: 'autosell', item: room, gold: g, kept: it }); }
    else if (full) {
      // full bag, ordinary find: the lowest value spare common makes room if the find is better, else the find is sold
      const worst = weakest(s.bag.filter(x => x.rar === 'common' && spare(x)));
      if (worst && gearPct(worst) < gearPct(it)) { s.bag = s.bag.filter(x => x !== worst); s.gold += salvageValue(worst); }
      else { const g = salvageValue(it); s.gold += g; events && events.push({ type: 'autosell', item: it, gold: g }); return 'sold'; }
    }
    s.bag.push(it);
    if (it.set) { s.lore['set_' + it.set] = Date.now(); }
    events && events.push({ type: o.type || (it.rset != null ? 'rset' : 'loot'), item: it });
    return 'kept';
  }
  // Possible loot (John, 2026-11-23): this player's real drop odds for a region, shown in the map dossier.
  // It mirrors dropGear, killFoe, dropSigils and makeFoe, so keep it in step when those odds change.
  function lootBonus(s) {
    const hero = s.party.includes('you'), st = hero ? statVal(s, 'loot') : 0, au = hero ? auraVal(s, 'loot') : 0;
    const parts = [
      ['Class skills', skBase(s, 'loot') - st - au], ['Luck', st], ['War aura', au], ['Seeker’s Charm', tonicVal(s, 'loot')],
      ['Companion traits', traitVal(s, 'loot')], ['Enchants', enchVal(s, 'loot')], ['Forager at camp', campBonus(s, 'loot')],
    ].filter(x => x[1] > 1e-9);
    for (const x of [['Pet', petVal(s, 'loot')], ['Pet attack', petFx(s, 'gild')], ['Title', titleVal(s, 'loot')], ['Hold works', renoVal(s, 'loot')], ['Gilded ring', fxOnW(s, 'g3') ? 0.1 : 0], ['Forged gear', powParty(s, 'loot')], ['Lantern Keeper', keeperOn(s) ? KEEPER : 0]]) if (x[1] > 1e-9) parts.push(x);
    return { parts, total: lootMult(s) };
  }
  // Every source of hero XP for the character sheet's XP bar: additive bonuses, then the Lantern Keeper multiplier (John, 2026-11-24).
  function xpBonus(s) {
    const hero = s.party.includes('you'), st = hero ? statVal(s, 'xp') : 0, au = hero ? auraVal(s, 'xp') : 0;
    const surge = surgeOn(s) ? SURGE_FX.xp : 0, mx = mercyXpOn(s) ? RESCUE_FX.xp : 0;
    const parts = [
      ['Class skills', skBase(s, 'xp') - st - au], ['Stats', st], ['War aura', au], ['Scholar’s Ink', tonicVal(s, 'xp') - surge - mx],
      ['Lantern Surge', surge], ['Mercy Corps rescue', mx], ['Companion traits', traitVal(s, 'xp')], ['Enchants', enchVal(s, 'xp')], ['Region mastery', masteryXp(s)], ['Title', titleVal(s, 'xp')], ['Fishing', fishVal(s, 'xp')], ['Bestiary mastery (this foe)', beastBonus(s, s.foe)],
    ].filter(x => x[1] > 1e-9);
    const add = parts.reduce((a, x) => a + x[1], 0), mult = keeperMult(s);
    return { parts, add, mult, total: (1 + add) * mult };
  }
  // Odds of each rarity from rollGear at floor f with a given boost.
  function rarOdds(f, boost) {
    const d = Math.min(1, f / 80), sh = (boost || 0) * 0.15 * d, P = t => Math.min(1, Math.max(0, 1 - (t - sh)));
    const epic = P(0.995 - 0.03 * d), rare = P(0.94 - 0.08 * d) - epic, fine = P(0.7 - 0.12 * d) - epic - rare;
    return { epic, rare, fine, common: Math.max(0, 1 - epic - rare - fine) };
  }
  function regionLoot(s, first) {
    const top = first + 9, mid = first + 4, lb = lootBonus(s), m = lb.total, c = p => Math.min(1, Math.max(0, p));
    const ri = regionSetAt(first), rs = {};
    for (const k in RSET_DROP) rs[k] = ri < 0 ? 0 : c(RSET_DROP[k] * m);
    const jsOn = canUse(s, 'jset'), jsB = jsOn && top >= 20 ? c(JSET_BOSS * m) : 0, jsC = jsOn && mid >= 20 ? c(JSET_CHEST * m) : 0;
    // Alliance piece: rolled after the region set, before everything else a guardian can drop.
    const side = ALLY_SETS[sideOf(s)] ? sideOf(s) : null, asR = side && top >= ASET_FROM ? c(ASET_BOSS * m) : 0, noB = (1 - rs.boss) * (1 - asR);
    const csB = top >= 15 ? noB * (1 - jsB) * c(CSET_BOSS * m) : 0;
    // Plain gear per kind of kill: what is left after the rarer rolls above, times the gear roll and the rarity split.
    const gear = {
      boss: [noB * (1 - jsB) * (1 - (top >= 15 ? c(CSET_BOSS * m) : 0)) * c(0.6 * m), rarOdds(top, 1)],
      chest: [(1 - rs.chest) * (1 - jsC) * c(0.4 * m), rarOdds(mid, 0.5)],
      elite: [(1 - rs.elite) * c(0.15 * m), rarOdds(mid, 0.5)],
      pack: [(1 - rs.pack) * c(0.25 * m), rarOdds(mid, 0.5)],
      foe: [(1 - rs.foe) * c(0.012 * m), rarOdds(mid, 0)],
    };
    const SRC = { boss: 'Boss', chest: 'Chest', elite: 'Elite', pack: 'Ambush', foe: 'Foe' };
    const srcOf = o => Object.keys(o).filter(k => o[k] > 0).map(k => [SRC[k], o[k]]);
    const rows = [];
    if (ri >= 0) {
      const own = s.bag.filter(it => it.rset === ri).map(it => it.slot);
      rows.push({ id: 'rset', rar: 'set', name: REGION_SETS[ri].name, note: 'Region set · 4 pieces' + (own.length ? ' · ' + new Set(own).size + ' found' : ''), src: srcOf(rs) });
    }
    if (asR) {
      const own = new Set(s.bag.filter(it => it.aset === side).map(it => it.slot)).size;
      rows.push({ id: 'aset', rar: 'set', name: ALLY_SETS[side].name, note: 'Alliance set · 4 pieces' + (own ? ' · ' + own + ' found' : '') + ' · Nexus expeditions ' + Math.round(ASET_EXP * 100) + '%', src: [['Boss', (1 - rs.boss) * asR]] });
    }
    if (csB) rows.push({ id: 'cset', rar: 'set', name: 'Class set piece', note: 'For a class in your party', src: [['Boss', csB]] });
    if (jsB || jsC) rows.push({ id: 'jset', rar: 'set', name: 'Job set piece', note: 'Camp job gear', src: srcOf({ boss: noB * jsB, chest: (1 - rs.chest) * jsC }) });
    for (const r of ['epic', 'rare', 'fine', 'common']) {
      const o = {}; for (const k in gear) o[k] = gear[k][0] * gear[k][1][r];
      rows.push({ id: r, rar: r, name: RARITY.find(x => x.id === r).name + ' gear', note: r === 'common' ? 'Any slot' : 'Any slot' + (AFFIX_CHANCE[r] ? ' · ' + Math.round(AFFIX_CHANCE[r] * 100) + '% carry a job affix' : ''), src: srcOf(o) });
    }
    if (top >= 10) rows.push({ id: 'relic', rar: 'relic', name: 'Relic', note: 'Guardian first clears are far better', src: [['Boss', 0.03], ['First clear', 0.35]], flat: true });
    rows.push({ id: 'sigil', rar: 'sigil', name: 'Sigils (1 to 3)', note: 'Up to ' + SIGIL_DROP_DAY + ' found a day', src: [['Boss', c(sigilChance(s, 'boss'))], ['Chest', c(sigilChance(s, 'chest'))]], flat: true });
    if (top >= GOBLIN_FLOOR) rows.push({ id: 'sack', rar: 'goblin', name: 'Loot Goblin’s Sack', note: 'Goblins show up in ' + (GOBLIN_CHANCE * 100).toFixed(1) + '% of fights from floor ' + GOBLIN_FLOOR, src: [['Goblin kill', GOBLIN_SACK_CHANCE]], flat: true });
    if ((pathOf(s) || {}).rolls) for (const r of rows) if (!r.flat) r.src = r.src.map(([n, p]) => [n, 1 - (1 - p) * (1 - p)]);
    return { bonus: lb, floor: mid, rows, rates: { chest: c(chestChance(s)), elite: ELITE_CHANCE, pack: PACK_CHANCE, goblin: GOBLIN_CHANCE } };
  }
  // Auto-scrap (John, 2026-11-23): drops of the ticked rarities are scrapped on pickup for gold and Dust.
  // Set and job-set pieces are always kept, and so is anything that would beat what a companion wears
  // unless the player turns that guard off. s.autoScrap = { on, r: [rarity ids], up: scrap upgrades too, hs: take pieces with a hero stat }.
  // Only someone in the party who can wear it now counts: gear nobody can use yet, or that only a benched
  // companion could use, is scrapped (John, 2026-11-23: auto-scrap kept almost every drop before).
  function isUpgrade(s, it) {
    return s.party.some(id => {
      const m = id && memberById(id); if (!m || !usable(m.cls, it) || isGuest(s, id) || !canWear(s, id, it)) return false;
      const r = replaces(s, id, it);
      if (r.length) return itemScore(it) > r.reduce((a, x) => a + itemScore(x), 0);
      // an open slot only counts if the pack has no spare piece at least this good to fill it
      return !s.bag.some(x => x !== it && usable(m.cls, x) && x.slot === it.slot && !wearer(s, x.uid) && canWear(s, id, x) && itemScore(x) >= itemScore(it));
    });
  }
  function autoScrapBase(s, it) {
    const a = s.autoScrap;
    return !!(a && a.r && a.r.includes(it.rar) && !it.wr && hsBulk(s, it, a.hs) && !it.set && !it.jset && it.rset == null && it.rar !== 'set' && it.rar !== 'goblin');
  }
  // Pack items the current auto-scrap rules would take: unworn, unlocked, and not in any party member's best kit.
  function autoScrapPack(s) {
    const keep = new Set(); if (!(s.autoScrap && s.autoScrap.up)) for (const id of s.party) if (id && !isGuest(s, id)) { const k = bestKit(s, id); for (const p in k) keep.add(k[p].uid); }
    return s.bag.filter(it => !it.lk && !wearer(s, it.uid) && autoScrapBase(s, it) && !keep.has(it.uid));
  }
  function autoScrapHit(s, it) {
    const a = s.autoScrap;
    if (!a || !a.on || !autoScrapBase(s, it)) return false;
    return !!a.up || !isUpgrade(s, it);
  }
  function equipped(s, id) { return (s.gear[id] || {}); }
  function itemOf(s, uid) { return s.bag.find(x => x.uid === uid); }
  function wornAt(s, uid) { for (const id in s.gear) for (const p in s.gear[id]) if (s.gear[id][p] === uid) return [id, p]; return null; }
  function wearer(s, uid) { const w = wornAt(s, uid); return w ? w[0] : null; }
  const wornPos = (s, uid) => { const w = wornAt(s, uid); return w ? w[1] : null; };
  const reqLevel = it => Math.max(1, Math.floor(it.ilvl * 1.5));
  // v166: an Ascended hero or an Epic hire has fewer, pricier power levels for the same gold, so gear checks use the power
  // level that gold would buy at the Rare price (wearLv >= lvl). Nobody loses gear they could wear before.
  const wearLv = (s, id) => { const L = lvl(s, id), m = id === 'you' ? null : memberById(id), cm = id === 'you' ? HERO_T[heroRar(s)].cm : m && m.rar ? npcRar(m.rar).cm : 1; return cm > 1 && L > 0 ? eqLv(L, cm, 1) : L; };
  const canWear = (s, id, it) => wearLv(s, id) >= reqLevel(it) && !npOld(s, it);
  // Kindling unlocks, per character.
  const unlocksOf = (s, id) => (s.unlocks && s.unlocks[id]) || { rings: 0, neck2: 0 };
  function openPos(s, id) {
    const u = unlocksOf(s, id);
    return POS.filter(p => p === 'neck2' ? u.neck2 : p.slice(0, 4) === 'ring' ? +p[4] <= 1 + u.rings : true);
  }
  const robeOn = (s, id) => { const c = equipped(s, id).chest, it = c && itemOf(s, c); return !!(it && it.slot === 'robe'); };
  function equip(s, id, uid, pos) {
    const it = itemOf(s, uid); if (!it) return false;
    const m = memberById(id); if (!m || m.guest || !usable(m.cls, it) || !canWear(s, id, it)) return false;
    const g = s.gear[id] = s.gear[id] || {};
    const held = p => slotLocked(s, id, p) && g[p] !== uid;
    const open = openPos(s, id).filter(p => fitsPos(it.slot, p));
    if (pos && (!open.includes(pos) || held(pos))) return false;
    if (!pos) {
      const cur = wornAt(s, uid); if (cur && cur[0] === id) return true;
      const free = open.filter(p => !held(p));
      pos = free.find(p => !g[p]) || free.sort((a, b) => gearPct(itemOf(s, g[a])) - gearPct(itemOf(s, g[b])))[0];
    }
    if (!pos) return false;
    if (it.slot === 'robe' && held('legs')) return false;
    if (it.slot === 'legs' && robeOn(s, id) && held('chest')) return false;
    const was = wornAt(s, uid); if (it.lk && was && was[0] !== id) return false;
    const before = maxHpOf(s, id);
    const prev = wornAt(s, uid); if (prev) delete s.gear[prev[0]][prev[1]];
    g[pos] = uid;
    if (it.slot === 'robe') delete g.legs;
    if (it.slot === 'legs' && robeOn(s, id)) delete g.chest;
    if (s.hp[id] != null && !s.down[id]) s.hp[id] = Math.max(1, s.hp[id] + maxHpOf(s, id) - before);
    return true;
  }
  // What equipping this item would take off (for comparisons).
  function replaces(s, id, it) {
    const g = equipped(s, id), open = openPos(s, id).filter(p => fitsPos(it.slot, p));
    if (it.slot === 'robe') return ['chest', 'legs'].map(p => g[p] && itemOf(s, g[p])).filter(Boolean);
    if (it.slot === 'legs' && robeOn(s, id)) return [itemOf(s, g.chest)];
    if (open.some(p => !g[p])) return [];
    const worst = open.map(p => itemOf(s, g[p])).filter(Boolean).sort((a, b) => gearPct(a) - gearPct(b))[0];
    return worst ? [worst] : [];
  }
  function unequip(s, id, pos) { if (s.gear[id]) delete s.gear[id][pos]; }
  // v138 gear loadouts: save what the whole party wears and put it back on in one go (at camp, like any gear change).
  // One slot for everyone, LOADOUT_PASS with Lanternholder (convenience only: it never adds stats).
  const LOADOUT_FREE = 1, LOADOUT_PASS = 4;
  const loadoutSlots = s => passOn(s) ? LOADOUT_PASS : LOADOUT_FREE;
  const LOADOUT_NAME_MAX = 20;
  const loadoutName = n => Array.from(String(n || '').replace(/[<>&"]/g, '').replace(/\s+/g, ' ').trim()).slice(0, LOADOUT_NAME_MAX).join('').trim();
  // A player's own name for a saved loadout (Kyvia, 1 Jan 2027). Saving over it keeps the name; an empty name goes back to "Set 1".
  function nameLoadout(s, i, name) { const lo = (s.loadouts || [])[i]; if (!lo || !(i < loadoutSlots(s))) return false; lo.n = loadoutName(name) || 'Set ' + (i + 1); return true; }
  function saveLoadout(s, i, name) {
    if (!(i >= 0 && i < loadoutSlots(s))) return false;
    const g = {};
    for (const id of Object.keys(s.gear || {})) { const m = memberById(id); if (!m || m.guest) continue; const w = {}; for (const [p, uid] of Object.entries(s.gear[id] || {})) if (uid && itemOf(s, uid)) w[p] = uid; if (Object.keys(w).length) g[id] = w; }
    s.loadouts = s.loadouts || []; s.loadouts[i] = { n: loadoutName(name) || 'Set ' + (i + 1), g, at: Date.now() };
    return true;
  }
  function wearLoadout(s, i) {
    const lo = (s.loadouts || [])[i]; if (!lo || !(i < loadoutSlots(s))) return -1;
    let n = 0;
    for (const [id, w] of Object.entries(lo.g || {})) {
      const m = memberById(id); if (!m || m.guest || !s.unlocked.includes(id)) continue;
      // robes and chest/legs swap each other out, so put robes on last
      const order = Object.entries(w).sort((a, b) => (a[0] === 'robe') - (b[0] === 'robe'));
      for (const [p, uid] of order) { if (!itemOf(s, uid)) continue; const cur = s.gear[id] && s.gear[id][p]; if (cur === uid) continue; const was = wornAt(s, uid); if (was) unequip(s, was[0], was[1]); if (equip(s, id, uid, p)) n++; }
    }
    return n;
  }
  const upgradeCost = it => foeGold(Math.max(1, it.ilvl), false) * 25 * Math.pow(1.7, it.up) * (it.rar === 'set' ? 2 : 1);
  const UP_MAX = 10;
  // Forged gear also takes forge parts (John, 30 Dec 2026: "upgrading forged items should cost scrap as well so gold + scrap").
  // Each step costs more than the last, and +1 to +10 together cost about what forging the piece did (FORGE_COST).
  const upgradeParts = it => it && it.pw && FORGE_COST[it.rar] && it.up < UP_MAX ? Math.ceil(FORGE_COST[it.rar] * (it.up + 1) / (UP_MAX * (UP_MAX + 1) / 2)) : 0;
  function upgrade(s, uid) {
    const it = itemOf(s, uid); if (!it || it.up >= UP_MAX) return false;
    if (it.wb != null) { const c = wbUpCost(it), sh = shardsOf(s); if ((sh[it.wb] || 0) < c) return false; sh[it.wb] -= c; it.up++; qEv(s, 'upgrade', { it, wb: 1 }); return true; }
    const c = upgradeCost(it), p = upgradeParts(it); if (c > s.gold || p > forgeOf(s).p) return false;
    s.gold -= c; if (p) forgeOf(s).p = Math.round((forgeOf(s).p - p) * 100) / 100; it.up++; qEv(s, 'upgrade', { it }); qSpend(s, 'armor', c); return true;
  }
  // A Curio can be taken again from Pip for free, so it is worth nothing to salvage, smelt or disenchant (Kyvia, 1 Dec 2026).
  const salvageValue = it => it.cu ? 0 : foeGold(Math.max(1, it.ilvl), false) * 3 * (1 + RARITY.findIndex(r => r.id === it.rar)) * (1 + it.up);
  // Dust (John, 2026-11-23): scrapping gear also gives Dust, more for rarer and deeper pieces. Moving an enchant costs Dust.
  const DUST = { common: 1, fine: 3, rare: 8, epic: 20, set: 15, goblin: 60, legend: 100, mythic: 160 };
  const dustValue = it => it.cu ? 0 : Math.max(1, Math.round((DUST[it.rar] || 1) * (1 + it.ilvl / 25) * (1 + 0.25 * (it.up || 0))));
  const enchCost = x => 5 * x.t * x.t;
  function salvage(s, uid) {
    const it = itemOf(s, uid); if (!it || it.lk) return 0;
    s.dust = (s.dust || 0) + dustValue(it);
    const w = wornAt(s, uid); if (w) delete s.gear[w[0]][w[1]];
    s.bag = s.bag.filter(x => x !== it); if (!it.cu) qEv(s, 'salvage', { it });
    const v = salvageValue(it); s.gold += v; return v;
  }
  // Enchantments (John, 2026-11-23): items have enchant sockets by rarity and item level. A socket can hold one
  // enchant, stored on the item as a compact string `en` of letter+tier pairs ("c3a1" = Keen III, Might I).
  // Enchants help the whole party while worn by anyone in it. Disenchanting destroys one item and moves one of
  // its enchants into a socket on another item, of any class. Sigils never buy enchants.
  const ENCH = {
    a: { name: 'Might',   k: 'pdps',    v: 0.01,   cap: 1,    fmt: 'pct', what: 'party damage' },
    b: { name: 'Vigor',   k: 'php',     v: 0.01,   cap: 1,    fmt: 'pct', what: 'party health' },
    c: { name: 'Keen',    k: 'crit',    v: 0.003,  cap: 0.15, fmt: 'pct', what: 'critical hit chance' },
    d: { name: 'Fortune', k: 'gold',    v: 0.015,  cap: 1,    fmt: 'pct', what: 'gold' },
    e: { name: 'Finder',  k: 'loot',    v: 0.01,   cap: 0.5,  fmt: 'pct', what: 'gear drops' },
    f: { name: 'Mending', k: 'pheal',   v: 0.01,   cap: 1,    fmt: 'pct', what: 'party healing' },
    // Wearer only since 30 Dec 2026 (John's pick on a card); before, one hero's Warding covered the whole party.
    g: { name: 'Warding', k: 'guard',   v: 0.005,  cap: 0.25, fmt: 'pct', what: 'less damage taken', per: 1 },
    h: { name: 'Wick',    k: 'lantern', v: 0.3,    cap: 10,   fmt: 's',   what: 'lantern time' },
    // Per-wearer stats (John, 2026-11-24): they help only the hero wearing the piece.
    i: { name: 'Flow',    k: 'regen',   v: 0.04,   cap: 1,    fmt: 'pct', what: 'mana or stamina regen', per: 1 },
    j: { name: 'Leech',   k: 'leech',   v: 0.004,  cap: 0.08, fmt: 'pct', what: 'life steal', per: 1 },
    k: { name: 'Bulwark', k: 'block',   v: 0.005,  cap: 0.25, fmt: 'pct', what: 'block chance', per: 1 },
    l: { name: 'Plating', k: 'def',     v: 0.006,  cap: 0.3,  fmt: 'pct', what: 'defense', per: 1 },
    // NP+ only (v126): only rolls on gear that dropped at NP+2 or deeper. Breaks Ironclad plate for the wearer.
    m: { name: 'Piercing', k: 'pierce', v: 0.1,    cap: 0.9,  fmt: 'pct', what: 'armor piercing against Ironclad foes', per: 1, np: 2 },
  };
  const ENCH_KEYS = Object.keys(ENCH), ENCH_MAX = 4;
  // Rings and trinkets lean toward regen and life steal; armor leans toward block and defense; weapons toward life steal.
  const ENCH_BIAS = { ring: ['i', 'i', 'j'], neck: ['i', 'j', 'j'], main: ['j', 'j'], off: ['k', 'k', 'l'], chest: ['l', 'l', 'k'], robe: ['l', 'i'], head: ['l', 'k'], legs: ['l', 'k'], feet: ['k', 'i'] };
  const SOCK_BASE = { common: 0, fine: 1, rare: 2, epic: 3, set: 2, goblin: 3, legend: 3, mythic: 4 }, ENCH_FILL = { common: 0.3, fine: 0.4, rare: 0.5, epic: 0.7, set: 0.5, goblin: 0.8, legend: 0.9, mythic: 1 };
  const sockets = it => Math.min(ENCH_MAX, (SOCK_BASE[it.rar] || 0) + (it.ilvl >= 30 ? 1 : 0) + (it.ilvl >= 80 ? 1 : 0));
  const enchList = it => { const o = [], e = it && it.en || ''; for (let i = 0; i + 1 < e.length; i += 2) if (ENCH[e[i]]) o.push({ id: e[i], t: e[i + 1] === '0' ? 10 : +e[i + 1] }); return o; };
  const enchStr = l => l.map(x => x.id + (x.t >= 10 ? '0' : x.t)).join(''); // tier 10 (Rift-glass) is written as 0
  const enchTierMax = it => Math.min(9, 1 + Math.floor(it.ilvl / 12) + (it.rar === 'epic' || it.rar === 'set' || it.rar === 'goblin' || it.rar === 'legend' ? 1 : it.rar === 'mythic' ? 2 : 0));
  function rollEnch(it, r) {
    let e = ''; const n = sockets(it), tm = enchTierMax(it);
    const pool = ENCH_KEYS.filter(k => !ENCH[k].np || (it.t | 0) >= ENCH[k].np).concat(ENCH_BIAS[it.slot] || []);
    for (let i = 0; i < n; i++) if (r() < (ENCH_FILL[it.rar] || 0)) e += pool[Math.floor(r() * pool.length)] + (1 + Math.floor(r() * tm));
    it.en = e; return it;
  }
  // Older items get their enchants rolled once, seeded from the item id, so a reload never rerolls them.
  function seeded(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909); return ((h >>>= 0) % 1e6) / 1e6; }; }
  const enchVal1 = x => ENCH[x.id].v * (x.t >= 10 ? 11 : x.t);
  // Gear text rule (John, 30 Dec 2026): what a piece does is for its wearer, and the text says so, unless it starts with "Party buff:".
  const enchText = x => { const d = ENCH[x.id], v = enchVal1(x), n = d.fmt === 's' ? '+' + (Math.round(v * 10) / 10) + 's ' : '+' + (Math.round(v * 1000) / 10) + '% '; return d.per ? (d.k === 'guard' ? n.slice(1) : n) + d.what + ' for the wearer' : 'Party buff: ' + n + d.what.replace('party ', ''); };
  // Party-wide enchant totals, cached briefly because sk() is called many times a tick.
  let enCache = { s: null, t: 0, v: null };
  function enchTotals(s) {
    const now = Date.now();
    if (enCache.s === s && now - enCache.t < 500) return enCache.v;
    const v = {};
    for (const id of s.party) { if (!id) continue; const g = s.gear[id] || {}; for (const p in g) { const it = itemOf(s, g[p]); if (!it || (p === 'legs' && robeOn(s, id))) continue; for (const x of enchList(it)) { const d = ENCH[x.id]; if (d.per) continue; v[d.k] = Math.min(d.cap, (v[d.k] || 0) + enchVal1(x)); } } }
    enCache = { s, t: now, v }; return v;
  }
  // One hero's own gear stats (the per-wearer enchants), cached briefly like enchTotals.
  let wearCache = { s: null, t: 0, v: {} };
  function wearTotals(s, id) {
    const now = Date.now();
    if (wearCache.s !== s || now - wearCache.t > 500) wearCache = { s, t: now, v: {} };
    if (wearCache.v[id]) return wearCache.v[id];
    const v = {}, g = (s.gear && s.gear[id]) || {};
    for (const p in g) { const it = itemOf(s, g[p]); if (!it || (p === 'legs' && robeOn(s, id))) continue; for (const x of enchList(it)) { const d = ENCH[x.id]; if (!d.per) continue; v[d.k] = Math.min(d.cap, (v[d.k] || 0) + enchVal1(x)); }
      if (it.wr) v['wr_' + it.wr] = Math.min(HAZ_CAP, (v['wr_' + it.wr] || 0) + wardVal(it));
      // the item type's own job (v117)
      const tf = (ITYPES[tyOf(it)] || {}).fx || {}; for (const k in tf) v[k] = Math.min(TY_CAP[k] || 1, (v[k] || 0) + tf[k]); }
    return (wearCache.v[id] = v);
  }
  const TY_CAP = { leech: 0.1, block: 0.3, def: 0.35, dodge: 0.2, crit: 0.2 };
  const wearVal = (s, id, key) => (id && s.gear && s.bag && !String(id).startsWith('p_') ? wearTotals(s, id)[key] || 0 : 0);
  const enchVal = (s, key) => (s.gear && s.bag ? enchTotals(s)[key] || 0 : 0);
  const enchDirty = () => { enCache = { s: null, t: 0, v: null }; wearCache = { s: null, t: 0, v: {} }; };
  // Specialist shops (John, 2026-11-24): crafting at the shop that specialises in it beats doing it in the field.
  // At the Armorer every merge risk is cut by a quarter. At the Enchanter an enchant you move has a 15% chance to
  // come out one tier stronger. In the field (anywhere else) a moved enchant loses one tier (never below I) and
  // costs half again as much Dust.
  const SHOP_FX = { mergeCut: 0.25, enchUp: 0.15 }, FIELD_FX = { tierDown: 1, dust: 1.5 };
  const atShop = (s, k) => visiting(s) && (s.shopK || 'ench') === k;
  const enchCostAt = (s, x) => atShop(s, 'ench') ? Math.ceil(enchCost(x) * (1 - HOLD_DUST[holdOn(s, 'tower')])) : Math.ceil(enchCost(x) * FIELD_FX.dust);
  const fieldTier = x => Math.max(1, x.t - FIELD_FX.tierDown);
  // Move enchant number `idx` of `src` into socket `slot` of `dst` (an empty socket, or one to overwrite). src is destroyed.
  function disenchant(s, srcUid, idx, dstUid, slot, events, rng) {
    const a = itemOf(s, srcUid), b = itemOf(s, dstUid);
    if (!a || !b || a === b || a.lk || a.cu || wornAt(s, a.uid)) return null;
    const shop = atShop(s, 'ench'), la = enchList(a), lb = enchList(b), x = la[idx], cost = x ? enchCostAt(s, x) : 0;
    if (!x || (s.dust || 0) < cost) return null;
    const n = sockets(b); if (!(slot >= 0 && slot < n && slot <= lb.length)) return null;
    const boost = shop && x.t < 9 && (rng || Math.random)() < SHOP_FX.enchUp;
    const put = { id: x.id, t: shop ? x.t + (boost ? 1 : 0) : fieldTier(x) };
    const old = lb[slot] || null; lb[slot] = put; b.en = enchStr(lb);
    s.dust -= cost; s.bag = s.bag.filter(y => y !== a); enchDirty();
    qEv(s, 'ench', { t: x.t, boost, field: !shop }); if (cost > 0) qEv(s, 'dustspend', { n: cost });
    const xp = craftXp(s, CRAFT_XP.ench * x.t, events, 'enchant');
    return { item: b, moved: put, from: x, boost, field: !shop, replaced: old, lost: a, cost, xp };
  }
  // v193 Enchanter's Tower rank III: all of a spare piece's enchants move at once (strongest first, as many as the target has
  // sockets for). The target's own strongest enchants keep any socket left over. Same Dust and touch of luck for each one.
  function moveAllPlan(s, srcUid, dstUid) {
    const a = itemOf(s, srcUid), b = itemOf(s, dstUid);
    if (holdOn(s, 'tower') < 3 || !atShop(s, 'ench') || !a || !b || a === b || a.lk || a.cu || wornAt(s, a.uid)) return null;
    const top = l => l.slice().sort((x, y) => y.t - x.t), n = sockets(b), take = top(enchList(a)).slice(0, n); if (take.length < 2) return null;
    return { a, b, take, keep: top(enchList(b)).slice(0, n - take.length), cost: take.reduce((t, x) => t + enchCostAt(s, x), 0) };
  }
  function moveAllEnch(s, srcUid, dstUid, events, rng) {
    const p = moveAllPlan(s, srcUid, dstUid); if (!p || (s.dust || 0) < p.cost) return null;
    let up = 0, xp = 0;
    const put = p.take.map(x => { const boost = x.t < 9 && (rng || Math.random)() < SHOP_FX.enchUp; if (boost) up++; qEv(s, 'ench', { t: x.t, boost, field: false }); xp += craftXp(s, CRAFT_XP.ench * x.t, events, 'enchant'); return { id: x.id, t: x.t + (boost ? 1 : 0) }; });
    p.b.en = enchStr(put.concat(p.keep)); s.dust -= p.cost; s.bag = s.bag.filter(y => y !== p.a); enchDirty();
    if (p.cost > 0) qEv(s, 'dustspend', { n: p.cost });
    return { item: p.b, lost: p.a, n: put.length, up, cost: p.cost, xp };
  }
  // Merging (John, 2026-11-23): two copies of the same item fuse into one a level higher (+1), keeping the higher
  // item level and the better camp-job affix. Every merge can fail and destroy BOTH pieces. The risk climbs with the
  // level you are merging up to; your hero's Luck and Intelligence points shave it down (by up to half).
  const mergeKey = it => [it.cls, it.slot, tyOf(it), it.rar, it.set || '', it.jset || '', it.rset != null ? it.rset : '', it.aset || '', it.pw || ''].join('|');
  const mergeable = (a, b) => !!a && !!b && a !== b && a.wb == null && b.wb == null && mergeKey(a) === mergeKey(b) && (!a.wr || !b.wr || a.wr === b.wr) && (!a.hs || !b.hs || a.hs === b.hs) && Math.max(a.up, b.up) < UP_MAX;
  function mergeRisk(s, a, b) {
    const to = Math.max(a.up, b.up) + 1, base = Math.min(0.9, 0.08 + 0.06 * (to - 1));
    const at = s.attr || {}, cut = Math.min(0.5, (at.lck || 0) * 0.006 + (at.int || 0) * 0.004);
    const shop = atShop(s, 'arm'), field = Math.round(base * (1 - cut) * 1000) / 1000;
    return { to, base, cut, shop, field, risk: shop ? Math.round(base * (1 - cut) * (1 - SHOP_FX.mergeCut) * 1000) / 1000 : field };
  }
  function mergeItems(s, uidA, uidB, rng, events) {
    const a = itemOf(s, uidA), b = itemOf(s, uidB);
    if (!mergeable(a, b) || a.lk || b.lk) return null;
    if (wornAt(s, b.uid) && !wornAt(s, a.uid)) return mergeItems(s, uidB, uidA, rng, events);
    const m = mergeRisk(s, a, b), lose = (rng || Math.random)() < m.risk;
    const drop = it => { const w = wornAt(s, it.uid); if (w) delete s.gear[w[0]][w[1]]; s.bag = s.bag.filter(x => x !== it); };
    // merging teaches your hero too, a little even when it fails
    const xp = craftXp(s, CRAFT_XP.merge * m.to * (lose ? 0.5 : 1), events, 'merge');
    qEv(s, 'merge', { ok: !lose, a, to: m.to, shop: m.shop });
    if (lose) { drop(a); drop(b); return { ok: false, risk: m.risk, a, b, xp }; }
    a.up = m.to; a.ilvl = Math.max(a.ilvl, b.ilvl);
    if (b.aff && (!a.aff || b.aff.v > a.aff.v)) a.aff = b.aff;
    a.en = enchStr(enchList(a).concat(enchList(b)).sort((x, y) => y.t - x.t).slice(0, sockets(a)));
    if (b.wr && !a.wr) a.wr = b.wr; // a ward carries over
    if (b.hs && !a.hs) a.hs = b.hs; // and so does a hero stat
    drop(b); enchDirty();
    return { ok: true, risk: m.risk, item: a, xp };
  }
  // Mass merge: pair up unworn, unlocked copies of the same item, best with next best, one merge per pair.
  // Only merges whose result is at most `cap` are planned. Each pair carries its own risk of losing both.
  function massMergePlan(s, cap) {
    const g = {};
    for (const it of s.bag) if (!it.lk && !it.wr && !it.hs && !wornAt(s, it.uid) && it.up < UP_MAX) (g[mergeKey(it)] = g[mergeKey(it)] || []).push(it);
    const out = [];
    for (const k in g) {
      const l = g[k].sort((a, b) => b.up - a.up || b.ilvl - a.ilvl);
      for (let i = 0; i + 1 < l.length; i += 2) { const r = mergeRisk(s, l[i], l[i + 1]); if (r.to <= cap) out.push({ a: l[i], b: l[i + 1], to: r.to, risk: r.risk }); }
    }
    return out;
  }
  // Locked items are kept out of every bulk action: mass scrap, auto-sell on a full pack, and the Loot Goblin.
  function toggleLock(s, uid) { const it = itemOf(s, uid); if (!it) return false; if (it.lk) delete it.lk; else it.lk = 1; return !!it.lk; }
  // The best kit a member could wear from their own gear and unworn pack items: { pos: item }.
  // A worn item that is locked holds its slot: Equip best leaves it alone.
  function slotLocked(s, id, p) { const u = s.gear[id] && s.gear[id][p], it = u && itemOf(s, u); return !!(it && it.lk); }
  function lockedSlots(s, id) { return openPos(s, id).filter(p => slotLocked(s, id, p)).length; }
  function bestKit(s, id) {
    const m = memberById(id); if (!m || m.guest) return {};
    // What they already wear always competes, even when it now needs more power levels than they have (a Rekindle sets
    // power levels to 1, Temper raises the item level): taking it off for a weaker piece would leave no way to put it back.
    const all = openPos(s, id), mine = it => { const w = wornAt(s, it.uid); return !!w && w[0] === id && all.includes(w[1]); };
    const pool = s.bag.filter(it => usable(m.cls, it) && (mine(it) ? !it.lk : canWear(s, id, it) && (!wearer(s, it.uid) || (wearer(s, it.uid) === id && !it.lk))));
    const open = all.filter(p => !slotLocked(s, id, p)), kit = {}, job = jobFree(s, id) && jobOf(s, id), jid = job && job.id;
    // a companion working a camp job keeps gear that helps that job
    const score = it => itemScore(it) + (jid && (it.jset === jid || (it.aff && it.aff.j === jid)) ? 10 : 0);
    const top = (type, n) => pool.filter(it => it.slot === type).sort((a, b) => score(b) - score(a)).slice(0, n);
    for (const t of ['main', 'off', 'head', 'feet', 'neck', 'ring']) {
      const ps = open.filter(p => posType(p) === t), best = top(t, ps.length), g = equipped(s, id);
      // keep items already in place where they stay in the top picks, fill the rest
      const keep = ps.filter(p => g[p] && best.some(b => b.uid === g[p]));
      const rest = best.filter(b => !keep.some(p => g[p] === b.uid));
      for (const p of keep) kit[p] = itemOf(s, g[p]);
      for (const p of ps) if (!kit[p] && rest.length) kit[p] = rest.shift();
    }
    const robe = top('robe', 1)[0], chest = top('chest', 1)[0], legs = top('legs', 1)[0];
    const lc = slotLocked(s, id, 'chest'), ll = slotLocked(s, id, 'legs');
    if (!lc && !ll) {
      const split = (chest ? score(chest) : 0) + (legs ? score(legs) : 0);
      if (robe && score(robe) > split) kit.chest = robe; else { if (chest) kit.chest = chest; if (legs) kit.legs = legs; }
    } else if (!lc) { if (chest) kit.chest = chest; }
    else if (!ll && !robeOn(s, id)) { if (legs) kit.legs = legs; }
    return kit;
  }
  // Positions where the best kit differs from what is worn now.
  function betterFor(s, id) {
    const g = equipped(s, id), kit = bestKit(s, id), out = {};
    for (const p in kit) if (g[p] !== kit[p].uid) out[p] = kit[p];
    return out;
  }
  function equipBest(s, id) { const b = betterFor(s, id); let n = 0; for (const p in b) if (equip(s, id, b[p].uid, p)) n++; return n; }
  function setCount(s, id, setId) { const g = equipped(s, id); let n = 0; for (const p in g) { const it = itemOf(s, g[p]); if (it && it.set === setId) n++; } return n; }
  function setBonus(s, id) {
    const m = memberById(id); if (!m) return 0;
    const set = SETS.find(x => x.cls === m.cls); if (!set) return 0;
    return setCount(s, id, set.id);
  }
  // Region set pieces worn by one member: { regionIndex: count }.
  function rsetCounts(s, id) {
    const g = equipped(s, id), out = {};
    for (const p in g) { const it = itemOf(s, g[p]); if (it && it.rset != null) out[it.rset] = (out[it.rset] || 0) + 1; }
    return out;
  }
  // Region set bonus for one member and stat, as a fraction.
  function rsetBonus(s, id, kind) {
    const c = rsetCounts(s, id), cls = memberById(id).cls; let v = 0;
    for (const i in c) {
      const n = c[i], k = REGION_SETS[i] && REGION_SETS[i].k; if (!k || n < 2) continue;
      const two = rsetTwo(+i);
      if (k === kind || (k === 'heal' && kind === 'hp' && cls !== 'healer')) v += two;
      if (n >= 4 && (kind === 'dps' || kind === 'hp' || (kind === 'heal' && cls === 'healer'))) v += rsetFour(+i);
    }
    return v;
  }

  // ---------- Alliance sets (roadmap Act IV, built v146) ----------
  // One four-piece set per alliance. From floor ASET_FROM, guardians (and Nexus expeditions) can drop a piece of your
  // own alliance's set. 2 pieces: the alliance's own strength (health, damage, gold or healing; all three a little for
  // the Unsworn). 4 pieces: +60% damage and health (and healing on a Healer). Bound to the Hold, like region sets.
  // v206 (Kyvia, 31 Dec 2026; John picked "Build it with the trade"): pieces have region-set stats and fit any class, a
  // full set is also a party buff (ASET_GUARD, ASET_PDPS; one set counts), and ASET_TRADE spares buy a chosen region
  // piece from floor ASET_FROM on. Tested so a hero still does better in a damage region set: tests/allyset.test.js.
  const ASET_FROM = 311, ASET_BOSS = 0.03, ASET_EXP = 0.1, ASET_TWO = 0.25, ASET_FOUR = 0.6;
  const ASET_GUARD = 0.15, ASET_PDPS = 0.05, ASET_TRADE = 25;
  const ALLY_SETS = {
    covenant: { name: 'The Unbroken Line', word: 'Unbroken', k: 'hp' },
    radiant: { name: 'The Risen Light', word: 'Risen', k: 'dps' },
    tide: { name: 'The Endless Maw', word: 'Maw', k: 'gold' },
    mercy: { name: 'The Kindly Hand', word: 'Kindly', k: 'heal' },
    unsworn: { name: 'The Open Road', word: 'Roadworn', k: 'all' },
  };
  function rollAllySet(s, f, r) {
    const side = sideOf(s); if (!ALLY_SETS[side]) return null;
    const classes = Array.from(new Set(s.party.filter(Boolean).map(id => memberById(id).cls)));
    const cls = classes.length ? classes[Math.floor(r() * classes.length)] : CLASS_ORDER[Math.floor(r() * 5)];
    return rollEnch({ uid: Date.now().toString(36) + (uidSeq++), cls, slot: RSET_SLOTS[Math.floor(r() * 4)], rar: 'set', aset: side, ilvl: npIlvl(s, f), up: 0, t: npT(s) }, r);
  }
  function asetBonus(s, id, kind) {
    const g = equipped(s, id), c = {}; let v = 0;
    for (const p in g) { const it = itemOf(s, g[p]); if (it && it.aset && ALLY_SETS[it.aset]) c[it.aset] = (c[it.aset] || 0) + 1; }
    for (const k in c) {
      const n = c[k], a = ALLY_SETS[k]; if (n < 2) continue;
      if (a.k === kind || (a.k === 'all' && (kind === 'dps' || kind === 'hp'))) v += a.k === 'all' ? ASET_TWO / 2 : ASET_TWO;
      if (n >= 4 && (kind === 'dps' || kind === 'hp' || (kind === 'heal' && memberById(id).cls === 'healer'))) v += ASET_FOUR;
    }
    return v;
  }
  // Alliance pieces worn by one member: { side: count }.
  function asetCounts(s, id) {
    const g = equipped(s, id), out = {};
    for (const p in g) { const it = itemOf(s, g[p]); if (it && it.aset && ALLY_SETS[it.aset]) out[it.aset] = (out[it.aset] || 0) + 1; }
    return out;
  }
  // The party buff of a full alliance set on anyone seated. A second full set adds nothing.
  const asetParty = s => fxOnW(s, 'aset4');
  // The trade: spares are pieces nobody wears that are not locked, upgraded, saved in a loadout or holding a tier X enchant.
  // The lowest item levels go first.
  function asetSpares(s) {
    const lo = new Set(); for (const l of s.loadouts || []) for (const id in (l && l.g) || {}) for (const p in l.g[id]) lo.add(l.g[id][p]);
    return s.bag.filter(it => it.aset && ALLY_SETS[it.aset] && !it.lk && !it.up && !lo.has(it.uid) && !riftBound(it) && !npOld(s, it) && !wearer(s, it.uid)).sort((a, b) => a.ilvl - b.ilvl);
  }
  // Region sets on offer: from floor ASET_FROM on, once you have reached that region's guardian.
  const asetOffers = s => REGION_SETS.map((_, i) => i).filter(i => i * 10 + 1 >= ASET_FROM && (s.maxFloorEver || 1) >= i * 10 + 10);
  function asetTrade(s, i, slot, events, rng) {
    if (!asetOffers(s).includes(i) || !RSET_SLOTS.includes(slot)) return null;
    const pay = asetSpares(s).slice(0, ASET_TRADE); if (pay.length < ASET_TRADE) return null;
    const gone = new Set(pay.map(it => it.uid)), it = rollEnch({ uid: Date.now().toString(36) + (uidSeq++), cls: heroCls(s) || 'tank', slot, rar: 'set', rset: i, ilvl: npIlvl(s, i * 10 + 10), up: 0, t: npT(s) }, rng || Math.random);
    s.bag = s.bag.filter(x => !gone.has(x.uid)); s.bag.push(it);
    s.lore['rset_' + i] = Date.now(); if (i < REGIONS) masteryMark(s, i, 4, events);
    return { item: it, paid: pay };
  }
  // Legendary set pieces worn by one member: { bossIndex: count }, and the bonus they give one stat.
  function wbCounts(s, id) {
    const g = equipped(s, id), out = {};
    for (const p in g) { const it = itemOf(s, g[p]); if (it && it.wb != null) out[it.wb] = (out[it.wb] || 0) + 1; }
    return out;
  }
  function wbBonus(s, id, kind) {
    const c = wbCounts(s, id), cls = memberById(id).cls; let v = 0;
    const gn = c[GG] || 0, gk = kind === 'dps' || kind === 'hp' || (kind === 'heal' && cls === 'healer');
    if (gn >= 2 && (kind === 'dps' || (kind === 'heal' && cls === 'healer'))) v += GG_TWO;
    if (gn >= 3 && kind === 'hp') v += GG_THREE;
    if (gn >= 5 && gk) v += GG_FIVE;
    for (const i in c) {
      if (+i === GG) continue;
      const n = c[i], k = WB_SETS[i] && WB_SETS[i].k; if (!k || n < 2) continue;
      if (k === kind || (k === 'heal' && kind === 'hp' && cls !== 'healer')) v += WB_TWO[k];
      if (n >= 4 && (kind === 'dps' || kind === 'hp' || (kind === 'heal' && cls === 'healer'))) v += WB_FOUR;
    }
    return v;
  }
  const shardsOf = s => { if (!Array.isArray(s.shards)) s.shards = [0, 0, 0, 0, 0]; while (s.shards.length < WB_SETS.length) s.shards.push(0); return s.shards; };
  // A Legendary from world boss b, for the hero's class, at the player's deepest depth.
  // The winner can always wear it: item level follows their deepest floor, capped by the hero's level.
  function makeLegend(s, b, rng) {
    const r = rng || Math.random, cls = heroCls(s) || 'tank', slot = WB_SLOTS[Math.floor(r() * WB_SLOTS.length)];
    return rollEnch({ uid: Date.now().toString(36) + (uidSeq++), cls, slot: slot === 'chest' && CLOTH[cls] ? 'robe' : slot, rar: 'mythic', wb: b, lk: 1, ilvl: Math.max(1, Math.min(s.maxFloorEver || s.floor || 1, Math.floor(wearLv(s, 'you') / 1.5))), up: 0, t: npT(s) }, r);
  }
  // Rift tokens (v120, John): every world boss pays tokens for your damage (loot.js); WB_TOKEN_COST buys a Legendary
  // piece of any boss set, so every delver gets there in the end and stronger parties get there sooner.
  const WB_TOKEN_COST = 150; // v125: was 40. A long grind on purpose (John)
  function buyLegend(s, b, rng) {
    if (!s.hero || !WB_SETS[b] || b >= WB_BOSSES || (s.wbTok || 0) < WB_TOKEN_COST) return null;
    s.wbTok -= WB_TOKEN_COST; const it = makeLegend(s, b, rng); s.bag.push(it); s.stats.legends = (s.stats.legends || 0) + 1; qEv(s, 'legend');
    return it;
  }
  // Party-wide gold find from worn gear: gold region sets and the Loot Goblin's Sack.
  function gearGold(s) {
    let v = powParty(s, 'gold');
    for (const id of s.party) {
      if (!id || isGuest(s, id)) continue;
      const g = equipped(s, id), c = {};
      for (const p in g) { const it = itemOf(s, g[p]); if (!it) continue; if (it.gob) v += GOBLIN_SACK_GOLD; if (it.rset != null) c[it.rset] = (c[it.rset] || 0) + 1; }
      for (const i in c) if (c[i] >= 2 && REGION_SETS[i] && REGION_SETS[i].k === 'gold') v += rsetTwo(+i);
      if (asetBonus(s, id, 'gold')) v += asetBonus(s, id, 'gold');
      const w = wbCounts(s, id); for (const i in w) if (w[i] >= 2 && WB_SETS[i] && WB_SETS[i].k === 'gold') v += WB_TWO.gold;
    }
    return v;
  }
  // Total gear bonus for one stat, as a fraction (0.5 = +50%).
  function gearPctOf(s, id, kind) {
    const g = equipped(s, id), robe = robeOn(s, id); let pct = 0;
    for (const p in g) {
      if (p === 'legs' && robe) continue;
      const it = itemOf(s, g[p]); if (!it) continue;
      const w = weightOf(it);
      pct += gearPct(it) * (kind === 'hp' ? w.hp : w.dps);
    }
    return pct;
  }
  // v131 Hall of Fame: gear rating = 100 x the gear bonus of what a hero wears (infra/lambda/save.js has the same math).
  function gearRating(s, id) {
    const g = equipped(s, id), robe = robeOn(s, id); let t = 0;
    for (const p in g) { if (p === 'legs' && robe) continue; const it = itemOf(s, g[p]); if (it) t += gearPct(it); }
    return Math.round(t * 100);
  }
  function gearMult(s, id, kind) {
    let pct = gearPctOf(s, id, kind);
    const n = setBonus(s, id), cls = memberById(id).cls;
    if (n >= 2) {
      if (kind === 'hp' && cls === 'tank') pct += 0.2;
      if (kind === 'heal' && cls === 'healer') pct += 0.25;
      if (kind === 'dps' && cls === 'mage') pct += 0.25;
      if (kind === 'heal' && cls === 'paladin') pct += 0.2;
      if (kind === 'dps' && cls === 'ranger') pct += 0.2;
      if (kind === 'dps' && cls === 'bard') pct += 0.25;
    }
    // Region set bonuses multiply the whole gear bonus, so they keep their worth at any depth.
    return (1 + pct) * (1 + forgeSet(s, id, kind)) * (1 + rsetBonus(s, id, kind)) * (1 + wbBonus(s, id, kind)) * (1 + asetBonus(s, id, kind));
  }
  // ---------- Kindling ----------
  // Earned only by rekindling. Spent on the skill tree, bag space and extra gear slots.
  const bagUpCost = s => 1 + (s.bagUps || 0);
  function buyBag(s) {
    if ((s.bagUps || 0) >= BAG_UPS_MAX || s.kindling < bagUpCost(s)) return false;
    s.kindling -= bagUpCost(s); s.bagUps = (s.bagUps || 0) + 1; qEv(s, 'bag'); return true;
  }
  // Kindling upgrades: permanent account bonuses bought with Kindling. They are never refunded.
  const KINDLE_UPS = [
    { id: 'edge',    name: 'Lantern Edge',        desc: '+3% party damage per rank',                     per: 0.03, max: 5, base: 2, icon: 'sword' },
    { id: 'purse',   name: 'Ember Purse',         desc: '+5% gold per rank',                             per: 0.05, max: 5, base: 2, icon: 'coin' },
    { id: 'oil',     name: 'Deep Reservoir',      desc: '+3s lantern time against guardians per rank',   per: 3,    max: 5, base: 2, icon: 'lantern' },
    { id: 'watch',   name: 'Night Watch',         desc: 'Your party keeps earning 16 hours longer while you are away, per rank', per: 16 * 3600, max: 4, base: 2, icon: 'lantern' },
    { id: 'draught', name: 'Slow-burning Draught', desc: 'Campfire Draughts last 20s longer per rank',   per: 20,   max: 3, base: 1, icon: 'flame' },
    { id: 'sense',   name: 'Sigil Sense',         desc: '+0.01% chance per rank to find Sigils in chests and on guardians', per: 0.0001, max: 5, base: 3, icon: 'star' },
  ];
  const kup = (s, id) => { const u = KINDLE_UPS.find(x => x.id === id); return ((s.kup || {})[id] || 0) * u.per; };
  const kupCost = (s, id) => { const u = KINDLE_UPS.find(x => x.id === id), r = (s.kup || {})[id] || 0; return r >= u.max ? 0 : u.base + r * 2; };
  function buyKup(s, id) {
    const c = kupCost(s, id); if (!c || (s.kindling || 0) < c) return false;
    s.kindling -= c; s.kup = s.kup || {}; s.kup[id] = (s.kup[id] || 0) + 1; qEv(s, 'kup'); return true;
  }
  // Class change: a costly respec. Kindling spent on the skill tree comes back; everything else stays spent.
  const CLASS_CHANGE_COST = 15;
  // v139: the first change into a Sigil class (PAID_CLASS) you just unlocked is free; the tree Kindling still comes back.
  const freeClassChange = (s, cls) => !!PAID_CLASS[cls] && !(s.clsFree && s.clsFree[cls]);
  function changeClass(s, cls) {
    if (!s.hero || !CLASSES[cls] || cls === s.hero.cls) return false;
    const pool = (s.kindling || 0) + skillSpent(s), cost = freeClassChange(s, cls) ? 0 : CLASS_CHANGE_COST;
    if (pool < cost) return false;
    if (PAID_CLASS[cls]) s.clsFree = Object.assign({}, s.clsFree, { [cls]: Date.now() });
    s.kindling = pool - cost; s.skills = {};
    s.gear.you = {}; // old-class gear goes back to the pack
    for (const k in s.abil) if (k === 'you' || k.startsWith('you:')) delete s.abil[k];
    s.hero.cls = cls; registerHero(s);
    s.hp.you = maxHpOf(s, 'you'); delete s.down.you;
    return true;
  }
  // kind 'ring' opens the next ring (2 to 5), 'neck2' opens the second trinket.
  function unlockCost(s, id, kind) { const u = unlocksOf(s, id); return kind === 'neck2' ? (u.neck2 ? 0 : 3) : u.rings >= 4 ? 0 : u.rings + 1; }
  function unlockSlot(s, id, kind) {
    const m = memberById(id); if (!m || m.guest) return false;
    const c = unlockCost(s, id, kind); if (!c || s.kindling < c) return false;
    s.unlocks = s.unlocks || {}; const u = s.unlocks[id] = Object.assign({ rings: 0, neck2: 0 }, s.unlocks[id] || {});
    s.kindling -= c; if (kind === 'neck2') u.neck2 = 1; else u.rings++;
    return true;
  }

  // ---------- lore ----------
  const LORE = [
    { id: 'hold', title: 'The Hold', group: 'Places', text: 'An Iron Covenant fortress on a forgotten edge of the Shattered Reach, built around a lantern that has never gone out. The town calls its keepers Lampmothers. There has only ever been one.' },
    { id: 'reach', title: 'The Shattered Reach', group: 'The Grand War', text: 'Thirteen sectors broken apart when the Nyx Rift tore open. The Grand War is fought across all of them, sector by sector, for control of the Nexus at their heart.' },
    { id: 'rift', title: 'The Nyx Rift', group: 'The Grand War', text: 'The wound in the world that started the war. It bleeds a dark light that changes whatever it touches. One thin tear runs under the Hold, and the lantern sits on top of it like a cork.' },
    { id: 'nexus', title: 'The Nexus', group: 'The Grand War', text: 'The centre of the Reach, where the Rift’s power pools. Whoever holds the Nexus holds the war. Every alliance believes the Lantern Deep is a back door to it.' },
    { id: 'front', title: 'The Lantern Deep Front', group: 'The Grand War', text: 'The quietest front of the Grand War, because it is underground. For a long time nobody up top believed in it. Now the commanders have started to listen, and they hold it from home between store nights.' },
    { id: 'war_covenant', title: 'The Iron Covenant', group: 'The Grand War', text: '"Hold the line." Soldiers who would seal the Rift forever, whatever it costs. Thessaly’s lantern is the most Covenant thing in the Reach. So is its price.' },
    { id: 'war_radiant', title: 'The Radiant Ascendancy', group: 'The Grand War', text: '"Rise beyond." Scholars and seekers who believe the Rift is a ladder. Their war-engines and choirs dig toward it from every side.' },
    { id: 'war_tide', title: 'The Devouring Tide', group: 'The Grand War', text: '"Everything feeds the Tide." Warbands that want the Rift wide open, so the dark can swallow the Reach and remake it. Most of what you fight down here once answered to them.' },
    { id: 'mercy', title: 'The Mercy Corps', group: 'The Grand War', text: 'Medics who cross every line in the war and fly no alliance’s banner. Moss wears their green. So did Grandmother Rot, once.' },
    { id: 'biome0', title: 'The Lamplit Cellars', group: 'Places', text: 'Once the Hold’s storerooms. Barrels of lamp oil still line the walls, though nobody remembers who keeps filling them. Tide scavengers have started to.' },
    { id: 'biome1', title: 'Mosswater Crypts', group: 'Places', text: 'The Hold buried its healers here, close to the lantern’s warmth. The moss grows thickest over the oldest graves, and Tide gravehounds dig them up.' },
    { id: 'biome2', title: 'The Glimmer Fungus Deep', group: 'Places', text: 'The fungus glows with stolen Rift-light. Spores carry memories: breathe deep and you may hear a stranger’s last thoughts. The Ascendancy harvests them.' },
    { id: 'biome3', title: 'Saltbone Galleries', group: 'Places', text: 'An underground sea dried here long ago. A Covenant company held the galleries to the last soldier. The salt kept them, standing at their posts.' },
    { id: 'biome4', title: 'The Cinder Forges', group: 'Places', text: 'Where the lantern’s glass and iron were made. The Ascendancy built war-engines in the same fires. The fires were never banked, only fed.' },
    { id: 'biome5', title: 'The Drowned Archive', group: 'Places', text: 'An Ascendancy archive of Rift-lore, flooded when its magister tried to pry the Rift open from below.' },
    { id: 'biome6', title: 'Hollow Roots', group: 'Places', text: 'The roots of a tree that grew downward toward the Rift, as if something below was the sun. The Tide nests in them.' },
    { id: 'biome7', title: 'The Starless Vault', group: 'Places', text: 'The bottom of every map, and the edge of the Rift itself. The maps are wrong.' },
    { id: 'biome8', title: 'The Glass Wastes', group: 'Places', text: 'Below the Vault the Rift-light cooled into glass, mile after mile of it. The Ascendancy calls it a mirror of the sky. Walk on it barefoot and it remembers your name.' },
    { id: 'biome9', title: 'The Ironbound Bastion', group: 'Places', text: 'A Covenant fortress sunk whole into the deep when the Rift opened, with its garrison still inside. The gates are shut from the inside. Someone is still bolting them.' },
    { id: 'biome10', title: 'The Weeping Aqueduct', group: 'Places', text: 'Covenant engineers built it to carry clean water to the Hold. The Tide reversed the flow. Now it carries everything that drowned upward, toward the light.' },
    { id: 'biome11', title: 'The Bone Orchard', group: 'Places', text: 'Trees grown from the Hollow Roots, fed on battlefields. Their fruit is pale and hard and hums when you hold it. Nobody who has tasted it says what it tastes like.' },
    { id: 'biome12', title: 'The Stormglass Spire', group: 'Places', text: 'An Ascendancy tower built downward, floor by floor, toward the Rift. Lightning runs up it instead of down. The choir at the top has not stopped singing in a century.' },
    { id: 'biome13', title: 'The Nexus Scar', group: 'Places', text: 'Where the three alliances first broke through to the Rift together, and turned on each other. The walls still carry the marks. So do the soldiers who never left.' },
    { id: 'biome14', title: 'The Rift Threshold', group: 'Places', text: 'The last landing before the Rift itself. The lantern’s light reaches this far and no further. Past here, the war does not have names for things.' },
    { id: 'g0', title: 'The Cellar Glutton', group: 'Guardians', text: 'A Tide war-beast left to guard the stair. It ate the oil, the barrels, and a courier carrying orders. Everything feeds the Tide, and the Glutton took that personally.' },
    { id: 'g1', title: 'Grandmother Rot', group: 'Guardians', text: 'Once the Mercy Corps healer of this front. The Tide did not kill her. It convinced her that rot was just another kind of mending.' },
    { id: 'g2', title: 'The Mycelial Choir', group: 'Guardians', text: 'An Ascendancy experiment: teach the Rift-fed spores to sing in unison, and see if the song opens doors. It did. Just not the right ones.' },
    { id: 'g3', title: 'Ossuary Prime', group: 'Guardians', text: 'The Covenant captain who held the Saltbone Galleries. Still holding them. Still does not know the war moved on.' },
    { id: 'g4', title: 'Furnace-Heart', group: 'Guardians', text: 'The greatest Ascendancy war-engine ever built, abandoned when it would not stop burning. Sir Ashe fought it for forty years without winning or losing.' },
    { id: 'g5', title: 'The Sunken Magister', group: 'Guardians', text: 'He drowned his own archive to reach the Rift. He is still reciting his formulas. The water carries the words a long way down.' },
    { id: 'g6', title: 'The Root Mother', group: 'Guardians', text: 'Before the Tide reached her she mended anything that bled. Now she feeds the dark with whatever wanders into her roots.' },
    { id: 'g7', title: 'The Unlit', group: 'Guardians', text: 'The Nyx Rift’s breath, held under the lantern. It does not hate the light. It has simply never been allowed any.' },
    { id: 'g8', title: 'The Glass Regent', group: 'Guardians', text: 'The Ascendancy’s first Luminary, who walked into the Rift-glass to become a window. He became a wall instead, and every ward he raises is a wish that did not land.' },
    { id: 'g9', title: 'Marshal Ironvow', group: 'Guardians', text: 'He swore the Bastion would never fall. It did not fall. It sank, and he held it all the way down. His blade still swings at whoever stands behind you.' },
    { id: 'g10', title: 'The Brine Matriarch', group: 'Guardians', text: 'Mother of every eel in the aqueduct, and most of the things that eat them. Cut her and the water closes the wound.' },
    { id: 'g11', title: 'The Orchard Keeper', group: 'Guardians', text: 'The first bearer Thessaly ever planted, grown into the trees he was buried under. He tends the others now. His shears are coated in sap that does not wash off.' },
    { id: 'g12', title: 'The Ascendant Prism', group: 'Guardians', text: 'What the Spire’s choir sings to. A living lens that splits a single strike into a dozen. It is very fast, and it is very proud of it.' },
    { id: 'g13', title: 'The Threefold Warhost', group: 'Guardians', text: 'A Covenant shield, a Radiant lance and a Tide maw, fused at the Scar into one soldier. It fights harder the closer it comes to losing, because it has lost before.' },
    { id: 'g14', title: 'The Lampmother', group: 'Guardians', text: 'Old Thessaly, at the root of her own seal, younger than she has looked in a hundred years. There has only ever been one Lampmother. She fed every bearer before you to keep it that way.' },
    { id: 'biome15', title: 'The Lampless Stair', group: 'Places', text: 'The stair below the Threshold that Thessaly never let anyone walk. Every step has a lamp-hook, and every hook is empty.' },
    { id: 'biome16', title: 'The Gutterlight Halls', group: 'Places', text: 'Covenant halls where the lantern’s light runs down the walls like rain and gathers in the gutters. The wardens drank it to stay awake.' },
    { id: 'biome17', title: 'The Murmuring Locks', group: 'Places', text: 'A ladder of canal locks that once carried lamp oil down to the seal. The water murmurs because it remembers being somewhere else.' },
    { id: 'biome18', title: 'The Cantor Vaults', group: 'Places', text: 'Where the Ascendancy taught its choirs to sing at the Rift. The vaults still sing back, a little out of tune.' },
    { id: 'biome19', title: 'The Hollow Court', group: 'Places', text: 'The court of the first lantern-bearer, before he was a bearer. The banquet is still laid. Nobody has had the heart to clear it.' },
    { id: 'biome20', title: 'The Wardwright’s Gallery', group: 'Places', text: 'Every seal-ward ever carved began here, as a sketch on these walls. Some of the sketches are still hungry.' },
    { id: 'biome21', title: 'The Nightbloom Fen', group: 'Places', text: 'A drowned garden under the Deep, where flowers open only in perfect dark. The Tide likes it here. So do the bees, somehow.' },
    { id: 'biome22', title: 'The Rootgate', group: 'Places', text: 'The great root that runs from the Deep up to the Nexus itself. Put your hand on it and you can feel the war.' },
    { id: 'biome23', title: 'The Marching Stair', group: 'Places', text: 'The alliances believe in the Deep now. This is the road their armies took to reach it, and they never stopped marching.' },
    { id: 'biome24', title: 'The Warrens of the Three Banners', group: 'Places', text: 'Tunnels taken and retaken so often that three flags fly over every corner. Nobody knows who holds them this week.' },
    { id: 'biome25', title: 'The Lens Foundry', group: 'Places', text: 'The Ascendancy grinds Rift-glass into lenses here. Every lens shows a different sector of the Reach, and some show places that are not there.' },
    { id: 'biome26', title: 'The Tidewrack Docks', group: 'Places', text: 'An underground harbour where the Tide moors barges that cannot sail. They are full of what the Tide has taken.' },
    { id: 'biome27', title: 'The Forking Dark', group: 'Places', text: 'Every tunnel here splits in two, and both halves are right. The Pale Oracle walked them all, once.' },
    { id: 'biome28', title: 'The Sealed Library', group: 'Places', text: 'The Ascendancy keeps the books it does not want read down here. Vael kept his last notes here too.' },
    { id: 'biome29', title: 'The Coinvaults', group: 'Places', text: 'Where the Tide keeps its gold. Every warband in the Deep is paid from these vaults, one way or another.' },
    { id: 'biome30', title: 'The Undercellars', group: 'Places', text: 'The floors right under the Lamplit Cellars, where the Tide finally broke through. The lantern is very close now.' },
    { id: 'biome31', title: 'The Waking Rift', group: 'Places', text: 'The Rift is awake. Light pours out of it in surges, and every surge comes a little sooner than the last.' },
    { id: 'biome32', title: 'The Unlit’s Throat', group: 'Places', text: 'The narrow dark where the Unlit draws breath. Every word spoken here travels a very long way down.' },
    { id: 'biome33', title: 'The Covenant Deepworks', group: 'Places', text: 'The Iron Covenant’s last fortress, built around the Nexus root to hold it shut. Every rivet was hammered by someone who swore an oath.' },
    { id: 'biome34', title: 'The Ascendant Ladder', group: 'Places', text: 'The Radiant Ascendancy’s great work: a stair of light climbing up the Nexus root. Every rung is someone who climbed.' },
    { id: 'biome35', title: 'The Tide’s Gullet', group: 'Places', text: 'The Devouring Tide’s throat, where it swallows the Deep a floor at a time. Everything feeds the Tide, and this is where it eats.' },
    { id: 'biome36', title: 'The Field of Lanterns', group: 'Places', text: 'A field under the Deep where every lost bearer’s lantern still burns. The Mercy Corps keeps them lit. Nobody asked them to.' },
    { id: 'biome37', title: 'The Unsworn Roads', group: 'Places', text: 'The roads between the alliances, walked by everyone who swore no oath. Every toll on them is paid in favours.' },
    { id: 'biome38', title: 'The Nexus Root', group: 'Places', text: 'The bottom of the Nexus. The war above has always been fought over the top of a tree whose roots are here.' },
    { id: 'biome39', title: 'The Nyx Heart', group: 'Places', text: 'The heart of the Rift, beating. It is where every light in the Deep came from, and where it all goes back.' },
    { id: 'g15', title: 'The Wick-Eater', group: 'Guardians', text: 'A Tide beast that crawled up the stair to eat the lantern’s last wick. It got the wick. It did not get the flame.' },
    { id: 'g16', title: 'Warden-Captain Hesk', group: 'Guardians', text: 'The captain of the Gutterlight Halls, sworn to the Lampmother. She has heard the Lampmother is gone. She does not believe it.' },
    { id: 'g17', title: 'The Lockmaster', group: 'Guardians', text: 'Keeper of every lock on the canal, made of the gates themselves. It opens for nobody without the old key.' },
    { id: 'g18', title: 'The Cantor Unending', group: 'Guardians', text: 'The Ascendancy’s greatest singer, who sang at the Rift until the Rift sang through her. She has not taken a breath in two hundred years.' },
    { id: 'g19', title: 'The Steward of Ash', group: 'Guardians', text: 'The Hollow King’s steward, still keeping his court ready for a king who never came home. He is very good at his job.' },
    { id: 'g20', title: 'The Unfinished Ward', group: 'Guardians', text: 'The first seal-ward ever carved, abandoned halfway. It has been trying to finish itself with whatever wanders in.' },
    { id: 'g21', title: 'Mother Nightbloom', group: 'Guardians', text: 'The fen’s oldest flower, grown huge on Tide water. Her perfume puts whole warbands to sleep.' },
    { id: 'g22', title: 'The Rootwarden', group: 'Guardians', text: 'The guardian planted at the root of the Nexus before the Hold was built. It answers a question nobody has asked it.' },
    { id: 'g23', title: 'Field-Marshal Corrow', group: 'Guardians', text: 'A Covenant marshal who marched the first army down the stair. He means to hold the Deep for the Covenant, and the Hold with it.' },
    { id: 'g24', title: 'The Banner-Eater', group: 'Guardians', text: 'Something in the warrens that eats flags. All three alliances blame each other for it.' },
    { id: 'g25', title: 'Grand Lensmaster Ilvar', group: 'Guardians', text: 'Master of the Lens Foundry. He sees every sector of the Reach at once, and it has not made him kinder.' },
    { id: 'g26', title: 'Admiral Gullet', group: 'Guardians', text: 'The Tide’s admiral of the underground fleet. His flagship never sails, and he has never needed it to.' },
    { id: 'g27', title: 'The Two-Road Seer', group: 'Guardians', text: 'A seer who walked both roads at once and never came back from either. She speaks in two voices.' },
    { id: 'g28', title: 'The Archivist Below', group: 'Guardians', text: 'Keeper of the Sealed Library, who has read every forbidden book and remembers all of them, all the time.' },
    { id: 'g29', title: 'The Tallyman', group: 'Guardians', text: 'The Tide’s accountant. Every debt in the Deep is written in his book, and he collects.' },
    { id: 'g30', title: 'The Maw of the Tide', group: 'Guardians', text: 'The front of the Tide’s flood, given teeth. It came for the lantern, and it got close enough to crack it.' },
    { id: 'g31', title: 'The Surgeborn', group: 'Guardians', text: 'The first thing to walk out of the Rift when it woke. It is new to the world, and it is very strong.' },
    { id: 'g32', title: 'The Voice of the Unlit', group: 'Guardians', text: 'The Unlit has a great deal to say, and this is the shape its words take when they are angry.' },
    { id: 'g33', title: 'The Last Marshal', group: 'Guardians', text: 'The last Covenant marshal of the Deepworks. Hold the line, he says. He means it more than anyone ever has.' },
    { id: 'g34', title: 'The Luminary Ascendant', group: 'Guardians', text: 'The Ascendancy scholar who reached the top of the Ladder. Rise beyond, she says, and she has.' },
    { id: 'g35', title: 'The Devourer Prime', group: 'Guardians', text: 'The Tide’s first hunger, the one all the others came from. Everything feeds the Tide, and it is still hungry.' },
    { id: 'g36', title: 'The Lantern Shepherd', group: 'Guardians', text: 'It keeps the field of lost lanterns, and it will not let any more be added. It does not believe you will make it home.' },
    { id: 'g37', title: 'The Ferryman of Debts', group: 'Guardians', text: 'Every crossing on the Unsworn Roads costs something. The Ferryman decides what, and he is always fair, which is worse.' },
    { id: 'g38', title: 'The Rootheart Sentinel', group: 'Guardians', text: 'The last guard on the Nexus root. Every alliance built a piece of it, so it fights like all of them.' },
    { id: 'g39', title: 'The Nyx Heart', group: 'Guardians', text: 'The beating heart of the Rift. It is not cruel. It is only very old, and it has never been asked what it wants.' },
    { id: 'crystal', title: 'The Eternal Crystal', group: 'Places', text: 'After the Breaking, a crystal grew where the Nyx Heart beat. Inside it the Deep goes on forever, and every floor remembers the one before it, and is a little harder.' },
    { id: 'foe_slime', title: 'Gloops', group: 'Bestiary', text: 'Lamp oil left too long near the Rift grows hungry. Gloops are what it becomes. Harmless alone, ruinous in barrels.' },
    { id: 'foe_rat', title: 'Gnawers', group: 'Bestiary', text: 'The Hold’s rats went down for the oil and came back up bigger. The Tide uses them as scouts now.' },
    { id: 'foe_bat', title: 'Flitterwings', group: 'Bestiary', text: 'Drawn to any light. A lantern-bearer learns to love them, because they always fly toward the way out.' },
    { id: 'foe_skeleton', title: 'Rattlebones', group: 'Bestiary', text: 'Most wear the tatters of lantern-bearer coats or Covenant iron. Vael says they are not angry. They are lost.' },
    { id: 'foe_eye', title: 'Watchers', group: 'Bestiary', text: 'Nobody has seen a Watcher blink. Moss thinks they report to the Ascendancy. Kestrel thinks Moss worries too much.' },
    { id: 'foe_shroom', title: 'Caplings', group: 'Bestiary', text: 'They walk on their roots and sing in a pitch only the dead can hear. The Choir is what happens when enough of them agree.' },
    { id: 'foe_ghost', title: 'Wisps', group: 'Bestiary', text: 'A wisp is the warmth a person leaves behind. The Pale Oracle says she can tell whose by the colour.' },
    { id: 'foe_shard', title: 'Glass Crawlers', group: 'Bestiary', text: 'Splinters of Rift-glass that learned to walk. They reflect the light you carry and throw it back as a ward.' },
    { id: 'foe_sentinel', title: 'Iron Husks', group: 'Bestiary', text: 'Empty Covenant armour, still on patrol. They swing wide, as they were drilled to, and hit whoever stands beside you too.' },
    { id: 'foe_eel', title: 'Sluice Eels', group: 'Bestiary', text: 'They swim up the aqueduct against the current. A cut eel knits itself shut if you let it rest.' },
    { id: 'foe_thorn', title: 'Thornlings', group: 'Bestiary', text: 'Seedlings of the Bone Orchard that walked away from their trees. Their barbs carry a slow venom that keeps working after the fight.' },
    { id: 'foe_prism', title: 'Storm Lenses', group: 'Bestiary', text: 'Shards of the Spire that caught a lightning stroke and kept it. They strike before you see them move.' },
    { id: 'foe_hound', title: 'Rift Hounds', group: 'Bestiary', text: 'Bred by no alliance, followed by all of them. Wounding one only makes it angry.' },
    { id: 'foe_riftling', title: 'Riftlings', group: 'Bestiary', text: 'Small pieces of the Rift that wandered up toward the lantern. They are curious. They are also very hard to hurt.' },
    { id: 'foe_beetle', title: 'Beetles', group: 'Bestiary', text: 'Hard shells, busy legs and a habit of charging headfirst. Every region grows its own kind, and each is sure it is the best one.' },
    { id: 'foe_moth', title: 'Moths', group: 'Bestiary', text: 'Wherever a lantern goes, moths follow. Down here some of them have learned to focus the light they love into a burning beam.' },
    { id: 'foe_crab', title: 'Crabs', group: 'Bestiary', text: 'The underground seas dried up long ago. The crabs never noticed, and they still scuttle sideways through every damp corner of the deep.' },
    { id: 'foe_wick', title: 'Wicklings', group: 'Bestiary', text: 'Candles that stayed lit too long in the dark below the Hold and went looking for the rest of the lantern-light. They burn hotter the closer they get to you.' },
    { id: 'foe_bell', title: 'Cantor Bells', group: 'Bestiary', text: 'The Ascendancy hung bells to carry their hymns down through the stone. Some of the bells kept singing after the singers stopped.' },
    { id: 'foe_tome', title: 'Tomelings', group: 'Bestiary', text: 'Books that were sealed away instead of read. A century shut in the dark does strange things to a book.' },
    { id: 'foe_banner', title: 'Warbanners', group: 'Bestiary', text: 'War standards that were planted and never pulled up. They still remember which way the charge was going.' },
    { id: 'foe_maw', title: 'Tidemaws', group: 'Bestiary', text: 'Deep-water hunters with a light on a stalk. Down here anything that glows might be a lantern, or might be dinner.' },
    { id: 'foe_foundry', title: 'Foundry Golems', group: 'Bestiary', text: 'Brass and glass workers built to grind lenses, still grinding long after the foundry fires went out.' },
    { id: 'foe_nyxling', title: 'Nyxlings', group: 'Bestiary', text: 'Little pieces of the dark between stars. Look closely and you can see the stars still inside them.' },
    { id: 'foe_toad', title: 'Fen Croakers', group: 'Bestiary', text: 'Fat, patient toads that grow flowers on their heads to lure in moths. They lure in delvers too.' },
    { id: 'foe_coffer', title: 'Coffers', group: 'Bestiary', text: 'A strongbox that sat on its gold so long it grew teeth to guard it. It is not a treasure chest, and it is tired of being mistaken for one.' },
    { id: 'foe_cloak', title: 'Hollow Cloaks', group: 'Bestiary', text: 'Cloaks with nobody inside, still walking the roads their wearers walked. They are not unkind. They are only lost.' },
    { id: 'foe_stag', title: 'Rootstags', group: 'Bestiary', text: 'Stags of living root that walk where the great roots grow. Their hearts glow like sap in spring.' },
    { id: 'foe_chest', title: 'Treasure Chests', group: 'Bestiary', text: 'Lantern-bearers stashed supplies for whoever came next. Some chests are still waiting for the right hands.' },
    { id: 'boss', title: 'Guardians', group: 'Bestiary', text: 'Every fifth landing has something that will not move. The old maps call them guardians. The bones call them jailers.' },
    { id: 'set_vigil', title: "Gravewarden's Vigil", group: 'Relics of the Bearers', text: SETS[0].lore },
    { id: 'set_grace', title: "Rootmother's Grace", group: 'Relics of the Bearers', text: SETS[1].lore },
    { id: 'set_night', title: "Kestrel's Night", group: 'Relics of the Bearers', text: SETS[2].lore },
    { id: 'set_regalia', title: 'Ashcombe Regalia', group: 'Relics of the Bearers', text: SETS[3].lore },
    { id: 'set_crown', title: 'The Hollow Crown', group: 'Relics of the Bearers', text: SETS[4].lore },
    { id: 'thessaly', title: 'Old Thessaly', group: 'People', text: 'Lampmother of the Hold and the Iron Covenant’s oldest warden, for as long as anyone can remember. Longer, if you check the records.' },
  ];
  // Story beats that also open journal pages.
  const STORY_LORE = { intro: ['thessaly', 'biome0', 'reach', 'rift', 'front'], moss: ['mercy'], glutton: ['war_tide'], wren: ['war_radiant', 'nexus'], bones: ['war_covenant'] };
  function unlockLore(s, id, events) {
    if (!LORE.find(l => l.id === id) || s.lore[id]) return;
    s.lore[id] = Date.now();
    events && events.push({ type: 'lore', id });
  }

  // ---------- party management ----------
  function recruit(s, id) {
    if (s.unlocked.includes(id)) return false;
    s.unlocked.push(id);
    if (!s.levels[id]) s.levels[id] = 1;
    const slot = s.party.indexOf(null);
    if (slot >= 0) { s.party[slot] = id; if (!s.formationManual) autoFormation(s); }
    s.hp[id] = maxHpOf(s, id);
    return true;
  }
  function seat(s, id, slot) {
    if (!s.unlocked.includes(id) && !isGuest(s, id)) return false;
    if (onExp(s, id)) return false; // away on an expedition
    if (sittingOut(s, id)) return false; // v171: sitting out until their wages are paid
    if (s.jobs) for (const k in s.jobs) if (s.jobs[k] === id) delete s.jobs[k]; // leaves their camp job
    if (s.party[slot] === 'you' && id !== 'you') return false; // your hero is never benched
    const cur = s.party.indexOf(id);
    if (cur >= 0) s.party[cur] = s.party[slot];
    s.party[slot] = id;
    if (s.hp[id] == null) s.hp[id] = maxHpOf(s, id);
    return true;
  }
  function unseat(s, slot) { if (s.party[slot] !== 'you') s.party[slot] = null; }
  // ---------- formation ----------
  // Seat order is the marching order: slot 0 stands at the front, nearest the foe; slot 4 is the rear.
  const FORMATION = { tank: 0, paladin: 0.5, rogue: 1, healer: 2, bard: 2.5, mage: 3, ranger: 3.5, necro: 4 };
  const POS_NAME = ['Front', 'Second', 'Middle', 'Fourth', 'Rear'];
  function moveMember(s, from, to) {
    if (to < 0 || to >= PARTY_SIZE || from === to) return false;
    const t = s.party[to]; s.party[to] = s.party[from]; s.party[from] = t; s.formationManual = true; return true;
  }
  function autoFormation(s) {
    const seated = s.party.filter(Boolean).sort((a, b) => FORMATION[memberById(a).cls] - FORMATION[memberById(b).cls]);
    s.party = seated.concat(Array(PARTY_SIZE - seated.length).fill(null));
  }
  // Healing falls off with distance between healer and patient: 15% per step, never below 40%.
  const healReach = (s, a, b) => Math.max(0.4, 1 - 0.15 * Math.abs(s.party.indexOf(a) - s.party.indexOf(b)));
  function formationNotes(s) {
    const live = s.party.map((id, i) => id && { id, i, cls: memberById(id).cls }).filter(Boolean);
    const out = [];
    const tank = live.find(x => x.cls === 'tank');
    if (!tank) out.push({ warn: true, text: 'No tank: monsters hit whoever stands in front.' });
    else if (live.indexOf(tank) > 1) out.push({ warn: true, text: memberById(tank.id).name + ' is too far back to hold the monsters’ attention. Move your tank to the front.' });
    else out.push({ text: memberById(tank.id).name + ' holds the front and draws the attacks.' });
    for (const h of live.filter(x => x.cls === 'healer')) {
      const far = Math.max(...live.map(x => Math.abs(x.i - h.i)));
      out.push({ warn: far >= 4, text: memberById(h.id).name + (far >= 3 ? ' is far from part of the line. Heals on the far end drop to ' + Math.round(Math.max(0.4, 1 - 0.15 * far) * 100) + '%.' : ' can reach everyone in the line well.') });
    }
    const rear = live[live.length - 1];
    if (rear && live.length > 1) out.push(rear.cls === 'tank' ? { text: memberById(rear.id).name + ' guards the rear against ambushes.' } : { warn: ['healer', 'mage', 'ranger', 'bard'].includes(rear.cls), text: memberById(rear.id).name + ' takes the first blows when monsters ambush from behind.' });
    return out;
  }



  // ---------- camp jobs ----------
  // Companions resting at the campfire can take a job that helps the whole party. The bonus grows
  // with the companion's level (square root), and half again when the job suits their class.
  const JOBS = [
    { id: 'forage', name: 'Forager', stat: 'loot', aff: 'rogue', base: 0.03, icon: 'bag', fmt: 'more gear drops', desc: 'Scours the floors behind the party for anything worth carrying.' },
    { id: 'smith', name: 'Runesmith', stat: 'dps', aff: 'mage', base: 0.02, icon: 'hammer', fmt: 'party damage', desc: 'Etches the party’s weapons with Rift-glass runes.' },
    { id: 'herb', name: 'Herbalist', stat: 'heal', aff: 'healer', base: 0.02, icon: 'leaf', fmt: 'healing', desc: 'Brews poultices from the cavern moss.' },
    { id: 'armor', name: 'Armorer', stat: 'hp', aff: 'tank', base: 0.02, icon: 'shield', fmt: 'party health', desc: 'Hammers dents out of shields and straps on spare plate.' },
    { id: 'prospect', name: 'Prospector', stat: 'gold', aff: 'rogue', base: 0.025, icon: 'coin', fmt: 'gold', desc: 'Pans the underground streams for coin the dead left behind.' },
    { id: 'lamp', name: 'Lamplighter', stat: 'lamp', aff: 'necro', base: 0.35, icon: 'lamp', fmt: 'lantern oil per guardian', desc: 'Trims the wick and rations the oil.' },
    { id: 'quarter', name: 'Quartermaster', stat: 'wage', aff: 'tank', base: 0.01, icon: 'coin', fmt: 'off hire wages', desc: 'Keeps the Guild Hall ledgers and haggles every hire\u2019s wage down. Draws no wage of their own while on the job.' },
  ];
  // Extra job output from what a companion wears: job affixes plus a job set.
  function jobGear(s, id, jid) {
    const g = equipped(s, id); let v = 0, n = 0;
    for (const p in g) { const it = itemOf(s, g[p]); if (!it) continue; if (it.aff && it.aff.j === jid) v += it.aff.v * (1 + 0.1 * it.up); if (it.jset === jid) n++; }
    return v + (n >= 3 ? JOB_SET_THREE : n >= 2 ? JOB_SET_TWO : 0);
  }
  const jobSetCount = (s, id, jid) => { const g = equipped(s, id); let n = 0; for (const p in g) { const it = itemOf(s, g[p]); if (it && it.jset === jid) n++; } return n; };
  function jobValue(s, job, id) {
    const m = memberById(id); if (!m) return 0;
    const tr = s.traits && s.traits[id] && s.traits[id].camp.k === 'job' ? s.traits[id].camp.v : 0;
    return job.base * Math.sqrt(Math.max(1, lvl(s, id))) * (m.cls === job.aff ? 1.5 : 1) * (1 + (m.tier || 0)) * (1 + (m.job || 0)) * (1 + jobGear(s, id, job.id)) * (1 + tr);
  }
  const jobFree = (s, id) => id && id !== 'you' && s.unlocked.includes(id) && !s.party.includes(id) && !isGuest(s, id) && !onExp(s, id) && !sittingOut(s, id);
  function campBonus(s, stat) {
    if (!s.jobs) return 0;
    let v = 0;
    for (const j of JOBS) if (j.stat === stat) { const id = s.jobs[j.id]; if (jobFree(s, id)) v += jobValue(s, j, id); }
    return v;
  }
  function jobOf(s, id) { for (const k in (s.jobs || {})) if (s.jobs[k] === id) return JOBS.find(j => j.id === k); return null; }
  function assignJob(s, id, jobId) {
    s.jobs = s.jobs || {};
    for (const k in s.jobs) if (s.jobs[k] === id) delete s.jobs[k];
    if (!jobId) return true;
    if (!JOBS.some(j => j.id === jobId) || !jobFree(s, id) || !canUse(s, 'jobs')) return false;
    if (!s.jobs[jobId] && Object.keys(s.jobs).length >= jobSlots(s)) return false;
    s.jobs[jobId] = id; offGuard(s, [id]); return true;
  }
  const jobText = (job, v) => job.stat === 'lamp' ? '+' + v.toFixed(1) + 's ' + job.fmt : '+' + Math.round(v * 100) + '% ' + job.fmt;

  // ---------- Rift-glass (roadmap Act III, built v146) ----------
  // A crafting material from Act Three on: guardians past floor RIFT_FROM drop it now and then (more in the Eternal
  // Crystal), and Hard or harder expeditions bring some home once you have reached Act Three. At the Enchanter it
  // turns a tier IX enchant into tier X (written '0' in an item's en string). Rift-glass pieces are bound to the Hold:
  // the Market and Mail servers only accept tiers 1-9.
  const RIFT_FROM = 230, RIFT_COST = 8, RIFT_DUST = 500;
  const riftCost = () => ({ glass: RIFT_COST, dust: RIFT_DUST });
  const riftBound = it => /[a-m]0/.test((it && it.en) || '');
  function riftInfuse(s, uid, k) {
    const it = itemOf(s, uid); if (!it) return { ok: false, why: 'No such item' };
    if (!atShop(s, 'ench')) return { ok: false, why: 'Only at the Enchanter' };
    const l = enchList(it), x = l[k]; if (!x || x.t !== 9) return { ok: false, why: 'Only a tier IX enchant takes Rift-glass' };
    if ((s.rglass || 0) < RIFT_COST) return { ok: false, why: 'Not enough Rift-glass' };
    if ((s.dust || 0) < RIFT_DUST) return { ok: false, why: 'Not enough Dust' };
    s.rglass -= RIFT_COST; s.dust -= RIFT_DUST; x.t = 10; it.en = enchStr(l); enchDirty && enchDirty();
    s.stats.riftInfused = (s.stats.riftInfused || 0) + 1;
    return { ok: true };
  }

  // ---------- Expeditions (roadmap Act I, built v146; John, 30 Nov 2026: "all features we want built in") ----------
  // The Expedition Board at the Guild Hall posts EXP_OFFERS jobs every 4 hours. Send resting companions (not in the
  // party) out on one: up to three per job. The outcome is rolled when they leave and shown when they come back.
  // Success pays gold, hero XP, Dust and sometimes gear (rarely a region set piece); failure sends them home to rest;
  // on Deadly and Legendary jobs a hired NPC can fall and leave the company (gear stays in the bag). The Mercy Corps can
  // carry a fallen hire home for a day. Story and Legendary companions never fall. Successes earn ranks with perks.
  // Gold is kept to at most a few minutes of normal income (the server's save check allows 50x a player's own rate).
  // Dust is three times what it was before v209, so two visits a day pay for about one relic raise a day.
  const EXP_DUST = 1.8;
  const EXP_ROTATE = 4 * 3600e3, EXP_OFFERS = 4, EXP_RUNS = 3, EXP_TEAM = 3, EXP_FALL_MS = 24 * 3600e3;
  const EXP_SKILLS = {
    might: { name: 'Might', cls: ['tank', 'paladin'] }, mending: { name: 'Mending', cls: ['healer', 'paladin', 'bard'] },
    stealth: { name: 'Stealth', cls: ['rogue', 'ranger'] }, arcana: { name: 'Arcana', cls: ['mage'] }, spirit: { name: 'Spirit', cls: ['necro'] },
  };
  const EXP_DIFF = [
    { id: 'easy', name: 'Easy', p: 0.7, gr: 0.1, rw: 1, fall: 0, len: [0.5, 1, 2] },
    { id: 'fair', name: 'Fair', p: 0.55, gr: 0.25, rw: 1.6, fall: 0, len: [1, 2, 4] },
    { id: 'hard', name: 'Hard', p: 0.42, gr: 0.45, rw: 2.5, fall: 0, len: [2, 4, 8] },
    { id: 'deadly', name: 'Deadly', p: 0.32, gr: 0.7, rw: 4, fall: 0.35, len: [4, 8, 12] },
    { id: 'legendary', name: 'Legendary', p: 0.22, gr: 1, rw: 7, fall: 0.5, len: [8, 12, 24] },
    // Nexus expeditions (roadmap Act IV): only once a hero has reached Act Four. The hardest jobs; hires can fall.
    { id: 'nexus', name: 'Nexus', p: 0.15, gr: 1.25, rw: 10, fall: 0.6, len: [12, 24], nexus: 1 },
  ];
  const EXP_KINDS = [
    { id: 'scout', name: 'Scout {r}', skill: 'stealth', text: 'Map the side passages of {r} and come back alive.' },
    { id: 'escort', name: 'Escort a Mercy Corps caravan', skill: 'mending', text: 'Walk medics and supplies through {r} to a camp of wounded.' },
    { id: 'glass', name: 'Recover lantern-glass', skill: 'arcana', text: 'Old lantern-glass lies in the rubble of {r}. Bring back what you can.' },
    { id: 'warband', name: 'Break a warband camp', skill: 'might', text: 'A warband has dug in at {r}. Drive them out.' },
    { id: 'echo', name: 'Hunt a guardian’s echo', skill: 'spirit', text: 'Something that sounds like {g} still walks {r}. Lay it to rest.' },
    { id: 'nexus', name: 'Nexus run: {r}', skill: 'might', text: 'A Nexus expedition into {r}. The hardest job there is. Each success counts for your alliance.', side: 1 },
    { id: 'contract', name: 'Alliance contract: {r}', skill: 'stealth', text: 'Your alliance wants {r} held. Pays half again, and counts for your alliance.', side: 1 },
  ];
  const EXP_RANKS = [{ n: 0, name: 'Recruit', p: 0, rw: 0 }, { n: 3, name: 'Veteran', p: 0.05, rw: 0 }, { n: 10, name: 'Elite', p: 0.1, rw: 0.1 }, { n: 25, name: 'Champion', p: 0.15, rw: 0.25 }];
  const EXP_RAR_P = { common: 0, uncommon: 0.02, rare: 0.04, epic: 0.06, legendary: 0.08 };
  function expState(s, now) {
    now = now || Date.now();
    s.exp = s.exp || { at: 0, offers: [], runs: [], wins: {}, rest: {}, fallen: [] };
    const x = s.exp; x.wins = x.wins || {}; x.rest = x.rest || {}; x.fallen = (x.fallen || []).filter(f => f.until > now); x.runs = x.runs || [];
    for (const k in x.rest) if (x.rest[k] <= now) delete x.rest[k];
    const win = Math.floor(now / EXP_ROTATE) * EXP_ROTATE;
    if (x.at !== win) { x.at = win; x.offers = rollExpOffers(s, Math.random); }
    return x;
  }
  const expRuns = s => EXP_RUNS + [0, 1, 2, 2, 3, 3][holdOn(s, 'gate')];
  const expSpeed = s => [1, 1, 1, 0.9, 0.9, 0.75][holdOn(s, 'gate')];
  const expRank = (s, id) => { const w = (s.exp && s.exp.wins && s.exp.wins[id]) || 0; let r = EXP_RANKS[0]; for (const k of EXP_RANKS) if (w >= k.n) r = k; return r; };
  const onExp = (s, id) => !!(s.exp && s.exp.runs && s.exp.runs.some(r => r.team.includes(id)));
  const expResting = (s, id, now) => !!(s.exp && s.exp.rest && s.exp.rest[id] > (now || Date.now()));
  // The best gear rating among your companions: job minimums are set from it, so the board fits your company.
  const expTopGear = s => Math.max(40, ...s.unlocked.filter(id => id !== 'you' && !isGuest(s, id)).map(id => gearRating(s, id)));
  function rollExpOffers(s, r) {
    const out = [], top = expTopGear(s), deep = Math.max(1, Math.min(s.maxFloorEver || 1, floorCap(s))), regs = Math.max(1, Math.min(REGIONS, Math.ceil(deep / 10)));
    for (let i = 0; i < EXP_OFFERS + (holdOn(s, 'maproom') >= 4 ? 1 : 0); i++) {
      const di = Math.min(4, Math.floor(Math.pow(r(), 1.6) * 5)), d = EXP_DIFF[di], k = EXP_KINDS.filter(q => !q.side)[Math.floor(r() * 5)];
      const reg = Math.floor(r() * regs), hrs = d.len[Math.floor(r() * d.len.length)];
      out.push({ id: 'e' + Date.now().toString(36) + i + Math.floor(r() * 1e4), k: k.id, d: d.id, reg, f: Math.min(deep, reg * 10 + 10), h: hrs, min: Math.max(10, Math.round(top * d.gr)) });
    }
    // one Nexus job per board in Act Four, and one contract for your own alliance from Act Three
    if (deep > 310) { const d = EXP_DIFF.find(q => q.nexus), reg = 31 + Math.floor(r() * Math.max(1, regs - 31)); out[0] = { id: 'n' + Date.now().toString(36) + Math.floor(r() * 1e4), k: 'nexus', d: d.id, reg: Math.min(reg, regs - 1), f: deep, h: d.len[Math.floor(r() * d.len.length)], min: Math.max(10, Math.round(top * d.gr)) }; }
    if (deep > 230 && sideOf(s)) { const d = EXP_DIFF[2 + Math.floor(r() * 2)], reg = Math.floor(r() * regs); out[out.length - 1] = { id: 'c' + Date.now().toString(36) + Math.floor(r() * 1e4), k: 'contract', side: sideOf(s), d: d.id, reg, f: Math.min(deep, reg * 10 + 10), h: d.len[Math.floor(r() * d.len.length)], min: Math.max(10, Math.round(top * d.gr)) }; }
    return out;
  }
  const expDiff = o => EXP_DIFF.find(d => d.id === o.d) || EXP_DIFF[0];
  const expKind = o => EXP_KINDS.find(k => k.id === o.k) || EXP_KINDS[0];
  const expTitle = o => expKind(o).name.replace('{r}', BIOMES[o.reg] ? BIOMES[o.reg].name : 'the Deep');
  const expText = o => expKind(o).text.replace('{r}', BIOMES[o.reg] ? BIOMES[o.reg].name : 'the Deep').replace('{g}', BIOMES[o.reg] ? BIOMES[o.reg].boss : 'a guardian');
  // Who can go: companions resting at the fire (not in the party), not borrowed, not out already and not resting.
  const expFree = (s, id, now) => !!id && id !== 'you' && s.unlocked.includes(id) && !s.party.includes(id) && !isGuest(s, id) && !onExp(s, id) && !expResting(s, id, now) && !sittingOut(s, id);
  // Odds of success for a team (ids) on an offer. The leader's gear against the minimum counts most.
  function expOdds(s, o, ids) {
    const d = expDiff(o), sk = EXP_SKILLS[expKind(o).skill];
    ids = (ids || []).filter(Boolean); if (!ids.length) return 0;
    const gr = ids.map(id => gearRating(s, id)), lead = Math.max(...gr);
    if (lead < o.min) return 0;
    let p = d.p + 0.2 * Math.min(1, (lead - o.min) / Math.max(10, 2 * o.min));
    ids.forEach((id, i) => {
      const m = memberById(id); if (!m) return;
      const fit = sk.cls.includes(m.cls), w = i === 0 ? 1 : i === 1 ? 0.6 : 0.4;
      p += w * ((fit ? 0.08 : 0) + (EXP_RAR_P[npcRarOf(s, id) || 'common'] || 0) + expRank(s, id).p);
    });
    if (ids.length > 1) p += 0.05 * (ids.length - 1);
    p += HOLD_ODDS[holdOn(s, 'maproom')];
    return Math.max(0.05, Math.min(0.95, p));
  }
  // What a success brings back (gear is rolled on return).
  function expReward(s, o, ids) {
    const d = expDiff(o), f = Math.max(1, o.f), sq = Math.sqrt(o.h), rk = 1 + Math.max(0, ...ids.map(id => expRank(s, id).rw));
    return {
      gold: foeGold(f, false) * goldBase(s) * npGold(s) * 8 * d.rw * sq * rk * (o.k === 'contract' ? 1.5 : 1),
      dust: Math.round((10 + f * 1.2) * EXP_DUST * d.rw * sq * rk * npBonus(s)),
      xp: 2 * d.rw * sq * rk,
      gear: Math.min(1, 0.25 + 0.1 * d.rw), rset: d.rw >= 4 ? 0.02 * d.rw : 0,
    };
  }
  function expSend(s, oid, ids, now, rng) {
    now = now || Date.now(); const x = expState(s, now), r = rng || Math.random, o = x.offers.find(y => y.id === oid);
    if (!canUse(s, 'exp')) return { ok: false, why: 'Expeditions open at hero level ' + unlockOf('exp').lv };
    if (!o) return { ok: false, why: 'That job is gone' };
    ids = Array.from(new Set((ids || []).filter(Boolean))).slice(0, EXP_TEAM);
    if (!ids.length) return { ok: false, why: 'Choose who goes' };
    if (x.runs.length >= expRuns(s)) return { ok: false, why: 'Only ' + expRuns(s) + ' expeditions can be out at once' };
    if (!ids.every(id => expFree(s, id, now))) return { ok: false, why: 'Someone in that team can’t go right now' };
    const p = expOdds(s, o, ids); if (!p) return { ok: false, why: 'Nobody in the team meets the gear rating of ' + o.min };
    const d = expDiff(o), ok = r() < p;
    // a fall can only happen on a failed Deadly or Legendary job, and only to a hired NPC (never story or Legendary companions)
    const fell = !ok && d.fall ? ids.filter(id => s.hires && s.hires[id] && !LEGENDS.includes(id) && r() < d.fall / ids.length) : [];
    if (s.jobs) for (const k in s.jobs) if (ids.includes(s.jobs[k])) delete s.jobs[k];
    const fast = ids.some(id => expRank(s, id).n >= 10) ? 0.9 : 1;
    x.runs.push({ o, team: ids, at: now, end: now + o.h * 3600e3 * fast * expSpeed(s), ok, fell, p });
    x.last = ids.slice(); offGuard(s, ids); // x.last: the Map Room's "same team" button
    x.offers = x.offers.filter(y => y !== o);
    s.stats.expSent = (s.stats.expSent || 0) + 1; qEv(s, 'expsend');
    return { ok: true, p };
  }
  // Bring a finished expedition home. Returns what happened.
  function expClaim(s, i, now, rng, events) {
    now = now || Date.now(); const x = expState(s, now), run = x.runs[i], r = rng || Math.random;
    if (!run || run.end > now) return null;
    x.runs.splice(i, 1);
    const team = run.team.filter(id => s.unlocked.includes(id)), out = { o: run.o, team, ok: run.ok, fell: [], gold: 0, dust: 0, xp: 0, items: [] };
    if (run.ok) {
      const w = expReward(s, run.o, team);
      out.gold = w.gold; s.gold += w.gold; s.stats.goldEarned += w.gold;
      out.dust = w.dust; s.dust = (s.dust || 0) + w.dust;
      out.xp = craftXp(s, w.xp, events, 'exp');
      const f = Math.max(1, Math.min(run.o.f, floorCap(s)));
      if (r() < w.rset) { const it = rollRegionSet(s, f, r); if (it) out.items.push(it); }
      if (r() < w.gear) out.items.push(rollGear(s, f, { boost: expDiff(run.o).rw / 4 }, r));
      if (run.o.k === 'nexus' && r() < ASET_EXP) { const it = rollAllySet(s, Math.max(f, ASET_FROM), r); if (it) out.items.push(it); }
      for (const it of out.items) {
        // full pack: same rules as a monster drop (set pieces are kept or left behind, never sold); gold from a sale counts in out.gold
        // auto-scrap is the player's own rule, not a full pack (John, 2 Dec 2026: "bag full, sold" with a Bag of Holding)
        const g0 = s.gold, d0 = s.dust || 0, k = packFind(s, it, null, { q: false, f });
        out.gold += s.gold - g0; out.dust += (s.dust || 0) - d0;
        if (k === 'scrap') it.scrap = 1; else if (k === 'sold') it.sold = 1; else if (k === 'left') it.left = 1;
      }
      if (expDiff(run.o).rw >= 2.5 && (s.maxFloorEver || 0) > RIFT_FROM) { out.glass = 1 + (expDiff(run.o).rw >= 4 ? 1 : 0) + (expDiff(run.o).rw >= 7 ? 1 : 0); s.rglass = (s.rglass || 0) + out.glass; }
      if (expDiff(run.o).rw >= 2.5) { const eg = eggFind(s, 'exp', f, r, events, now); if (eg) out.egg = eg; }
      for (const id of team) x.wins[id] = (x.wins[id] || 0) + 1;
      s.stats.expWon = (s.stats.expWon || 0) + 1; evUse(s, 'expw', now); qEv(s, 'expwin');
      if (run.o.k === 'contract' || run.o.k === 'nexus') { const wk = Math.floor(now / 6048e5); x.ally = x.ally && x.ally.w === wk ? x.ally : { w: wk, n: 0 }; x.ally.n++; s.stats.allyJobs = (s.stats.allyJobs || 0) + 1; }
    } else {
      for (const id of team) if (!run.fell.includes(id)) x.rest[id] = now + Math.min(6, 1 + run.o.h / 4) * 3600e3;
      for (const id of run.fell.filter(id => s.unlocked.includes(id) && s.hires && s.hires[id])) {
        const hr = s.hires[id];
        x.fallen.push({ id, until: now + EXP_FALL_MS, lv: lvl(s, id), hire: JSON.parse(JSON.stringify(hr)), traits: s.traits && s.traits[id], wins: x.wins[id] || 0, cost: expRescueCost(s, hr.rar) });
        s.unlocked = s.unlocked.filter(y => y !== id); s.party = s.party.map(y => y === id ? null : y);
        if (s.autoTrain) delete s.autoTrain[id];
        delete s.gear[id]; delete s.hp[id]; delete s.down[id]; if (s.traits) delete s.traits[id]; delete s.levels[id]; delete s.hires[id];
        out.fell.push(id);
      }
      s.stats.expLost = (s.stats.expLost || 0) + 1;
    }
    events && events.push(Object.assign({ type: 'expback' }, out));
    return out;
  }
  const expRescueCost = (s, rar) => ({ gold: npcCost(s, rar || 'common', 'bench').gold || 0, dust: 25 + 15 * Math.max(0, NPC_RAR.findIndex(x => x.id === rar)) });
  // The Mercy Corps carries a fallen hire home (within a day): they come back at the same power level.
  function expRescue(s, id, now) {
    now = now || Date.now(); const x = expState(s, now), f = x.fallen.find(y => y.id === id);
    if (!f) return { ok: false, why: 'Too late' };
    if (companions(s).length >= rosterCap(s)) return { ok: false, why: 'No free spot at the Campfire' };
    const c = f.cost; if (s.gold < c.gold || (s.dust || 0) < c.dust) return { ok: false, why: s.gold < c.gold ? 'Not enough gold' : 'Not enough Dust' };
    s.gold -= c.gold; s.dust -= c.dust;
    s.hires = s.hires || {}; s.hires[id] = f.hire; if (f.hire.m) dyn[id] = npcMember(f.hire.m);
    s.levels[id] = f.lv; if (f.traits) { s.traits = s.traits || {}; s.traits[id] = f.traits; }
    if (s.gone) delete s.gone[id];
    recruit(s, id); x.fallen = x.fallen.filter(y => y !== f);
    return { ok: true };
  }

  // ---------- camp, store and consumables ----------
  // Two kinds of camp (John, 2026-11-23):
  // - The main camp on floor 1 does everything: swap companions, recruit, train camp companions, change gear.
  //   Going back costs your place: you come back down at the top of the region you left (floor 99 -> 91).
  // - A Campfire Draught makes a field camp anywhere: change your party's gear and carry on from the same floor,
  //   but no companion swaps or camp training.
  const CAMP_FLOOR = 1, DRAUGHT_TIME = 60, OIL_TIME = 15;
  const atCamp = (s, now) => s.floor <= CAMP_FLOOR || (s.campUntil || 0) > (now || Date.now());
  const atMainCamp = s => s.floor <= CAMP_FLOOR;
  const regionTop = f => Math.max(2, Math.floor((Math.max(1, f) - 1) / 10) * 10 + 1);
  const campLeft = (s, now) => Math.max(0, ((s.campUntil || 0) - (now || Date.now())) / 1000);
  const SHOP = [
    { id: 'draught', name: 'Campfire Draught', icon: 'flame', desc: 'Drink it anywhere to make a field camp for ' + DRAUGHT_TIME + ' seconds. Change your party\'s gear and keep your place on the floor. Companion swaps still need the main camp.' },
    { id: 'oil', name: 'Flask of Lantern Oil', icon: 'oil', desc: 'Pour it during a guardian fight for ' + OIL_TIME + ' more seconds before the lantern gutters.' },
  ].concat(TONICS);
  function shopPrice(s, id) {
    // Steady dive-income average (pipRate), not the party seated right now: benching strong heroes in camp made
    // tonics nearly free to stockpile (same fix as Pip, Bounty Board).
    const income = pipRate(s) * 60;
    const t = tonicById(id);
    if (t) return Math.max(60, Math.round(income * t.mult));
    return Math.max(id === 'draught' ? 40 : 25, Math.round(income * (id === 'draught' ? 2 : 1.5)));
  }
  // The walk back up to the main camp is free in gold; its price is restarting at the top of the region.
  const CAMP_FREE_FLOOR = 10;
  const campCost = s => 0;
  function buyShop(s, id, n) {
    n = n || 1; const c = shopPrice(s, id) * n;
    if (!SHOP.some(x => x.id === id) || c > s.gold) return false;
    s.gold -= c; s.items = s.items || {}; s.items[id] = (s.items[id] || 0) + n; qSpend(s, 'store', c); return true;
  }
  function useDraught(s, now) {
    now = now || Date.now();
    if (!s.items || !(s.items.draught > 0)) return false;
    s.enchAt = 0; s.shopK = null; s.items.draught--; s.campUntil = Math.max(now, s.campUntil || 0) + (DRAUGHT_TIME + kup(s, 'draught')) * 1000; qEv(s, 'draught'); return true;
  }
  function useOil(s) {
    if (!s.foe || !isBossFloor(s.floor) || !s.items || !(s.items.oil > 0) || s.lantern <= 0) return false;
    s.items.oil--; s.lantern = Math.max(0, s.lantern - OIL_TIME); qEv(s, 'oil'); return true;
  }

  // ---------- setup and guests ----------
  function startGame(s, mode, cls, name, side) {
    s.mode = 'multi'; s.hero = { cls, name, side: SIDES[side] ? side : 'unsworn' };
    if (s.hero.side !== 'unsworn' && s.hero.side !== 'mercy') s.lore['war_' + s.hero.side] = Date.now();
    if (s.hero.side === 'mercy') s.lore.mercy = Date.now();
    registerHero(s);
    s.levels.you = 1; s.party[0] = 'you'; if (!s.unlocked.includes('you')) s.unlocked.unshift('you'); s.hp.you = maxHpOf(s, 'you');
  }
  // A build card from the server: finite, non-negative numbers only (anything else means the old level-only copy).
  function cleanCard(b) {
    if (!b || typeof b !== 'object') return null;
    const n = v => (typeof v === 'number' && isFinite(v) && v >= 0 ? Math.min(v, 1e300) : 0);
    const c = { d: n(b.d), h: n(b.h), hl: n(b.hl), pc: Math.min(1, n(b.pc)), t: Math.min(NP_MAX, n(b.t) | 0) };
    return c.h > 0 ? c : null;
  }
  // Your own hero's card, without the bonuses that come from your own borrowed heroes or the Lantern Keeper.
  function buildCard(s) {
    if (!s.hero || !lvl(s, 'you')) return null;
    const f = friendMult(s) * keeperMult(s), fed = 1 - hunger(s); // your own hunger stays home: the party you visit has its own
    return { d: steadyDps(s, 'you') / f / fed / (1 + leadBonus(s)) / (1 + songVal(s, 'pdps')) / (1 + (asetParty(s) ? ASET_PDPS : 0)), h: maxHpOf(s, 'you') / fed, hl: CLASSES[heroCls(s)] && CLASSES[heroCls(s)].heal ? healPerSec0(s, 'you') / f / pathHeal(s) : 0, pc: pierceOf(s, 'you'), t: npTier(s) };
  }
  // A newer card or level for a hero already in your party (from the Players Guild). The game asks for fresh cards
  // every GUEST_REFRESH and on each camp return (John, 26 Nov 2026: no more dismiss and re-invite to update them).
  // Growth lands at once. A weaker card (gear stripped or swapped to Gold Find, a reset) waits GUEST_DROP_HOLD and only
  // lands if it is still the newest card then, so a quick swap or a strip timed to a refresh changes nothing.
  const GUEST_REFRESH = 5 * 6e4, GUEST_DROP_HOLD = 30 * 6e4;
  const cardLower = (a, b) => !!(a && b && (a.d < b.d * 0.999 || a.h < b.h * 0.999 || a.hl < (b.hl || 0) * 0.999));
  function refreshGuest(s, g, now) {
    const x = (s.guests || []).find(y => y.id === g.id); if (!x) return false;
    now = now || Date.now();
    const was = JSON.stringify([x.level, x.bp, x.drop]);
    const c = cleanCard(g.bp);
    if (c && x.bp && cardLower(c, x.bp)) {
      // Hold the weaker card (and the level that came with it) until it has stood for GUEST_DROP_HOLD.
      // The clock starts at the first weaker card; later weaker cards replace it without restarting the clock.
      x.drop = { bp: c, lv: g.level ? Math.max(1, Math.floor(g.level)) : x.level, at: x.drop && x.drop.at <= now ? x.drop.at : now };
      if (now - x.drop.at >= GUEST_DROP_HOLD) { x.bp = x.drop.bp; x.level = x.drop.lv; delete x.drop; }
    } else {
      if (g.level) x.level = Math.max(1, Math.floor(g.level));
      if (c) x.bp = c;
      delete x.drop;
    }
    gkCache = { s: null, t: -1, v: {} }; // the cap is worked out again from the new card
    if (s.hp[x.id] != null) s.hp[x.id] = Math.min(s.hp[x.id], maxHpOf(s, x.id));
    return JSON.stringify([x.level, x.bp, x.drop]) !== was;
  }
  function addGuest(s, g) {
    // g: { id, name, cls, level } from the hero board
    if (s.mode !== 'multi') return false;
    s.guests = (s.guests || []).filter(x => x.id !== g.id);
    s.guests.push({ id: g.id, name: g.name, cls: g.cls, side: SIDES[g.side] ? g.side : null, level: Math.max(1, Math.floor(g.level)), bp: cleanCard(g.bp), at: Date.now() });
    registerHero(s);
    const slot = s.party.indexOf(null);
    if (slot >= 0) s.party[slot] = g.id;
    s.hp[g.id] = maxHpOf(s, g.id);
    return true;
  }
  function dismissGuest(s, id) {
    s.guests = (s.guests || []).filter(x => x.id !== id);
    s.party = s.party.map(x => x === id ? null : x);
    delete s.hp[id]; delete dyn[id];
  }
  function train(s, id, n) {
    if (!s.unlocked.includes(id) || isGuest(s, id)) return false;
    if (n === 'max') n = maxAffordable(s, id);
    if (n <= 0) return false;
    const c = trainCost(s, id, n), dd = trainDust(s, id, n);
    if (c > s.gold || dd > (s.dust || 0)) return false;
    const before = maxHpOf(s, id), lv0 = lvl(s, id), top = lv0 >= 0.8 * Math.max(...s.unlocked.filter(x => !isGuest(s, x)).map(x => lvl(s, x)));
    s.gold -= c; if (dd) { s.dust -= dd; s.stats.trainDust = (s.stats.trainDust || 0) + dd; } s.levels[id] = lvl(s, id) + n;
    if (!s.down[id]) s.hp[id] = Math.min(maxHpOf(s, id), (s.hp[id] || before) + (maxHpOf(s, id) - before));
    qEv(s, 'train', { id, n, dust: dd, top }); qSpend(s, 'train', c);
    return true;
  }
  const alive = s => s.party.filter(id => id && !s.down[id] && lvl(s, id));

  // ---------- foes ----------
  const PACK_CHANCE = 0.06, PACK_FLOOR = 3, PACK_GOLD = 2, PACK_XP = 2; // ambush of n foes: n x 2 hero XP and gold (John, 2026-11-24: 3% -> 6%)
  // Mercy Corps encounters (John, 2026-11-24): rare, random, active play only, floor 5+.
  //  Rescue: a monster has a Mercy Corps companion captive. Kill it and the freed companion's thanks give +30% hero XP for 15 minutes.
  //  Wounded: a Mercy Corps companion lies hurt on the path. Nobody fights; your healers pour their healing into them (taps
  //  bandage a little, Lantern Hymn a lot). Heal them to full within AID_TIME and the party gets +15% damage and healing for 15 minutes.
  //  If time runs out, other medics carry them to safety: no penalty.
  const MERCY_FLOOR = 5, MERCY_COOL = 15 * 60000, RESCUE_CHANCE = 0.0025, WOUNDED_CHANCE = 0.002, MERCY_MIN = 15;
  const RESCUE_FX = { xp: 0.3 }, AID_FX = { pdps: 0.15, pheal: 0.15 }, AID_TIME = 45, AID_SEC = 18, AID_TAP = 0.006, AID_HYMN = 0.2;
  const MERCY_NAMES = ['Sister Odessa', 'Brother Fenn', 'Medic Juniper', 'Corpsman Hale', 'Warden Ines', 'Sister Marigold', 'Brother Tobin', 'Medic Saoirse'];
  const mercyActive = (s, now) => now - (s.actAt || 0) < 5000;
  const mercyXpOn = (s, now) => (s.mercyXp || 0) > (now || Date.now());
  const mercyAidOn = (s, now) => (s.mercyAid || 0) > (now || Date.now());
  const partyHeal = s => s.party.reduce((a, id) => a + healPerSec(s, id), 0);
  // Called when a new foe is due. Returns a Mercy Corps encounter, or null for a normal foe.
  function mercyFoe(s, now, rng) {
    const r = rng || Math.random, f = s.floor;
    if (f < MERCY_FLOOR || isBossFloor(f) || (s.wb && s.wb.until > now) || now < (s.mercyNext || 0) || !mercyActive(s, now) || !evOk(s, 'mercy', now)) return null;
    if (s.goblin && s.goblin.item && f >= s.goblin.floor) return null;
    const who = MERCY_NAMES[Math.floor(r() * MERCY_NAMES.length)], roll = r() / (postOn(s, 'thistle') ? 1 + UNIQ_THISTLE : 1), heal = partyHeal(s);
    if (heal > 0 && roll < WOUNDED_CHANCE) {
      const max = Math.max(200, heal * AID_SEC / 0.9);
      s.mercyNext = now + MERCY_COOL; s.stats.mercySeen = (s.stats.mercySeen || 0) + 1; evUse(s, 'mercy', now);
      return { name: who + ', wounded', who, wounded: 1, sprite: 'healer', boss: false, chest: false, elite: false, side: null, ambush: 0, pack: 0, hp: max * 0.1, max, hue: 0, atk: 0, mods: [], ward: 0, wardAt: 0, aidT: 0, sp: null };
    }
    if (roll >= WOUNDED_CHANCE && roll < WOUNDED_CHANCE + RESCUE_CHANCE) {
      const foe = makeFoe(s, r); if (foe.boss || foe.chest || foe.goblin || foe.pack || foe.world) return foe;
      foe.rescue = who; foe.hp *= 1.5; foe.max = foe.hp;
      s.mercyNext = now + MERCY_COOL; s.stats.mercySeen = (s.stats.mercySeen || 0) + 1; evUse(s, 'mercy', now);
      return foe;
    }
    return null;
  }
  function mercyAided(s, now, events) {
    const f = s.foe; if (!f || !f.wounded || f.hp < f.max - 1e-6) return false;
    s.mercyAid = Math.max(now, s.mercyAid || 0) + MERCY_MIN * 60000; s.stats.aided = (s.stats.aided || 0) + 1; qEv(s, 'aid');
    s.foe = null; s.foeGap = now + 900; events && events.push({ type: 'aided', who: f.who }); return true;
  }
  // NP+: every foe outside the shared world boss fight is tougher and hits harder (npFoeHp / npFoeAtk).
  function makeFoe(s, rng) {
    if (xmOn(s) && !(s.wb && s.wb.until > (s.clock || Date.now()))) return xmFoe(s, rng);
    const foe0 = makeFoe0(s, rng), foe = foe0 ? wlFoe(s, foe0, s.floor, s.clock || Date.now()) : foe0, mh = npFoeHp(s, s.floor), ma = npFoeAtk(s, s.floor);
    if (mh > 1 && foe && !foe.world && !foe.wounded && !foe.lock) { foe.hp *= mh; foe.max *= mh; foe.atk *= ma; if (!foe.chest && !foe.goblin) npMark(s, foe, rng); }
    return pathFoe(s, foe);
  }
  // NP+ marks: from NP+2 a share of monsters (15% per tier past 1, at most 75%) carries one mark, two from NP+6.
  // Guardians always carry one, two from NP+5, three from NP+8. Stoneskin and Spellproof never come together.
  function npMark(s, foe, rng) {
    const n = npFoeTier(s, s.floor), r = rng || Math.random; if (n < NP_MARK_TIER) return;
    const k = foe.boss ? (n >= 8 ? 3 : n >= 5 ? 2 : 1) : r() < Math.min(0.75, 0.15 * (n - 1)) ? (n >= 6 ? 2 : 1) : 0;
    let pool = NP_MOD_KEYS.slice(); foe.mods = foe.mods || [];
    for (let i = 0; i < k && pool.length; i++) {
      const m = pool[Math.floor(r() * pool.length)]; foe.mods.push(m);
      pool = pool.filter(x => x !== m && !(m === 'stone' && x === 'runed') && !(m === 'runed' && x === 'stone'));
    }
  }


  // ---------- Festivals and the one-year relic (roadmap, built v146) ----------
  // Four seasonal festivals, each a week long (UTC dates). While one runs, a three-step festival quest line counts what
  // you do from the moment you first play during it; finishing it earns a looks-only festival feat (no damage) and a
  // small purse. The Thaw also makes eels drop spring gifts (Dust). The one-year relic is a looks-only feat for everyone
  // who played in the first year, from Nov 22, 2027.
  const FESTIVALS = [
    { id: 'night26', name: 'The Longest Night', from: Date.UTC(2026, 11, 19), to: Date.UTC(2026, 11, 28), feat: 'fest_night', line: 'Lanterns hang over the Hold for the longest night of the year.',
      steps: [['bossKills', 25, 'Light the lanterns: beat 25 guardians'], ['chests', 10, 'Gather gifts: open 10 treasure chests'], ['kills', 3000, 'Keep the dark back: defeat 3,000 foes']] },
    { id: 'thaw27', name: 'The Thaw', from: Date.UTC(2027, 2, 14), to: Date.UTC(2027, 2, 22), feat: 'fest_thaw', thaw: 1, line: 'For one week the Weeping Aqueduct runs clean, and its eels carry spring gifts. They swim into the flooded rooms too: every wave you win there counts as an eel.',
      steps: [['eels', 40, 'Catch the run: defeat 40 eels'], ['bossKills', 25, 'Clear the channels: beat 25 guardians'], ['kills', 3000, 'Spring cleaning: defeat 3,000 foes']] },
    { id: 'summer27', name: 'Midsummer Ember Games', from: Date.UTC(2027, 5, 19), to: Date.UTC(2027, 5, 28), feat: 'fest_summer', line: 'The Ember Ring hosts the summer games, and the Hold turns out to watch.',
      steps: [['elites', 60, 'Warm up: beat 60 elite warband soldiers'], ['bossKills', 30, 'Champion’s round: beat 30 guardians'], ['kills', 4000, 'Endurance: defeat 4,000 foes']] },
    { id: 'harvest27', name: 'Harvest of the Bone Orchard', from: Date.UTC(2027, 9, 24), to: Date.UTC(2027, 10, 1), feat: 'fest_harvest', line: 'The Bone Orchard bears fruit one last time before the surge.',
      steps: [['chests', 15, 'Fill the baskets: open 15 treasure chests'], ['bossKills', 30, 'Bring in the sheaves: beat 30 guardians'], ['kills', 5000, 'The last harvest: defeat 5,000 foes']] },
  ];
  const YEAR_RELIC_AT = Date.UTC(2027, 10, 22), YEAR_START = Date.UTC(2026, 10, 22);
  const festNow = now => { now = now || Date.now(); return FESTIVALS.find(f => now >= f.from && now < f.to) || null; };
  const festStat = (s, k) => k === 'eels' ? (s.stats.eels || 0) : k === 'elites' ? (s.stats.elites || 0) : (s.stats[k] || 0);
  // Progress on the running festival: [{ text, n, need, done }], started from the first time it is seen.
  function festState(s, now) {
    const f = festNow(now); if (!f || !s.hero) return null;
    s.fest = s.fest || {}; const st = s.fest[f.id] = s.fest[f.id] || { base: {}, done: 0 };
    for (const [k] of f.steps) if (st.base[k] == null) st.base[k] = festStat(s, k);
    const steps = f.steps.map(([k, need, text]) => { const n = Math.max(0, festStat(s, k) - st.base[k]); return { k, text, n: Math.min(n, need), need, done: n >= need }; });
    return { f, st, steps, all: steps.every(x => x.done) };
  }
  function festClaim(s, now) {
    const x = festState(s, now); if (!x || !x.all || x.st.done) return null;
    x.st.done = now || Date.now();
    const gold = foeGold(lootF(Math.max(1, s.maxFloorEver || 1)), true) * goldBase(s) * npGold(s) * 20, dust = Math.round(50 + (s.maxFloorEver || 1) * 2);
    s.gold += gold; s.stats.goldEarned += gold; s.dust = (s.dust || 0) + dust;
    s.feats[x.f.feat] = Date.now();
    const egg = eggFest(s, null, now), stars = seaFest(s, x.f.id, now);
    return { gold, dust, stars, feat: x.f.feat, egg, waits: egg ? null : eggFestWaits(s) };
  }
  // ---------- The Christmas Road (John, 22 Dec 2026: "a new act that players can run through that's christmas themed that
  // is only open for a few days", with cosmetics worn over gear, potions and special items) ----------
  // A side road off the dive: XMAS_STOPS stops of XMAS_FOES foes, a boss on every 4th. s.xmas.on = the party walks it now;
  // s.floor, foeIdx and the story never move, so leaving puts the party back where it was. Foes are as strong as a floor
  // just short of the party's deepest this run (xmFloor), so new and deep heroes meet the same challenge, and each kill
  // pays gold, hero XP and gear as that floor does. Candy canes (s.xmas.canes) buy looks, treats and presents at the
  // stall. Nothing here needs the server. Not open to Hardcore heroes (a wipe there costs gear and lives).
  const XMAS = { id: 'xmas26', name: 'The Christmas Road', from: Date.UTC(2026, 11, 24, 5), to: Date.UTC(2026, 11, 29, 5), shopTo: Date.UTC(2027, 0, 1, 5) };
  const XMAS_STOPS = 12, XMAS_FOES = 100, XMAS_CANE = 0.2, XMAS_CANE_DAY = 120, XMAS_FIRST = 20, XMAS_BOSS_CANES = 40, XMAS_GIFT = 30, XMAS_PRESENT_DAY = 5;
  const XMAS_GOLD = 1.4; // about what the party's best farming floor pays (see docs/HANDOFF.md)
  const XMAS_SNOW_S = 6, XMAS_SNOW_COOL = 30, XMAS_GRUMP = 0.02;
  const xmOpen = now => { now = now || Date.now(); return now >= XMAS.from && now < XMAS.to; };
  const xmShop = now => { now = now || Date.now(); return now >= XMAS.from && now < XMAS.shopTo; };
  const XMAS_CH = [
    { name: 'Snowfall Lane', bg: ['#1c2f4c', '#0b1526'], accent: '#a8dcf0', foes: [['snowling', 'Grumbling Snowling'], ['snowling', 'Snowball Bandit'], ['gingerbread', 'Runaway Gingerbread'], ['giftmimic', 'Unwrapped Mimic']],
      boss: ['snowman', 'Old Frostbelly', 'gorge'] },
    { name: 'Gingerbread Row', bg: ['#3d2230', '#180c14'], accent: '#ffb3c1', foes: [['gingerbread', 'Burnt Gingerbread'], ['gingerbread', 'Icing Brute'], ['nutcracker', 'Tin Drummer'], ['giftmimic', 'Ribbon Mimic']],
      boss: ['nutcracker', 'Captain Crackjaw', 'charge'] },
    { name: 'The Coal Works', bg: ['#2a2230', '#0e0a12'], accent: '#ffcf6a', foes: [['nutcracker', 'Wind-up Guard'], ['coalimp', 'Coal Imp'], ['coalimp', 'Soot Snatcher'], ['snowling', 'Sooty Snowling'], ['giftmimic', 'Stolen Present']],
      boss: ['coalking', 'The Coal King', 'slam'] },
  ];
  const xmCh = stop => XMAS_CH[Math.min(2, Math.floor((Math.max(1, stop) - 1) / 4))];
  const xmBossStop = stop => stop % 4 === 0;
  const XMAS_STORY = {
    start: { t: 'A Rift in the Snow', l: [['Narrator', 'lamp', 'Deep in the dark, snow is falling where no snow can fall. It blows out of a rift, hanging open in the wall, and it smells of cinnamon.'],
      ['Old Thessaly', 'lamp', 'I have never seen a rift glow like that one. Stay back, all of you. It is starting to pull...'],
      ['Narrator', 'xrift', 'The rift takes the whole party at once. There is a rush of cold and the sound of bells, and then you are standing on a snowy road, in another world.'],
      ['Nutmeg', 'gingerbread', 'You came through! It is Christmas here, or it was. The Coal King sent his grumps to steal the twelve lights off our great tree, and the presents too.'],
      ['Nutmeg', 'gingerbread', 'Without the lights the rift will not hold. Help us bring them home, and it will take you back to yours.']] },
    4: { t: 'Four Lights Home', l: [['Old Frostbelly', 'snowman', 'Oof. Fair is fair. I only took this job because nobody ever builds me a friend.'],
      ['Nutmeg', 'gingerbread', 'We can fix that! There is a whole village of children up the road. Here, he dropped this hat. It suits you.']] },
    8: { t: 'Eight Lights Home', l: [['Captain Crackjaw', 'nutcracker', 'The King winds us up and we march. Nobody asked us where. Follow the coal smoke, delvers.'],
      ['Nutmeg', 'gingerbread', 'He gave us his scarf! Four more lights, and the last one is the star.']] },
    12: { t: 'The Star on the Tree', l: [['The Coal King', 'coalking', 'Every year they hang a stocking for me, and every year it is coal. I thought, if I had the lights, someone might visit.'],
      ['Nutmeg', 'gingerbread', 'Somebody did! Come up to the village. There is soup, and there is room.'],
      ['Narrator', 'lamp', 'Twelve lanterns burn on the tree again. The star goes up last, and the Coal King holds the ladder.'],
      ['Nutmeg', 'gingerbread', 'Look, the rift is glowing again. It will take you home now. Come back and see us while it is open!'],
      ['Narrator', 'xrift', 'A rush of cold, the sound of bells, and the stone of the Deep under your boots. There is still snow in your hair. Merry Christmas, Lanternhold.']] },
  };
  // Festive wear: worn over any outfit and gear, one each for head, neck and back. Looks only. 0 canes = a road reward.
  const XMAS_WEAR = [
    { id: 'santa', at: 'head', name: 'Santa Hat', cost: 0, from: 4 }, { id: 'elf', at: 'head', name: 'Elf Cap', cost: 40 }, { id: 'antlers', at: 'head', name: 'Reindeer Antlers', cost: 60 },
    { id: 'holly', at: 'head', name: 'Holly Crown', cost: 60 }, { id: 'halo', at: 'head', name: 'Tree-Top Star', cost: 90 },
    { id: 'snowhead', at: 'head', name: 'Snowman Head', cost: 90 }, { id: 'gold', at: 'head', name: 'Golden Santa Hat', cost: 0, how: 'Hang all 12 ornaments' },
    { id: 'candles', at: 'head', name: 'Candle Crown', cost: 0, how: 'Make the Nice list' }, { id: 'horns', at: 'head', name: 'Coal Horns', cost: 0, how: 'Make the Naughty list' },
    { id: 'nose', at: 'face', name: 'Glowing Red Nose', cost: 0, how: 'The special daily present' },
    { id: 'scarf', at: 'neck', name: 'Candy Stripe Scarf', cost: 0, from: 8 }, { id: 'bells', at: 'neck', name: 'Jingle Bells', cost: 40 }, { id: 'lights', at: 'neck', name: 'String of Lights', cost: 80 },
    { id: 'sack', at: 'back', name: 'Sack of Presents', cost: 80 }, { id: 'ginger', at: 'back', name: 'Gingerbread Shield', cost: 70 }, { id: 'cape', at: 'back', name: 'Santa’s Cape', cost: 120 }, { id: 'wings', at: 'back', name: 'Snow Angel Wings', cost: 150 },
    { id: 'oilskin', at: 'back', name: 'Oilskin Cloak', cost: 0, sea: 2, how: 'Season 2 track' },
  ];
  const XMAS_AT = ['head', 'face', 'neck', 'back'];
  const xmWearById = id => XMAS_WEAR.find(w => w.id === id) || null;
  const XTONICS = [
    { id: 'x_cocoa',  name: 'Hot Cocoa',        icon: 'shield', k: 'php',  v: 0.20, min: 30, x: 15, desc: '+20% party health for 30 minutes.' },
    { id: 'x_ginger', name: 'Gingerbread Heart', icon: 'sword', k: 'pdps', v: 0.20, min: 30, x: 15, desc: '+20% party damage for 30 minutes.' },
    { id: 'x_mint',   name: 'Peppermint Twist', icon: 'coin',   k: 'gold', v: 0.20, min: 30, x: 15, desc: '+20% gold for 30 minutes.' },
    { id: 'x_cider',  name: 'Spiced Cider',     icon: 'book',   k: 'xp',   v: 0.30, min: 30, x: 15, desc: '+30% hero XP for 30 minutes.' },
  ];
  const XMAS_GOODS = [
    { id: 'snowball', name: 'Snowball', icon: 'star', cost: 5, desc: 'Throw it at any foe outside world boss fights: it cannot strike for ' + XMAS_SNOW_S + ' seconds. One throw every ' + XMAS_SNOW_COOL + ' seconds.' },
    { id: 'present', name: 'Wrapped Present', icon: 'bag', cost: 15, desc: 'Open it for a treat, Snowballs, Dust or a piece of gear. ' + XMAS_PRESENT_DAY + ' a day.' },
    { id: 'deer', name: 'Jingle Egg', icon: 'egg', cost: 100, once: 1, desc: 'Hatches into a Reindeer Calf, a looks-only pet that walks with your party.' },
    { id: 'snow', name: 'Snow Egg', icon: 'egg', cost: 80, once: 1, desc: 'Hatches into a Snowling Pup, a looks-only pet.' },
  ];
  // The Evergreen Star: the reward for the whole road. A bound amulet that carries one Curio-style effect (it is not a
  // Curio: it does not count on Pip's shelf and pays no collection bonus).
  const XSTAR = { id: 'xstar', name: 'The Evergreen Star', fx: 'Party buff: +5% damage and health' };
  function xmOf(s) {
    const x = s.xmas = s.xmas && typeof s.xmas === 'object' && s.xmas.id === XMAS.id ? s.xmas : { id: XMAS.id };
    if (!(x.stop >= 1)) x.stop = 1; x.n = x.n | 0; x.canes = Math.max(0, Math.floor(x.canes || 0)); x.runs = x.runs | 0;
    if (!x.own || typeof x.own !== 'object') x.own = {}; if (!x.wear || typeof x.wear !== 'object') x.wear = {}; if (!x.first || typeof x.first !== 'object') x.first = {};
    for (const k of ['orn', 'hung', 'picks']) if (!x[k] || typeof x[k] !== 'object') x[k] = {}; if (!Array.isArray(x.games)) x.games = [];
    return x;
  }
  const xmOn = (s, now) => !!(s && s.xmas && s.xmas.on && !s.hc && xmOpen(now || s.clock));
  const xmDay = (s, now) => { const x = xmOf(s), d = pipDay(now || s.clock); if (!x.day || x.day.d !== d) x.day = { d, c: 0, p: 0, g: 0, m: 0 }; return x.day; };
  // The road's strength: 80% to 95% of the deepest floor this run, a little easier after every second fall in a row.
  const xmFloor = s => { const x = xmOf(s); return Math.max(1, Math.min(STORY_END, Math.floor((s.maxFloor || 1) * (0.8 + 0.15 * (Math.min(XMAS_STOPS, x.stop) - 1) / (XMAS_STOPS - 1)) * Math.pow(0.95, Math.min(8, Math.floor((x.falls || 0) / 2)))))); };
  const xmNeed = stop => xmBossStop(stop) ? XMAS_FOES + 1 : XMAS_FOES;
  function xmStart(s, now) {
    now = now || Date.now(); if (!s.hero || s.hc || !xmOpen(now)) return false;
    const x = xmOf(s); if (x.stop > XMAS_STOPS) { x.stop = 1; x.n = 0; x.picks = {}; }
    if (s.foe && s.foe.cage) cageFled(s);
    x.on = 1; s.foe = null; s.foeSwing = 0; s.lantern = 0; s.enchAt = 0; s.shopK = null; return true;
  }
  function xmLeave(s) { if (!s.xmas || !s.xmas.on) return false; s.xmas.on = 0; if (!s.wb) { s.foe = null; s.foeSwing = 0; } return true; }
  function xmFoe(s, rng) {
    const r = rng || Math.random, x = xmOf(s), f = xmFloor(s), ch = xmCh(x.stop), boss = xmBossStop(x.stop) && x.n >= XMAS_FOES;
    const grump = !boss && r() < XMAS_GRUMP, p = boss ? ch.boss : grump ? ['grump', 'Loot Grump'] : ch.foes[Math.floor(r() * ch.foes.length)];
    const hp = foeHp(f, boss) * (grump ? 2.5 : 1) * npFoeHp(s, f), atk = foeDps(f, boss) * FOE_SWING * npFoeAtk(s, f);
    return { xm: 1, grump: grump ? 1 : 0, name: p[1], sprite: p[0], boss, chest: false, elite: false, side: null, ambush: 0, pack: 0, hp, max: hp, hue: 0, sc: !boss ? 1 : ch === XMAS_CH[2] ? 0.9 : 1.35, ov: '', atk, mods: [], ward: 0, wardAt: 0, sp: boss ? ch.boss[2] : null, spAt: 0, spWind: null };
  }
  function xmKill(s, now, rng, events) {
    const r = rng || Math.random, foe = s.foe, x = xmOf(s), f = xmFloor(s), day = xmDay(s, now), fl = s.floor;
    // Gold, XP and gear are worked out as on the road's own floor.
    let g; s.floor = f; try { g = foeGold(lootF(f), foe.boss) * goldMult(s) * npGold(s) * (foe.grump ? 3 : 1) * XMAS_GOLD; } finally { s.floor = fl; }
    s.gold += g; s.stats.goldEarned += g; s.stats.kills++; if (foe.boss) s.stats.bossKills++;
    qEv(s, 'kill', { foe, f, clean: !s.qdown, spare: 0 }); qEv(s, 'gold', { f, n: g });
    if (s.dots) for (const id in s.dots) if (--s.dots[id].n <= 0) delete s.dots[id];
    let xp = 0; s.floor = f; try { xp = gainXp(s, foe, events); dropGear(s, foe, rng, events); } finally { s.floor = fl; }
    events && events.push({ type: 'kill', gold: g, xp, foe, first: false });
    let c = foe.grump ? 5 : !foe.boss && r() < XMAS_CANE ? 1 : 0;
    c = Math.min(c, Math.max(0, XMAS_CANE_DAY - day.c));
    if (c) { day.c += c; x.canes += c; events && events.push({ type: 'xcane', n: c }); if (day.c >= XMAS_CANE_DAY) events && events.push({ type: 'xcanecap' }); }
    if (!x.orn[x.stop] && (r() < XMAS_ORN || x.n + 1 >= xmNeed(x.stop))) { x.orn[x.stop] = 1; events && events.push({ type: 'xorn', n: x.stop }); }
    s.foe = null; s.foeSwing = 0; s.foeGap = (now || Date.now()) + FOE_GAP * 1000; x.falls = 0; x.n++;
    if (x.n >= xmNeed(x.stop)) xmStop(s, now, events);
  }
  function xmStop(s, now, events) {
    const x = xmOf(s), n = x.stop, first = !x.first[n], got = { canes: 0, wear: null, star: false };
    if (first) {
      x.first[n] = now || Date.now(); got.canes = XMAS_FIRST + (xmBossStop(n) ? XMAS_BOSS_CANES : 0); x.canes += got.canes;
      const w = XMAS_WEAR.find(q => q.from === n); if (w && !x.own[w.id]) { x.own[w.id] = now || Date.now(); got.wear = w.id; }
      if (n === XMAS_STOPS) { got.star = xmStar(s, now); s.feats[XMAS.id] = s.feats[XMAS.id] || Date.now(); }
    }
    const gk = XMAS_GAME_AT[n]; if (gk && xmDay(s, now).m + x.games.length < XMAS_GAME_DAY) { x.games.push(gk); got.game = gk; }
    x.stop = n + 1; x.n = 0; if (XMAS_ASK[n]) got.ask = 1;
    events && events.push(Object.assign({ type: 'xstop', stop: n, first }, got));
    if (n >= XMAS_STOPS) { x.runs++; xmLeave(s); events && events.push({ type: 'xdone', first }); }
  }
  function xmWipe(s, now, events) {
    const x = xmOf(s); s.stats.wipes++; s.dots = {}; x.falls = (x.falls || 0) + 1; x.n = xmBossStop(x.stop) && x.n >= XMAS_FOES ? XMAS_FOES : Math.max(0, x.n - 10);
    for (const id of s.party) if (id) { delete s.down[id]; s.hp[id] = maxHpOf(s, id) * 0.8; }
    s.minions = []; s.foe = null; s.foeSwing = 0; s.foeGap = (now || Date.now()) + 3000;
    events && events.push({ type: 'xwipe', stop: x.stop });
  }
  // The Evergreen Star, once. If it was scrapped or left behind by a New Playthrough it can be taken again for free.
  const xmStarHeld = s => s.bag.some(it => it.cu === XSTAR.id);
  function xmStar(s, now) { const x = xmOf(s); if (xmStarHeld(s)) return false; x.star = x.star || now || Date.now(); s.bag.push(makeCurio(s, XSTAR.id)); return true; }
  const xmRetake = s => !!(s.xmas && s.xmas.star) && !s.hc && !xmStarHeld(s) && xmStar(s);
  // One free present a day while the road is open. Each one is better than the last; the fifth, or any opened on the
  // event's last day, holds the Glowing Red Nose, so a missed day never locks anyone out of it.
  const xmGiftReady = (s, now) => !!s.hero && !s.hc && xmOpen(now) && !xmDay(s, now).g;
  function xmGift(s, now, rng) {
    if (!xmGiftReady(s, now)) return null; const r = rng || Math.random, x = xmOf(s), n = x.gd = Math.min(5, (x.gd | 0) + 1), canes = XMAS_GIFT + 10 * (n - 1), got = [];
    xmDay(s, now).g = 1; x.canes += canes; s.items = s.items || {};
    for (let i = 0; i < Math.ceil(n / 2); i++) { const t = XTONICS[Math.floor(r() * XTONICS.length)]; s.items[t.id] = (s.items[t.id] || 0) + 1; got.push(t.name); }
    if (n >= 2) { s.items.snowball = (s.items.snowball || 0) + n; got.push(n + ' Snowballs'); }
    const nose = !x.own.nose && (n >= 5 || (now || Date.now()) >= XMAS.to - 864e5); if (nose) { x.own.nose = now || Date.now(); got.push('the Glowing Red Nose'); }
    return { canes, got, n, nose };
  }
  // Mini-games: clearing some stops leaves one waiting in x.games until it is played. XMAS_GAME_DAY a day pay out.
  const XMAS_ORN = 0.02, XMAS_GAME_DAY = 4, XMAS_GAME_AT = { 2: 'fight', 3: 'chase', 6: 'fight', 7: 'chase', 10: 'fight', 11: 'chase' }, XMAS_GAME_S = 20, XMAS_FIGHT_MAX = 25, XMAS_CHASE_HITS = 4, XMAS_CHASE_MAX = 5;
  function xmPlay(s, k, score, now, rng, events) {
    const x = xmOf(s), i = x.games.indexOf(k); if (i < 0 || s.hc) return null; x.games.splice(i, 1); xmDay(s, now).m++; s.items = s.items || {};
    score = Math.max(0, Math.floor(score) || 0);
    if (k === 'fight') { const c = Math.min(XMAS_FIGHT_MAX, score); x.canes += c; return { canes: c, got: [] }; }
    const got = []; for (let q = 0; q < Math.min(XMAS_CHASE_MAX, Math.floor(score / XMAS_CHASE_HITS)); q++) got.push(xmPresent(s, rng, events)); return { canes: 0, got };
  }
  // Naughty or Nice: a choice opens when its stop is cleared. Five answers in one walk settle which list you are on.
  const XMAS_NAUGHTY = 12, XMAS_ASK = {
    1: { q: 'A snowling sniffles by the road, shivering beside a purse of candy canes.', nice: 'Share your cocoa', naughty: 'Swipe the purse' },
    3: { q: 'A sleigh full of presents is stuck in a snowdrift.', nice: 'Dig it out', naughty: 'Help yourself' },
    5: { q: 'Nutmeg’s cousin has built a gingerbread house. It smells wonderful.', nice: 'Help ice the roof', naughty: 'Eat the chimney' },
    7: { q: 'A row of tin soldiers has wound down in the snow.', nice: 'Wind them up', naughty: 'Wind them backwards' },
    9: { q: 'A coal imp has fallen asleep on watch. It is snoring.', nice: 'Tuck it in', naughty: 'Draw a moustache on it' },
  };
  const xmAsk = s => { const x = xmOf(s), k = Object.keys(XMAS_ASK).find(n => +n < x.stop && !x.picks[n]); return k ? +k : 0; };
  function xmPick(s, n, w, now, rng) {
    if (s.hc || !n || xmAsk(s) !== n || (w !== 'nice' && w !== 'naughty')) return null; const x = xmOf(s), o = { w }; x.picks[n] = w;
    if (w === 'nice') { const t = XTONICS[Math.floor((rng || Math.random)() * XTONICS.length)]; s.items = s.items || {}; s.items[t.id] = (s.items[t.id] || 0) + 1; o.tonic = t; } else { x.canes += XMAS_NAUGHTY; o.canes = XMAS_NAUGHTY; }
    const all = Object.keys(XMAS_ASK).map(k => x.picks[k]); if (all.every(Boolean)) { o.list = all.filter(q => q === 'nice').length >= 3 ? 'nice' : 'naughty'; const id = o.list === 'nice' ? 'candles' : 'horns'; if (!x.own[id]) { x.own[id] = now || Date.now(); o.wear = id; } }
    return o;
  }
  // The tree: each stop hides one ornament. x.hung[place] = ornament. Twelve hung wins the Golden Santa Hat, once.
  const XMAS_TREE_CANES = 60;
  function xmHang(s, place, n, now) {
    const x = xmOf(s); if (!(place >= 1 && place <= XMAS_STOPS)) return null; if (!n) { delete x.hung[place]; return {}; }
    if (!x.orn[n]) return null; for (const k in x.hung) if (x.hung[k] === n) delete x.hung[k]; x.hung[place] = n;
    if (Object.keys(x.hung).length >= XMAS_STOPS && !x.own.gold) { x.own.gold = now || Date.now(); x.canes += XMAS_TREE_CANES; return { full: 1, wear: 'gold', canes: XMAS_TREE_CANES }; }
    return {};
  }
  function xmBuy(s, id, now, rng, events) {
    now = now || Date.now(); if (!s.hero || s.hc || !xmShop(now)) return { ok: false, why: 'The stall is closed' };
    const x = xmOf(s), w = xmWearById(id), t = XTONICS.find(q => q.id === id), g = XMAS_GOODS.find(q => q.id === id), cost = w ? w.cost : t ? t.x : g ? g.cost : 0;
    if (!cost) return { ok: false, why: 'Not for sale' };
    if (w ? x.own[id] : g && g.once && x.own[id]) return { ok: false, why: 'You already have it' };
    if (x.canes < cost) return { ok: false, why: 'Not enough candy canes' };
    if (id === 'present' && xmDay(s, now).p >= XMAS_PRESENT_DAY) return { ok: false, why: 'No more presents today' };
    if (id === 'deer' || id === 'snow') { if (!hatchOpen(s)) return { ok: false, why: 'The Hatchery opens at hero level ' + PET_HLV }; if (!addEgg(s, id, 'common', 'fest', events, now)) return { ok: false, why: 'Your egg basket is full' }; }
    x.canes -= cost; s.items = s.items || {};
    if (w || (g && g.once)) x.own[id] = now;
    if (t || id === 'snowball') s.items[id] = (s.items[id] || 0) + 1;
    if (id === 'present') { xmDay(s, now).p++; return { ok: true, cost, present: xmPresent(s, rng, events) }; }
    return { ok: true, cost };
  }
  function xmPresent(s, rng, events) {
    const r = rng || Math.random, k = r();
    if (k < 0.4) { const t = XTONICS[Math.floor(r() * XTONICS.length)]; s.items[t.id] = (s.items[t.id] || 0) + 1; return { k: 'tonic', name: t.name, desc: t.desc }; }
    if (k < 0.6) { s.items.snowball = (s.items.snowball || 0) + 4; return { k: 'snow', name: '4 Snowballs' }; }
    const f = Math.max(1, s.maxFloor || 1);
    if (k < 0.85) { const d = 2 * lockDust(s, f); s.dust = (s.dust || 0) + d; return { k: 'dust', n: d, name: d + ' Dust' }; }
    const it = rollGear(s, f, { boost: 1.5 }, r); return { k: 'gear', item: it, name: gearName(it), kept: packFind(s, it, events, { f, q: false }) };
  }
  // Wear one thing on one hero (or take it off): one each for head, neck and back.
  function xmWear(s, who, id, on) {
    const x = xmOf(s), w = xmWearById(id); if (!w || !x.own[id] || !who) return false;
    const cur = (Array.isArray(x.wear[who]) ? x.wear[who] : []).filter(q => { const o = xmWearById(q); return o && o.at !== w.at; });
    if (on !== false) cur.push(id); if (cur.length) x.wear[who] = cur; else delete x.wear[who]; return true;
  }
  const xmWorn = (s, who) => { const a = s && s.xmas && s.xmas.wear && s.xmas.wear[who]; return Array.isArray(a) ? XMAS_AT.map(k => a.find(q => { const w = xmWearById(q); return w && w.at === k && s.xmas.own && s.xmas.own[q]; })).filter(Boolean) : []; };
  // Snowball: the foe in front cannot strike for a few seconds and any big move it was winding up is lost.
  const snowLeft = (s, now) => Math.max(0, ((s.snowAt || 0) + XMAS_SNOW_COOL * 1000 - (now || Date.now())) / 1000);
  function throwSnow(s, now, events) {
    now = now || Date.now(); const foe = s.foe; if (!s.items || !(s.items.snowball > 0) || !foe || !foe.atk || foe.world || snowLeft(s, now) > 0) return false;
    s.items.snowball--; s.snowAt = now; foe.chill = now + XMAS_SNOW_S * 1000; s.foeSwing = -XMAS_SNOW_S; foe.spWind = null; if (foe.spAt) foe.spAt = Math.max(foe.spAt, now) + XMAS_SNOW_S * 1000;
    events && events.push({ type: 'snowball' }); return true;
  }
  // While Christmas is on, the Loot Goblin goes by another name and look (looks only; the rules are the same).
  const gobName = now => xmOpen(now) ? 'Loot Grump' : 'Loot Goblin';
  // ---------- Warlords (roadmap Act III, built v146) ----------
  // Each week (UTC, from Thursday 00:00 like Date epoch weeks) three alliance champions hold one Act Three or Four
  // region each. On that region's 7th floor the first foe after you arrive is the Warlord: a much tougher elite with
  // extra tricks. Beat each once a week for rich gold and a boosted gear drop; it counts for your alliance's front.
  const WARLORDS = {
    covenant: ['Marshal Ironvow', 'Castellan Grey', 'Shieldmother Hale'],
    radiant: ['Lightbinder Aurel', 'Prism-Knight Seraphe', 'High Lumen Cass'],
    tide: ['Maw-Captain Brack', 'The Drowned Duke', 'Hungerlord Vesk'],
  };
  const WL_FLOOR = 7, WL_FROM = 231, WL_HP = 6, WL_GOLD = 4;
  const wlWeek = now => Math.floor((now || Date.now()) / 6048e5);
  // Where each Warlord stands this week: a region index in Act Three or Four, the same for every player.
  function warlords(now) {
    const w = wlWeek(now), first = Math.floor((WL_FROM - 1) / 10), n = REGIONS - first, out = [];
    ['covenant', 'radiant', 'tide'].forEach((side, i) => {
      let reg = first + ((w * 7 + i * 5) % n); while (out.some(o => o.reg === reg)) reg = first + ((reg - first + 1) % n);
      out.push({ side, name: WARLORDS[side][w % 3], reg, floor: reg * 10 + WL_FLOOR });
    });
    return out;
  }
  const wlBeaten = (s, side, now) => !!(s.wl && s.wl.w === wlWeek(now) && s.wl.beat && s.wl.beat.includes(side));
  function wlFoe(s, foe, f, now) {
    if (f < WL_FROM || f > STORY_END || foe.boss || foe.chest || foe.pack || foe.lock || foe.goblin || s.foeIdx !== 0) return foe;
    const wl = warlords(now).find(x => x.floor === f); if (!wl || wlBeaten(s, wl.side, now)) return foe;
    const b = biomeOf(f), hp = foeHp(f, false) * 2.5 * WL_HP;
    return Object.assign(foe, { name: wl.name, elite: true, warlord: wl.side, side: wl.side, sprite: 'skeleton', hp, max: hp, atk: foeDps(f, false) * FOE_SWING * 2, ambush: 0, hue: b.hue + 40, cid: null, rk: null,
      mods: (foe.mods || []).concat(MOD_KEYS.filter(k => !(foe.mods || []).includes(k)).slice(0, 2)) });
  }
  function makeFoe0(s, rng) {
    const f = s.floor, boss = isBossFloor(f), r = rng || Math.random;
    if (s.wb && s.wb.until > (s.clock || Date.now())) return wbFoe(s);
    if (!boss) {
      if (s.goblin && s.goblin.item && f >= s.goblin.floor) return goblinFoe(s, true);
      if (!s.goblin && f >= GOBLIN_FLOOR && r() < GOBLIN_CHANCE && evOk(s, 'goblin') && s.bag.some(it => !it.lk && !wearer(s, it.uid))) { evUse(s, 'goblin'); return goblinFoe(s, false); }
    }
    if (!boss && f >= LOCK_FLOOR && r() < LOCK_CHANCE && evOk(s, 'lock')) { evUse(s, 'lock'); return lockFoe(r); }
    const chest = !boss && r() < chestChance(s) && evOk(s, 'chest');
    if (chest) evUse(s, 'chest');
    const b = biomeOf(f);
    let sprite, name, cr = null;
    if (boss) {
      sprite = BOSS_SPRITES[Math.floor(f / BOSS_EVERY) % BOSS_SPRITES.length];
      name = (f % 10 === 0) ? b.boss : ['Stone Sentinel', 'Tunnel Wyrm', 'Bone Hierarch'][BOSS_SPRITES.indexOf(sprite)];
    } else if (chest) { sprite = 'chest'; name = 'Treasure Chest'; }
    else { cr = pickCreature(f, r); sprite = cr.fam; name = cr.name; }
    // Grand War warbands: soldiers of the alliances fighting over the Rift.
    const elite = !boss && !chest && f >= 4 && r() < ELITE_CHANCE;
    let side = null;
    if (elite) { cr = null; side = b.war.side; name = b.war.units[Math.floor(r() * b.war.units.length)]; sprite = ['skeleton', 'ghost', 'eye'][Math.floor(r() * 3)]; }
    const hp = foeHp(f, boss) * (chest ? 0.5 : elite ? 2.5 : 1);
    // Some foes sneak up and hit the back of the line first.
    let ambush = !boss && !chest && f >= 6 && r() < (elite ? 0.3 : 0.1) ? 2 : 0;
    // Ambush encounter: now and then a few monsters team up and jump the party. Tougher, but the spoils are rich.
    const pack = !boss && !chest && f >= PACK_FLOOR && r() < PACK_CHANCE && evOk(s, 'pack') ? 2 + Math.floor(r() * 3) : 0;
    if (pack) evUse(s, 'pack');
    let hpx = hp;
    if (pack) { hpx = hp * pack * 0.85; ambush = 2; }
    const mods = chest ? [] : rollMods(f, boss, elite, b, r);
    if (!chest && !pack && f >= SHIELD_FLOOR && r() < (boss ? SHIELD_BOSS_CHANCE : SHIELD_CHANCE)) mods.push('shield');
    const sp = chest ? null : rollSpecial(f, boss, elite, sprite, b, r);
    return { sp, spAt: 0, spWind: null, name, sprite, boss, chest, elite, side, ambush, pack, hp: hpx, max: hpx, hue: elite ? b.hue + 40 : cr ? creatureHue(cr) : b.hue, cid: cr ? cr.id : null, rk: cr ? cr.rar : null, sc: cr ? SIZE_X[cr.size] : 1, ov: cr ? cr.ov : '', atk: chest ? 0 : foeDps(f, boss) * FOE_SWING * (elite ? 1.3 : 1) * (pack ? 1 + 0.3 * (pack - 1) : 1) * (mods.includes('swift') ? 1.35 : 1), mods, ward: 0, wardAt: 0 };
  }
  // Locked doors and chests (John, 2026-11-25): now and then the way is barred by a lock instead of a monster. Only a
  // Rogue can pick it (LOCK_TIME seconds, faster with taps; a stunned or fallen Rogue pauses it). A door hides gold, a
  // chest hides Dust, and either has a LOCK_SIGIL chance of one Sigil, banked through the server's daily cap for found
  // Sigils like chests and guardians. Without a Rogue the party walks past after LOCK_SKIP seconds.
  const LOCK_FLOOR = 10, LOCK_CHANCE = 0.01, LOCK_TIME = 5, LOCK_TAP = 0.35, LOCK_SKIP = 4, LOCK_SIGIL = 0.01, LOCK_GOLD = 8;
  const lockFoe = r => { const door = r() < 0.5; return { lock: door ? 'door' : 'chest', name: door ? 'Locked Door' : 'Locked Chest', sprite: door ? 'door' : 'lockbox', hp: 100, max: 100, atk: 0, mods: [], sp: null, pick: 0, wait: 0, hue: 0, ambush: 0, pack: 0, ward: 0, wardAt: 0 }; };
  const lockRogue = s => s.party.find(id => id && memberById(id).cls === 'rogue') || null;
  const lockDust = (s, f) => Math.round((10 + f * 1.2) * npBonus(s) * (postOn(s, 'pell') ? 1 + UNIQ_PELL : 1));
  const lockGold = (s, f) => foeGold(lootF(f), false) * goldMult(s) * npGold(s) * LOCK_GOLD * (postOn(s, 'bramble') ? 1 + UNIQ_BRAMBLE : 1);
  function lockDone(s, now) { s.foe = null; s.foeSwing = 0; s.foeGap = now + FOE_GAP * 1000; s.foeIdx++; }
  function lockTick(s, dt, now, rng, events) {
    const f = s.foe, rog = lockRogue(s);
    if (!f.seen) { f.seen = 1; events && events.push({ type: 'lock', k: f.lock, rogue: rog }); }
    if (!rog) {
      f.wait += dt;
      if (f.wait >= LOCK_SKIP) { s.stats.lockSkip = (s.stats.lockSkip || 0) + 1; events && events.push({ type: 'lockpass', k: f.lock }); lockDone(s, now); if (s.foeIdx >= FOES_PER_FLOOR) clearFloor(s, events, false); }
      return;
    }
    if (s.down[rog] || ccOf(s, rog, now)) return; // the Rogue has to be on its feet to work the lock
    lockPick(s, dt, now, rng, events);
  }
  function lockPick(s, sec, now, rng, events) {
    const f = s.foe, lt = LOCK_TIME * (fxOnW(s, 'key') ? 0.5 : 1); f.pick += sec; f.hp = Math.max(1, f.max * (1 - f.pick / lt));
    if (f.pick < lt) return;
    const fl = s.floor, r = rng || Math.random, out = { type: 'lockopen', k: f.lock, gold: 0, dust: 0, sigil: 0, id: lockRogue(s) };
    if (f.lock === 'door') { out.gold = lockGold(s, fl); s.gold += out.gold; s.stats.goldEarned += out.gold; }
    else { out.dust = lockDust(s, fl); s.dust = (s.dust || 0) + out.dust; }
    if (r() < LOCK_SIGIL) { out.sigil = 1; s.sigPend = (s.sigPend || 0) + 1; s.stats.sigils = (s.stats.sigils || 0) + 1; }
    s.stats.locks = (s.stats.locks || 0) + 1; qEv(s, 'lockopen', { k: f.lock });
    events && events.push(out);
    if (out.sigil) events && events.push({ type: 'sigil', n: 1, lock: f.lock });
    lockDone(s, now || Date.now());
    if (s.foeIdx >= FOES_PER_FLOOR) clearFloor(s, events, false);
  }
  // Loot Goblin: a rare thief that fights back. Kill it before it flees, or it runs off with one unworn item from the pack
  // and hides a few floors deeper. Find it there and kill it to win the item back. Worn gear is never taken.
  // v152 (John, 1 Dec 2026: "pretty impossible to kill"): a goblin that runs off keeps the damage you did. s.goblin.hp
  // is the share of health it had left (0..1); it comes back with that share of its new health, so every try counts.
  const GOBLIN_FLOOR = 8, GOBLIN_CHANCE = 0.003, GOBLIN_TIME = 20, GOBLIN_GOLD = 6;
  const goblinHide = (s, r) => { const f = s.floor + 2 + Math.floor(r() * 4); return Math.min(floorCap(s), f); };
  function goblinFoe(s, carrying) {
    // Tough enough that idle damage alone barely gets there in time: strikes and abilities make the difference.
    const f = s.floor, max = Math.max(foeHp(f, false) * 3, totalDps(s, s.clock || Date.now()) * GOBLIN_TIME * 1.9);
    const left = carrying && s.goblin && s.goblin.hp > 0 ? Math.min(1, s.goblin.hp) : 1, hp = max * left;
    return { name: gobName(s.clock), sprite: xmOpen(s.clock) ? 'grump' : 'goblin', goblin: carrying ? 2 : 1, boss: false, chest: false, elite: false, side: null, ambush: 0, pack: 0, hp, max, hue: 0, atk: foeDps(f, false) * FOE_SWING * 0.7, mods: [], ward: 0, wardAt: 0, flee: 0 };
  }
  // Picks what the goblin grabs: any unworn item, better ones more likely.
  function goblinGrab(s, r) {
    if (fxOnW(s, 'g4')) return null; // the Goblin King's Signet
    const pool = s.bag.filter(it => !it.lk && !wearer(s, it.uid)); if (!pool.length) return null;
    const w = pool.map(it => 1 + 2 * Math.max(0, RARITY.findIndex(x => x.id === it.rar)));
    let x = r() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < pool.length; i++) { x -= w[i]; if (x <= 0) return pool[i]; }
    return pool[pool.length - 1];
  }
  function goblinFlee(s, rng, events) {
    const r = rng || Math.random, foe = s.foe;
    let it = s.goblin && s.goblin.item;
    const was = s.goblin && s.goblin.hp > 0 ? Math.min(1, s.goblin.hp) : 1;
    const left = Math.max(0.02, Math.min(was, foe && foe.max > 0 ? foe.hp / foe.max : 1));
    if (!it) { it = goblinGrab(s, r); if (it) s.bag = s.bag.filter(x => x !== it); }
    s.foe = null; s.foeSwing = 0;
    if (!it) { events && events.push({ type: 'goblinflee', item: null }); return; }
    s.goblin = { item: it, floor: goblinHide(s, r), at: Date.now(), hp: left };
    s.stats.goblinRuns = (s.stats.goblinRuns || 0) + 1;
    events && events.push({ type: 'goblinflee', item: it, floor: s.goblin.floor, again: foe && foe.goblin === 2, left });
  }
  // World boss weekends: 2-minute assaults on a shared Rift boss (server: infra/lambda/worldboss.js).
  // Damage counts in "monsters' worth" at your deepest floor, so every delver's assault weighs the same.
  const WB_TIME = 120, WB_COOL = 15 * 60, WB_HP1 = 1000, WB_CAP = 400, WB_PREVIEW = [Date.parse('2026-11-23T00:00:00Z'), Date.parse('2026-11-27T00:00:00Z')];
  const WB_NAMES = ['The Rift Colossus', 'The Hollow Sovereign', 'Maw of the Nyx', 'The Ashen Leviathan'];
  // v120 (John, 25 Nov 2026): from the first weekend boss on, assaults count real damage against one shared health
  // bar (phase 1 = WB_HP1R, each phase doubles), so going deeper never lowers your score. Hired and story companions
  // deal WB_NPC of their damage to the boss (other players' heroes deal full), each boss resists two classes and is
  // weak to one (WB_TRAITS, index = wbBoss(id), same order as WB_NAMES and loot.js), and it hits harder and uses a
  // special attack. One assault counts at most WB_CEIL monsters' worth of your deepest floor (the server checks the
  // same against your hero's floor). The preview event (2026-11-23) keeps the old monsters'-worth scoring.
  // v137 (John, 27 Nov 2026): every assault hits the shared bar, but only your best WB_BEST count for rank, Sigils and loot.
  const WB_HP1R = 1e9, WB_BEST = 12, WB_CEIL = 600, WB_NPC = 0.5, WB_WEAK = 0.3, WB_RESIST = 0.3, WB_ATK = 1.3;
  const WB_TRAITS = [
    { weak: 'mage', resist: ['tank', 'rogue'], sp: 'shards', trait: 'Crystal hide', line: 'Blades skid off its void crystal, but spells crack it.' },
    { weak: 'healer', resist: ['necro', 'mage'], sp: 'void', trait: 'Hollow crown', line: 'Dark arts feed it and spells sink into its hollow, but holy light burns it.' },
    { weak: 'rogue', resist: ['healer', 'tank'], sp: 'gorge', trait: 'Endless maw', line: 'It swallows blows and light alike, but a quick blade finds the soft spots.' },
    { weak: 'necro', resist: ['rogue', 'mage'], sp: 'tidal', trait: 'Ashen scales', line: 'Fire and daggers barely mark its scales, but curses rot them.' },
  ];
  const wbOld = id => id === '2026-11-23';
  const wbBoss = id => Math.floor(Date.parse(id + 'T00:00:00Z') / 6048e5) % WB_TRAITS.length;
  // How much of a party member's damage reaches the boss: class trait, then half for hired and story companions.
  function wbMult(s, id) {
    if (safeOn(s)) return 1;
    if (!s.wb || s.wb.old || !s.foe || !s.foe.world) return npMarkMult(s, id);
    if (s.wb.gob) return id === 'you' || isGuest(s, id) ? 1 : WB_NPC;
    const t = WB_TRAITS[s.wb.k || 0], c = memberById(id) && memberById(id).cls;
    return (c === t.weak ? 1 + WB_WEAK : t.resist.includes(c) ? 1 - WB_RESIST : 1) * (id === 'you' || isGuest(s, id) ? 1 : WB_NPC);
  }
  function wbWindow(t) {
    if (t >= WB_PREVIEW[0] && t < WB_PREVIEW[1]) return { id: '2026-11-23', start: WB_PREVIEW[0], end: WB_PREVIEW[1] };
    const d = new Date(t), mid = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()), fri = mid - ((d.getUTCDay() + 2) % 7) * 864e5;
    return { id: new Date(fri).toISOString().slice(0, 10), start: fri, end: fri + 3 * 864e5 };
  }
  const wbName = id => WB_NAMES[Math.floor(Date.parse(id + 'T00:00:00Z') / 6048e5) % WB_NAMES.length];
  // Which phase the server's total has reached, and how far into it (id: the event, for its phase size).
  // For show only: the server still stops at 30 phases for the claim's gold. This count stopped there too, so past 2.1e18
  // total damage the last phase showed less than 0% left (Kyvia, 1 Jan 2027).
  function wbPhase(total, id) { let k = 0, need = id && !wbOld(id) ? WB_HP1R : WB_HP1, t = total; while (t >= need && k < 300) { t -= need; need *= 2; k++; } return { broken: k, into: t, need }; }
  // The most damage one assault can count. From Season 2's first weekend it grows with the Riftfall, by as much as that
  // tier's foes are tougher (John, 2 Jan 2027, after Kyvia: top players who all reach the limit tie for first). Before, 600
  // foes of a first playthrough were only about 13 Riftfall 3 foes on floor 346. It never passes the server's own ceiling
  // (wbSrv, the same curve as fh in worldboss.js), so what the fight shows is what counts.
  const WB_NP_FROM = '2027-02-01', wbSrv = f => 10 * (1.22 ** (f - 1) * 1.03 ** Math.max(0, f - 60) * 1.04 ** Math.max(0, f - 140)) ** .4 * 1.0108 ** (Math.max(0, f - 15) + Math.max(0, f - 40));
  function wbCap(s, id) {
    const f = Math.max(1, s.maxFloorEver), base = WB_CEIL * foeHp(f, false), np = id >= WB_NP_FROM ? npFoeHp(s, f) : 1;
    return np > 1 ? Math.max(base, Math.min(base * np, WB_CEIL * wbSrv(Math.min(1500, f + 10)))) : base;
  }
  function startAssault(s, now, name) {
    if (resting(s, now) || !alive(s).length || (s.wb && s.wb.until > now)) return false;
    const id = wbWindow(now).id, old = wbOld(id), unit = foeHp(Math.max(1, s.maxFloorEver), false);
    s.wb = old ? { until: now + WB_TIME * 1000, score: 0, unit, name, old: true } : { until: now + WB_TIME * 1000, score: 0, name, id, k: wbBoss(id), cap: wbCap(s, id) };
    s.foe = null; s.foeSwing = 0; qEv(s, 'assault', { gob: false });
    return true;
  }
  function endAssault(s, events, fell) {
    if (!s.wb) return;
    if (sgOn(s)) return endSiege(s, events, fell);
    if (rwOn(s)) return endRising(s, events, fell ? 'fell' : s.wb.wait ? 'out' : 'left'); // walking off in the middle of a wave keeps half, like the water
    const wb = s.wb, cut = x => wb.old || !wb.cap ? Math.floor(x * 10) / 10 : Math.floor(x), score = Math.min(wb.old || !wb.cap ? WB_CAP : wb.cap, cut(wb.score));
    s.wb = null; if (s.foe && s.foe.world) { s.foe = null; s.foeSwing = 0; }
    s.stats.wbAssaults = (s.stats.wbAssaults || 0) + 1;
    // ck = the part of the score from the player's own strikes, iv = gaps between those strikes (ms). The server
    // re-runs the rhythm check on iv and drops ck from a machine-even assault (worldboss.js).
    events && events.push({ type: 'wbend', score, fell: !!fell, ck: Math.min(score, cut(wb.ck || 0)), iv: (wb.iv || []).slice(0, 3000), gob: wb.gob ? wb.id : null });
  }
  // v143 (John, 27 Nov 2026): leave a world boss assault before it kills the party. The damage dealt still counts.
  function fleeAssault(s, events) { if (!s.wb) return false; endAssault(s, events, false); s.foeGap = (s.clock || Date.now()) + 900; return true; }
  // v143 threat level (John, 27 Nov 2026: "a threat level for entering a boss fight that could kill you based on their
  // gear/dps setup"). Fights the boss a few times on copies of the save with the real combat rules and reports what
  // happened: 0 low (nobody fell), 1 risky (someone fell and got back up), 2 high (a companion died), 3 deadly (the
  // party or the hero fell). kind 'wb' = a world boss assault, 'guard' = the guardian of floor f.
  function threatOf(s0, kind, f, now, runs) {
    runs = runs || 3; now = now || Date.now();
    const out = { lv: 0, runs, falls: 0, deaths: 0, wipes: 0, won: 0, secs: 0, dps: 0 };
    let base; try { base = JSON.stringify(Object.assign({}, s0, { foe: null })); } catch (e) { return null; }
    for (let r = 0; r < runs; r++) {
      const s = JSON.parse(base); let t = now; const ev = [];
      if (s.hc) { s.hc.flee = 0; s.hc.caution = 0; s.hc.pack = null; }
      s.autoAdvance = false; s.retryAt = 0; s.campUntil = 0; s.campReturn = 0; s.wb = null; s.foeGap = 0; if (s.xmas) s.xmas.on = 0; s.shuf = null; s.enchAt = 0; s.shopK = null;
      for (const id of s.party) if (id) { delete s.down[id]; s.hp[id] = maxHpOf(s, id); }
      if (kind === 'wb') { s.wbAt = 0; if (!startAssault(s, t, 'boss')) return null; }
      else { s.floor = f; s.maxFloor = Math.max(s.maxFloor || 1, f); s.foeIdx = 0; s.foe = makeFoe(s, null); if (!s.foe || !s.foe.boss) return null; }
      const hp0 = s.foe ? s.foe.max : 0, end = t + (kind === 'wb' ? WB_TIME : 90) * 1000;
      let dealt = 0;
      while (t < end) {
        t += 100; ev.length = 0;
        const fh = s.foe ? s.foe.hp : 0;
        tick(s, 0.1, t, null, ev);
        for (const e of ev) {
          if (e.type === 'down' || e.type === 'fall') out.falls++;
          if (e.type === 'hcdie') out.deaths++;
          if (e.type === 'hcwipe' || e.type === 'hcherofall') { out.wipes++; t = end; }
        }
        if (kind === 'wb') { if (!s.wb) break; dealt = s.wb.score; }
        else if (!s.foe || !s.foe.boss || s.floor !== f) { if (s.floor === f && (!s.foe || !s.foe.boss)) { out.won++; out.secs += (t - now) / 1000; } break; }
        else if (s.foe.hp < fh) dealt += fh - s.foe.hp;
      }
      out.dps += dealt / Math.max(1, Math.min(t, end) - now) * 1000 / runs;
      // still lying down when the fight ends: they would die or the party would soon fall
      const dn = s.party.filter(id => id && s.down[id]).length, n = s.party.filter(Boolean).length;
      out.downs = Math.max(out.downs || 0, dn); if (n && dn * 2 >= n) out.wipes++;
    }
    out.lv = out.wipes ? 3 : out.deaths || out.downs ? 2 : out.falls ? 1 : 0;
    if (out.won) out.secs /= out.won;
    return out;
  }
  function wbFoe(s) {
    const f = Math.max(1, s.maxFloorEver);
    if (sgOn(s)) return sgFoe(s);
    if (rwOn(s)) return rwFoe(s);
    const nu = !s.wb.old && s.wb.cap, t = WB_TRAITS[s.wb.k || 0];
    if (s.wb.gob) return { name: s.wb.name, sprite: 'goldgoblin', world: true, gob: true, boss: false, chest: false, elite: false, side: null, ambush: 0, pack: 0, hp: 1e300, max: 1e300, hue: 0, atk: foeDps(f, true) * FOE_SWING * 0.9, mods: [], ward: 0, wardAt: 0, sp: null, spAt: 0, spWind: null };
    return { name: s.wb.name, sprite: 'colossus', world: true, boss: false, chest: false, elite: false, side: null, ambush: 0, pack: 0, hp: 1e300, max: 1e300, hue: 0, atk: foeDps(f, true) * FOE_SWING * (nu ? WB_ATK : 0.8), mods: [], ward: 0, wardAt: 0, sp: nu ? t.sp : null, spAt: 0, spWind: null };
  }
  // ---------- Siege of the Hold (John, 1 Jan 2027: "Build it, monthly") ----------
  // The last full weekend (Friday to Sunday, UTC) of each month, three warbands storm the town in six waves of 12 hours.
  // A player defends a gate for SG_TIME seconds, up to SG_PER times a wave. Ten ranks come, each worth 10 points, and a
  // rank's health is so many seconds (SG_RANKS) of this party's own steady damage, so points mean the same at any floor.
  // The server (infra/lambda/siege.js) keeps the points and works out the walls; the same calendar is there.
  // A fight is s.wb with sg = the gate: every "world fight" rule holds, but no loot, no gold and nobody dies, Hardcore too.
  const SG_TIME = 120, SG_PER = 3, SG_WAVES = 6, SG_WAVE = 432e5, SG_NEED = 3, SG_MIN = 10, SG_FIRST = Date.UTC(2027, 0, 29), SG_FLOOR = 246;
  const SG_RANKS = [8, 10, 12, 15, 18, 22, 27, 33, 40, 48], SG_HIT = 0.03, SG_RIGHT = 0.1, SG_RIGHT_MAX = 3, SG_SCAR = 3 * 864e5;
  const SG_GATES = [
    { name: 'West Gate', band: 'The Bone March', sprite: 'skeleton', hue: 0, weak: 'healer', foes: ['Bone Scout', 'Bone Spearman', 'Bone Captain'], chief: 'The Marrow Marshal' },
    { name: 'Harbor Gate', band: 'The Drowned Crew', sprite: 'eel', hue: 0, weak: 'rogue', foes: ['Bilge Eel', 'Anchor Eel', 'Drowned Bosun'], chief: 'The Drowned Captain' },
    { name: 'East Gate', band: 'The Ironshell Drove', sprite: 'beetle', hue: 0, weak: 'mage', foes: ['Ironshell', 'Ram Beetle', 'Siege Beetle'], chief: 'The Ironshell Queen' },
  ];
  const sgOn = s => !!(s && s.wb && s.wb.sg != null);
  const rwOn = s => !!(s && s.wb && s.wb.rw), safeOn = s => sgOn(s) || rwOn(s); // safeOn: fights where nobody dies and nothing drops
  function sgOf(y, m) { const last = Date.UTC(y, m + 1, 0), a = last - new Date(last).getUTCDay() * 864e5 - 1728e5; return { id: new Date(a).toISOString().slice(0, 10), start: a, end: a + 2592e5 }; }
  // The Siege that holds t or began last before it (the first one while there has been none), and when the next begins.
  function sgWin(t) {
    t = Math.max(t || Date.now(), SG_FIRST); const d = new Date(t), y = d.getUTCFullYear(), m = d.getUTCMonth(); let k = 0, w = sgOf(y, m); if (w.start > t) { k = 1; w = sgOf(y, m - 1); }
    w.next = sgOf(y, m + 1 - k).start; return w;
  }
  const sgWaveAt = (w, t) => Math.floor((t - w.start) / SG_WAVE);
  const sgName = (g, k) => (k >= 9 ? SG_GATES[g].chief : SG_GATES[g].foes[Math.floor(k / 3)]);
  // Party members of the gate's weak class: each adds SG_RIGHT to the whole party's damage, three at most.
  const sgRight = (s, g) => Math.min(SG_RIGHT_MAX, s.party.filter(id => id && memberById(id) && memberById(id).cls === SG_GATES[g].weak).length) * SG_RIGHT;
  // What the raiders are sized to: the party's steady damage, plus the two abilities that hit in one blow (Rogue, Ranger),
  // the Ranger's mark and "against guardians" gear, which steadyPartyDps leaves out. Without them a party with a Rogue
  // scored up to 15 points more than one with a Necromancer (simulated, 1 Jan 2027).
  function sgPower(s) {
    let d = steadyPartyDps(s), mark = 0;
    for (const id of s.party) {
      const m = id && lvl(s, id) && memberById(id); if (!m) continue; const k = m.cls === 'rogue' ? 12 : m.cls === 'ranger' ? VOLLEY_SEC : 0; d += steadyDps(s, id) * wearVal(s, id, 'boss');
      if (!k || cardOf(s, id)) continue;
      d += CLASSES[m.cls].dps * scale(s, id) * partyMult(s) * gearMult(s, id, 'dps') * (m.cls === 'ranger' && id === 'you' ? 1 + sk(s, 'dps') : 1) * k * abPow(s, id) * (1 + powVal(s, id, 'third') / 3) * (1 + powVal(s, id, 'twice')) / Math.max(1, abCd(s, id));
      if (m.cls === 'ranger') mark = Math.max(mark, markK(s, id) * abilityUptime(s, id));
    }
    return d * (1 + mark);
  }
  function startSiege(s, now, g, id, wave) {
    if (!SG_GATES[g] || resting(s, now) || visiting(s) || !alive(s).length || (s.wb && s.wb.until > now) || nexusOn(s)) return false;
    if (s.hc && s.party.some(x => x && s.down[x])) return false; // the gates are no way out of a fight that is killing someone
    const hp0 = {}; for (const x of s.party) if (x) { hp0[x] = s.down[x] ? 0 : s.hp[x]; delete s.down[x]; s.hp[x] = maxHpOf(s, x); }
    const D = Math.max(1, sgPower(s)); s.wb = { sg: g, id, w: wave, until: now + SG_TIME * 1000, name: SG_GATES[g].band, score: 0, D, at: now, k: 0, r: D * SG_RANKS[0], hp0 };
    s.foe = null; s.foeSwing = 0; s.foeGap = 0; s.dots = {}; s.poison = {}; s.cc = {};
    return true;
  }
  // Ranks follow the party's best strength in this fight: putting better gear on after the start sizes them up too.
  function sgSize(s, now) { const w = s.wb; if (now < w.at + 1000) return; w.at = now; const D = sgPower(s); if (D > w.D * 1.0001) { w.r *= D / w.D; w.D = D; } }
  function sgHurt(s, dmg, now, events) {
    const w = s.wb; if (w.k >= SG_RANKS.length) return; dmg *= 1 + sgRight(s, w.sg); w.score += dmg; w.r -= dmg; let n = 0;
    while (w.r <= 0 && w.k < SG_RANKS.length) { w.k++; n++; if (w.k < SG_RANKS.length) w.r += w.D * SG_RANKS[w.k]; }
    if (!n) return; events && events.push({ type: 'sgrank', k: w.k, n }); s.foe = null;
    if (w.k >= SG_RANKS.length) { w.r = 0; w.until = now; }
  }
  const sgLeft = w => (w.k >= SG_RANKS.length ? 0 : Math.max(0, Math.min(1, w.r / (w.D * SG_RANKS[w.k]))));
  const sgPts = w => Math.min(100, Math.floor(10 * (w.k + (w.k >= SG_RANKS.length ? 0 : 1 - sgLeft(w)))));
  function sgFoe(s) {
    const w = s.wb, k = Math.min(w.k, 9), G = SG_GATES[w.sg]; let hp = 0; for (const id of s.party) if (id) hp += maxHpOf(s, id);
    return { name: sgName(w.sg, k), sprite: G.sprite, hue: G.hue, world: true, sg: 1, boss: false, chest: false, elite: false, side: null, ambush: 0, pack: 0, hp: 1e300, max: 1e300, atk: hp * SG_HIT, mods: [], ward: 0, wardAt: 0, sp: null, spAt: 0, spWind: null };
  }
  // The party goes home as it came: what the raiders did to it ends with the fight.
  function endSiege(s, events, fell) {
    const w = s.wb, pts = sgPts(w); s.wb = null; if (s.foe && s.foe.world) s.foe = null; s.foeSwing = 0; s.minions = []; s.dots = {}; s.poison = {}; s.cc = {}; if (s.hc) s.hc.dyingLoad = null; // closed mid-fight
    for (const id of s.party) if (id) { delete s.down[id]; const mx = maxHpOf(s, id), h = (w.hp0 || {})[id]; s.hp[id] = h > 0 ? Math.min(mx, h) : mx * 0.4; }
    s.stats.sieges = (s.stats.sieges || 0) + 1;
    events && events.push({ type: 'sgend', g: w.sg, id: w.id, w: w.w, pts, ranks: w.k, fell: !!fell, ck: w.score > 0 ? Math.ceil(pts * Math.min(1, (w.ck || 0) / w.score)) : 0, iv: (w.iv || []).slice(0, 3000) });
  }
  // ---------- Grand War seasons (John, 1 Jan 2027: "Build the full plan") ----------
  // One row per season. Everything below reads the row, so Season 3 is a new row, its looks and its twist. from/to are
  // midnight Eastern (infra/lambda/seasons.js keeps the same dates; infra/test/season2.test.js checks they agree).
  // track: SEA_STEP stars a step. k: look = a wallet item the server gives, sig = Sigils (server), egg, dust, wear = worn
  // over gear, pet = a looks-only pet's egg. Rewards can be collected until the next season begins.
  const SEASONS = [
    { n: 2, name: 'The Expansion', from: Date.UTC(2027, 1, 1, 5), to: Date.UTC(2027, 3, 26, 4), twist: 'rw', fest: 'thaw27', title: 't.champ2', frame: 'f.first2', track: [
      { k: 'look', id: 'e.snowmelt' }, { k: 'dust' }, { k: 'sig', n: 5 }, { k: 'dust' }, { k: 'look', id: 't.icebreaker' },
      { k: 'egg' }, { k: 'sig', n: 5 }, { k: 'dust' }, { k: 'dust' }, { k: 'look', id: 'f.snowmelt' },
      { k: 'sig', n: 5 }, { k: 'egg' }, { k: 'dust' }, { k: 'sig', n: 5 }, { k: 'wear', id: 'oilskin' },
      { k: 'dust' }, { k: 'egg' }, { k: 'sig', n: 5 }, { k: 'dust' }, { k: 'pet', id: 'otter' }] },
  ];
  const SEA_STEP = 4, SEA_GOAL = 2, SEA_ROOM = 1, SEA_ROOMS = 4, SEA_ROOM_WV = 3, SEA_SIEGE = 5, SEA_FEST = 10;
  let SEA_EARLY = false; // admins try the season before it opens; never saved, like EARLY
  const setSeaEarly = v => { SEA_EARLY = !!v; };
  // The season whose race is running (or the next one, for an admin), and the one whose rewards can still be collected.
  const seaNow = now => { now = now || Date.now(); return SEASONS.find(x => now >= x.from && now < x.to) || (SEA_EARLY && SEASONS.find(x => now < x.from)) || null; };
  const seaOpen = now => { now = now || Date.now(); return seaNow(now) || SEASONS.filter(x => x.from <= now).pop() || null; };
  const seaNext = now => { now = now || Date.now(); return SEASONS.find(x => now < x.from) || null; };
  const seaBy = n => SEASONS.find(x => x.n === n) || null;
  // s.sea = { n, e: 1 if begun early, st: stars, got: { step: 1 }, wk: { week: stars from rooms }, sg: { siege: 1 }, th: festival done }.
  // A new season pays out what was reached and left on the old track (all but the server's part), then starts at zero.
  function seaState(s, now) {
    const x = seaOpen(now); if (!x || !s.hero) return null; now = now || Date.now(); const early = now < x.from ? 1 : 0;
    let q = s.sea; if (!q || typeof q !== 'object' || q.n !== x.n || (q.e && !early)) {
      const old = q && typeof q === 'object' && q.n !== x.n && seaBy(q.n); if (old) for (let i = 1; i <= old.track.length; i++) seaTake(s, i, now, old);
      q = s.sea = { n: x.n, st: 0, got: {}, wk: {}, sg: {} }; if (early) q.e = 1;
    }
    if (!(q.st >= 0)) q.st = 0; for (const k of ['got', 'wk', 'sg']) if (!q[k] || typeof q[k] !== 'object') q[k] = {};
    return q;
  }
  const seaMax = x => x.track.length * SEA_STEP, seaStep = (q, x) => Math.min(x.track.length, Math.floor((q ? q.st : 0) / SEA_STEP));
  function seaStars(s, n, now) { const q = seaState(s, now), x = q && seaBy(q.n); if (!q) return 0; const was = seaStep(q, x); q.st += n; if (seaStep(q, x) > was) q.up = seaStep(q, x); return n; }
  // Stars for a weekly goal: only weeks that began during the season count (a week begins at midnight UTC, hours before the season's own start).
  function seaGoal(s, w, now) { const x = seaNow(now) || seaOpen(now), a = weekStart(w) + 864e5; return x && ((a >= x.from && a < x.to) || (now || Date.now()) < x.from) ? seaStars(s, SEA_GOAL, now) : 0; }
  function seaSiege(s, id, now) { const x = seaOpen(now), q = x && seaState(s, now), t = Date.parse(id); if (!q || q.sg[id] || !(t >= x.from && t < x.to)) return 0; q.sg[id] = 1; return seaStars(s, SEA_SIEGE, now); }
  function seaFest(s, id, now) { const x = seaNow(now), q = x && seaState(s, now); if (!q || q.th || x.fest !== id) return 0; q.th = 1; return seaStars(s, SEA_FEST, now); }
  const seaRoomsLeft = (s, now) => { const q = seaState(s, now); return q ? Math.max(0, SEA_ROOMS - (q.wk[weekNo(now)] || 0)) : 0; };
  function seaRoom(s, now) { const q = seaNow(now) && seaState(s, now), w = weekNo(now); if (!q || (q.wk[w] || 0) >= SEA_ROOMS) return 0; q.wk[w] = (q.wk[w] || 0) + 1; return seaStars(s, SEA_ROOM, now); }
  const seaReady = (s, now) => { const q = seaState(s, now), x = q && seaBy(q.n); if (!q) return []; const o = []; for (let i = 1; i <= seaStep(q, x); i++) if (!q.got[i]) o.push(i); return o; };
  const seaServer = r => r.k === 'look' || r.k === 'sig';
  const seaDust = s => 2 * Math.round(10 + (s.maxFloorEver || 1)); // twice a weekly goal's
  // Gives step i. The page calls it with ok once the server has given a look or Sigils. Returns what came, or { why }.
  function seaTake(s, i, now, x0, ok, rng) {
    const q = x0 ? s.sea : seaState(s, now), x = x0 || (q && seaBy(q.n)), r = x && x.track[i - 1]; if (!r || !q || q.got[i] || i > seaStep(q, x)) return null;
    if (seaServer(r)) { if (!ok) return null; q.got[i] = 1; return { k: r.k, id: r.id, n: r.n }; }
    if (r.k === 'dust') { const n = seaDust(s); q.got[i] = 1; s.dust = (s.dust || 0) + n; return { k: 'dust', n }; }
    if (r.k === 'wear') { q.got[i] = 1; xmOf(s).own[r.id] = 1; return { k: 'wear', id: r.id }; }
    if (!hatchOpen(s)) return { why: 'hatch' }; if (petsOf(s).eggs.length >= PET_EGGS_MAX) return { why: 'full' };
    const g = rng || Math.random, e = r.k === 'pet' ? addEgg(s, r.id, 'common', 'gift', null, now) : addEgg(s, PET_KINDS[Math.floor(g() * PET_KINDS.length)].id, g() < 0.25 ? 'rare' : 'fine', 'gift', null, now);
    q.got[i] = 1; return { k: 'egg', egg: e };
  }

  // ---------- Rising Water (Season 2's twist) ----------
  // Flooded rooms: RW_DAY a day, opened whenever the player likes, up to RW_MAX saved up. Ten waves, each harder; win them
  // before the water reaches the lantern (RW_TIME seconds of fighting, some rooms are deeper than others; the clock stops between waves). After each wave: climb
  // out with everything or go on. If the water wins, half is kept. A wave is so many seconds (RW_WAVES) of this party's own
  // steady damage times a roll, like the Siege's ranks, so a room asks the same of every floor and class. Each room carries one
  // of the five hazards at full strength, so a Paladin and warded gear help. A fight is s.wb with rw: 1 and safeOn holds.
  // s.rw = { d: UTC day, n: rooms waiting, auto: climb out after this wave (0 = ask), best }.
  const RW_TIME = [75, 135], RW_DAY = 3, RW_MAX = 6, RW_FLOOR = 12, RW_ASK = 60, RW_HEAL = 0.15, RW_DUST = 0.25, RW_LIFE = 30 * 60e3;
  const RW_WAVES = [5, 6, 7, 9, 11, 13, 15, 17, 19, 21], RW_HIT = [0.03, 0.032, 0.035, 0.039, 0.044, 0.05, 0.057, 0.065, 0.075, 0.086], RW_ROLL = [0.6, 1.5];
  const RW_PAY = [0.3, 0.7, 1.2, 1.8, 2.6, 3.6, 4.8, 6.3, 8, 10]; // minutes of steady income for leaving after each wave
  const RW_FOES = [['Melt Newt', 'slime'], ['Silt Crawler', 'beetle'], ['Cold Eel', 'eel'], ['Drift Shade', 'ghost'], ['Ice Jaw', 'eel']], RW_LAST = ['The Undertow', 'eel'];
  const rwOpen = (s, now) => !!(s.hero && (s.maxFloorEver || 1) >= RW_FLOOR && (seaNow(now) || {}).twist === 'rw');
  const rwDay = now => Math.floor((now || Date.now()) / 864e5);
  function rwState(s, now) {
    const d = rwDay(now); let q = s.rw; if (!q || typeof q !== 'object') q = s.rw = { d, n: RW_DAY, auto: 0, best: 0 };
    if (!(q.n >= 0)) q.n = 0; if (!(q.d <= d + 1)) q.d = d; if (d > q.d) { q.n = Math.min(RW_MAX, q.n + RW_DAY * (d - q.d)); q.d = d; } q.n = Math.min(RW_MAX, Math.floor(q.n));
    return q;
  }
  const rwThaw = now => { const f = festNow(now); return !!(f && f.thaw); };
  // Sized without the room's hazard, so a hazard costs something and an aura or a ward wins it back.
  function rwPower(s) { const w = s.wb, rm = s.room; if (w) w.dry = 1; s.room = null; try { return sgPower(s); } finally { if (w) delete w.dry; s.room = rm; } }
  const rwNeed = (w, k) => w.D * RW_WAVES[k] * (w.ro[k] || 1);
  function startRising(s, now, rng) {
    if (!rwOpen(s, now) || resting(s, now) || visiting(s) || !alive(s).length || (s.wb && s.wb.until > now) || nexusOn(s)) return false;
    if (s.hc && s.party.some(x => x && s.down[x])) return false;
    const q = rwState(s, now); if (q.n < 1) return false; q.n--;
    const r = rng || Math.random, hp0 = {}; for (const x of s.party) if (x) { hp0[x] = s.down[x] ? 0 : s.hp[x]; delete s.down[x]; s.hp[x] = maxHpOf(s, x); }
    const f = []; for (let i = 0; i < 9; i++) f.push(Math.floor(r() * RW_FOES.length));
    s.wb = { rw: 1, hz: HAZARDS[Math.floor(r() * HAZARDS.length)].id, until: now + RW_LIFE, name: 'Flooded Room', score: 0, D: 1, at: now, k: 0, left: 0, r: 0, hp0, fo: f, ro: RW_WAVES.map(() => RW_ROLL[0] + r() * (RW_ROLL[1] - RW_ROLL[0])), th: rwThaw(now) ? 1 : 0 };
    s.wb.left = s.wb.top = Math.round(RW_TIME[0] + r() * (RW_TIME[1] - RW_TIME[0])); s.wb.D = Math.max(1, rwPower(s)); s.wb.r = rwNeed(s.wb, 0);
    s.foe = null; s.foeSwing = 0; s.foeGap = 0; s.dots = {}; s.poison = {}; s.cc = {};
    return true;
  }
  function rwSize(s, now) { const w = s.wb; if (w.wait || now < w.at + 1000) return; w.at = now; const D = rwPower(s); if (D > w.D * 1.0001) { w.r *= D / w.D; w.D = D; } }
  // The clock. True = nothing else happens this tick (between waves, or the room is over).
  function rwTick(s, dt, now, events) {
    const w = s.wb; if (w.wait) {
      // Everyone holds their breath: cooldowns, buffs and summons wait too, so a pause wins nothing.
      const ms = dt * 1000; for (const k in s.abil) if (s.abil[k]) { if (s.abil[k].readyAt > now - ms) s.abil[k].readyAt += ms; if (s.abil[k].until > now - ms) s.abil[k].until += ms; }
      for (const m of s.minions) m.until += ms;
      if (now >= w.wait + RW_ASK * 1000) endRising(s, events, 'out'); return true;
    }
    if (!s.foe || (s.foeGap || 0) > now) return false;
    w.left -= dt; if (w.left > 0) return false; w.left = 0; endRising(s, events, 'water'); return true;
  }
  function rwHurt(s, dmg, now, events) {
    const w = s.wb; if (w.wait || w.k >= RW_WAVES.length) return; w.score += dmg; w.r -= dmg; if (w.r > 0) return;
    w.k++; w.r = 0; s.foe = null; s.foeSwing = 0; if (w.th || rwThaw(now)) s.stats.eels = (s.stats.eels || 0) + 1;
    const q = rwState(s, now), last = w.k >= RW_WAVES.length, auto = q.auto > 0;
    events && events.push({ type: 'rwwave', k: w.k, last });
    if (last || (auto && w.k >= q.auto)) return endRising(s, events, 'out');
    if (auto) return rwGoOn(s, now); w.wait = now;
  }
  function rwGoOn(s, now) {
    const w = s.wb; if (!rwOn(s) || w.k >= RW_WAVES.length || w.r > 0) return false;
    w.wait = 0; w.r = rwNeed(w, w.k); s.dots = {}; s.poison = {}; s.cc = {}; s.foe = null; s.foeSwing = 0; s.foeGap = now + 700;
    for (const id of s.party) if (id) { const mx = maxHpOf(s, id); delete s.down[id]; s.hp[id] = Math.min(mx, Math.max(0, s.hp[id] || 0) + mx * RW_HEAL); }
    return true;
  }
  const rwLeave = (s, events) => { if (!rwOn(s) || !s.wb.wait) return false; endRising(s, events, 'out'); return true; };
  const rwLeft = w => (w.wait || w.k >= RW_WAVES.length ? 0 : Math.max(0, Math.min(1, w.r / rwNeed(w, w.k))));
  // What k waves are worth right now: gold for RW_PAY minutes of steady income and a little Dust.
  function rwPay(s, k) { const m = k > 0 ? RW_PAY[Math.min(k, 10) - 1] : 0; return { gold: k > 0 ? Math.max(20 * k, Math.round(pipRate(s) * 60 * m)) : 0, dust: Math.round((10 + (s.maxFloorEver || 1)) * RW_DUST * m / 10) }; }
  function rwFoe(s) {
    const w = s.wb, k = Math.min(w.k, 9), F = w.th ? ['Thaw Eel', 'eel'] : k >= 9 ? RW_LAST : RW_FOES[w.fo[k]] || RW_FOES[0]; let hp = 0; for (const id of s.party) if (id) hp += maxHpOf(s, id);
    return { name: k >= 9 ? RW_LAST[0] : F[0], sprite: F[1], hue: 170, world: true, rw: 1, boss: false, chest: false, elite: false, side: null, ambush: 0, pack: 0, hp: 1e300, max: 1e300, atk: hp * RW_HIT[k], mods: [], ward: 0, wardAt: 0, sp: null, spAt: 0, spWind: null };
  }
  // how: out = climbed out, water = the water reached the lantern, fell = the party went under, left = walked off mid-wave. The party goes home as it came.
  function endRising(s, events, how) {
    const w = s.wb, now = s.clock || Date.now(), pay = rwPay(s, w.k), half = how !== 'out'; s.wb = null; if (s.foe && s.foe.world) s.foe = null; s.foeSwing = 0; s.foeGap = now + 900; s.minions = []; s.dots = {}; s.poison = {}; s.cc = {}; if (s.hc) s.hc.dyingLoad = null;
    for (const id of s.party) if (id) { delete s.down[id]; const mx = maxHpOf(s, id), h = (w.hp0 || {})[id]; s.hp[id] = h > 0 ? Math.min(mx, h) : mx * 0.4; }
    const gold = half ? Math.round(pay.gold / 2) : pay.gold, dust = half ? Math.round(pay.dust / 2) : pay.dust, star = w.k >= SEA_ROOM_WV ? seaRoom(s, now) : 0, q = rwState(s, now);
    s.gold += gold; s.stats.goldEarned += gold; s.dust = (s.dust || 0) + dust; s.stats.rwRooms = (s.stats.rwRooms || 0) + 1; s.stats.rwWaves = (s.stats.rwWaves || 0) + w.k; const best = w.k > (q.best || 0); if (best) q.best = w.k;
    events && events.push({ type: 'rwend', how, k: w.k, gold, dust, star, best, hz: w.hz, left: w.left });
  }
  // The gold half of the reward (the server pays the Sigils): h hours of the party's steady income, once per Siege.
  function siegePaid(s, id, r) {
    const q = s.siege = s.siege && typeof s.siege === 'object' ? s.siege : {}, got = q.got = q.got && typeof q.got === 'object' ? q.got : {}; if (got[id]) return null;
    const gold = r.h > 0 ? Math.max(500 * r.h, Math.round(pipRate(s) * 3600 * Math.min(2, r.h))) : 0;
    got[id] = 1; for (const k of Object.keys(got).sort().slice(0, -6)) delete got[k]; if (r.gk) q.gk = 1;
    const stars = r.h > 0 ? seaSiege(s, id, s.clock) : 0; s.gold += gold; s.stats.goldEarned += gold; return stars ? { gold, stars } : { gold };
  }
  function rollMods(f, boss, elite, b, r) {
    let n = boss ? (f >= 20 ? 1 : 0) + (f >= 60 ? 1 : 0) + (f >= 110 ? 1 : 0) : elite ? (f >= 30 ? 1 : 0) + (f >= 100 ? 1 : 0) : (f >= 40 && r() < Math.min(0.4, 0.08 + (f - 40) / 300) ? 1 : 0);
    // Acts Two to Four: one more trick from Act Three for guardians and elites, two from Act Four, and in the Crystal
    // one more every CRYSTAL_MOD_EVERY crystal floors. Normal foes from Act Two on often carry a second.
    if (f > ACT_ONE_END) {
      const act = actOf(f); if (boss || elite) n += (act >= 3 ? 1 : 0) + (act >= 4 ? 1 : 0);
      else if (n && r() < (act - 1) * 0.15) n++;
      if (f > STORY_END) n += Math.floor(crystalDepth(f) / CRYSTAL_MOD_EVERY);
      n = Math.min(n, MOD_KEYS.length);
    }
    const out = [];
    if (n && b.mod && r() < 0.6) { out.push(b.mod); n--; }
    while (n-- > 0) { const k = MOD_KEYS[Math.floor(r() * MOD_KEYS.length)]; if (!out.includes(k)) out.push(k); }
    return out;
  }

  function damageFoe(s, amount, now, rng, events, src) {
    if (s.foe && (s.foe.wounded || s.foe.lock)) return; // nobody fights a wounded Mercy Corps companion, or a lock
    const mt = now || Date.now(), rec = !src ? () => {} : typeof src === 'string' ? x => meterAdd(s, src, x, mt) : x => { for (const k in src) meterAdd(s, k, x * src[k], mt); };
    let guard = 0;
    while (amount > 0 && guard++ < 60) {
      if (!s.foe) s.foe = makeFoe(s, rng);
      if (s.foe.lock || s.foe.wounded) return; // overkill never spills onto a lock
      const foe = s.foe, mult = (foe.boss ? (1 + relicVal(s, 'lens')) * (1 + titleVal(s, 'boss')) * (postOn(s, 'ilse') ? 1 + UNIQ_ILSE : 1) : 1) * (1 + fxOn(s, 'vuln', now || Date.now())) * (foe.world ? 1 : 1 + petTwist(s, 'ember', now)) * (1 + beastBonus(s, foe));
      let dmg = amount * mult;
      if (foe.world && safeOn(s)) { (rwOn(s) ? rwHurt : sgHurt)(s, dmg, now || Date.now(), events); drain(s, dmg); rec(dmg); return; }
      if (foe.world) { if (s.wb.gob && gobDash(s, now || Date.now()) && !gobRogue(s)) return; s.wb.score += s.wb.old || !s.wb.cap ? dmg / s.wb.unit : dmg; drain(s, dmg); rec(dmg); return; }
      if (foe.shield > 0) dmg *= 1 - SHIELD_CUT;
      if (foe.ward > 0) { const soak = Math.min(foe.ward, dmg); foe.ward -= soak; dmg -= soak; amount = dmg / mult; if (dmg <= 0) return; }
      if (dmg < foe.hp) { foe.hp -= dmg; drain(s, dmg); rec(dmg); return; }
      amount -= foe.hp / mult; drain(s, foe.hp); rec(foe.hp);
      killFoe(s, now, rng, events);
      if (s.foeGap > (now || Date.now())) return;
      if (s.foe && s.foe.boss) return;
    }
  }
  function drain(s, dmg) {
    // Life drain: each Necromancer turns a sliver of the party's damage into healing for itself only (John, 30 Nov 2026:
    // "the life drain should only heal the necro"; it used to heal the whole party, from the first Necromancer only).
    const amt = dmg * CLASSES.necro.drain * 0.05 * pathHeal(s);
    for (const id of s.party) if (id && !s.down[id] && memberById(id).cls === 'necro') s.hp[id] = Math.min(maxHpOf(s, id), (s.hp[id] || 0) + amt);
  }

  // Sigils found in play: very rare, from treasure chests and guardians only. Sigil Sense and depth raise the odds a little.
  // The server caps how many found Sigils a player can bank per day (perks.js), so this stays a slow trickle.
  const SIGIL_CHEST = 0.0005, SIGIL_BOSS = 0.001, SIGIL_DEPTH = 0.0001, SIGIL_DROP_DAY = 15;
  const sigilLuck = s => kup(s, 'sense') + SIGIL_DEPTH * Math.min(5, Math.floor((s.maxFloorEver || 0) / 30));
  const sigilChance = (s, kind) => (kind === 'boss' ? SIGIL_BOSS : SIGIL_CHEST) + sigilLuck(s) + sk(s, 'sig');
  function dropSigils(s, foe, rng, events) {
    if (!foe.chest && !foe.boss) return;
    const r = rng || Math.random;
    if (r() >= sigilChance(s, foe.boss ? 'boss' : 'chest')) return;
    const n = 1 + Math.floor(r() * 3);
    s.sigPend = (s.sigPend || 0) + n; s.stats.sigils = (s.stats.sigils || 0) + n;
    events && events.push({ type: 'sigil', n, chest: !!foe.chest });
  }
  // ---------- Wandering merchant (John, 2026-11-24) ----------
  // Only while you are playing: now and then a merchant sets up beside the fight for MERCH_LIFE seconds with one deal
  // at MERCH_OFF off. Buy it or let it go; missing it costs nothing.
  const MERCH_FLOOR = 5, MERCH_LIFE = 120, MERCH_EVERY = 3000, MERCH_COOL = 900, MERCH_OFF = 0.5;
  function merchOffer(s, rng) {
    const r = rng || Math.random, opts = ['tonic', 'tonic', 'draught', 'dust'];
    if ((s.maxFloorEver || 0) >= 10) opts.push('oil');
    const k = opts[Math.floor(r() * opts.length)];
    if (k === 'tonic') { const t = TONICS[Math.floor(r() * TONICS.length)]; const was = shopPrice(s, t.id) * 2; return { k, id: t.id, n: 2, name: '2 × ' + t.name, desc: t.desc, was, price: Math.round(was * (1 - MERCH_OFF)) }; }
    if (k === 'draught' || k === 'oil') { const it = SHOP.find(x => x.id === k); const was = shopPrice(s, k) * 3; return { k, id: k, n: 3, name: '3 × ' + it.name, desc: it.desc, was, price: Math.round(was * (1 - MERCH_OFF)) }; }
    const n = Math.round(20 + (s.maxFloorEver || 1) * 1.5), was = Math.max(80, Math.round(pipRate(s) * 60 * 6));
    return { k: 'dust', n, name: n + ' Dust', desc: 'Dust for enchanting, without scrapping a thing.', was, price: Math.round(was * (1 - MERCH_OFF)) };
  }
  function merchantTick(s, now, active, rng, events) {
    rng = rng || Math.random;
    if (s.merchant && now >= s.merchant.until) { s.merchant = null; s.merchNext = now + MERCH_COOL * 1000; events && events.push({ type: 'merchgone' }); return; }
    if (s.merchant || !active || (s.maxFloorEver || 0) < MERCH_FLOOR || resting(s, now) || visiting(s)) return;
    if (now < (s.merchNext || 0) || rng() >= 1 / (MERCH_EVERY * 2) || !evOk(s, 'merchant', now)) return;
    evUse(s, 'merchant', now);
    s.merchant = { at: now, until: now + MERCH_LIFE * 1000, offer: merchOffer(s, rng) };
    events && events.push({ type: 'merchant' });
  }
  function merchantBuy(s, now) {
    const m = s.merchant; if (!m || now >= m.until) return null;
    const o = m.offer; if (s.gold < o.price) return null;
    s.gold -= o.price; s.items = s.items || {};
    if (o.k === 'dust') s.dust = (s.dust || 0) + o.n; else s.items[o.id] = (s.items[o.id] || 0) + o.n;
    s.merchant = null; s.merchNext = now + MERCH_COOL * 1000; s.stats.merchant = (s.stats.merchant || 0) + 1; qEv(s, 'merchant');
    return o;
  }
  function killFoe(s, now, rng, events) {
    if (s.foe.xm) return xmKill(s, now, rng, events);
    const foe = s.foe, f = s.floor;
    let g = foeGold(lootF(f), foe.boss) * goldMult(s) * npGold(s) * (hazardOn(s) ? 1 + HAZ_PAY : 1);
    if (foe.boss && !foe.world && f > RIFT_FROM && (rng || Math.random)() < 0.15) { s.rglass = (s.rglass || 0) + 1; events && events.push({ type: 'rglass', n: 1 }); }
    if (foe.chest) { g *= 10 * (1 + relicVal(s, 'tooth')); s.stats.chests++; }
    if (foe.elite) s.stats.elites = (s.stats.elites || 0) + 1;
    if (foe.sprite === 'eel') { s.stats.eels = (s.stats.eels || 0) + 1; const fz = festNow(now); if (fz && fz.thaw && (rng || Math.random)() < 0.2) { const d = Math.round(5 + f * 0.5); s.dust = (s.dust || 0) + d; events && events.push({ type: 'thawgift', dust: d }); } }
    if (foe.warlord) { g *= WL_GOLD; const w = wlWeek(now); s.wl = s.wl && s.wl.w === w ? s.wl : { w, beat: [] }; if (!s.wl.beat.includes(foe.warlord)) s.wl.beat.push(foe.warlord); s.stats.warlords = (s.stats.warlords || 0) + 1; events && events.push({ type: 'warlord', name: foe.name, side: foe.warlord }); if (!foe.drop) { foe.drop = 1; packFind(s, rollGear(s, f, { boost: 2 }, rng), events, { f }); } }
    if (foe.elite) { g *= 3; unlockLore(s, 'war_' + foe.side, events); const rn = regionNo(f); s.mastE = s.mastE || {}; s.mastE[rn] = (s.mastE[rn] || 0) + 1; if (s.mastE[rn] >= MASTERY_ELITES) masteryMark(s, rn, 2, events); if (rn < REGIONS - 1 && (rn + 1) * 10 + 1 > s.maxFloorEver && s.mastE[rn] <= TRIAL_ELITES) events && events.push({ type: 'trial', region: rn, elites: s.mastE[rn], guardian: trialOf(s, rn).guardian }); }
    if (foe.pack) { g *= foe.pack * PACK_GOLD * (1 + sk(s, 'spoils')); s.stats.packs = (s.stats.packs || 0) + 1; s.stats.kills += foe.pack - 1; }
    if (foe.goblin) {
      g *= GOBLIN_GOLD; s.stats.goblins = (s.stats.goblins || 0) + 1;
      const back = foe.goblin === 2 && s.goblin && s.goblin.item;
      if (back) { s.bag.push(back); s.goblin = null; }
      events && events.push({ type: 'goblinkill', item: back || null });
      if ((rng || Math.random)() < GOBLIN_SACK_CHANCE) { const sack = rollGoblinSack(s, f, rng || Math.random); if (packFind(s, sack, events, { q: false, type: 'goblinsack' }) === 'kept') s.stats.sacks = (s.stats.sacks || 0) + 1; }
    }
    if (foe.cage) { s.stats.freed = (s.stats.freed || 0) + 1; uniqArrive(s, foe.cage, events, now); uqOf(s).cageOn = 0; foe.cage = null; }
    if (foe.rescue) { s.mercyXp = Math.max(now, s.mercyXp || 0) + MERCY_MIN * 60000; s.stats.rescues = (s.stats.rescues || 0) + 1; events && events.push({ type: 'rescued', who: foe.rescue }); }
    s.gold += g; s.stats.goldEarned += g; s.stats.kills++;
    qEv(s, 'kill', { foe, f, clean: !s.qdown, spare: foe.boss ? lanternTime(s) - (s.lantern || 0) : 0 });
    if (!foe.world) qEv(s, 'gold', { f, n: g });
    if (s.dots) for (const id in s.dots) if (--s.dots[id].n <= 0) delete s.dots[id];
    const xp = gainXp(s, foe, events);
    // first: this kill opens the way down (not a repeat kill while farming a floor already cleared)
    events && events.push({ type: 'kill', gold: g, xp, foe, first: !!foe.boss && s.floor >= s.maxFloor });
    unlockLore(s, foe.boss ? 'boss' : 'foe_' + (foe.goblin ? 'goblin' : foe.sprite), events);
    if (foe.cid && !foe.world) { s.bx = s.bx || {}; if (!s.bx[foe.cid]) events && events.push({ type: 'newbeast', cid: foe.cid }); s.bx[foe.cid] = (s.bx[foe.cid] || 0) + (foe.pack || 1); }
    { const bk = beastKey(foe); if (bk) { s.bk = s.bk || {}; const t0 = beastTier(s, bk); s.bk[bk] = (s.bk[bk] || 0) + (foe.pack || 1); const t1 = beastTier(s, bk); if (t1 > t0) { qEv(s, 'beast'); events && events.push({ type: 'beast', key: bk, tier: t1 }); } } }
    if (foe.boss && f % 10 === 0 && f <= STORY_END) unlockLore(s, 'g' + (Math.floor((f - 1) / 10) % BIOMES.length), events);
    dropGear(s, foe, rng, events);
    if (!foe.world && pathVal(s, 'rolls')) dropGear(s, foe, rng, events); // the Hunt: a second roll
    dropSigils(s, foe, rng, events);
    ingrFind(s, foe, f, now || Date.now(), rng || Math.random, events);
    if (foe.boss && !foe.world && forgeFirst(s, foe, f)) forgeOf(s).g = f;
    forgeFind(s, foe, rng, events, now || Date.now());
    if ((foe.boss && !foe.world) || foe.chest) eggFind(s, foe.chest ? 'chest' : 'boss', f, rng, events, now);
    if ((foe.boss && !foe.world) || foe.chest || foe.elite) petGearFind(s, foe.chest ? 'chest' : foe.boss ? 'boss' : 'elite', f, rng, events, now);
    s.foe = null; s.foeSwing = 0; if (!foe.goblin) s.foeGap = (now || Date.now()) + FOE_GAP * 1000;
    if (foe.boss) {
      s.stats.bossKills++;
      if (!foe.world) titleKill(s, f, lanternTime(s) - (s.lantern || 0));
      if (f === ACT_ONE_END && s.party.filter(Boolean).length === 1) s.stats.soloLamp = (s.stats.soloLamp || 0) + 1; // the Lampmother, alone
      if (f % 10 === 0) masteryMark(s, regionNo(f), 1, events);
      // First clear = the deepest guardian beaten for the first time. It used to allow maxFloorEver - 1, so a party
      // parked on the floor 150 seal (or farming its newest guardian) rolled the 35% relic chance on every kill.
      const firstClear = f >= s.maxFloorEver && !regionNeed(s, f + 1);
      const chance = f < 10 ? 0 : (firstClear ? 0.35 : 0.03);
      const r = rng || Math.random;
      if (r() < chance && (firstClear || evOk(s, 'relic', now))) {
        if (!firstClear) { evUse(s, 'relic', now); if (!evOk(s, 'relic', now)) events && events.push({ type: 'daycap', k: 'relic' }); }
        const rel = RELICS[Math.floor(r() * RELICS.length)];
        s.relics[rel.id] = (s.relics[rel.id] || 0) + 1;
        events && events.push({ type: 'relic', relic: rel, level: s.relics[rel.id] });
      }
      clearFloor(s, events, true);
    } else {
      s.foeIdx++;
      if (s.foeIdx >= FOES_PER_FLOOR) { hazardClear(s, now, rng, events); s.room = null; clearFloor(s, events, false); }
    }
  }

  function clearFloor(s, events, boss) {
    if (s.hc && s.hc.pack && s.hc.pack.f === s.floor) hcRecover(s, Date.now(), events);
    qEv(s, 'floor', { f: s.floor, clean: !s.qdown }); s.qdown = 0;
    if (s.wipeRun && s.wipeRun.f <= s.floor) s.wipeRun = null;
    // Past the end of Act One the way is sealed until ACT_TWO_AT (only before 4 Dec 2026).
    if (s.floor >= ACT_ONE_END && !actTwoOpen()) {
      if (s.floor >= s.maxFloor) { s.maxFloor = Math.max(s.maxFloor, ACT_ONE_END + 1); if (s.maxFloor > s.maxFloorEver) { s.maxFloorEver = s.maxFloor; qEv(s, 'newfloor'); events && events.push({ type: 'newfloor', floor: s.maxFloor }); } }
      s.lantern = 0; s.foeIdx = 0; healParty(s, 0.3, true); events && events.push({ type: 'sealed' });
      return;
    }
    // The story ends with the Nyx Heart on STORY_END. Past it is the Eternal Crystal, open once the hero opens it.
    if (s.floor >= STORY_END && !crystalOpen(s)) {
      if (s.floor >= s.maxFloor) { s.maxFloor = Math.max(s.maxFloor, STORY_END + 1); if (s.maxFloor > s.maxFloorEver) { s.maxFloorEver = s.maxFloor; qEv(s, 'newfloor'); events && events.push({ type: 'newfloor', floor: s.maxFloor }); } }
      s.lantern = 0; s.foeIdx = 0; healParty(s, 0.3, true); events && events.push({ type: 'storyend' });
      return;
    }
    // The next region opens at a hero level (pacing v2). Until then the party keeps working this one.
    const need = regionNeed(s, s.floor + 1);
    // With Descend automatically off the party stays put to farm this floor, guardians included (John, 2026-11-24).
    if (need && s.autoAdvance) {
      s.lantern = 0; s.foeIdx = 0; healParty(s, 0.3, true);
      events && events.push({ type: 'regionlock', need, floor: s.floor + 1 });
      if (boss) s.floor = Math.max(1, s.floor - 1);
      return;
    }
    if (!need && s.floor >= s.maxFloor) {
      s.maxFloor = s.floor + 1;
      if (s.maxFloor > s.maxFloorEver) { s.maxFloorEver = s.maxFloor; qEv(s, 'newfloor'); events && events.push({ type: 'newfloor', floor: s.maxFloor }); }
      if (s.maxFloor <= STORY_END) unlockLore(s, 'biome' + (Math.floor((s.maxFloor - 1) / 10) % BIOMES.length), events);
      if (s.maxFloor > STORY_END + 1) crystalBest(s, events);
    }
    s.lantern = 0; s.foeIdx = 0;
    healParty(s, 0.3, true); // a breather between floors
    if (s.autoAdvance) s.floor++;
  }

  function gotoFloor(s, f) {
    f = Math.max(1, Math.min(s.maxFloor, f, floorCap(s)));
    if (s.foe && s.foe.cage) cageFled(s); // the caged foe gets away when the party leaves or falls
    s.floor = f; s.foeIdx = 0; s.foe = null; s.lantern = 0; s.foeSwing = 0; s.qdown = 0;
    s.room = { f, k: '' }; // travelling or falling back lands on a calm floor (hazard rooms)
    if (s.xmas) s.xmas.on = 0; // travelling in the dive leaves the Christmas Road
    s.enchAt = 0; s.shopK = null; // travelling anywhere ends a shop visit (v104)
  }

  function healParty(s, amount, isFraction) {
    for (const id of s.party) {
      if (!id || s.down[id]) continue;
      const mx = maxHpOf(s, id);
      s.hp[id] = Math.min(mx, (s.hp[id] || 0) + (isFraction ? mx * amount : amount));
    }
  }

  function pickTarget(s, rng) {
    const live = s.party.filter(id => id && !s.down[id]);   // in marching order, front first
    if (!live.length) return null;
    const r = rng || Math.random, foe = s.foe;
    // Ambush: the first blows land on the back of the line.
    if (foe && foe.ambush > 0) return { id: live[live.length - 1], behind: true };
    // A tank in the front two holds the monsters' attention.
    const ti = live.findIndex(id => memberById(id).cls === 'tank');
    if (ti >= 0 && ti <= 1) return { id: live[ti] };
    if (s.minions.some(m => m.hp > 0)) return { id: 'minion' };
    // Otherwise the front of the line takes most of the hits.
    const W = [0.5, 0.25, 0.13, 0.08, 0.04], w = live.map((_, i) => W[i]), tot = w.reduce((x, y) => x + y, 0);
    let x = r() * tot; for (let i = 0; i < live.length; i++) { x -= w[i]; if (x <= 0) return { id: live[i] }; }
    return { id: live[0] };
  }

  // Damage after dodges, armour, shields and guards. Returns -1 for a dodge.
  function soak(s, t, dmg, now, rng) {
    const m = memberById(t), c = CLASSES[m.cls];
    { const dg = (c.dodge || 0) + wearVal(s, t, 'dodge'); if (dg > 0 && (rng || Math.random)() < dg + (c.dodge && setBonus(s, t) >= 2 ? 0.1 : 0) + (c.dodge && t === 'you' ? sk(s, 'dodge') : 0)) { qEv(s, 'dodge'); return -1; } }
    const bl = wearVal(s, t, 'block'); if (bl > 0 && (rng || Math.random)() < bl) { qEv(s, 'dodge'); return -2; }
    if (c.armor) dmg *= 1 - c.armor;
    dmg *= 1 - wearVal(s, t, 'def');
    if (m.cls === 'tank' && abilityActive(s, t, now)) dmg *= wallK(s, t);
    dmg *= 1 - Math.min(0.5, sk(s, 'guard') + wearVal(s, t, 'guard'));
    dmg *= (1 - fxOn(s, 'shield', now)) * (1 - petFx(s, 'stone', now));
    dmg *= (1 - songNow(s, 'guard', now)) * (1 - palGuard(s)) * (1 - (asetParty(s) ? ASET_GUARD : 0));
    return dmg * (1 + hazCut(s, t, 'crush'));
  }
  function hurtHero(s, t, dmg, now, events) {
    s.hp[t] = (s.hp[t] == null ? maxHpOf(s, t) : s.hp[t]) - dmg;
    if (s.hp[t] <= 0) { s.hp[t] = 0; s.qdown = 1; s.down[t] = downAt(s, now); if (s.dots) delete s.dots[t]; events && events.push({ type: 'fall', id: t }); return true; }
    return false;
  }
  function addDot(s, t, k, dps, events) {
    s.dots = s.dots || {};
    const d = s.dots[t];
    if (!d) qEv(s, 'dot');
    s.dots[t] = { k, dps: Math.max(dps, d && d.k === k ? d.dps : 0), n: DOT_FIGHTS };
    events && events.push({ type: 'dot', id: t, k });
  }
  const specialEvery = foe => (foe.boss || foe.world ? 10 : 12) * 1000;
  // Wind up (telegraph), then unleash the foe's special. Called every tick while a foe with a special is up.
  // Formation shuffle (John, 2026-11-25): the guardian on every SHUFFLE_EVERY-th floor throws the line into disorder.
  // It warns SHUFFLE_WARN seconds ahead, the line stays scrambled for SHUFFLE_TIME seconds (less with the Lodestone
  // Anchor relic) or until that guardian falls, then snaps back. A tank behind Shield Wall when it lands holds the line.
  const SHUFFLE_EVERY = 25, SHUFFLE_WARN = 3, SHUFFLE_TIME = 10, SHUFFLE_FIRST = 8, SHUFFLE_GAP = 22;
  const shuffler = (s, foe) => !!(foe && foe.boss && !foe.world && foe.atk && s.floor % SHUFFLE_EVERY === 0);
  const shuffleTime = s => SHUFFLE_TIME * (1 - Math.min(0.8, relicVal(s, 'anchor')));
  // the marching order to keep (and save): the one from before a shuffle
  const shufBase = s => (s.shuf && s.shuf.orig ? s.shuf.orig.slice() : s.party.slice());
  function shufRestore(s, events) {
    const sh = s.shuf; s.shuf = null; if (!sh || !sh.orig) return;
    // back to the old order; anyone who left meanwhile leaves a gap, anyone who joined takes the first free seat
    const out = sh.orig.map(x => (x && s.party.includes(x) ? x : null));
    for (const x of s.party) if (x && !out.includes(x)) { const i = out.indexOf(null); if (i >= 0) out[i] = x; }
    s.party = out;
    events && events.push({ type: 'shufend' });
  }
  function shuffleTick(s, now, rng, events) {
    const foe = s.foe;
    if (!shuffler(s, foe)) return;
    if (!foe.shAt) { foe.shAt = now + SHUFFLE_FIRST * 1000; return; }
    if (!foe.shWind && now >= foe.shAt - SHUFFLE_WARN * 1000) {
      if (s.shuf) { foe.shAt = now + SHUFFLE_GAP * 1000; return; }
      foe.shWind = 1; events && events.push({ type: 'shufwarn', sec: SHUFFLE_WARN }); return;
    }
    if (!foe.shWind || now < foe.shAt) return;
    foe.shWind = 0; foe.shAt = now + SHUFFLE_GAP * 1000;
    const tank = s.party.find(id => id && !s.down[id] && memberById(id).cls === 'tank' && abilityActive(s, id, now));
    if (tank) { s.stats.shufBlocks = (s.stats.shufBlocks || 0) + 1; qEv(s, 'shufblock'); events && events.push({ type: 'shufblock', id: tank }); return; }
    const seats = s.party.map((id, i) => (id ? i : -1)).filter(i => i >= 0);
    if (seats.length < 2) return;
    const ids = seats.map(i => s.party[i]), r = rng || Math.random;
    let p = ids;
    for (let k = 0; k < 6 && p.every((x, i) => x === ids[i]); k++) { p = ids.slice(); for (let i = p.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } }
    if (p.every((x, i) => x === ids[i])) p = ids.slice(1).concat(ids[0]);
    const orig = s.party.slice();
    seats.forEach((si, k) => { s.party[si] = p[k]; });
    foe.shOn = 1;
    s.shuf = { orig, until: now + shuffleTime(s) * 1000 };
    s.stats.shuffles = (s.stats.shuffles || 0) + 1; qEv(s, 'shuffle');
    events && events.push({ type: 'shuffle', sec: shuffleTime(s) });
  }
  function specialTick(s, now, rng, events) {
    const foe = s.foe, sp = foe && foe.sp && SPECIALS[foe.sp];
    if (!sp || !foe.atk || (foe.world && (!s.wb || s.wb.old))) return;
    if (!foe.spAt) { foe.spAt = now + (foe.boss ? 7000 : 5000); return; }
    const live = s.party.filter(id => id && !s.down[id]);
    if (!live.length) return;
    if (!foe.spWind && now >= foe.spAt - SPECIAL_WARN * 1000) {
      const r = rng || Math.random;
      // a position move favours the back of the line
      const pos = sp.kind === 'pos' ? Math.min(live.length - 1, Math.floor(Math.sqrt(r()) * live.length)) : -1;
      foe.spWind = { pos };
      events && events.push({ type: 'windup', sp: foe.sp, pos, target: pos >= 0 ? live[pos] : null });
      return;
    }
    if (foe.spWind && now >= foe.spAt) {
      const w = foe.spWind; foe.spWind = null; foe.spAt = now + specialEvery(foe);
      let hits = [];
      if (sp.kind === 'all') hits = live.map(id => [id, sp.mult]);
      else if (sp.kind === 'pos') hits = [[live[Math.min(w.pos, live.length - 1)], sp.mult]];
      else { const t = pickTarget(s, rng); const id = t && t.id !== 'minion' ? t.id : live[0], i = live.indexOf(id); hits = [[id, sp.mult]]; if (live[i - 1]) hits.push([live[i - 1], sp.mult * 0.5]); if (live[i + 1]) hits.push([live[i + 1], sp.mult * 0.5]); }
      const enr = (foe.mods || []).includes('enrage') && foe.hp < foe.max * 0.3 ? 1.8 : 1;
      const out = [];
      for (const [id, mult] of hits) {
        // never a one-shot: one special takes at most 35% of a hero's health (20% each when it hits everyone)
        const d = Math.min(soak(s, id, foe.atk * mult * enr, now, rng), maxHpOf(s, id) * (sp.kind === 'all' ? 0.2 : 0.35));
        if (d < 0) { out.push({ id, dodge: true, block: d === -2 }); continue; }
        out.push({ id, dmg: d });
        const fell = hurtHero(s, id, d, now, events);
        if (!fell && sp.dot) addDot(s, id, sp.dot, foe.atk * DOTS[sp.dot].dps * dotMult(id, sp.dot), events);
        // stuns and disarms: a whole-party move catches about a third of the line, aimed moves always land on the main target
        if (!fell && sp.cc && (sp.kind === 'all' ? (rng || Math.random)() < 0.35 : mult >= sp.mult)) addCC(s, id, sp.cc, now, events, sp.kind === 'all');
      }
      s.stats.specials = (s.stats.specials || 0) + 1; qEv(s, 'special', { sp: foe.sp, f: s.floor });
      events && events.push({ type: 'special', sp: foe.sp, kind: sp.kind, hits: out });
      if (!alive(s).length) wipe(s, now, events);
    }
  }

  function foeAttack(s, now, rng, events) {
    const foe = s.foe; if (!foe || !foe.atk) return;
    const pick = pickTarget(s, rng);
    if (!pick) return;
    const t = pick.id;
    let dmg = foe.atk;
    const mods = foe.mods || [];
    if (mods.includes('enrage') && foe.hp < foe.max * 0.3) dmg *= 1.8;
    if (pick.behind) {
      foe.ambush--;
      const guard = memberById(t).cls === 'tank';
      if (!guard) dmg *= 1.6;
      if (postOn(s, 'corra')) dmg *= 1 - UNIQ_CORRA;
      events && events.push({ type: 'ambush', target: t, guarded: guard, first: foe.ambush === 1 });
    }
    if (t === 'minion') {
      qEv(s, 'minionhit');
      const m = s.minions.find(x => x.hp > 0); m.hp -= dmg;
      events && events.push({ type: 'foehit', target: 'minion', dmg });
      return;
    }
    dmg = soak(s, t, dmg, now, rng);
    if (dmg < 0) { events && events.push({ type: dmg === -2 ? 'block' : 'dodge', target: t }); return; }
    s.hp[t] = (s.hp[t] == null ? maxHpOf(s, t) : s.hp[t]) - dmg;
    events && events.push({ type: 'foehit', target: t, dmg, behind: !!pick.behind });
    if (mods.includes('venom')) { s.poison = s.poison || {}; s.poison[t] = { dps: dmg * 0.12, until: now + 5000 }; events && events.push({ type: 'poison', id: t }); }
    if (mods.includes('cleave')) {
      const live = s.party.filter(id => id && !s.down[id]), nx = live[live.indexOf(t) + 1];
      if (nx) { s.hp[nx] = (s.hp[nx] == null ? maxHpOf(s, nx) : s.hp[nx]) - dmg * 0.4; if (s.hp[nx] <= 0) { s.hp[nx] = 0; s.down[nx] = downAt(s, now); events && events.push({ type: 'fall', id: nx }); } }
    }
    if (s.hp[t] <= 0) {
      s.hp[t] = 0; s.down[t] = downAt(s, now);
      events && events.push({ type: 'fall', id: t });
      if (!alive(s).length) wipe(s, now, events);
    }
  }


  // ---------- Hardcore (John, 27 Nov 2026) ----------
  // A Hardcore hero lives in its own save slot (s.hc). Fallen companions lie dying for HC_DYING seconds: a healer's
  // Lantern Hymn raises them at HC_RAISE x the mana, otherwise they die for good. A dead companion's gear is carried
  // (s.hc.carry) until the party reaches the main camp. The hero falling sends everyone home and loses the hero's worn
  // gear; a wipe kills every seated companion and loses everything worn or carried. Either loss leaves a Lost Pack on
  // that floor with HC_PACK of the pieces (rounded up), given back when the party clears that floor within HC_PACK_DAYS.
  // Companions resting or working at the Campfire are never at risk. Hero level, power level, skills and gold are kept.
  const HC_DYING = 30, HC_RAISE = 3, HC_PACK = 0.25, HC_PACK_DAYS = 7, HC_LOST_KEEP = 400;
  const hcOn = s => !!(s && s.hc);
  function hcNorm(h) {
    h = h && typeof h === 'object' ? h : {};
    const n = v => (typeof v === 'number' && isFinite(v) && v > 0 ? v : 0);
    return { at: n(h.at) || Date.now(), n: n(h.n), hf: n(h.hf), w: n(h.w), lostN: n(h.lostN), lost: Array.isArray(h.lost) ? h.lost.filter(x => typeof x === 'string').slice(-HC_LOST_KEEP) : [],
      dead: Array.isArray(h.dead) ? h.dead.slice(-40) : [], carry: h.carry && typeof h.carry === 'object' ? h.carry : {}, pack: h.pack && Array.isArray(h.pack.items) ? h.pack : null,
      run: n(h.run), best: n(h.best), caution: h.caution === 0 ? 0 : 1, flee: h.flee ? 1 : 0, back: n(h.back), dyingLoad: Array.isArray(h.dyingLoad) ? h.dyingLoad : null };
  }
  function startHardcore(s) { s.hc = hcNorm(null); s.autoAdvance = true; return s; }
  const hcName = id => { const m = memberById(id); return m ? m.name : 'A companion'; };
  // Takes items out of the save for good and leaves a Lost Pack with a quarter of them on this floor.
  function hcLose(s, uids, now, floor) {
    const set = new Set(uids.filter(Boolean)), gone = s.bag.filter(x => set.has(x.uid));
    if (!gone.length) return 0;
    s.bag = s.bag.filter(x => !set.has(x.uid));
    for (const id in s.gear) for (const p in s.gear[id]) if (set.has(s.gear[id][p])) delete s.gear[id][p];
    s.hc.lostN += gone.length; s.hc.lost = s.hc.lost.concat(gone.map(x => x.uid)).slice(-HC_LOST_KEEP);
    const pick = gone.slice(); for (let i = pick.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pick[i], pick[j]] = [pick[j], pick[i]]; }
    s.hc.pack = { f: floor, at: now, n: gone.length, items: pick.slice(0, Math.ceil(gone.length * HC_PACK)).map(x => JSON.parse(JSON.stringify(x))) };
    return gone.length;
  }
  const hcPackLive = (s, now) => !!(s.hc && s.hc.pack && (now || Date.now()) - s.hc.pack.at < HC_PACK_DAYS * 864e5);
  function hcRecover(s, now, events) {
    if (!hcPackLive(s, now)) { if (s.hc && s.hc.pack) s.hc.pack = null; return 0; }
    const p = s.hc.pack; s.hc.pack = null;
    for (const it of p.items) { const x = normItem(Object.assign({}, it, { uid: Date.now().toString(36) + (uidSeq++) })); delete x.lk; s.bag.push(x); }
    events && events.push({ type: 'hcpack', n: p.items.length, of: p.n, f: p.f });
    return p.items.length;
  }
  // Everyone heads for the main camp (as Return to camp does).
  function hcHome(s) {
    s.campReturn = Math.max(s.campReturn || 0, s.floor);
    gotoFloor(s, CAMP_FLOOR); s.autoAdvance = false; stopRetry(s); s.wipeRun = null;
  }
  function hcDie(s, id, now, events) {
    if (!s.hc || !id) return;
    if (id === 'you') return hcHeroFall(s, now, events);
    if (isGuest(s, id)) { delete s.down[id]; dismissGuest(s, id); events && events.push({ type: 'hcguest', id }); return; }
    const name = hcName(id), cls = (memberById(id) || {}).cls;
    if (s.gear[id] && Object.keys(s.gear[id]).length) s.hc.carry[id] = Object.assign({}, s.gear[id]);
    s.unlocked = s.unlocked.filter(x => x !== id);
    s.party = s.party.map(x => x === id ? null : x);
    if (s.jobs) for (const k in s.jobs) if (s.jobs[k] === id) delete s.jobs[k];
    if (s.autoTrain) delete s.autoTrain[id];
    delete s.gear[id]; delete s.hp[id]; delete s.down[id]; delete s.levels[id];
    if (s.traits) delete s.traits[id]; if (s.hires) delete s.hires[id]; if (s.res) delete s.res[id]; if (s.poison) delete s.poison[id]; if (s.dots) delete s.dots[id];
    s.gone = s.gone || {}; s.gone[id] = now;
    s.hc.n++; s.hc.dead = s.hc.dead.concat([{ id, name, cls, f: s.floor, at: now }]).slice(-40);
    s.stats.hcDeaths = (s.stats.hcDeaths || 0) + 1;
    events && events.push({ type: 'hcdie', id, name });
    if (s.hc.caution) s.autoAdvance = false;
    if (s.hc.flee && alive(s).length) { hcHome(s); events && events.push({ type: 'hcflee' }); }
  }
  // Dying members who were never raised die; the carried gear of the dead is safe once the party is at the main camp.
  function hcAtCamp(s, now, events) {
    for (const id of s.party.slice()) if (id && s.down[id]) hcDie(s, id, now, events);
    if (s.floor <= CAMP_FLOOR && Object.keys(s.hc.carry).length) { const n = Object.keys(s.hc.carry).length; s.hc.carry = {}; events && events.push({ type: 'hccarry', n }); }
  }
  function hcHeroFall(s, now, events) {
    const f = s.hc.ff || s.floor, lost = Object.values(s.gear.you || {});
    for (const id of s.party.slice()) if (id && id !== 'you' && s.down[id]) hcDie(s, id, now, events);
    const n = hcLose(s, lost, now, f);
    s.gear.you = {}; delete s.down.you; s.hc.hf++; s.hc.n++; s.stats.hcFalls = (s.stats.hcFalls || 0) + 1;
    for (const id of s.party) if (id) { delete s.down[id]; s.hp[id] = maxHpOf(s, id); }
    s.minions = []; s.dots = {}; s.poison = {}; s.cc = {};
    hcHome(s);
    events && events.push({ type: 'hcherofall', n, f });
  }
  function hcWipe(s, now, events) {
    const f = s.hc.ff || s.floor;
    s.stats.wipes++; s.dots = {}; s.poison = {}; s.cc = {}; s.minions = [];
    for (const id of s.party.slice()) if (id && id !== 'you') { s.down[id] = s.down[id] || now; hcDie(s, id, now, null); }
    const lost = Object.values(s.gear.you || {});
    for (const id in s.hc.carry) lost.push(...Object.values(s.hc.carry[id]));
    s.hc.carry = {};
    const n = hcLose(s, lost, now, f);
    s.gear.you = {}; delete s.down.you; s.hp.you = maxHpOf(s, 'you');
    s.hc.w++; s.hc.run = 0;
    hcHome(s);
    events && events.push({ type: 'hcwipe', n, f, name: s.foe ? s.foe.name : '' });
  }
  // Raising costs HC_RAISE x the Hymn's mana; the extra is paid only when someone is raised.
  function hcRaiseCost(s, id, fallen, events) {
    if (!s.hc || !fallen.length || safeOn(s)) return fallen;
    const extra = AB_COST * (HC_RAISE - 1);
    if (resOf(s, id) >= extra) { s.res[id] = resOf(s, id) - extra; return fallen; }
    events && events.push({ type: 'hcnomana', id });
    return [];
  }
  function hcTick(s, now, events) {
    const h = s.hc;
    if (h.dyingLoad) { const dl = h.dyingLoad; h.dyingLoad = null; for (const id of dl) if (s.party.includes(id) || id === 'you') { s.down[id] = s.down[id] || now; hcDie(s, id, now, events); } }
    if (s.floor > (h.run || 0)) { h.run = s.floor; if (h.run > h.best) h.best = h.run; }
    // Cautious descent (on by default): the moment anyone falls, stop going deeper and step back one floor.
    const dn = s.party.some(id => id && s.down[id]);
    if (dn && h.caution && !h.held && s.floor > CAMP_FLOOR) {
      h.held = 1; h.ff = s.floor; s.autoAdvance = false;
      if (s.floor > CAMP_FLOOR + 1) { const f = s.floor - 1; const keep = Object.assign({}, s.down); gotoFloor(s, f); s.down = keep; }
      events && events.push({ type: 'hccaution', f: s.floor });
    }
    if (!dn) { h.held = 0; h.ff = 0; }
  }

  // After a wipe or a failed guardian the party falls back a floor and rests RETRY_AFTER seconds. If Descend was on it
  // switches back on. If it was off (farming), the party returns to the farmed floor and Descend stays off: v160 fix,
  // Kyvia (Discord 2 Dec 2026) saw Descend switch itself on a minute after each failed guardian while farming.
  // A second defeat during that rest finds Descend off only because of the rest, so it still counts as descending.
  function retryLater(s, now) {
    s.retryF = s.autoAdvance || (s.retryAt && !s.retryF) ? 0 : s.floor; if (s.autoAdvance) s.heldF = 0; // losing again while holding keeps the notice
    s.autoAdvance = false; s.retryAt = now + RETRY_AFTER * 1000;
  }
  function stopRetry(s) { s.retryAt = 0; s.retryF = 0; s.heldF = 0; } // heldF: the floor that beat the party WIPE_HOLD times in a row
  function wipe(s, now, events) {
    if (safeOn(s)) { endAssault(s, events, true); s.foeGap = now + 900; return; } // a beaten party keeps its points and its gear
    // Falling to the world boss just ends the assault; the damage dealt still counts.
    // v143 Hardcore: a world boss kills like any monster, so the whole party falling is a Hardcore wipe.
    if (s.foe && s.foe.world && s.hc) { endAssault(s, events, true); return hcWipe(s, now, events); }
    if (s.foe && s.foe.world) { for (const id of s.party) if (id) { delete s.down[id]; s.hp[id] = maxHpOf(s, id) * 0.6; } s.minions = []; endAssault(s, events, true); return; }
    if (s.hc) return hcWipe(s, now, events);
    if (xmOn(s, now)) return xmWipe(s, now, events);
    s.stats.wipes++; s.dots = {};
    events && events.push({ type: 'wipe', name: s.foe ? s.foe.name : '' });
    for (const id of s.party) if (id) { delete s.down[id]; s.hp[id] = maxHpOf(s, id) * 0.6; }
    s.minions = [];
    retryLater(s, now);
    // v138 wipe stop (John, 27 Nov 2026): after WIPE_HOLD wipes in a row on the same floor, stay one floor up
    // instead of retrying forever (NP+ logs showed 116 wipes in 6 hours). Descend switches it back on.
    const wf = s.floor;
    s.wipeRun = s.wipeRun && s.wipeRun.f === wf ? { f: wf, n: s.wipeRun.n + 1 } : { f: wf, n: 1 };
    if (s.wipeRun.n >= WIPE_HOLD) { s.retryAt = 0; s.retryF = 0; s.wipeRun = null; s.heldF = wf; events && events.push({ type: 'wipehold', f: wf }); }
    gotoFloor(s, Math.max(1, s.floor - 1));
  }

  function liftAll(s, fallen, events) {
    for (const f of fallen) { delete s.down[f]; s.hp[f] = maxHpOf(s, f) * 0.5; s.stats.revives++; qEv(s, 'revive'); events && events.push({ type: 'revive', id: f }); }
  }
  // What a class ability does for this caster right now, with sets, skills, relics and forged powers. The fight and the
  // tooltips both read these, so the text can't drift from the numbers (John, 25 Dec 2026: Ember Storm said 4x at 6x).
  const abPow = (s, id) => (id === 'you' ? 1 + sk(s, 'power') : 1) * (1 + powVal(s, id, 'pow'));
  const abCd = (s, id) => { const c = memberById(id).cls; return CLASSES[c].ability.cd * (c === 'rogue' && setBonus(s, id) >= 3 ? 0.6 : 1) * (id === 'you' ? 1 - Math.min(0.5, sk(s, 'cd')) : 1) * (1 - powVal(s, id, 'cd')); };
  const abDur = (s, id) => { const c = memberById(id).cls; return abilityDuration(s, CLASSES[c].ability) * (1 + powVal(s, id, 'dur')) * (c === 'tank' && setBonus(s, id) >= 3 ? 2 : 1) * (id === 'you' ? 1 + sk(s, 'dur') : 1); };
  const stormK = (s, id) => ((setBonus(s, id) >= 3 ? 6 : 4) + powVal(s, id, 'storm')) * (id === 'you' ? 1 + sk(s, 'power') : 1);
  const boneN = (s, id) => (setBonus(s, id) >= 3 ? 5 : 3) + (id === 'you' ? sk(s, 'minion') : 0) + powVal(s, id, 'min');
  const liftN = (s, id) => (setBonus(s, id) >= 3 ? 5 : 1) + (id === 'you' ? sk(s, 'revive') : 0) + powVal(s, id, 'raise');
  const oathK = (s, id) => (setBonus(s, id) >= 3 ? OATH_SET : OATH_SHIELD) + powVal(s, id, 'shield');
  const markK = (s, id) => (setBonus(s, id) >= 3 ? VOLLEY_SET : VOLLEY_MARK) + powVal(s, id, 'mark');
  const wallK = (s, id) => 0.3 * (id === 'you' ? 1 - sk(s, 'power') : 1);
  const n1 = v => String(Math.round(v * 10) / 10), pcOf = v => Math.round(v * 100) + '%';
  // Forged powers that are not already inside the numbers above get their own sentence.
  const AB_FOLDED = { dur: 1, cd: 1, pow: 1, storm: 1, min: 1, raise: 1, mark: 1, swell: 1 };
  // Inside a hero's own ability text the wearer is already named, so the "Party buff: the wearer's" opening goes.
  const powBare = fx => { const x = fx.replace(/^(Party buff: )?the wearer’s /i, ''); return x[0].toUpperCase() + x.slice(1); };
  function abilityText(s, id) {
    const c = memberById(id).cls, k = abPow(s, id), sec = n1(abDur(s, id)) + 's'; let t;
    if (c === 'tank') t = 'Takes ' + pcOf(1 - wallK(s, id)) + ' less damage for ' + sec + ' and holds the foe’s attention.';
    else if (c === 'healer') { const n = liftN(s, id); t = 'Heals the whole party for ' + pcOf(0.45 * k * pathHeal(s)) + ' and lifts ' + (n >= 4 ? 'every fallen ally' : n > 1 ? 'up to ' + n + ' fallen allies' : 'one fallen ally') + ' back up.'; }
    else if (c === 'rogue') t = 'Strikes for ' + n1(12 * k) + ' seconds’ worth of damage at once.';
    else if (c === 'mage') t = 'Calls down fire: the Mage deals ' + n1(stormK(s, id)) + 'x damage for ' + sec + '.';
    else if (c === 'necro') { const x = k * (setBonus(s, id) >= 2 ? 1.3 : 1); t = 'Raises ' + boneN(s, id) + ' skeletons for ' + sec + '. They fight and soak up blows.' + (Math.abs(x - 1) > 0.004 ? ' They hit ' + pcOf(Math.abs(x - 1)) + (x > 1 ? ' harder.' : ' softer.') : ''); }
    else if (c === 'ranger') t = 'Strikes for ' + n1(VOLLEY_SEC * k) + ' seconds’ worth of damage and marks the foe: it takes ' + pcOf(markK(s, id)) + ' more damage for ' + sec + '.';
    else if (c === 'bard') { const x = songOf(s), n = powVal(s, id, 'raise'); const w = singerOf(s); t = (w && w !== id ? 'Another Bard has the song, so for now this only heals. As the singer: the' : id === 'you' ? 'Your' : 'The') + ' song grows to ' + n1(swellK(s, id)) + ' times its strength for ' + sec + ' (' + x.name + ': ' + songText(x, swellK(s, id) * songK(id)) + '), and the party heals for ' + pcOf(SWELL_HEAL * pathHeal(s)) + '.' + (n ? ' Lifts one fallen ally back up.' : ''); }
    else { const n = powVal(s, id, 'raise'); t = 'Heals the party for ' + pcOf(OATH_HEAL * k * pathHeal(s)) + ' and the party takes ' + pcOf(oathK(s, id)) + ' less damage for ' + sec + '.' + (n ? ' Lifts ' + (n > 1 ? n + ' fallen allies' : 'one fallen ally') + ' back up.' : '') + ' Aura, all the time: the party takes ' + pcOf(PAL_GUARD) + ' less damage from hits.'; }
    const g = s.gear && s.gear[id], seen = {}; if (!g || isGuest(s, id)) return t;
    for (const p in g) { const rc = recipeOf(itemOf(s, g[p])); if (!rc || rc.cls !== c || seen[rc.id] || (p === 'legs' && robeOn(s, id))) continue; seen[rc.id] = 1; if (Object.keys(rc.k).some(x => !AB_FOLDED[x] && !(c === 'paladin' && x === 'shield'))) t += ' ' + powBare(rc.fx) + '.'; }
    return t;
  }
  // A hero's extra abilities have fixed strengths; only their time (Hourglass) and healing (Rekindle path) can change.
  const specText = (s, ab) => { let t = ab.desc; if (ab.dur) t = t.replace(new RegExp('\\b' + ab.dur + 's\\b'), n1(abilityDuration(s, ab)) + 's'); if (ab.fx.heal) t = t.replace(pcOf(ab.fx.heal), pcOf(ab.fx.heal * pathHeal(s))); return t; };
  function castAbility(s, id, now, events) {
    if (s.cc && ccOf(s, id, now)) { events && events.push({ type: 'ccblock', id, k: ccOf(s, id, now).k }); return false; }
    if (!id || s.down[id] || !lvl(s, id)) return false;
    const m = memberById(id), c = CLASSES[m.cls], ab = c.ability;
    const st = s.abil[id] || { readyAt: 0, until: 0 };
    if (st.readyAt > now) return false;
    // a healer's Lantern Hymn takes whatever mana is left, up to the cost, but never while it is out of mana
    const hymnOk = memberById(id).cls === 'healer' && !oom(s, id) && resOf(s, id) > 0;
    if (hymnOk) s.res[id] = Math.max(0, resOf(s, id) - AB_COST * (1 - powVal(s, id, 'cost')));
    else if (!spendRes(s, id, AB_COST)) { events && events.push({ type: 'nores', id, k: resKind(id) }); return false; }
    const sb = setBonus(s, id), pw = abPow(s, id);
    st.readyAt = now + abCd(s, id) * 1000;
    st.until = now + abDur(s, id) * 1000;
    s.abil[id] = st; qEv(s, 'cast', { cls: m.cls }); powCast(s, id, now);
    if (m.cls === 'healer') {
      if (s.dots && Object.keys(s.dots).length) qEv(s, 'cleanse');
      healParty(s, 0.45 * pw * pathHeal(s), true);
      if (s.foe && s.foe.wounded) s.foe.hp = Math.min(s.foe.max, s.foe.hp + s.foe.max * AID_HYMN * pw);
      s.dots = {};
      const fallen = hcRaiseCost(s, id, s.party.filter(x => x && s.down[x]).slice(0, liftN(s, id)), events);
      liftAll(s, fallen, events);
    } else if (m.cls === 'rogue') {
      let d = c.dps * scale(s, id) * partyMult(s) * gearMult(s, id, 'dps') * 12 * pw * (1 - hazCut(s, id, 'gloom')) * wbMult(s, id);
      if (s.foe && s.foe.hp < s.foe.max * 0.5) d *= 1 + powVal(s, id, 'exec');
      { const th = powVal(s, id, 'third'); if (th && (st.n = ((st.n | 0) + 1) % 3) === 0) d *= 1 + th; }
      events && events.push({ type: 'ability', id, cls: m.cls, dmg: d });
      damageFoe(s, d, now, null, events, id);
      { const tw = powVal(s, id, 'twice'); if (tw && s.foe && s.foe.hp > 0) damageFoe(s, d * tw, now, null, events, id); }
      return true;
    } else if (m.cls === 'necro') {
      const each = c.dps * scale(s, id) * partyMult(s) * gearMult(s, id, 'dps') * 0.6 * (sb >= 2 ? 1.3 : 1) * pw * wbMult(s, id);
      const hp = maxHpOf(s, id) * 0.5 * (1 + powVal(s, id, 'bone'));
      // each Necromancer raises their own: a second necro's cast no longer replaces the first one's skeletons (Kyvia, Discord 30 Nov)
      s.minions = s.minions.filter(x => x.by !== id && x.until > now && x.hp > 0).concat(Array.from({ length: boneN(s, id) }, () => ({ dps: each, hp, max: hp, until: st.until, by: id })));
    } else if (m.cls === 'paladin') {
      healParty(s, OATH_HEAL * pw * pathHeal(s), true);
      s.fx = s.fx || {}; const v = oathK(s, id), cur = s.fx.shield;
      if (!cur || cur.until <= now || cur.v <= v) s.fx.shield = { v, until: st.until };
      const lift = powVal(s, id, 'raise'); if (lift) liftAll(s, hcRaiseCost(s, id, s.party.filter(x => x && s.down[x]).slice(0, lift), events), events);
    } else if (m.cls === 'ranger') {
      let d = c.dps * scale(s, id) * partyMult(s) * gearMult(s, id, 'dps') * (id === 'you' ? 1 + sk(s, 'dps') : 1) * VOLLEY_SEC * pw * (1 - hazCut(s, id, 'gloom')) * wbMult(s, id);
      if (s.foe && s.foe.hp < s.foe.max * 0.5) d *= 1 + powVal(s, id, 'exec');
      { const th = powVal(s, id, 'third'); if (th && (st.n = ((st.n | 0) + 1) % 3) === 0) d *= 1 + th; }
      // the mark goes up first, so the volley lands on it too; a stronger mark already up stays
      s.fx = s.fx || {}; const v = markK(s, id), cur = s.fx.vuln; if (!cur || cur.until <= now || cur.v <= v) s.fx.vuln = { v, until: st.until };
      events && events.push({ type: 'ability', id, cls: m.cls, dmg: d });
      damageFoe(s, d, now, null, events, id);
      { const tw = powVal(s, id, 'twice'); if (tw && s.foe && s.foe.hp > 0) damageFoe(s, d * tw, now, null, events, id); }
      return true;
    } else if (m.cls === 'bard') {
      healParty(s, SWELL_HEAL * pathHeal(s), true);
      const lift = powVal(s, id, 'raise'); if (lift) liftAll(s, hcRaiseCost(s, id, s.party.filter(x => x && s.down[x]).slice(0, lift), events), events);
    } else if (m.cls === 'mage') {
      const b = powVal(s, id, 'burst'); if (b) damageFoe(s, steadyDps(s, id) * b * (1 - hazCut(s, id, 'gloom')), now, null, events, id);
    }
    events && events.push({ type: 'ability', id, cls: m.cls });
    if (m.cls === 'healer' && s.foe && s.foe.wounded) mercyAided(s, now, events);
    return true;
  }

  // Should an ability fire on its own right now?
  function wantsCast(s, id, now) {
    const m = memberById(id), foe = s.foe;
    if (!foe) return false;
    switch (m.cls) {
      // against a shuffling guardian, keep Shield Wall for the shuffle unless the tank is in trouble
      case 'tank': if (shuffler(s, foe) && !foe.shWind && (s.hp[id] || 0) >= maxHpOf(s, id) * 0.4) return false;
        return !foe.chest && (foe.boss || (s.hp[id] || 0) < maxHpOf(s, id) * 0.6);
      case 'healer': {
        // v142 hotfix (John, 27 Nov 2026): in Hardcore a healer with someone dying waits until it has the mana to raise
        // them (HC_RAISE x the Hymn), instead of spending the Hymn on a heal and leaving them to die.
        if (s.hc && s.party.some(x => x && s.down[x])) return resOf(s, id) >= AB_COST * HC_RAISE;
        return !!foe.wounded || s.party.some(x => x && (s.down[x] || (s.hp[x] || 0) < maxHpOf(s, x) * 0.5));
      }
      case 'rogue': return true;
      case 'mage': return foe.boss || foe.hp > totalDps(s, now) * 3;
      case 'necro': return !foe.chest;
      case 'ranger': return true;
      // only the singer's Crescendo lifts the song; another Bard keeps theirs for when someone is hurt
      case 'bard': return !foe.chest && (singerOf(s) === id && (foe.boss || foe.hp > totalDps(s, now) * 3) || s.party.some(x => x && (s.down[x] || (s.hp[x] || 0) < maxHpOf(s, x) * 0.6)));
      case 'paladin': return !foe.chest && (foe.boss || s.party.some(x => x && (s.down[x] || (s.hp[x] || 0) < maxHpOf(s, x) * 0.6)));
    }
    return false;
  }

  // Resting at camp: after Return to camp (floor 1) or under a Campfire Draught. Nobody fights; everyone heals up.
  const resting = (s, now) => !!((s.campReturn && s.floor <= CAMP_FLOOR) || s.campUntil > now);
  // The Enchanter (John, 2026-11-24): enchanting and disenchanting happen on a visit. The dive stops while you are there:
  // nobody fights, heals or advances, and nothing new turns up. A visit is never saved; reloading the game ends it.
  const visiting = s => !!(s && s.enchAt);
  // The Hold's shops (v102): kind 'ench' (the Enchanter), 'arm' (the Armorer), 'store' (the Quartermaster's Store, v107)
  // or 'portal' (the Rift Gate outside the walls, v120: Rift tokens for world boss Legendaries). s.enchAt and s.shopK are never saved.
  function visitEnchanter(s, now, kind) { if (!s.hero || s.enchAt) return false; s.enchAt = now || Date.now(); s.shopK = kind === 'arm' || kind === 'store' || kind === 'portal' || ((kind === 'dicer' || kind === 'gulp') && npPlus(s)) ? kind : 'ench'; return true; }
  function leaveEnchanter(s) { if (!s.enchAt) return false; s.enchAt = 0; s.shopK = null; return true; }
  // The Armorer's forge melts spare gear for SMELT_MULT x the scrap gold, but gives no Dust.
  const SMELT_MULT = 2;
  const smeltValue = it => salvageValue(it) * SMELT_MULT;
  function smelt(s, uid) {
    const it = itemOf(s, uid); if (!it || it.lk) return 0;
    const w = wornAt(s, uid); if (w) delete s.gear[w[0]][w[1]];
    s.bag = s.bag.filter(x => x !== it);
    const v = smeltValue(it); s.gold += v; if (it.cu) return v; s.stats.smelted = (s.stats.smelted || 0) + 1; qEv(s, 'smelt', { it }); return v;
  }
  // Ghost Lantern (John, 2026-11-24): now and then, only while the player is actively playing, a ghost lantern drifts
  // into the fight and slowly saps party damage or healing, never more than GHOST_MAX. Tap it to shatter it for a small
  // reward. Left alone it fades after GHOST_LIFE seconds and the stat comes straight back: nothing lasting is lost.
  const GHOST_FLOOR = 5, GHOST_LIFE = 30, GHOST_MAX = 0.1, GHOST_EVERY = 960, GHOST_COOL = 600;
  const GHOST_STATS = { dps: 'damage', heal: 'healing' };
  function ghostSap(s, k, now) {
    const g = s.ghost; if (!g || g.k !== k) return 0;
    now = now || s.clock || Date.now(); if (now >= g.until) return 0;
    return GHOST_MAX * Math.min(1, Math.max(0, now - g.at) / (GHOST_LIFE * 1000));
  }
  // Called once a second by the page. active = the player touched the game recently and the tab is visible.
  function ghostTick(s, now, active, rng, events) {
    rng = rng || Math.random;
    if (s.ghost && now >= s.ghost.until) { const k = s.ghost.k; s.ghost = null; s.ghostNext = now + GHOST_COOL * 1000; events && events.push({ type: 'ghostgone', k }); return; }
    if (s.ghost || !active || s.maxFloorEver < GHOST_FLOOR || resting(s, now) || visiting(s) || !s.foe || nexusOn(s)) return;
    if (now < (s.ghostNext || 0) || rng() >= 1 / GHOST_EVERY || !evOk(s, 'ghost', now)) return;
    evUse(s, 'ghost', now);
    const hasHealer = s.party.some(id => id && healPerSec(s, id) > 0);
    const k = hasHealer && rng() < 0.35 ? 'heal' : 'dps';
    s.ghost = { at: now, until: now + GHOST_LIFE * 1000, k, x: 0.25 + rng() * 0.5 };
    events && events.push({ type: 'ghost', k });
  }
  // Tap: shatter it. Rewards: a short burst of gold, some Dust, or a free tonic.
  function ghostBreak(s, now, rng) {
    rng = rng || Math.random; const g = s.ghost; if (!g || now >= g.until) return null;
    s.ghost = null; s.ghostNext = now + GHOST_COOL * 1000; s.stats.ghosts = (s.stats.ghosts || 0) + 1; qEv(s, 'ghost');
    const r = rng(), f = Math.max(1, s.floor);
    let out;
    if (r < 0.45) { const gold = Math.max(25, Math.round(pipRate(s) * 120)); s.gold += gold; out = { kind: 'gold', n: gold }; }
    else if (r < 0.8) { const d = Math.round(4 + f * 0.4); s.dust = (s.dust || 0) + d; out = { kind: 'dust', n: d }; }
    else { const t = TONICS[Math.floor(rng() * TONICS.length)]; s.items[t.id] = (s.items[t.id] || 0) + 1; out = { kind: 'tonic', id: t.id, name: t.name }; }
    return out;
  }
  // Admin test tool (John, 2026-11-24): force one of the random events into your own fight right now.
  // Only touches this save; floor rules and cooldowns are skipped, but nothing else changes.
  const SPAWN_EVENTS = [
    ['goblin', 'Loot Goblin', 'A thief that grabs an unworn item and runs.'],
    ['ghost', 'Ghost Lantern', 'Saps damage or healing until you tap it.'],
    ['merchant', 'Wandering merchant', 'One deal at half price for 2 minutes.'],
    ['shield', 'Shielded foe', 'A foe behind a magic shield.'],
    ['pack', 'Ambush', 'Three monsters jump the party at once.'],
    ['elite', 'Alliance elite', 'A Grand War warband soldier.'],
    ['chest', 'Treasure chest', 'A chest to crack open.'],
    ['rescue', 'Mercy Corps rescue', 'A monster holding a Mercy Corps companion.'],
    ['wounded', 'Mercy Corps wounded', 'A hurt companion your healers can save.'],
    ['special', 'Special attack', 'A foe that uses the move you pick.'],
  ];
  function spawnEvent(s, kind, now, rng, events, sp) {
    const r = rng || Math.random, f = s.floor;
    if (visiting(s)) return 'Leave the Enchanter first.';
    if (resting(s, now)) return 'You are resting at camp. Head back into the Deep first.';
    if (nexusOn(s) || (s.wb && s.wb.until > now)) return 'Finish the Nexus or world boss fight first.';
    if (kind === 'ghost') {
      if (s.ghost) return 'A Ghost Lantern is already here.';
      if (!s.foe) { s.foe = makeFoe(s, r); s.foeSwing = 0; s.foeGap = 0; }
      const k = s.party.some(id => id && healPerSec(s, id) > 0) && r() < 0.35 ? 'heal' : 'dps';
      s.ghost = { at: now, until: now + GHOST_LIFE * 1000, k, x: 0.25 + r() * 0.5 };
      events && events.push({ type: 'ghost', k }); return null;
    }
    if (kind === 'merchant') {
      if (s.merchant) return 'The merchant is already here.';
      s.merchant = { at: now, until: now + MERCH_LIFE * 1000, offer: merchOffer(s, r) };
      events && events.push({ type: 'merchant' }); return null;
    }
    if (isBossFloor(f)) return 'Floor ' + f + ' is a boss floor. Move to another floor to spawn foes.';
    if (s.foe && (s.foe.goblin || s.foe.wounded)) return 'Finish the current event first.';
    let foe;
    if (kind === 'goblin') {
      foe = goblinFoe(s, !!(s.goblin && s.goblin.item));
    } else if (kind === 'wounded') {
      const who = MERCY_NAMES[Math.floor(r() * MERCY_NAMES.length)], max = Math.max(200, partyHeal(s) * AID_SEC / 0.9);
      foe = { name: who + ', wounded', who, wounded: 1, sprite: 'healer', boss: false, chest: false, elite: false, side: null, ambush: 0, pack: 0, hp: max * 0.1, max, hue: 0, atk: 0, mods: [], ward: 0, wardAt: 0, aidT: 0, sp: null };
    } else if (kind === 'chest') {
      const hp = foeHp(f, false) * 0.5;
      foe = { sp: null, spAt: 0, spWind: null, name: 'Treasure Chest', sprite: 'chest', boss: false, chest: true, elite: false, side: null, ambush: 0, pack: 0, hp, max: hp, hue: biomeOf(f).hue, atk: 0, mods: [], ward: 0, wardAt: 0 };
    } else {
      for (let i = 0; i < 60; i++) { foe = makeFoe(s, r); if (!foe.chest && !foe.goblin && !foe.pack && !foe.world && !foe.elite) break; }
      if (foe.chest || foe.goblin || foe.world) return 'Could not make a foe here. Try again.';
      foe.mods = foe.mods.filter(m => m !== 'shield'); foe.pack = 0;
      const b = biomeOf(f);
      if (kind === 'shield') foe.mods.push('shield');
      else if (kind === 'pack') { foe.pack = 3; foe.ambush = 2; foe.hp = foe.max = foeHp(f, false) * 3 * 0.85; foe.atk = foeDps(f, false) * FOE_SWING * 1.6; }
      else if (kind === 'elite') { foe.elite = true; foe.cid = null; foe.rk = null; foe.sc = 1; foe.ov = ''; foe.side = b.war.side; foe.name = b.war.units[Math.floor(r() * b.war.units.length)]; foe.sprite = ['skeleton', 'ghost', 'eye'][Math.floor(r() * 3)]; foe.hp = foe.max = foeHp(f, false) * 2.5; foe.atk = foeDps(f, false) * FOE_SWING * 1.3; foe.hue = b.hue + 40; }
      else if (kind === 'rescue') { foe.rescue = MERCY_NAMES[Math.floor(r() * MERCY_NAMES.length)]; foe.hp *= 1.5; foe.max = foe.hp; }
      else if (kind === 'special') { if (!SPECIALS[sp]) return 'Pick a special attack.'; foe.sp = sp; foe.spAt = now + 3000; foe.spWind = null; }
      else return 'Unknown event.';
    }
    s.foe = foe; s.foeSwing = 0; s.foeGap = 0;
    if (foe.wounded || foe.rescue) events && events.push({ type: 'mercy', kind: foe.wounded ? 'wounded' : 'rescue', who: foe.who || foe.rescue });
    if (foe.pack) events && events.push({ type: 'pack', n: foe.pack, name: foe.name });
    return null;
  }
  function tick(s, dt, now, rng, events) {
    s.stats.playTime += dt; s.clock = now; hsMark(s);
    if (s.daily && !s.daily.e && Array.isArray(s.daily.q)) questEmbers(s);
    if (s.shuf && (now >= s.shuf.until || !s.foe || !s.foe.shOn)) shufRestore(s, events); // the line snaps back
    nxTick(s, dt, now, events);
    payWages(s, dt, now, events);
    uniqTick(s, dt, now, events);
    if (s.wb && (now >= s.wb.until || resting(s, now))) endAssault(s, events);
    if (sgOn(s)) sgSize(s, now); else if (rwOn(s)) { rwSize(s, now); if (rwTick(s, dt, now, events)) return; }
    if (s.unlocked.length && !(s.traits && s.unlocked.every(id => s.traits[id]))) for (const id of s.unlocked) traitsOf(s, id);
    if (!(s.pets && s.pets.first) && s.hero && hatchOpen(s)) petFirstEgg(s, events, now);
    if (s.hero) { eggFest(s, events, now); fishTick(s, now, rng, events); autoEat(s, now, events); raidTick(s, now, rng, events); }
    if (s.xmas && s.xmas.on && !xmOpen(now)) { xmLeave(s); events && events.push({ type: 'xclosed' }); }
    if (visiting(s)) return;
    if (s.hc && !safeOn(s)) hcTick(s, now, events);
    if (resting(s, now)) {
      if (s.hc) hcAtCamp(s, now, events);
      for (const id of s.party) if (id) { delete s.down[id]; const mx = maxHpOf(s, id); s.hp[id] = Math.min(mx, (s.hp[id] || 0) + mx * 0.25 * (1 + campTrait(s, 'rest')) * dt); }
      s.minions = []; s.lantern = 0; s.dots = {}; s.res = {}; s.oom = {}; s.cc = {};
      return;
    }
    if (s.foe && !rwOn(s) && !atCamp(s, now)) samplePipIncome(s, now);
    if (s.foe && s.pets && s.pets.walk && !atCamp(s, now)) { const up = petGrow(s, dt); if (up && events && (up.up || up.lv > PET_LV_GROWN)) events.push({ type: up.up ? 'petgrow' : 'petlv', pet: up.pet, stage: up.stage, lv: up.lv }); }
    // story recruits and revivals
    if (s.hc && !safeOn(s)) { for (const id of s.party.slice()) if (id && s.down[id] && s.down[id] <= now) { hcDie(s, id, now, events); if (!s.party.includes('you') || s.floor <= CAMP_FLOOR) return; } }
    else for (const id of s.party) if (id && s.down[id] && s.down[id] <= now) { delete s.down[id]; s.hp[id] = maxHpOf(s, id) * 0.4; }
    // mana and stamina come back over time; an out-of-mana healer wakes up again at RES_WAKE
    s.res = s.res || {}; s.oom = s.oom || {};
    for (const id of s.party) { if (!id || !resKind(id)) continue; s.res[id] = Math.min(RES_MAX, resOf(s, id) + resRegen(s, id) * dt); if (s.oom[id] && s.res[id] >= RES_WAKE) { delete s.oom[id]; events && events.push({ type: 'resback', id }); } }
    if (s.cc) for (const id in s.cc) if (s.cc[id].until <= now || s.down[id]) { const k = s.cc[id].k; delete s.cc[id]; if (!s.down[id]) events && events.push({ type: 'ccend', id, k }); }
    s.minions = s.minions.filter(m => m.until > now && m.hp > 0);
    if (!alive(s).length) return; // nobody to fight
    if (nexusOn(s)) return; // the Nexus Guardian holds the floor: the foe behind it waits and nothing lands
    // A gap is 3 s at most. A longer one was stamped by a device whose clock ran ahead, and the room stood empty until
    // this clock caught up (John, 29 Dec 2026: 19 minutes on floor 40).
    if ((s.foeGap || 0) > now + FOE_GAP_MAX) s.foeGap = 0;
    if ((s.foeGap || 0) > now) return; // the next foe is still on its way
    if (!s.foe) { rollRoom(s, now, rng, events); s.foe = (!xmOn(s, now) && (thistleFoe(s, now, rng) || mercyFoe(s, now, rng))) || makeFoe(s, rng); if (s.foe.cage) events && events.push({ type: 'cage', name: s.foe.name }); if (s.foe.wounded || s.foe.rescue) events && events.push({ type: 'mercy', kind: s.foe.wounded ? 'wounded' : 'rescue', who: s.foe.who || s.foe.rescue }); if (s.foe.pack) events && events.push({ type: 'pack', n: s.foe.pack, name: s.foe.name }); }
    if (s.retryAt && !s.autoAdvance && now >= s.retryAt && !xmOn(s, now)) {
      const f = s.retryF; s.retryAt = 0; s.retryF = 0;
      // v160: a party that was farming (Descend off) goes back to the floor it was farming and Descend stays off.
      if (f) { if (f !== s.floor) { gotoFloor(s, f); events && events.push({ type: 'retry', farm: s.floor }); return; } }
      else { s.autoAdvance = true; events && events.push({ type: 'retry' }); }
    }
    if (s.foe.wounded) {
      s.foe.aidT += dt;
      if (s.foe.aidT >= AID_TIME) { const who = s.foe.who; s.foe = null; s.foeGap = now + 900; events && events.push({ type: 'mercyleft', who }); return; }
    }
    if (s.foe.lock) { lockTick(s, dt, now, rng, events); return; }
    if (s.foe.cage) {
      s.foe.cageT += dt;
      if (s.foe.cageT >= CAGE_TIME) { s.foe = null; s.foeGap = now + 900; cageFled(s, events); return; }
    }
    if (s.foe.goblin) {
      s.foe.flee += dt;
      if (s.foe.flee >= GOBLIN_TIME + (fxOnW(s, 'mouse') ? 5 : 0)) { goblinFlee(s, rng, events); return; }
    }
    if (s.foe.boss && !s.foe.xm) {
      if (!petFx(s, 'glow', now)) s.lantern += dt;
      foeBeast(s, dt, events);
      if (s.lantern >= lanternTime(s) && !s.foe.relit && postOn(s, 'grimsby')) { s.foe.relit = 1; s.lantern -= UNIQ_GRIMSBY; events && events.push({ type: 'relit' }); }
      if (s.lantern >= lanternTime(s)) {
        events && events.push({ type: 'bossfail', name: s.foe.name });
        retryLater(s, now);
        gotoFloor(s, s.floor - 1);
        return;
      }
    }
    // monster tricks: shields, wards, regeneration and poison
    const fm = s.foe.mods || [];
    if (fm.includes('shield')) {
      const f0 = s.foe;
      if (f0.shield == null) { f0.shield = 1; events && events.push({ type: 'shieldup' }); }
      else if (f0.boss && !f0.shield2 && f0.shield <= 0 && f0.hp < f0.max * 0.5) { f0.shield2 = 1; f0.shield = 1; events && events.push({ type: 'shieldup', again: true }); }
      if (f0.shield > 0) { f0.shield = Math.max(0, f0.shield - dt / SHIELD_DECAY[f0.boss ? 'boss' : 'foe']); if (f0.shield <= 0) events && events.push({ type: 'shieldbreak', tap: false }); }
    }
    if (fm.includes('regen') && s.foe.hp < s.foe.max) s.foe.hp = Math.min(s.foe.max, s.foe.hp + s.foe.max * (s.foe.boss ? 0.004 : 0.012) * dt);
    if (fm.includes('ward') && now >= (s.foe.wardAt || 0)) { s.foe.ward = s.foe.max * (s.foe.boss ? 0.05 : 0.15); s.foe.wardAt = now + 12000; events && events.push({ type: 'ward' }); }
    if (s.poison) for (const id in s.poison) {
      const p = s.poison[id]; if (p.until <= now || s.down[id] || !s.party.includes(id)) { delete s.poison[id]; continue; }
      s.hp[id] -= p.dps * dt;
      if (s.hp[id] <= 0) { s.hp[id] = 0; s.down[id] = downAt(s, now); delete s.poison[id]; events && events.push({ type: 'fall', id }); if (!alive(s).length) { wipe(s, now, events); return; } }
    }
    if (s.dots) for (const id in s.dots) {
      const d = s.dots[id]; if (s.down[id] || !s.party.includes(id)) { delete s.dots[id]; continue; }
      if (hurtHero(s, id, d.dps * dt, now, events) && !alive(s).length) { wipe(s, now, events); return; }
    }
    // healing
    for (const hid of s.party) {
      const hps = healPerSec(s, hid); if (!(hps > 0) || oom(s, hid)) continue;
      // each healer tends the most hurt first; the farther away, the weaker the heal
      let need = hps * dt; const cap = need;
      const order = alive(s).sort((a, b) => s.hp[a] / maxHpOf(s, a) - s.hp[b] / maxHpOf(s, b));
      for (const id of order) { const eff = healReach(s, hid, id), gap = maxHpOf(s, id) - s.hp[id]; if (gap <= 0) continue; const h = Math.min(gap, need * eff); s.hp[id] += h; need -= h / eff; if (need <= 1e-9) break; }
      if (s.foe && s.foe.wounded && need > 1e-9) { s.foe.hp = Math.min(s.foe.max, s.foe.hp + need); need = 0; }
      // healing costs mana in proportion to how hard the healer worked this tick
      const used = cap > 0 ? (cap - Math.max(0, need)) / cap : 0;
      if (used > 0 && resKind(hid) === 'mana') { s.res[hid] = Math.max(0, resOf(s, hid) - HEAL_DRAIN * used * dt); if (s.res[hid] <= 0) { s.oom[hid] = 1; events && events.push({ type: 'oom', id: hid }); } }
    }
    if (s.foe && s.foe.wounded && mercyAided(s, now, events)) return;
    // A furnace burns a share of health a second, down to HAZ_LOW and never further.
    { const hz = hazardOn(s); if (hz && hz.id === 'burn' && !s.foe.wounded) for (const id of s.party) { if (!id || s.down[id]) continue; const mx = maxHpOf(s, id), low = mx * HAZ_LOW; if (s.hp[id] > low) s.hp[id] = Math.max(low, s.hp[id] - mx * hazCut(s, id, 'burn') * dt); } }
    // v173 deep tree: party regen, a share of max health a second (capped at 2%), cut like healing on NP+.
    { const rg = (Math.min(0.02, sk(s, 'hregen')) + songNow(s, 'hregen', now)) * npHealCut(s) * pathHeal(s); if (rg > 0) for (const id of s.party) { if (!id || s.down[id]) continue; const mx = maxHpOf(s, id); s.hp[id] = Math.min(mx, (s.hp[id] || 0) + mx * rg * (1 - hazCut(s, id, 'wither')) * dt); } }
    // life steal: a share of each hero's own damage heals that hero
    for (const id of s.party) { if (!id || s.down[id]) continue; const ls = wearVal(s, id, 'leech') * npHealCut(s) * pathHeal(s); if (ls > 0) { const mx = maxHpOf(s, id); s.hp[id] = Math.min(mx, (s.hp[id] || 0) + memberDps(s, id, now) * ls * (1 - hazCut(s, id, 'wither')) * dt); } }
    // abilities
    if (s.autoCast) for (const id of s.party) if (id && !s.down[id] && !ccOf(s, id, now) && (memberById(id).cls === 'healer' ? !oom(s, id) && resOf(s, id) > 0 : resOf(s, id) >= AB_COST)) { const st = s.abil[id]; if ((!st || st.readyAt <= now) && wantsCast(s, id, now)) castAbility(s, id, now, events); }
    if (s.autoCast && !s.down.you && !ccOf(s, 'you', now)) for (const ab of heroSpecs(s)) { if (resOf(s, 'you') < SPEC_COST) break; const st = s.abil['you:' + ab.id]; if ((!st || st.readyAt <= now) && wantsSpec(s, ab, now)) castSpec(s, ab.id, now, events); }
    petTick(s, dt, now, rng, events); if (!s.foe) return;
    const daz = petFx(s, 'glow', now) > 0; // a Blinding Flash: the foe can't act and its next move waits
    if (daz) { if (s.foe.spAt) s.foe.spAt += dt * 1000; } else specialTick(s, now, rng, events);
    if (s.foe) shuffleTick(s, now, rng, events);
    if (!alive(s).length || !s.foe) return;
    // foe swings
    if (s.foe && s.foe.atk && !daz) {
      s.foeSwing += dt;
      while (s.foeSwing >= FOE_SWING && s.foe) { s.foeSwing -= FOE_SWING; foeAttack(s, now, rng, events); if (!alive(s).length) return; }
    }
    // Same sum as totalDps, split by who dealt it for the damage meter.
    const parts = {}; let tot = 0;
    for (const id of s.party) { const d = memberDps(s, id, now); if (d > 0) { parts[id] = (parts[id] || 0) + d; tot += d; } }
    const skd = minionHitDps(s, now); if (skd > 0) { parts.skel = skd; tot += skd; }
    if (tot > 0) for (const k in parts) parts[k] /= tot;
    damageFoe(s, tot * dt, now, rng, events, tot > 0 ? parts : null);
  }

  // The Nexus Guardian: a soft, in-world brake on click bots (John, 2026-11-23).
  // The Nexus answers a tireless rhythm. When strikes come too fast for too long, or with machine-even spacing,
  // a meter fills over a few seconds (the back wall cracks). Full: the Nexus Guardian breaks through and takes the
  // stage, every blow (clicks and party alike) does 0 damage and the foe behind it waits. After NX_CALM seconds
  // of calm strikes it withdraws and play resumes where it was. Fast human tapping is uneven, so it does not trip it.
  const NX_WIN = 5000, NX_MIN = 20, NX_RATE = 16, NX_REG_RATE = 8, NX_CV = 0.04, NX_BUILD = 4, NX_FADE = 2, NX_CALM = 3, NX_LEAVE = 2.5;
  function nxState(s) { if (!s.nx || typeof s.nx !== 'object') s.nx = { m: 0, ph: 0, at: 0, last: 0, t: [] }; if (!Array.isArray(s.nx.t)) s.nx.t = []; return s.nx; }
  // Pure check on a list of click times (ms): { n, rate, cv, bot }.
  function nxRead(t, now, win) {
    win = win || NX_WIN;
    const w = t.filter(x => x > now - win && x <= now), n = w.length;
    const rate = n / (win / 1000);
    if (n < NX_MIN * win / NX_WIN) return { n, rate, cv: 1, bot: false };
    const iv = []; for (let i = 1; i < n; i++) { const d = w[i] - w[i - 1]; if (d < 1000) iv.push(d); }
    const m = iv.reduce((a, x) => a + x, 0) / (iv.length || 1), sd = Math.sqrt(iv.reduce((a, x) => a + (x - m) * (x - m), 0) / (iv.length || 1));
    const cv = m > 0 ? sd / m : 0;
    return { n, rate, cv, bot: rate >= NX_RATE || (rate >= NX_REG_RATE && cv < NX_CV) };
  }
  function nxClick(s, now) {
    const x = nxState(s), lt = x.t[x.t.length - 1];
    if (s.wb && s.wb.until > now && lt && now - lt < 1000) { const iv = s.wb.iv || (s.wb.iv = []); if (iv.length < 3000) iv.push(Math.round(now - lt)); }
    x.t.push(now); if (x.t.length > 120) x.t.splice(0, x.t.length - 120); }
  const nexusOn = s => !!(s.nx && s.nx.ph === 1);
  function nxTick(s, dt, now, events) {
    // once the Guardian is out, judge only the last two seconds so it leaves soon after the rhythm calms
    const x = nxState(s), r = nxRead(x.t, now, x.ph === 1 ? 2000 : NX_WIN);
    if (r.bot) x.last = now;
    if (x.ph === 0) {
      x.m = Math.max(0, Math.min(1, x.m + (r.bot ? dt / NX_BUILD : -dt / NX_FADE)));
      if (x.m >= 1) { x.ph = 1; x.at = now; s.stats.nexus = (s.stats.nexus || 0) + 1; events && events.push({ type: 'nexus' }); }
    } else if (x.ph === 1) {
      if (now - x.last >= NX_CALM * 1000) { x.ph = 2; x.at = now; events && events.push({ type: 'nexusleave' }); }
    } else if (x.ph === 2) {
      x.m = Math.max(0, 1 - (now - x.at) / (NX_LEAVE * 1000));
      if (now - x.at >= NX_LEAVE * 1000) { x.ph = 0; x.m = 0; x.t = x.t.filter(v => v > now - 1000); }
    }
  }

  // Ember Strain (John, 30 Nov 2026): tap fatigue against auto-clickers. Every tap adds 1 strain and strain burns off
  // at ES_RATE a second, all the time (offline too). Under ES_FREE nothing changes. Past it, each tap's strength fades
  // in a straight line to ES_FLOOR at ES_FREE + ES_SPAN, and resting lets the strain burn back down. Hand tapping never
  // gets near it (the heaviest human tapped about 15.8K times over the weekend; at 6 taps a second it takes over 4
  // minutes without a pause to reach ES_FREE). A clicker left running settles at about ES_RATE full-strength taps a
  // second whatever speed it runs at. Only taps: party damage, abilities and auto strikes are untouched.
  const ES_RATE = 2.5, ES_FREE = 1000, ES_SPAN = 1000, ES_FLOOR = 0.1;
  // Strain now (burned down to `now`), without changing the save.
  function esStrain(s, now) { const e = s.es; if (!e || !(e.v > 0)) return 0; return Math.max(0, e.v - ES_RATE * Math.max(0, (now || Date.now()) - (e.t || 0)) / 1000); }
  // Tap strength 0.1..1 for a given strain.
  function esMul(v) { return v <= ES_FREE ? 1 : Math.max(ES_FLOOR, 1 - (1 - ES_FLOOR) * (v - ES_FREE) / ES_SPAN); }
  // What the ember meter shows: 1 = fully rested, 0 = strength at the floor. Fades over the whole range so it dims
  // before strength drops; strength itself falls only in the lower half.
  function esGlow(s, now) { return Math.max(0, 1 - esStrain(s, now) / (ES_FREE + ES_SPAN)); }
  function esTap(s, now) {
    now = now || Date.now();
    const v = Math.min(ES_FREE + ES_SPAN + 200, esStrain(s, now) + 1);
    s.es = { v, t: now };
    const m = esMul(v); if (m < 1) s.stats.strained = (s.stats.strained || 0) + 1;
    return m;
  }

  function strike(s, now, rng, events, auto) {
    if (visiting(s)) return 0;
    if (!auto) nxClick(s, now || Date.now());
    const em = auto ? 1 : esTap(s, now);
    if (resting(s, now)) return 0;
    if ((s.foeGap || 0) > (now || Date.now())) return 0;
    if (nexusOn(s)) { if (!auto) s.stats.clicks++; events && events.push({ type: 'hit', dmg: 0, crit: false, auto, nexus: true }); return { dmg: 0, crit: false }; }
    if (!s.foe) s.foe = makeFoe(s, rng);
    if (s.foe.lock) { // taps help the Rogue work the lock
      if (auto) return 0; s.stats.clicks++;
      if (lockRogue(s) && !s.down[lockRogue(s)]) lockPick(s, LOCK_TAP * em, now || Date.now(), rng, events);
      events && events.push({ type: 'hit', dmg: 0, crit: false, auto, lock: true }); return { dmg: 0, crit: false };
    }
    if (s.foe.wounded) {
      const crit = (rng || Math.random)() < critChance(s), h = s.foe.max * AID_TAP * (crit ? 2 : 1) * em;
      if (!auto) s.stats.clicks++; else return 0;
      s.foe.hp = Math.min(s.foe.max, s.foe.hp + h); events && events.push({ type: 'bandage', amt: h, crit });
      mercyAided(s, now || Date.now(), events); return { dmg: 0, crit };
    }
    let dmg = clickDamage(s, now) * em;
    const crit = (rng || Math.random)() < critChance(s);
    if (crit) { dmg *= 5; s.stats.crits++; qEv(s, 'crit'); }
    if (!auto) { s.stats.clicks++; qEv(s, 'click', { boss: !!s.foe.boss }); }
    events && events.push({ type: 'hit', dmg, crit, auto, em });
    if (s.foe && s.foe.shield > 0 && !auto) { s.foe.shield = Math.max(0, s.foe.shield - SHIELD_TAP * (crit ? 2 : 1) * em); if (s.foe.shield <= 0) { s.stats.shields = (s.stats.shields || 0) + 1; qEv(s, 'shield'); events && events.push({ type: 'shieldbreak', tap: true }); } }
    const sc0 = s.wb ? s.wb.score : 0;
    damageFoe(s, dmg, now, rng, events, auto ? 'auto' : 'tap');
    if (s.wb && !auto) s.wb.ck = (s.wb.ck || 0) + s.wb.score - sc0;
    return { dmg, crit };
  }

  // start: a floor from headStarts (paid from the Kindling held plus what this Rekindle earns); anything else is floor 1.
  // path: the id of a Rekindle path for the new run; anything else is no path. This Rekindle's Embers use the old one.
  function rekindle(s, start, path) {
    const e = embersFor(s);
    if (e <= 0 || !canUse(s, 'rekindle')) return 0;
    const at = start > 1 && headStarts(s).includes(start) && headKindling(s) >= headCost(start) ? start : 1;
    s.kindling = headKindling(s) - headCost(at);
    s.embers += e; s.emberSpend = (s.emberSpend || 0) + e; s.stats.rekindles++; qEv(s, 'rekindle'); s.path = pathById(path) ? path : '';
    s.gold = 0; s.floor = at; s.room = null; s.foeIdx = 0; s.maxFloor = at; s.headAt = at; s.foe = null; s.lantern = 0; s.campReturn = 0; s.campUntil = 0;
    // v168 fix (Chipplin, 7 Dec 2026): unpaid wages are forgiven. Rekindle cuts wages to floor-1 levels (hundreds of
    // times lower) and empties the purse, so even a few minutes of deep-floor debt counted as hours unpaid and every
    // hire walked off at once.
    s.owed = 0; forgeOf(s).g = 0;
    for (const id of s.unlocked) s.levels[id] = 1;
    if (s.hero) s.levels.you = 1;
    s.hp = {}; s.down = {}; s.abil = {}; s.minions = []; s.autoAdvance = true; s.retryAt = 0;
    for (const id of s.party) if (id) s.hp[id] = maxHpOf(s, id);
    return e;
  }

  // NP+ opens once the floor 150 guardian is beaten (the 'act1' story beat or a deeper floor).
  // From the day Acts Two to Four open (John, 30 Nov 2026), NP+ waits for the finale at STORY_END, beside the Eternal Crystal.
  function npReady(s, now) { return !!(s && s.hero) && npTier(s) < NP_MAX && ((now || Date.now()) >= ACT_TWO_AT ? storyDone(s) : ((s.story && s.story.seen && s.story.seen.act1) || (s.maxFloorEver || 1) > ACT_ONE_END)); }
  // "Rejoin the story" (John, 30 Nov 2026): an early NP+ run (npEarly) already beat floor 150 once, so once Act Two is open
  // it may jump straight to floor 151, one time, whenever its party is ready. Act One's story counts as seen.
  const canRejoin = (s, now) => npEarly(s) && !s.npSkip && actTwoOpen(now) && (s.maxFloor || 1) <= ACT_ONE_END;
  function rejoinStory(s, now) {
    if (!canRejoin(s, now)) return false;
    s.npSkip = now || Date.now();
    s.maxFloor = ACT_ONE_END + 1; s.maxFloorEver = Math.max(s.maxFloorEver || 1, ACT_ONE_END + 1);
    s.story = s.story || { seen: {}, queue: [] }; const end = STORY.findIndex(b => b.id === 'act1');
    STORY.slice(0, end + 1).forEach(b => { s.story.seen[b.id] = s.story.seen[b.id] || s.npSkip; }); s.story.queue = [];
    gotoFloor(s, ACT_ONE_END + 1);
    return true;
  }
  // What a new playthrough keeps: the hero (name, class, alliance), Sigil buys (Bag of Holding, campfire spots, pass,
  // subscription, tonics and draughts), journal lore, feats, Rift tokens, boss and Gilded shards, settings, lifetime stats and account flags, and Mythic gear (npMythics).
  // Everything else (gold, Dust, floors, levels, XP, stat points, skills, Kindling, other gear, Embers, relics, companions,
  // hires, story) starts fresh.
  const NP_KEEP = ['hero', 'heroRar', 'ladV', 'mode', 'lore', 'feats', 'settings', 'stats', 'boh', 'rosterUps', 'autoeat', 'pass', 'passTrial', 'passTrialGiven', 'sub', 'keeper', 'created', 'econ', 'wd', 'ref', 'npLog',
    'tonic', 'fx', 'items', 'tut', 'seenNotes', 'notesShown', 'war', 'warLive', 'warWin', 'mercy', 'mercyAt', 'surge', 'surgeAt', 'sigPend', 'sigDay', 'wbTok', 'wbLoot', 'shards', 'sentInv', 'curios', 'reno', 'hold', 'pip', 'emberSpend', 'emberSpent', 'xmas', 'gulpLoot', 'srvAt', 'srvPt', 'awayQ', 'awayLoad', 'pets', 'forge', 'fest', 'ttl', 'fish', 'hw', 'siege', 's1Gift', 'rw', 'sea', 'delve'];
  // v187 (Kyvia, 28 Dec 2026; John picked "Keep both"): Mythics go along into a New Playthrough, since a set takes over a
  // year of weekends. They keep upgrades and enchantments, but drop to the item level of floor 1 in the new tier: the
  // Armorer tempers them back up as the run gets deeper. A Hardcore Lost Pack is not part of the bag, so it stays lost.
  const npMythics = s => (s.bag || []).filter(it => it && it.rar === 'mythic' && it.wb != null && WB_SETS[it.wb]).map(it => Object.assign({}, it, { lk: 1 }));
  // Applies the reset in place once the server has granted tier `tier` at time `at`. Returns false if not allowed.
  // force: the server says this account is already on `tier` (another device started it), so reset to it anyway.
  function startNP(s, tier, at, force) {
    tier = Math.min(NP_MAX, tier | 0);
    if (force ? !(s && s.hero) || tier <= npTier(s) : !npReady(s) || tier !== npTier(s) + 1) return false;
    const keep = {}; for (const k of NP_KEEP) if (s[k] !== undefined) keep[k] = s[k];
    // v143 (John, 27 Nov 2026): a Hardcore hero has its own NP+ tier (GET /np?hc=1). The run's death and lost-gear counts
    // stay (the server refuses a Hardcore save whose counts go down); carried gear and the Lost Pack belong to the old
    // tier and go with it.
    const ring = canUse(s, 'ring'), myth = npMythics(s), ups = raiseHalf(s);
    const hc = s.hc ? Object.assign(hcNorm(s.hc), { carry: {}, pack: null, dyingLoad: null }) : null;
    for (const k of Object.keys(s)) delete s[k];
    Object.assign(s, newState(), keep); s.relUp = ups;
    s.np = tier; s.npAt = at || Date.now();
    if (s.hw) s.hw = { r: s.hw.r || {} }; // building ranks stay; guards, damage and the raid clock start over
    s.npLog = (keep.npLog || []).concat([{ t: tier, at: s.npAt }]);
    s.stats = Object.assign(newState().stats, keep.stats || {}); s.stats.np = (s.stats.np || 0) + 1;
    s.story = { seen: {}, queue: [] };
    s.hxp = 0; s.attr = {};
    s.grand = ring ? { ring: 1 } : {}; // the Ember Ring stays open (v185): nothing in it comes from dungeon power
    s.mode = 'multi'; registerHero(s);
    s.levels.you = 1; s.party[0] = 'you'; if (!s.unlocked.includes('you')) s.unlocked.unshift('you');
    npcMigrate(s); registerHero(s);
    s.hp.you = maxHpOf(s, 'you');
    for (const it of myth) { it.ilvl = npIlvl(s, 1); it.t = tier; s.bag.push(it); }
    enchDirty();
    if (hc) { s.hc = hc; s.autoAdvance = true; }
    return true;
  }

  // Story: returns the next beat to show (and applies it), or null.
  // The alliance whose chapters and ending a hero sees (John, 30 Nov 2026: the ending follows the faction you play).
  const storySide = s => (s && s.hero && SIDES[s.hero.side] ? s.hero.side : 'unsworn');
  // The ending this hero reached ({ side, name } or null).
  function endingOf(s) { const b = STORY.find(x => x.fin && s.story && s.story.seen[x.id]); return b ? { side: b.side, name: b.fin, title: b.title } : null; }
  function nextStory(s) {
    if (s.pendingJoin) return null; // the story waits while a recruit stands at a full campfire
    for (const b of STORY) {
      if (s.story.seen[b.id]) continue;
      if (b.side && b.side !== storySide(s)) continue; // another alliance's chapter
      if (!b.when(s)) return null; // beats play in order
      s.story.seen[b.id] = Date.now();
      if (b.join && LEGENDS.includes(b.join)) npcLegendArrives(s, b.join);
      else if (b.join && !s.unlocked.includes(b.join) && !(s.gone && s.gone[b.join])) { if (companions(s).length >= rosterCap(s)) s.pendingJoin = b.join; else recruit(s, b.join); }
      for (const id of STORY_LORE[b.id] || []) if (!s.lore[id]) s.lore[id] = Date.now();
      if (b.id === 'end') s.lore.g7 = Date.now();
      return b;
    }
    return null;
  }
  function currentGoal(s) {
    let g = STORY[0].goal;
    for (const b of STORY) if (s.story.seen[b.id]) g = b.goal;
    return g;
  }
  function chapterOf(s) { let c = 1; for (const b of STORY) if (s.story.seen[b.id]) c = b.ch; return c; }

  // ---------- Titles (John, 25 Dec 2026: "a codex of titles that players can equip on their character... Maybe 100
  // titles, then 10 hidden ones", "small bonuses depending on what they are") ----------
  // One title is worn at a time and only that one gives its bonus. s.ttl = { got: { id: when }, on: worn id }, kept
  // through Rekindle and NP+ (NP_KEEP); Hardcore has its own (its own save). Bonus size = TITLE_FX[kind].v[tier - 1].
  // Ids are saved and sent to the server ('a.' + id): never rename or reuse one. No story spoilers in names or text.
  const TITLE_FX = {
    pdps: { v: [0.01, 0.02, 0.03, 0.05], n: 'party damage' }, php: { v: [0.02, 0.03, 0.05, 0.08], n: 'party health' }, pheal: { v: [0.02, 0.03, 0.05, 0.08], n: 'party healing' },
    boss: { v: [0.02, 0.03, 0.05, 0.08], n: 'damage to guardians' }, crit: { v: [0.005, 0.01, 0.015, 0.02], n: 'critical chance' }, tap: { v: [0.04, 0.08, 0.12, 0.2], n: 'strike damage' },
    lamp: { v: [0.5, 1, 1.5, 2.5], u: 's', n: 'lantern time on guardians' }, gold: { v: [0.02, 0.03, 0.04, 0.06], n: 'gold' }, away: { v: [0.03, 0.05, 0.08, 0.12], n: 'gold while away' },
    xp: { v: [0.02, 0.03, 0.05, 0.08], n: 'hero XP' }, loot: { v: [0.02, 0.03, 0.05, 0.08], n: 'gear finds' },
  };
  const TITLE_TIER = ['Bronze', 'Silver', 'Gold', 'Lantern'];
  const TITLE_CATS = [['deep', 'The descent'], ['fight', 'Fighting'], ['guard', 'Guardians and elites'], ['beast', 'Creatures'], ['crew', 'Companions'], ['hero', 'Your hero'], ['craft', 'Crafting'], ['purse', 'Gold and treasure'], ['ember', 'Embers and new starts'], ['tale', 'Story, home and events']];
  const offWins = (s, k) => ((s.fish && Array.isArray(s.fish.medal) && s.fish.medal) || []).slice(0, k).reduce((a, n) => a + (n | 0), 0);
  const cupWins = (s, k) => ((s.fish && Array.isArray(s.fish.won) && s.fish.won) || []).slice(0, k).reduce((a, n) => a + (n | 0), 0);
  const TITLES = (() => {
    const st = k => s => (s.stats && s.stats[k]) || 0, len = o => Object.keys(o || {}).length, floor = s => s.maxFloorEver || 1, seen = id => s => (s.story && s.story.seen && s.story.seen[id] ? 1 : 0);
    const embersAll = s => (s.emberSpend || 0) + (s.emberSpent || 0), beasts = s => len(s.bx), forge = s => s.forge || {};
    const web = s => { let n = 0; for (const id in s.skills || {}) if (WEB[id] && s.skills[id] > 0) n += WEB[id].cost || 0; return n; };
    const comp = s => { let m = 0; for (const id in s.levels || {}) if (id !== 'you' && s.levels[id] > m) m = s.levels[id]; return m; };
    const rar = n => s => (['rare', 'epic', 'legendary'].indexOf(s.heroRar) >= n ? 1 : 0);
    // [id, name, tier, bonus kind, how to earn it, progress so far, goal]
    const T = {
      deep: [
        ['d10', 'Stairfinder', 1, 'lamp', 'Reach floor 10', floor, 10], ['d25', 'Cellar-Born', 1, 'php', 'Reach floor 25', floor, 25],
        ['d50', 'Firewalker', 1, 'pdps', 'Reach floor 50', floor, 50], ['d75', 'Deep Diver', 2, 'lamp', 'Reach floor 75', floor, 75],
        ['d100', 'Hundred-Stair', 2, 'pdps', 'Reach floor 100', floor, 100], ['d150', 'Sealbreaker', 2, 'boss', 'Reach floor 150', floor, 150],
        ['d200', 'Mapmaker of the Deep', 3, 'php', 'Reach floor 200', floor, 200], ['d250', 'Far from Daylight', 3, 'lamp', 'Reach floor 250', floor, 250],
        ['d300', 'Abysswalker', 3, 'pdps', 'Reach floor 300', floor, 300], ['d400', 'Bottom of the World', 4, 'boss', 'Reach floor 400', floor, 400],
      ],
      fight: [
        ['k1', 'Monster Hunter', 1, 'pdps', 'Defeat 1,000 foes', st('kills'), 1000], ['k2', 'Reaper of the Stair', 1, 'crit', 'Defeat 10,000 foes', st('kills'), 1e4],
        ['k3', 'the Relentless', 2, 'pdps', 'Defeat 50,000 foes', st('kills'), 5e4], ['k4', 'Endbringer', 3, 'pdps', 'Defeat 250,000 foes', st('kills'), 25e4],
        ['k5', 'Terror of the Long Dark', 4, 'pdps', 'Defeat 1,000,000 foes', st('kills'), 1e6], ['c1', 'Heavy Hand', 1, 'tap', 'Strike 2,500 times', st('clicks'), 2500],
        ['c2', 'Stormfist', 3, 'tap', 'Strike 25,000 times', st('clicks'), 25e3], ['cr1', 'Keen Eye', 1, 'crit', 'Land 250 critical strikes', st('crits'), 250],
        ['cr2', 'Deadeye', 3, 'crit', 'Land 5,000 critical strikes', st('crits'), 5000], ['sh', 'Shieldbreaker', 2, 'tap', 'Break 50 monster shields', st('shields'), 50],
      ],
      guard: [
        ['b1', 'Keybreaker', 1, 'boss', 'Defeat 25 guardians', st('bossKills'), 25], ['b2', 'Gatecrasher', 2, 'boss', 'Defeat 150 guardians', st('bossKills'), 150],
        ['b3', 'Dread of Guardians', 3, 'boss', 'Defeat 1,000 guardians', st('bossKills'), 1000], ['b4', 'Crownsplitter', 4, 'boss', 'Defeat 5,000 guardians', st('bossKills'), 5000],
        ['e1', 'Bannerbreaker', 1, 'php', 'Defeat 25 alliance elites', st('elites'), 25], ['e2', 'Ruin of Warbands', 2, 'php', 'Defeat 250 alliance elites', st('elites'), 250],
        ['w1', 'the Challenger', 2, 'pdps', 'Defeat a Warlord', st('warlords'), 1], ['w2', 'Warlord\u2019s Equal', 3, 'boss', 'Defeat 25 Warlords', st('warlords'), 25],
        ['pk', 'the Outnumbered', 2, 'php', 'Defeat 100 monster packs', st('packs'), 100], ['solo', 'Lone Flame', 3, 'pdps', 'Defeat the floor 150 guardian with only your own hero in the party', st('soloLamp'), 1],
      ],
      beast: [
        ['bx1', 'the Curious', 1, 'xp', 'Meet 25 different creatures', beasts, 25], ['bx2', 'Field Naturalist', 2, 'xp', 'Meet 100 different creatures', beasts, 100],
        ['bx3', 'Keeper of the Bestiary', 3, 'xp', 'Meet 200 different creatures', beasts, 200], ['bk', 'the Specialist', 2, 'crit', 'Max out Bestiary mastery on one kind of foe', s => { let m = 0; for (const k in s.bk || {}) m = Math.max(m, beastTier(s, k)); return m; }, BEAST_MAX],
        ['gb1', 'Goblin Chaser', 1, 'gold', 'Defeat 5 Loot Goblins', st('goblins'), 5], ['gb2', 'Goblin\u2019s Nightmare', 3, 'gold', 'Defeat 75 Loot Goblins', st('goblins'), 75],
        ['gh', 'Ghostlight', 1, 'lamp', 'Catch 10 Ghost Lanterns', st('ghosts'), 10], ['eel', 'Eel Wrangler', 1, 'loot', 'Defeat 50 eels', st('eels'), 50],
        ['sp', 'the Unshaken', 2, 'php', 'Face 500 special attacks', st('specials'), 500], ['sf', 'the Sure-Footed', 2, 'tap', 'Have your formation shuffled 50 times', st('shuffles'), 50],
      ],
      crew: [
        ['cm', 'Captain of the Company', 2, 'php', 'Meet all ten story companions', s => metComps(s).length, LORE_COUNT],
        ['gst', 'Never Alone', 1, 'php', 'Recruit another player\u2019s hero', s => (s.guests || []).length, 1], ['rv1', 'Hymnsinger', 1, 'pheal', 'Lift 25 fallen allies with the Lantern Hymn', st('revives'), 25],
        ['rv2', 'Raiser of the Fallen', 3, 'pheal', 'Lift 500 fallen allies with the Lantern Hymn', st('revives'), 500], ['rs', 'Friend of the Medics', 1, 'pheal', 'Finish 10 Mercy Corps rescues', st('rescues'), 10],
        ['aid', 'Field Medic', 2, 'pheal', 'Heal 25 wounded companions', st('aided'), 25], ['ex1', 'Trailblazer', 1, 'loot', 'Win 10 Expeditions', st('expWon'), 10],
        ['ex2', 'Master of Expeditions', 3, 'loot', 'Win 100 Expeditions', st('expWon'), 100], ['tr', 'Drill Captain', 2, 'xp', 'Train a companion to power level 500', comp, 500],
        ['lg', 'Gatherer of Legends', 3, 'pdps', 'Find 3 unique Legendary companions', s => len(s.uq && s.uq.got), 3],
      ],
      hero: [
        ['h10', 'the Promising', 1, 'xp', 'Reach hero level 10', s => (s.hero ? heroLv(s) : 0), 10], ['h25', 'the Proven', 2, 'xp', 'Reach hero level 25', s => (s.hero ? heroLv(s) : 0), 25],
        ['h50', 'the Renowned', 3, 'xp', 'Reach hero level 50', s => (s.hero ? heroLv(s) : 0), 50], ['p1', 'Well Drilled', 1, 'pdps', 'Train your hero to power level 100', s => (s.levels && s.levels.you) || 0, 100],
        ['p2', 'the Colossus', 3, 'pdps', 'Train your hero to power level 1,000', s => (s.levels && s.levels.you) || 0, 1000], ['as1', 'the Ascended', 2, 'php', 'Ascend your hero to Epic', rar(1), 1],
        ['as2', 'Living Legend', 4, 'php', 'Ascend your hero to Legendary', rar(2), 1], ['wb1', 'Webwalker', 2, 'crit', 'Hold 48 Kindling worth of Skill Web nodes', web, 48],
        ['wb2', 'Weaver of Fates', 4, 'crit', 'Hold 200 Kindling worth of Skill Web nodes', web, 200], ['kit', 'Master of Arms', 3, 'boss', 'Wear +10 gear in every open slot on your hero', s => (maxedKit(s, 'you') ? 1 : 0), 1],
      ],
      craft: [
        ['f1', 'Apprentice Smith', 1, 'loot', 'Forge a piece of gear', s => forge(s).made || 0, 1], ['f2', 'Forgehand', 2, 'loot', 'Forge 10 pieces of gear', s => forge(s).made || 0, 10],
        ['f3', 'Master of the Anvil', 4, 'loot', 'Forge 50 pieces of gear', s => forge(s).made || 0, 50], ['rc1', 'Recipe Hunter', 1, 'loot', 'Know 8 forge recipes', s => len(forge(s).k), 8],
        ['rc2', 'Keeper of Patterns', 3, 'loot', 'Know 25 forge recipes', s => len(forge(s).k), 25], ['sc', 'Well Packed', 2, 'loot', 'Own 3 satchels', s => len(forge(s).own), 3],
        ['tm', 'the Temperer', 2, 'pdps', 'Temper 5 pieces of gear at the Armorer', st('tempers'), 5], ['sm', 'Friend of the Furnace', 1, 'gold', 'Smelt 100 pieces of gear', st('smelted'), 100],
        ['rf', 'Riftsmith', 3, 'crit', 'Raise 10 enchants to tier X with Rift-glass', st('riftInfused'), 10], ['cu', 'the Curator', 4, 'gold', 'Find every Curio', s => curioTitleN(s), 8],
      ],
      purse: [
        ['g1', 'Coin Counter', 1, 'gold', 'Earn 1 million gold in total', st('goldEarned'), 1e6], ['g2', 'Merchant Prince', 2, 'gold', 'Earn 1 billion gold in total', st('goldEarned'), 1e9],
        ['g3', 'Dragon\u2019s Envy', 3, 'gold', 'Earn 1 trillion gold in total', st('goldEarned'), 1e12], ['g4', 'Richer than the Crown', 4, 'away', 'Earn 1 quadrillion gold in total', st('goldEarned'), 1e15],
        ['ch1', 'Lid Lifter', 1, 'away', 'Open 50 treasure chests', st('chests'), 50], ['ch2', 'Treasure Hunter', 2, 'away', 'Open 500 treasure chests', st('chests'), 500],
        ['ch3', 'the Hoardfinder', 3, 'away', 'Open 3,000 treasure chests', st('chests'), 3000], ['lk', 'Lockpick', 2, 'loot', 'Open 25 locked chests', st('locks'), 25],
        ['mc', 'the Haggler', 1, 'gold', 'Buy from the wandering merchant 10 times', st('merchant'), 10], ['sg', 'Sigil Seeker', 2, 'gold', 'Find 50 Sigils in the deep', st('sigils'), 50],
      ],
      ember: [
        ['r1', 'the Rekindled', 1, 'pdps', 'Rekindle once', st('rekindles'), 1], ['r2', 'Ashwalker', 2, 'pdps', 'Rekindle 10 times', st('rekindles'), 10],
        ['r3', 'Phoenix', 3, 'pheal', 'Rekindle 50 times', st('rekindles'), 50], ['r4', 'the Unending', 4, 'pheal', 'Rekindle 150 times', st('rekindles'), 150],
        ['em1', 'Emberkin', 1, 'php', 'Earn 100 Embers in total', embersAll, 100], ['em2', 'Emberlord', 2, 'xp', 'Earn 1,000 Embers in total', embersAll, 1000],
        ['em3', 'Sun Beneath the Stone', 4, 'xp', 'Earn 10,000 Embers in total', embersAll, 1e4], ['np1', 'Twice-Born', 3, 'php', 'Start Riftfall 1', s => s.np || 0, 1],
        ['np5', 'Fivefold Flame', 4, 'pdps', 'Start Riftfall 5', s => s.np || 0, 5], ['cry', 'Crystal Climber', 4, 'lamp', 'Reach crystal depth 25', s => (s.crystal && s.crystal.best) || 0, 25],
      ],
      tale: [
        ['a1', 'Hero of Act One', 2, 'php', 'Finish Act One', seen('act1'), 1], ['a2', 'Hero of Act Two', 3, 'boss', 'Finish Act Two', seen('act2'), 1],
        ['a4', 'Last Light', 4, 'pdps', 'Finish the story', s => (storyDone(s) ? 1 : 0), 1], ['lo', 'the Loremaster', 3, 'xp', 'Find 75 journal entries', s => LORE.reduce((n, l) => n + (s.lore && s.lore[l.id] ? 1 : 0), 0), 75],
        ['wk', 'the Steadfast', 2, 'away', 'Finish all three weekly goals 4 times', st('weeks'), 4], ['bo', 'Bounty Hunter', 2, 'gold', 'Finish 50 bounties', st('bounties'), 50],
        ['wa', 'Worldbreaker', 3, 'boss', 'Fight 25 world boss assaults', st('wbAssaults'), 25], ['ht', 'Nestkeeper', 1, 'loot', 'Hatch 5 eggs', st('hatched'), 5],
        ['fc1', 'Cup Angler', 1, 'loot', 'Finish in the top three of Marlow\u2019s Cup', s => cupWins(s, 3), 1], ['fc2', 'Champion Angler', 3, 'loot', 'Win Marlow\u2019s Cup', s => cupWins(s, 1), 1],
        ['co1', 'Cook-Off Finalist', 1, 'loot', 'Finish in the top three of Hesper\u2019s Cook-Off', s => offWins(s, 3), 1], ['co2', 'Champion Cook', 3, 'loot', 'Win Hesper\u2019s Cook-Off', s => offWins(s, 1), 1],
        ['sig1', 'Signature Chef', 2, 'loot', 'Earn all three stars on a dish', signatures, 1], ['town1', 'Friend of the Table', 1, 'loot', 'Fill 50 town orders', st('townOrders'), 50],
        ['gk', 'Gatekeeper', 3, 'look', 'Defend in all six waves of one Siege of the Hold', s => (s.siege && s.siege.gk ? 1 : 0), 1],
        ['dv1', 'the Borrowed Blade', 1, 'xp', 'Finish 7 Daily Delves', st('delves'), 7], ['dv2', 'Eight Rooms Deep', 2, 'lamp', 'Clear all eight rooms of a Daily Delve 10 times', st('delveClears'), 10],
        ['dv3', 'Best of the Day', 3, 'crit', 'Finish a Daily Delve first on the board', s => (delveOf(s).won || [0])[0], 1],
        ['pl', 'Friend to All Beasts', 3, 'crit', 'Grow 15 different pets', s => petCollCount(s), 15], ['ho', 'Pride of the Hold', 3, 'away', 'Finish 5 Hold works', s => HOLD_BUILD.filter(x => s.hold && s.hold[x.id]).length + RENOS.concat(DECOS).filter(x => s.reno && s.reno[x.id]).length, 5],
      ],
      // Hidden: the codex shows only "???" until one is earned. tw = one-off moments noted by titleKill and the clock.
      hidden: [
        ['x1', 'Friend of the Floor', 1, 'php', 'Your party fell 100 times and got up every time', st('wipes'), 100], ['x2', 'of the Small Hours', 1, 'away', 'Played between 3 and 4 in the morning', st('twNight'), 1],
        ['x3', 'Last Drop of Oil', 3, 'lamp', 'Beat a guardian past floor 25 with less than a second of lantern light left', st('twOil'), 1], ['x4', 'the Bare-Knuckled', 3, 'tap', 'Beat a guardian past floor 25 while your hero wore no gear at all', st('twBare'), 1],
        ['x5', 'One-Trick Company', 2, 'crit', 'Filled all five seats with the same class', s => { const p = (s.party || []).filter(Boolean).map(id => (memberById(id) || {}).cls); return p.length >= PARTY_SIZE && p.every(c => c && c === p[0]) ? 1 : 0; }, 1],
        ['x6', 'of Gentle Goodbyes', 1, 'pheal', 'Set 5 pets free', st('released'), 5], ['x7', 'Reader of Bad Maps', 2, 'loot', 'Lost 10 Expeditions', st('expLost'), 10],
        ['x8', 'First Light of the Year', 2, 'xp', 'Played on New Year\u2019s Day', st('twYear'), 1], ['x9', 'Last One Standing', 3, 'pdps', 'Beat a guardian past floor 25 with four of five party members down', st('twLast'), 1],
        ['x10', 'Walks Past Treasure', 2, 'gold', 'Left 25 locked chests shut', st('lockSkip'), 25],
      ],
    };
    const out = []; for (const c in T) for (const [id, name, t, k, desc, v, n] of T[c]) out.push({ id, name, c, t, k, desc, v, n, hidden: c === 'hidden' });
    return out;
  })();
  const TITLE_BY = {}; for (const t of TITLES) TITLE_BY[t.id] = t;
  const curioTitleN = s => CURIOS.filter(c => s.curios && s.curios[c.id]).length;
  const titleOn = s => { const w = s && s.ttl; return w && w.on && w.got && w.got[w.on] ? TITLE_BY[w.on] || null : null; };
  const titleAmt = t => (TITLE_FX[t.k] ? TITLE_FX[t.k].v[t.t - 1] : 0); // a 'look' title has no bonus
  // The worn title's bonus for stat k (0 for every other stat).
  function titleVal(s, k) { const t = titleOn(s); return t && t.k === k ? titleAmt(t) : 0; }
  const titleText = t => { const f = TITLE_FX[t.k], v = titleAmt(t); return !f ? 'Looks only' : '+' + (f.u === 's' ? v + 's ' : Math.round(v * 1000) / 10 + '% ') + f.n; };
  const titleProg = (s, t) => { let v = 0; try { v = t.v(s); } catch (e) {} return Math.max(0, Math.min(t.n, v || 0)); };
  // The story companions this hero has ever met: with you now, sent away, on the bench, or their story chapter was seen.
  // checkTitles notes them in s.ttl.met (kept through Rekindle and NP+), so letting one go never lowers the count
  // (Kyvia, Discord 30 Dec 2026).
  function metComps(s) {
    const met = (s.ttl && s.ttl.met) || {}, seen = (s.story && s.story.seen) || {}, bench = (s.hall && s.hall.bench) || [];
    return MEMBERS.slice(0, LORE_COUNT).map(m => m.id).filter(id => { const b = legendBeat(id);
      return met[id] || (s.unlocked || []).includes(id) || (s.gone && s.gone[id]) || bench.some(x => x.id === id) || (b && seen[b.id]); });
  }
  // Hands out every title whose goal is met. Old saves get theirs for what they already did, all on the first look.
  function checkTitles(s, now) {
    if (!s.hero) return [];
    const at = now || Date.now(), w = s.ttl = s.ttl && typeof s.ttl === 'object' ? s.ttl : {}, got = []; if (!w.got || typeof w.got !== 'object') w.got = {};
    w.met = w.met && typeof w.met === 'object' ? w.met : {}; for (const id of metComps(s)) w.met[id] = 1;
    const d = new Date(at); if (d.getHours() === 3) s.stats.twNight = 1; if (d.getMonth() === 0 && d.getDate() === 1) s.stats.twYear = 1;
    for (const t of TITLES) if (!w.got[t.id] && titleProg(s, t) >= t.n) { w.got[t.id] = at; got.push(t); }
    return got;
  }
  // Wear a title you have earned; '' takes it off.
  function wearTitle(s, id) { if (id && !(TITLE_BY[id] && s.ttl && s.ttl.got && s.ttl.got[id])) return false; s.ttl = s.ttl || { got: {} }; s.ttl.on = id || ''; return true; }
  // A guardian just fell on floor f: note the moments the hidden titles look for.
  function titleKill(s, f, left) {
    if (f <= 25 || !s.party.includes('you')) return;
    if (left >= 0 && left < 1) s.stats.twOil = 1;
    if (!Object.values((s.gear && s.gear.you) || {}).some(Boolean)) s.stats.twBare = 1;
    const p = s.party.filter(Boolean); if (p.length >= PARTY_SIZE && p.filter(id => !s.down[id]).length === 1) s.stats.twLast = 1;
  }

  // ---------- The Daily Delve (v211, John 1 Jan 2027) ----------
  // The run itself is delve.js, which knows nothing about this hero. Here is only what the save keeps:
  // s.delve = { d: day number, m: the moves so far, up: how many the server has, at: score, r: rooms, over, paid, last: [day, score,
  // rooms] of a finished run whose place isn't known yet, won: [firsts, seconds, thirds], best }.
  // Pay is a share of this hero's own slow dive income (as bounties), so it is worth the same to everyone.
  const DELVE_MIN = 2.5, DELVE_ALL = 10;
  const delveOf = s => s.delve && typeof s.delve === 'object' ? s.delve : {};
  const delvePay = (s, rooms) => { const m = Math.max(0, Math.min(8, rooms | 0)); return { gold: m ? Math.max(25 * m, Math.round(pipRate(s) * 60 * (m * DELVE_MIN + (m === 8 ? DELVE_ALL : 0)))) : 0, dust: Math.round((3 + (s.maxFloor || 1) * 0.3) * m * 3 / 8) }; };
  // A run has ended: pays it once. The next day's run can't be older than this one, so a clock turned back pays nothing.
  function delveEnd(s, day, rooms, score) {
    const v = s.delve; if (!v || v.d !== day || v.paid || v.paidDay >= day) return null;
    const p = delvePay(s, rooms); v.paid = 1; v.paidDay = day; v.over = 1; v.r = rooms; v.at = score; v.last = [day, score, rooms]; v.best = Math.max(v.best || 0, score);
    s.gold += p.gold; s.stats.goldEarned = (s.stats.goldEarned || 0) + p.gold; s.dust = (s.dust || 0) + p.dust; s.stats.delves = (s.stats.delves || 0) + 1; if (rooms === 8) s.stats.delveClears = (s.stats.delveClears || 0) + 1;
    return p;
  }
  // The final place of the last finished run, once the day is over. Counts the top three.
  function delvePlace(s, day, place) { const v = s.delve; if (!v || !Array.isArray(v.last) || v.last[0] !== day) return false; v.last = 0; v.won = Array.isArray(v.won) ? v.won : [0, 0, 0]; if (place >= 1 && place <= 3) v.won[place - 1]++; return true; }

  function checkFeats(s) {
    const got = [];
    for (const f of FEATS) if (!s.feats[f.id] && f.test(s)) { s.feats[f.id] = Date.now(); got.push(f); }
    return got;
  }

  // Away from the game the party earns a quarter of its active gold, for a limited time.
  // The base window is 8 hours; Night Watch (Kindling) extends it, up to 3 days at most.
  const OFFLINE_BASE = 8 * 3600, OFFLINE_MAX = 72 * 3600;
  const offlineWindow = s => Math.min(OFFLINE_MAX, OFFLINE_BASE + kup(s, 'watch') + (passOn(s) ? PASS_OFFLINE : 0));
  const offlineEarnPerSec = s => offlineGoldPerSec(s) * 0.5;
  // Auto-train: spend gold on the party members who have it switched on, cheapest level first. v154: party only (a
  // companion resting at camp keeps its switch and starts again when it rejoins the party).
  function autoTrain(s) {
    if (!passOn(s)) return 0;
    const on = Object.keys(s.autoTrain || {}).filter(id => s.autoTrain[id] && s.unlocked.includes(id) && !isGuest(s, id) && s.party.includes(id));
    let n = 0;
    while (on.length && n < 200) {
      let best = null, bc = Infinity;
      for (const id of on) { const c = trainCost(s, id, 1); if (c < bc) { bc = c; best = id; } }
      if (!best || bc > s.gold) break;
      if (!train(s, best, 1)) { on.splice(on.indexOf(best), 1); continue; } n++;
    }
    return n;
  }
  // Away income (John, 26 Nov 2026, after Kyvia saw 788M/h in camp vs 6.24B/h in the deep): it used the fight as it
  // stood (minions on the field, a Fury or mage spell ever cast counted as always on, the foe's marks, downed heroes),
  // so closing the game in the deep paid up to 8x more than in camp. Now it uses the party's steady damage everywhere,
  // with a fair average for timed abilities: a Necromancer's skeletons and a Mage's spell count for the share of the
  // time they are up (duration / cooldown).
  function abilityUptime(s, id) {
    const cd = abCd(s, id), dur = abDur(s, id);
    return cd > 0 ? Math.min(1, dur / cd) : 0;
  }
  function steadyPartyDps(s) {
    let d = 0;
    for (const id of s.party) {
      if (!id || !lvl(s, id)) continue;
      const m = memberById(id); if (!m) continue;
      let x = steadyDps(s, id);
      const sb = setBonus(s, id), me = id === 'you', up = abilityUptime(s, id);
      if (m.cls === 'mage') x *= 1 + (stormK(s, id) - 1) * up + powVal(s, id, 'ember') * (1 - up);
      if (m.cls === 'necro') {
        x *= 1 + powVal(s, id, 'lead') * boneN(s, id) * up;
        const each = CLASSES.necro.dps * scale(s, id) * partyMult(s) * gearMult(s, id, 'dps') * 0.6 * (sb >= 2 ? 1.3 : 1) * (me ? 1 + sk(s, 'power') : 1) * (1 + powVal(s, id, 'pow'));
        x += each * boneN(s, id) * up;
      }
      d += x;
    }
    if (songVal(s, 'pdps')) { const v = songVal(s, 'pdps'); const id = singerOf(s); d *= 1 + ((1 + v * swellK(s, id)) / (1 + v) - 1) * abilityUptime(s, id); }
    return d;
  }
  const AWAY_KPS = 1;
  // What the party earned away, each stretch at the pace of the meal it had then.
  function awayGold(s, away, sec, now) {
    now = now || Date.now(); const l = awayMeals(s, away, sec, now), keep = s.fish && s.fish.meal, rate = {}; let g = 0;
    try { for (const [id, n] of l) { if (!(id in rate)) { if (s.fish) s.fish.meal = id ? { id, until: Date.now() + FISH_MEAL_MS } : null; rate[id] = offlineEarnPerSec(s); } g += rate[id] * n; } }
    finally { if (s.fish) s.fish.meal = keep; }
    return g;
  }
  function offlineGoldPerSec(s) {
    const d = steadyPartyDps(s);
    if (d <= 0) return 0;
    let f = Math.max(1, s.maxFloor - 1);
    if (isBossFloor(f)) f = Math.max(1, f - 1);
    // Real fights run about 0.5-0.7 kills a second at the deepest floors (walking, bosses, chests), so away and steady
    // income assume at most 1 a second: away can never pay more than playing (27 Nov 2026: 4 a second paid ~2x play).
    const killsPerSec = Math.min(AWAY_KPS, d / (foeHp(f, false) * npFoeHp(s, f)));
    return killsPerSec * foeGold(lootF(f), false) * goldMult(s) * npGold(s) * 0.5 * (1 + relicVal(s, 'bell')) * (1 + titleVal(s, 'away'));
  }

  function migrate(o) {
    const s = newState();
    if (!o || typeof o !== 'object') return s;
    if ((o.v || 1) < 2) {
      // v1 saves: keep long-term progress, start the new party story fresh.
      s.embers = o.embers || 0; s.relics = o.relics || {}; s.feats = {};
      s.maxFloorEver = 1; s.settings = Object.assign(s.settings, o.settings || {});
      s.stats = Object.assign(s.stats, o.stats || {}); s.stats.playTime = (o.stats && o.stats.playTime) || 0;
      s.migratedFromV1 = true;
      return s;
    }
    Object.assign(s, o);
    s.stats = Object.assign(newState().stats, o.stats || {});
    // v161 Embers to spend (John, 2 Dec 2026): saves from before start with their current Embers to spend.
    if (!(o.emberSpend >= 0)) s.emberSpend = Math.max(0, Math.floor(o.embers || 0)); if (!(o.emberSpent >= 0)) s.emberSpent = 0;
    if ((o.econ || 1) < 2) { const L = (o.levels && o.levels.you) || 0; s.gold = regold(o.gold || 0, L); s.stats.goldEarned = regold(s.stats.goldEarned || 0, L); s.econ = 2; }
    s.settings = Object.assign(newState().settings, o.settings || {});
    s.story = Object.assign({ seen: {}, queue: [] }, o.story || {});
    s.party = ((o.shuf && o.shuf.orig) || o.party || []).concat([null, null, null, null, null]).slice(0, PARTY_SIZE); s.shuf = null;
    if (!o.formation) { registerHero(s); try { autoFormation(s); } catch (e) {} }
    s.formation = 1;
    s.foe = null; s.lantern = 0; s.minions = []; s.abil = {}; s.down = {};
    // Hardcore: closing the game while someone lies dying does not save them.
    if (o.hc) { s.hc = hcNorm(o.hc); const dy = Object.keys(o.down || {}).filter(id => id === 'you' || (o.party || []).includes(id)); if (dy.length) s.hc.dyingLoad = dy; }
    s.guests = o.guests || [];
    // Home zones (27 Nov 2026): kills from before count toward the original creature of each family.
    if (!o.bx) { s.bx = {}; for (const c of CREATURES) if (c.id === c.fam && (s.bk || {})['foe_' + c.fam]) s.bx[c.id] = s.bk['foe_' + c.fam]; }
    s.items = Object.assign({ draught: 1, oil: 0 }, o.items || {}); s.tonic = o.tonic || {}; s.campUntil = o.campUntil || 0; s.jobs = o.jobs || {};
    // Skill trees arrived after some players had already rekindled: 2 points for each past rekindle.
    s.kup = o.kup || {}; s.autoTrain = o.autoTrain || {}; s.skills = o.skills || {}; s.kindling = o.kindling != null ? o.kindling : 2 * ((o.stats && o.stats.rekindles) || 0);
    s.forge = forgeNorm(o.forge); s.bagUps = o.bagUps || 0; s.boh = !!o.boh; s.traits = o.traits || {}; s.goblin = o.goblin && o.goblin.item ? { item: normItem(o.goblin.item), floor: o.goblin.floor || 1, at: o.goblin.at || 0, hp: o.goblin.hp > 0 ? Math.min(1, +o.goblin.hp) : 1 } : null; s.unlocks = o.unlocks || {}; s.campReturn = o.campReturn || 0; s.dust = o.dust || 0; s.autoScrap = o.autoScrap && Array.isArray(o.autoScrap.r) ? { on: !!o.autoScrap.on, r: o.autoScrap.r.filter(x => typeof x === 'string'), up: !!o.autoScrap.up, pt: !!o.autoScrap.pt, hs: !!o.autoScrap.hs } : { on: false, r: ['common'], up: false };
    if (s.hero) s.mode = 'multi'; // every game is multiplayer now; story companions stay at camp
    s.bag = (o.bag || []).map(normItem); s.gear = o.gear || {};
    const OLD = { weapon: 'main', armor: 'chest', trinket: 'neck' };
    for (const id in s.gear) for (const k in OLD) if (s.gear[id][k]) { s.gear[id][OLD[k]] = s.gear[id][k]; delete s.gear[id][k]; } s.lore = Object.assign({ hold: 1 }, o.lore || {});
    registerHero(s);
    s.np = Math.max(0, Math.min(NP_MAX, o.np | 0)); s.npAt = o.npAt || 0; s.npLog = Array.isArray(o.npLog) ? o.npLog : [];
    s.pace = o.pace || 0; s.grand = o.grand || {}; s.mast = o.mast || {}; s.mastE = o.mastE || {}; s.gone = o.gone || {}; s.rosterUps = o.rosterUps || 0;
    paceMigrate(s); trialMigrate(s);
    npcMigrate(s); registerHero(s);
    // v166 ladder: Epic hires now train at 11.5x the gold per level for far more power; rebase their power level once so
    // the gold already spent buys the same share of the new curve (they come out ~4x stronger, never weaker).
    if (!(o.ladV >= 1)) {
      for (const id in s.hires || {}) if (s.hires[id].rar === 'epic' && s.levels[id] > 0) s.levels[id] = eqLv(s.levels[id], 1, npcRar('epic').cm);
      for (const b of (s.hall && s.hall.bench) || []) if (b.rar === 'epic' && b.lv > 0) b.lv = eqLv(b.lv, 1, npcRar('epic').cm);
    }
    s.ladV = 1; if (!HERO_T[s.heroRar]) s.heroRar = 'rare';
    // v174: old skill trees move onto the Skill Web (same picks, same cost; unlinked ones refunded).
    { const c = heroCls(s); s.webNote = o.webNote; if (c) { const r = webMigrate(s, c); if (r >= 0) s.webNote = { r, at: Date.now() }; } }
    for (const id of s.party) if (id && (s.hp[id] == null || s.hp[id] <= 0)) s.hp[id] = maxHpOf(s, id);
    return s;
  }

  // ---------- NP+ gold sinks (v125, John 25 Nov 2026: "ideas for players to spend gold on", all NP+ only) ----------
  // Every price is hours of the player's own income (the figure the Store prices from), so a sink bites the same at any
  // depth. Pip the Dicer's Lucky Crates and Curios, the Armorer's Reforge, Hold renovations and decorations, the
  // Enchanter's Dust Press, and Gulp the Hoard Mimic (global, server: infra/lambda/gulp.js and goblin.js), whose
  // Golden Loot Goblin drops the Gilded rings (WB_SETS[GG]). Curios owned, renovations and decorations survive NP+.
  const npPlus = s => npTier(s) >= 1;
  // Price income (hotfix, Kyvia on Discord 26 Nov 2026). First fix: prices moved with where you stood and who was in
  // the party, so parking a Gold Find party in camp made crates cheap. Second fix: a "best ever" sample caught short
  // spikes (a strong guest, a Gold Find gear swap, a buff) and priced a Casket at 554B against 788M/h away income.
  // Now: a slow running average (3 h time constant) of offline income sampled every 10 s while fighting in the dive,
  // per playthrough, locked once a UTC day after 30 min of samples. A quick swap barely moves it; parking a weak party
  // for hours to lower it costs those hours of income. Before 30 min of samples: the average so far, or (no samples
  // yet) the floor's income at the away kill cap (AWAY_KPS) with account-wide gold bonuses only (no gear or camp jobs).
  const pipDay = now => new Date(now || Date.now()).toISOString().slice(0, 10);
  const PIP_TAU = 3 * 3600e3, PIP_STEP = 10e3, PIP_GAP = 60e3, PIP_READY = 1800e3;
  function acctGoldPerSec(s) {
    const f0 = Math.max(1, (s.maxFloor || 1) - 1), f = isBossFloor(f0) ? Math.max(1, f0 - 1) : f0;
    return AWAY_KPS * foeGold(lootF(f), false) * goldBase(s) * npGold(s) / ((1 + gearGold(s)) * (1 + campBonus(s, 'gold'))) * 0.5 * (1 + relicVal(s, 'bell')) * (1 + titleVal(s, 'away'));
  }
  function pipOf(s) { const p = s.pip || (s.pip = { n: 0, spent: 0, opened: 0 }); if (p.pk || p.lk) { delete p.pk; delete p.lk; delete p.pkAt; } return p; }
  function samplePipIncome(s, now) {
    const p = pipOf(s), t = npTier(s), a = p.avg;
    if (a && a.k === 2 && a.t === t && now >= a.at && now - a.at < PIP_STEP) return;
    const v = offlineGoldPerSec(s) / (1 + pathVal(s, 'gold')); if (!(v >= 0) || !isFinite(v)) return;
    if (!a || a.k !== 2 || a.t !== t || !(a.v > 0)) { p.avg = { k: 2, t, v, at: now, n: 0 }; return; }
    const dt = Math.min(PIP_GAP, Math.max(0, now - a.at)), k = 1 - Math.exp(-dt / PIP_TAU);
    a.v += (v - a.v) * k; a.n += dt; a.at = now;
  }
  function pipRate(s) {
    const p = pipOf(s), t = npTier(s), d = pipDay(s.clock), a = p.avg;
    if (p.lock && p.lock.k === 2 && p.lock.d === d && p.lock.t === t) return p.lock.v;
    if (a && a.k === 2 && a.t === t && a.v > 0) { if (a.n >= PIP_READY) { p.lock = { k: 2, d, t, v: a.v }; pipKeep(p, d, t, a.v); } return a.v; }
    return acctGoldPerSec(s);
  }
  // Hold works (renovations, decorations, Act Two buildings) are kept through Rekindles and New Playthroughs, so they
  // are priced off the best daily income of the last week this playthrough, not today's (hotfix, John 2 Dec 2026:
  // "chip can keep it but lets patch it"). A Rekindle drops income to almost nothing, and the 3 h average and the
  // next day's lock followed it down, so all 8 works could be bought for about a seventh of their price right after one.
  const PIP_BEST_DAYS = 7;
  // v159 hotfix (2 Dec 2026): the week's best counts across NP+ tiers too. Starting a new tier drops income to floor-1
  // levels, and with a per-tier history every Hold work cost about an hour of floor-1 gold right after an NP+ start.
  function pipKeep(p, d, t, v) {
    const d0 = pipDay(Date.parse(d) - (PIP_BEST_DAYS - 1) * 864e5);
    const keep = (p.best || []).filter(x => x && !(x.d === d && x.t === t) && x.d >= d0 && x.v > 0);
    keep.push({ d, t, v }); keep.sort((x, y) => x.d < y.d ? -1 : x.d > y.d ? 1 : 0);
    p.best = keep.slice(-PIP_BEST_DAYS * 2);
  }
  function holdRate(s) {
    const v = pipRate(s), p = pipOf(s), d0 = pipDay((s.clock || Date.now()) - (PIP_BEST_DAYS - 1) * 864e5);
    let b = v; for (const x of p.best || []) if (x && x.d >= d0 && x.v > b) b = x.v;
    return b;
  }
  // The Forge store (recipes, Miner's Satchel) uses the week's best of this NP+ tier only (v186, Kyvia 27 Dec 2026: a day
  // into NP+3 a Fine recipe still cost 170Qa of NP+2 gold). A Rekindle stays in its tier, so it still can't cut a price.
  function forgeRate(s) {
    const t = npTier(s), p = pipOf(s), d0 = pipDay((s.clock || Date.now()) - (PIP_BEST_DAYS - 1) * 864e5);
    let b = pipRate(s); for (const x of p.best || []) if (x && x.t === t && x.d >= d0 && x.v > b) b = x.v;
    return b;
  }
  const forgePriceH = (s, h) => Math.max(1, Math.round(Math.max(3600, forgeRate(s) * 3600) * h));
  const incomeHour = s => Math.max(3600, pipRate(s) * 3600);
  const priceH = (s, h) => Math.max(1, Math.round(incomeHour(s) * h));
  const holdPriceH = (s, h) => Math.max(1, Math.round(Math.max(3600, holdRate(s) * 3600) * h));
  const sinkFloor = s => Math.max(1, s.maxFloor || s.floor || 1);
  // Pip the Dicer: three crates of gear (never Common) and a chance at a Curio. Gold only, never Sigils.
  const CRATES = [
    { id: 'pouch', name: 'Cloth Pouch', h: 0.5, odds: [['fine', 0.6], ['rare', 0.3], ['epic', 0.09], ['set', 0.01]], cu: 0 },
    { id: 'coffer', name: 'Iron Coffer', h: 3, odds: [['rare', 0.55], ['epic', 0.35], ['set', 0.08], ['rset', 0.02]], cu: 0.005 },
    { id: 'casket', name: 'Gilded Casket', h: 12, em: 1, odds: [['epic', 0.63], ['set', 0.25], ['rset', 0.12]], cu: 0.09 },
  ];
  const CURIO_PITY = 10, CURIO_PER = 0.01, CURIO_ALL = 0.02;
  const CURIOS = [
    { id: 'die', name: 'Loaded Die', fx: 'Party buff: +6% critical chance' },
    { id: 'coin', name: 'Two-Headed Coin', fx: 'Party buff: when a hero falls, 25% chance they are back up in 3 seconds' },
    { id: 'hat', name: 'Pip’s Spare Hat', fx: 'Party buff: +15% hero XP' },
    { id: 'glass', name: 'Hourglass of Borrowed Time', fx: 'Party buff: +10 seconds of lantern on guardian floors' },
    { id: 'key', name: 'Skeleton Key', fx: 'Party buff: Rogues pick locks twice as fast' },
    { id: 'mouse', name: 'Wind-up Mouse', fx: 'Party buff: the Loot Goblin waits 5 seconds longer before it flees' },
    { id: 'globe', name: 'Snow Globe of the Hold', fx: 'Party buff: +5% health' },
    { id: 'tooth', name: 'Mimic’s Baby Tooth', fx: 'Party buff: each morsel you feed Gulp counts 1.5 times toward your goblin loot bonus' },
  ];
  const curioById = id => CURIOS.find(c => c.id === id) || (id === XSTAR.id ? XSTAR : undefined);
  const crateById = id => CRATES.find(c => c.id === id);
  // v161: the Gilded Casket (the Curio crate) costs Embers; the Pouch and Coffer stay gold.
  const crateEmbers = id => { const c = crateById(id); return !!(c && c.em); };
  const crateCost = (s, id) => crateEmbers(id) ? emberPrice(crateById(id).h) : priceH(s, crateById(id).h);
  const curiosOf = s => s.curios || (s.curios = {});
  const curioCount = s => CURIOS.filter(c => curiosOf(s)[c.id]).length;
  const curioColl = s => { const n = curioCount(s); return n * CURIO_PER + (n >= CURIOS.length ? CURIO_ALL : 0); };
  // What every Curio, Gilded ring and full alliance set (aset4) worn by the seated party adds, cached for a second (critChance and friends run per hit).
  const wornFx = new WeakMap();
  function fxSet(s) {
    const t = Math.floor((s.clock || Date.now()) / 1000), c = wornFx.get(s);
    if (c && c.t === t && c.g === s.gear && c.n === s.bag.length) return c.v;
    const v = {}, by = {}; for (const it of s.bag) if (it.cu || it.gr != null || it.aset) by[it.uid] = it;
    for (const id of s.party) if (id) { const g = equipped(s, id), n = {}; for (const p in g) { const it = by[g[p]]; if (!it) continue; if (it.cu) v[it.cu] = 1; if (it.gr != null) v['g' + it.gr] = 1; if (it.aset && (n[it.aset] = (n[it.aset] || 0) + 1) >= 4 && !isGuest(s, id)) v.aset4 = it.aset; } }
    wornFx.set(s, { t, g: s.gear, n: s.bag.length, v }); return v;
  }
  const fxOnW = (s, k) => !!(s && s.bag && s.party && fxSet(s)[k]);
  function makeCurio(s, id, r) {
    const f = sinkFloor(s);
    return rollEnch({ uid: Date.now().toString(36) + (uidSeq++), cls: heroCls(s) || 'tank', slot: 'neck', rar: 'epic', cu: id, lk: 1, ilvl: npIlvl(s, f), up: 0, t: npT(s) }, r || Math.random);
  }
  function crateGear(s, rar, r) {
    const f = sinkFloor(s);
    if (rar === 'rset') { const it = rollRegionSet(s, f, r); if (it) { s.lore['rset_' + it.rset] = Date.now(); return it; } rar = 'set'; }
    if (rar === 'set') return rollGear(s, Math.max(15, f), { set: true }, r);
    const it = rollGear(s, f, null, r); it.rar = rar; delete it.aff;
    if (r() < (AFFIX_CHANCE[rar] || 0)) it.aff = { j: JOB_KEYS[Math.floor(r() * JOB_KEYS.length)], v: Math.round((0.1 + r() * 0.2) * (rar === 'epic' ? 1.5 : 1) * 100) / 100 };
    return rollEnch(rollHs(it, r), r);
  }
  // Opens one crate: gear always, a Curio sometimes (one you don't own yet; caskets guarantee one every CURIO_PITY).
  function openCrate(s, id, rng) {
    const r = rng || Math.random, c = crateById(id); if (!c || !npPlus(s) || !s.hero) return null;
    const cost = crateCost(s, id), em = crateEmbers(id); if (em ? !canSpendEmbers(s, cost) : s.gold < cost) return null;
    if (em) spendEmbers(s, cost); else s.gold -= cost;
    const pip = s.pip || (s.pip = { n: 0, spent: 0, opened: 0 }); if (em) pip.emb = (pip.emb || 0) + cost; else pip.spent += cost; pip.opened++;
    let x = r(), rar = c.odds[c.odds.length - 1][0]; for (const [k, p] of c.odds) { if (x < p) { rar = k; break; } x -= p; }
    const item = crateGear(s, rar, r); s.bag.push(item); if (item.set) s.lore['set_' + item.set] = Date.now();
    let curio = null; const missing = CURIOS.filter(q => !curiosOf(s)[q.id]);
    if (c.cu && missing.length) {
      if (id === 'casket') pip.n++;
      if (r() < c.cu || (id === 'casket' && pip.n >= CURIO_PITY)) {
        const q = missing[Math.floor(r() * missing.length)]; curio = makeCurio(s, q.id, r); s.bag.push(curio); curiosOf(s)[q.id] = Date.now(); pip.n = 0;
      }
    }
    if (!em) { s.stats.goldSunk = (s.stats.goldSunk || 0) + cost; qSpend(s, 'pip', cost); } qEv(s, 'crate', { id });
    return { cost, em, item, curio };
  }
  // A Curio you own but no longer carry (sold, or left behind by a new NP+ tier) can be taken again from Pip for free.
  const curioHeld = (s, id) => s.bag.some(it => it.cu === id);
  function retakeCurio(s, id) {
    if (!npPlus(s) || !curiosOf(s)[id] || curioHeld(s, id)) return null;
    const it = makeCurio(s, id); s.bag.push(it); return it;
  }

  // The Armorer's Reforge: rerolls an item's enchantments, job affix and weapon type, keeping item level, rarity and
  // upgrades. 1 hour of income, doubling for each reforge of the same item (at most REFORGE_MAX).
  const REFORGE_H = 1, REFORGE_MAX = 6;
  const canReforge = it => !!it && ['common', 'fine', 'rare', 'epic'].includes(it.rar) && !it.cu && it.wb == null && !it.gob && (it.rf || 0) < REFORGE_MAX;
  const reforgeCost = (s, it) => priceH(s, REFORGE_H * Math.pow(2, (it && it.rf) || 0));
  function reforge(s, uid, rng) {
    const r = rng || Math.random, it = itemOf(s, uid); if (!npPlus(s) || !canReforge(it)) return null;
    const cost = reforgeCost(s, it); if (s.gold < cost) return null;
    s.gold -= cost; s.stats.goldSunk = (s.stats.goldSunk || 0) + cost;
    const was = { en: it.en, ty: it.ty, aff: it.aff };
    if (it.slot === 'main') { const l = TY_MAIN[it.cls] || ['sword']; it.ty = l[Math.floor(r() * l.length)]; }
    delete it.aff; if (r() < (AFFIX_CHANCE[it.rar] || 0) * 2) it.aff = { j: JOB_KEYS[Math.floor(r() * JOB_KEYS.length)], v: Math.round((0.1 + r() * 0.2) * (it.rar === 'epic' ? 1.5 : 1) * 100) / 100 };
    rollEnch(it, r); it.rf = (it.rf || 0) + 1; enchDirty && enchDirty(); qEv(s, 'reforge');
    return { cost, item: it, was };
  }

  // v173 Temper (Kyvia, Discord 9 Dec 2026: "Being able to feed/upgrade items to new power/item levels would be much
  // more in line with an Idle game"; John picked it 9 Dec): the Armorer raises a piece to the item level gear drops at
  // on your deepest floor this run (npIlvl(maxFloor), the same number a fresh drop gets), keeping rarity, set,
  // enchantments, job affix and upgrades. It never goes past what a drop could be, so Market/Mail caps and the save
  // check still hold. Cost: hours of income for the share of item level gained (TEMPER_H for a piece at level 0),
  // at least TEMPER_MIN_H; the gain must be at least TEMPER_GAP levels. Curios and Loot Goblin sacks keep their
  // own rules and can't be tempered. Gilded rings can since v187, or a carried one would stay at item level 1.
  const TEMPER_H = 3, TEMPER_MIN_H = 0.5, TEMPER_GAP = 5;
  const temperTo = s => npIlvl(s, Math.max(1, (s && s.maxFloor) || 1));
  const canTemper = (s, it) => !!it && !it.cu && !it.gob && (it.ilvl || 0) + TEMPER_GAP <= temperTo(s);
  const temperCost = (s, it) => { const to = temperTo(s); return priceH(s, Math.max(TEMPER_MIN_H, TEMPER_H * (to - ((it && it.ilvl) || 0)) / Math.max(1, to)) * [1, 1, 1, 1, 0.75, 0.5][holdOn(s, 'forge')]); };
  function temper(s, uid) {
    const it = itemOf(s, uid); if (!canTemper(s, it)) return null;
    const cost = temperCost(s, it); if (s.gold < cost) return null;
    s.gold -= cost; s.stats.goldSunk = (s.stats.goldSunk || 0) + cost; s.stats.tempers = (s.stats.tempers || 0) + 1;
    const was = it.ilvl; it.ilvl = temperTo(s); if (npT(s)) it.t = Math.max(it.t | 0, npT(s));
    enchDirty && enchDirty(); qEv(s, 'temper');
    return { cost, item: it, was, now: it.ilvl };
  }
  // v193 Forge rank III: every worn piece that can be tempered, in one tap. Party first, then the camp; stops when the gold runs out.
  function temperList(s) {
    const ids = s.party.filter(Boolean).concat(s.unlocked.filter(id => !s.party.includes(id))).filter(id => !isGuest(s, id)), out = [];
    for (const id of ids) { const g = equipped(s, id); for (const p in g) { const it = itemOf(s, g[p]); if (canTemper(s, it)) out.push(it); } }
    return out;
  }
  function temperAll(s) {
    if (holdOn(s, 'forge') < 3) return null;
    let n = 0, cost = 0; for (const it of temperList(s)) { const r = temper(s, it.uid); if (!r) break; n++; cost += r.cost; }
    return n ? { n, cost, left: temperList(s).length } : null;
  }

  // ---------- The Forge and the satchel (v179, John, 24 Dec 2026) ----------
  // John: a satchel slot for the hero sets how many forge parts they carry, recipes are found or bought and get much harder
  // to find with rarity, and the Forge stays at the Armorer. Spare gear breaks down into parts; a recipe turns parts into a
  // piece with a power that changes how its wearer fights. s.forge = { p: parts, on: worn satchel, own: { id: 1 },
  // k: { recipe id: when learned }, at: last find roll, mi: { misses }, made, shop: { d, id } }; kept through Rekindle and NP+.
  // Only common to epic pieces give parts. it.fp marks a real find: 1 = a fight, chest or expedition, 2 = a guardian on the
  // way down, 3 = a guardian beaten again, 9 = more than FORGE_NEAR floors above your deepest ever. Repeat guardians pour out 60 to 900 pieces an hour against 3 to 7 from other
  // fights (simulated 24 Dec 2026), so their gear is worth FORGE_REPEAT of the parts. Far floors and anything unmarked
  // (bought, mailed, from a crate, or found before v179) give FORGE_FAR, or a strong party on an easy floor made 1,000
  // parts an hour and gold could be turned straight into parts.
  const FORGE_PARTS = { common: 1, fine: 2, rare: 5, epic: 12 }, FORGE_COST = { fine: 40, rare: 150, epic: 300, legend: 1000 }, FORGE_DUST = { fine: 50, rare: 200, epic: 500, legend: 1500 }, FORGE_REPEAT = 0.2, FORGE_FAR = 0.05, FORGE_NEAR = 50;
  // Forging also takes Dust (John, 24 Dec 2026: "can we factor in dust for it?"). A party gets 200 to 450 Dust an hour deep down
  // and thousands farming; the parts stay the longer wait. A tier 10 enchant costs 500.
  const SATCHELS = [
    { id: 'worn', name: 'Worn Pouch', rar: 'common', cap: 50, fx: 'Everyone starts with this one' },
    { id: 'miner', name: 'Miner’s Satchel', rar: 'fine', cap: 150, gear: 0.1, fx: '+10% parts from weapons and armor', h: 4, src: 'Sold at the Forge' },
    { id: 'runed', name: 'Runed Satchel', rar: 'rare', cap: 300, dbl: 0.05, fx: '5% chance of double parts', odds: 600, src: 'Chests, elites and guardians' },
    { id: 'guard', name: 'Guardian’s Satchel', rar: 'epic', cap: 300, boss: 0.25, fx: '+25% parts from Common to Epic gear dropped by guardians', odds: 1800, boss1: 1, src: 'Guardians' },
    { id: 'deep', name: 'Bottomless Satchel', rar: 'legend', cap: 1000, all: 0.15, fx: '+15% parts from everything', odds: 4800, boss1: 1, src: 'Guardians, very rarely' },
  ];
  // Deeper gear gives more parts, up to three times: deep fights are slower and drop far less.
  const forgeDepth = it => Math.min(3, 1 + (it.ilvl || 0) / 100);
  const satchelById = id => SATCHELS.find(x => x.id === id);
  // k/v are the power: dur and cd (the class ability lasts longer, recovers sooner), pow (it is stronger), shield and rally
  // (it also shields the party, or lifts party damage, for t seconds), min (more skeletons), storm (added to the mage's 4x),
  // twice (a second Backstab for this share), and party-wide parts, lamp, gold and loot. g = the one guardian that drops it.
  // The second set (24 Dec, John: "yea add them"), so each class picks between two powers per rarity: mend (the cast heals the
  // party), vuln (the foe takes more damage for t seconds), cost (a cheaper Hymn), raise (lifts more fallen allies), exec
  // (harder below half health), third (every third Backstab), burst (seconds of damage at once), ember (Mage damage between
  // storms), bone (skeleton health) and lead (Necromancer damage per skeleton).
  const RECIPES = [
    // fx: every line names the wearer, or starts with "Party buff:" when others gain from it (John, 30 Dec 2026). Tested in tests/wearer.test.js.
    { id: 'tinker', name: 'Tinker’s Band', rar: 'fine', slot: 'ring', k: { parts: 0.1 }, fx: 'Party buff: +10% parts from gear you break down' },
    { id: 'wick', name: 'Wickbearer’s Loop', rar: 'fine', slot: 'ring', k: { lamp: 3 }, fx: 'Party buff: +3s lantern time on guardians' },
    { id: 'miser', name: 'Miser’s Locket', rar: 'fine', slot: 'neck', k: { gold: 0.05 }, fx: 'Party buff: +5% gold' },
    { id: 'seeker', name: 'Seeker’s Eye', rar: 'fine', slot: 'neck', k: { loot: 0.05 }, fx: 'Party buff: +5% gear finds' },
    { id: 'hood', name: 'Apprentice’s Hood', rar: 'fine', slot: 'head', k: { xp: 0.05 }, fx: 'Party buff: +5% hero XP' },
    { id: 'tank1', name: 'Gatekeeper’s Bulwark', rar: 'rare', cls: 'tank', slot: 'off', k: { dur: 0.25 }, fx: 'The wearer’s Shield Wall lasts 25% longer' },
    { id: 'tank2', name: 'Plate of the Long Line', rar: 'epic', cls: 'tank', slot: 'chest', k: { shield: 0.12 }, t: 8, fx: 'Party buff: the wearer’s Shield Wall also shields the party from 12% of damage for 8s' },
    { id: 'tank3', name: 'Warcaller’s Star', rar: 'legend', cls: 'tank', slot: 'main', ty: 'morningstar', g: 60, k: { rally: 0.2 }, t: 10, fx: 'Party buff: the wearer’s Shield Wall also lifts party damage by 20% for 10s' },
    { id: 'tank4', name: 'Rootfast Greaves', rar: 'rare', cls: 'tank', slot: 'feet', k: { cd: 0.15 }, fx: 'The wearer’s Shield Wall recovers 15% sooner' },
    { id: 'tank5', name: 'Helm of the Open Gate', rar: 'epic', cls: 'tank', slot: 'head', k: { mend: 0.12 }, fx: 'Party buff: the wearer’s Shield Wall also heals the party for 12%' },
    { id: 'tank6', name: 'Breaker of the Siege', rar: 'legend', cls: 'tank', slot: 'off', g: 70, k: { vuln: 0.2 }, t: 10, fx: 'Party buff: the wearer’s Shield Wall also cracks the foe’s guard: it takes 20% more damage from everyone for 10s' },
    { id: 'healer1', name: 'Choirbough', rar: 'rare', cls: 'healer', slot: 'main', ty: 'staff', k: { pow: 0.2 }, fx: 'Party buff: the wearer’s Lantern Hymn heals 20% more' },
    { id: 'healer2', name: 'Mantle of Kindly Light', rar: 'epic', cls: 'healer', slot: 'robe', k: { shield: 0.15 }, t: 8, fx: 'Party buff: the wearer’s Lantern Hymn also shields the party from 15% of damage for 8s' },
    { id: 'healer3', name: 'Heart of the Hymn', rar: 'legend', cls: 'healer', slot: 'neck', g: 80, k: { rally: 0.2 }, t: 10, fx: 'Party buff: the wearer’s Lantern Hymn also lifts party damage by 20% for 10s' },
    { id: 'healer4', name: 'Sandals of the Long Vigil', rar: 'rare', cls: 'healer', slot: 'feet', k: { cost: 0.4 }, fx: 'The wearer’s Lantern Hymn costs 40% less mana' },
    { id: 'healer5', name: 'Circlet of Morning', rar: 'epic', cls: 'healer', slot: 'head', k: { cd: 0.2 }, fx: 'The wearer’s Lantern Hymn recovers 20% sooner' },
    { id: 'healer6', name: 'Bellkeeper’s Scepter', rar: 'legend', cls: 'healer', slot: 'main', ty: 'scepter', g: 90, k: { raise: 2 }, fx: 'Party buff: the wearer’s Lantern Hymn lifts 2 more fallen allies back up' },
    { id: 'rogue1', name: 'Hollow Parry', rar: 'rare', cls: 'rogue', slot: 'off', k: { pow: 0.25 }, fx: 'The wearer’s Backstab hits 25% harder' },
    { id: 'rogue2', name: 'Boots of the Second Shadow', rar: 'epic', cls: 'rogue', slot: 'feet', k: { cd: 0.2 }, fx: 'The wearer’s Backstab recovers 20% sooner' },
    { id: 'rogue3', name: 'Twice-Told Fang', rar: 'legend', cls: 'rogue', slot: 'main', ty: 'dagger', g: 100, k: { twice: 0.6 }, fx: 'The wearer’s Backstab strikes a second time for 60% damage' },
    { id: 'rogue4', name: 'Loop of the Last Cut', rar: 'rare', cls: 'rogue', slot: 'ring', k: { exec: 0.4 }, fx: 'The wearer’s Backstab hits 40% harder on a foe below half health' },
    { id: 'rogue5', name: 'Vial of Slow Regret', rar: 'epic', cls: 'rogue', slot: 'neck', k: { vuln: 0.12 }, t: 6, fx: 'Party buff: the wearer’s Backstab also leaves the foe taking 12% more damage from everyone for 6s' },
    { id: 'rogue6', name: 'The Third Shadow', rar: 'legend', cls: 'rogue', slot: 'off', g: 110, k: { third: 1 }, fx: 'Every third Backstab from the wearer hits for double damage' },
    { id: 'mage1', name: 'Staff of Twin Embers', rar: 'rare', cls: 'mage', slot: 'main', ty: 'staff', k: { dur: 0.25 }, fx: 'The wearer’s Ember Storm burns 25% longer' },
    { id: 'mage2', name: 'Robe of the Banked Fire', rar: 'epic', cls: 'mage', slot: 'robe', k: { cd: 0.15 }, fx: 'The wearer’s Ember Storm recovers 15% sooner' },
    { id: 'mage3', name: 'Eye of the Storm', rar: 'legend', cls: 'mage', slot: 'off', g: 120, k: { storm: 1 }, fx: 'The wearer’s Ember Storm burns one step hotter: 5x damage instead of 4x, or 7x with the full class set' },
    { id: 'mage4', name: 'Wand of First Spark', rar: 'rare', cls: 'mage', slot: 'main', ty: 'wand', k: { burst: 5 }, fx: 'The wearer’s Ember Storm opens with a strike worth 5 seconds of their damage' },
    { id: 'mage5', name: 'Slippers of Shared Warmth', rar: 'epic', cls: 'mage', slot: 'feet', k: { rally: 0.1 }, t: 8, fx: 'Party buff: the wearer’s Ember Storm also lifts party damage by 10% for 8s' },
    { id: 'mage6', name: 'Everburning Coal', rar: 'legend', cls: 'mage', slot: 'neck', g: 130, k: { ember: 0.5 }, fx: 'The wearer deals 50% more damage between Ember Storms' },
    { id: 'necro1', name: 'Gravecaller’s Knot', rar: 'rare', cls: 'necro', slot: 'neck', k: { min: 1 }, fx: 'The wearer’s Raise Dead calls 1 more skeleton' },
    { id: 'necro2', name: 'Shroud of the Restless', rar: 'epic', cls: 'necro', slot: 'robe', k: { pow: 0.3 }, fx: 'The wearer’s skeletons hit 30% harder' },
    { id: 'necro3', name: 'Scepter of the Last Muster', rar: 'legend', cls: 'necro', slot: 'main', ty: 'scepter', g: 140, k: { min: 2, dur: 0.25 }, fx: 'The wearer’s Raise Dead calls 2 more skeletons, and they last 25% longer' },
    { id: 'necro4', name: 'Ring of Old Bones', rar: 'rare', cls: 'necro', slot: 'ring', k: { bone: 0.5 }, fx: 'The wearer’s skeletons have 50% more health' },
    { id: 'necro5', name: 'Boots of the Early Grave', rar: 'epic', cls: 'necro', slot: 'feet', k: { cd: 0.2 }, fx: 'The wearer’s Raise Dead recovers 20% sooner' },
    { id: 'necro6', name: 'Ledger of the Restless', rar: 'legend', cls: 'necro', slot: 'off', g: 150, k: { lead: 0.2 }, fx: 'The wearer deals 20% more damage for each of their own skeletons' },
    { id: 'paladin1', name: 'Oathkeeper’s Aegis', rar: 'rare', cls: 'paladin', slot: 'off', k: { pow: 0.25 }, fx: 'Party buff: the wearer’s Oath of Dawn heals 25% more' },
    { id: 'paladin2', name: 'Cuirass of First Light', rar: 'epic', cls: 'paladin', slot: 'chest', k: { shield: 0.1 }, fx: 'Party buff: the wearer’s Oath of Dawn shields the party from 10% more damage' },
    { id: 'paladin3', name: 'Blade of the Promise', rar: 'legend', cls: 'paladin', slot: 'main', ty: 'sword', g: 160, k: { rally: 0.2 }, t: 10, fx: 'Party buff: the wearer’s Oath of Dawn also lifts party damage by 20% for 10s' },
    { id: 'paladin4', name: 'Dawnwalker’s Greaves', rar: 'rare', cls: 'paladin', slot: 'feet', k: { cd: 0.15 }, fx: 'The wearer’s Oath of Dawn recovers 15% sooner' },
    { id: 'paladin5', name: 'Helm of the Long Dawn', rar: 'epic', cls: 'paladin', slot: 'head', k: { dur: 0.4 }, fx: 'Party buff: the wearer’s Oath of Dawn lasts 40% longer' },
    { id: 'paladin6', name: 'Token of the Kept Promise', rar: 'legend', cls: 'paladin', slot: 'neck', g: 170, k: { raise: 1 }, fx: 'Party buff: the wearer’s Oath of Dawn also lifts one fallen ally back up' },
    { id: 'ranger1', name: 'Quiver of Heavy Shafts', rar: 'rare', cls: 'ranger', slot: 'off', k: { pow: 0.25 }, fx: 'The wearer’s Marked Volley hits 25% harder' },
    { id: 'ranger2', name: 'Boots of the Unseen Path', rar: 'epic', cls: 'ranger', slot: 'feet', k: { cd: 0.2 }, fx: 'The wearer’s Marked Volley recovers 20% sooner' },
    { id: 'ranger3', name: 'Echo of the Horn', rar: 'legend', cls: 'ranger', slot: 'main', ty: 'bow', g: 180, k: { twice: 0.6 }, fx: 'The wearer’s Marked Volley strikes a second time for 60% damage' },
    { id: 'ranger4', name: 'Ring of the Last Arrow', rar: 'rare', cls: 'ranger', slot: 'ring', k: { exec: 0.4 }, fx: 'The wearer’s Marked Volley hits 40% harder on a foe below half health' },
    { id: 'ranger5', name: 'Hawk’s Red Eye', rar: 'epic', cls: 'ranger', slot: 'neck', k: { mark: 0.08 }, fx: 'Party buff: a foe marked by the wearer takes 8% more damage on top' },
    { id: 'ranger6', name: 'The Bottomless Quiver', rar: 'legend', cls: 'ranger', slot: 'off', g: 190, k: { third: 1 }, fx: 'Every third Marked Volley from the wearer hits for double damage' },
    { id: 'bard1', name: 'Book of Long Verses', rar: 'rare', cls: 'bard', slot: 'off', k: { dur: 0.25 }, fx: 'Party buff: the wearer’s Crescendo lasts 25% longer' },
    { id: 'bard2', name: 'Doublet of Kind Words', rar: 'epic', cls: 'bard', slot: 'chest', k: { mend: 0.12 }, fx: 'Party buff: the wearer’s Crescendo heals the party for 12% more' },
    { id: 'bard3', name: 'Lute of the Rising Song', rar: 'legend', cls: 'bard', slot: 'main', ty: 'lute', g: 200, k: { swell: 1 }, fx: 'Party buff: the wearer’s Crescendo lifts the song one step further: 4 times instead of 3, or 5 with the full class set' },
    { id: 'bard4', name: 'Shoes of the Quick Jig', rar: 'rare', cls: 'bard', slot: 'feet', k: { cd: 0.15 }, fx: 'The wearer’s Crescendo recovers 15% sooner' },
    { id: 'bard5', name: 'Cap of the Hushed Hall', rar: 'epic', cls: 'bard', slot: 'head', k: { shield: 0.15 }, t: 8, fx: 'Party buff: the wearer’s Crescendo also shields the party from 15% of damage for 8s' },
    { id: 'bard6', name: 'Bell of the Encore', rar: 'legend', cls: 'bard', slot: 'neck', g: 210, k: { raise: 1 }, fx: 'Party buff: the wearer’s Crescendo also lifts one fallen ally back up' },
  ];
  const RECIPE_BY = Object.fromEntries(RECIPES.map(x => [x.id, x]));
  const recipeOf = it => (it && it.pw && RECIPE_BY[it.pw]) || null;
  const forgeNew = () => ({ p: 0, on: 'worn', own: { worn: 1 }, k: {}, at: 0, mi: {}, made: 0 });
  const forgeOf = s => s.forge || (s.forge = forgeNew());
  const miRound = n => Math.round(n * 1000) / 1000; // Luck makes a miss count for a little more than one
  function forgeNorm(o) {
    const f = forgeNew(); if (!o || typeof o !== 'object') return f;
    for (const x of SATCHELS) if (o.own && o.own[x.id]) f.own[x.id] = 1;
    for (const x of RECIPES) if (o.k && o.k[x.id]) f.k[x.id] = o.k[x.id];
    if (f.own[o.on]) f.on = o.on;
    f.p = Math.max(0, Math.min(satchelById(f.on).cap, +o.p || 0)); f.at = +o.at || 0; f.made = o.made | 0; f.g = o.g | 0;
    for (const k in o.mi || {}) if (o.mi[k] > 0) f.mi[k] = miRound(+o.mi[k]);
    if (o.shop && RECIPE_BY[o.shop.id]) f.shop = { d: String(o.shop.d), id: o.shop.id };
    return f;
  }
  // v181 the Forge set, Forgebound (John, 25 Dec 2026: "that seems good" to the sketch): forged pieces from different recipes
  // on one wearer. 2 pieces: +10% damage, healing and health. 3 pieces: 15% more for the wearer's role. Class sets use the
  // weapon, chest and trinket, so three forged pieces fit beside a full one.
  const FSET_NAME = 'Forgebound', FSET_TWO = 0.1, FSET_THREE = 0.15;
  const FSET_ROLE = { tank: ['hp'], healer: ['heal'], paladin: ['heal', 'hp'], rogue: ['dps'], mage: ['dps'], necro: ['dps'], ranger: ['dps'], bard: ['dps', 'hp'] };
  function forgeCount(s, id) {
    const g = id && s.gear && s.gear[id]; if (!g || isGuest(s, id)) return 0;
    const n = new Set(); for (const p in g) { const rc = recipeOf(itemOf(s, g[p])); if (rc && !(p === 'legs' && robeOn(s, id))) n.add(rc.id); }
    return n.size;
  }
  function forgeSet(s, id, kind) {
    const n = forgeCount(s, id); if (n < 2) return 0;
    return FSET_TWO + (n >= 3 && (FSET_ROLE[memberById(id).cls] || []).includes(kind) ? FSET_THREE : 0);
  }
  // A class power works only on a wearer of its own class (John, 30 Dec 2026: gear applies to the wearer only, unless it says
  // Party buff). Before, a Rogue in the Healer's Heart of the Hymn set off its party buff with every Backstab.
  const powOn = (rc, id) => !!rc && (!rc.cls || rc.cls === memberById(id).cls);
  // A power on one wearer, or the best one in the party for the party buffs.
  function powVal(s, id, key) {
    const g = id && s.gear && s.gear[id]; if (!g || isGuest(s, id)) return 0;
    let v = 0; for (const p in g) { const it = itemOf(s, g[p]), rc = recipeOf(it); if (powOn(rc, id) && rc.k[key] && !(p === 'legs' && robeOn(s, id))) v = Math.max(v, rc.k[key]); }
    return v;
  }
  function powParty(s, key) {
    let v = 0; for (const id of s.party) { const g = id && s.gear && s.gear[id]; if (!g || isGuest(s, id)) continue; for (const p in g) { const it = itemOf(s, g[p]), rc = recipeOf(it); if (powOn(rc, id) && rc.k[key]) v = Math.max(v, rc.k[key]); } }
    return v;
  }
  // Powers that heal, or add a shield, a rally or a weak spot, when the wearer's class ability is cast. A stronger one already up stays.
  function powCast(s, id, now) {
    const g = s.gear && s.gear[id]; if (!g || isGuest(s, id)) return;
    const mend = powVal(s, id, 'mend'); if (mend) healParty(s, mend * pathHeal(s), true);
    for (const p in g) {
      const rc = recipeOf(itemOf(s, g[p])); if (!powOn(rc, id) || !rc.t) continue;
      for (const k of ['shield', 'rally', 'vuln']) if (rc.k[k]) { s.fx = s.fx || {}; const cur = s.fx[k]; if (!cur || cur.until <= now || cur.v <= rc.k[k]) s.fx[k] = { v: rc.k[k], until: now + rc.t * 1000 }; }
    }
  }
  const satchelOf = s => satchelById(forgeOf(s).on) || SATCHELS[0];
  const partsRoom = s => Math.max(0, satchelOf(s).cap - forgeOf(s).p);
  // Parts one piece gives, before the Runed Satchel's chance to double.
  function partsOf(s, it) {
    if (!it || !FORGE_PARTS[it.rar] || it.pw || it.cu || setLike(it)) return 0;
    const b = satchelOf(s), jewel = it.slot === 'ring' || it.slot === 'neck';
    const x = 1 + (b.all || 0) + (b.gear && !jewel ? b.gear : 0) + (b.boss && (it.fp === 2 || it.fp === 3) ? b.boss : 0) + powParty(s, 'parts');
    return Math.round(FORGE_PARTS[it.rar] * forgeDepth(it) * (it.fp === 1 || it.fp === 2 ? 1 : it.fp === 3 ? FORGE_REPEAT : FORGE_FAR) * x * 100) / 100;
  }
  function addParts(s, it, rng) {
    let n = partsOf(s, it); const b = satchelOf(s), f = forgeOf(s); if (b.dbl && (rng || Math.random)() < b.dbl) n *= 2;
    const got = Math.min(n, partsRoom(s)); f.p = Math.round((f.p + got) * 100) / 100; return got;
  }
  const canBreak = (s, it) => partsOf(s, it) > 0 && !it.lk && !wearer(s, it.uid);
  function breakDown(s, uid, rng) {
    const it = itemOf(s, uid); if (!canBreak(s, it) || partsRoom(s) <= 0) return 0;
    const n = addParts(s, it, rng); s.bag = s.bag.filter(x => x !== it); enchDirty(); return n;
  }
  // Spare pieces of the ticked rarities, best parts first, leaving out anything a party member would rather wear.
  function breakList(s, rars, hs) {
    const keep = new Set(); for (const id of s.party) if (id && !isGuest(s, id)) { const k = bestKit(s, id); for (const p in k) keep.add(k[p].uid); }
    return s.bag.filter(it => rars.includes(it.rar) && !it.up && hsBulk(s, it, hs) && canBreak(s, it) && !keep.has(it.uid)).sort((a, b) => partsOf(s, b) - partsOf(s, a));
  }
  // Breaks down until the satchel is full; what is left stays in the pack.
  const breakMany = (s, rars, rng, hs) => breakEach(s, breakList(s, rars, hs), rng);
  function breakEach(s, list, rng) {
    let n = 0, got = 0; for (const it of list) { if (partsRoom(s) <= 0) break; got += breakDown(s, it.uid, rng); n++; }
    return { n, got: Math.round(got * 10) / 10 };
  }
  function forgeWhy(s, id) {
    const rc = RECIPE_BY[id], f = forgeOf(s); if (!rc || !f.k[id]) return 'recipe';
    const c = FORGE_COST[rc.rar]; return satchelOf(s).cap < c ? 'satchel' : f.p < c ? 'parts' : (s.dust || 0) < FORGE_DUST[rc.rar] ? 'dust' : packCount(s) >= bagCap(s) ? 'pack' : '';
  }
  function forgeItem(s, id, rng) {
    if (forgeWhy(s, id)) return null;
    const rc = RECIPE_BY[id], f = forgeOf(s), cls = rc.cls || (s.hero && s.hero.cls) || 'tank';
    f.p = Math.round((f.p - FORGE_COST[rc.rar]) * 100) / 100; s.dust -= FORGE_DUST[rc.rar]; f.made++;
    // Locked from the start, so Equip best, mass scrap and a full pack all leave it alone.
    const it = { uid: Date.now().toString(36) + (uidSeq++), cls, slot: rc.slot, rar: rc.rar, pw: id, ilvl: temperTo(s), up: 0, t: npT(s), lk: 1 };
    if (rc.ty) it.ty = rc.ty;
    rollEnch(it, rng || Math.random); s.bag.push(it); enchDirty(); return it;
  }
  function wearSatchel(s, id) { const f = forgeOf(s), b = satchelById(id); if (!b || !f.own[id] || f.p > b.cap) return false; f.on = id; return true; }
  const satchelPrice = (s, id) => { const b = satchelById(id); return b && b.h ? forgePriceH(s, b.h) : 0; };
  function buySatchel(s, id) {
    const b = satchelById(id), f = forgeOf(s), c = satchelPrice(s, id); if (!b || !b.h || f.own[id] || s.gold < c) return false;
    s.gold -= c; f.own[id] = 1; if (b.cap > satchelOf(s).cap) f.on = id; return true;
  }
  // The Forge sells every Fine recipe, and one Rare recipe a day.
  const RECIPE_H = { fine: 1, rare: 8 };
  const recipePrice = (s, id) => RECIPE_H[RECIPE_BY[id].rar] ? forgePriceH(s, RECIPE_H[RECIPE_BY[id].rar]) : 0;
  function recipeShop(s, now) {
    const f = forgeOf(s), d = pipDay(now || s.clock);
    if (!f.shop || f.shop.d !== d) { const l = RECIPES.filter(x => x.rar === 'rare' && !f.k[x.id]); if (l.length) f.shop = { d, id: l[Math.floor(seeded(d + (s.created || ''))() * l.length)].id }; else delete f.shop; }
    return RECIPES.filter(x => !f.k[x.id] && (x.rar === 'fine' || (f.shop && f.shop.id === x.id)));
  }
  function buyRecipe(s, id, now) {
    if (!recipeShop(s, now).some(x => x.id === id)) return false; const c = recipePrice(s, id); if (s.gold < c) return false;
    s.gold -= c; forgeOf(s).k[id] = now || Date.now(); return true;
  }
  // Finds. At most one roll a minute, on a chest, elite or guardian, so a fast party farming an easy guardian finds no more
  // than a slow one in the deep. odds = one in this many rolls; twice as many misses in a row makes it certain.
  const FORGE_ROLL = 60e3, RECIPE_ODDS = { rare: 180, epic: 1200, legend: 6000 }, FORGE_FROM = 10;
  // The hero's own Luck stat helps recipes (John, 1 Jan 2027), and nothing else does: no pets, tonics or gear-find bonuses.
  // It raises the chance and how much each miss counts toward the certain find, so a reset into Luck can't cash in old misses.
  const recipeLuck = s => s.party.includes('you') ? Math.max(0, statVal(s, 'recipe')) : 0;
  function forgeHunt(s, foe, floor) {
    const f = forgeOf(s), cls = new Set(s.party.filter(x => x && !isGuest(s, x)).map(x => memberById(x).cls)), out = [];
    for (const rar of ['legend', 'epic', 'rare']) {
      if (rar !== 'rare' && !foe.boss) continue;
      const l = RECIPES.filter(x => x.rar === rar && !f.k[x.id] && cls.has(x.cls) && (!x.g || x.g === floor));
      if (l.length) out.push({ key: rar, odds: RECIPE_ODDS[rar], recipes: l });
    }
    for (const b of SATCHELS) if (b.odds && !f.own[b.id] && (!b.boss1 || foe.boss)) out.push({ key: b.id, odds: b.odds, satchel: b });
    return out;
  }
  function forgeFind(s, foe, rng, events, now) {
    if (!s.hero || foe.world || foe.goblin || !(foe.boss || foe.chest || foe.elite) || s.floor < FORGE_FROM) return;
    const f = forgeOf(s), r = rng || Math.random; if (now - f.at < FORGE_ROLL && now >= f.at) return; f.at = now;
    for (const h of forgeHunt(s, foe, s.floor)) {
      const n = h.satchel ? 1 : 1 + recipeLuck(s);
      f.mi[h.key] = miRound((f.mi[h.key] || 0) + n); if (r() >= n / h.odds && f.mi[h.key] < h.odds * 2) continue;
      f.mi[h.key] = 0;
      if (h.satchel) { f.own[h.satchel.id] = 1; events && events.push({ type: 'satchel', id: h.satchel.id }); }
      else { const rc = h.recipes[Math.floor(r() * h.recipes.length)]; f.k[rc.id] = now; events && events.push({ type: 'recipe', id: rc.id }); }
    }
  }

  // Hold renovations (one-time projects, a small perk each) and decorations (looks only).
  const RENOS = [
    { id: 'tower', name: 'The Watchtower', h: 24, k: 'dps', v: 0.02, fx: '+2% party damage', line: 'A lookout over the stair, with a brass bell for the night watch.' },
    { id: 'bath', name: 'The Bathhouse', h: 36, k: 'hp', v: 0.02, fx: '+2% party health', line: 'Hot springs piped up from the deep. Everyone comes back a little tougher.' },
    { id: 'fire', name: 'The Great Campfire', h: 48, k: 'xp', v: 0.02, fx: '+2% hero XP', line: 'A ring of stone benches round a fire big enough for every tale.' },
    { id: 'garden', name: 'The Lantern Garden', h: 72, k: 'loot', v: 0.02, fx: '+2% gear finds', line: 'Glowing lantern-flowers that light the path to buried things.' },
  ];
  const DECOS = [
    { id: 'moth', name: 'Pet lantern-moth', h: 6, line: 'A fat, friendly moth that flutters round your party in the Hold.' },
    { id: 'trim', name: 'Gold-trimmed tents', h: 12, line: 'Gold thread on every tent and flag in the Hold.' },
    { id: 'fount', name: 'Coin fountain', h: 24, line: 'A fountain in the yard that splashes gold coins.' },
    { id: 'statue', name: 'Statue of your hero', h: 48, line: 'Your hero in polished stone, in the middle of the Hold.' },
  ];
  // v161 (John, 2 Dec 2026, picked "10 Embers per hour"): everything kept forever (Hold works and the Gilded Casket, which
  // holds the Curios) costs a flat number of Embers, EMBER_H per hour of income it used to cost. The price no longer
  // follows income, so a Rekindle or an NP+ start can't make it cheap (the v158/v159 exploits). Embers are spent from
  // s.emberSpend, which every Ember earned also adds to; the Ember power bonus (s.embers) never goes down.
  const EMBER_H = 10, QUEST_EMBERS = 10;
  const emberPrice = h => Math.max(1, Math.round(h * EMBER_H));
  const emberLeft = s => Math.max(0, Math.floor((s && s.emberSpend) || 0));
  const canSpendEmbers = (s, n) => n > 0 && isFinite(n) && emberLeft(s) >= n;
  function spendEmbers(s, n) { if (!canSpendEmbers(s, n)) return false; s.emberSpend = emberLeft(s) - n; s.emberSpent = (s.emberSpent || 0) + n; return true; }
  // Finishing all three daily quests adds QUEST_EMBERS to spend, once a day (never to the power bonus).
  function questEmbers(s) {
    const d = s && s.daily; if (!d || !Array.isArray(d.q) || d.e || d.day !== questDay() || d.q.length < 3 || !d.q.every(q => q.have >= q.n)) return 0;
    d.e = 1; s.emberSpend = emberLeft(s) + QUEST_EMBERS; return QUEST_EMBERS;
  }
  const renoCost = (s, id) => { const x = RENOS.find(q => q.id === id) || DECOS.find(q => q.id === id); return x ? emberPrice(x.h) : Infinity; };
  const renoVal = (s, k) => { if (!s) return 0; let v = k === 'hp' ? HOLD_HP[holdOn(s, 'forge')] : 0; if (!s.reno) return v; for (const x of RENOS) if (x.k === k && s.reno[x.id]) v += x.v; return v; };
  function buildReno(s, id) {
    if (!npPlus(s) || !s.hero) return false; s.reno = s.reno || {}; if (s.reno[id]) return false;
    const cost = renoCost(s, id); if (!spendEmbers(s, cost)) return false;
    s.reno[id] = Date.now(); qEv(s, RENOS.some(x => x.id === id) ? 'reno' : 'deco'); return cost;
  }


  // ---------- Rebuild the Hold (roadmap Act II, built v146) ----------
  // Once a hero reaches Act Two the Hold's tents can be rebuilt as buildings, each a one-time buy (v161: Embers to spend,
  // like renovations) with a lasting perk. They are kept through Rekindles and New Playthroughs.
  const HOLD_BUILD = [
    { id: 'barracks', name: 'The Barracks', from: 'Campfire', h: 12, fx: '+2 spots at the fire', line: 'Bunks, a long table and a roof over the Campfire. Room for two more companions.' },
    { id: 'forge', name: 'The Forge', from: 'Armorer', h: 18, fx: '+3% party health', line: 'A stone forge with a proper chimney. Dents come out and the straps hold.' },
    { id: 'tower', name: 'The Enchanter’s Tower', from: 'Enchanter', h: 24, fx: '20% less Dust to enchant at the Enchanter', line: 'A crooked tower of glass and slate where the runes hold better.' },
    { id: 'gate', name: 'The Expedition Gate', from: 'Guild Hall', h: 24, fx: '+1 expedition out at once', line: 'A gate on the far side of the Hold, with a bell for every team that comes home.' },
    { id: 'maproom', name: 'The Map Room', from: 'Guild Hall', h: 36, fx: '+5% expedition odds', line: 'Every passage your companions have walked, inked on one great table.' },
  ];
  const holdOpen = s => !!(s && s.hero && (s.maxFloorEver || 0) > ACT_ONE_END && actTwoOpen());
  const HOLD_HP = [0, 0.03, 0.05, 0.05, 0.05, 0.05], HOLD_DUST = [0, 0.2, 0.3, 0.3, 0.4, 0.5], HOLD_ODDS = [0, 0.05, 0.05, 0.08, 0.08, 0.13]; // by rank
  const holdHas = (s, id) => !!(s && s.hold && s.hold[id]);
  const holdCost = (s, id) => { const x = HOLD_BUILD.find(q => q.id === id); return x ? emberPrice(x.h) : Infinity; };
  function buildHold(s, id, now) {
    if (!holdOpen(s) || !HOLD_BUILD.some(x => x.id === id) || holdHas(s, id)) return false;
    const c = holdCost(s, id); if (!spendEmbers(s, c)) return false;
    s.hold = s.hold || {}; s.hold[id] = now || Date.now(); qEv(s, 'reno');
    return c;
  }
  // ---------- Building ranks (v193, John, 29 Dec 2026: picked "Building ranks and night raids") ----------
  // Each building goes from rank I to V. Rank r opens at NP+r and costs 2^(r-1) times the building's own price, in Embers to
  // spend. The new ranks mostly save taps, since Kyvia called small percentages and gear swaps the weak part (9 Dec 2026).
  // Ranks live in s.hw.r (s.hold keeps its shape: the server's save check reads it).
  const HOLD_MAX = 5;
  const HOLD_RANK_FX = {
    barracks: ['2 more spots at the fire', '2 more spots at the fire', 'One more camp job at once', '2 more spots at the fire', 'Guards hold raids better (+10%)'],
    forge: ['+3% party health', '+2% party health', 'Temper everyone\u2019s gear in one tap', 'Tempering costs 25% less', 'Tempering costs half'],
    tower: ['20% less Dust to enchant', '30% less Dust to enchant', 'Move all of a piece\u2019s enchants at once', '40% less Dust to enchant', '50% less Dust to enchant'],
    gate: ['One more expedition out at once', 'One more expedition out at once', 'Expeditions are 10% faster', 'One more expedition out at once', 'Expeditions are 25% faster'],
    maproom: ['+5% expedition odds', 'Send the same team again in one tap', '+3% expedition odds', 'One more job on the board', '+5% expedition odds'],
  };
  const hwOf = s => { const w = s.hw = s.hw && typeof s.hw === 'object' ? s.hw : {}; w.r = w.r || {}; w.gd = Array.isArray(w.gd) ? w.gd : []; w.br = w.br || {}; return w; };
  const holdRank = (s, id) => !holdHas(s, id) ? 0 : Math.max(1, Math.min(HOLD_MAX, (s.hw && s.hw.r && s.hw.r[id] | 0) || 1));
  const holdBroken = (s, id) => !!(s && s.hw && s.hw.br && s.hw.br[id]);
  // The rank whose perks work right now: none while the building is broken by a raid.
  const holdOn = (s, id) => holdBroken(s, id) ? 0 : holdRank(s, id);
  const holdRankCost = (s, id) => { const x = HOLD_BUILD.find(q => q.id === id), r = holdRank(s, id); return x && r && r < HOLD_MAX ? emberPrice(x.h * Math.pow(2, r)) : Infinity; };
  const holdRankOpen = (s, id) => { const r = holdRank(s, id); return r > 0 && r < HOLD_MAX && npTier(s) >= r + 1; };
  function rankHold(s, id) {
    if (!holdRankOpen(s, id) || holdBroken(s, id)) return false;
    const c = holdRankCost(s, id); if (!spendEmbers(s, c)) return false;
    hwOf(s).r[id] = holdRank(s, id) + 1; qEv(s, 'reno'); return c;
  }
  // ---------- Night raids (v193) ----------
  // From NP+3 (and floor 25 there, so a fresh start has time to find companions) a warband comes once every RAID_EVERY. It lands while the game runs, and a long time
  // away is still one raid. Up to RAID_GUARDS resting companions stand on the wall; their gear rating against a full Rare set
  // at your deepest floor decides how much each one helps. A lost raid breaks one building: its perks are off
  // until it is repaired for gold or RAID_MEND has passed. Each tier after NP+3 lowers the odds and raises the price.
  const RAID_FROM = 3, RAID_FLOOR = 25, RAID_EVERY = 24 * 3600e3, RAID_MEND = 48 * 3600e3, RAID_GUARDS = 3, RAID_REPAIR_H = 0.5, RAID_WIN_H = 1 / 6;
  const raidTier = s => Math.max(0, npTier(s) - RAID_FROM);
  const raidOn = s => !!(s && s.hero) && npTier(s) >= RAID_FROM && (s.maxFloorEver || 0) >= RAID_FLOOR && HOLD_BUILD.some(x => holdHas(s, x.id));
  const guardFree = (s, id) => jobFree(s, id) && !expResting(s, id);
  const guardsOf = s => (s && s.hw && Array.isArray(s.hw.gd) ? s.hw.gd : []).filter(id => guardFree(s, id) && !jobOf(s, id)).slice(0, RAID_GUARDS);
  const onGuard = (s, id) => guardsOf(s).includes(id);
  function offGuard(s, ids) { if (s.hw && Array.isArray(s.hw.gd)) s.hw.gd = s.hw.gd.filter(x => !ids.includes(x)); }
  // Puts a resting companion on the wall (they leave a camp job), or takes them off it.
  function setGuard(s, id, on) {
    const w = hwOf(s); w.gd = guardsOf(s).filter(x => x !== id); if (!on) return true;
    if (!raidOn(s) || !guardFree(s, id) || w.gd.length >= RAID_GUARDS) return false;
    if (s.jobs) for (const k in s.jobs) if (s.jobs[k] === id) delete s.jobs[k];
    w.gd.push(id); return true;
  }
  const raidNeed = s => Math.round(8 * RARITY.find(r => r.id === 'rare').pct * (1 + 0.03 * npIlvl(s, Math.max(1, s.maxFloorEver || 1))) * 100 * (1 + 0.05 * raidTier(s)));
  const guardWorth = (s, id) => 0.25 * Math.max(0.2, Math.min(1, gearRating(s, id) / raidNeed(s)));
  function raidOdds(s, ids) {
    let p = 0.1 - 0.04 * raidTier(s) + (s.reno && s.reno.tower ? 0.05 : 0); ids = ids || guardsOf(s);
    for (const id of ids) p += guardWorth(s, id);
    if (ids.length && holdOn(s, 'barracks') >= 5) p += 0.1;
    return Math.max(0.05, Math.min(0.95, p));
  }
  const repairCost = s => priceH(s, RAID_REPAIR_H * (1 + 0.25 * raidTier(s)));
  function repairHold(s, id) {
    if (!holdBroken(s, id)) return false; const c = repairCost(s); if (s.gold < c) return false;
    s.gold -= c; s.stats.goldSunk = (s.stats.goldSunk || 0) + c; delete s.hw.br[id]; return c;
  }
  function raidTick(s, now, rng, events) {
    if (s.hw && s.hw.br) for (const id in s.hw.br) if (now >= s.hw.br[id] + RAID_MEND) { delete s.hw.br[id]; events && events.push({ type: 'mended', id }); }
    if (!raidOn(s)) return;
    const w = hwOf(s); if (!(w.at > 0) || w.at > now + RAID_EVERY) { w.at = now + RAID_EVERY; return; } // also a clock set back
    if (now < w.at) return;
    w.at = now + RAID_EVERY;
    const up = HOLD_BUILD.filter(x => holdOn(s, x.id)).map(x => x.id); if (!up.length) return; // nothing left standing
    const r = rng || Math.random, p = raidOdds(s), ok = r() < p, ev = { type: 'raid', ok, p };
    if (ok) {
      ev.gold = priceH(s, RAID_WIN_H); ev.dust = Math.round(20 + Math.max(1, s.maxFloorEver || 1) * 0.5);
      s.gold += ev.gold; s.stats.goldEarned += ev.gold; s.dust = (s.dust || 0) + ev.dust; s.stats.raidsHeld = (s.stats.raidsHeld || 0) + 1;
    } else {
      const id = up[Math.floor(r() * up.length)]; w.br[id] = now; ev.hit = id;
      s.stats.raidsLost = (s.stats.raidsLost || 0) + 1;
      // a broken Barracks loses its extra camp job: the last one given goes back to the fire
      const js = Object.keys(s.jobs || {}); if (js.length > jobSlots(s)) { ev.job = s.jobs[js[js.length - 1]]; delete s.jobs[js[js.length - 1]]; }
    }
    events && events.push(ev);
  }
  // The Enchanter's Dust Press: gold into Dust at a poor rate, capped each day.
  const PRESS_H = 2 / 60, PRESS_DAY = 200;
  const pressDay = now => Math.floor((now || Date.now()) / 864e5);
  const pressLeft = (s, now) => { const p = s.press; return PRESS_DAY - (p && p.d === pressDay(now) ? p.n : 0); };
  const pressCost = (s, n) => priceH(s, PRESS_H * n);
  function pressDust(s, n, now) {
    n = Math.min(n | 0, pressLeft(s, now)); if (!npPlus(s) || n <= 0) return 0;
    const cost = pressCost(s, n); if (s.gold < cost) return 0;
    const d = pressDay(now); if (!s.press || s.press.d !== d) s.press = { d, n: 0 };
    s.gold -= cost; s.press.n += n; s.dust = (s.dust || 0) + n; s.stats.goldSunk = (s.stats.goldSunk || 0) + cost; qEv(s, 'press', { n }); return cost;
  }

  // Gulp the Hoard Mimic: one morsel = 10 minutes of income. The server (gulp.js) counts them, rolls the goblin and keeps
  // the fed counter; the game takes the gold once the server has taken the morsels. 1 in 20 morsels Gulp coughs
  // something up (a tonic, Dust or a Fine piece). Never gold.
  const MORSEL_H = 10 / 60, GULP_DAY = 12, GULP_BURP = 0.05;
  const morselCost = s => priceH(s, MORSEL_H);
  function feedGulp(s, n, rng) {
    const r = rng || Math.random, cost = morselCost(s) * n; if (!npPlus(s) || n <= 0 || s.gold < cost) return null;
    s.gold -= cost; s.stats.goldSunk = (s.stats.goldSunk || 0) + cost; s.stats.morsels = (s.stats.morsels || 0) + n;
    const burps = [];
    for (let i = 0; i < n; i++) if (r() < GULP_BURP) {
      const k = r();
      if (k < 0.4) { const t = TONICS[Math.floor(r() * TONICS.length)]; s.items[t.id] = (s.items[t.id] || 0) + 1; burps.push(t.name); }
      else if (k < 0.75) { const d = Math.max(5, Math.round(5 + sinkFloor(s) / 5)); s.dust = (s.dust || 0) + d; burps.push(d + ' Dust'); }
      else { const it = crateGear(s, 'fine', r); s.bag.push(it); burps.push(gearName(it)); }
    }
    qEv(s, 'morsel', { n }); if (burps.length) qEv(s, 'burp');
    return { cost, burps };
  }
  // The Golden Loot Goblin, fought like a world boss (2-minute assaults on a shared health bar, server goblin.js) but it
  // runs off GOB_TIME after it appears. Cooldown GOB_COOL. Every GOB_DASH seconds it dashes for GOB_DASH_LEN: a party
  // without a Rogue loses its target (no damage) until it stops.
  const GOB_TIME = 30 * 60, GOB_COOL = 5 * 60, GOB_DASH = 30, GOB_DASH_LEN = 2;
  function startGoblinAssault(s, now, gob) {
    if (!npPlus(s) || !gob || now >= gob.until || resting(s, now) || !alive(s).length || (s.wb && s.wb.until > now)) return false;
    const unit = foeHp(Math.max(1, s.maxFloorEver), false);
    s.wb = { until: Math.min(gob.until, now + WB_TIME * 1000), at: now, score: 0, name: 'The Golden Loot Goblin', id: gob.id, gob: 1, cap: gob.cap > 0 ? gob.cap : WB_CEIL * unit }; // gob.cap: the server's cap for this hero
    s.foe = null; s.foeSwing = 0; qEv(s, 'assault', { gob: true }); return true;
  }
  const gobDash = (s, now) => !!(s.wb && s.wb.gob && ((now - s.wb.at) / 1000) % GOB_DASH >= GOB_DASH - GOB_DASH_LEN);
  const gobRogue = s => alive(s).some(id => memberById(id).cls === 'rogue');
  // A Gilded ring from the goblin (one you don't own yet when the server says you won one).
  function makeGilded(s, gr, rng) {
    const r = rng || Math.random, cls = heroCls(s) || 'tank';
    return rollEnch({ uid: Date.now().toString(36) + (uidSeq++), cls, slot: 'ring', rar: 'mythic', wb: GG, gr, lk: 1, ilvl: Math.max(1, Math.min(s.maxFloorEver || s.floor || 1, Math.floor(wearLv(s, 'you') / 1.5))), up: 0, t: npT(s) }, r);
  }
  const ggOwned = s => { const o = {}; for (const it of s.bag) if (it.wb === GG && it.gr != null) o[it.gr] = 1; return o; };
  // Pays out a goblin claim from the server: { ring: true|false, sh: shards }. Duplicates after the full set become shards.
  function lootGoblin(s, res, rng) {
    const r = rng || Math.random, sh = shardsOf(s); let it = null, dup = 0;
    sh[GG] = (sh[GG] || 0) + (res.sh || 0);
    if (res.ring) {
      const own = ggOwned(s), miss = GG_RINGS.map((_, i) => i).filter(i => !own[i]);
      if (miss.length) { it = makeGilded(s, miss[Math.floor(r() * miss.length)], r); s.bag.push(it); s.stats.gilded = (s.stats.gilded || 0) + 1; }
      else { dup = GG_DUP; sh[GG] += GG_DUP; }
    }
    return { item: it, dup };
  }

  // ---------- Quest book: daily quests and the Bounty Board (John, 26 Nov 2026) ----------
  // John: "change things up... add in PVP like battle 3 players, feed the mimic, gamble with Pip... about 200 different
  // ones using different mechanics of the game." QDEFS holds every quest kind. Each one is only offered to a hero who
  // can do it right now (g), a board never repeats a kind this hero saw recently (s.qh) and never puts two quests from
  // one category side by side. Progress comes from qEv(s, event, data), called where the action happens.
  // Anti-cheese rules: kills only count near your deepest floor (QDEEP), spending quests always cost more than they pay,
  // nothing is counted for a free on/off toggle (seating, jobs, looks), and bounty gold uses the steady dive-income
  // average (pipRate, locked for the day) so swapping heroes before a claim changes nothing.
  // Legacy daily list (kept so a day that began on an older build finishes the way it started).
  const QUESTS = [
    { id: 'kills',  stat: 'kills',     n: 400, text: 'Defeat {n} monsters' },
    { id: 'boss',   stat: 'bossKills', n: 12,  text: 'Defeat {n} guardians' },
    { id: 'chests', stat: 'chests',    n: 5,   text: 'Open {n} treasure chests' },
    { id: 'crits',  stat: 'crits',     n: 150, text: 'Land {n} critical hits' },
    { id: 'clicks', stat: 'clicks',    n: 250, text: 'Strike {n} times with your lantern' },
  ];
  const QUEST_REWARD = 1, QUEST_BONUS = 2;
  const questDay = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);
  function dailyQuests(day) {
    let h = 0; for (const c of day) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const pool = QUESTS.slice(), out = [];
    for (let i = 0; i < 3; i++) { h = (h * 1103515245 + 12345) >>> 0; out.push(pool.splice(h % pool.length, 1)[0]); }
    return out;
  }
  const BOUNTY_FLOOR = 5, BOUNTY_HOURS = 4, BOUNTY_MS = BOUNTY_HOURS * 3600e3;
  const bountyWin = (t = Date.now()) => Math.floor(t / BOUNTY_MS);
  function bountyRng(seed) { let h = 2166136261; for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; }; }
  // What the UI tells us about the session: signed in with the online server (Ring, Market, world boss, Gulp) and
  // whether a Golden Loot Goblin is loose right now.
  const QCTX = { on: false, gob: false };
  function questCtx(c) { Object.assign(QCTX, c || {}); }
  const QDEEP = 12, QH_MAX = 90, QDAILY_X = 2;
  const qTop = s => Math.max(1, s.maxFloor || 1);
  // The deepest floor that counts as "going back" (30 before your deepest). Never under 10: a Rekindle resets the deepest
  // floor, and the quest could not be finished until floor 41 (Kyvia, Discord 30 Dec 2026).
  const qBack = s => Math.max(10, qTop(s) - 30);
  const qDeep = (s, f) => f >= Math.max(1, qTop(s) - QDEEP);
  const qFoe = d => d.foe && !d.foe.world && !d.foe.goblin && !d.foe.lock && !d.foe.wounded;
  const qMob = d => qFoe(d) && !d.foe.boss && !d.foe.chest;
  const qHas = (s, cls) => (s.hero && s.hero.cls === cls) || s.unlocked.some(id => { const m = memberById(id); return m && m.cls === cls && !shortHire(s, id); });
  const qSeated = (s, cls) => s.party.some(id => id && memberById(id) && memberById(id).cls === cls);
  const qAt = n => s => qTop(s) >= n;
  const qUse = id => s => canUse(s, id);
  const qOn = id => s => QCTX.on && canUse(s, id);
  const qNP = s => npPlus(s) && !!s.hero;
  const RAR_I = id => RARITY.findIndex(r => r.id === id);
  const qRare = it => it && RAR_I(it.rar) >= RAR_I('rare');
  const qFresh = (s, it) => it && (it.ilvl || 0) >= npIlvl(s, Math.max(1, qTop(s) - 20));
  const qSide = s => s.hero && s.hero.side && SIDES[s.hero.side] && s.hero.side !== 'unsworn' && s.hero.side !== 'mercy';
  const regSpan = (s, rn) => [rn * 10 + 1, Math.min(qTop(s), rn * 10 + 10)];
  const pickReg = (s, r) => { const t = regionNo(qTop(s)); return Math.max(0, t - Math.floor(r() * Math.min(3, t + 1))); };
  // Every 'kill' near your deepest floor; packs count each monster (add: packN on every monster quest, Kyvia 4 Dec 2026).
  const qKill = test => (d, s) => qFoe(d) && qDeep(s, d.f) && test(d.foe, s, d);
  const qInR = (d, q) => d.f >= q.a && d.f <= q.b;
  // def: { id, c: category, ev, n, w: bounty minutes of steady income, g: gate, t: text, m: match(d, s, q),
  //        add(d) amount, u(d) count-once key, sp: spend minutes (n becomes gold), mk(s, r) params, only 'b'|'d', go }
  const QDEFS = [];
  const Q = o => QDEFS.push(o);
  const packN = d => d.foe.pack || 1;
  const qPl = w => /man$/.test(w) ? w.slice(0, -3) + 'men' : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + 'ies' : /(ch|sh|x|Lens)$/.test(w) ? w + 'es' : /(s|Brood|spawn|born)$/.test(w) ? w : w + 's';

  // -- The hunt: named monsters in a region you have reached (the old bounty kinds live on here) --
  // Since home zones (27 Nov 2026) each hunt names one common creature of the family in a region where it lives.
  const huntRegs = (s, fam) => { const top = Math.min(REGIONS - 1, regionNo(qTop(s))), out = []; for (let rn = top; rn >= 0; rn--) if (CREATURES.some(c => c.r === rn && c.fam === fam && c.rar === 'c')) out.push(rn); return out.slice(0, 2); };
  for (const fam of FOES.map(fo => fo.id).concat(['beetle', 'moth', 'crab', 'wick', 'bell', 'tome', 'banner', 'maw', 'foundry', 'nyxling', 'toad', 'coffer', 'cloak', 'stag'])) Q({ id: 'hunt_' + fam, c: 'hunt', ev: 'kill', n: 14, w: 6, g: s => qTop(s) >= 2 && huntRegs(s, fam).length > 0, add: packN,
    mk: (s, r) => { const rs = huntRegs(s, fam); if (!rs.length) return null; const rn = rs[Math.floor(r() * rs.length)], cs = CREATURES.filter(c => c.r === rn && c.fam === fam && c.rar === 'c'), c = cs[Math.floor(r() * cs.length)], [a, b] = regSpan(s, rn); return { a, b, sp: fam, cid: c.id, name: c.name }; },
    m: (d, s, q) => qFoe(d) && (q.cid ? d.foe.cid === q.cid : d.foe.sprite === q.sp) && qInR(d, q), t: q => 'Hunt ' + q.n + ' ' + qPl(q.name) + ' on floors ' + q.a + '–' + q.b });
  BIOMES.forEach((bi, rn) => { if (bi.foe) Q({ id: 'hunt_' + bi.foe.id, c: 'hunt', ev: 'kill', n: 30, w: 6, g: qAt(rn * 10 + 2), add: packN,
    mk: s => { const [a, b] = regSpan(s, rn); return { a, b, sp: bi.foe.id, name: bi.foe.name }; },
    m: (d, s, q) => qFoe(d) && d.foe.sprite === q.sp && qInR(d, q), t: q => 'Hunt ' + q.n + ' ' + qPl(q.name) + ' in ' + bi.name.replace(/^The /, 'the ') }); });
  Q({ id: 'sweep', c: 'hunt', ev: 'kill', n: 60, w: 5, g: qAt(2), add: packN, mk: (s, r) => { const rn = pickReg(s, r), [a, b] = regSpan(s, rn); return { a, b, rname: BIOMES[rn % BIOMES.length].name }; },
    m: (d, s, q) => qMob(d) && qInR(d, q), t: q => 'Clear ' + q.n + ' monsters from ' + q.rname + ' (floors ' + q.a + '–' + q.b + ')' });
  Q({ id: 'old_sweep', c: 'hunt', ev: 'kill', n: 80, w: 5, g: qAt(31), add: packN, mk: (s, r) => { const t = regionNo(qTop(s)), rn = Math.max(0, t - 2 - Math.floor(r() * 3)), [a, b] = regSpan(s, rn); return { a, b, rname: BIOMES[rn % BIOMES.length].name }; },
    m: (d, s, q) => qMob(d) && d.f >= q.a && d.f <= q.b, t: q => 'Travel back up to ' + q.rname + ' and clear ' + q.n + ' monsters there' });

  // -- Fights in the deep (near your deepest floor) --
  Q({ id: 'kill150', c: 'deep', ev: 'kill', n: 150, w: 5, g: qAt(2), add: packN, m: qKill(f => !f.chest), t: q => 'Defeat ' + q.n + ' monsters within ' + QDEEP + ' floors of your deepest' });
  Q({ id: 'kill400', c: 'deep', ev: 'kill', n: 400, w: 6, g: qAt(10), add: packN, m: qKill(f => !f.chest), t: q => 'Defeat ' + q.n + ' monsters within ' + QDEEP + ' floors of your deepest' });
  Q({ id: 'floors', c: 'deep', ev: 'floor', n: 10, w: 5, g: qAt(6), m: (d, s) => qDeep(s, d.f), t: q => 'Clear ' + q.n + ' floors near your deepest' });
  Q({ id: 'newfloor', c: 'deep', ev: 'newfloor', n: 3, w: 6, g: s => qTop(s) >= 6 && qTop(s) <= floorCap(s) && !regionNeed(s, qTop(s) + 1), t: q => 'Push ' + q.n + ' floors deeper than you have ever been' });
  Q({ id: 'gold', c: 'deep', ev: 'gold', n: 0, gm: 40, w: 5, g: qAt(3), m: (d, s) => qDeep(s, d.f), t: q => 'Earn ' + fmtQ(q.n) + ' gold from monsters near your deepest floor' });
  Q({ id: 'packs', c: 'deep', ev: 'kill', n: 4, w: 5, g: qAt(PACK_FLOOR + 2), m: qKill(f => f.pack > 0), t: q => 'Fight off ' + q.n + ' ambushes' });
  Q({ id: 'bigpack', c: 'deep', ev: 'kill', n: 2, w: 6, g: qAt(12), m: qKill(f => f.pack >= 4), t: q => 'Beat ' + q.n + ' ambushes of four monsters' });
  Q({ id: 'specials', c: 'deep', ev: 'kill', n: 25, w: 5, g: qAt(SPECIAL_FLOOR + 3), add: packN, m: qKill(f => !!f.sp && !f.boss), t: q => 'Defeat ' + q.n + ' monsters that wind up special attacks' });
  Q({ id: 'tonicfight', c: 'deep', ev: 'kill', n: 120, w: 5, g: qAt(5), add: packN, m: qKill((f, s, d) => TONICS.some(t => (s.tonic || {})[t.id] > (s.clock || 0))), t: q => 'Defeat ' + q.n + ' monsters while a tonic is working', go: 'store' });
  Q({ id: 'drops', c: 'deep', ev: 'loot', n: 5, w: 5, g: qAt(8), m: (d, s) => qRare(d.it) && qDeep(s, d.f), t: q => 'Find ' + q.n + ' Rare or better gear drops in the deep' });
  Q({ id: 'epicdrop', c: 'deep', ev: 'loot', n: 1, w: 6, g: qAt(20), m: (d, s) => d.it && RAR_I(d.it.rar) >= RAR_I('epic') && qDeep(s, d.f), t: () => 'Find an Epic or better gear drop in the deep' });
  Q({ id: 'beast', c: 'deep', ev: 'beast', n: 1, w: 5, g: qAt(10), t: () => 'Raise a Bestiary mastery one step' });
  Q({ id: 'gild', c: 'deep', ev: 'kill', n: 200, w: 5, g: s => qTop(s) >= 15 && qHas(s, 'rogue'), add: packN, m: qKill((f, s) => !f.chest && qSeated(s, 'rogue')), t: q => 'Defeat ' + q.n + ' monsters with a Rogue in your party' });
  Q({ id: 'necrofight', c: 'deep', ev: 'kill', n: 200, w: 5, g: s => qTop(s) >= 15 && qHas(s, 'necro'), add: packN, m: qKill((f, s) => !f.chest && qSeated(s, 'necro')), t: q => 'Defeat ' + q.n + ' monsters with a Necromancer in your party' });

  // -- Monster tricks: modifiers and special attacks --
  const MODQ = { enrage: ['Enraging', 13], ward: ['Warded', 8], regen: ['Regenerating', 10], venom: ['Venomous', 11], cleave: ['Cleaving', 9], swift: ['Swift', 12] };
  for (const k in MODQ) Q({ id: 'mod_' + k, c: 'tricks', ev: 'kill', n: 8, w: 5, g: qAt(45), add: packN, m: qKill(f => (f.mods || []).includes(k)), t: q => 'Defeat ' + q.n + ' ' + MODQ[k][0] + ' foes' });
  Q({ id: 'shieldkill', c: 'tricks', ev: 'kill', n: 8, w: 5, g: qAt(SHIELD_FLOOR + 3), m: qKill(f => (f.mods || []).includes('shield')), t: q => 'Defeat ' + q.n + ' shielded foes' });
  Q({ id: 'shields', c: 'tricks', ev: 'shield', n: 4, w: 4, g: qAt(SHIELD_FLOOR + 3), t: q => 'Break ' + q.n + ' monster shields with your strikes' });
  const SPQ = { acid: ['Acid Spits', 'Gloop'], dive: ['Dives', 'Flitterwing'], wail: ['Wails', 'Wisp'], mark: ['Death Marks', 'Watcher'], spores: ['Choking Spores', 'Capling'], venombite: ['Venom Bites', 'Gnawer'] };
  // Only offered when that family lives (or wanders) near your deepest floor; every kind in the family uses the attack.
  const SPQ_FAM = { acid: 'slime', dive: 'bat', wail: 'ghost', mark: 'eye', spores: 'shroom', venombite: 'rat' };
  for (const k in SPQ) Q({ id: 'sp_' + k, c: 'tricks', ev: 'special', n: 6, w: 5, g: s => qTop(s) >= SPECIAL_FLOOR + 4 && famsIn(qTop(s) - QDEEP, qTop(s)).has(SPQ_FAM[k]), m: (d, s) => d.sp === k && qDeep(s, d.f), t: q => 'Weather ' + q.n + ' ' + SPQ[k][0] + ' (' + SPQ[k][1] + 's and their kin use them)' });
  Q({ id: 'sp_volley', c: 'tricks', ev: 'special', n: 4, w: 5, g: qAt(SPECIAL_FLOOR + 12), m: (d, s) => d.sp === 'volley' && qDeep(s, d.f), t: q => 'Weather ' + q.n + ' Arrow Volleys from alliance elites' });
  Q({ id: 'shuffles', c: 'tricks', ev: 'shuffle', n: 3, w: 5, g: qAt(SHUFFLE_EVERY + 1), t: q => 'Fight through ' + q.n + ' formation shuffles' });
  Q({ id: 'shufblock', c: 'tricks', ev: 'shufblock', n: 2, w: 6, g: s => qTop(s) > SHUFFLE_EVERY && qHas(s, 'tank'), t: q => 'Block ' + q.n + ' formation shuffles with Shield Wall' });

  // -- Guardians --
  Q({ id: 'farm', c: 'guard', ev: 'kill', n: 3, w: 5, g: qAt(BOSS_EVERY + 1), mk: (s, r) => { const top = qTop(s), bf = Math.max(BOSS_EVERY, Math.floor(top / BOSS_EVERY) * BOSS_EVERY - BOSS_EVERY * Math.floor(r() * 3)); return { a: Math.min(bf, top), b: Math.min(bf, top) }; },
    m: (d, s, q) => qFoe(d) && d.foe.boss && d.f === q.a, t: q => 'Defeat the floor ' + q.a + ' guardian ' + q.n + ' times' });
  Q({ id: 'guard6', c: 'guard', ev: 'kill', n: 6, w: 6, g: qAt(11), m: qKill(f => f.boss), t: q => 'Defeat ' + q.n + ' guardians near your deepest floor' });
  Q({ id: 'guard_rogue', c: 'guard', ev: 'kill', n: 4, w: 6, g: s => qTop(s) >= 11 && qHas(s, 'rogue'), m: qKill((f, s) => f.boss && qSeated(s, 'rogue')), t: q => 'Defeat ' + q.n + ' guardians with a Rogue at your side' });
  Q({ id: 'guard_tank', c: 'guard', ev: 'kill', n: 4, w: 6, g: s => qTop(s) >= 11 && qHas(s, 'tank'), m: qKill((f, s) => f.boss && qSeated(s, 'tank')), t: q => 'Defeat ' + q.n + ' guardians with a Tank holding the line' });
  Q({ id: 'guard_trio', c: 'guard', ev: 'kill', n: 3, w: 6, g: qAt(16), m: qKill((f, s) => f.boss && s.party.filter(Boolean).length <= 3), t: q => 'Defeat ' + q.n + ' guardians with three heroes or fewer' });
  Q({ id: 'guard_mod', c: 'guard', ev: 'kill', n: 3, w: 5, g: qAt(25), m: qKill(f => f.boss && (f.mods || []).length >= 1), t: q => 'Defeat ' + q.n + ' guardians that carry a monster trick' });
  Q({ id: 'oil', c: 'guard', ev: 'oil', n: 1, w: 4, g: qAt(11), t: () => 'Pour a Flask of Lantern Oil in a guardian fight', go: 'store' });
  Q({ id: 'mastery', c: 'guard', ev: 'mastery', n: 1, w: 6, g: s => { const t = regionNo(qTop(s)); for (let r = 0; r <= t; r++) if (((s.mast || {})[r] || 0) !== 7) return true; return false; }, t: () => 'Earn a region mastery star' });

  // -- The regions of Act One: each has its own guardian and its own alliance warband --
  BIOMES.forEach((bi, rn) => {
    const gf = (rn + 1) * 10;
    Q({ id: 'rg_' + rn, c: 'region', ev: 'kill', n: 2, w: 5, g: qAt(gf + 1), m: (d, s) => qFoe(d) && d.foe.boss && d.f === gf, a: gf, t: q => 'Defeat ' + bi.boss.replace(/^The /, 'the ') + ', guardian of ' + bi.name.replace(/^The /, 'the ') + ', ' + q.n + ' times', mk: () => ({ a: gf, b: gf }) });
    Q({ id: 're_' + rn, c: 'region', ev: 'kill', n: 5, w: 5, g: qAt(rn * 10 + 5), m: (d, s) => qFoe(d) && d.foe.elite && regionNo(d.f) === rn, t: q => 'Rout ' + q.n + ' ' + qPl(bi.war.units[0]) + ' and ' + qPl(bi.war.units[1]) + ' in ' + bi.name.replace(/^The /, 'the '), mk: s => { const [a, b] = regSpan(s, rn); return { a, b }; } });
  });

  // -- The Grand War: alliance elites --
  Q({ id: 'elite6', c: 'war', ev: 'kill', n: 6, w: 5, g: qAt(20), m: qKill(f => f.elite), t: q => 'Defeat ' + q.n + ' alliance elites' });
  Q({ id: 'elite15', c: 'war', ev: 'kill', n: 15, w: 7, g: qAt(30), m: qKill(f => f.elite), t: q => 'Defeat ' + q.n + ' alliance elites' });
  const WARQ = { tide: ['Devouring Tide', 4], radiant: ['Ascendancy', 21], covenant: ['Lost Covenant', 31] };
  for (const k in WARQ) Q({ id: 'war_' + k, c: 'war', ev: 'kill', n: 5, w: 5, g: s => qTop(s) >= WARQ[k][1], m: (d, s) => qFoe(d) && d.foe.elite && d.foe.side === k, t: q => 'Defeat ' + q.n + ' soldiers of the ' + WARQ[k][0] });
  Q({ id: 'rivals', c: 'war', ev: 'kill', n: 8, w: 5, g: s => qTop(s) >= 21 && qSide(s), m: (d, s) => qFoe(d) && d.foe.elite && d.foe.side && d.foe.side !== s.hero.side && qDeep(s, d.f), t: q => 'Defeat ' + q.n + ' soldiers of rival alliances' });

  // -- Strange things in the deep --
  Q({ id: 'chests', c: 'odd', ev: 'kill', n: 3, w: 5, g: qAt(5), m: d => d.foe && d.foe.chest, t: q => 'Open ' + q.n + ' treasure chests' });
  Q({ id: 'ghost', c: 'odd', ev: 'ghost', n: 2, w: 5, g: qAt(GHOST_FLOOR + 1), t: q => 'Shatter ' + q.n + ' Ghost Lanterns' });
  Q({ id: 'merchant', c: 'odd', ev: 'merchant', n: 1, w: 5, g: qAt(MERCH_FLOOR + 1), t: () => 'Strike a deal with the wandering merchant' });
  Q({ id: 'goblin', c: 'odd', ev: 'kill', n: 1, w: 5, g: qAt(GOBLIN_FLOOR + 1), m: d => d.foe && d.foe.goblin && !d.foe.world, t: () => 'Catch a Loot Goblin before it flees' });
  Q({ id: 'rescue', c: 'odd', ev: 'kill', n: 1, w: 6, g: qAt(MERCY_FLOOR + 1), m: d => d.foe && d.foe.rescue, t: () => 'Free a captured Mercy Corps companion' });
  Q({ id: 'aid', c: 'odd', ev: 'aid', n: 1, w: 6, g: qAt(MERCY_FLOOR + 1), t: () => 'Heal a wounded Mercy Corps companion' });
  Q({ id: 'locks', c: 'odd', ev: 'lockopen', n: 3, w: 6, g: s => qTop(s) > LOCK_FLOOR && qHas(s, 'rogue'), t: q => 'Pick ' + q.n + ' locks with a Rogue' });
  Q({ id: 'doors', c: 'odd', ev: 'lockopen', n: 2, w: 6, g: s => qTop(s) > LOCK_FLOOR && qHas(s, 'rogue'), m: d => d.k === 'door', t: q => 'Pick open ' + q.n + ' locked doors' });
  Q({ id: 'lockbox', c: 'odd', ev: 'lockopen', n: 2, w: 6, g: s => qTop(s) > LOCK_FLOOR && qHas(s, 'rogue'), m: d => d.k === 'chest', t: q => 'Pick open ' + q.n + ' locked chests' });
  Q({ id: 'revive', c: 'odd', ev: 'revive', n: 3, w: 4, g: s => qTop(s) >= 6 && qHas(s, 'healer'), t: q => 'Lift ' + q.n + ' fallen heroes back up with Lantern Hymn' });

  // -- Heroes' abilities --
  const ABQ = { tank: ['wall', 15], healer: ['hymn', 15], rogue: ['stab', 25], mage: ['storm', 15], necro: ['raise', 12], paladin: ['oath', 15], ranger: ['volley', 20], bard: ['crescendo', 12] };
  for (const c in ABQ) Q({ id: 'cast_' + c, c: 'skill', ev: 'cast', n: ABQ[c][1], w: 4, g: s => qTop(s) >= 3 && qHas(s, c), m: d => d.cls === c, t: q => 'Use ' + CLASSES[c].ability.name + ' ' + q.n + ' times' });
  Q({ id: 'cast_any', c: 'skill', ev: 'cast', n: 40, w: 4, g: qAt(3), t: q => 'Use hero abilities ' + q.n + ' times' });
  Q({ id: 'spec', c: 'skill', ev: 'spec', n: 5, w: 4, g: s => Object.keys(s.skills || {}).length > 0, t: q => 'Use your hero’s learned skills ' + q.n + ' times' });
  Q({ id: 'learn', c: 'skill', ev: 'learn', n: 1, w: 5, g: s => { const c = heroCls(s); return (SKILL_TREES[c] || []).some((br, b) => br.s.some((k, t) => canLearn(s, c + '.' + b + '.' + t) === 'ok')); }, t: () => 'Learn a new rank on your skill tree' });
  Q({ id: 'kup', c: 'skill', ev: 'kup', n: 1, w: 5, g: s => KINDLE_UPS.some(u => { const c = kupCost(s, u.id); return c && (s.kindling || 0) >= c; }), t: () => 'Spend Kindling on a Kindling upgrade' });
  Q({ id: 'rekindle', c: 'skill', ev: 'rekindle', n: 1, w: 7, g: s => canUse(s, 'rekindle') && qTop(s) >= REKINDLE_FLOOR + 10, t: () => 'Rekindle for Embers and Kindling' });

  // -- Store and supplies --
  Q({ id: 'tonic', c: 'store', ev: 'tonic', n: 2, w: 4, g: qAt(3), t: q => 'Drink ' + q.n + ' tonics', go: 'store' });
  Q({ id: 'tonic_war', c: 'store', ev: 'tonic', n: 2, w: 4, g: qAt(8), m: d => ['t_fury', 't_bark', 't_mend', 't_keen'].includes(d.id), t: q => 'Drink ' + q.n + ' battle tonics (Fury, Ironbark, Mender’s or Keen-Eye)', go: 'store' });
  Q({ id: 'tonic_ink', c: 'store', ev: 'tonic', n: 1, w: 4, g: qAt(8), m: d => d.id === 't_xp', t: () => 'Drink a Scholar’s Ink and learn from the fights', go: 'store' });
  Q({ id: 'draught', c: 'store', ev: 'draught', n: 1, w: 4, g: qAt(6), t: () => 'Drink a Campfire Draught to make a field camp', go: 'store' });
  Q({ id: 'storespend', c: 'store', ev: 'spend', n: 0, sp: 20, w: 4, g: qAt(3), m: d => d.k === 'store', add: d => d.g, t: q => 'Spend ' + fmtQ(q.n) + ' gold at Old Thessaly’s Store', go: 'store' });

  // -- The Armorer --
  Q({ id: 'upgrade', c: 'armor', ev: 'upgrade', n: 5, w: 5, g: qUse('gear'), m: (d, s) => !d.wb && qFresh(s, d.it), t: q => 'Upgrade gear from the deep ' + q.n + ' times', go: 'armor' });
  Q({ id: 'upspend', c: 'armor', ev: 'spend', n: 0, sp: 30, w: 5, g: qUse('gear'), m: d => d.k === 'armor', add: d => d.g, t: q => 'Spend ' + fmtQ(q.n) + ' gold upgrading gear', go: 'armor' });
  Q({ id: 'merge', c: 'armor', ev: 'merge', n: 3, w: 5, g: qUse('gear'), m: (d, s) => qFresh(s, d.a), t: q => 'Merge gear from the deep ' + q.n + ' times', go: 'armor' });
  Q({ id: 'mergeok', c: 'armor', ev: 'merge', n: 2, w: 6, g: qUse('gear'), m: (d, s) => d.ok && qFresh(s, d.a), t: q => 'Merge gear successfully ' + q.n + ' times', go: 'armor' });
  Q({ id: 'mergerare', c: 'armor', ev: 'merge', n: 2, w: 6, g: qAt(12), m: (d, s) => qRare(d.a) && qFresh(s, d.a), t: q => 'Merge ' + q.n + ' pairs of Rare or better gear', go: 'armor' });
  Q({ id: 'merge3', c: 'armor', ev: 'merge', n: 1, w: 6, g: qAt(15), m: (d, s) => d.ok && d.to >= 3 && qFresh(s, d.a), t: () => 'Merge a piece up to +3 or higher', go: 'armor' });
  Q({ id: 'shopmerge', c: 'armor', ev: 'merge', n: 2, w: 5, g: qUse('gear'), m: (d, s) => d.shop && qFresh(s, d.a), t: q => 'Merge gear ' + q.n + ' times at the Armorer’s counter', go: 'armor' });
  Q({ id: 'smelt', c: 'armor', ev: 'smelt', n: 10, w: 4, g: qUse('gear'), m: (d, s) => qFresh(s, d.it), t: q => 'Scrap ' + q.n + ' pieces of deep gear for gold at the Armorer', go: 'armor' });
  Q({ id: 'reforge', c: 'armor', ev: 'reforge', n: 2, w: 5, g: qNP, t: q => 'Reforge ' + q.n + ' pieces at the Armorer', go: 'armor' });
  Q({ id: 'mythicup', c: 'armor', ev: 'upgrade', n: 1, w: 6, g: s => s.bag.some(it => it.wb != null && it.up < UP_MAX && (shardsOf(s)[it.wb] || 0) >= wbUpCost(it)), m: d => d.wb, t: () => 'Upgrade a Mythic boss piece with its shards', go: 'armor' });

  // -- The Enchanter --
  Q({ id: 'salvage', c: 'ench', ev: 'salvage', n: 10, w: 4, g: qUse('gear'), m: (d, s) => qFresh(s, d.it), t: q => 'Scrap ' + q.n + ' pieces of deep gear for Dust', go: 'ench' });
  Q({ id: 'salvrare', c: 'ench', ev: 'salvage', n: 3, w: 4, g: qAt(10), m: (d, s) => qRare(d.it) && qFresh(s, d.it), t: q => 'Scrap ' + q.n + ' Rare or better pieces for Dust', go: 'ench' });
  Q({ id: 'ench', c: 'ench', ev: 'ench', n: 2, w: 5, g: qAt(8), t: q => 'Move ' + q.n + ' enchants onto other gear', go: 'ench' });
  Q({ id: 'enchshop', c: 'ench', ev: 'ench', n: 2, w: 5, g: qAt(8), m: d => !d.field, t: q => 'Move ' + q.n + ' enchants at the Enchanter’s counter', go: 'ench' });
  Q({ id: 'enchhi', c: 'ench', ev: 'ench', n: 1, w: 6, g: qAt(25), m: d => d.t >= 3, t: () => 'Move an enchant of tier III or higher', go: 'ench' });
  Q({ id: 'enchlucky', c: 'ench', ev: 'ench', n: 1, w: 6, g: qAt(15), m: d => d.boost, t: () => 'Win a lucky tier boost at the Enchanter', go: 'ench' });
  Q({ id: 'enchfield', c: 'ench', ev: 'ench', n: 1, w: 5, g: qAt(8), m: d => d.field, t: () => 'Move an enchant in the field, away from the Enchanter' });
  Q({ id: 'press', c: 'ench', ev: 'press', n: 50, w: 5, g: qNP, t: q => 'Press ' + q.n + ' Dust at the Dust Press', go: 'ench' });

  // -- Training --
  Q({ id: 'trainspend', c: 'train', ev: 'spend', n: 0, sp: 30, w: 5, g: qAt(2), m: d => d.k === 'train', add: d => d.g, t: q => 'Spend ' + fmtQ(q.n) + ' gold training your party' });
  Q({ id: 'trainyou', c: 'train', ev: 'train', n: 10, w: 5, g: qAt(2), m: d => d.id === 'you', add: d => d.n, t: q => 'Raise your own hero ' + q.n + ' power levels' });
  Q({ id: 'traintop', c: 'train', ev: 'train', n: 20, w: 5, g: qAt(4), m: d => d.top, add: d => d.n, t: q => 'Raise your strongest heroes ' + q.n + ' power levels in all' });
  Q({ id: 'traindust', c: 'train', ev: 'train', n: 1, w: 5, g: s => npTier(s) >= 2 && ['mage', 'necro', 'healer'].some(c => qHas(s, c)), m: d => d.dust > 0, t: () => 'Train a spellcaster past power level 100 (Dust training)' });
  Q({ id: 'dummy', c: 'train', ev: 'dummy', n: 1, w: 3, g: qAt(3), t: () => 'Test your party on the damage test dummy', go: 'dummy' });

  // -- The Guild Hall and the Players Guild --
  Q({ id: 'hire', c: 'guild', ev: 'hire', n: 1, w: 5, g: qUse('guild'), t: () => 'Hire a companion at the Guild Hall', go: 'guild' });
  Q({ id: 'hireshort', c: 'guild', ev: 'hire', n: 1, w: 5, g: qUse('guild'), m: d => d.kind === 'short', t: () => 'Take a hire on a short contract', go: 'guild' });
  Q({ id: 'hirerare', c: 'guild', ev: 'hire', n: 1, w: 5, g: qUse('guild'), m: d => ['rare', 'epic', 'legendary'].includes(d.rar), t: () => 'Hire a Rare or better companion', go: 'guild' });
  Q({ id: 'reroll', c: 'guild', ev: 'reroll', n: 1, w: 4, g: qUse('guild'), t: () => 'Call new faces to the Guild Hall (reroll the offers)', go: 'guild' });
  Q({ id: 'hirespend', c: 'guild', ev: 'spend', n: 0, sp: 40, w: 5, g: qUse('guild'), m: d => d.k === 'guild', add: d => d.g, t: q => 'Spend ' + fmtQ(q.n) + ' gold on Guild Hall hires', go: 'guild' });
  Q({ id: 'guest', c: 'guild', ev: 'guest', n: 2, w: 5, g: qOn('guild'), u: d => d.id, t: q => 'Recruit ' + q.n + ' other players’ heroes from the Players Guild', go: 'guild' });

  // -- The Ember Ring (PvP) --
  Q({ id: 'duel3', c: 'ring', ev: 'duel', n: 3, w: 6, g: qOn('ring'), u: d => d.id, t: q => 'Battle ' + q.n + ' different players in the Ember Ring', go: 'ring' });
  Q({ id: 'duel5', c: 'ring', ev: 'duel', n: 5, w: 5, g: qOn('ring'), t: q => 'Fight ' + q.n + ' times in the Ember Ring', go: 'ring' });
  Q({ id: 'win2', c: 'ring', ev: 'duel', n: 2, w: 6, g: qOn('ring'), m: d => d.win, t: q => 'Win ' + q.n + ' fights in the Ember Ring', go: 'ring' });
  Q({ id: 'winup', c: 'ring', ev: 'duel', n: 1, w: 6, g: qOn('ring'), m: d => d.win && d.up, t: () => 'Beat a player rated higher than you in the Ring', go: 'ring' });
  Q({ id: 'winedge', c: 'ring', ev: 'duel', n: 1, w: 6, g: qOn('ring'), m: d => d.win && d.edge > 0, t: () => 'Win a Ring fight marked You are favored', go: 'ring' });
  Q({ id: 'wincounter', c: 'ring', ev: 'duel', n: 1, w: 7, g: qOn('ring'), m: d => d.win && d.edge < 0, t: () => 'Win a Ring fight marked Tough fight', go: 'ring' });
  Q({ id: 'duelcls', c: 'ring', ev: 'duel', n: 3, w: 5, g: qOn('ring'), m: d => !!d.cls, u: d => d.cls, t: q => 'Duel heroes of ' + q.n + ' different classes', go: 'ring' });
  Q({ id: 'wineven', c: 'ring', ev: 'duel', n: 1, w: 5, g: qOn('ring'), m: d => d.win && d.even, t: () => 'Win an Even match in the Ring', go: 'ring' });
  Q({ id: 'ringskill', c: 'ring', ev: 'ringskill', n: 1, w: 5, g: qOn('ring'), t: () => 'Learn or rank up a Ring skill with Laurels', go: 'ring' });
  Q({ id: 'ringkit', c: 'ring', ev: 'ringkit', n: 1, w: 5, g: qOn('ring'), t: () => 'Buy, forge or upgrade a piece of Ring gear', go: 'ring' });
  Q({ id: 'ringdef', c: 'ring', ev: 'ringdef', n: 2, w: 5, g: qOn('ring'), t: q => 'Have your hero beat ' + q.n + ' challengers while it guards the Ring', go: 'ring' });

  // -- The Trading Post --
  // v148 (Kyvia, 30 Nov 2026): at high income an hour of gold was more than anything listed, so the quest could never be
  // done. The target is now about 10 minutes of gold (older quests are cut down to that too), and never above the
  // priciest listing the player saw when buying (d.top, sent by the Market).
  const MBUY_MIN = 10;
  // v173 (Kyvia, Discord 9 Dec 2026: "Market quests are impossible... No one is in NP+2 to buy/sell with"): each NP+
  // tier has its own Market, so in a thin tier nobody can buy from you or sell to you. Market quests only roll in an
  // NP+ tier when the last Market visit (within MKT_SEEN_MS) showed another player's listing in that tier. Normal
  // (tier 0) is unchanged. ui.js loadMarket fills s.mktSeen = { np, at }.
  // Open Market (1 Jan 2027): with nothing for this hero to buy but earlier tiers able to buy from them, the visit is kept
  // with no: 1, which allows the selling quest only.
  const MKT_SEEN_MS = 3 * 864e5;
  const mktPeers = s => !npTier(s) || !!(s.mktSeen && s.mktSeen.np === npTier(s) && !!s.mktSeen.hc === !!s.hc && (s.clock || Date.now()) - s.mktSeen.at < MKT_SEEN_MS);
  const MKT_CAP_H = 4; // same number as infra/lambda/opencap.js
  Q({ id: 'mbuy', c: 'market', ev: 'mbuy', n: 1, w: 5, g: s => qOn('buy')(s) && mktPeers(s) && !(npTier(s) && s.mktSeen.no), mk: s => ({ mn: Math.max(1, Math.round(pipRate(s) * MBUY_MIN)) }), m: (d, s, q) => d.g >= Math.min((q && q.mn) || Infinity, Math.max(1, pipRate(s) * MBUY_MIN), d.top > 0 ? d.top : Infinity), t: q => q.mn ? 'Buy a piece of gear worth ' + fmtQ(q.mn) + '+ gold on the Market (or the priciest one listed)' : 'Buy a piece of gear on the Market (worth about 10 minutes of your gold, or the priciest one listed)', go: 'market' });
  Q({ id: 'msold', c: 'market', ev: 'msold', n: 1, w: 6, g: s => qOn('sell')(s) && mktPeers(s), t: () => 'Make a sale on the Market (gear, boss shards or Sigils)', go: 'market' });

  // -- World boss weekends and the Rift Gate --
  const wbOpen = s => { const now = s.clock || Date.now(), w = wbWindow(now); return QCTX.on && canUse(s, 'boss') && now >= w.start && w.end - now > 3 * 3600e3; };
  Q({ id: 'wb2', c: 'boss', ev: 'assault', n: 2, w: 6, g: wbOpen, m: d => !d.gob, t: q => 'Join ' + q.n + ' assaults on the world boss', go: 'boss' });
  Q({ id: 'wb4', c: 'boss', ev: 'assault', n: 4, w: 7, g: wbOpen, m: d => !d.gob, t: q => 'Join ' + q.n + ' assaults on the world boss', go: 'boss' });
  Q({ id: 'rift', c: 'boss', ev: 'legend', n: 1, w: 6, g: s => (s.wbTok || 0) >= WB_TOKEN_COST, t: () => 'Trade Rift tokens for a Mythic piece at the Rift Gate', go: 'rift' });

  // -- NP+ only: Pip the Dicer, Gulp the Hoard Mimic, the Golden Loot Goblin, Hold works --
  Q({ id: 'pip_pouch', c: 'pip', ev: 'crate', n: 2, w: 5, g: qNP, m: d => d.id === 'pouch', t: q => 'Open ' + q.n + ' Cloth Pouches at Pip’s wagon', go: 'pip' });
  Q({ id: 'pip_coffer', c: 'pip', ev: 'crate', n: 1, w: 5, g: qNP, m: d => d.id === 'coffer', t: () => 'Gamble on an Iron Coffer with Pip', go: 'pip' });
  Q({ id: 'pip_casket', c: 'pip', ev: 'crate', n: 1, w: 6, g: qNP, m: d => d.id === 'casket', t: () => 'Roll the dice on a Gilded Casket with Pip', go: 'pip' });
  Q({ id: 'pip_any', c: 'pip', ev: 'crate', n: 3, w: 5, g: qNP, t: q => 'Open ' + q.n + ' of Pip’s crates', go: 'pip' });
  Q({ id: 'pip_spend', c: 'pip', ev: 'spend', n: 0, sp: 60, w: 6, g: qNP, m: d => d.k === 'pip', add: d => d.g, t: q => 'Spend ' + fmtQ(q.n) + ' gold at Pip’s wagon', go: 'pip' });
  Q({ id: 'gulp3', c: 'gulp', ev: 'morsel', n: 3, w: 5, g: s => qNP(s) && QCTX.on, add: d => d.n, t: q => 'Feed Gulp the Hoard Mimic ' + q.n + ' morsels', go: 'gulp' });
  Q({ id: 'gulp6', c: 'gulp', ev: 'morsel', n: 6, w: 6, g: s => qNP(s) && QCTX.on, add: d => d.n, t: q => 'Feed Gulp ' + q.n + ' morsels', go: 'gulp' });
  Q({ id: 'gulpburp', c: 'gulp', ev: 'burp', n: 1, w: 6, g: s => qNP(s) && QCTX.on, t: () => 'Feed Gulp until it coughs something up', go: 'gulp' });
  Q({ id: 'goldgob', c: 'gulp', ev: 'assault', n: 1, w: 6, g: s => qNP(s) && QCTX.on && QCTX.gob, m: d => d.gob, t: () => 'Join an assault on the Golden Loot Goblin' });
  Q({ id: 'works', c: 'pip', ev: 'reno', n: 1, w: 6, g: s => qNP(s) && RENOS.some(x => !(s.reno || {})[x.id] && renoCost(s, x.id) <= s.gold * 2), t: () => 'Build a new work in the Hold', go: 'works' });


  // -- Fighting well: no falls, dodges, staying power --
  Q({ id: 'clean5', c: 'tactics', ev: 'floor', n: 5, w: 6, g: qAt(10), m: (d, s) => d.clean && qDeep(s, d.f), t: q => 'Clear ' + q.n + ' floors near your deepest without a hero falling' });
  Q({ id: 'cleanboss', c: 'tactics', ev: 'kill', n: 3, w: 6, g: qAt(16), m: (d, s) => qFoe(d) && d.foe.boss && d.clean && qDeep(s, d.f), t: q => 'Defeat ' + q.n + ' guardians without a hero falling' });
  Q({ id: 'lantern', c: 'tactics', ev: 'kill', n: 3, w: 6, g: qAt(16), m: (d, s) => qFoe(d) && d.foe.boss && d.spare >= 10 && qDeep(s, d.f), t: q => 'Defeat ' + q.n + ' guardians with 10 or more seconds of lantern to spare' });
  Q({ id: 'dodge', c: 'tactics', ev: 'dodge', n: 30, w: 4, g: qAt(6), t: q => 'Have your heroes dodge or block ' + q.n + ' blows' });
  Q({ id: 'minion', c: 'tactics', ev: 'minionhit', n: 30, w: 4, g: s => qTop(s) >= 6 && qHas(s, 'necro'), t: q => 'Let raised skeletons take ' + q.n + ' blows for the party' });
  Q({ id: 'cc', c: 'tactics', ev: 'cc', n: 10, w: 4, g: qAt(SPECIAL_FLOOR + 6), t: q => 'Fight on through ' + q.n + ' stuns or disarms' });
  Q({ id: 'dots', c: 'tactics', ev: 'dot', n: 15, w: 4, g: qAt(SPECIAL_FLOOR + 6), t: q => 'Fight on through ' + q.n + ' burns or poisonings' });
  Q({ id: 'cleanse', c: 'tactics', ev: 'cleanse', n: 4, w: 4, g: s => qTop(s) >= SPECIAL_FLOOR + 6 && qHas(s, 'healer'), t: q => 'Wash away burns and poison with Lantern Hymn ' + q.n + ' times' });
  Q({ id: 'sneak', c: 'tactics', ev: 'kill', n: 10, w: 4, g: qAt(8), add: packN, m: qKill(f => f.ambush > 0), t: q => 'Defeat ' + q.n + ' monsters that sneak up on your back line' });
  Q({ id: 'storm', c: 'tactics', ev: 'kill', n: 30, w: 5, g: s => qTop(s) >= 6 && qHas(s, 'mage'), add: packN, m: qKill((f, s) => !f.chest && s.party.some(id => id && memberById(id).cls === 'mage' && abilityActive(s, id, s.clock))), t: q => 'Defeat ' + q.n + ' monsters while Ember Storm burns' });
  Q({ id: 'bones', c: 'tactics', ev: 'kill', n: 30, w: 5, g: s => qTop(s) >= 6 && qHas(s, 'necro'), add: packN, m: qKill((f, s) => !f.chest && s.minions.some(x => x.hp > 0)), t: q => 'Defeat ' + q.n + ' monsters while skeletons fight beside you' });
  // -- More from the deep and the war --
  Q({ id: 'trial', c: 'war', ev: 'kill', n: 10, w: 6, g: qAt(20), m: (d, s) => qFoe(d) && d.foe.elite && regionNo(d.f) === regionNo(qTop(s)), t: q => 'Defeat ' + q.n + ' alliance elites in your deepest region' });
  Q({ id: 'elitemod', c: 'war', ev: 'kill', n: 3, w: 6, g: qAt(32), m: qKill(f => f.elite && (f.mods || []).length > 0), t: q => 'Defeat ' + q.n + ' alliance elites that carry a monster trick' });
  Q({ id: 'shieldboss', c: 'guard', ev: 'kill', n: 2, w: 5, g: qAt(16), m: qKill(f => f.boss && (f.mods || []).includes('shield')), t: q => 'Defeat ' + q.n + ' shielded guardians' });
  Q({ id: 'elitepack', c: 'war', ev: 'kill', n: 1, w: 6, g: qAt(20), m: qKill(f => f.pack > 0 && f.elite), t: () => 'Beat an ambush led by an alliance elite' });
  Q({ id: 'oldguard', c: 'guard', ev: 'kill', n: 3, w: 5, g: qAt(41), m: (d, s) => qFoe(d) && d.foe.boss && d.f <= qBack(s), t: (q, s) => 'Go back and defeat ' + q.n + ' guardians ' + (s ? 'on floors 5–' + qBack(s) : '30 or more floors before your deepest') });
  Q({ id: 'guestwin', c: 'guild', ev: 'kill', n: 3, w: 5, g: qOn('guild'), m: qKill((f, s) => f.boss && s.party.some(id => id && isGuest(s, id))), t: q => 'Defeat ' + q.n + ' guardians with another player’s hero in your party', go: 'guild' });
  Q({ id: 'npmark', c: 'tricks', ev: 'kill', n: 10, w: 6, g: s => npTier(s) >= NP_MARK_TIER, add: packN, m: qKill(f => (f.mods || []).some(k => NP_MOD_KEYS.includes(k))), t: q => 'Defeat ' + q.n + ' foes that carry Riftfall marks' });
  Q({ id: 'ringtop', c: 'ring', ev: 'duel', n: 1, w: 5, g: qOn('ring'), m: d => d.top10, t: () => 'Fight a player from the top ten of the Ring standings', go: 'ring' });
  Q({ id: 'bagup', c: 'skill', ev: 'bag', n: 1, w: 5, g: s => (s.bagUps || 0) < BAG_UPS_MAX && (s.kindling || 0) >= bagUpCost(s), t: () => 'Spend Kindling to make your pack bigger' });
  Q({ id: 'dustspend', c: 'ench', ev: 'dustspend', n: 0, ds: 1, w: 5, g: qAt(10), add: d => d.n, t: q => 'Spend ' + fmtQ(q.n) + ' Dust moving enchants', go: 'ench' });
  Q({ id: 'tonic_luck', c: 'store', ev: 'tonic', n: 1, w: 4, g: qAt(5), m: d => d.id === 't_gold' || d.id === 't_loot', t: () => 'Drink a Prospector’s Luck or a Seeker’s Charm', go: 'store' });
  Q({ id: 'deco', c: 'pip', ev: 'deco', n: 1, w: 5, g: s => qNP(s) && DECOS.some(x => !(s.reno || {})[x.id] && renoCost(s, x.id) <= s.gold * 2), t: () => 'Add a decoration to the Hold', go: 'works' });

  // -- Daily only: the old quick ones (Sigil rewards, so a fast tap counts the same as a slow one) --
  Q({ id: 'd_kills', c: 'deep', ev: 'kill', n: 400, only: 'd', g: () => true, add: packN, m: d => qFoe(d) && !d.foe.chest, t: q => 'Defeat ' + q.n + ' monsters' });
  Q({ id: 'd_boss', c: 'guard', ev: 'kill', n: 12, only: 'd', g: qAt(5), m: d => qFoe(d) && d.foe.boss, t: q => 'Defeat ' + q.n + ' guardians' });
  Q({ id: 'd_crits', c: 'skill', ev: 'crit', n: 150, only: 'd', g: () => true, t: q => 'Land ' + q.n + ' critical hits' });
  Q({ id: 'd_chests', c: 'odd', ev: 'kill', n: 5, only: 'd', g: qAt(5), m: d => d.foe && d.foe.chest, t: q => 'Open ' + q.n + ' treasure chests' });
  Q({ id: 'd_tapboss', c: 'skill', ev: 'click', n: 60, only: 'd', g: qAt(5), m: d => d.boss, t: q => 'Strike guardians ' + q.n + ' times with your lantern' });
  Q({ id: 'd_clicks', c: 'skill', ev: 'click', n: 250, only: 'd', g: () => true, t: q => 'Strike ' + q.n + ' times with your lantern' });

  const QBY = {}; for (const d of QDEFS) QBY[d.id] = d;
  const fmtQ = n => Math.round(n).toLocaleString('en-US');
  // Gear quests only count gear from near your deepest floor (qFresh). v165 (Kyvia, Discord 6 Dec 2026: "Merge 2 pairs of
  // Rare or better gear" never counted; she was merging pieces from 30+ floors above her deepest): the text now says the
  // item level a piece needs (the gear window shows "item level N" on NP+ gear, "found on floor N" otherwise).
  const Q_FRESH = ['upgrade', 'merge', 'mergeok', 'mergerare', 'merge3', 'shopmerge', 'smelt', 'salvage', 'salvrare'];
  const qFreshLv = s => npIlvl(s, Math.max(1, qTop(s) - 20));
  const qText = (q, s) => { const d = QBY[q.id]; if (!d) return 'A bounty'; const t = typeof d.t === 'function' ? d.t(q, s) : d.t;
    return s && Q_FRESH.includes(q.id) ? t + (npTier(s) ? ' (item level ' + qFreshLv(s) + '+)' : ' (found on floor ' + qFreshLv(s) + ' or deeper)') : t; };
  const qGate = (s, d) => { try { return !!d.g(s); } catch (e) { return false; } };
  // Gold-sized quests: 'sp' = spend that many minutes of steady income, 'gm' = earn that many minutes of it.
  const qSize = (s, d, kind) => {
    const k = kind === 'd' && !d.only && typeof d.n === 'number' && d.n >= 10 ? QDAILY_X : 1;
    if (d.ds) return Math.max(10, Math.round((20 + qTop(s) * 0.6) * (kind === 'd' ? QDAILY_X : 1)));
    if (d.sp || d.gm) return Math.max(10, Math.round(pipRate(s) * 60 * (d.sp || d.gm) * (kind === 'd' ? QDAILY_X : 1)));
    return Math.max(1, Math.round((typeof d.n === 'function' ? d.n(s) : d.n) * k));
  };
  // Picks k quests: a category not already on show, then a kind in it the hero has not seen lately.
  function pickQuests(s, kind, k, seed, avoid) {
    const r = bountyRng(seed), hist = s.qh || [], seen = id => { const i = hist.lastIndexOf(id); return i < 0 ? -1 : i; };
    const usedC = new Set(), usedI = new Set(avoid || []), out = [];
    let pool = QDEFS.filter(d => (kind === 'd' ? d.only !== 'b' : !d.only) && !usedI.has(d.id) && qGate(s, d));
    if (kind === 'd') { const dl = pool.filter(d => d.only === 'd'); if (dl.length) pool = pool.filter(d => d.only !== 'd').concat(dl); }
    for (const a of avoid || []) { const d = QBY[a]; if (d) usedC.add(d.c); }
    while (out.length < k && pool.length) {
      let cats = [...new Set(pool.map(d => d.c))].filter(c => !usedC.has(c));
      if (!cats.length) cats = [...new Set(pool.map(d => d.c))];
      const c = cats[Math.floor(r() * cats.length)];
      const inC = pool.filter(d => d.c === c), fresh = inC.filter(d => seen(d.id) < 0);
      // never seen first; otherwise the one seen longest ago
      const d = fresh.length ? fresh[Math.floor(r() * fresh.length)] : inC.slice().sort((x, y) => seen(x.id) - seen(y.id))[0];
      pool = pool.filter(x => x !== d); usedC.add(c);
      const p = d.mk ? d.mk(s, r) : {};
      if (!p) continue;
      out.push(Object.assign({ id: d.id, n: qSize(s, d, kind), have: 0 }, p));
    }
    s.qh = hist.concat(out.map(q => q.id)).slice(-QH_MAX);
    return out;
  }
  // Every live quest: this window's bounties and today's quests.
  function qLive(s) {
    const out = [];
    if (s.bounty && Array.isArray(s.bounty.list) && s.bounty.w === bountyWin()) out.push(...s.bounty.list);
    if (s.daily && Array.isArray(s.daily.q) && s.daily.day === questDay()) out.push(...s.daily.q);
    if (s.weekly && Array.isArray(s.weekly.q) && s.weekly.w === weekNo()) out.push(...s.weekly.q);
    return out;
  }
  function qEv(s, ev, d) {
    if (!s || !s.stats) return;
    d = d || {};
    for (const q of qLive(s)) {
      if (q.got || q.have >= q.n) continue;
      const def = QBY[q.id] || WBY[q.id]; if (!def || def.ev !== ev) continue;
      try { if (def.m && !def.m(d, s, q)) continue; } catch (e) { continue; }
      let add = def.add ? def.add(d, s, q) : (d.n || 1);
      if (def.u) { const key = String(def.u(d)); q.ids = q.ids || []; if (q.ids.includes(key)) continue; q.ids.push(key); add = 1; }
      if (add > 0) q.have = Math.min(q.n, q.have + add);
    }
  }
  const qSpend = (s, k, g) => { if (g > 0) qEv(s, 'spend', { k, g }); };

  // Daily quests: three a day, picked for your hero, Sigil rewards through the server (POST /sigils/earn).
  function questState(s) {
    const day = questDay();
    if (!s.daily || s.daily.day !== day) {
      const avoid = s.bounty && Array.isArray(s.bounty.list) ? s.bounty.list.map(b => b.id).filter(Boolean) : [];
      s.daily = { day, got: 0, q: s.hero ? pickQuests(s, 'd', 3, 'd:' + day + ':' + ((s.hero && s.hero.name) || '') + ':' + (s.created || 0), avoid) : [] };
    }
    if (!Array.isArray(s.daily.q)) // a day that began on an older build
      return dailyQuests(day).map((q, i) => { const have = Math.max(0, (s.stats[q.stat] || 0) - ((s.daily.base || {})[q.stat] || 0)); return { i, id: q.id, text: q.text.replace('{n}', q.n.toLocaleString('en-US')), have: Math.min(have, q.n), n: q.n, done: have >= q.n, got: !!(s.daily.got & (1 << i)) }; });
    return s.daily.q.map((q, i) => ({ i, id: q.id, c: (QBY[q.id] || {}).c, go: (QBY[q.id] || {}).go, text: qText(q, s), have: Math.min(q.have, q.n), n: q.n, done: q.have >= q.n, got: !!(s.daily.got & (1 << i)) }));
  }

  // ---------- Bounty board (John, 2026-11-24; quest book 26 Nov 2026) ----------
  // Three bounties at a time, fresh every BOUNTY_HOURS, built for your hero. Finished bounties left unclaimed are paid
  // out when the board turns over.
  const LEGACY_B = { hunt: b => 'hunt_' + b.sp, region: () => 'sweep', guardian: () => 'farm', chest: () => 'chests', elite: () => 'elite6', shield: () => 'shields' };
  function makeBounties(s, w) {
    const avoid = s.daily && Array.isArray(s.daily.q) && s.daily.day === questDay() ? s.daily.q.map(q => q.id) : [];
    return pickQuests(s, 'b', 3, w + ':' + ((s.hero && s.hero.name) || '') + ':' + (s.created || 0), avoid);
  }
  function bountyReward(s, b) {
    const def = QBY[b.id] || {}, mins = def.w || 4;
    // Hotfix (Kyvia, Discord 26 Nov 2026): the gold used live away income, so swapping a Gold Find hero in just before
    // claiming raised it by about a billion. It now uses the same slow dive-income average as Pip's prices (pipRate).
    return { gold: Math.max(50, Math.round(pipRate(s) * 60 * mins)), dust: Math.round(3 + (s.maxFloor || 1) * 0.3) };
  }
  // Rolls the board over when the window changes (paying out finished, unclaimed bounties) and returns it.
  function bountyState(s, now) {
    const w = bountyWin(now);
    if ((s.maxFloor || 1) < BOUNTY_FLOOR) return { w, list: [], locked: true };
    if (s.bounty && Array.isArray(s.bounty.list)) for (const b of s.bounty.list) if (!b.id && b.k && LEGACY_B[b.k]) { b.id = LEGACY_B[b.k](b); if (!QBY[b.id]) b.id = 'sweep'; }
    if (!s.bounty || s.bounty.w !== w) {
      const paid = [];
      if (s.bounty && Array.isArray(s.bounty.list)) for (const b of s.bounty.list) if (b.have >= b.n && !b.got) paid.push(claimBounty(s, b));
      s.bounty = { w, list: makeBounties(s, w) };
      if (paid.length) s.bounty.paid = paid;
    }
    return s.bounty;
  }
  function claimBounty(s, b, rng) {
    const rw = bountyReward(s, b); b.got = 1;
    s.gold += rw.gold; s.dust = (s.dust || 0) + rw.dust; s.stats.bounties = (s.stats.bounties || 0) + 1;
    s.stats.bountyGold = (s.stats.bountyGold || 0) + rw.gold; qEv(s, 'bounty');
    if ((rng || Math.random)() < 0.25) { const t = TONICS[Math.floor((rng || Math.random)() * TONICS.length)]; s.items[t.id] = (s.items[t.id] || 0) + 1; rw.tonic = t.name; }
    return rw;
  }
  function claimBountyAt(s, i, now) { const st = bountyState(s, now), b = st.list[i]; if (!b || b.got || b.have < b.n) return null; return claimBounty(s, b); }
  const bountyText = (b, s) => qText(b, s);
  // ---------- Weekly goals (v175, John, 23 Dec 2026: "weekly goals are good as well") ----------
  // Three goals a week, Monday to Sunday UTC: one fight, one for the Hold, one journey. All can be done alone. Each pays
  // WEEK_MIN minutes of steady income (small enough that claiming all three at once stays inside the server's gold check)
  // and Dust; all three also pay WEEK_KIND Kindling. Finished goals left unclaimed are paid when the week turns.
  const WEEK_MIN = 15, WEEK_KIND = 8;
  const weekNo = (t = Date.now()) => Math.floor((Math.floor(t / 864e5) + 3) / 7), weekStart = w => (w * 7 - 3) * 864e5;
  const WGOALS = [
    [{ id: 'w_kills', ev: 'kill', n: 3000, add: packN, m: qKill(f => !f.chest), t: q => 'Defeat ' + q.n.toLocaleString('en-US') + ' monsters near your deepest floor' },
      { id: 'w_guard', ev: 'kill', n: 40, g: qAt(11), m: qKill(f => f.boss), t: q => 'Defeat ' + q.n + ' guardians near your deepest floor' },
      { id: 'w_elite', ev: 'kill', n: 50, g: qAt(25), m: qKill(f => f.elite), t: q => 'Defeat ' + q.n + ' alliance elites near your deepest floor' }],
    [{ id: 'w_bounty', ev: 'bounty', n: 8, t: q => 'Claim ' + q.n + ' bounties' },
      { id: 'w_upgrade', ev: 'upgrade', n: 20, g: qAt(15), m: (d, s) => qFresh(s, d.it), t: q => 'Upgrade gear from near your deepest floor ' + q.n + ' times', go: 'armor' },
      { id: 'w_exp', ev: 'expwin', n: 5, g: qUse('exp'), t: q => 'Win ' + q.n + ' expeditions', go: 'guild' }],
    [{ id: 'w_floors', ev: 'floor', n: 120, m: (d, s) => qDeep(s, d.f), t: q => 'Clear ' + q.n + ' floors near your deepest' },
      { id: 'w_rekindle', ev: 'rekindle', n: s => s.stats.rekindles ? 2 : 1, g: s => canUse(s, 'rekindle') && (s.maxFloorEver || 1) >= REKINDLE_FLOOR, t: q => q.n > 1 ? 'Rekindle ' + q.n + ' times' : 'Rekindle once' }],
  ];
  const WBY = {}; for (const l of WGOALS) for (const d of l) WBY[d.id] = d;
  const weekText = q => (WBY[q.id] ? WBY[q.id].t(q) : 'A weekly goal'), weekGo = q => (WBY[q.id] || {}).go || '';
  const weekReward = s => ({ gold: Math.max(50, Math.round(pipRate(s) * 60 * WEEK_MIN)), dust: Math.round(10 + (s.maxFloorEver || 1)) });
  function payWeek(s, wk, q, now) {
    const rw = weekReward(s); q.got = 1; { const st = seaGoal(s, wk.w, now); if (st) rw.stars = st; } s.gold += rw.gold; s.dust = (s.dust || 0) + rw.dust;
    if (wk.q.every(x => x.got) && !wk.k) { wk.k = 1; rw.kindling = WEEK_KIND; s.kindling = (s.kindling || 0) + WEEK_KIND; s.stats.weeks = (s.stats.weeks || 0) + 1; }
    return rw;
  }
  function weekState(s, now) {
    const w = weekNo(now);
    if (!s.hero || (s.maxFloorEver || 1) < BOUNTY_FLOOR) return { w, q: [], locked: true };
    if (!s.weekly || s.weekly.w !== w) {
      const old = s.weekly, paid = [];
      if (old && Array.isArray(old.q)) for (const q of old.q) if (q.have >= q.n && !q.got) paid.push(payWeek(s, old, q, now));
      const was = old && Array.isArray(old.q) ? old.q.map(q => q.id) : [];
      s.weekly = { w, q: WGOALS.map((l, i) => {
        const ok = l.filter(d => !d.g || qGate(s, d)), fresh = ok.filter(d => !was.includes(d.id)), pool = fresh.length ? fresh : ok, d = pool[(w + i) % pool.length];
        return { id: d.id, n: typeof d.n === 'function' ? d.n(s) : d.n, have: 0 };
      }) };
      if (paid.length) s.weekly.paid = paid;
    }
    return s.weekly;
  }
  function claimWeek(s, i, now) { const wk = weekState(s, now), q = wk.q[i]; return !q || q.got || q.have < q.n ? null : payWeek(s, wk, q, now); }
  const bountyGo = b => (QBY[b.id] || {}).go || '';
  const bountyCat = b => (QBY[b.id] || {}).c || '';

  // Perks list (Chipplin, Discord 1 Dec 2026: "a page where you can see all your stat info, the percentages and the
  // boosts you have unlocked"). Display only: it reads the same numbers the game uses and changes nothing.
  // Returns [{ id, name, rows: [text] }] in a fixed order, leaving out sources that give nothing yet.
  const PERK_KEY = { pdps: 'party damage', dps: 'damage for your hero', php: 'party health', hp: 'health for your hero', pheal: 'party healing', heal: 'healing',
    gold: 'gold', loot: 'gear finds', recipe: 'Forge recipe finds', crit: 'critical chance', dodge: 'dodge', power: 'ability power', cd: 'faster abilities', dur: 'longer abilities',
    xp: 'hero XP', chest: 'chest chance', guard: 'less damage taken', lantern: 'lantern time', regen: 'health regen', hregen: 'party health regen a second', leech: 'life steal', block: 'block',
    def: 'less damage taken', pierce: 'piercing', sig: 'Sigil odds', spoils: 'ambush spoils', abil: 'ability strength', revive: 'more heroes raised', minion: 'more skeletons' };
  const RELIC_FX = { locket: ['%', 'gold'], crown: ['%', 'party damage'], whet: ['%', 'strike damage'], hourglass: ['%', 'ability duration'], lamp: ['s', 'lantern time'],
    moth: ['%', 'treasure chest chance', MOTH_MAX], ledger: ['-%', 'training costs', 0.25], dice: ['%', 'critical chance'], lens: ['%', 'damage to guardians'],
    heart: ['%', 'Embers on rekindle'], bell: ['%', 'gold while away'], tooth: ['%', 'gold from chests'], ward: ['%', 'party health'], censer: ['%', 'healing'], anchor: ['-%', 'formation shuffle time', 0.8] };
  const KUP_FX = { edge: ['%', 'party damage'], purse: ['%', 'gold'], oil: ['s', 'lantern time on guardian floors'], watch: ['h', 'more earning time while away'],
    draught: ['s', 'longer Campfire Draughts'], sense: ['%', 'Sigil find chance'] };
  const JOB_FX = { loot: 'gear finds', dps: 'party damage', heal: 'healing', hp: 'party health', gold: 'gold', lamp: 'lantern oil per guardian', wage: 'off hire wages' };
  function perkNum(v, u) {
    if (u === 's') return '+' + (Math.round(v * 10) / 10) + 's';
    if (u === 'h') return '+' + (Math.round(v / 360) / 10) + ' hours';
    const p = Math.abs(v) * 100, n = p >= 10 ? Math.round(p * 10) / 10 : p >= 0.1 ? Math.round(p * 100) / 100 : Math.round(p * 10000) / 10000;
    return (u === '-%' ? '-' : '+') + n + '%';
  }
  // Each row: { n: name, d: detail line, k: stat key (for totals and colour), v: number, u: unit } or { n, t: text } for
  // effects that are not a plain number. Duplicates inside a group are merged into one row per stat.
  const PERK_STAT = { dps: 'pdps', hp: 'php', heal: 'pheal' };
  function perkList(s) {
    const out = [], now = Date.now(), hero = !!(s.party && s.party.includes('you'));
    const add = (id, name, icon, rows) => { rows = rows.filter(r => r && (r.t || r.v > 1e-9 || r.v < -1e-9)); if (rows.length) out.push({ id, name, icon, rows }); };
    const st = (k, v, n, d, u) => ({ k: PERK_STAT[k] || k, v, u: u || '%', n: n || cap(PERK_KEY[PERK_STAT[k] || k] || k), d });
    const cap = x => x.charAt(0).toUpperCase() + x.slice(1);
    const keys = Object.keys(PERK_KEY);
    const fc = featCount(s);
    add('feats', 'Feats', 'crown', [st('pdps', FEAT_PER * fc, null, fc + (fc === 1 ? ' feat' : ' feats') + ', +1% each')]);
    { const w = titleOn(s); add('title', 'Title', 'crown', w && TITLE_FX[w.k] ? [({ n: cap(TITLE_FX[w.k].n), d: 'Wearing \u201c' + w.name + '\u201d', k: { tap: 'strike', away: 'away', boss: 'boss' }[w.k] || w.k, v: titleAmt(w), u: TITLE_FX[w.k].u || '%' })] : []); }
    add('embers', 'Embers', 'flame', s.embers > 0 ? [st('pdps', EMBER_PER * s.embers, null, Math.floor(s.embers).toLocaleString('en-US') + ' Embers'), st('gold', EMBER_PER * s.embers), st('php', EMBER_HP * s.embers)] : []);
    { const c = heroCls(s), v = leadBonus(s); add('lead', LEAD_NAME, 'flame', v ? [st('pdps', v, null, 'From your ' + CLASSES[c].name + ' hero' + (v < LEAD[c] ? ', grows to +' + Math.round(LEAD[c] * 100) + '% at floor ' + LEAD_FULL : ''))] : []); }
    if (singing(s)) { const x = songOf(s); add('song', 'Bard’s song', 'star', [st(x.k, x.v, x.name, cap(x.what) + ' while your Bard stands')]); }
    const np = npTier(s);
    add('np', 'Riftfall', 'refresh', np ? ['pdps', 'php', 'gold'].map(k => st(k, NP_PER * np, null, 'Riftfall ' + np)) : []);
    add('keeper', 'Lantern Keeper', 'lantern', keeperOn(s) ? ['pdps', 'pheal', 'gold', 'xp', 'loot'].map(k => st(k, KEEPER, null, 'While the Keeper is online')) : []);
    const pa = pathOf(s);
    add('path', pa ? pa.name : '', pa ? pa.icon : '', pa ? [st('gold', pa.gold || 0), { n: 'Embers from this run', k: 'ember', v: pa.ember || 0, u: '%' }, st('pheal', -(pa.heal || 0)), { n: 'Lantern time', k: 'lamp', v: -(pa.oil || 0), u: '%' },
      pa.rolls ? { n: 'Gear', t: pa.up } : null, pa.bossHp || pa.foeHp ? { n: 'Harder foes', t: pa.down } : null] : []);
    add('kindle', 'Kindling upgrades', 'flare', KINDLE_UPS.map(u => { const r = (s.kup || {})[u.id] || 0, f = KUP_FX[u.id]; return r && f ? { n: u.name, d: cap(f[1]) + ' · rank ' + r + '/' + u.max, k: u.id === 'edge' ? 'pdps' : u.id === 'purse' ? 'gold' : u.id, v: kup(s, u.id), u: f[0] } : null; }));
    add('relics', 'Relics', 'relic', RELICS.map(r => { const n = relicLv(s, r.id), f = RELIC_FX[r.id]; if (!n || !f) return null; const v = f[2] ? Math.min(f[2], relicVal(s, r.id)) : relicVal(s, r.id);
      return { n: r.name, d: cap(f[1]) + ' · level ' + n + (relicUps(s, r.id) ? ' (' + relicUps(s, r.id) + ' raised)' : '') + (f[2] && relicVal(s, r.id) >= f[2] ? ' (max)' : ''), k: { locket: 'gold', crown: 'pdps', dice: 'crit', ward: 'php', censer: 'pheal', moth: 'chest' }[r.id] || r.id, v, u: f[0] }; }));
    add('mastery', 'Region mastery', 'map', MASTERY.map(m => st(m.k, masteryVal(s, m.k))).concat([st('xp', masteryXp(s))]));
    const side = sideOf(s);
    if (side && SIDES[side]) add('banner', SIDES[side].name + ' banner', 'shield', ['dps', 'hp', 'gold', 'heal'].map(k => st(k, sidePerk(s, k) - 1)));
    if (hero) {
      const c = heroCls(s), rows = [];
      for (const id in s.skills || {}) { const k = skillById(id), r = s.skills[id]; if (k && k.cls === c && r > 0) rows.push(k.fx || k.ab ? { n: k.n, t: k.d } : k.k === 'lantern' ? { n: k.n, d: 'Rank ' + r, k: 'lantern', v: k.v * r, u: 's' } : ['power', 'abil', 'revive', 'minion', 'cd', 'dur'].includes(k.k) && !/\{v\}/.test(k.d) ? { n: k.n, t: k.d } : { n: k.n, d: k.d.replace(/[+-]?\{v\}%?s?\s*/, '').replace(/^\w/, x => x.toUpperCase()) + ' · rank ' + r, k: PERK_STAT[k.k] && k.k !== 'dps' && k.k !== 'hp' ? PERK_STAT[k.k] : k.k, v: k.v * r, u: '%' }); }
      add('skills', 'Hero skills', 'star', rows);
      add('stats', 'Stats', 'user', keys.map(k => st(k, statVal(s, k))));
      const a = warAura(s); if (a) add('aura', a.name, 'duel', keys.map(k => st(k, auraVal(s, k))));
    }
    const jobs = []; for (const j of JOBS) { const v = campBonus(s, j.stat); if (v > 1e-9 && !jobs.some(x => x.k === j.stat)) jobs.push(j.stat === 'lamp' ? { n: 'Lantern oil per guardian', d: j.name, k: 'lamp', v, u: 'n' } : st(j.stat, v, null, j.name)); }
    add('camp', 'Camp jobs', 'hammer', jobs);
    add('hold', 'Hold works', 'helm', RENOS.filter(x => s.reno && s.reno[x.id]).map(x => st(x.k, x.v, x.name, cap(PERK_KEY[PERK_STAT[x.k] || x.k] || x.k))).concat(holdOn(s, 'forge') ? [st('php', HOLD_HP[holdOn(s, 'forge')], 'The Forge', 'Party health')] : []));
    { const w = petWalker(s), kd = w && PET_KINDS.find(x => x.id === w.k), cc = petCollCount(s), rows = [];
      if (w && !s.pets.off) rows.push(kd ? { n: w.name + ' the ' + kd.pet, d: PET_RAR[petRarI(w.r)].n + ' · Pet level ' + petLv(w), k: kd.k, v: kd.v[petRarI(w.r)] * PET_STAGE[petStage(w)].k * petBonusK(s, w), u: kd.u === 's' ? 's' : '%' } : { n: w.name, t: 'Looks only' });
      if (petAura(s)) rows.push({ n: w.name + '’s aura', t: 'Blocks ' + (Math.round(petAura(s) * 1000) / 10) + '% of every hazard' });
      if (cc) rows.push(st('pdps', PET_COLL * cc, 'Pet Log', cc + ' of ' + PET_KINDS.length * PET_RAR.length + ' grown'));
      add('pets', 'Hatchery pets', 'egg', rows); }
    { const m = fishMeal(s, now), n = fishKinds(s);
      add('fish', 'Fishing', 'fish', (m ? m.m.k : []).map(k => st(FISH_FIL[k].k, m.v, m.m.n, 'Meal, ends in ' + Math.ceil(m.left / 60000) + ' min')).concat(HAZARDS.map(h => soupOf(s, h.id)).filter(Boolean).map(b => ({ n: b.r.n, t: 'Blocks ' + (Math.round(b.v * 1000) / 10) + '% of the ' + HAZ_BY[b.r.w].name + ' for everyone, ' + b.n + (b.n === 1 ? ' room' : ' rooms') + ' left' })), n ? st('xp', FISH_COLL * n, 'Fish Log', n + ' of ' + FISH.length + ' kinds caught') : []).filter(Boolean)); }
    add('traits', 'Companion traits', 'users', keys.map(k => st(k, traitVal(s, k))));
    const en = s.gear && s.bag ? enchTotals(s) : {};
    add('ench', 'Enchants on worn gear', 'dust', Object.keys(en).filter(k => PERK_KEY[k]).map(k => st(k, en[k])));
    const cc = curioCount(s), worn = CURIOS.concat([XSTAR]).filter(q => fxOnW(s, q.id));
    add('gear', 'Gear, curios and rings', 'bag', [st('gold', gearGold(s), null, 'From gear')].concat(cc ? [st('pdps', curioColl(s), 'Curio collection', cc + ' of ' + CURIOS.length + ' found')] : [])
      .concat(worn.map(q => ({ n: q.name, t: q.fx }))).concat(GG_RINGS.map((g, i) => fxOnW(s, 'g' + i) ? { n: g.name, t: g.fx } : null))
      .concat(asetParty(s) ? [st('pdps', ASET_PDPS, 'Alliance set', 'Four pieces worn'), { n: 'Alliance set', t: 'The party takes ' + Math.round(ASET_GUARD * 100) + '% less damage' }] : []));
    const tl = TONICS.concat(XTONICS).filter(x => s.tonic && (s.tonic[x.id] || 0) > now).map(x => ({ n: x.name, d: 'Ends in ' + Math.ceil((s.tonic[x.id] - now) / 60000) + ' min', k: x.k, v: x.v, u: '%' }));
    if (surgeOn(s)) tl.push(st('gold', SURGE_FX.gold, 'Lantern Surge', 'Gold'), st('xp', SURGE_FX.xp, 'Lantern Surge', 'Hero XP'));
    if (mercyXpOn(s, now)) tl.push(st('xp', RESCUE_FX.xp, 'Mercy Corps rescue', 'Hero XP'));
    if (mercyAidOn(s, now)) tl.push(st('pdps', AID_FX.pdps, 'Mercy Corps aid', 'Party damage'), st('pheal', AID_FX.pheal, 'Mercy Corps aid', 'Party healing'));
    add('tonics', 'Tonics and blessings', 'oil', tl);
    let bt = 0, bmax = 0; for (const k in s.bk || {}) { const t = beastTier(s, k); if (t > 0) bt++; if (t >= BEAST_MAX) bmax++; }
    add('beast', 'Bestiary mastery', 'book', bt ? [{ n: bt + (bt === 1 ? ' kind of foe' : ' kinds of foe'), t: 'Extra damage and hero XP against each, up to +' + Math.round(BEAST_MAX * BEAST_PER * 100) + '% (' + bmax + ' maxed)' }] : []);
    return out;
  }
  // Headline totals for the top of the Perks tab. Bonuses from different sources multiply, the way the game uses them.
  function perkTotals(s) {
    const g = perkList(s), mul = k => g.reduce((m, x) => m * (1 + x.rows.reduce((a, r) => a + (r.k === k && r.u === '%' ? r.v : 0), 0)), 1) - 1;
    return [['pdps', 'Party damage', mul('pdps')], ['php', 'Party health', mul('php')], ['gold', 'Gold', mul('gold')], ['xp', 'Hero XP', xpBonus(s).total - 1], ['crit', 'Critical chance', critChance(s), 1], ['loot', 'Gear finds', mul('loot')]];
  }
  const api = {
    PET_AURA, petAura, petAuraOf, petAuraText, PET_KINDS, PET_LOOKS, PET_RAR, PET_STAGE, PET_COLL, PET_EGGS_MAX, PET_TREAT_DAY, PET_TREAT_S, PET_HLV, PET_NEST2, PET_NAME_MAX, petKind, petRarI, hatchOpen, petNests, petsOf, petStage, petGrowPct, petWalker, petVal, petCollCount,
    FISH_SHORE, FISH_SKY, NIGHT_S, SKY_MS, SKY_DAY, SKY_NIGHT, fishSky, skyHas, fishStatsAt, ROUGH_NP, ROUGH, ROUGH_UP, roughWater, FISH_BOATS, ORDER_WEEK, ORDER_PEARLS, fishStamps, boatOf, weekEnd, fishOrders, orderFits, orderHave, orderWants, orderGive, poolNo,
    FISH, FISH_BY, FISH_POOLS, FISH_POLES, FISH_BOXES, FISH_GEAR, FISH_SLOTS, FISH_LURES, FISH_ENCH, FISH_STATS, FISH_TIERS, FISH_FIL, FISH_GOLD_DAY, FISH_WISH, DISHES, COOK_MAX, COOK_PER, PANTRIES, AUTOEAT_ITEM, AUTOEAT_COST, FISH_MEAL_MS, FISH_GRADE, FISH_HLV, FISH_MAX, FISH_EVERY, FISH_AWAY, FISH_CASTS, FISH_COLL, FISH_FIND, FISH_LOOT, FISH_SET, PEARL_COST, PEARL_LV, PEARL_POOL, fishSetN,
    FISH_SHAPE, CUP_FROM, CUP_DAYS, CUP_BEST, CUP_FIELD, CUP_GRACE, CUP_BASE, CUP_PRIZE, CUP_FOLK, cupAt, cupOf, cupFinal, cupPts, cupRow, cupScore, cupFolk, cupTable, cupPrize, cupOwed, cupClaim,
    INGR, INGR_CH, GAME_FAMS, PEPPER_CH, DISH_STARS, STAR_PER, SOUP_ROOMS, SOUP_MAX, HAZ_SEEP_NP, HAZ_SEEP, HAZ_SEEP_UP, seepAt, hazSeep, ingOf, foodOf, foodName, ingrFind, herbAt, dishTimes, dishStars, signatures, soupOf, soupOn, soupUse, TOWN_WHO, TOWN_GIVE, servePay, givePay, giveLeft, townOrders, townGive, mealGive,
    OFF_FROM, OFF_PLATES, OFF_BEST, OFF_BASE, OFF_SPICE, OFF_STAR, OFF_PRIZE, OFF_FOLK, offAt, offFinal, offPts, offRow, offScore, offFolk, offTable, offPrize, offOwed, offClaim, platesLeft, plateWhy,
    fishOpen, fishOf, fishNeed, fishLevel, fishLv, poolWhy, fishBox, fishSlots, fishLure, fishStats, fishChance, fishEvery, fishOdds, fishGrade, fishPay, fishTick, castsLeft, fishCast, fishReel, setPool, setLure, fishBuy, luresHeld, fishWear, poleEnchDust, enchPole, sellFish, cleanFish, fishFillets, filletsOf, fishWish, fishGold, fishGoldLeft, fishRate, cookLevel, cookLv, cookNeed, cookWhy, cookStart, cookDone, eatMeal, HUNGER_NP, HUNGER, HUNGER_UP, hungerAt, hunger, pantry, pantryUp, autoEats, autoEat, nextDish, awayMeals, awayGold, mealV, servings, fishMeal, fishKinds, fishVal,
    PET_LV_GROWN, PET_LV_MAX, PET_LV_ATK, PET_LV_BONUS, PET_LV_S, petLv, petLvNext, petBonusK, PG_SLOTS, PG_RAR, PG_CH, PG_MAX, PG_FORGE, PG_PARTS, PG_FDUST, PG_SET, pgSet, pgSetName, pgSetText, PG_MYTHIC_FLOOR, pgRar, petGearOf, pgById, pgName, pgVal, pgText, pgFits, pgWearer, pgWorn, wearPetGear, pgBest, wearPetBest, takePetGear, pgDust, scrapPetGear, pgSpare, scrapPetSpare, pgUpDust, pgUpParts, upPetGear, pgForgeWhy, forgePetGear, addPetGear, petGearFind, petGearBoss, pgOdds, pgBossOdds,
    PET_CD, PET_ATK, petAtkNum, petAtkText, petFx, petTwist, petBase, petCdLeft, petAtkWhy, petAttack, petWants, GB_NP, GB_WARN, GB_BITE, beastLoss,
    addEgg, eggFind, petFirstEgg, eggBoss, eggFest, eggFestWaits, hatchMs, nestEgg, unnestEgg, hatchEgg, scrapEgg, scrapEggDust, releasePet, petWalk, petRename, petGrow, petTreatCost, petTreatsLeft, petTreat, petLog, eggNeed, petBonusText,
    DELVE_MIN, DELVE_ALL, delveOf, delvePay, delveEnd, delvePlace, TITLES, TITLE_CATS, TITLE_TIER, TITLE_FX, TITLE_BY, titleOn, titleVal, titleText, titleProg, checkTitles, wearTitle,
    perkList, perkNum, perkTotals, LEAD, LEAD_FROM, LEAD_FULL, LEAD_NAME, leadBonus,
    XMAS, XMAS_STOPS, XMAS_FOES, XMAS_CANE_DAY, XMAS_PRESENT_DAY, XMAS_GIFT, XMAS_CH, XMAS_STORY, XMAS_WEAR, XMAS_AT, XMAS_GOODS, XTONICS, XSTAR, XMAS_SNOW_S, XMAS_SNOW_COOL, xmOpen, xmShop, xmOf, xmOn, xmDay, xmFloor, xmNeed, xmCh, xmBossStop, xmStart, xmLeave, xmGiftReady, xmGift, xmPlay, xmAsk, xmPick, xmHang, XMAS_TREE_CANES, XMAS_ASK, XMAS_NAUGHTY, XMAS_GAME_S, XMAS_GAME_DAY, XMAS_FIGHT_MAX, XMAS_CHASE_HITS, XMAS_CHASE_MAX, xmBuy, xmWear, xmWorn, xmWearById, xmStarHeld, xmRetake, throwSnow, snowLeft, gobName,
    FESTIVALS, YEAR_RELIC_AT, festNow, festState, festClaim, ALLY_SETS, ASET_FROM, ASET_BOSS, ASET_EXP, ASET_TWO, ASET_FOUR, ASET_GUARD, ASET_PDPS, ASET_TRADE, rollAllySet, asetBonus, asetCounts, asetParty, asetSpares, asetOffers, asetTrade, RSET_SLOTS, WARLORDS, WL_FLOOR, WL_FROM, warlords, wlBeaten, RIFT_FROM, RIFT_COST, RIFT_DUST, riftCost, riftBound, riftInfuse, HOLD_BUILD, holdOpen, holdHas, holdCost, buildHold, HOLD_MAX, HOLD_RANK_FX, holdRank, holdOn, holdBroken, holdRankCost, holdRankOpen, rankHold, temperList, temperAll, moveAllPlan, moveAllEnch, RAID_FROM, RAID_FLOOR, RAID_EVERY, RAID_MEND, RAID_GUARDS, raidOn, raidNeed, raidOdds, raidTick, guardFree, guardsOf, guardWorth, onGuard, setGuard, repairCost, repairHold, expRuns, EXP_ROTATE, EXP_OFFERS, EXP_RUNS, EXP_TEAM, EXP_FALL_MS, EXP_SKILLS, EXP_DIFF, EXP_KINDS, EXP_RANKS, expState, expRank, onExp, expResting, expFree, expOdds, expReward, expSend, expClaim, expRescue, expTitle, expText, expDiff, expKind, expTopGear,
    SATCHELS, satchelById, RECIPES, RECIPE_BY, FORGE_PARTS, FORGE_COST, FORGE_DUST, FORGE_REPEAT, FORGE_FAR, FORGE_NEAR, RECIPE_ODDS, forgeOf, forgeNorm, recipeOf, satchelOf, partsRoom, partsOf, canBreak, breakDown, hsBulk, breakList, breakMany, breakEach, forgeWhy, FSET_NAME, FSET_TWO, FSET_THREE, FSET_ROLE, forgeCount, forgeSet, abilityText, specText, abCd, abDur, stormK, forgeItem, wearSatchel, satchelPrice, buySatchel, recipePrice, recipeShop, buyRecipe, forgeHunt, forgeFind, recipeLuck, powVal, powParty,
    npPlus, incomeHour, priceH, holdPriceH, holdRate, PIP_BEST_DAYS, steadyPartyDps, pipRate, samplePipIncome, acctGoldPerSec, CRATES, CURIOS, CURIO_PITY, CURIO_PER, CURIO_ALL, curioById, crateById, crateCost, curiosOf, curioCount, curioColl, fxOnW, makeCurio, openCrate, curioHeld, retakeCurio, REFORGE_H, REFORGE_MAX, canReforge, reforgeCost, reforge, TEMPER_H, TEMPER_MIN_H, TEMPER_GAP, temperTo, canTemper, temperCost, temper, RENOS, DECOS, EMBER_H, QUEST_EMBERS, emberPrice, emberLeft, canSpendEmbers, spendEmbers, questEmbers, crateEmbers, renoCost, renoVal, buildReno, PRESS_H, PRESS_DAY, pressLeft, pressCost, pressDust, MORSEL_H, GULP_DAY, GULP_BURP, morselCost, feedGulp, GOB_TIME, GOB_COOL, GOB_DASH, GOB_DASH_LEN, startGoblinAssault, gobDash, gobRogue, makeGilded, ggOwned, lootGoblin, GG, WB_BOSSES, GG_RINGS, GG_DUP, GG_TWO, GG_THREE, GG_FIVE,
    RAISE_CAP, RAISE_OWN, RAISE_NO, RAISE_WINS, relicUps, relicLv, raiseCap, raiseCost, raisesToday, raiseWhy, raiseRelic, raiseHalf, EXP_DUST,
    steadyDps, damageMeter, meterReset, METER_TAU, NP_MAX, NP_HP, NP_HP_DEPTH, NP_ATK, NP_ATK_DEPTH, npFoeHp, npFoeAtk, NP_MODS, NP_MOD_KEYS, NP_MARK_TIER, NP_RESIST, NP_PLAGUE, NP_IRON, ROGUE_PIERCE, npMark, npMarkMult, npHealCut, pierceOf, NP_ILVL, NP_PER, NP_SIGILS, NP_GAP, NP_LOCK, NP_KEEP, npTier, npFoe, npBonus, npGold, npIlvl, npOld, npReady, startNP, npMythics, npEarly, npFoeTier, canRejoin, rejoinStory,
    NPC_RAR, scale, npcWageAt, eqLv, HERO_T, ASCEND, heroRar, ascendNext, ascendWhy, ascend, NPC_ROTATE, NPC_SHORT_MS, NPC_SHORT_MAX, NPC_BENCH_MS, LEGENDS, LORE_LEGENDS, LORE_COUNT, UNIQ, UNIQ_IDS, UNIQ_QUESTS, UNIQ_GUILD, UNIQ_OFFER_MS, UNIQ_DRILL_SEC, CAGE_FLOOR, CAGE_BASE, CAGE_GROW, CAGE_MAX, CAGE_TIME, postOn, uniqArrive, uniqQuest, uniqDrill, uniqTick, cageChance, cageMult, thistleFoe, npcRar, npcRarOf, shortHire, hallState, npcCost, npcPrice, NPC_CASTER, NPC_CASTER_DUST, npcReq, npcHire, npcRelease, NPC_SIDE_FEE, NPC_SIDE_WAGE, npcKin, npcReroll, npcRerollCost, wagePerHour, wagesPerHour, wageRaw, wageScale, WAGE_TOTAL_CAP, sitOut, sittingOut, hiresBack, quarterFree, npcOfferWage, npcWageParts, NPC_FEE, WAGE_CAP, WAGE_RELIEF_MAST, WAGE_RELIEF_CHA, WAGE_RELIEF_MAX, wageRelief, wageOf, wageCapAt, npcIncomeMin, payWages, NPC_AWAY_WAGE,
    UNLOCKS, JOB_SLOT_LV, REGIONS, TRIAL_ELITES, trialOf, ROSTER_BASE, ROSTER_LV, ROSTER_BUY_MAX, ROSTER_COST, ROSTER_ITEMS, MASTERY, MASTERY_ELITES, MASTERY_PER, MASTERY_XP, MASTERY_FULL_XP, masteryXp, heroLv, unlockOf, canUse, nextUnlock, newUnlocks, jobSlots, regionNo, regionNeed, companions, rosterCap, fireCap, PARTY_SEATS, dismissCompanion, acceptRecruit, STORY_RAR, isStoryComp, storyRelease, declineRecruit, masteryStars, masteryVal, paceMigrate,
    reqLevel, wearLv, canWear, JOBS, jobValue, jobFree, campBonus, jobOf, assignJob, jobText,
    CAMP_FLOOR, atCamp, atMainCamp, regionTop, campLeft, SHOP, shopPrice, buyShop, useDraught, useOil, TONICS, TONIC_CAP, ITEM_SIGILS, TRAIT_FX, CAMP_TRAITS, traitsOf, traitState, traitVal, traitText, campTrait, tonicById, tonicLeft, tonicVal, drinkTonic,
    HS_PTS, HS_CAP, HS_CHANCE, hsPts, hsWorn, gearPts, gearPtsOn, STATS, STAT_CLASS, STAT_BASE, STAT_AFFINITY, STAT_MAX, RESPEC_COST, statSpent, xpNeed, heroLevel, pointsFor, heroPoints, statScore, addStat, resetStats, statVal, PACK_CHANCE, PACK_GOLD,
    VERSION, CLASSES, CLASS_ORDER, HERO_CLASSES, PAID_CLASS, freeClassChange, OATH_HEAL, OATH_SHIELD, VOLLEY_SEC, VOLLEY_MARK, SWELL, SWELL_HEAL, SONGS, HIRE_CLASSES, TRAIN_K, songOf, singing, singerOf, HIRE_SONG, songK, songVal, songNow, swellK, setSong, songText, markK, MEMBERS, SIDES, FORMATION, POS_NAME, moveMember, autoFormation, formationNotes, healReach, betterFor, equipBest, slotLocked, lockedSlots, SIDE_ORDER, sideOf, BIOMES, FOES, RELICS, FEATS, STORY, FOES_PER_FLOOR, BOSS_EVERY, REKINDLE_FLOOR, MILESTONES, PARTY_SIZE, REVIVE_TIME,
    CREATURES, ROSTERS, FAMILY, LORE_AT, REVEAL, SPECIAL_CHANCE, SPECIAL_FLOOR, RAR_W, RAR_NAME, SIZE_X, ROSTER_HOME, creatureById, creatureHue, creatureRegions, creatureOdds, pickCreature, famsIn, newState, migrate, isBossFloor, biomeOf, depthCycle, foeHp, foeGold, foeDps, GOLD_SOFT_FLOOR, GOLD_SOFT_RATE, GOLD_RATE, memberById, GUEST_CAP, FRIEND_PER, FRIEND_MAX, guestK, buildCard, refreshGuest, cleanCard, GUEST_REFRESH, GUEST_DROP_HOLD, friendMult, trainCost, trainDust, NP_TRAIN, NP_TDUST, NP_TDUST_TIER, NP_TDUST_LV, maxAffordable, memberDps, totalDps, maxHpOf, healPerSec, steadyHeal, steadyClick,
    FEAT_PER, DEEP, DEEP_BY_CLS, DEEP_TREES, DEEP_COST, SKILL_FULL, WEB, WEB_LIST, WEB_EDGES, WEB_ADJ, WEB_OUT, WEB_START, WEB_ANG, webOwned, webPath, webPathCost, learnPath, webMigrate, legacySkill, SPEC_SLOTS, specSlots, specsLearned, toggleSpec, skTotals,
    WEEK_KIND, WEEK_MIN, WGOALS, weekNo, weekStart, weekState, weekText, weekGo, weekReward, claimWeek,
    questCtx, qEv, QDEFS, MKT_SEEN_MS, MKT_CAP_H, mktPeers, pickQuests, bountyGo, bountyCat, clickDamage, xpBonus, CRAFT_XP, craftXp, MERCY_FLOOR, MERCY_COOL, RESCUE_CHANCE, WOUNDED_CHANCE, MERCY_MIN, RESCUE_FX, AID_FX, AID_TIME, AID_SEC, AID_TAP, AID_HYMN, mercyFoe, mercyXpOn, mercyAidOn, WB_SETS, WB_SLOTS, WB_PCT, WB_TWO, WB_FOUR, wbUpCost, wbCounts, wbBonus, shardsOf, makeLegend, WB_TOKEN_COST, buyLegend, SPAWN_EVENTS, spawnEvent, visiting, visitEnchanter, leaveEnchanter, SMELT_MULT, smeltValue, smelt, PACK_XP, NX_WIN, NX_RATE, NX_REG_RATE, NX_CV, NX_BUILD, NX_CALM, NX_LEAVE, nxRead, nxTick, nexusOn, ES_RATE, ES_FREE, ES_SPAN, ES_FLOOR, esStrain, esMul, esGlow, relicVal, lanternTime, embersFor, SPECS, heroSpecs, castSpec, fxOn, packCount, OFFLINE_BASE, OFFLINE_MAX, offlineWindow, offlineEarnPerSec, autoTrain, KINDLE_UPS, kup, kupCost, buyKup, CLASS_CHANGE_COST, changeClass, SKILL_TREES, skillById, skillCost, skillText, sk, AURAS, AURA_TIER, HONOR_FX, warAura, BEAST_STEP, BEAST_PER, BEAST_MAX, beastKey, beastTier, beastBonus, MERCY_FX, mercyOn, WARWIN_FX, WARWIN_REVIVE, WAR_KEY, warWinOn, TERR_PER, TERR_MAX, terrHeld, terrBonus, reviveMs, SURGE_FX, surgeOn, KIN_AMP, bannerKin, SIGIL_CHEST, SIGIL_BOSS, SIGIL_DROP_DAY, sigilLuck, sigilChance, QUESTS, QUEST_REWARD, QUEST_BONUS, questDay, dailyQuests, questState, PASS_COST, PASS_DAYS, PASS_BAG, BOH_COST, PASS_OFFLINE, passOn, skillSpent, canLearn, learnSkill, resetSkills, skillPointsFor, heroCls, tick, strike, train, recruit, seat, unseat, castAbility, rekindle, checkFeats, gotoFloor, nextStory, currentGoal, chapterOf,
    HC_DYING, HC_RAISE, HC_PACK, HC_PACK_DAYS, HC_OFF, fleeAssault, threatOf, hcOn, hcNorm, startHardcore, hcPackLive, hcHome, hcDie, hcRecover, wipe,
    HAZ_NP, HAZ_MAX, hazChance, hazHit, HAZARDS, HAZ_BY, HAZ_FLOOR, HAZ_CHANCE, HAZ_PAY, HAZ_AURA, HAZ_CAP, HAZ_RING, HAZ_ARMOR, HAZ_UP, HAZ_LOW, HAZ_DROP, hazDepth, hazardOn, hazFull, hazAura, PAL_GUARD, palGuard, hazProt, hazCut, wardVal, rollRoom, hazardClear, makeWard,
    PATHS, pathById, pathOf, pathVal, goldBase, goldMult,
    HEAD_STEP, HEAD_FULL, headFull, headGoal, headCost, headKindling, headStarts,
    LOADOUT_NAME_MAX, nameLoadout, killFoe, damageFoe, soak, dropGear, retryLater, stopRetry, RETRY_AFTER, packFind, setLike, makeFoe, lockFoe, goblinFoe, wlFoe, WIPE_HOLD, LOADOUT_FREE, LOADOUT_PASS, loadoutSlots, saveLoadout, wearLoadout, offlineGoldPerSec, regold, WB_TIME, WB_COOL, WB_HP1, WB_CAP, WB_HP1R, WB_BEST, WB_CEIL, wbCap, WB_NP_FROM, WB_NPC, WB_WEAK, WB_RESIST, WB_TRAITS, wbOld, wbBoss, wbMult, wbWindow, wbName, wbPhase, startAssault, SEASONS, SEA_STEP, SEA_GOAL, SEA_ROOM, SEA_ROOMS, SEA_ROOM_WV, SEA_SIEGE, SEA_FEST, setSeaEarly, seaNow, seaOpen, seaNext, seaBy, seaState, seaMax, seaStep, seaStars, seaRoomsLeft, seaReady, seaServer, seaDust, seaTake,
    RW_TIME, RW_DAY, RW_MAX, RW_FLOOR, RW_ASK, RW_ROLL, RW_WAVES, RW_HIT, RW_PAY, rwOn, safeOn, rwOpen, rwState, rwThaw, startRising, rwGoOn, rwLeave, rwLeft, rwNeed, rwPay, SG_TIME, SG_PER, SG_WAVES, SG_WAVE, SG_NEED, SG_MIN, SG_FIRST, SG_FLOOR, SG_RANKS, SG_HIT, SG_RIGHT, SG_RIGHT_MAX, SG_SCAR, SG_GATES, sgOn, sgWin, sgWaveAt, sgName, sgRight, sgLeft, sgPts, sgPower, startSiege, siegePaid, endAssault, GOBLIN_FLOOR, GOBLIN_CHANCE, GOBLIN_TIME, GOBLIN_GOLD, ECON_AT, campCost, CAMP_FREE_FLOOR, resting, KEEPER, keeperOn, keeperMult, BOUNTY_FLOOR, BOUNTY_HOURS, BOUNTY_MS, bountyWin, bountyState, bountyReward, claimBountyAt, bountyText, qFreshLv, MERCH_FLOOR, MERCH_LIFE, MERCH_OFF, merchantTick, merchantBuy, SHIELD_FLOOR, SHIELD_CUT, SHIELD_TAP, SHIELD_DECAY, DOT_VS, dotMult, CC, ccOf, stunned, disarmed, addCC, GHOST_FLOOR, GHOST_LIFE, GHOST_MAX, GHOST_STATS, ghostSap, ghostTick, ghostBreak, HERO_DPS, RES_KIND, RES_MAX, RES_REGEN, AB_COST, SPEC_COST, HEAL_DRAIN, RES_WAKE, resKind, resOf, resRegen, oom, wearTotals, wearVal, MODS, SPECIALS, SPECIAL_WARN, SPECIAL_FLOOR, SPECIAL_CHANCE, DOTS, DOT_FIGHTS, BOSS_SPECIAL, BODY_SPECIAL, FOE_SPECIAL, specialTick, LOCK_FLOOR, LOCK_CHANCE, LOCK_TIME, LOCK_TAP, LOCK_SKIP, LOCK_SIGIL, LOCK_GOLD, lockGold, lockDust, lockRogue, SHUFFLE_EVERY, SHUFFLE_WARN, SHUFFLE_TIME, SHUFFLE_GAP, shuffler, shuffleTime, shufBase, shufRestore, shuffleTick, ACT_ONE_END, ACT_TWO_AT, actTwoOpen, STORY_END, STORY_ITEM, ACTS, actOf, setEarly, isEarly, floorCap, storySide, endingOf, storyDone, CRYSTAL_HP, CRYSTAL_ATK, CRYSTAL_MOD_EVERY, CRYSTAL_MARKS, crystalOpen, canOpenCrystal, openCrystal, crystalDepth, DEEP_HP, DEEP_ATK, deepHp, deepAtk, CHEST_BASE, MOTH_MAX, CHEST_MAX, EV_DAY, evOk, dayLimits, chestChance, JOB_SETS, JOB_SET_TWO, JOB_SET_THREE, jobGear, jobSetCount, rollJobSet, rollGear, SLOTS, POS, SLOT_NAME, posType, fitsPos, normItem, itemStats, itemScore, weightOf, wornAt, wornPos, openPos, replaces, robeOn, bestKit, gearPctOf, bagCap, BAG_STEP, BAG_UPS_MAX, bagUpCost, buyBag, unlockCost, unlockSlot, unlocksOf, CLOTH, RARITY, SETS, LORE, GEAR_CAP, UP_MAX, gearName, gearPct, equip, unequip, upgrade, upgradeCost, upgradeParts, salvage, salvageValue, toggleLock, mergeable, mergeRisk, mergeItems, massMergePlan, isUpgrade, autoScrapHit, autoScrapPack, REGION_SETS, RSET_SLOTS, rsetTwo, rsetFour, rsetCounts, rsetBonus, gearGold, regionSetAt, rollRegionSet, rollGoblinSack, GOBLIN_SACK_CHANCE, GOBLIN_SACK_GOLD, RSET_DROP, lootBonus, rarOdds, regionLoot, dustValue, enchCost, ENCH, sockets, enchList, enchText, enchTotals, disenchant, enchDirty, ITYPES, tyOf, usersOf, usable, classLocked, SHOP_FX, FIELD_FX, atShop, enchCostAt, fieldTier, wearer, itemOf, setCount, setBonus, gearMult, startGame, addGuest, dismissGuest, registerHero, isGuest, NPC_POWER, milestoneMult, nextMilestone, abilityActive, abilityDuration, featCount, critChance, partyMult, lvl, alive, gearRating,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  // v144: frozen in the browser, so the game's rules can't be swapped out from the console (e.g. a gold formula).
  else root.LH = Object.freeze(api);
})(this);
