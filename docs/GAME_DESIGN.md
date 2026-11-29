# AGES: The Unwoven Realms — Game Design Document

> A turn-based 4X fantasy strategy game for PC, in the tradition of the classic
> hex-based wizard-king games: strategic map, city management, stack-based
> armies and tactical hex battles — with a modern 3D presentation and a new
> setting built around planar travel.

Status: **living document** — v0.1 (pre-alpha). Sections marked *(v1)* are in
scope for the first playable build; *(later)* are planned but not yet built.

---

## 1. Pillars

1. **Two games in one, tightly linked.** A strategic layer (cities, economy,
   magic, armies on a hex map) and a tactical layer (hex battles) that feed
   each other. Neither should feel like an afterthought.
2. **Planes are the map.** The world is three stacked maps you can travel
   between. Where the doors between them are — and when they move — is the
   strategic heart of the game.
3. **Readable depth.** Every number is visible, every rule is learnable from a
   tooltip. Depth comes from interaction between simple systems, not from
   hidden ones.
4. **Your Ascendant is you.** The player is a living sorcerer-sovereign on the
   map, not an invisible hand. Risking them in battle is powerful and
   dangerous.
5. **Classic pacing, modern feel.** Turn-based, unhurried, moddable data —
   but with real-time lighting, readable 3D, smooth camera and fast UI.

---

## 2. Setting — *The Unwoven Realms*

Long ago, all of existence was a single tapestry: **the Loom**, a world woven
from the threads of fire, water, stone, air, life and death, bound by a
seventh thread — the **Weave** itself.

The **Unravelling** came from no one knows where. The Loom tore along its
seams and the world slid apart into separate layers that now drift past one
another like pages in a book left out in the wind:

| Plane | Nickname | Character |
|---|---|---|
| **The Verdance** | the Middle Strand | The sunlit surface world: forests, plains, seas, mountains. Home of the Aldermen and the Thornkin. |
| **The Emberdeep** | the Under-Strand | A continent-sized cavern world lit by magma rivers and singing crystal. Home of the Forgebound and the Emberkin. |
| **The Skein** | the High Strand | Shattered islands of starglass floating in a luminous aurora-void. Home of the Lumari. |

Where the planes still touch, the fabric is thin: **Seams**. A Seam is a
shimmering wound in the air that an army can walk through to arrive in the
same place on another plane. Some Seams are **Anchored** — stable since the
Unravelling. Most **Wander**: every *Weave Tide* the Loom shudders and
wandering Seams close and tear open elsewhere.

The player is an **Ascendant**: one of the rare mortals who survived contact
with a raw Seam and came away able to *pull threads* — to cast magic. Several
Ascendants now rise at once. Whoever completes **the Reweaving** will stitch
the planes back together around themselves and become the Loom's new
pattern — its god.

### Tone
High fantasy, colourful and wondrous rather than grimdark: glowing crystal
caverns, floating islands, gilded knights, antlered forest folk. Stakes are
cosmic, factions are proud rather than evil.

---

## 3. Core Loop

```
 ┌─────────────── Strategic turn ───────────────┐
 │ Collect income (gold, mana, lore)            │
 │ Cities grow, finish production               │
 │ Research advances, casting skill refreshes   │
 │ Move armies / explore / threadwalk planes    │
 │ Cast strategic spells                         │
 │ Manage cities: queue units & buildings, tax  │
 │ Engage enemies ──────► Tactical battle ──┐   │
 │                  ◄──── results (XP, loot)┘   │
 └─────────── End turn → rivals act ────────────┘
```

Victory:
- **Conquest** *(v1)* — every rival Ascendant is permanently destroyed (an
  Ascendant is destroyed when slain while their empire holds no cities).
- **The Reweaving** *(later)* — research and cast the multi-turn ultimate
  spell. Its cost drops for each **Loom Anchor** (one per plane) you control.

---

## 4. The Map

### 4.1 Planes *(v1)*
All planes share the same width × height in hexes so coordinates line up
between them — standing at (12, 7) on the Verdance and walking through a
Seam puts you at (12, 7) in the Emberdeep.

Pointy-top hexes, offset rows. Default size: 44 × 30 per plane.

### 4.2 Terrain *(v1)*

| Plane | Terrain | Move cost | Notes |
|---|---|---|---|
| Verdance | Grassland | 2 | Best food |
| | Plains | 2 | |
| | Forest | 3 | Forester units pay 2; battle cover |
| | Hills | 3 | +defence in battle |
| | Mountains | 6 | Mountaineers pay 3 |
| | Desert | 2 | Poor food |
| | Tundra | 3 | Poor food |
| | Swamp | 4 | |
| | Shallows / Ocean | — | Flying or swimming only |
| Emberdeep | Cavern floor | 2 | |
| | Fungal grove | 3 | Food, cover |
| | Crystal field | 3 | Mana |
| | Magma | 6 | Damages non-fire-immune units ending a turn there |
| | Bedrock | — | Impassable cave wall |
| Skein | Starglass | 2 | |
| | Aether grove | 3 | Mana, cover |
| | Cloudmoor | 3 | |
| | Shard spire | 5 | Mountaineers pay 3 |
| | Void | — | Flying or Astral units only |

Flying units pay 2 on all terrain (including water, void, bedrock edges are
still impassable).

### 4.3 Planar rules *(v1)*
- **Emberdeep darkness** — units without *Darksight* see only 1 hex there.
- **Skein void** — only *Flying* or *Astral* units may cross void.
- **Native plane** — every race has a home plane; cities of that race grow
  faster there.

### 4.4 Seams & Weave Tides *(v1)*
- *Anchored Seams*: placed at map generation, permanent.
- *Wandering Seams*: every **12 turns** a Weave Tide occurs. Roughly half of
  wandering Seams close and new ones open. The Tide is announced **2 turns**
  ahead and the closing Seams flicker on the map, so armies can get out of
  the way (or be stranded on purpose).
- Moving onto a Seam hex costs normal movement; **entering** it (a separate
  order) moves the army to the linked plane. An army that just crossed
  cannot cross back the same turn.

### 4.5 Sites *(v1)*
| Site | Effect when owned / cleared |
|---|---|
| Wellspring (mana node) | +mana per turn; guarded |
| Gilded vein (mine) | +gold per turn |
| Ruin / Barrow / Sunken shrine | One-time treasure: gold, mana, lore, a free unit |
| Independent city | Neutral garrisoned city; can be conquered |
| Loom Anchor *(later)* | Victory-condition site, one per plane |

---

## 5. Factions — Races

Each race has a home plane, a temperament, and a roster of ~7 units across
four tiers. Races are pure data — adding one is a data-file change.

| Race | Plane | Identity | Signature units |
|---|---|---|---|
| **Aldermen** | Verdance | Gilded human kingdoms; disciplined, versatile | Halberdier, Crossbowman, Knight, Sunpriest, Gryphon Rider |
| **Thornkin** | Verdance | Antlered sylvan folk with bark-skin; mobile, regenerating | Thornguard, Briar Archer, Stag Rider, Grovecaller, Elder Treant |
| **Forgebound** | Emberdeep | Rune-carving cavern dwarves; tough, slow, artillery | Shieldwall, Arbalest, Runesmith, Forge Golem, Ironclad |
| **Emberkin** | Emberdeep | Salamander-folk of the magma seas; aggressive, fire-immune | Cinderblade, Magma Hound, Pyre Sage, Scorch Drake |
| **Lumari** | Skein | Moth-winged star-dwellers; fragile, flying, magical | Gleam Lancer, Starweaver, Aurora Knight, Voidwhale |

**Race relations** *(v1, simplified)*: a city whose race differs from its
ruler's race gains unrest; relationships are tabled (e.g. Forgebound ↔
Emberkin are neighbours who distrust each other, Thornkin dislike Forgebound
industry).

Neutral **monsters** (wolves, spiders, elementals, wyrms, wraiths) guard sites
and roam.

---

## 6. Cities — City Management

### 6.1 Population *(v1)*
Population is in thousands (shown as e.g. `6.4k`). Size tiers:

| Tier | Population | Unlocks |
|---|---|---|
| Outpost | < 2k | basic buildings |
| Village | 2k+ | tier-2 buildings |
| Town | 5k+ | tier-3 buildings |
| City | 9k+ | tier-4 buildings & wonders |
| Metropolis | 14k+ | +1 production slot bonus |

Growth per turn = race base × food factor (from surrounding terrain) ×
modifiers (granary, home plane, unrest). Population caps by surrounding food.

### 6.2 Yields *(v1)*
- **Production** — builds units & buildings. `2 + pop × 0.8` + buildings +
  hills/forest/mountain neighbours.
- **Gold** — `pop × tax rate` + markets + mines.
- **Mana** — shrines, spires, wellsprings, crystal terrain.
- **Lore** — libraries & spires; feeds spell research.

### 6.3 Tax & unrest *(v1)*
Empire-wide tax rate: *Low / Normal / High / Extortionate* — more gold, more
unrest. **Unrest** (0–100%) reduces production and growth; above 75% a city
may revolt and turn independent. Garrisoned units, shrines and temples reduce
unrest; foreign race and recent conquest raise it.

### 6.4 Buildings *(v1)*
| Building | Tier | Effect |
|---|---|---|
| Palisade → Stone Walls | 1 / 3 | City defence in battle; −unrest |
| Barracks | 1 | Tier-1 units |
| Archery Range | 1 | Ranged tier-1/2 units |
| Granary | 1 | +growth, +max population |
| Workshop | 2 | +production |
| Shrine → Temple | 1 / 3 | +mana, −unrest; support units |
| Library | 2 | +lore |
| Market | 2 | +25% gold |
| War Academy | 3 | Tier-2/3 units |
| Stables / Aerie | 2 | Mounted units |
| Arcane Spire | 3 | +mana, +lore, +domain radius; magical units |
| Racial Wonder | 4 | Tier-4 unit |

### 6.5 Expansion *(v1)*
**Settlers** are built in cities (cost 1k population) and found new cities on
open land at least 4 hexes from any other city. Conquered cities may be
**occupied** (keep everything, high unrest) or **razed** *(later: migrate)*.

### 6.6 Domain *(v1)*
Each city projects a **domain** radius (3, +1 per Arcane Spire, +1 for the
capital). Strategic spells targeting a location must be cast inside your
domain or on the hex of your Ascendant.

---

## 7. Armies — Army Management

### 7.1 Stacks *(v1)*
- Up to **8 units** per army. Armies move as one; movement = slowest unit.
- Merge armies by moving onto a friendly army; split via the army panel.
- Units have: HP, Attack, Defence, Damage (strikes per attack), Resistance,
  optional Ranged attack (with ammo), Tactical Speed, Strategic Moves,
  Abilities.

### 7.2 Upkeep *(v1)*
Units cost gold per turn; summoned creatures cost mana. If the treasury hits
zero, the most expensive units desert.

### 7.3 Experience *(v1)*
Units earn XP in battle. Ranks: Recruit → Veteran (+1 atk/def) → Elite
(+1 atk/def, +2 hp) → Champion (+1 atk/def/res, +2 hp, regeneration).

### 7.4 Heroes & the Ascendant *(v1 partial)*
- The **Ascendant** is a hero unit. They cast combat spells when present in a
  battle. If slain they are **unbound**: after 4 turns they re-form in the
  capital. If the empire has no cities when they fall, that player is out.
- **Heroes** *(later)*: hired from offers, levelled with skill choices,
  equipped with items found in ruins.

### 7.5 Abilities *(v1 subset)*
`Flying`, `Astral`, `Darksight`, `First Strike`, `Charge`, `Regeneration`,
`Fire Immune`, `Forester`, `Mountaineer`, `Lifesteal`, `Poison`,
`Healer`, `Settler`.

---

## 8. Tactical Battles

### 8.1 Field *(v1)*
A 13 × 9 hex battlefield themed by the strategic terrain and plane. Obstacles
(trees, rocks, crystal, magma pools) are generated from the terrain type.
Attacker deploys on the west edge, defender on the east.

### 8.2 Turn structure *(v1)*
Side-alternating rounds: the attacker activates any or all of their units in
any order, then the defender. Each unit per side-turn may **move up to its
Speed** (terrain costs apply) and then take **one action**: melee, ranged,
ability, or defend (+2 def until next turn). A unit can also act without
moving.

### 8.3 Resolution *(v1)*
- Each attack makes **Damage** strikes. Each strike hits with chance
  `clamp(55% + 8% × (Attack − Defence), 10%, 95%)` and deals 1 HP.
- Melee targets **retaliate** once per round (if able). *First Strike*
  retaliates before the attack lands. *Charge* gives +2 attack after moving
  2+ hexes.
- Ranged units spend 1 ammo and cannot fire while an enemy is adjacent;
  ranged attacks at > half range suffer −2 attack.
- Terrain gives defence (forest/hills +1, walls +3).
- Battle ends when a side is wiped out or retreats; after **25 rounds** the
  defender holds.

### 8.4 Auto-resolve *(v1)*
Auto-resolve runs the **same rules engine** with the AI commanding both sides,
so its outcomes are faithful to manual play.

---

## 9. Magic

### 9.1 Threads *(v1)*
Seven threads of magic. At game start each Ascendant distributes **5
thread points** among six threads (max 3 in one). **Weave** (planar magic)
is open to everyone.

| Thread | Flavour |
|---|---|
| Ember | Fire: destruction, aggression |
| Tide | Water & ice: healing, control |
| Stone | Earth: protection, endurance |
| Gale | Air: speed, lightning |
| Bloom | Life: growth, blessing |
| Dusk | Death: draining, curses, undeath |
| Weave | Planar magic: threadwalking, sight, unravelling |

A spell of tier *T* in a thread requires `T − 1` points in that thread
(Weave spells have no requirement).

### 9.2 Research & casting *(v1)*
- **Lore** per turn fills the current research; finished spells join the
  spellbook.
- **Casting skill** (start 20/turn, +2 per Arcane Spire) caps how much mana
  can be channelled per turn. Spells cost mana; mana is stored.
- **Combat spells**: one per battle round if the Ascendant is in the battle.
- **Strategic spells**: cast on the map within domain or at the Ascendant.

### 9.3 Spell examples *(v1)*
| Spell | Thread | Kind | Effect |
|---|---|---|---|
| Arcane Bolt | Weave | Combat | 6 strikes vs resistance |
| Mending Thread | Weave | Strategic | Heal an army 8 HP |
| Farsight | Weave | Strategic | Reveal a large area |
| Threadwalk | Weave | Strategic | Move an army to the same hex on another plane |
| Cinder Bolt / Firestorm | Ember | Combat | Fire damage to one / all enemies |
| Summon Salamander | Ember | Strategic | Summons a fire creature |
| Frost Lance / Healing Rain | Tide | Combat | Damage + slow / heal all allies |
| Stoneskin / Tremor | Stone | Combat | +3 defence / ground damage to all enemies |
| Haste / Chain Lightning | Gale | Combat | +2 speed / arcing damage |
| Bless / Rejuvenate | Bloom | Combat | +2 atk/def / heal |
| Drain Life / Wither | Dusk | Combat | Steal HP / −2 atk & def |
| Raise the Fallen | Dusk | Strategic | Summon skeletal warriors |

---

## 10. AI *(v1)*

Rival Ascendants use a goal-driven strategic AI:
- **Economy**: production picks by weighted need (army strength vs. turn
  number, missing key buildings, settlers while good land remains).
- **Military**: armies take roles — *garrison*, *explore*, *conquer*,
  *escort*. Targets are scored by value ÷ distance × win-probability, with
  win-probability from a fast power estimate.
- **Magic**: researches the cheapest useful spell in its strongest thread;
  casts summons/heals when it has spare mana.
- **Tactics**: per-unit utility scoring (focus weakened targets, ranged units
  keep distance, protect the Ascendant).

Difficulty adjusts AI income multipliers and aggression *(later)*.

---

## 11. Presentation

- **Modern stylised 3D** (Three.js / WebGL2): physically based lighting,
  soft shadows, ACES tone mapping, bloom, depth fog, animated water,
  hand-tuned per-plane atmospheres.
- Continuous blended terrain mesh (not tile-by-tile blocks) with a subtle
  hex grid overlay, instanced vegetation and props.
- Each plane has its own mood: warm daylight Verdance; dark, emissive
  Emberdeep; aurora-lit floating islands for the Skein.
- Units are stylised miniature figures generated from data (silhouette by
  archetype, palette by race and owner) — designed to be swapped for authored
  glTF models later without code changes.
- DOM-based UI with a dark-glass + gold aesthetic, crisp at any resolution.
- Fog of war: unexplored = dark mist; explored-but-unseen = dimmed.

---

## 12. Out of scope for v1 (planned)
Naval units · heroes & items · diplomacy · Loom Anchors & Reweaving victory ·
city walls in tactical battle · hot-seat & network multiplayer · audio ·
campaign · map editor · modding docs.
