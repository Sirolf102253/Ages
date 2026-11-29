# AGES: The Unwoven Realms

A turn-based fantasy 4X strategy game for PC in the tradition of the classic
hex-based wizard-king games — strategic map, city management, stacks of up to
eight units, and tactical hex battles — with a modern 3D presentation and an
original setting built around **planar travel**.

> The Loom that bound the world has torn. Three planes now drift past one
> another — the sunlit **Verdance**, the magma-lit caverns of the
> **Emberdeep**, and the floating starglass islands of the **Skein** — joined
> only where **Seams** tear the fabric thin. You are an **Ascendant**, a mortal
> sorcerer-sovereign who can pull the threads of the world.

## Features (v0.1)

- **Three stacked planes** sharing one hex map. Walk armies through Seams, or
  cast *Threadwalk*, to arrive at the same spot on another plane. Every 12
  turns a **Weave Tide** closes wandering Seams and tears new ones open.
- **Planar rules**: darkness in the Emberdeep (no Darksight = 1-hex vision and
  −1 attack), the Skein's void that only flying or astral units can cross.
- **Five races** — Aldermen, Thornkin, Forgebound, Emberkin, Lumari — each with
  a home plane, architecture and a 7-unit roster, plus monsters and summons.
- **City management**: population growth and food, production queues, 14
  buildings, taxes, unrest and revolts, settlers, hurry-buying, domain.
- **Army management**: stacks of 8, splitting and merging, movement costs,
  experience ranks, upkeep, multi-turn orders, guarded ruins, wellsprings and
  mines, independent cities.
- **Tactical battles** on themed hex battlefields: zone of control, charge,
  first strike, ranged fall-off, healers, terrain cover, city defences,
  combat spells, retreat — or auto-resolve with the same rules engine.
- **Magic**: seven threads, 25 spells, research, mana and casting skill,
  summons, buffs, damage spells, strategic spells.
- **Rival Ascendants** driven by a strategic AI that expands, explores across
  planes, garrisons, conquers and casts.
- **Modern rendering**: continuous blended terrain with hex grid and fog of
  war, PBR lighting, soft shadows, bloom, animated water, instanced scenery,
  floating islands over an aurora void, glowing caverns.
- Save/load (browser slots + file export), three quality presets.

See [`docs/GAME_DESIGN.md`](docs/GAME_DESIGN.md) for the full design,
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for how the code is organised
and [`docs/ROADMAP.md`](docs/ROADMAP.md) for what's next.

## Running

Requires Node.js 20+.

```bash
npm install
npm run dev          # http://localhost:5173
```

Development shortcuts: `?quick=1` skips the menu into a fresh game
(`&seed=123`, `&race=lumari`, `&reveal=1` to lift fog).

### PC desktop build

The `desktop/` folder wraps the web build in Electron:

```bash
cd desktop
npm install
npm start            # run as a desktop app
npm run dist         # Windows installer + portable exe, Linux AppImage
```

### Tests

```bash
npm test             # rules, pathfinding, economy, battles, 120-turn AI soak games
npm run typecheck
```

## Controls

| Input | Action |
|---|---|
| Left click | Select army / city / inspect hex |
| Right click | Move or attack with the selected army (or selected units) |
| Drag, WASD / arrows | Pan · Mouse wheel: zoom |
| 1 · 2 · 3 | Switch plane (Verdance · Emberdeep · Skein) |
| Tab | Next army awaiting orders |
| Enter | End turn |
| F / Z | Found city / sleep army |
| R / B | Research / spellbook |
| Space | Centre on selection |
| Esc | Cancel / menu |

In battle: click a unit to select it, click a highlighted hex to move, click an
enemy to attack (melee or ranged), **D** defend, **Space** next unit, **E** end
turn.

## Project layout

```
src/core     pure rules engine (no DOM, no Three.js) + AI + battles
src/render   Three.js scenes: terrain, water, props, models, map & battle views
src/ui       DOM HUD, panels, modals, menus
src/game     controllers, app shell, saves
tests/       Vitest suites incl. AI soak test
docs/        design, architecture, roadmap
desktop/     Electron wrapper for PC
```
