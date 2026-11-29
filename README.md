# AGES: Iron & Aether

A turn-based 4X strategy game for PC in the tradition of the classic hex-based
wizard-king games — strategic map, city management, stacks of up to eight
units, and tactical hex battles — set in a gaslamp-fantasy *fin de siècle* of
dreadnoughts and Maxim guns, ancient sorcery, and things from beyond the stars.

> **Midsummer, 1889.** Before the crowned heads of every Great Power, the Royal
> Aetheric Society switched on Professor Halloran's *Luminiferous Engine* — and
> tore the Veil. Rifts now hang in the air over moors and harbour mouths,
> opening on the **Hollow Earth** below, where the Vril-ya of Agartha have
> waited ten thousand years, and the **Aether** above, where the Undying Court
> of Khem fled when the Nile was young and something older waits beyond the
> stars. You are a **Luminary**, one of the extraordinary few touched by the
> Rending. The game opens in Spring 1899.

## Features (v0.2)

- **Three stacked worlds** sharing one hex map: the Surface, the Hollow Earth
  and the Aether. March armies through **Rifts**, or work *Transposition*, to
  arrive at the same spot in another world. Every three years an **Aetheric
  Conjunction** closes wandering Rifts and tears new ones open.
- **World rules**: darkness in the Hollow Earth (no Darksight = 1-hex vision,
  −1 attack and range); the open aether between floating islands that only
  flying or aetheric units can cross.
- **Six factions**, each with a home world, architecture and seven-unit roster:
  the **Empire of Albion**, the **Iron Electorate**, the **Boreal Tsardom**, the
  **Vril-ya of Agartha**, the **Undying Court of Khem** and the **Starry
  Wisdom** — plus monsters (werewolves, tyrant lizards, night-gaunts, an elder
  wyrm) and summoned things.
- **Navies**: Naval Yards build Ironclad Monitors and Dreadnoughts that fight
  fleets at sea and bombard the shore (but never capture it — send troops),
  and **Troopships** that carry four regiments across the water for landings
  and amphibious assaults. Lose the ship and you lose the troops aboard.
- **Railways**: Railway Stations lay track between nearby cities; rail hexes
  cost a single move.
- **Companions**: hire extraordinary heroes such as the Consulting Detective,
  the Invisible Gentleman and the Submersible Captain.
- **Two roads to victory**: conquest, or seize the **Arcanum Keystones** and
  complete **the Great Work**.
- **City management**: growth, production queues, 16 buildings from Drill
  Halls to Occult Observatories, taxes, unrest and revolution, colonists,
  hurry-buying, spheres of influence.
- **Army management**: stacks of 8, splitting and merging, rifle volleys then
  bayonets, experience ranks, upkeep, multi-turn orders, guarded ruins, ley
  nexuses and mines, independent cities.
- **Tactical battles** on themed hex fields — including shore battles where
  the fleet holds a strip of sea — with zone of control, charge, first strike,
  ranged fall-off, healers, cover, city defences, world penalties, combat
  rituals and retreat; or auto-resolve with the same rules engine.
- **The Arcana**: seven schools (Alchemy, Mesmerism, Geomancy, Galvanism,
  Druidry, Necromancy and the universal Aetherics), 26 rituals, aether and
  casting skill, summons, Transposition.
- **Rival Luminaries** driven by a strategic AI that expands, explores across
  worlds, builds fleets, garrisons, conquers and casts.
- **Modern rendering**: continuous blended terrain with hex grid and fog of
  war, PBR lighting, soft shadows, bloom, animated water, instanced scenery,
  red-lit caverns, floating islands over a teal aether, procedural miniatures
  and six city architectures. Unit figures, horses, creatures (wolves,
  bears, saurians, the sphinx, wyrm, golems and eldritch horrors), warships,
  airships, landships, guns, the settlers' wagon, trees and shrubs are all
  modelled in Blender. Ground, brick, stone, slate,
  stucco and timber use CC0 photo textures. A cloud deck hides unexplored land, each world
  has its own colour grade, and particles bring chimney smoke, Rift motes,
  muzzle flashes, shell bursts and spell trails, with camera shake and
  waving banners.
- **Sound**, all synthesised live with the Web Audio API (no audio files):
  - battle: rifle volleys, Maxim bursts, artillery and shell bursts, clashing
    steel, a sound for each school of sorcery, footsteps and hooves
  - an ambience for each world: wind, distant guns and crows on the Surface;
    rumble, drips and groans in the Hollow Earth; a cold choir in the Aether
  - a slow generative score in dark modes, with a driving battle variant
  - a bell for each turn, chimes and paper sounds in the interface
  - volume sliders in Settings; **M** mutes
- Period typography, save/load (browser slots + file export), three quality
  presets.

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
(`&seed=123`, `&race=khem` to pick a faction, `&reveal=1` to lift fog).

### PC desktop build

The `desktop/` folder wraps the web build in Electron:

```bash
cd desktop
npm install
npm start            # run as a desktop app
npm run dist:linux   # Linux AppImage in desktop/out/
npm run dist         # Windows installer + portable exe, and the Linux AppImage
```

**Running the Linux AppImage:** make it executable (`chmod +x
AGES-Iron-and-Aether-*.AppImage`, or tick "Allow executing file as program"
in its Properties), then double-click it. AppImages need FUSE 2. If nothing
happens on Ubuntu 22.04 or later, install it with `sudo apt install
libfuse2t64` (24.04) or `sudo apt install libfuse2` (22.04). You can also
run the file with `--appimage-extract-and-run` instead. The packaged launcher
starts Electron with `--no-sandbox` (see `desktop/afterPack.cjs`), because
recent Ubuntu releases otherwise stop Electron AppImages at launch.

**Updating from inside the game:** the desktop app's main menu has an
*Update to Latest Version* button. It runs `git pull` in your local clone of
this repository (it looks for `~/Ages` and similar folders, or you can point
it at one), installs new dependencies if needed, rebuilds the game and loads
the new build. If you don't have a clone yet, it can clone one into `~/Ages`.
It needs git and Node.js on the computer. If the repository is private, git
must already be signed in to GitHub (an SSH key or a credential helper).

### Performance

Press **F3** to show the frame rate, render resolution and graphics driver.
*Dynamic resolution* (in Settings, on by default) lowers the render
resolution when the frame rate drops. If the driver shown is *SwiftShader* or
*llvmpipe*, the game is running without GPU acceleration. It switches to Low
quality automatically, but you should install or fix your graphics drivers.
The desktop app already asks Chromium to ignore its GPU blocklist and to use
Wayland natively where available.

### Models (Blender)

Unit figures are built from a parts library modelled procedurally in
Blender: bodies in three outfits and four poses, seated riders, a head with
hair and moustache, 16 kinds of headgear, the weapons, a shield and a horse
with tack. The script exports `public/models/figures.glb` plus anchor points
in `figures.json`, and the game assembles each unit from those parts in its
own colours. To rebuild them:

```bash
pip install bpy        # Blender as a Python module (Python 3.13)
python tools/blender/build_figures.py            # or add --preview for a Cycles render
```

### Tests

```bash
npm test             # rules, pathfinding, economy, battles, navies, save replay, AI soak games
npm run typecheck
```

## Controls

| Input | Action |
|---|---|
| Left click | Select army / city / inspect hex |
| Right click | Move or attack with the selected stack (or selected units) |
| Drag, WASD / arrows | Pan · Mouse wheel: zoom |
| 1 · 2 · 3 | Switch world (Surface · Hollow Earth · Aether) |
| Tab | Next army awaiting orders |
| Enter | End turn |
| F / Z | Found city / sleep army |
| R / B | Research / grimoire |
| Space | Centre on selection |
| Esc | Cancel / menu |

In battle: click a unit to select it, click a highlighted hex to move, click an
enemy to attack (melee or ranged), **D** entrench, **Space** next unit, **E** end
turn.

## Project layout

```
src/core     pure rules engine (no DOM, no Three.js) + AI + battles
src/render   Three.js scenes: terrain, water, props, models, map & battle views
src/ui       DOM HUD, panels, modals, menus
src/game     controllers, app shell, saves
tests/       Vitest suites incl. naval rules and AI soak games
docs/        design, architecture, roadmap
desktop/     Electron wrapper for PC
```
