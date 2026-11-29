import type { RaceId } from './races';
import { RACES } from './races';
import type { PlaneId } from './terrain';

export type Ability =
  | 'flying' | 'astral' | 'darksight' | 'firstStrike' | 'charge' | 'regenerate'
  | 'fireImmune' | 'forester' | 'mountaineer' | 'lifesteal' | 'poison' | 'healer'
  | 'settler' | 'undead' | 'summoned' | 'ascendant' | 'marksman' | 'fear';

export const ABILITY_INFO: Record<Ability, { name: string; desc: string }> = {
  flying: { name: 'Flying', desc: 'Crosses water, void and rough ground at cost 2. Ignores battlefield obstacles.' },
  astral: { name: 'Astral', desc: 'May walk the void of the Skein.' },
  darksight: { name: 'Darksight', desc: 'Sees normally in the Emberdeep.' },
  firstStrike: { name: 'First Strike', desc: 'Retaliates before a melee attacker strikes.' },
  charge: { name: 'Charge', desc: '+2 attack on a melee attack made after moving 2+ hexes.' },
  regenerate: { name: 'Regeneration', desc: 'Heals 2 HP each battle round and fully between turns.' },
  fireImmune: { name: 'Fire Immune', desc: 'Immune to fire damage and magma.' },
  forester: { name: 'Forester', desc: 'Moves through forests and groves at reduced cost.' },
  mountaineer: { name: 'Mountaineer', desc: 'Moves through hills and mountains at reduced cost.' },
  lifesteal: { name: 'Life Steal', desc: 'Heals for half the melee damage it deals.' },
  poison: { name: 'Poison', desc: 'Melee hits deal 1 extra damage per 3 hits.' },
  healer: { name: 'Healer', desc: 'Can heal an adjacent ally for 5 HP instead of attacking. Heals its army 2 HP per turn.' },
  settler: { name: 'Settler', desc: 'Can found a new city.' },
  undead: { name: 'Undead', desc: 'Never retreats; immune to life steal.' },
  summoned: { name: 'Summoned', desc: 'Conjured by magic. Upkeep paid in mana.' },
  ascendant: { name: 'Ascendant', desc: 'Your sorcerer-sovereign. Casts combat spells in battle. If slain, re-forms at the capital.' },
  marksman: { name: 'Marksman', desc: 'No penalty for long-range shots.' },
  fear: { name: 'Terrifying', desc: 'Adjacent enemies suffer −1 attack.' },
};

export type Archetype =
  | 'infantry' | 'archer' | 'cavalry' | 'mage' | 'flyer' | 'beast' | 'golem' | 'giant'
  | 'drake' | 'whale' | 'treant' | 'settler' | 'ascendant' | 'spider' | 'skeleton' | 'engine' | 'elemental' | 'wraith';

export interface ModelSpec {
  arch: Archetype;
  scale?: number;
  body: number;
  trim: number;
  skin?: number;
  metal?: number;
  glow?: number;
  weapon?: 'sword' | 'spear' | 'axe' | 'hammer' | 'bow' | 'crossbow' | 'staff' | 'lance' | 'none';
  shield?: boolean;
  mount?: 'horse' | 'stag' | 'hound' | 'gryphon' | 'moth';
  wings?: 'feather' | 'moth' | 'none';
  antlers?: boolean;
  horns?: boolean;
  tail?: boolean;
}

export interface RangedDef {
  attack: number;
  damage: number;
  range: number;
  ammo: number;
  kind: 'arrow' | 'bolt' | 'fire' | 'magic' | 'light' | 'stone';
}

export interface UnitDef {
  id: string;
  name: string;
  race: RaceId | 'monster' | 'summon' | 'any';
  tier: 1 | 2 | 3 | 4;
  /** Production cost. */
  cost: number;
  upkeepGold: number;
  upkeepMana: number;
  hp: number;
  attack: number;
  defense: number;
  damage: number;
  resistance: number;
  ranged?: RangedDef;
  /** Tactical hexes per side-turn. */
  speed: number;
  /** Strategic movement points. */
  moves: number;
  abilities: Ability[];
  requires: string[];
  plane?: PlaneId;
  model: ModelSpec;
  desc: string;
}

const U = (d: UnitDef) => d;
const P = RACES;

export const UNITS: Record<string, UnitDef> = {};
function add(...defs: UnitDef[]) {
  for (const d of defs) UNITS[d.id] = d;
}

// ───────────────────────── Aldermen ─────────────────────────
const al = P.aldermen.palette;
add(
  U({ id: 'alder_settler', name: 'Alder Settlers', race: 'aldermen', tier: 1, cost: 40, upkeepGold: 1, upkeepMana: 0, hp: 8, attack: 1, defense: 2, damage: 1, resistance: 3, speed: 2, moves: 8, abilities: ['settler'], requires: [], model: { arch: 'settler', body: al.cloth, trim: al.accent, skin: al.skin }, desc: 'Colonists with wagons and seed-grain. Founds a new city (costs 1k population).' }),
  U({ id: 'alder_halberdier', name: 'Halberdier', race: 'aldermen', tier: 1, cost: 32, upkeepGold: 1, upkeepMana: 0, hp: 10, attack: 4, defense: 5, damage: 4, resistance: 4, speed: 3, moves: 8, abilities: ['firstStrike'], requires: ['barracks'], model: { arch: 'infantry', body: al.cloth, trim: al.accent, skin: al.skin, metal: al.metal, weapon: 'spear', shield: false }, desc: 'Steady polearm infantry. First Strike blunts cavalry charges.' }),
  U({ id: 'alder_crossbow', name: 'Crossbowman', race: 'aldermen', tier: 1, cost: 38, upkeepGold: 1, upkeepMana: 0, hp: 9, attack: 3, defense: 3, damage: 3, resistance: 4, ranged: { attack: 5, damage: 4, range: 5, ammo: 6, kind: 'bolt' }, speed: 3, moves: 8, abilities: [], requires: ['archery'], model: { arch: 'archer', body: al.cloth, trim: al.accent, skin: al.skin, metal: al.metal, weapon: 'crossbow' }, desc: 'Heavy bolts punch through armour.' }),
  U({ id: 'alder_knight', name: 'Knight of the Banner', race: 'aldermen', tier: 2, cost: 78, upkeepGold: 2, upkeepMana: 0, hp: 16, attack: 6, defense: 6, damage: 5, resistance: 5, speed: 4, moves: 12, abilities: ['charge'], requires: ['stables'], model: { arch: 'cavalry', body: al.cloth, trim: al.accent, skin: al.skin, metal: al.metal, weapon: 'lance', shield: true, mount: 'horse' }, desc: 'Armoured lancers. Devastating on the charge.' }),
  U({ id: 'alder_sunpriest', name: 'Sunpriest', race: 'aldermen', tier: 2, cost: 70, upkeepGold: 2, upkeepMana: 0, hp: 10, attack: 3, defense: 4, damage: 3, resistance: 8, ranged: { attack: 6, damage: 4, range: 4, ammo: 4, kind: 'light' }, speed: 3, moves: 8, abilities: ['healer'], requires: ['temple'], model: { arch: 'mage', body: 0xf0e6c8, trim: al.accent, skin: al.skin, glow: 0xffe08a, weapon: 'staff' }, desc: 'Channels sunfire at foes and mends allies.' }),
  U({ id: 'alder_paladin', name: 'Oathsworn Paladin', race: 'aldermen', tier: 3, cost: 120, upkeepGold: 4, upkeepMana: 0, hp: 22, attack: 7, defense: 8, damage: 6, resistance: 8, speed: 3, moves: 8, abilities: ['firstStrike'], requires: ['academy'], model: { arch: 'infantry', scale: 1.15, body: 0xe8e0d0, trim: al.accent, skin: al.skin, metal: 0xe0d8c0, weapon: 'hammer', shield: true }, desc: 'Plate-clad champions sworn to the Banner.' }),
  U({ id: 'alder_gryphon', name: 'Gryphon Rider', race: 'aldermen', tier: 4, cost: 220, upkeepGold: 7, upkeepMana: 0, hp: 32, attack: 9, defense: 6, damage: 7, resistance: 7, speed: 5, moves: 14, abilities: ['flying', 'charge'], requires: ['wonder'], model: { arch: 'cavalry', scale: 1.2, body: al.cloth, trim: al.accent, skin: al.skin, metal: al.metal, weapon: 'lance', mount: 'gryphon', wings: 'feather' }, desc: 'Sky-knights on great gryphons.' }),
);

// ───────────────────────── Thornkin ─────────────────────────
const th = P.thornkin.palette;
add(
  U({ id: 'thorn_settler', name: 'Thornkin Seedbearers', race: 'thornkin', tier: 1, cost: 40, upkeepGold: 1, upkeepMana: 0, hp: 8, attack: 1, defense: 2, damage: 1, resistance: 3, speed: 2, moves: 8, abilities: ['settler', 'forester'], requires: [], model: { arch: 'settler', body: th.cloth, trim: th.accent, skin: th.skin, antlers: true }, desc: 'Carry a living seedling of the First Root. Founds a new city.' }),
  U({ id: 'thorn_guard', name: 'Thornguard', race: 'thornkin', tier: 1, cost: 30, upkeepGold: 1, upkeepMana: 0, hp: 10, attack: 4, defense: 4, damage: 4, resistance: 4, speed: 3, moves: 9, abilities: ['forester'], requires: ['barracks'], model: { arch: 'infantry', body: th.cloth, trim: th.accent, skin: th.skin, metal: th.metal, weapon: 'sword', shield: true, antlers: true }, desc: 'Bark-shielded warriors of the hedge.' }),
  U({ id: 'thorn_archer', name: 'Briar Archer', race: 'thornkin', tier: 1, cost: 36, upkeepGold: 1, upkeepMana: 0, hp: 8, attack: 3, defense: 3, damage: 3, resistance: 4, ranged: { attack: 5, damage: 4, range: 6, ammo: 8, kind: 'arrow' }, speed: 3, moves: 9, abilities: ['forester'], requires: ['archery'], model: { arch: 'archer', body: th.cloth, trim: th.accent, skin: th.skin, weapon: 'bow', antlers: true }, desc: 'Longbows of living yew. Long range, plenty of arrows.' }),
  U({ id: 'thorn_stagrider', name: 'Stag Rider', race: 'thornkin', tier: 2, cost: 74, upkeepGold: 2, upkeepMana: 0, hp: 15, attack: 6, defense: 4, damage: 5, resistance: 5, speed: 5, moves: 14, abilities: ['forester', 'charge'], requires: ['stables'], model: { arch: 'cavalry', body: th.cloth, trim: th.accent, skin: th.skin, metal: th.metal, weapon: 'spear', mount: 'stag', antlers: true }, desc: 'Swift riders on great white stags.' }),
  U({ id: 'thorn_grovecaller', name: 'Grovecaller', race: 'thornkin', tier: 2, cost: 68, upkeepGold: 2, upkeepMana: 0, hp: 10, attack: 3, defense: 4, damage: 3, resistance: 8, ranged: { attack: 5, damage: 5, range: 4, ammo: 4, kind: 'magic' }, speed: 3, moves: 9, abilities: ['healer', 'forester'], requires: ['temple'], model: { arch: 'mage', body: 0x5a7a3a, trim: th.accent, skin: th.skin, glow: 0xb0ff7a, weapon: 'staff', antlers: true }, desc: 'Druids who sing thorns from the earth.' }),
  U({ id: 'thorn_warden', name: 'Briar Warden', race: 'thornkin', tier: 3, cost: 115, upkeepGold: 4, upkeepMana: 0, hp: 22, attack: 7, defense: 7, damage: 6, resistance: 7, speed: 3, moves: 9, abilities: ['forester', 'regenerate'], requires: ['academy'], model: { arch: 'infantry', scale: 1.2, body: 0x4a5a2a, trim: th.accent, skin: 0x6a5030, metal: th.metal, weapon: 'axe', antlers: true }, desc: 'Ancient guardians whose wounds close like bark.' }),
  U({ id: 'thorn_treant', name: 'Elder Treant', race: 'thornkin', tier: 4, cost: 230, upkeepGold: 7, upkeepMana: 0, hp: 46, attack: 10, defense: 9, damage: 8, resistance: 8, speed: 2, moves: 8, abilities: ['forester', 'regenerate', 'fear'], requires: ['wonder'], model: { arch: 'treant', scale: 1.5, body: 0x5a4028, trim: 0x5a8a3a, glow: 0xc8ff8a }, desc: 'A walking forest-lord. Slow, colossal, unkillable.' }),
);

// ───────────────────────── Forgebound ─────────────────────────
const fg = P.forgebound.palette;
add(
  U({ id: 'forge_settler', name: 'Forgebound Delvers', race: 'forgebound', tier: 1, cost: 40, upkeepGold: 1, upkeepMana: 0, hp: 10, attack: 1, defense: 3, damage: 1, resistance: 4, speed: 2, moves: 7, abilities: ['settler', 'darksight', 'mountaineer'], requires: [], plane: 1, model: { arch: 'settler', body: fg.cloth, trim: fg.accent, skin: fg.skin }, desc: 'Miners and masons ready to carve a new hold.' }),
  U({ id: 'forge_shieldwall', name: 'Shieldwall', race: 'forgebound', tier: 1, cost: 34, upkeepGold: 1, upkeepMana: 0, hp: 12, attack: 4, defense: 6, damage: 4, resistance: 5, speed: 2, moves: 7, abilities: ['darksight', 'mountaineer'], requires: ['barracks'], plane: 1, model: { arch: 'infantry', scale: 0.85, body: fg.cloth, trim: fg.accent, skin: fg.skin, metal: fg.metal, weapon: 'axe', shield: true }, desc: 'Stout dwarves behind tower shields.' }),
  U({ id: 'forge_arbalest', name: 'Arbalester', race: 'forgebound', tier: 1, cost: 40, upkeepGold: 1, upkeepMana: 0, hp: 10, attack: 3, defense: 4, damage: 3, resistance: 5, ranged: { attack: 6, damage: 5, range: 5, ammo: 5, kind: 'bolt' }, speed: 2, moves: 7, abilities: ['darksight', 'mountaineer'], requires: ['archery'], plane: 1, model: { arch: 'archer', scale: 0.85, body: fg.cloth, trim: fg.accent, skin: fg.skin, metal: fg.metal, weapon: 'crossbow' }, desc: 'Geared arbalests that crack armour.' }),
  U({ id: 'forge_hammerguard', name: 'Hammerguard', race: 'forgebound', tier: 2, cost: 76, upkeepGold: 2, upkeepMana: 0, hp: 17, attack: 7, defense: 6, damage: 5, resistance: 6, speed: 3, moves: 8, abilities: ['darksight', 'mountaineer'], requires: ['stables'], plane: 1, model: { arch: 'infantry', scale: 0.95, body: 0x5a2a20, trim: fg.accent, skin: fg.skin, metal: 0xa0a4ac, weapon: 'hammer' }, desc: 'Veterans with rune-hammers.' }),
  U({ id: 'forge_runesmith', name: 'Runesmith', race: 'forgebound', tier: 2, cost: 70, upkeepGold: 2, upkeepMana: 0, hp: 12, attack: 4, defense: 5, damage: 3, resistance: 9, ranged: { attack: 6, damage: 4, range: 4, ammo: 4, kind: 'magic' }, speed: 2, moves: 7, abilities: ['darksight', 'healer'], requires: ['temple'], plane: 1, model: { arch: 'mage', scale: 0.85, body: 0x4a3a30, trim: fg.accent, skin: fg.skin, glow: 0xff9a3a, weapon: 'hammer' }, desc: 'Inscribes burning runes on foes and armour alike.' }),
  U({ id: 'forge_golem', name: 'Forge Golem', race: 'forgebound', tier: 3, cost: 125, upkeepGold: 4, upkeepMana: 0, hp: 30, attack: 8, defense: 9, damage: 6, resistance: 9, speed: 2, moves: 7, abilities: ['darksight', 'fireImmune'], requires: ['academy'], plane: 1, model: { arch: 'golem', scale: 1.3, body: 0x6a6460, trim: 0x3a3330, glow: 0xff7a2a }, desc: 'A furnace-hearted construct of iron and stone.' }),
  U({ id: 'forge_ironclad', name: 'Ironclad Engine', race: 'forgebound', tier: 4, cost: 240, upkeepGold: 7, upkeepMana: 0, hp: 40, attack: 9, defense: 10, damage: 7, resistance: 8, ranged: { attack: 8, damage: 6, range: 6, ammo: 4, kind: 'stone' }, speed: 2, moves: 8, abilities: ['darksight', 'fireImmune'], requires: ['wonder'], plane: 1, model: { arch: 'engine', scale: 1.4, body: 0x5a5c60, trim: fg.accent, metal: 0x8c8f96, glow: 0xff9a3a }, desc: 'A steam-belching war machine with a cannon.' }),
);

// ───────────────────────── Emberkin ─────────────────────────
const em = P.emberkin.palette;
add(
  U({ id: 'ember_settler', name: 'Emberkin Kindlers', race: 'emberkin', tier: 1, cost: 40, upkeepGold: 1, upkeepMana: 0, hp: 8, attack: 1, defense: 2, damage: 1, resistance: 3, speed: 2, moves: 8, abilities: ['settler', 'darksight', 'fireImmune'], requires: [], plane: 1, model: { arch: 'settler', body: em.cloth, trim: em.accent, skin: em.skin, tail: true }, desc: 'Bearers of a living flame to light a new city.' }),
  U({ id: 'ember_cinderblade', name: 'Cinderblade', race: 'emberkin', tier: 1, cost: 32, upkeepGold: 1, upkeepMana: 0, hp: 10, attack: 5, defense: 3, damage: 4, resistance: 4, speed: 3, moves: 8, abilities: ['darksight', 'fireImmune'], requires: ['barracks'], plane: 1, model: { arch: 'infantry', body: em.cloth, trim: em.accent, skin: em.skin, metal: em.metal, weapon: 'sword', tail: true }, desc: 'Ferocious swordsmen with glowing obsidian blades.' }),
  U({ id: 'ember_spitter', name: 'Flamespitter', race: 'emberkin', tier: 1, cost: 38, upkeepGold: 1, upkeepMana: 0, hp: 8, attack: 3, defense: 3, damage: 3, resistance: 4, ranged: { attack: 5, damage: 4, range: 4, ammo: 6, kind: 'fire' }, speed: 3, moves: 8, abilities: ['darksight', 'fireImmune'], requires: ['archery'], plane: 1, model: { arch: 'archer', body: em.cloth, trim: em.accent, skin: em.skin, glow: 0xff7a2a, weapon: 'none', tail: true }, desc: 'Spits gouts of liquid fire.' }),
  U({ id: 'ember_hound', name: 'Magma Hound', race: 'emberkin', tier: 2, cost: 72, upkeepGold: 2, upkeepMana: 0, hp: 14, attack: 6, defense: 4, damage: 5, resistance: 5, speed: 5, moves: 13, abilities: ['darksight', 'fireImmune', 'charge'], requires: ['stables'], plane: 1, model: { arch: 'beast', body: 0x2a1a14, trim: 0xff6a1a, glow: 0xff6a1a }, desc: 'Molten-veined hunting beasts.' }),
  U({ id: 'ember_pyresage', name: 'Pyre Sage', race: 'emberkin', tier: 2, cost: 72, upkeepGold: 2, upkeepMana: 0, hp: 10, attack: 3, defense: 3, damage: 3, resistance: 8, ranged: { attack: 7, damage: 5, range: 4, ammo: 4, kind: 'fire' }, speed: 3, moves: 8, abilities: ['darksight', 'fireImmune', 'healer'], requires: ['temple'], plane: 1, model: { arch: 'mage', body: 0x3a1a1a, trim: em.accent, skin: em.skin, glow: 0xff8a2a, weapon: 'staff', tail: true }, desc: 'Fire-priests who cauterise allies and incinerate foes.' }),
  U({ id: 'ember_scaleguard', name: 'Obsidian Scaleguard', race: 'emberkin', tier: 3, cost: 118, upkeepGold: 4, upkeepMana: 0, hp: 22, attack: 8, defense: 7, damage: 6, resistance: 7, speed: 3, moves: 8, abilities: ['darksight', 'fireImmune', 'firstStrike'], requires: ['academy'], plane: 1, model: { arch: 'infantry', scale: 1.2, body: 0x1a1414, trim: em.accent, skin: em.skin, metal: 0x2a2a30, weapon: 'spear', shield: true, tail: true }, desc: 'Elite guards in volcanic-glass armour.' }),
  U({ id: 'ember_drake', name: 'Scorch Drake', race: 'emberkin', tier: 4, cost: 225, upkeepGold: 7, upkeepMana: 0, hp: 36, attack: 10, defense: 6, damage: 8, resistance: 7, ranged: { attack: 8, damage: 6, range: 3, ammo: 3, kind: 'fire' }, speed: 5, moves: 14, abilities: ['flying', 'darksight', 'fireImmune'], requires: ['wonder'], plane: 1, model: { arch: 'drake', scale: 1.4, body: 0x8a2a14, trim: 0x2a1410, glow: 0xffa040, wings: 'feather' }, desc: 'A young dragon of the magma seas.' }),
);

// ───────────────────────── Lumari ─────────────────────────
const lu = P.lumari.palette;
add(
  U({ id: 'lumari_settler', name: 'Lumari Lightbearers', race: 'lumari', tier: 1, cost: 40, upkeepGold: 1, upkeepMana: 0, hp: 7, attack: 1, defense: 2, damage: 1, resistance: 5, speed: 3, moves: 9, abilities: ['settler', 'astral'], requires: [], plane: 2, model: { arch: 'settler', body: lu.cloth, trim: lu.accent, skin: lu.skin, wings: 'moth' }, desc: 'Carry a mote of starlight to kindle a new spire-city.' }),
  U({ id: 'lumari_lancer', name: 'Gleam Lancer', race: 'lumari', tier: 1, cost: 32, upkeepGold: 1, upkeepMana: 0, hp: 8, attack: 4, defense: 3, damage: 4, resistance: 6, speed: 4, moves: 10, abilities: ['astral'], requires: ['barracks'], plane: 2, model: { arch: 'infantry', body: lu.cloth, trim: lu.accent, skin: lu.skin, metal: lu.metal, weapon: 'spear', wings: 'moth' }, desc: 'Light, quick spear-dancers.' }),
  U({ id: 'lumari_glimmerbow', name: 'Glimmerbow', race: 'lumari', tier: 1, cost: 38, upkeepGold: 1, upkeepMana: 0, hp: 7, attack: 3, defense: 3, damage: 3, resistance: 6, ranged: { attack: 5, damage: 4, range: 6, ammo: 6, kind: 'light' }, speed: 4, moves: 10, abilities: ['astral', 'marksman'], requires: ['archery'], plane: 2, model: { arch: 'archer', body: lu.cloth, trim: lu.accent, skin: lu.skin, glow: lu.accent, weapon: 'bow', wings: 'moth' }, desc: 'Fires bolts of condensed starlight without falloff.' }),
  U({ id: 'lumari_mothrider', name: 'Moth Rider', race: 'lumari', tier: 2, cost: 76, upkeepGold: 2, upkeepMana: 0, hp: 13, attack: 5, defense: 4, damage: 5, resistance: 6, speed: 5, moves: 14, abilities: ['flying', 'astral'], requires: ['stables'], plane: 2, model: { arch: 'cavalry', body: lu.cloth, trim: lu.accent, skin: lu.skin, metal: lu.metal, weapon: 'lance', mount: 'moth', wings: 'moth' }, desc: 'Riders on great luminous moths.' }),
  U({ id: 'lumari_starweaver', name: 'Starweaver', race: 'lumari', tier: 2, cost: 72, upkeepGold: 2, upkeepMana: 0, hp: 9, attack: 3, defense: 3, damage: 3, resistance: 9, ranged: { attack: 7, damage: 5, range: 5, ammo: 5, kind: 'magic' }, speed: 4, moves: 10, abilities: ['astral', 'healer'], requires: ['temple'], plane: 2, model: { arch: 'mage', body: 0x3a3a80, trim: lu.accent, skin: lu.skin, glow: 0x9af0ff, weapon: 'staff', wings: 'moth' }, desc: 'Spins starlight into spears and salves.' }),
  U({ id: 'lumari_aurora', name: 'Aurora Knight', race: 'lumari', tier: 3, cost: 118, upkeepGold: 4, upkeepMana: 0, hp: 20, attack: 7, defense: 7, damage: 6, resistance: 9, speed: 4, moves: 11, abilities: ['astral', 'firstStrike'], requires: ['academy'], plane: 2, model: { arch: 'infantry', scale: 1.15, body: 0x2a4a7a, trim: 0x9af0ff, skin: lu.skin, metal: 0xc8e0ff, glow: 0x9af0ff, weapon: 'sword', shield: true, wings: 'moth' }, desc: 'Knights clad in solid aurora.' }),
  U({ id: 'lumari_voidwhale', name: 'Voidwhale', race: 'lumari', tier: 4, cost: 235, upkeepGold: 7, upkeepMana: 0, hp: 50, attack: 9, defense: 7, damage: 8, resistance: 9, speed: 3, moves: 12, abilities: ['flying', 'astral', 'regenerate', 'fear'], requires: ['wonder'], plane: 2, model: { arch: 'whale', scale: 1.6, body: 0x3a4a8a, trim: 0xc8d8ff, glow: 0x9af0ff }, desc: 'A leviathan that swims the void between islands.' }),
);

// ───────────────────────── Ascendant ─────────────────────────
add(
  U({ id: 'ascendant', name: 'Ascendant', race: 'any', tier: 3, cost: 0, upkeepGold: 0, upkeepMana: 0, hp: 22, attack: 5, defense: 6, damage: 4, resistance: 10, ranged: { attack: 6, damage: 5, range: 5, ammo: 99, kind: 'magic' }, speed: 3, moves: 10, abilities: ['ascendant', 'darksight'], requires: [], model: { arch: 'ascendant', scale: 1.1, body: 0x2a2a3a, trim: 0xe0c070, skin: 0xd9ad88, glow: 0xa0e0ff, weapon: 'staff' }, desc: 'A sorcerer-sovereign who can pull the threads of the Loom.' }),
);

// ───────────────────────── Monsters ─────────────────────────
add(
  U({ id: 'mon_wolf', name: 'Dire Wolf', race: 'monster', tier: 1, cost: 30, upkeepGold: 1, upkeepMana: 0, hp: 10, attack: 5, defense: 3, damage: 4, resistance: 3, speed: 5, moves: 12, abilities: ['charge', 'forester'], requires: [], model: { arch: 'beast', body: 0x5a5a5a, trim: 0x3a3a3a } , desc: 'Pack hunters of the wild places.' }),
  U({ id: 'mon_brigand', name: 'Brigand', race: 'monster', tier: 1, cost: 30, upkeepGold: 1, upkeepMana: 0, hp: 9, attack: 4, defense: 3, damage: 4, resistance: 3, speed: 3, moves: 8, abilities: [], requires: [], model: { arch: 'infantry', body: 0x4a3a2a, trim: 0x8a2a2a, skin: 0xc8946a, metal: 0x7a7a7a, weapon: 'axe' }, desc: 'Cutthroats squatting in old ruins.' }),
  U({ id: 'mon_spider', name: 'Gloom Spider', race: 'monster', tier: 1, cost: 34, upkeepGold: 1, upkeepMana: 0, hp: 12, attack: 5, defense: 4, damage: 4, resistance: 4, speed: 4, moves: 10, abilities: ['poison', 'darksight', 'mountaineer'], requires: [], model: { arch: 'spider', body: 0x2a2430, trim: 0x8a3aa0, glow: 0xd04aff }, desc: 'Venomous cave-hunters the size of ponies.' }),
  U({ id: 'mon_wisp', name: 'Void Mote', race: 'monster', tier: 1, cost: 30, upkeepGold: 1, upkeepMana: 0, hp: 8, attack: 4, defense: 4, damage: 4, resistance: 8, ranged: { attack: 5, damage: 3, range: 4, ammo: 6, kind: 'light' }, speed: 4, moves: 10, abilities: ['flying', 'astral'], requires: [], model: { arch: 'elemental', scale: 0.8, body: 0x6a5ab8, trim: 0x9af0ff, glow: 0x9af0ff }, desc: 'Flickering motes of lost starlight.' }),
  U({ id: 'mon_wraith', name: 'Hollow Wraith', race: 'monster', tier: 2, cost: 70, upkeepGold: 2, upkeepMana: 0, hp: 14, attack: 6, defense: 5, damage: 5, resistance: 9, speed: 4, moves: 10, abilities: ['flying', 'lifesteal', 'undead', 'darksight'], requires: [], model: { arch: 'wraith', body: 0x2a3a3a, trim: 0x7affd0, glow: 0x7affd0 }, desc: 'Echoes of those lost in the Unravelling.' }),
  U({ id: 'mon_flame', name: 'Living Flame', race: 'monster', tier: 2, cost: 75, upkeepGold: 2, upkeepMana: 0, hp: 18, attack: 7, defense: 5, damage: 6, resistance: 7, speed: 4, moves: 10, abilities: ['fireImmune', 'darksight'], requires: [], model: { arch: 'elemental', scale: 1.15, body: 0xff6a1a, trim: 0xffd04a, glow: 0xff8a2a }, desc: 'A fire-spirit loosed from the magma.' }),
  U({ id: 'mon_giant', name: 'Stone Giant', race: 'monster', tier: 3, cost: 130, upkeepGold: 4, upkeepMana: 0, hp: 34, attack: 9, defense: 8, damage: 7, resistance: 6, ranged: { attack: 7, damage: 6, range: 4, ammo: 3, kind: 'stone' }, speed: 3, moves: 8, abilities: ['mountaineer'], requires: [], model: { arch: 'giant', scale: 1.6, body: 0x7a746a, trim: 0x5a5048, skin: 0x9a8a7a } , desc: 'Boulder-hurling hill giants.' }),
  U({ id: 'mon_shardling', name: 'Shard Colossus', race: 'monster', tier: 3, cost: 130, upkeepGold: 4, upkeepMana: 0, hp: 30, attack: 8, defense: 9, damage: 7, resistance: 9, speed: 2, moves: 7, abilities: ['astral'], requires: [], model: { arch: 'golem', scale: 1.4, body: 0x6d6a8f, trim: 0xb0c0ff, glow: 0x9af0ff }, desc: 'A guardian of living starglass.' }),
  U({ id: 'mon_wyrm', name: 'Elder Wyrm', race: 'monster', tier: 4, cost: 260, upkeepGold: 8, upkeepMana: 0, hp: 60, attack: 12, defense: 9, damage: 9, resistance: 10, ranged: { attack: 10, damage: 7, range: 3, ammo: 3, kind: 'fire' }, speed: 5, moves: 14, abilities: ['flying', 'fireImmune', 'fear', 'darksight'], requires: [], model: { arch: 'drake', scale: 1.9, body: 0x3a5a3a, trim: 0xc8a040, glow: 0xffc040, wings: 'feather', horns: true }, desc: 'An ancient dragon older than the Unravelling.' }),
);

// ───────────────────────── Summons ─────────────────────────
add(
  U({ id: 'sum_salamander', name: 'Salamander', race: 'summon', tier: 2, cost: 0, upkeepGold: 0, upkeepMana: 2, hp: 14, attack: 6, defense: 4, damage: 5, resistance: 6, speed: 4, moves: 10, abilities: ['summoned', 'fireImmune', 'darksight'], requires: [], model: { arch: 'beast', body: 0xd04a1a, trim: 0xffb030, glow: 0xff8a2a, tail: true }, desc: 'A conjured fire-lizard.' }),
  U({ id: 'sum_frostwolf', name: 'Rime Wolf', race: 'summon', tier: 2, cost: 0, upkeepGold: 0, upkeepMana: 2, hp: 14, attack: 6, defense: 5, damage: 4, resistance: 6, speed: 5, moves: 12, abilities: ['summoned', 'charge'], requires: [], model: { arch: 'beast', body: 0xd0e8f8, trim: 0x6ab0e0, glow: 0x9ad8ff } , desc: 'A wolf of living ice.' }),
  U({ id: 'sum_golem', name: 'Earthen Golem', race: 'summon', tier: 3, cost: 0, upkeepGold: 0, upkeepMana: 3, hp: 28, attack: 7, defense: 9, damage: 5, resistance: 8, speed: 2, moves: 7, abilities: ['summoned', 'mountaineer', 'darksight'], requires: [], model: { arch: 'golem', scale: 1.3, body: 0x7a6a50, trim: 0x4a8a3a, glow: 0x9aff6a }, desc: 'Moss-grown stone given purpose.' }),
  U({ id: 'sum_stormhawk', name: 'Storm Hawk', race: 'summon', tier: 2, cost: 0, upkeepGold: 0, upkeepMana: 2, hp: 12, attack: 6, defense: 3, damage: 5, resistance: 6, speed: 6, moves: 16, abilities: ['summoned', 'flying'], requires: [], model: { arch: 'flyer', body: 0x6a7a9a, trim: 0xe0f0ff, glow: 0xc0e0ff, wings: 'feather' }, desc: 'A raptor wreathed in lightning.' }),
  U({ id: 'sum_hart', name: 'Gladehart', race: 'summon', tier: 2, cost: 0, upkeepGold: 0, upkeepMana: 2, hp: 15, attack: 5, defense: 5, damage: 4, resistance: 8, speed: 5, moves: 12, abilities: ['summoned', 'healer', 'regenerate', 'forester'], requires: [], model: { arch: 'beast', body: 0xf0f0e0, trim: 0xc8ff8a, glow: 0xd0ffa0, antlers: true }, desc: 'A radiant stag of the First Spring.' }),
  U({ id: 'sum_skeleton', name: 'Risen Warrior', race: 'summon', tier: 1, cost: 0, upkeepGold: 0, upkeepMana: 1, hp: 9, attack: 4, defense: 3, damage: 3, resistance: 6, speed: 3, moves: 8, abilities: ['summoned', 'undead', 'darksight'], requires: [], model: { arch: 'skeleton', body: 0xd8d0b8, trim: 0x4a3a5a, metal: 0x6a6a6a, glow: 0x7affd0, weapon: 'sword', shield: true }, desc: 'Bones bound by Dusk.' }),
);

export function unitDef(id: string): UnitDef {
  const d = UNITS[id];
  if (!d) throw new Error(`Unknown unit ${id}`);
  return d;
}

export function raceUnits(race: RaceId): UnitDef[] {
  return Object.values(UNITS).filter((u) => u.race === race);
}

export function settlerFor(race: RaceId): UnitDef {
  return raceUnits(race).find((u) => u.abilities.includes('settler'))!;
}

export function hasAbility(def: UnitDef, a: Ability): boolean {
  return def.abilities.includes(a);
}

/** Heuristic combat power of a full-health unit, used by AI and UI. */
export function unitPower(def: UnitDef, hp = def.hp, level = 0): number {
  const atk = def.attack + level;
  const dfn = def.defense + level;
  const r = def.ranged ? def.ranged.attack * 0.8 + def.ranged.damage * 0.4 : 0;
  const abil = 1 + def.abilities.filter((a) => a !== 'settler' && a !== 'darksight').length * 0.06;
  return hp * (atk + dfn + r + def.damage * 0.8 + def.resistance * 0.15) * abil * 0.1;
}
