# Modding

A mod is a JSON file that changes the game's data. Add it in **Settings →
Mods → Add a mod…**, switch it on or off there, and restart (the button
appears when something has changed). Mods are applied at start-up, in the
order they were added, before any game is made. Saved games remember the
mods they were made with, and the load list warns when the mods in force
differ.

A mod with any mistake is refused whole, and Settings says what is wrong.
`docs/example-mod.json` is a working example.

```json
{
  "id": "guards-and-guns",
  "name": "Guards and Guns",
  "version": "1.0",
  "description": "What it does, in a line.",
  "units": {
    "albion_maxim": { "cost": 125, "ranged": { "attack": 6 } }
  },
  "newUnits": [
    { "id": "albion_guards", "copy": "albion_fusiliers", "name": "Coldstream Guards",
      "tier": 2, "cost": 58, "attack": 5, "defense": 6,
      "abilities": ["firstStrike", "leader"], "requires": ["barracks", "academy"] }
  ],
  "buildings": { "academy": { "cost": 80 } },
  "races": { "brine": { "growth": 0.3 } }
}
```

## Sections

**`id`, `name`** (required), `version`, `description`. The id is lower-case
letters, digits, `-` and `_`.

**`units`**: existing unit id → changes. Any of:

| Field | Range |
|---|---|
| `name`, `desc` | text |
| `tier` | 1–4 |
| `cost` | 0–999 production |
| `upkeepGold`, `upkeepMana` | 0–50 a turn |
| `hp` | 1–200 |
| `attack`, `defense`, `damage`, `resistance` | 0–40 |
| `speed` (battle hexes) | 0–12 |
| `moves` (map movement) | 0–40 |
| `abilities` | a list, replacing the unit's own (see below) |
| `requires` | a list of building ids, replacing the unit's own |
| `ranged` | merged into the unit's ranged attack: `attack`, `damage` (0–40), `range` (1–12), `ammo` (1–30), `kind`; `null` takes it away |

**`newUnits`**: a list of new units, each modelled on an existing one with
`copy` (its look, and every field not given). `id` and `name` are required;
`race` is the nation that raises it (the copied unit's if not given). A new
ranged attack on a unit that had none needs all five ranged fields.

**`buildings`**: building id → `name`, `desc`, `cost` (0–999), `upkeep`
(0–50), `tier` (0–4, the town size needed).

**`races`**: nation id → `name`, `short`, `growth` (0.05–1, thousands of
people a season).

## Ids

- **Nations:** albion, electorate, republic, dragon, brine, tsardom, agartha,
  undermere, morlock, khem, wisdom, sidereal, mars.
- **Buildings:** palisade, walls, barracks, archery, granary, shrine, temple,
  workshop, market, library, stables, station, navalyard, academy, spire,
  wonder.
- **Units:** `<nation>_<name>` as in `src/core/data/units.ts` (for example
  `albion_fusiliers`, `dragon_kites`, `mars_handlers`); the shared navy is
  `navy_*`.
- **Abilities:** flying, astral, darksight, firstStrike, charge,
  regenerate, fireImmune, forester, mountaineer, lifesteal, poison, healer,
  settler, undead, summoned, marksman, fear, naval, torpedo, ram, lantern,
  leader, scout, elusive, transport, siege.
- **Ranged kinds:** arrow, bullet, shell, grenade, fire, magic, light,
  lightning, vril, eldritch, stone (magic, light, lightning, vril and
  eldritch are resisted by Resistance rather than Defence).
