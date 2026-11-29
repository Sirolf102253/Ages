# Roadmap

Milestones are vertical: each ends with something playable.

## M0 — Foundations ✅
- [x] Design document, architecture, roadmap
- [x] Project scaffold (Vite + TS + Three.js + Vitest)

## M1 — The World (strategic layer, rules) ✅
- [x] Hex math, seeded RNG, noise
- [x] Data: terrain, races, units, buildings, spells
- [x] Three-plane map generation with Seams and sites
- [x] Game state, players, cities, armies, units
- [x] Pathfinding with terrain costs and planar rules
- [x] Vision & fog of war (darkness in the Emberdeep)
- [x] Economy: production, growth, gold, mana, lore, upkeep, unrest
- [x] Turn processing and Weave Tides

## M2 — Seeing the World (rendering) ✅
- [x] Renderer, camera rig, post-processing, quality presets
- [x] Continuous terrain mesh per plane, hex grid, fog of war
- [x] Water, vegetation and prop instancing
- [x] Procedural unit, city, site and Seam models
- [x] Selection, movement range, path preview

## M3 — Ruling the World (UI) ✅
- [x] HUD: resources, turn, plane switcher, end turn, minimap
- [x] Army panel (units, split/merge), city panel (production queue, buildings)
- [x] Notifications & tooltips
- [x] Main menu and new-game setup (race, threads, opponents, seed)

## M4 — War (tactical battles) ✅
- [x] Battle rules engine, battle AI, auto-resolve
- [x] Battle view: field, units, movement/attack, animations, combat log
- [x] Capturing cities and sites, XP and ranks

## M5 — Rivals (AI) ✅
- [x] Strategic AI: production, expansion, exploration, conquest, defence
- [x] Soak test: AI-only games run 150 turns without invalid state

## M6 — Magic ✅
- [x] Research, spellbook, casting skill, domain
- [x] Combat spells, strategic spells, summons, Threadwalk

## M7 — Shipping shape (in progress)
- [x] Save / load
- [x] Desktop wrapper (Electron)
- [ ] Audio: ambience per plane, UI and combat sounds
- [ ] Settings screen (keybinds, volume)

## Later
- Heroes, items, hero offers
- Naval movement
- Diplomacy (war/peace/alliances), race relations events
- Loom Anchors & the Reweaving victory
- City walls/sieges in tactical battles
- Hot-seat and online multiplayer (the pure `core` makes a lockstep model feasible)
- Campaign, scenario editor, mod loading from JSON
- Authored glTF unit models & animation to replace procedural miniatures
