# AGES: Iron & Aether — Game Design Document

> A turn-based 4X strategy game for PC in the tradition of the classic
> hex-based wizard-king games — strategic map, city management, stack-based
> armies and tactical hex battles — set in a gaslamp-fantasy *fin de siècle*:
> dreadnoughts and Maxim guns, ancient sorcery, and things from beyond the stars.

Status: **living document** — v0.2 (pre-alpha). Sections marked *(v1)* are
built; *(later)* are planned.

---

## 1. Pillars

1. **Two games in one, tightly linked.** A strategic layer (cities, industry,
   arcana, armies and fleets on a hex map) and a tactical layer (hex battles)
   that feed each other.
2. **Three worlds are the map.** The Surface, the Hollow Earth below and the
   Aether above are stacked maps joined by Rifts. Where the Rifts are — and
   when they move — is the strategic heart of the game.
3. **Iron meets the arcane.** Every faction mixes the industrial age (rifles,
   artillery, ironclads, airships) with something older or stranger (vril,
   necromancy, the Sign). Neither side of that mix should feel like a skin.
4. **Your Luminary is you.** The player is a living extraordinary individual
   on the map, not an invisible hand. Risking them in battle is powerful and
   dangerous.
5. **Readable depth.** Every number is visible, every rule is learnable from a
   tooltip.

---

## 2. Setting — *The Rending*

**Midsummer, 1889.** Before the crowned heads of every Great Power, the Royal
Aetheric Society switched on Professor Halloran's *Luminiferous Engine* in the
glass hall of the Grand Exposition — and tore the Veil.

The world did not end. It **opened**. Rifts now hang like wounds in the air
over moors, railway yards and harbour mouths, and through them lie two other
worlds that were always there:

| World | Character |
|---|---|
| **The Surface** | The familiar world of empires, coal smoke, telegraph wires and dreadnought yards. Home of **Albion** and the **Iron Electorate**. |
| **The Hollow Earth** | The inner world beneath the crust, a continent of caverns lit by magma rivers, vril crystal and the dim red *Smoky God* at its heart. Home of the ancient **Vril-ya of Agartha** and of the **Boreal Tsardom**, which drilled down through the polar aperture a generation ago. |
| **The Aether** | Islands of meteoric stone adrift in the luminiferous aether above the sky. Home of the **Undying Court of Khem**, whose pharaohs sailed solar barques into the Duat when the Nile was young, and of the **Starry Wisdom**, a cult that found what was waiting out there — and joined it. |

Some Rifts are **anchored** — stable since the Rending. Most **wander**: at
every **Aetheric Conjunction** the heavens shift, wandering Rifts close and
new ones tear open elsewhere.

Each faction is led by a **Luminary** — one of the extraordinary men and
women touched by the Rending and able to work the old arts. The game begins in
**Spring 1899**; each turn is a season. Whoever completes the **Great Work** —
the alchemists' Magnum Opus — will fuse the three worlds into one, with
themselves at its centre. The others will settle for conquest.

### Tone
*The League of Extraordinary Gentlemen* meets the eve of the Great War:
brass, khaki and gaslight; Verne's centre of the earth; the Mummy's curse;
Lovecraft's stars. Grand adventure first, creeping dread underneath. Factions
are fictional great powers, not real nations.

---

## 3. Core Loop

```
 ┌──────────────────── Strategic turn (one season) ────────────────────┐
 │ Collect income (gold, aether, lore)                                 │
 │ Cities grow, finish production; research advances                   │
 │ Move armies and fleets / explore / cross Rifts                      │
 │ Work strategic rituals                                              │
 │ Manage cities: queue regiments & buildings, set taxes               │
 │ Engage enemies ─────────► Tactical battle ──┐                       │
 │                ◄──── results (XP, loot) ────┘                       │
 └────────────────────── End turn → rivals act ────────────────────────┘
```

Victory:
- **Conquest** *(v1)* — every rival Luminary is permanently destroyed (a
  Luminary is destroyed when slain while their faction holds no cities).
- **The Great Work** *(v1)* — research the Magnum Opus (Aetherics, tier 4) and
  channel it over many turns while holding at least one **Arcanum Keystone**
  (one per world). It needs 480 aether, 120 less for each further Keystone,
  and drinks your casting skill every turn. It pauses while you hold no
  Keystone or your Luminary is unbound. Rivals see it coming and turn on you.

---

## 4. The Map

### 4.1 Worlds *(v1)*
All three worlds share the same width × height in hexes, so coordinates line
up: stepping through a Rift at (12, 7) on the Surface puts you at (12, 7) in
the Hollow Earth. Pointy-top hexes, offset rows. Default 44 × 30.

**The lie of the land** *(v1)*: the Surface follows a landform
(`LANDFORMS` in `core/mapgen.ts`): *continents* (the default), *pangaea* (one
great landmass), *archipelago*, *inland sea*, *highlands*, *twin
continents*, *coast* (land along one side, open sea on the other) and
*lakeland*. Each shapes the elevation field before the sea level is set;
capitals fall back to the largest landmass if a shape leaves too little room.
Empire scenarios choose the landform from the province (§15).

### 4.2 Terrain *(v1)*

| World | Terrain | Move | Notes |
|---|---|---|---|
| Surface | Pasture | 2 | Best food |
| | Heath | 2 | |
| | Forest | 3 | Foresters pay 2; battle cover |
| | Hills | 3 | +defence |
| | Mountains | 6 | Mountaineers pay 3 |
| | Desert · Tundra · Fen | 2 · 3 · 4 | Poor food |
| | Shallows · Ocean | — | Ships, flyers |
| Hollow Earth | Cavern Floor | 2 | |
| | Fungus Forest | 3 | Food, cover |
| | Vril Crystals | 3 | Aether |
| | Magma Flow | 6 | Burns units that are not fire-proof |
| | Bedrock | — | Impassable |
| Aether | Meteoric Plain | 2 | |
| | Aether Coral | 3 | Aether, cover |
| | Nebula Moor | 3 | |
| | Cyclopean Monoliths | 5 | Mountaineers pay 3 |
| | Open Aether | — | Flying or aetheric units only |

### 4.3 World rules *(v1)*
- **Hollow Earth darkness** — units without *Darksight* see only 1 hex there
  and fight at −1 attack and −1 range.
- **Open Aether** — only *Flying* or *Aetheric* units may cross it; units that
  are neither fight at −1 defence on the Aether islands (aether-sickness).
- **Under the open sky** — units born in the Hollow Earth or the Aether fight
  at −1 defence on the Surface (added after the balance sweep: without it the
  Surface was everyone's battlefield and its own nations held the least).
- **Home world** — every faction's cities grow faster on its home world.

### 4.4 Rifts & Conjunctions *(v1)*
- *Anchored Rifts*: placed at world generation, permanent. Every capital has
  one within reach.
- *Wandering Rifts*: every **12 turns** (three years) an Aetheric Conjunction
  closes about half of them and tears new ones open. It is announced **2 turns**
  ahead and closing Rifts flicker, so armies can get out — or be stranded.
- Entering a Rift costs 4 movement; an army that crossed cannot cross back the
  same turn.

### 4.5 Sites *(v1)*
| Site | Effect |
|---|---|
| Ley Nexus | +aether per turn; guarded |
| Mine (coal seam, gold reef, vril lode…) | +gold per turn |
| Ruin (lost tomb, drowned observatory, cyclopean vault…) | One-time treasure: gold, aether, lore, or a regiment |
| Standing Stones / Ancient Library | +lore per turn |
| Independent city | Neutral garrisoned city; can be conquered |
| Wreck (a sunken liner, a treasure galleon, a drowned packet…) | In open water on the Surface and the Lightless Sea; ships or a troopship's soldiers loot it like a ruin. Guarded by sea serpents, a Leviathan at the greatest, or the Lightless Lurker below |
| Arcanum Keystone *(v1)* | One per world, far from every capital, held by the strongest guardians. +aether and +lore; required for the Great Work |

---

## 5. Factions

Thirteen factions: five on the Surface, four in the Hollow Earth, four in
the Aether. Each has a home world, an architecture and a unit roster.
Factions are pure data.

| Faction | World | Identity | Signature units |
|---|---|---|---|
| **Albion** | Surface | Imperial, disciplined, naval and firepower-heavy | Redcoat Fusiliers, Rifle Brigade, Imperial Lancers, Royal Society Thaumaturge, Maxim Gun Company, **Aether Dreadnought** |
| **The Iron Electorate** | Surface | Militarist industry; armour and artillery | Grenadier Guard, Jäger Sharpshooters, Sturm Pioneers, Field Mechanicus, Siege Howitzer, **Landkreuzer** |
| **The Boreal Tsardom** | Hollow Earth | Vast, hardy, mobile; folk mysticism | Polar Guards, Siberian Rifles, Cossack Sotnia, Mad Starets, Ursine Lancers, **Firebird** |
| **The Vril-ya of Agartha** | Hollow Earth | An ancient lost race wielding vril; saurian beasts | Vril Guard, Vril-Staff Adepts, Saurian Riders, Crystal Oracle, Vril Colossus, **Thunder Lizard** |
| **The Undying Court of Khem** | Aether | Necro-priests of a dynasty that never died | Mummified Legion, Sun-Archers, Scarab Chariots, Priest of the Ennead, Jackal Guard, **Living Sphinx** |
| **The Starry Wisdom** | Aether | An eldritch cult and the things it serves | Deep One Hybrids, Acolytes of the Sign, Night-Gaunt Riders, Hierophant, Amorphous Horror, **Star-Spawn** |
| **The Brine Court of Ys** | Surface | The drowned, come home when the Rending split the sea floor; they take the coasts back | Tidecallers, Drowned Sailors, Harpooners, Kelpie Riders, Siren, Coral Giant, Drowned Galleon, **Kraken** |
| **The Stolen City of Undermere** | Hollow Earth | A port taken from Albion's coast in 1862 and set down on the Lightless Sea; lamps, devils' contracts and dear lamp-oil | Lamp-Lit Emigrants, Brass Constables, Rookery Pistoleers, Bat-Lancers, Lamplighter Adept, Kiln-Men, Lightless Packet, **Envoy of the Brass Embassy** |
| **The Sidereal Company** | Aether | A chartered company running railways between the stars, on Company time | Company Surveyors, Company Guards, Star-Line Sharpshooters, Comet Harpooners, Company Timekeeper, Armoured Locomotive, **The Celestial Express** |
| **The Republic of Lights** | Surface | The Third Republic electrified: élan, electric light and mediums in the ministries | Colonists, Zouaves, Chasseurs Alpins, Cuirassiers, Spiritist Medium, Aérostiers, Battery of Seventy-Fives, **La Dame de Fer** |
| **The Morlocks of the Deep Engine** | Hollow Earth | Pale, light-blind tenders of the Engines below the mines, led by a surface engineer who went down and stayed | Diggers, Engine-Tenders, Spark-Throwers, Ghoul-Hound Pack, Furnace-Priest, Night-Stalkers, Tunnelling Dredger, **The Walking Engine** |
| **The Dragon Throne** | Surface | The oldest empire on Earth, self-strengthened: Krupp guns and German-built ironclads beside the Bureau of Rites, its exorcists and its talismans | Imperial Settlers, New Army Riflemen, Righteous Fists, Bannermen Lancers, Taoist Exorcist, The Hopping Dead, Dragon-Kite Corps, Fire-Dragon Battery, Beiyang Ironclad, **The Azure Dragon** |
| **The Vanguard of Mars** | Aether | The cylinders fell short, into the Aether; the Martians speak only through their human Voice | Seed Cylinder, Handling-Machine, Heat-Ray Scout, Martian Intelligence, Flying-Machine, Black Smoke Projector, Fighting-Machine, **The Ninth Machine** |

**Faction traits** *(v1)*: three apiece, reaching into the economy, the map
and the battlefield (`core/data/factions.ts`), plus an AI temperament
(aggression, appetite for cities, favoured buildings).

| Faction | Traits |
|---|---|
| Albion | The Thin Red Line (+1 defence for foot side by side) · Rule, Britannia (ships −25% cost, +2 movement) · Lombard Street (+20% gold) |
| The Electorate | Foundries (+15% production) · Krupp Steel (guns and land-cruisers +1 ranged attack, +2 HP) · Kriegsschule (new units are Veterans) |
| The Tsardom | The Endless Host (troops −10% cost) · General Winter (enemies in its lands lose 2 HP a season) · Cossack Hosts (cavalry +3 movement) |
| Agartha | Mastery of Vril (+25% aether, vril weapons +1 attack) · The Long Life (+3 healing a season) · Saurian Breeders (beasts −20% cost) |
| Khem | Reassembly (fallen undead rise again after a victory, 50%) · Deathless Labour (undead half upkeep) · Solar Barques (+3 movement in the Aether) |
| The Starry Wisdom | Whispers in the Dark (melee hits Shake) · Dreams of R'lyeh (+2 sight) · The Sign Ascendant (rituals −20% aether, +3 casting) |
| The Brine Court | Sea-Born (ships and deep beasts −30%) · Terror of the Deep (its ships strike Terror) · Tithe of the Sea (+5 gold per coastal city) |
| Undermere | City of Lamps (no darkness penalty below, +1 sight) · The Brass Embassy (buildings −15%) · Port of Two Worlds (+2 gold per coastal city, ships −15%) |
| The Sidereal Company | Company Time (+1 movement) · Dividends (+10% gold) · Star-Coal (locomotives and airships +1 ranged attack, +2 HP) |
| The Republic | Liberty, Equality, Fraternity (−10% unrest) · Élan (charges +1 attack more) · Ville Lumière (+15% gold, +1 sight) |
| The Morlocks | Tunnellers (as Mountaineers) · Light-Blind (+1 attack in the Hollow Earth, −1 attack on the Surface) · The Engines Turn (+1 production per city) |
| The Dragon Throne | Self-Strengthening (workshops, academies, naval yards and stations −25%) · Talismans of the Bureau of Rites (+2 resistance) · The Great Wall (earthworks and bastions half price; defenders behind them +1 defence more) |
| The Martians | The Red Weed (cities grow 15% faster) · The Heat-Ray (fire weapons +1 ranged attack and damage) · Minds Vast and Cool (+20% research) |

The sea-going nations (the Brine Court and Undermere) found their capitals
on the shore.

**Colours** *(v1)*: Albion always flies red, the Republic blue and the
Electorate yellow, in every mode (`core/colors.ts`). The other nations choose
from the remaining five colours; a clash, or an old save, is settled when the
game is made or loaded.

**Architecture** *(v1)*: each nation builds in its own style
(`CityStyle`, drawn by `house()` and `keep()` in `render/models.ts`): brick
and slate (Albion), half-timber (the Electorate), onion domes (the
Tsardom), crystal (Agartha), temples (Khem), black spires (the Wisdom),
mansard roofs, ironwork and pavilions (the Republic), foundry stacks
(the Morlocks), pagodas with swept roofs inside walled courts (the Dragon
Throne), half-buried cylinders (the Martians), a drowned coral town (Ys),
lamp-lit wharves (Undermere) and iron-and-glass termini (the Company).

**Faction relations** *(v1, simplified)*: a city of one faction ruled by
another gains unrest according to a relation table (Albion and the Electorate
are rivals; nobody trusts the Starry Wisdom).

**Navies** *(v1)*: every faction can build **Ironclad Monitors**, **Torpedo
Boats**, **Protected Cruisers** and **Dreadnoughts** at a Naval Yard in a
coastal city (see §7.5).

**The Lightless Sea** *(v1)*: still black water filling the deepest halls of
the Hollow Earth, never against the cavern walls, so the land round it joins
up. Usually a scatter of meres; a chapter may ask for a broad sea (a share of
the open Hollow Earth), which may cut the land in two as long as most of it
still joins.

**Monsters** (werewolves, highwaymen, spectres, giant spiders, tyrant lizards,
aether wisps, night-gaunts, shoggoth-things, an elder wyrm) guard sites.

---

## 6. Cities — City Management

### 6.1 Population *(v1)*
Population in thousands. Tiers: Hamlet (<2k) · Village (2k) · Town (5k) ·
City (9k) · Metropolis (14k); higher tiers unlock buildings. Growth = faction
base × food × modifiers (granary, home world, unrest).

### 6.2 Yields *(v1)*
**Production** (`2 + 0.8 × pop` + nearby hills/forest + buildings),
**Gold** (pop × tax + exchanges + mines; the capital adds 3),
**Aether** (chapels, lodges, observatories, ley nexuses, vril crystal),
**Lore** (athenaeums, observatories; feeds research).

### 6.3 Taxes & unrest *(v1)*
Tax rate Low / Normal / High / Extortionate. Unrest 0–100% reduces production
and growth; three seasons above 80% with fewer than two units garrisoned and
the city declares independence.

### 6.4 Buildings *(v1)*
| Building | Tier | Effect |
|---|---|---|
| Earthworks → Bastion | 0 / 2 | Defence in battle, −unrest |
| Drill Hall | 0 | Line infantry |
| Rifle Range | 0 | Sharpshooters |
| Granary | 0 | +growth, +max population |
| Chapel → Grand Lodge | 0 / 2 | +aether, −unrest; support casters |
| Factory | 1 | +production |
| Exchange | 1 | +gold |
| Athenaeum | 1 | +lore |
| Cavalry Depot | 1 | Mobile tier-2 units |
| Railway Station | 1 | +gold; joins the city to the railway network |
| Naval Yard | 1 | Coastal cities only; troopships, ironclads and dreadnoughts |
| Staff College | 2 | Elite tier-3 units |
| Occult Observatory | 2 | +aether, +lore, +sphere of influence, +casting |
| Faction wonder | 3 | Tier-4 unit (Dreadnought Yards, Krupp-Halle Foundry…) |

### 6.5 Expansion *(v1)*
Colonists (cost 1k population) found cities at least 4 hexes from any other.
Conquered cities are **occupied** or **razed**.

### 6.6 Sphere of influence *(v1)*
Each city projects influence (radius 3, +1 for an Occult Observatory, +1 for
the capital). Strategic rituals must target your sphere or your Luminary's hex.

### 6.7 Railways *(v1)*
Cities with a **Railway Station** lay track to each other station city
within 10 hexes, routed around mountains and guarded sites. Moving from one
rail hex to the next costs 1 move, so a connected empire can shift regiments
across its heartland in a single season. Rails are drawn on the map as
ballast, sleepers and twin rails.

---

## 7. Armies & Fleets

### 7.1 Stacks *(v1)*
Up to **8 units** per stack; split and merge freely. Units have HP, Attack,
Defence, Damage (strikes), Resistance, optional Ranged attack with
ammunition, tactical Speed, strategic Moves and Abilities. Most period
infantry carries rifles: they fire a short volley, then fix bayonets.

### 7.2 Upkeep *(v1)*
Regiments cost gold; summoned things cost aether. Run dry and units desert or
unravel.

### 7.3 Experience *(v1)*
Recruit → Veteran → Elite → Champion (+attack/defence/HP, regeneration).

### 7.4 The Luminary *(v1)*
Your Luminary fights as a unit and works combat rituals when present in a
battle. If slain they are **unbound** and re-coalesce at the capital after 4
turns; if your faction holds no cities when they fall, you are out.
**Companions** *(v1)* — extraordinary individuals offer their services from
time to time (up to three in your employ): the Consulting Detective, the
Invisible Gentleman, the Submersible Captain, the Vampire Countess, the
Big-Game Huntress, the Galvanic Doctor and the Gentleman Adventurer. Each
costs more than the last, draws 3 gold a turn, and gains experience twice as
fast as ordinary troops. Items are planned *(later)*.

### 7.5 Navies *(v1)*
- **Ships** sail Ocean and Shallows only. They are built at a **Naval Yard**
  and launched into a free sea hex next to the city.
- **Sea battles**: fleets attack fleets on an open-water battlefield.
- **Shore bombardment**: a fleet may attack an adjacent coastal hex. The
  battle is fought with the fleet holding the water edge of the field. If it
  wins, the defenders are destroyed but the fleet cannot land — a city is only
  taken when troops march in.
- **Troop transport** *(v1)*: a **Troopship** carries up to 4 land units.
  Troops board by moving onto a friendly ship with room aboard, which ends
  their turn. At sea the convoy moves at the ships' pace. Troops go ashore onto
  an adjacent hex from the following turn, again ending their move. Landing on
  a hostile hex is an **amphibious assault** fought by the troops alone; if it
  is repelled, the survivors climb back aboard.
- Troops aboard sit out sea battles. If their ships are sunk, they go down
  with them.

### 7.6 Abilities *(v1 subset)*
`Flying`, `Aetheric`, `Darksight`, `Naval`, `First Strike` (bayonet wall),
`Charge`, `Regeneration`, `Fire-proof`, `Forester`, `Mountaineer`,
`Life Drain`, `Venom`, `Healer`, `Colonist`, `Undead`, `Marksman`, `Terror`,
`Leader`, `Scout`, `Elusive`, `Companion`, `Transport`.

---

## 8. Tactical Battles

- A 13 × 9 hex field themed by terrain and world; obstacles from the terrain.
  Shore bombardments add a strip of sea for the fleet; sea battles are all
  water. *(v1)*
- Side-alternating rounds. Each unit may **move up to its Speed** and take
  **one action**: melee, ranged fire, heal, or **entrench** (+2 defence).
  Zone of control: entering a hex next to an enemy ends movement. *(v1)*
- Each attack makes *Damage* strikes, each hitting with chance
  `clamp(55% + 8% × (Attack − Defence), 10%, 95%)` for 1 HP. Melee targets
  retaliate once per round; *First Strike* retaliates first; *Charge* gives +2
  attack after moving 2+ hexes. Ranged fire costs ammunition, is impossible
  while engaged, and suffers −2 attack beyond half range (except *Marksman*).
  Arcane and vril fire is resisted by Resistance instead of Defence. *(v1)*
- Battles end when a side is destroyed or withdraws; after 25 rounds the
  defender holds. Auto-resolve runs the same engine with the AI on both
  sides. *(v1)*
- **Auto and back** *(v1)*: in a fought battle, **Auto (A)** hands the
  player's side to the AI, which plays it a unit at a time; **Take command
  (A)** returns control from the next unit on, as often as wished. The AI
  played a unit at a time fights exactly as it does a whole side at once.
- **Pace** *(v1)*: Settings → Battles sets the pace (steady, brisk, swift).
  Moves glide with easing, blows wind up and land with a beat of hit-stop, a
  recoil and a squash on the target, heavy hits print large, and the fallen
  topple.
- **Layouts** *(v1)*: a land field takes one of eleven layouts, chosen from
  the terrain, the world and the battle's seed (`pickLayout` in
  `core/combat/battle.ts`): *open ground*; a *river* meandering across with
  fords (no cover) and a bridge; a *village* of houses and hedges; a
  *ridge*; *copses*; *ruins*; lines of *trenches*; a *chasm* crossed by a
  single bridge (only astral units cross it elsewhere, and only in the
  Aether); *pillars*; *pools*; *islets*. `keepCrossing` always leaves a foot
  route between the two armies. The layout is named in the battle bar.

---

## 9. The Arcana

### 9.1 Schools *(v1)*
At game start each Luminary distributes **5 points** among six schools (max 3
in one). **Aetherics**, the science of the Rending, is open to everyone. A
ritual of tier *T* needs `T − 1` points in its school.

| School | Flavour |
|---|---|
| **Alchemy** | Greek fire, tinctures and salamanders — destruction |
| **Mesmerism** | Animal magnetism and the paralysing gaze — healing and control |
| **Geomancy** | Ley lines and clay golems — protection and endurance |
| **Galvanism** | Tesla arcs and storm engines — speed and lightning |
| **Druidry** | The old ways of grove and stone — growth and blessing |
| **Necromancy** | Reanimation and the curse of the tomb — draining and undeath |
| **Aetherics** | Rifts, scrying and the outer dark — open to all |

### 9.2 Research & casting *(v1)*
Lore fills research; aether is spent on rituals, capped per turn by
**casting skill** (20, grows with Occult Observatories and time). Combat
rituals: one per round when the Luminary is in the battle. Strategic rituals:
on the map within your sphere or at your Luminary.

### 9.3 Examples *(v1)*
Aetheric Bolt · Restorative Aether · Scrying Glass · **Transposition** (move an
army to the same hex in another world) · Summon Night-Gaunt (Aetherics);
Greek Fire · Incendiary Rain · Summon Salamander (Alchemy); Paralysing Gaze ·
Magnetic Cure (Mesmerism); Ley Ward · Telluric Upheaval · Clay Golem
(Geomancy); Galvanic Surge · Tesla Arc · Ball Lightning (Galvanism); Laying on
of Hands · Oak-Blessing · Herne's Stag · Bountiful Harvest (Druidry); Siphon
Vitality · Curse of the Tomb · Reanimation (Necromancy).

---

## 10. AI *(v1)*

Rival Luminaries use a goal-driven strategic AI: weighted production (army
strength vs. turn, missing buildings, colonists while land remains, ships in
coastal cities), army roles (garrison, explore, conquer, defend, cross Rifts),
targets scored by value ÷ distance × odds, research and casting. Tactics use
per-unit utility scoring.

**Seaborne invasions** *(v1)*: the AI works out the landmasses. A Power whose
targets lie across water (or which is bound to an island) builds a naval
yard and troopships; armies board at the shore, troopships ferry them to the
nearest landing beside the target's landmass, and a convoy of warships sails
with them when one is to hand. Landed troops march on as usual.

---

## 11. Presentation

- Modern 3D (Three.js / WebGL2): physically based lighting, soft shadows,
  ACES tone mapping, bloom, depth haze, animated water.
- **Living miniatures.** Each figure is rigged and animated procedurally, so
  every unit moves in character: riflemen level their pieces and kick,
  sappers swing hammers from over the head, lancers' horses rear before the
  blow, wolves lunge, the tripod rears a leg and stamps, golems bring both
  fists down. A blow lands on the frame the hit appears, the hit-stop holds
  it there, and the winners of a field cheer. Riflemen shoulder their pieces
  (inverse kinematics keeps both hands on the rifle). On the map a fight
  settled without a battlefield is still shown, and towns rise, change
  colours, grow and burn in front of you. La Dame de Fer walks on its four
  lattice legs; shoggoths seethe and surge; arrows, tracers, shells and
  bolts fly as themselves, and the camera leans in on a killing blow.
- **Art direction: grim, not cartoony.** Think of a tarnished daguerreotype
  of a world about to go to war. Colours are drained (olive drab, umber,
  soot, oxblood, tarnished brass) and the light is overcast and low. Mud,
  ruts and blasted trees cover the heaths, and the sea is oily. Miniatures
  are weathered: faded paint, grime and mud on their boots and plinths. The
  film grade is bleach-bypass with split toning, a heavy vignette and grain.
  Only lamplight, fire and sorcery keep their full colour, so they read
  against the gloom.
- Each world has its own mood: a smoke-choked Surface under overcast skies;
  the blood-dark Hollow Earth, lit by magma and sickly bioluminescent fungus;
  cold slate islands adrift on a dead teal-and-violet aether.
- Units are stylised miniatures generated from data — khaki and redcoats,
  pickelhaubes, cossack hats, saurians, mummies, airships, landships and
  things with too many eyes — designed to be swapped for authored models later.
- Cities follow their faction's architecture: brick and clock towers, steep
  roofs and smokestacks, onion domes, vril ziggurats, pyramids, and spires that
  lean at wrong angles.
- Unexplored land lies under a drifting cloud deck (coal-smoke cumulus,
  sulphur vapour or nebula, per world). A per-world colour grade, cloud
  shadows, rock strata on steep slopes and fine ground detail finish the look.
- Particles: chimney and hearth smoke over cities, glowing vents, motes around
  Rifts and drifting gold dust in the Aether. In battle there are muzzle
  flashes and powder smoke, shell bursts with debris, a light flash and camera
  shake, spell trails and impact bursts, and dust or spray under moving units.
  Banners wave.
- UI: brass, walnut and period typography over a dark glass panel style.
  Multi-turn routes show where each turn ends.

---

## 12. Heroes *(v1)*

The Luminary and every Companion are characters (`core/heroes.ts`):
- **Portraits and names**: every portrait is tagged with the nations it
  suits (`core/data/portraitList.ts`): the painter's or sitter's own country
  for the nations of this world (Albion, the Republic, the Electorate, the
  Tsardom, the Dragon Throne, Khem's Fayum portraits), and a look and a
  toning for the stranger ones (Ys sea-green, Agartha vril-teal, Mars red,
  Undermere lamplit, the Morlocks pale). AI Luminaries and rival rulers take
  a face of their own nation and of the sex their title implies, and a name
  from their nation's list (`core/data/luminaryNames.ts`); a New Game
  Luminary takes the nation's name until the player types one. A few
  ethnographic pictures from the first set are kept only for older saves.
- **Attributes**: Strength (HP, melee strikes), Dexterity (attack, ranged
  attack, defence), Intellect (casting skill, resistance), Charisma (command
  auras at 14 and 18, attitude of other Powers). Base 10; eight points to
  spend at creation; two per level.
- **Origins** (as races were in Warlords Battlecry): Old Blood, Up Through
  the Ranks, Fellow of the Royal Society, Born on the Frontier, Self-Made
  Magnate, Touched by the Rending, Raised in the Manse, From the Rookeries:
  attributes at creation and a lasting gift.
- **Classes**: Officer, Duellist, Occultist, Engineer, Alienist, Big-Game
  Hunter, Chaplain, Aeronaut, Spiritualist, Anarchist, each with a three-tier
  skill tree (tiers open at levels 1, 4 and 8) plus general skills; one skill
  point per level, up to level 20; four titles by rank per calling.
- **Items**: eight slots (head, neck, body, weapon, off hand, two rings,
  curio), four rarities, six three-piece sets with two- and three-piece
  bonuses, and ten unique artifacts (one of each in the world, in the
  deepest ruins and hoards). Legendaries need level 4, artifacts level 6.
  Found in ruins and hoards, bought at exchanges in Empire mode, kept in the
  strongroom.
- **The retinue**: in a campaign, the most seasoned soldiers in the
  Luminary's army follow the hero into the next chapter (one, rising to four
  with level, Charisma and Leadership). In Empire mode the retinue is the
  hero's army: four, rising to ten.
- **The Hall of Heroes**: designed heroes persist between games (browser
  storage) and come back with their levels, skills and the equipment they
  wore. A fallen Luminary keeps their character when they re-form.
- **Stakes** (`core/heroModes.ts`), after the Tinman, Bronzeman and Ironman
  heroes of Warlords Battlecry II and III, chosen once at creation and kept
  for life. What a hero brings home from a game (`heroComesHome`):
  - *Normal*: whatever they gained, win or lose.
  - *Tinman*: a victory's experience +25%; a defeat, and they come home as
    they set out.
  - *Bronzeman*: +50%; a defeat, and they come home as they set out, at the
    start of their level.
  - *Ironman*: double; a defeat, or a fall in battle, and they are struck
    from the Hall into the Fallen. The Luminary does not re-form
    (`Player.heroLost`); the game is autosaved to its own slot each turn and
    the menu offers no saving or loading; the Hall holds the hero *in the
    field* (`HeroRecord.field`) until that war is decided or given up.
  In the Empire the stakes are settled after every battle (`heroAfterBattle`):
  a lost battle costs an Ironman as it would a Bronzeman, a fall ends the
  Empire (`EmpireState.heroFell`, winner `NEUTRAL_POWER`), and an Ironman
  whose Empire falls, or who abandons it, is lost with it.

## 13. Diplomacy *(v1)*

Powers start at peace and unmet; contact comes on first sight. At peace,
neither side may enter the other's hexes or claim its sites. A treaty binds
for twelve seasons; breaking it costs 25 reputation. The AI's attitude adds
faction sympathy, your reputation, gifts, border friction, war, peace and
the Great Work (which everyone opposes); it declares war on weaker
neighbours it dislikes, sues for peace when losing or weary, and demands
tribute of the weak (refusal means war).

## 14. Sieges and battlefield abilities *(v1)*

A city with Earthworks or a Bastion puts a wall across the battlefield (a
gate; two gun towers for a Bastion). Only flyers cross it until it is
breached; artillery bombards it and siege engines triple their damage; troops
behind it get +3 defence against shots from outside. An enemy army next to a
city besieges it: walls lose 10% a season (more with siege engines),
production halves, growth stops, and after four seasons the garrison starves.

Units carry statuses (Burning, Poisoned, Stunned, Suppressed, Shaken,
Inspired, Entangled) and activated abilities with cooldowns that follow from
what they are: riflemen fire volleys, marksmen aim, Maxim guns suppress,
artillery barrages, infantry charge with the bayonet, the big beasts overrun,
leaders rally, horrors terrify, spiders web and drakes breathe fire.

## 15. Modes *(v1)*

- **Campaign** (`core/campaign.ts`, `core/data/campaigns.ts`): chapters on a
  shared timeline. A chapter sets the map seed and Powers, switches features
  on and off (Arcana, Rifts, fleets, railways, diplomacy, companions,
  Keystones, highest unit tier), adjusts the opening and sets objectives
  (destroy, take a capital, hold N cities, take N of a Power's towns,
  survive) with a deadline, and opens on its own date. *The Iron Century*
  opens the game chapter by chapter; *Blood and Iron* crosses it from the
  other side in all six chapters (the Electorate tears the Veil in the
  cellars of Essen and goes down after vril, then faces the Entente with
  Khem as its ally); *The Republic of Lights* (1900–1907) takes back the
  lost provinces from the Electorate, races Albion for a river country at
  Fashoda (lakeland), makes the Entente cordiale and goes up through the
  Rifts against the Martians in the Aether, and ends in the race for the
  Great Work; *General Winter* (the Tsardom, 1900–1907) fights the Vril-ya
  below, crosses the Lightless Sea against Undermere for oil (the Lamp-Oil
  Wars from the other shore), comes up through a Rift into the Dragon
  Throne's capital under an entente with Albion, and ends in the race for
  the Great Work; *The Undying Court* (Khem, 1899–1907) is fought in the
  Aether against the Starry Wisdom, the Sidereal Company's railway and the
  Martians (with the Electorate as ally), and ends in the Great Work;
  *The Lightless Sea* (Undermere, 1902–1907) is fought on the
  shore of a broad Lightless Sea: against the Vril-Ya for the lower shore,
  across the black water against the Tsardom for lamp-oil, against Agartha
  again with the Brass Embassy's Arcana and a peace with the Tsardom, and at
  last up through the Rifts against Albion and the Brine Court, which want
  the city back. Its briefings come from the *Undermere Gazette*. *The
  Mandate of Heaven* (the Dragon Throne, 1900–1907) takes back the
  Electorate's leased territory on the coast, fights Albion's squadron
  among the islands with the Beiyang Fleet (an archipelago), goes down
  through a Rift beneath the Forbidden City against the Tsardom with the
  Arcana and a peace with Albion, and ends in the race for the Great Work;
  its briefings come from the *Peking Gazette* and *Shen Bao*. A chapter may
  set the lie of the land.
  The last six nations have four chapters each, and fight shared chapters
  from the other side wherever their stories meet (the same map, Powers and
  date; each side its own opening and objectives): *The Drowned Tide* (the
  Brine Court, 1900–1907: the Republic's Breton harbours, Albion's islands
  with the Drowned Galleons, down through the Rifts to claim Undermere as
  salvage, and *The Way Home* from Ys's side); *Company Time* (the Sidereal
  Company, 1899–1907: the Wisdom's star-coal, *The Company's Line* from the
  Company's side, the Down Line into the Hollow Earth against the Morlocks
  with Agartha at peace, and the Grand Terminus); *The Deep Engine* (the
  Morlocks, 1900–1907: the Tsar's miners, Undermere's gas-lamps, the Down
  Line from below and up into the Aether, and the First Engine); *The
  Coming Race* (Agartha, 1900–1907: *The Polar Gate* and *Forty Years Below*
  from the Vril-ya's side, the occultists of Essen repaid on the Surface,
  and the Great Work); *The Stars Are Right* (the Starry Wisdom, 1899–1907:
  *The Barques of Ra* from the choir's side, the Martian cylinders, the
  Sunken Star under Ys, and *The Great Work* of *The Iron Century* from the
  Wisdom's side); *The Ninth Cylinder* (the Martians, 1903–1907: the
  cylinders, the red weed on the Company's line, the Entente from Mars'
  side, and La Dame de Fer).
- **New Game**: a random world with up to three rivals, the lie of the land
  (§4.1), and **hot-seat** play for up to four people at one table. Between
  human turns a veil covers the map and names the next player; each sees
  only their own fog of war, dispatches and battles (a battle between two
  human Powers is played by each side in turn).
- **Scenarios** (`core/scenario.ts`, `game/editor.ts`, `game/scenarios.ts`):
  the editor starts from a drawn world (size, lie of the land, seed, two to
  four Powers) and lets the player paint the ground of each world, found,
  hand over and raze towns, and place and remove units, each edit checked
  so the scenario stays playable (towns on settleable ground with a capital
  for every Power, units only where they can stand). The scenario names its
  Powers and who plays them, its objectives (take a capital, destroy a
  Power, take or hold so many towns, hold out until a season; none means the
  ordinary game) and a deadline, and its briefing. Scenarios are saved in
  the browser and shared as files; played, they open on their briefing and
  are won or lost on their own objectives through the campaign machinery.
- **Empire** (`core/empire.ts`, `core/empireMap.ts`, `core/empireScenario.ts`):
  a grand campaign in one fixed world, **Hesperia**, baked once
  (`tools/build_empire_world.cjs` writes `public/empire/world.json` and a
  painted sheet per world) and loaded in play. It is a vast continent
  (1600 × 1000, some eighty provinces) from seeded elevation and moisture
  fields. It is not an island: the land runs off the map on the mainland side
  (chosen by the seed), with domain-warped peninsulas and gulfs, an inland
  sea or two, and islands joined to the mainland by packet-boat lanes.
  Ridged mountain belts are named as ranges; rivers follow real drainage
  (hollows filled, flow accumulated), the longest are named, and filled
  hollows become lakes. Provinces are grown outward from their seats over a
  cost field in which crossing a great river or climbing into the mountains
  is dear, so borders come to rest along the rivers and the crests; each
  takes its terrain from the majority of its land and gets a gazetteer entry
  (`core/data/provinceLore.ts`: the lie of the land, rivers, coast, ranges,
  lakes, resources, sites and rumour). Seats are spaced by how rich the
  country is (and, on the Surface, how deep into the interior), so provinces
  range from small lowland states to vast steppe and mountain governorates,
  and income follows the land's fertility. Below lies the Hollow Earth
  (1280 × 800: cavern-halls and galleries in the living rock, spore-forests,
  vril crystal, the hot deeps, underground rivers), above it the Aether
  (floating islands of meteoric glass, coral and nebula-moor, joined by
  aether-currents), each with its own provinces, monsters (fiercer than on
  the Surface) and lore. Seven Rifts join the worlds at the same spot in
  each; capitals stand in each nation's home world, and battles are fought in
  the province's world (darkness below, aether-sickness above). Every province
  records its geography (coast, island, lake, river, range), and each nation's
  homeland is placed to suit it (the Dragon Throne deep in the mainland, the
  sea-going nations on the coast, the Republic central). **Scenarios**,
  after Warlords Battlecry: an invasion (or the defence of the hero's
  province) may be fought out as a whole game on a map of its own, sized to
  the province, in its world, with its land leaning to the province's
  country and a landform drawn from its geography: an island is fought among
  islands, a mountain province in the highlands, a lake province in lakeland
  or round an inland sea, the coast on a coast, twin shores or continents;
  below, a lake province floods a broad Lightless Sea. The hero starts with the retinue alone, at a camp named for the
  province they marched from; the foe holds the province's seat (walls if
  fortified, more towns if rich), with its garrison and its ruler if present;
  independents are led by a lord of the world's own people with the
  province's monsters. Take the seat (or hold it for three years). The hero
  comes home with the levels, skills and relics gained; the soldiers left
  standing rejoin the retinue up to its size, and the rest garrison the
  province. A scenario is saved every season, may be resumed from the Empire
  or given up (a defeat), and the in-game menu offers a withdrawal. The map is
  drawn per world as a period atlas, a cave survey and a star chart
  (`ui/atlas.ts`), scrolled and zoomed, with tabs between the worlds. The hero's
  retinue invades one province a season (a tactical battle, staged by
  `core/empireBattle.ts`), provinces pay gold and resources, buildings and an
  exchange, rival empires that garrison and attack. Each season a rival raises
  troops in proportion to its lands (for its weakest frontier province and a
  spearhead massing for the next blow), marches its interior garrisons one
  province nearer the front, and campaigns: once, or on up to three fronts
  for a great power, though it strikes at the player only once a season. Its
  campaigns are recorded (`EmpireState.events`) and played back on the map
  when the season turns, and the balance of power is kept season by season
  (`EmpireState.history`) for the Great Powers ledger and its chart. The map
  has two modes: political (realms in flat colour, the default) and the
  plain atlas.

  *War and peace* (`EmpireState.relations`, after the grand-strategy
  games): the powers begin at peace, and the independents are fair game to
  all. A power fights only those it is at war with. Each season a rival
  weighs its wars: one going badly (it has lost more provinces than it has
  taken in the last six seasons, or is outmatched) sues for peace and pays
  tribute; one won handsomely ends only for a price; an old stalemate ends
  on even terms (`peaceTerms`). A peace between rivals is made when the
  other side would take it; a peace offered to you is yours to accept. With
  fewer than two wars, a rival may declare war on a neighbour, likelier the
  weaker that neighbour is (`powerStrength`), but not on you in the first
  two years. Peace brings a truce of eight seasons. You declare war from a
  province's panel or the ledger, and sue for peace there on the rival's
  terms. Saves from before diplomacy load with every power at war.

  *Unrest* (`worldSeason`): each season every province but a capital and the
  one your hero stands in feels a pressure: an empty garrison (+1), one unit
  (0) or two or more (−1); conquered from a nation in the last eight seasons
  (+1), or taken in the last four (+½); an empire of over 24 provinces (+½),
  over 40 (+½ more); more than five provinces from the capital (+½); walls
  (−½). At 2 or more unrest grows a step, else it eases. A province twice
  restless may rise (three chances in five): it returns to the nation it was
  taken from if that nation holds land next door (with two of its soldiers),
  or declares itself free (a level-2 independent). Rivals garrison their
  restless provinces first, and keep a soldier back where the land is not
  settled. Your restless provinces are marked and reported.

  *The chronicle* (`EmpireState.start`, `EmpireState.changes`): every change
  of hands is noted with its season (`setOwner`), so who held what in any
  season can be rebuilt (`ownersAt`) and played back on the map. Sites, after the
  Warlords Battlecry campaign map: ruins (a stronger guard; a relic, perhaps
  an artifact), shrines (an attribute point, then experience every season),
  academies (a skill point, then experience for the retinue) and free
  companies (mercenaries of other nations). Each rival ruler is a hero who
  levels, equips what they find, posts to the frontier, leads attacks and
  defends where they stand; beaten, they leave an item and return three
  seasons later. Patrons offer commissions: take a province within four
  seasons for gold and a relic.

  *New worlds*: every world won is recorded (`hall.recordConquest`). Once
  one is, the Empire setup offers a new world beside Hesperia, drawn afresh
  from a seed (`buildWorld`) and named from the phantom isles of the old
  charts (`newWorldName`). From the victory the hero may sail on
  (`nextWorld`): the hero, the most seasoned of the retinue (as many as they
  can lead), the strongroom and half the treasury (up to 500 gold) carry
  over; the rivals there start with more gold and aether, a stronger capital
  garrison and a ruler two levels higher for every world already won
  (`EmpireState.hardship`).

## 16. Dispatches *(v1)*

`core/data/dispatches.ts`, `core/dispatches.ts`: at the start of a season,
from the fourth on and never within five seasons of the last, a Power may
get a dispatch (12%), printed in its own paper. A dispatch needs a city (or
the capital, a coastal city, a large one), a met or warring rival, the
Luminary in the field, the Arcana or the Rifts, or a particular nation; its
city and rival are drawn when it arrives. Each answer is a bundle of effects:
gold, aether, research, a passing mood (unrest for some seasons, shown in the
city's unrest breakdown), population, stored production, troops raised at the
city (one's own, or the rival's deserters), Luminary experience, a relic,
reputation, goodwill with the rival, a lair near the city, or a stretch of
map revealed; some add a gamble. The last answer always costs nothing, and is
taken if the paper goes unread. The AI weighs the answers it can afford.

## 17. Planned
More and intersecting campaigns (the Republic, the Morlocks, the Martians,
the Dragon Throne) · scenario editor · mods.
