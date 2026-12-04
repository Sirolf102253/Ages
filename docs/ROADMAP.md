# Roadmap

Milestones are vertical: each ends with something playable.

## M0 — Foundations ✅
- [x] Design document, architecture, roadmap
- [x] Project scaffold (Vite + TypeScript + Three.js + Vitest)

## M1 — The World (strategic rules) ✅
- [x] Hex math, seeded RNG, simplex noise
- [x] Data: 20 terrains, 6 factions, 73 units (incl. monsters, summons, navies and companions), 16 buildings, 27 rituals
- [x] Three-world map generation (continent, connected caverns, floating islands) with Rifts, sites, guardians and independent cities
- [x] Pathfinding with terrain costs, abilities and planar rules; reachable range and turn estimates
- [x] Vision and fog of war (Hollow Earth darkness)
- [x] Economy: production, growth, gold, aether, lore, upkeep, taxes, unrest, revolts, desertion
- [x] Turn processing, Aetheric Conjunctions, Luminary unbinding/re-forming, elimination and conquest victory

## M2 — Seeing the World (rendering) ✅
- [x] Renderer, camera rig, bloom, SMAA, optional GTAO, three quality presets
- [x] Continuous blended terrain per world with hex grid, fog of war, range/path overlays, magma glow
- [x] Animated water, instanced scenery, island undersides, teal aether void, cavern embers
- [x] Procedural unit miniatures, faction-styled cities that grow with population, sites, animated Rifts
- [x] Portraits rendered from the miniatures

## M3 — Ruling the World (UI) ✅
- [x] HUD: resources, research, casting skill, Conjunction countdown, world tabs, minimap, end turn
- [x] Army panel (split/merge, seams, settling), city panel (yields, unrest breakdown, queue, hurry, build menu)
- [x] Notifications, tooltips, banners, tile inspector with battle odds
- [x] Main menu over a living world; new-game setup (faction, schools of the Arcana, rivals, difficulty, world size, seed)

## M4 — War (tactical battles) ✅
- [x] Battle rules engine: ZOC, charge, first strike, ranged fall-off, healers, cover, city defence, planar penalties, retreat
- [x] Battle AI shared by auto-resolve and enemy commanders
- [x] Battle view: themed battlefields, animated moves, strikes, projectiles, ritual effects, damage numbers
- [x] Capturing or razing cities, clearing sites, looting ruins, experience ranks

## M5 — Rivals (AI) ✅
- [x] Strategic AI: taxes, research, production, settlers, garrisons, exploration, Rift crossing, conquest, defence, ritual casting
- [x] Soak test: AI-only games run 120 turns with zero invariant violations; factions roughly balanced across seats

## M6 — Magic ✅
- [x] Research, grimoire, aether, casting skill, sphere of influence
- [x] Combat rituals (damage, chains, heals, buffs, curses), strategic rituals (summons, healing, Scrying Glass, Transposition, Bountiful Harvest)

## M8 — The gaslamp re-theme: *Iron & Aether* ✅
- [x] New setting: the Rending of 1889; the Surface, the Hollow Earth and the Aether; Rifts and Aetheric Conjunctions; turns as seasons from Spring 1899
- [x] Six factions with seven-unit rosters, new monsters and summons, period buildings
- [x] Seven schools of the Arcana (26 rituals)
- [x] Navies: Naval Yards, Ironclad Monitors and Dreadnoughts, sea battles, shore bombardment
- [x] Procedural period models (rifles, helmets, Maxim guns, howitzers, landships, airships, ships, saurians, mummies, eldritch horrors) and six city architectures
- [x] Period typography and brass-and-walnut UI

## M9 — Empire & spectacle ✅
- [x] Railways: stations, automatic track between nearby station cities, 1-move rail hexes
- [x] Companions: seven hireable extraordinary heroes
- [x] Arcanum Keystones and the Great Work victory
- [x] Troop transport: troopships, boarding, convoys, landings and amphibious assaults; troops drown with sunk ships
- [x] Cloud deck over unexplored land, per-world colour grading, cloud shadows, terrain micro-detail
- [x] Particle effects (smoke, vents, Rift motes, aether dust; muzzle flashes, shell bursts, spell trails), camera shake, waving banners
- [x] Turn markers along multi-turn routes

## M10 — Heroes, campaigns and empires ✅
- [x] Diplomacy: contact, war and peace, treaties, reputation, gifts, tribute and ultimatums; the Foreign Office; AI attitudes
- [x] Walls and sieges: wall, gate and gun towers on city battlefields, breaching, siege engines, besieged cities on the map
- [x] Battle abilities: status effects, activated abilities with cooldowns, positional leader and hero auras
- [x] Heroes: attributes, six classes with skill trees, levels, 45 items in eight slots with six sets, painted portraits, the Hall of Heroes
- [x] Campaign mode: *The Iron Century* (6 chapters) and *Blood and Iron* (3), chapter rules that open the game step by step, objectives, newspaper briefings, a shared timeline
- [x] Empire mode: a province map conquered battle by battle, with province economy, buildings, recruiting, garrisons, an exchange and rival empires
- [x] Faction traits (three each) and AI temperaments
- [x] Period music (public-domain recordings, fetched locally), full screen, interface scaling for 1080p and up

## M11 — The grand campaign ✅
- [x] Empire mode in one fixed world (Hesperia, the Hollow Earth and the Aether), baked once with painted sheets
- [x] Empire scenarios: every invasion and defence can be fought out as a whole game on a map of its own; the hero, relics and veterans come home
- [x] Naval battles: seascapes with islets, shoals and fog; broadsides, torpedoes, rams, smoke and searchlights; holed ships; the naval AI
- [x] The Lightless Sea under the earth, darkness and lanterns
- [x] Three more factions (nine of twelve): the Brine Court of Ys, the Stolen City of Undermere, the Sidereal Company
- [x] *The Lightless Sea* campaign (Undermere, four chapters); chapters open on their own dates
- [x] A picture for every item
- [x] Dispatches: random news in each nation's paper, with answers that matter
- [x] Twelve factions: the Republic of Lights, the Morlocks of the Deep Engine and the Vanguard of Mars complete the roster

## M12 — Thirteen nations, more ground ✅
- [x] The Dragon Throne: a thirteenth nation (the Self-Strengthening empire), with its own roster, traits, temperament, hats and Blender figures
- [x] Seven new city architectures: mansard (the Republic), foundry (the Morlocks), pagoda (the Dragon Throne), cylinder (the Martians), drowned (Ys), lamp-lit (Undermere) and terminus (the Company)
- [x] Tripod and lattice-tower figures for the Martian machines and *La Dame de Fer*
- [x] The Empire world rebaked with a homeland for every nation, placed to suit it, and each province's geography recorded
- [x] Eleven battlefield layouts (rivers with fords and bridges, villages, ridges, trenches, chasms…) with a guaranteed way across
- [x] Landforms for New Game and Empire scenarios: continents, pangaea, archipelago, inland sea, highlands, twin continents, coast, lakeland
- [x] AI seaborne invasions: landmasses, troopships, boarding, ferrying and convoys
- [x] Wrecks at sea, guarded by sea serpents, the Leviathan and the Lightless Lurker
- [x] Hot-seat multiplayer for up to four people, with a veil between seats

## M13 — Faces, names, campaigns and balance ✅
- [x] Battles: Auto and back at any moment, eased and weightier animation, a pace setting
- [x] Portraits of each nation's own people (Fayum, Qing, Kramskoi and Repin, Lenbach and Leibl…), toned for the stranger nations; names to match
- [x] *The Mandate of Heaven*: the Dragon Throne's campaign, 1900–1907, in four chapters that cross the others in 1901, 1904 and 1907
- [x] *Blood and Iron* completed: three more chapters (the cellars of Essen, the Triple Alliance, the Great Work), crossing *The Iron Century* every year
- [x] *The Republic of Lights*: the Republic's campaign, 1900–1907 (La Revanche, Fashoda, the Entente cordiale against the Martians, La Dame de Fer)
- [x] Scenario editor: draw the ground, found and hand over towns, place armies, name the Powers and choose who plays them, set objectives and a deadline, write the briefing; save, share as files, and play (Scenarios on the main menu)
- [x] Mods: JSON files that change units, buildings and nations and add new units (Settings → Mods; `docs/MODDING.md`)
- [x] *General Winter* (the Tsardom) and *The Undying Court* (Khem): four chapters each, crossing the others in 1900–1907; a test that every chapter's objectives can be reached
- [x] Second balance pass: the Brine Court, which lost when crowded on the Surface, now holds a fair share (0.24)
- [x] Balance pass: an AI sweep tool (`tools/balance`), a Surface world rule, and faction adjustments that bring the worlds from 0.17 / 0.32 / 0.28 of the towns to 0.23 / 0.27 / 0.26 (`docs/BALANCE.md`)

## M14 — Living miniatures ✅
- [x] Every sculpted figure is rigged: bones placed from the Blender script's own joints (men, horses, wolves, bears, stags, lizards, saurians, the sphinx, wyrm, firebird, spider, golems, star-spawn, the Martian tripod, guns on their carriages), skin weighted by nearness to each bone's capsules, arms parted cleanly from coats and robes
- [x] A figure animator: breathing, shifting weight and looking about; walks, trots, gallops, crawls and scuttles paced by the ground covered; keyframed blows (chop, thrust, bayonet, punch, slam, lance, sabre, bite, rear, gore), shots (rifle, pistol, bow, throw, cast, breath, heat-ray), flinches, crumpling deaths and a victory cheer; wings beat, guns recoil, ships roll, airships bob
- [x] Battles: each blow lands on the frame the hit is shown (and freezes there for the hit-stop), shooters turn, aim and kick, casters gather and loose, the winners cheer
- [x] The map: marching armies stride, turned to the road, and settle back to face you; armies near the eye breathe and look about
- [x] An animation lab (`tools/animlab`, on the dev server) and tests that build every unit's figure from the real parts library and run every action
- [x] Wrists and inverse kinematics: riflemen shoulder the piece to fire (the kick throws the muzzle up) and drive the bayonet home with both hands on the rifle
- [x] The map shows a fight settled there: the attackers close, steel and smoke, the fallen crumple, the victors cheer (auto-resolved fights, and rivals' fights in sight)
- [x] Towns rise from the dust when founded, burst into their new colours when taken, swell when they grow, and sink into smoke when razed
- [x] Units come to the ready when taken in hand, on the map and in battle
- [x] La Dame de Fer walks: four legs stepping in diagonal pairs, its lattice bending with them, and it rears to stamp; the shoggoth and its kin (kraken, leviathan, serpent, lurker, the Martian brain) seethe, surge and fling their bulk
- [x] Robed casters work with the staff held high and the free hand low (no more torn sleeves)
- [x] Shots fly as what they are: fletched arrows nosing over at the top of their arc, rifle tracers, shells, tumbling grenades and stones, comet-tailed bolts of fire and sorcery
- [x] The battle camera leans in a moment on a killing blow or a shell burst (off with reduced motion)

## M15 — Every nation's campaign ✅
- [x] *The Drowned Tide* (the Brine Court), *Company Time* (the Sidereal Company), *The Deep Engine* (the Morlocks), *The Coming Race* (Agartha), *The Stars Are Right* (the Starry Wisdom) and *The Ninth Cylinder* (the Martians): four chapters each, 1899–1907
- [x] Where the stories meet the same chapter is fought from both sides (the Polar Gate, Forty Years Below, the Barques of Ra, the Company's Line, the Entente, La Dame de Fer, the Way Home, the Great Work), and two new chapters are shared between the new campaigns (the Cylinders; the Down Line)
- [x] Thirteen campaigns, fifty-six chapters, every one tested for a sound opening and objectives that can be reached
- [x] A campaign sweep (`tools/balance/campaigns.sweep.ts`): the AI plays every chapter from the player's seat, pointed at its orders and keeping its treaties; six openings tuned from it (`docs/BALANCE.md`)
- [x] The campaign list grouped by world, in tabs

## M16 — A living Empire map ✅
- [x] Rival empires campaign like great powers: they raise troops in proportion to their lands, march them from the quiet interior to the front, and fight on up to three fronts a season (but strike at you only once)
- [x] Political map mode (after the grand-strategy games): every realm in flat colour, the independents greyed; the plain atlas a click (or P) away
- [x] The season's campaigns play back on the map: each power in turn, its attacks drawn as arrows, the provinces it takes flushing with its colour, attacks beaten off crossed out; click to skip
- [x] Dispatches: last season's campaigns, your losses first, each a click away on the map
- [x] The Great Powers ledger (L): lands in each world, income, troops and rulers, and a chart of the provinces each power has held, season by season
- [x] War and peace: the powers begin at peace, declare war on weak neighbours, sue for peace with tribute (or ask it) and keep a two-year truce; you declare war and make peace from a province's panel or the ledger, and answer the peace a rival offers
- [x] The fronts between realms at war drawn in red on the map; who is at war with whom in the ledger
- [x] Unrest: ungarrisoned conquests, far provinces and overgrown empires grow restless and rise, back to the nation they were taken from or free; marked on your provinces and played back with the season
- [x] The chronicle (C): the map season by season from the first spring, played back with a slider

## M17 — Stakes and new worlds ✅
- [x] Hero stakes after Warlords Battlecry, chosen once at creation: Normal; Tinman (+25% experience for a victory, a defeat and they come home as they set out); Bronzeman (+50%, a defeat also drops them to the start of their level); Ironman (double experience, a defeat or a fall and they are struck from the Hall)
- [x] Ironman: the Luminary does not re-form; the game saves itself each turn, with no saving or loading by hand; one war at a time, or give it up in the Hall; the Fallen remembered in the Hall
- [x] In the Empire the stakes are settled battle by battle: an Ironman who loses a battle is set back as a Bronzeman, one who falls (or whose Empire falls) is lost with it
- [x] Worlds conquered are remembered; once one is won, a new Empire can be played in a new world drawn afresh
- [x] Sail for a new world from the victory: the hero, veterans, relics and half the treasury, against rivals richer, better led and better dug in with every world won

## M7 — Shipping shape ✅
- [x] Save / load (browser slots, quick save, file export/import), deterministic replay test
- [x] Electron desktop wrapper and Linux AppImage, with an in-game updater
- [x] Animate visible AI army movement on screen
- [x] Audio: ambience per world, UI and combat sounds, music
- [x] Settings: volume, UI scale, full screen
- [x] Key rebinding (Settings → Keys)
- [x] Keep the UI responsive on large maps. Measured first: world generation takes under 100 ms and the worst AI turn under 170 ms (a large map at war, late game), so a Web Worker would buy little. The stall was building all three worlds' scenes at once: worlds are now built when first shown (a third faster to start), and the AI thinks in ~12 ms slices with a frame drawn between them

## Next
- **Balance**: human playtests (the AI sweeps are done: `docs/BALANCE.md`), above all the middle chapters that ask for a walled capital in another world, which the AI stand-in rarely takes
