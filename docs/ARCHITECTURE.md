# Architecture

## Stack

| Concern | Choice | Why |
|---|---|---|
| Language | TypeScript (strict) | Type-safe game data and rules |
| Rendering | Three.js (WebGL2) + post-processing | Modern PBR rendering, no engine lock-in, runs everywhere |
| Build | Vite | Fast dev loop, simple production bundle |
| Tests | Vitest | Rules engine is pure TS and tested headless |
| Desktop (PC) | Electron wrapper in `desktop/` | Ships the web build as a native Windows/macOS/Linux app |
| UI | DOM + CSS over the canvas | Crisp text, accessibility, fast iteration |

## Layering

```
src/
  core/     Pure game rules. No DOM, no Three.js. Deterministic given a seed.
    data/   Static definitions: terrain, races, units, buildings, spells.
    ai/     Strategic AI (pure, operates through the same actions as players).
    combat/ Tactical battle engine + battle AI + auto-resolve.
  render/   Three.js scene building. Reads core state, never mutates it.
  ui/       DOM panels. Reads core state, issues commands through the controller.
  game/     Controller: glue between input, core actions, render and UI.
  main.ts   Boot: menu → new game / load → controller.
```

Rules:
1. **`core` depends on nothing** outside `core`. This keeps the simulation
   testable, makes the AI cheap to run, and lets us move to another renderer
   or a dedicated server later without touching rules.
2. **All state mutation goes through `core/actions.ts`** (player commands) and
   `core/turn.ts` (turn processing). The UI and AI call the same functions;
   anything a human can do the AI can do, and vice versa.
3. **State is plain data** (numbers, strings, arrays, records — no classes,
   no `Map`/`Set`) so it serialises to JSON for save games with no glue code.
4. **Randomness is seeded** (`core/rng.ts`) and stored in state, so a saved
   game reloads into the same future.
5. **Events**: actions and turn processing push `GameEvent`s into a log; the
   controller drains it to drive notifications, animations and sound.

## Internal names

The code predates the gaslamp re-theme, so a few identifiers keep their
original names. They are internal only — every player-facing string uses the
setting's terms.

| In the code | In the game |
|---|---|
| `race`, `RaceId` | faction |
| `plane`, `PlaneId` | world (0 Surface, 1 Hollow Earth, 2 Aether) |
| `seam` | Rift |
| `tide` | Aetheric Conjunction |
| `thread` | school of the Arcana |
| `mana` | aether |
| `ascendant` | Luminary |
| `astral` ability | Aetheric |
| `wellspring` site | ley nexus / vril font / aether maelstrom |
| terrain ids `starglass`, `aethergrove`, `cloudmoor`, `shardspire`, `void` | Meteoric Plain, Aether Coral, Nebula Moor, Cyclopean Monoliths, Open Aether |

## Key data structures

- `GameState` — the whole world: planes (tiles), players, cities, armies,
  units, sites, seams, turn counter, rng state, event log.
- `Tile` — terrain, site id, road flag, owning city (for domain).
- `Army` — owner, plane, tile index, unit ids, movement state.
- `Unit` — def id, hp, xp, ammo, moves left, status effects.
- `City` — race, population, buildings, production queue, stored production.
- `Battle` — standalone tactical state (field tiles, combatants, round,
  side to act) created from two armies; resolved back into `GameState`.

Hexes are indexed `row * width + col` (odd-row offset layout, pointy-top).
`core/hex.ts` converts between offset, axial and world space.

## Rendering

- `render/engine.ts` — renderer, camera rig, post-processing (bloom, SMAA),
  quality presets, resize handling, the frame loop.
- `render/terrain.ts` — builds one continuous mesh per plane. Each vertex
  blends height and colour from nearby hex centres, then adds per-terrain
  detail noise. A patched `MeshStandardMaterial` adds the hex grid lines,
  fog-of-war (sampled from a per-plane `DataTexture`), and plane-specific
  effects (magma glow, starglass sparkle).
- `render/water.ts` — animated water surface with depth tint and shore foam.
- `render/props.ts` — instanced trees, rocks, crystals, fungi, spires.
- `render/models.ts` — procedural unit and city models from data specs.
- `render/mapView.ts` — owns a plane's scene graph; army/city/site markers,
  selection, movement range, path preview, picking.
- `render/battleView.ts` — the tactical battle scene and its animations.
- `render/rig.ts` — procedural rigs for the sculpted figures: bones placed
  from the joints in `tools/blender/build_figures.py`, skin weights by
  nearness to each bone's capsules (arms parted from coats by triangle).
  `models.ts` builds a figure as `SkinnedMesh`es over one skeleton.
- `render/figureAnim.ts` — poses a figure every frame: idle, gait (driven by
  distance moved), keyframed actions (driven by the caller, so a blow lands on
  the frame its hit is shown), flinch, death; machines move as a whole.
  `tools/animlab/` is a dev page for looking at every action.

## Turn flow

```
controller.endTurn()
  → core.turn.endPlayerTurn(state)
  → for each AI player: ai.playTurn(state) (battles auto-resolved)
  → core.turn.beginPlayerTurn(state, human)
  → drain events → UI notifications, re-render
```

Battles involving the human pause the flow: the controller asks
"Fight / Auto-resolve", then either opens the battle view (human commands one
side, battle AI the other) or calls `autoResolve`.

## Testing

- `tests/` covers hex math, pathfinding, economy, combat odds, map
  generation invariants, save/load round-trip, and a **soak test** that runs
  several AI-only games for many turns asserting the state stays valid.

## Desktop packaging

`npm run build` produces `dist/`. The `desktop/` package wraps it in
Electron (`npm --prefix desktop install && npm --prefix desktop start`).
It is separate so that installing the web project never needs to download
Electron binaries.
