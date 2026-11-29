# Roadmap

Milestones are vertical: each ends with something playable.

## M0 — Foundations ✅
- [x] Design document, architecture, roadmap
- [x] Project scaffold (Vite + TypeScript + Three.js + Vitest)

## M1 — The World (strategic rules) ✅
- [x] Hex math, seeded RNG, simplex noise
- [x] Data: 20 terrains, 6 factions, 64 units, 15 buildings, 26 rituals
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

## M7 — Shipping shape (in progress)
- [x] Save / load (browser slots, quick save, file export/import), deterministic replay test
- [x] Electron desktop wrapper (`desktop/`) — scaffolded; build on a machine with Electron access
- [x] Animate visible AI army movement on screen
- [ ] Audio: ambience per world, UI and combat sounds, music
- [ ] Settings: key rebinding, volume, UI scale
- [ ] Move AI turns and world generation into a Web Worker to keep the UI responsive on large maps

## Next
- **Arcanum Keystones & the Great Work** — the planned magical victory condition (one keystone per world)
- **Troop transport** — embark regiments on ships, amphibious landings
- **Companions & items** — hire extraordinary heroes (the detective, the invisible man, the submariner…), level them, equip artefacts from ruins
- **Railways** — fast strategic movement between connected cities
- **Diplomacy** — war/peace/alliances, race relation events
- **Sea monsters** and naval sites
- **Sieges** — wall geometry and gates on city battlefields
- **Balance pass** with longer AI sweeps and human playtests
- **Authored art** — glTF unit models and animation replacing procedural miniatures (only `render/models.ts` changes)
- **Multiplayer** — hot-seat first; the pure deterministic core makes lockstep online play feasible
- Campaign, scenario editor, data-driven mods
