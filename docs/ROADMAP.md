# Roadmap

Milestones are vertical: each ends with something playable.

## M0 — Foundations ✅
- [x] Design document, architecture, roadmap
- [x] Project scaffold (Vite + TypeScript + Three.js + Vitest)

## M1 — The World (strategic rules) ✅
- [x] Hex math, seeded RNG, simplex noise
- [x] Data: 20 terrains, 5 races, 51 units, 14 buildings, 24 spells
- [x] Three-plane map generation (continent, connected caverns, floating islands) with Seams, sites, guardians and independent cities
- [x] Pathfinding with terrain costs, abilities and planar rules; reachable range and turn estimates
- [x] Vision and fog of war (Emberdeep darkness)
- [x] Economy: production, growth, gold, mana, lore, upkeep, taxes, unrest, revolts, desertion
- [x] Turn processing, Weave Tides, Ascendant unbinding/re-forming, elimination and conquest victory

## M2 — Seeing the World (rendering) ✅
- [x] Renderer, camera rig, bloom, SMAA, optional GTAO, three quality presets
- [x] Continuous blended terrain per plane with hex grid, fog of war, range/path overlays, magma glow
- [x] Animated water, instanced scenery, island undersides, aurora void, cavern embers
- [x] Procedural unit miniatures, race-styled cities that grow with population, sites, animated Seams
- [x] Portraits rendered from the miniatures

## M3 — Ruling the World (UI) ✅
- [x] HUD: resources, research, casting skill, Weave Tide countdown, plane tabs, minimap, end turn
- [x] Army panel (split/merge, seams, settling), city panel (yields, unrest breakdown, queue, hurry, build menu)
- [x] Notifications, tooltips, banners, tile inspector with battle odds
- [x] Main menu over a living world; new-game setup (race, magic threads, rivals, difficulty, world size, seed)

## M4 — War (tactical battles) ✅
- [x] Battle rules engine: ZOC, charge, first strike, ranged fall-off, healers, cover, city defence, planar penalties, retreat
- [x] Battle AI shared by auto-resolve and enemy commanders
- [x] Battle view: themed battlefields, animated moves, strikes, projectiles, spell effects, damage numbers
- [x] Capturing or razing cities, clearing sites, looting ruins, experience ranks

## M5 — Rivals (AI) ✅
- [x] Strategic AI: taxes, research, production, settlers, garrisons, exploration, seam crossing, conquest, defence, spellcasting
- [x] Soak test: AI-only games run 120 turns with zero invariant violations; races roughly balanced across seats

## M6 — Magic ✅
- [x] Research, spellbook, mana, casting skill, domain
- [x] Combat spells (damage, chains, heals, buffs, curses), strategic spells (summons, healing, Farsight, Threadwalk, Fertile Bounty)

## M7 — Shipping shape (in progress)
- [x] Save / load (browser slots, quick save, file export/import), deterministic replay test
- [x] Electron desktop wrapper (`desktop/`) — scaffolded; build on a machine with Electron access
- [x] Animate visible AI army movement on screen
- [ ] Audio: ambience per plane, UI and combat sounds, music
- [ ] Settings: key rebinding, volume, UI scale
- [ ] Move AI turns and world generation into a Web Worker to keep the UI responsive on large maps

## Next
- **Loom Anchors & the Reweaving** — the planned magical victory condition (one anchor per plane)
- **Heroes & items** — hero offers, levelling with skill picks, artefacts from ruins
- **Diplomacy** — war/peace/alliances, race relation events
- **Naval movement** — ships, embarking, sea monsters
- **Sieges** — wall geometry and gates on city battlefields
- **Balance pass** with longer AI sweeps and human playtests
- **Authored art** — glTF unit models and animation replacing procedural miniatures (only `render/models.ts` changes)
- **Multiplayer** — hot-seat first; the pure deterministic core makes lockstep online play feasible
- Campaign, scenario editor, data-driven mods
