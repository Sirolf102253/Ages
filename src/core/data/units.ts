import type { Headgear, RaceId } from './races';
import { RACES } from './races';
import type { PlaneId } from './terrain';

export type Ability =
  | 'flying' | 'astral' | 'darksight' | 'firstStrike' | 'charge' | 'regenerate'
  | 'fireImmune' | 'forester' | 'mountaineer' | 'lifesteal' | 'poison' | 'healer'
  | 'settler' | 'undead' | 'summoned' | 'ascendant' | 'marksman' | 'fear' | 'naval' | 'torpedo' | 'ram' | 'lantern'
  | 'leader' | 'scout' | 'elusive' | 'companion' | 'transport' | 'siege';

export const ABILITY_INFO: Record<Ability, { name: string; desc: string }> = {
  flying: { name: 'Flying', desc: 'Crosses water, the open aether and rough ground at cost 2. Ignores battlefield obstacles.' },
  astral: { name: 'Aetheric', desc: 'May cross the open aether and suffers no aether-sickness.' },
  darksight: { name: 'Darksight', desc: 'Sees and fights normally in the Hollow Earth.' },
  firstStrike: { name: 'First Strike', desc: 'Bayonet wall: retaliates before a melee attacker strikes.' },
  charge: { name: 'Charge', desc: '+2 attack on a melee attack made after moving 2+ hexes.' },
  regenerate: { name: 'Regeneration', desc: 'Heals 2 HP each battle round and fully between turns.' },
  fireImmune: { name: 'Fire-proof', desc: 'Immune to fire damage and magma.' },
  forester: { name: 'Forester', desc: 'Moves through forests, fungus forests and coral at reduced cost.' },
  mountaineer: { name: 'Mountaineer', desc: 'Moves through hills, mountains and monoliths at reduced cost.' },
  lifesteal: { name: 'Life Drain', desc: 'Heals for half the melee damage it deals.' },
  poison: { name: 'Venom', desc: 'Melee hits deal 1 extra damage per 3 hits.' },
  healer: { name: 'Healer', desc: 'Can heal an adjacent ally for 5 HP instead of attacking. Heals its stack 2 HP per turn.' },
  settler: { name: 'Colonist', desc: 'Can found a new city.' },
  undead: { name: 'Undead', desc: 'Already dead; immune to life drain.' },
  summoned: { name: 'Summoned', desc: 'Called up by ritual. Upkeep paid in aether.' },
  ascendant: { name: 'Luminary', desc: 'Your extraordinary leader. Works combat rituals in battle. If slain, re-coalesces at the capital.' },
  marksman: { name: 'Marksman', desc: 'No penalty for long-range shots.' },
  fear: { name: 'Terror', desc: 'Adjacent enemies suffer −1 attack.' },
  naval: { name: 'Naval', desc: 'Sails oceans and shallows; cannot go ashore. May bombard adjacent coastal hexes but never captures them.' },
  leader: { name: 'Leader', desc: 'Every other allied unit in the battle gains +1 attack.' },
  scout: { name: 'Scout', desc: '+2 sight on the map.' },
  elusive: { name: 'Elusive', desc: 'Ranged attacks against this unit suffer \u22123 attack.' },
  companion: { name: 'Companion', desc: 'An extraordinary individual in your service. Unique; gains levels quickly.' },
  siege: { name: 'Siege Engine', desc: 'Batters fortifications: triple damage to walls, gates and towers, and wears down a besieged city\u2019s walls twice as fast.' },
  torpedo: { name: 'Torpedo Tubes', desc: 'Can fire a torpedo at a ship within 3 hexes, holing it below the waterline.' },
  ram: { name: 'Ram', desc: 'Can ram (or seize) an adjacent ship, holing it below the waterline.' },
  lantern: { name: 'Lanterns', desc: 'Carries searchlights or lamps that drive back the dark: allies nearby fight without the Hollow Earth’s darkness penalty.' },
  transport: { name: 'Transport', desc: 'Carries up to 4 land units across water. Troops board by moving onto it (ending their turn) and go ashore onto an adjacent hex. If the ship is sunk, those aboard are lost.' },
};

export type Archetype =
  | 'infantry' | 'rifleman' | 'archer' | 'cavalry' | 'mage' | 'flyer' | 'beast' | 'golem' | 'giant' | 'drake'
  | 'settler' | 'ascendant' | 'spider' | 'skeleton' | 'elemental' | 'wraith'
  | 'gunteam' | 'artillery' | 'landship' | 'airship' | 'ship'
  | 'sauropod' | 'theropod' | 'mummy' | 'jackal' | 'sphinx' | 'deepone' | 'shoggoth' | 'starspawn' | 'firebird' | 'gaunt'
  | 'submarine' | 'tripod' | 'tower';

export interface ModelSpec {
  arch: Archetype;
  scale?: number;
  body: number;
  trim: number;
  skin?: number;
  metal?: number;
  glow?: number;
  weapon?: 'sword' | 'spear' | 'axe' | 'hammer' | 'bow' | 'rifle' | 'staff' | 'lance' | 'pistol' | 'cane' | 'none';
  shield?: boolean;
  hat?: Headgear;
  mount?: 'horse' | 'bear' | 'raptor' | 'chariot' | 'gaunt';
  wings?: 'feather' | 'bat' | 'none';
  horns?: boolean;
  antlers?: boolean;
  /** Which sculpted creature to use where an archetype has several (e.g. a lizard-like beast). */
  form?: 'lizard';
  /** Ships: number of gun turrets. */
  turrets?: number;
}

export type RangedKind = 'arrow' | 'bullet' | 'shell' | 'grenade' | 'fire' | 'magic' | 'light' | 'lightning' | 'vril' | 'eldritch' | 'stone';

export interface RangedDef {
  attack: number;
  damage: number;
  range: number;
  ammo: number;
  kind: RangedKind;
}

/** Ranged kinds resisted by Resistance rather than Defence. */
export const ARCANE_KINDS: readonly RangedKind[] = ['magic', 'light', 'lightning', 'vril', 'eldritch'];

export interface UnitDef {
  id: string;
  name: string;
  race: RaceId | 'monster' | 'summon' | 'any' | 'navy' | 'companion';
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

// A rifle volley: short range, two shots, then the bayonet.
const VOLLEY = (attack = 4): RangedDef => ({ attack, damage: 3, range: 3, ammo: 2, kind: 'bullet' });

// ───────────────────────── Albion ─────────────────────────
const al = P.albion.palette;
add(
  U({ id: 'albion_colonists', name: 'Colonial Expedition', race: 'albion', tier: 1, cost: 40, upkeepGold: 1, upkeepMana: 0, hp: 8, attack: 1, defense: 2, damage: 1, resistance: 3, speed: 2, moves: 8, abilities: ['settler'], requires: [], model: { arch: 'settler', body: 0xc8b48a, trim: al.cloth, skin: al.skin, hat: 'pith' }, desc: 'Surveyors, missionaries and a great deal of luggage. Founds a new city (costs 1k population).' }),
  U({ id: 'albion_fusiliers', name: 'Redcoat Fusiliers', race: 'albion', tier: 1, cost: 32, upkeepGold: 1, upkeepMana: 0, hp: 10, attack: 4, defense: 5, damage: 4, resistance: 4, ranged: VOLLEY(), speed: 3, moves: 8, abilities: ['firstStrike'], requires: ['barracks'], model: { arch: 'rifleman', body: al.cloth, trim: 0x1c1c28, skin: al.skin, metal: al.metal, weapon: 'rifle', hat: 'pith' }, desc: 'Line infantry. One volley, then a wall of bayonets that blunts any charge.' }),
  U({ id: 'albion_riflemen', name: 'Rifle Brigade', race: 'albion', tier: 1, cost: 38, upkeepGold: 1, upkeepMana: 0, hp: 9, attack: 3, defense: 3, damage: 3, resistance: 4, ranged: { attack: 5, damage: 4, range: 6, ammo: 6, kind: 'bullet' }, speed: 3, moves: 8, abilities: ['marksman'], requires: ['archery'], model: { arch: 'rifleman', body: 0x2a4a30, trim: 0x1c1c18, skin: al.skin, metal: al.metal, weapon: 'rifle', hat: 'shako' }, desc: 'Green-jacketed sharpshooters. No penalty at long range.' }),
  U({ id: 'albion_lancers', name: 'Imperial Lancers', race: 'albion', tier: 2, cost: 76, upkeepGold: 2, upkeepMana: 0, hp: 16, attack: 6, defense: 5, damage: 5, resistance: 5, speed: 5, moves: 13, abilities: ['charge'], requires: ['stables'], model: { arch: 'cavalry', body: 0x26346a, trim: al.accent, skin: al.skin, metal: al.metal, weapon: 'lance', mount: 'horse', hat: 'busby' }, desc: 'Plumed lancers. Devastating on the charge.' }),
  U({ id: 'albion_thaumaturge', name: 'Royal Society Thaumaturge', race: 'albion', tier: 2, cost: 70, upkeepGold: 2, upkeepMana: 0, hp: 10, attack: 3, defense: 4, damage: 3, resistance: 8, ranged: { attack: 6, damage: 4, range: 4, ammo: 4, kind: 'magic' }, speed: 3, moves: 8, abilities: ['healer'], requires: ['temple'], model: { arch: 'mage', body: 0x22222a, trim: al.accent, skin: al.skin, glow: 0x9ad8ff, weapon: 'staff', hat: 'tophat' }, desc: 'Fellows of the Society, armed with aetheric apparatus and smelling salts.' }),
  U({ id: 'albion_maxim', name: 'Maxim Gun Company', race: 'albion', tier: 3, cost: 115, upkeepGold: 4, upkeepMana: 0, hp: 14, attack: 3, defense: 5, damage: 3, resistance: 5, ranged: { attack: 6, damage: 8, range: 5, ammo: 4, kind: 'bullet' }, speed: 2, moves: 8, abilities: [], requires: ['academy'], model: { arch: 'gunteam', body: 0xb8a070, trim: 0x4a3a24, skin: al.skin, metal: 0x3a3a3a, hat: 'pith' }, desc: 'Water-cooled machine guns. Eight strikes a burst.' }),
  U({ id: 'albion_dreadnought', name: 'Aether Dreadnought', race: 'albion', tier: 4, cost: 230, upkeepGold: 7, upkeepMana: 0, hp: 44, attack: 6, defense: 9, damage: 5, resistance: 8, ranged: { attack: 9, damage: 8, range: 6, ammo: 4, kind: 'shell' }, speed: 3, moves: 14, abilities: ['flying', 'fear', 'siege'], requires: ['wonder'], model: { arch: 'airship', scale: 1.5, body: 0x9a9284, trim: 0x3a4048, metal: al.metal, glow: 0x9ad8ff }, desc: 'A rigid aerial battleship with twelve-inch guns. Rules whatever sky it is in.' }),
);

// ───────────────────────── Iron Electorate ─────────────────────────
const el = P.electorate.palette;
add(
  U({ id: 'electorate_pioneers', name: 'Pioneer Column', race: 'electorate', tier: 1, cost: 40, upkeepGold: 1, upkeepMana: 0, hp: 9, attack: 1, defense: 3, damage: 1, resistance: 3, speed: 2, moves: 8, abilities: ['settler'], requires: [], model: { arch: 'settler', body: el.cloth, trim: el.accent, skin: el.skin, hat: 'stahlhelm' }, desc: 'Engineers, surveyors and a mobile printing press. Founds a new city.' }),
  U({ id: 'electorate_grenadiers', name: 'Grenadier Guard', race: 'electorate', tier: 1, cost: 32, upkeepGold: 1, upkeepMana: 0, hp: 11, attack: 5, defense: 4, damage: 4, resistance: 4, ranged: VOLLEY(), speed: 3, moves: 8, abilities: [], requires: ['barracks'], model: { arch: 'rifleman', body: el.cloth, trim: 0x2a2a2a, skin: el.skin, metal: el.metal, weapon: 'rifle', hat: 'pickelhaube' }, desc: 'Tall, drilled, spike-helmeted infantry who hit hard with the bayonet.' }),
  U({ id: 'electorate_jaeger', name: 'Jäger Sharpshooters', race: 'electorate', tier: 1, cost: 38, upkeepGold: 1, upkeepMana: 0, hp: 9, attack: 3, defense: 3, damage: 3, resistance: 4, ranged: { attack: 5, damage: 4, range: 6, ammo: 6, kind: 'bullet' }, speed: 3, moves: 9, abilities: ['forester'], requires: ['archery'], model: { arch: 'rifleman', body: 0x485838, trim: 0x2a2a22, skin: el.skin, metal: el.metal, weapon: 'rifle', hat: 'shako' }, desc: 'Foresters’ sons with scoped rifles. At home in the woods.' }),
  U({ id: 'electorate_sturm', name: 'Sturm Pioneers', race: 'electorate', tier: 2, cost: 74, upkeepGold: 2, upkeepMana: 0, hp: 14, attack: 7, defense: 4, damage: 5, resistance: 5, ranged: { attack: 6, damage: 5, range: 2, ammo: 3, kind: 'grenade' }, speed: 4, moves: 10, abilities: ['charge'], requires: ['stables'], model: { arch: 'rifleman', body: 0x5a6050, trim: 0x2a2a2a, skin: el.skin, metal: 0x4a4c50, weapon: 'hammer', hat: 'stahlhelm' }, desc: 'Assault troops with grenades and trench clubs. They do not walk; they rush.' }),
  U({ id: 'electorate_mechanicus', name: 'Field Mechanicus', race: 'electorate', tier: 2, cost: 70, upkeepGold: 2, upkeepMana: 0, hp: 11, attack: 4, defense: 5, damage: 3, resistance: 7, ranged: { attack: 6, damage: 4, range: 4, ammo: 4, kind: 'lightning' }, speed: 3, moves: 8, abilities: ['healer'], requires: ['temple'], model: { arch: 'mage', body: 0x3a3a40, trim: el.accent, skin: el.skin, glow: 0x9ad8ff, weapon: 'hammer', hat: 'stahlhelm' }, desc: 'Galvanic surgeons who stitch the wounded and electrocute the enemy.' }),
  U({ id: 'electorate_howitzer', name: 'Siege Howitzer', race: 'electorate', tier: 3, cost: 115, upkeepGold: 4, upkeepMana: 0, hp: 14, attack: 2, defense: 4, damage: 2, resistance: 4, ranged: { attack: 8, damage: 6, range: 7, ammo: 3, kind: 'shell' }, speed: 1, moves: 7, abilities: ['siege'], requires: ['academy'], model: { arch: 'artillery', body: 0x5a604e, trim: 0x2a2a2a, skin: el.skin, metal: 0x3a3c40 }, desc: 'A heavy howitzer and its crew. Very long range, helpless up close.' }),
  U({ id: 'electorate_landkreuzer', name: 'Landkreuzer', race: 'electorate', tier: 4, cost: 240, upkeepGold: 7, upkeepMana: 0, hp: 48, attack: 9, defense: 11, damage: 7, resistance: 8, ranged: { attack: 8, damage: 6, range: 5, ammo: 5, kind: 'shell' }, speed: 2, moves: 8, abilities: ['fireImmune', 'fear', 'siege'], requires: ['wonder'], model: { arch: 'landship', scale: 1.4, body: 0x6a705e, trim: 0x2e3028, metal: 0x45484e, glow: 0xff8a3a }, desc: 'A riveted land-cruiser on caterpillar tracks, bristling with guns.' }),
);

// ───────────────────────── Boreal Tsardom ─────────────────────────
const ts = P.tsardom.palette;
add(
  U({ id: 'tsardom_pioneers', name: 'Pioneer Sledges', race: 'tsardom', tier: 1, cost: 40, upkeepGold: 1, upkeepMana: 0, hp: 9, attack: 1, defense: 2, damage: 1, resistance: 4, speed: 2, moves: 8, abilities: ['settler', 'darksight'], requires: [], plane: 1, model: { arch: 'settler', body: 0x6a5a48, trim: ts.accent, skin: ts.skin, hat: 'papakha' }, desc: 'Lantern-hung sledges carrying settlers, icons and samovars. Founds a new city.' }),
  U({ id: 'tsardom_guards', name: 'Polar Guards', race: 'tsardom', tier: 1, cost: 32, upkeepGold: 1, upkeepMana: 0, hp: 10, attack: 4, defense: 5, damage: 4, resistance: 5, ranged: VOLLEY(), speed: 3, moves: 8, abilities: ['darksight', 'firstStrike'], requires: ['barracks'], plane: 1, model: { arch: 'rifleman', body: 0x6a6050, trim: 0x2a2a30, skin: ts.skin, metal: ts.metal, weapon: 'rifle', hat: 'papakha' }, desc: 'Greatcoated infantry used to the endless dark. Stubborn on the bayonet.' }),
  U({ id: 'tsardom_rifles', name: 'Siberian Rifles', race: 'tsardom', tier: 1, cost: 38, upkeepGold: 1, upkeepMana: 0, hp: 9, attack: 3, defense: 3, damage: 3, resistance: 4, ranged: { attack: 5, damage: 4, range: 6, ammo: 6, kind: 'bullet' }, speed: 3, moves: 8, abilities: ['darksight', 'mountaineer'], requires: ['archery'], plane: 1, model: { arch: 'rifleman', body: 0xd8d6cc, trim: 0x6a6a6a, skin: ts.skin, metal: ts.metal, weapon: 'rifle', hat: 'papakha' }, desc: 'Hunters in white smocks who shoot from crag and ledge.' }),
  U({ id: 'tsardom_cossacks', name: 'Cossack Sotnia', race: 'tsardom', tier: 2, cost: 74, upkeepGold: 2, upkeepMana: 0, hp: 15, attack: 6, defense: 4, damage: 5, resistance: 5, speed: 5, moves: 14, abilities: ['darksight', 'charge'], requires: ['stables'], plane: 1, model: { arch: 'cavalry', body: 0x26262e, trim: 0xb02a2a, skin: ts.skin, metal: ts.metal, weapon: 'sword', mount: 'horse', hat: 'papakha' }, desc: 'Free horsemen with sabres. Fast, proud and hard to pin down.' }),
  U({ id: 'tsardom_starets', name: 'Mad Starets', race: 'tsardom', tier: 2, cost: 72, upkeepGold: 2, upkeepMana: 0, hp: 11, attack: 4, defense: 4, damage: 3, resistance: 9, ranged: { attack: 6, damage: 4, range: 4, ammo: 4, kind: 'magic' }, speed: 3, moves: 8, abilities: ['darksight', 'healer', 'regenerate'], requires: ['temple'], plane: 1, model: { arch: 'mage', body: 0x18181c, trim: ts.accent, skin: ts.skin, glow: 0xffd080, weapon: 'staff', hat: 'none' }, desc: 'A wild-eyed holy man who heals with a touch and will not stay dead.' }),
  U({ id: 'tsardom_bears', name: 'Ursine Lancers', race: 'tsardom', tier: 3, cost: 118, upkeepGold: 4, upkeepMana: 0, hp: 22, attack: 8, defense: 6, damage: 6, resistance: 6, speed: 4, moves: 10, abilities: ['darksight', 'charge', 'mountaineer'], requires: ['academy'], plane: 1, model: { arch: 'cavalry', scale: 1.15, body: ts.cloth, trim: ts.accent, skin: ts.skin, metal: ts.metal, weapon: 'lance', mount: 'bear', hat: 'papakha' }, desc: 'Armoured lancers riding cave bears the size of omnibuses.' }),
  U({ id: 'tsardom_firebird', name: 'Firebird', race: 'tsardom', tier: 4, cost: 225, upkeepGold: 7, upkeepMana: 0, hp: 34, attack: 9, defense: 6, damage: 7, resistance: 8, ranged: { attack: 8, damage: 6, range: 3, ammo: 3, kind: 'fire' }, speed: 5, moves: 15, abilities: ['flying', 'fireImmune', 'darksight', 'regenerate'], requires: ['wonder'], plane: 1, model: { arch: 'firebird', scale: 1.4, body: 0xff7a1a, trim: 0xffd040, glow: 0xffa030 }, desc: 'The bird of the old tales, woken by the Tsar’s priests. Its feathers are flame.' }),
);

// ───────────────────────── Vril-ya of Agartha ─────────────────────────
const ag = P.agartha.palette;
add(
  U({ id: 'agartha_colonists', name: 'Vril Colonists', race: 'agartha', tier: 1, cost: 40, upkeepGold: 1, upkeepMana: 0, hp: 8, attack: 1, defense: 2, damage: 1, resistance: 5, speed: 2, moves: 8, abilities: ['settler', 'darksight'], requires: [], plane: 1, model: { arch: 'settler', body: ag.cloth, trim: ag.accent, skin: ag.skin, hat: 'crest' }, desc: 'Bearers of a seed-crystal from which a new city grows. Founds a new city.' }),
  U({ id: 'agartha_guard', name: 'Vril Guard', race: 'agartha', tier: 1, cost: 32, upkeepGold: 1, upkeepMana: 0, hp: 10, attack: 5, defense: 4, damage: 4, resistance: 6, speed: 3, moves: 8, abilities: ['darksight'], requires: ['barracks'], plane: 1, model: { arch: 'infantry', body: ag.cloth, trim: ag.accent, skin: ag.skin, metal: ag.metal, glow: ag.accent, weapon: 'spear', shield: true, hat: 'crest' }, desc: 'Tall guardians with vril-charged lances.' }),
  U({ id: 'agartha_adepts', name: 'Vril-Staff Adepts', race: 'agartha', tier: 1, cost: 38, upkeepGold: 1, upkeepMana: 0, hp: 8, attack: 3, defense: 3, damage: 3, resistance: 6, ranged: { attack: 5, damage: 4, range: 5, ammo: 6, kind: 'vril' }, speed: 3, moves: 8, abilities: ['darksight'], requires: ['archery'], plane: 1, model: { arch: 'archer', body: 0x4a3a7a, trim: ag.accent, skin: ag.skin, glow: ag.accent, weapon: 'staff', hat: 'crest' }, desc: 'Their staves throw bolts of the force behind all forces.' }),
  U({ id: 'agartha_saurians', name: 'Saurian Riders', race: 'agartha', tier: 2, cost: 74, upkeepGold: 2, upkeepMana: 0, hp: 15, attack: 6, defense: 4, damage: 5, resistance: 5, speed: 5, moves: 14, abilities: ['darksight', 'charge', 'forester'], requires: ['stables'], plane: 1, model: { arch: 'cavalry', body: ag.cloth, trim: ag.accent, skin: ag.skin, metal: ag.metal, weapon: 'spear', mount: 'raptor', hat: 'crest' }, desc: 'Riders on swift hunting saurians from the fungus forests.' }),
  U({ id: 'agartha_oracle', name: 'Crystal Oracle', race: 'agartha', tier: 2, cost: 72, upkeepGold: 2, upkeepMana: 0, hp: 9, attack: 3, defense: 3, damage: 3, resistance: 9, ranged: { attack: 7, damage: 5, range: 5, ammo: 4, kind: 'vril' }, speed: 3, moves: 8, abilities: ['darksight', 'healer'], requires: ['temple'], plane: 1, model: { arch: 'mage', body: 0x2a2a50, trim: ag.accent, skin: ag.skin, glow: ag.accent, weapon: 'staff', hat: 'crest' }, desc: 'Seers who read the future in singing crystal and mend flesh with light.' }),
  U({ id: 'agartha_colossus', name: 'Vril Colossus', race: 'agartha', tier: 3, cost: 125, upkeepGold: 4, upkeepMana: 0, hp: 30, attack: 8, defense: 9, damage: 6, resistance: 9, speed: 2, moves: 7, abilities: ['darksight', 'fireImmune', 'siege'], requires: ['academy'], plane: 1, model: { arch: 'golem', scale: 1.3, body: 0x5a5274, trim: 0x2a2440, glow: ag.accent }, desc: 'A crystal-and-basalt construct animated by a captive vril charge.' }),
  U({ id: 'agartha_thunderlizard', name: 'Thunder Lizard', race: 'agartha', tier: 4, cost: 235, upkeepGold: 7, upkeepMana: 0, hp: 56, attack: 10, defense: 8, damage: 8, resistance: 7, speed: 2, moves: 9, abilities: ['darksight', 'fear', 'regenerate', 'siege'], requires: ['wonder'], plane: 1, model: { arch: 'sauropod', scale: 1.6, body: 0x5a6a4a, trim: ag.cloth, metal: ag.metal, glow: ag.accent }, desc: 'A long-necked giant of the inner world carrying a vril-cannon howdah.' }),
);

// ───────────────────────── Undying Court of Khem ─────────────────────────
const kh = P.khem.palette;
add(
  U({ id: 'khem_barque', name: 'Solar Barque Settlers', race: 'khem', tier: 1, cost: 40, upkeepGold: 1, upkeepMana: 0, hp: 8, attack: 1, defense: 2, damage: 1, resistance: 5, speed: 2, moves: 9, abilities: ['settler', 'astral'], requires: [], plane: 2, model: { arch: 'settler', body: kh.cloth, trim: kh.metal, skin: kh.skin, hat: 'nemes' }, desc: 'Priests and masons aboard a gilded barque. Founds a new city.' }),
  U({ id: 'khem_mummies', name: 'Mummified Legion', race: 'khem', tier: 1, cost: 34, upkeepGold: 1, upkeepMana: 0, hp: 12, attack: 4, defense: 4, damage: 4, resistance: 6, speed: 2, moves: 8, abilities: ['astral', 'undead'], requires: ['barracks'], plane: 2, model: { arch: 'mummy', body: 0xd8ccaa, trim: kh.metal, metal: kh.metal, glow: 0x5ab0ff, weapon: 'sword', shield: true }, desc: 'Soldiers who died for the first dynasty and still serve. Slow, tireless.' }),
  U({ id: 'khem_archers', name: 'Sun-Archers', race: 'khem', tier: 1, cost: 38, upkeepGold: 1, upkeepMana: 0, hp: 8, attack: 3, defense: 3, damage: 3, resistance: 5, ranged: { attack: 5, damage: 4, range: 6, ammo: 6, kind: 'light' }, speed: 3, moves: 9, abilities: ['astral'], requires: ['archery'], plane: 2, model: { arch: 'archer', body: kh.cloth, trim: kh.accent, skin: kh.skin, glow: 0xffd060, weapon: 'bow', hat: 'nemes' }, desc: 'Their arrows are slivers of captured sunlight.' }),
  U({ id: 'khem_chariots', name: 'Scarab Chariots', race: 'khem', tier: 2, cost: 74, upkeepGold: 2, upkeepMana: 0, hp: 14, attack: 6, defense: 5, damage: 5, resistance: 5, speed: 5, moves: 14, abilities: ['astral', 'charge'], requires: ['stables'], plane: 2, model: { arch: 'cavalry', body: kh.cloth, trim: kh.accent, skin: kh.skin, metal: kh.metal, weapon: 'spear', mount: 'chariot', hat: 'nemes' }, desc: 'Gilded chariots drawn across the aether by sacred beetles.' }),
  U({ id: 'khem_priest', name: 'Priest of the Ennead', race: 'khem', tier: 2, cost: 72, upkeepGold: 2, upkeepMana: 0, hp: 10, attack: 3, defense: 4, damage: 3, resistance: 9, ranged: { attack: 6, damage: 5, range: 4, ammo: 4, kind: 'light' }, speed: 3, moves: 9, abilities: ['astral', 'healer'], requires: ['temple'], plane: 2, model: { arch: 'mage', body: 0xf0e8d0, trim: kh.metal, skin: kh.skin, glow: 0xffd060, weapon: 'staff', hat: 'nemes' }, desc: 'Keepers of the nine gods’ rites. Their words knit linen and flesh alike.' }),
  U({ id: 'khem_jackals', name: 'Jackal Guard', race: 'khem', tier: 3, cost: 118, upkeepGold: 4, upkeepMana: 0, hp: 22, attack: 8, defense: 7, damage: 6, resistance: 8, speed: 3, moves: 9, abilities: ['astral', 'undead', 'firstStrike'], requires: ['academy'], plane: 2, model: { arch: 'jackal', scale: 1.2, body: 0x1e1e24, trim: kh.metal, metal: kh.metal, glow: 0x5ab0ff, weapon: 'spear' }, desc: 'Jackal-headed guardians of the necropolis, sworn beyond death.' }),
  U({ id: 'khem_sphinx', name: 'Living Sphinx', race: 'khem', tier: 4, cost: 235, upkeepGold: 7, upkeepMana: 0, hp: 46, attack: 10, defense: 9, damage: 8, resistance: 9, speed: 4, moves: 13, abilities: ['flying', 'astral', 'fear', 'regenerate'], requires: ['wonder'], plane: 2, model: { arch: 'sphinx', scale: 1.5, body: 0xd8b070, trim: kh.accent, skin: kh.skin, metal: kh.metal, wings: 'feather' }, desc: 'A winged sphinx that asks no riddles any more.' }),
);

// ───────────────────────── The Starry Wisdom ─────────────────────────
const sw = P.wisdom.palette;
add(
  U({ id: 'wisdom_pilgrims', name: 'Cult Pilgrims', race: 'wisdom', tier: 1, cost: 40, upkeepGold: 1, upkeepMana: 0, hp: 8, attack: 1, defense: 2, damage: 1, resistance: 5, speed: 2, moves: 9, abilities: ['settler', 'astral'], requires: [], plane: 2, model: { arch: 'settler', body: sw.cloth, trim: sw.accent, skin: sw.skin, hat: 'hood' }, desc: 'Robed faithful carrying a shard of the Sign. Founds a new city.' }),
  U({ id: 'wisdom_hybrids', name: 'Deep One Hybrids', race: 'wisdom', tier: 1, cost: 32, upkeepGold: 1, upkeepMana: 0, hp: 11, attack: 5, defense: 4, damage: 4, resistance: 5, speed: 3, moves: 8, abilities: ['astral'], requires: ['barracks'], plane: 2, model: { arch: 'deepone', body: 0x3a6a5a, trim: 0x1e3030, skin: 0x5a8a70, metal: sw.metal, glow: sw.accent, weapon: 'spear' }, desc: 'Their grandmothers came from the sea. They are going back somewhere stranger.' }),
  U({ id: 'wisdom_acolytes', name: 'Acolytes of the Sign', race: 'wisdom', tier: 1, cost: 38, upkeepGold: 1, upkeepMana: 0, hp: 8, attack: 3, defense: 3, damage: 3, resistance: 7, ranged: { attack: 5, damage: 4, range: 5, ammo: 6, kind: 'eldritch' }, speed: 3, moves: 9, abilities: ['astral'], requires: ['archery'], plane: 2, model: { arch: 'archer', body: sw.cloth, trim: sw.accent, skin: sw.skin, glow: sw.accent, weapon: 'staff', hat: 'hood' }, desc: 'They chant a word that should not be said. It hurts to hear it.' }),
  U({ id: 'wisdom_gaunts', name: 'Night-Gaunt Riders', race: 'wisdom', tier: 2, cost: 76, upkeepGold: 2, upkeepMana: 0, hp: 13, attack: 5, defense: 4, damage: 5, resistance: 6, speed: 5, moves: 14, abilities: ['flying', 'astral', 'fear'], requires: ['stables'], plane: 2, model: { arch: 'cavalry', body: sw.cloth, trim: sw.accent, skin: sw.skin, metal: sw.metal, weapon: 'spear', mount: 'gaunt', hat: 'hood' }, desc: 'Cultists clinging to faceless, rubbery flyers.' }),
  U({ id: 'wisdom_hierophant', name: 'Hierophant of the Sign', race: 'wisdom', tier: 2, cost: 72, upkeepGold: 2, upkeepMana: 0, hp: 10, attack: 3, defense: 3, damage: 3, resistance: 9, ranged: { attack: 7, damage: 5, range: 5, ammo: 4, kind: 'eldritch' }, speed: 3, moves: 9, abilities: ['astral', 'healer'], requires: ['temple'], plane: 2, model: { arch: 'mage', body: 0x2a1e3a, trim: sw.accent, skin: sw.skin, glow: sw.accent, weapon: 'staff', hat: 'hood' }, desc: 'Leads the rites. Wounds close in their presence — though not always the right way.' }),
  U({ id: 'wisdom_horror', name: 'Amorphous Horror', race: 'wisdom', tier: 3, cost: 120, upkeepGold: 4, upkeepMana: 0, hp: 30, attack: 8, defense: 6, damage: 7, resistance: 7, speed: 3, moves: 8, abilities: ['astral', 'regenerate', 'fear'], requires: ['academy'], plane: 2, model: { arch: 'shoggoth', scale: 1.3, body: 0x1a2a26, trim: 0x3a5a4a, glow: sw.accent }, desc: 'A heaving mass of eyes and mouths that reshapes itself to kill.' }),
  U({ id: 'wisdom_starspawn', name: 'Star-Spawn', race: 'wisdom', tier: 4, cost: 240, upkeepGold: 7, upkeepMana: 0, hp: 56, attack: 11, defense: 8, damage: 9, resistance: 9, speed: 3, moves: 12, abilities: ['flying', 'astral', 'fear', 'regenerate'], requires: ['wonder'], plane: 2, model: { arch: 'starspawn', scale: 1.6, body: 0x2a4038, trim: 0x18241e, glow: sw.accent, wings: 'bat' }, desc: 'Something that came down from the stars when they were right. They are right now.' }),
);

// ───────────────────────── The Brine Court of Ys ─────────────────────────
const bc = P.brine.palette;
add(
  U({ id: 'brine_tidecallers', name: 'Tide-Callers', race: 'brine', tier: 1, cost: 34, upkeepGold: 1, upkeepMana: 0, hp: 8, attack: 1, defense: 2, damage: 1, resistance: 5, speed: 2, moves: 8, abilities: ['settler'], requires: [], model: { arch: 'settler', body: bc.cloth, trim: bc.accent, skin: bc.skin, hat: 'hood' }, desc: 'Pale folk who walk up the beach at low water with salt in their hair, and stake out a city where the tide line was. Founds a new city.' }),
  U({ id: 'brine_drowned', name: 'Drowned Sailors', race: 'brine', tier: 1, cost: 30, upkeepGold: 1, upkeepMana: 0, hp: 12, attack: 4, defense: 5, damage: 4, resistance: 5, speed: 3, moves: 8, abilities: ['undead'], requires: ['barracks'], model: { arch: 'skeleton', body: 0x3a5a52, trim: bc.metal, skin: 0x9ab0a4, metal: bc.metal, weapon: 'sword' }, desc: 'Every sailor the sea ever took, signed on again. Cutlasses rusted, discipline perfect, conversation poor.' }),
  U({ id: 'brine_harpooners', name: 'Harpooners of Ys', race: 'brine', tier: 1, cost: 38, upkeepGold: 1, upkeepMana: 0, hp: 9, attack: 3, defense: 3, damage: 3, resistance: 5, ranged: { attack: 5, damage: 4, range: 4, ammo: 5, kind: 'arrow' }, speed: 3, moves: 8, abilities: ['poison'], requires: ['archery'], model: { arch: 'archer', body: bc.cloth, trim: bc.accent, skin: bc.skin, metal: bc.metal, weapon: 'spear', hat: 'hood' }, desc: 'Whalers once; now they hunt men with barbed harpoons dipped in the venom of the cone-shell.' }),
  U({ id: 'brine_kelpies', name: 'Kelpie Riders', race: 'brine', tier: 2, cost: 74, upkeepGold: 2, upkeepMana: 0, hp: 15, attack: 6, defense: 4, damage: 5, resistance: 6, speed: 5, moves: 14, abilities: ['charge', 'forester'], requires: ['stables'], model: { arch: 'cavalry', body: bc.cloth, trim: bc.accent, skin: bc.skin, metal: bc.metal, weapon: 'lance', mount: 'horse', hat: 'crest' }, desc: 'Knights of the Court on water-horses with weed in their manes. The kelpies drown whatever they cannot carry.' }),
  U({ id: 'brine_siren', name: 'Siren of Ys', race: 'brine', tier: 2, cost: 72, upkeepGold: 2, upkeepMana: 0, hp: 10, attack: 3, defense: 3, damage: 3, resistance: 9, ranged: { attack: 6, damage: 5, range: 4, ammo: 4, kind: 'magic' }, speed: 3, moves: 8, abilities: ['healer', 'fear'], requires: ['temple'], model: { arch: 'mage', body: 0x2a5a6a, trim: bc.accent, skin: bc.skin, glow: 0x8affe0, weapon: 'staff', hat: 'tiara' }, desc: 'Her song mends the drowned and unmans the living. Sailors stop their ears with wax; it rarely helps.' }),
  U({ id: 'brine_coral', name: 'Coral Colossus', race: 'brine', tier: 3, cost: 120, upkeepGold: 4, upkeepMana: 0, hp: 30, attack: 8, defense: 9, damage: 6, resistance: 7, speed: 2, moves: 7, abilities: ['siege', 'regenerate'], requires: ['academy'], model: { arch: 'golem', scale: 1.3, body: 0xb05a4a, trim: 0xe8d8b8, glow: 0x8affe0 }, desc: 'A reef that learned to walk. Grows back whatever is knocked off it, and wades through harbour walls.' }),
  U({ id: 'brine_galleon', name: 'Drowned Galleon', race: 'brine', tier: 2, cost: 85, upkeepGold: 2, upkeepMana: 0, hp: 22, attack: 4, defense: 6, damage: 4, resistance: 7, ranged: { attack: 6, damage: 4, range: 4, ammo: 4, kind: 'shell' }, speed: 3, moves: 16, abilities: ['naval', 'transport', 'fear', 'undead'], requires: ['navalyard'], model: { arch: 'ship', scale: 1.1, body: 0x2a3a34, trim: bc.metal, metal: 0x5a6a5a, turrets: 0 }, desc: 'A warship of 1588 risen from the sea-bed with her crew still at their guns. Carries four companies, and nobody aboard needs to breathe.' }),
  U({ id: 'brine_kraken', name: 'The Kraken', race: 'brine', tier: 4, cost: 230, upkeepGold: 7, upkeepMana: 0, hp: 60, attack: 11, defense: 8, damage: 9, resistance: 8, ranged: { attack: 8, damage: 6, range: 3, ammo: 4, kind: 'stone' }, speed: 4, moves: 16, abilities: ['naval', 'fear', 'ram', 'regenerate', 'siege'], requires: ['wonder', 'navalyard'], model: { arch: 'shoggoth', scale: 1.7, body: 0x4a2a3a, trim: 0x8a4a5a, glow: 0x9affe0 }, desc: 'The oldest thing in the sea, called up from the trench to serve the Queen. It drags down dreadnoughts and throws wreckage at harbour forts.' }),
);

// ───────────────────────── The Stolen City of Undermere ─────────────────────────
const um = P.undermere.palette;
add(
  U({ id: 'undermere_emigrants', name: 'Lamp-Lit Emigrants', race: 'undermere', tier: 1, cost: 40, upkeepGold: 1, upkeepMana: 0, hp: 8, attack: 1, defense: 2, damage: 1, resistance: 4, speed: 2, moves: 8, abilities: ['settler', 'darksight'], requires: [], plane: 1, model: { arch: 'settler', body: um.cloth, trim: um.accent, skin: um.skin, hat: 'tophat' }, desc: 'Clerks, chimney-sweeps and widows with a lamp apiece and a lease from the Embassy. Founds a new city.' }),
  U({ id: 'undermere_constables', name: 'Brass Constables', race: 'undermere', tier: 1, cost: 32, upkeepGold: 1, upkeepMana: 0, hp: 10, attack: 4, defense: 5, damage: 4, resistance: 4, speed: 3, moves: 8, abilities: ['darksight', 'firstStrike'], requires: ['barracks'], plane: 1, model: { arch: 'infantry', body: 0x1e2030, trim: um.metal, skin: um.skin, metal: um.metal, weapon: 'cane', hat: 'shako' }, desc: 'Truncheons, whistles and bulls-eye lanterns. They have kept the peace for forty years in a city that is not where it should be.' }),
  U({ id: 'undermere_pistoleers', name: 'Rookery Pistoleers', race: 'undermere', tier: 1, cost: 38, upkeepGold: 1, upkeepMana: 0, hp: 9, attack: 4, defense: 3, damage: 3, resistance: 4, ranged: { attack: 5, damage: 4, range: 3, ammo: 6, kind: 'bullet' }, speed: 3, moves: 9, abilities: ['darksight', 'elusive'], requires: ['archery'], plane: 1, model: { arch: 'rifleman', body: 0x3a3430, trim: 0x1a1a1a, skin: um.skin, metal: 0x5a5a5a, weapon: 'pistol', hat: 'slouch' }, desc: 'Children of the rookeries with a revolver in each pocket. They know every alley, and every alley knows them.' }),
  U({ id: 'undermere_batlancers', name: 'Bat-Lancers', race: 'undermere', tier: 2, cost: 76, upkeepGold: 2, upkeepMana: 0, hp: 13, attack: 6, defense: 4, damage: 5, resistance: 5, speed: 5, moves: 14, abilities: ['darksight', 'flying', 'charge'], requires: ['stables'], plane: 1, model: { arch: 'cavalry', body: um.cloth, trim: um.metal, skin: um.skin, metal: um.metal, weapon: 'lance', mount: 'gaunt', hat: 'goggles' }, desc: 'Dragoons on the great bats of the Lightless Sea. The bats were the city’s messengers once; nobody asks what they want in return.' }),
  U({ id: 'undermere_lamplighter', name: 'Lamplighter Adept', race: 'undermere', tier: 2, cost: 72, upkeepGold: 2, upkeepMana: 0, hp: 10, attack: 3, defense: 4, damage: 3, resistance: 9, ranged: { attack: 6, damage: 5, range: 4, ammo: 4, kind: 'light' }, speed: 3, moves: 8, abilities: ['darksight', 'healer', 'lantern'], requires: ['temple'], plane: 1, model: { arch: 'mage', body: 0x2a2a34, trim: um.accent, skin: um.skin, glow: 0xffe090, weapon: 'staff', hat: 'tophat' }, desc: 'Of the Guild that keeps the lamps of Undermere burning. Their light mends, blinds, and drives back the dark for all around them.' }),
  U({ id: 'undermere_kilnmen', name: 'Kiln-Men', race: 'undermere', tier: 3, cost: 118, upkeepGold: 4, upkeepMana: 0, hp: 28, attack: 7, defense: 8, damage: 6, resistance: 7, speed: 2, moves: 7, abilities: ['darksight', 'siege', 'firstStrike'], requires: ['academy'], plane: 1, model: { arch: 'golem', scale: 1.2, body: 0x8a5a3a, trim: 0x3a2a20, glow: 0xffa040 }, desc: 'Fired-clay labourers who load the ships and, when asked, unload the enemy. They do not tire, complain or form a union.' }),
  U({ id: 'undermere_packet', name: 'Lightless Packet', race: 'undermere', tier: 2, cost: 80, upkeepGold: 2, upkeepMana: 0, hp: 20, attack: 3, defense: 6, damage: 3, resistance: 5, ranged: { attack: 6, damage: 4, range: 4, ammo: 6, kind: 'bullet' }, speed: 4, moves: 18, abilities: ['naval', 'transport', 'lantern', 'darksight'], requires: ['navalyard'], plane: 1, model: { arch: 'ship', scale: 1.0, body: 0x1e1e24, trim: um.metal, metal: 0x3a3a3a, turrets: 1 }, desc: 'A black steam packet with a lamp at every porthole and a gun at the bow, on the long runs across the Lightless Sea. Carries four companies, and keeps the dark at bay.' }),
  U({ id: 'undermere_envoy', name: 'Envoy of the Brass Embassy', race: 'undermere', tier: 4, cost: 230, upkeepGold: 7, upkeepMana: 0, hp: 48, attack: 10, defense: 8, damage: 8, resistance: 10, ranged: { attack: 8, damage: 6, range: 3, ammo: 4, kind: 'fire' }, speed: 3, moves: 10, abilities: ['darksight', 'fear', 'fireImmune', 'regenerate'], requires: ['wonder'], plane: 1, model: { arch: 'giant', scale: 1.3, body: 0x6a1a14, trim: 0xd0a850, glow: 0xff8a3a, horns: true }, desc: 'A devil of the Embassy, here on business. Its terms are generous, its handshake warm, and its fee payable later.' }),
);

// ───────────────────────── The Sidereal Company ─────────────────────────
const sd = P.sidereal.palette;
add(
  U({ id: 'sidereal_surveyors', name: 'Company Surveyors', race: 'sidereal', tier: 1, cost: 40, upkeepGold: 1, upkeepMana: 0, hp: 8, attack: 1, defense: 2, damage: 1, resistance: 5, speed: 2, moves: 9, abilities: ['settler', 'astral'], requires: [], plane: 2, model: { arch: 'settler', body: sd.cloth, trim: sd.metal, skin: sd.skin, hat: 'pith' }, desc: 'Theodolites, a tin of star-coal and a deed signed by the Board. Founds a new city.' }),
  U({ id: 'sidereal_guards', name: 'Company Guards', race: 'sidereal', tier: 1, cost: 32, upkeepGold: 1, upkeepMana: 0, hp: 10, attack: 4, defense: 5, damage: 4, resistance: 5, ranged: VOLLEY(), speed: 3, moves: 8, abilities: ['astral', 'firstStrike'], requires: ['barracks'], plane: 2, model: { arch: 'rifleman', body: sd.cloth, trim: sd.metal, skin: sd.skin, metal: sd.metal, weapon: 'rifle', hat: 'captain' }, desc: 'Railway police in bottle-green and brass. Paid well, fed well, and fined for lateness.' }),
  U({ id: 'sidereal_sharpshooters', name: 'Star-Line Sharpshooters', race: 'sidereal', tier: 1, cost: 38, upkeepGold: 1, upkeepMana: 0, hp: 9, attack: 3, defense: 3, damage: 3, resistance: 5, ranged: { attack: 5, damage: 4, range: 6, ammo: 6, kind: 'bullet' }, speed: 3, moves: 8, abilities: ['astral', 'marksman'], requires: ['archery'], plane: 2, model: { arch: 'rifleman', body: 0x2a3a2a, trim: sd.metal, skin: sd.skin, metal: sd.metal, weapon: 'rifle', hat: 'goggles' }, desc: 'They ride the roofs of the night expresses with telescopic rifles, discouraging the wildlife of the aether.' }),
  U({ id: 'sidereal_harpooners', name: 'Comet Harpooners', race: 'sidereal', tier: 2, cost: 76, upkeepGold: 2, upkeepMana: 0, hp: 13, attack: 6, defense: 4, damage: 5, resistance: 6, speed: 5, moves: 14, abilities: ['astral', 'flying', 'charge'], requires: ['stables'], plane: 2, model: { arch: 'cavalry', body: sd.cloth, trim: sd.accent, skin: sd.skin, metal: sd.metal, weapon: 'lance', mount: 'gaunt', hat: 'goggles' }, desc: 'Aether-whalers on harnessed sky-rays, who hunt comets for their ice and anything else for the bounty.' }),
  U({ id: 'sidereal_timekeeper', name: 'Company Timekeeper', race: 'sidereal', tier: 2, cost: 72, upkeepGold: 2, upkeepMana: 0, hp: 10, attack: 3, defense: 4, damage: 3, resistance: 9, ranged: { attack: 6, damage: 5, range: 4, ammo: 4, kind: 'lightning' }, speed: 3, moves: 9, abilities: ['astral', 'healer'], requires: ['temple'], plane: 2, model: { arch: 'mage', body: 0x2a2a3a, trim: sd.metal, skin: sd.skin, glow: 0xa8d8ff, weapon: 'staff', hat: 'tophat' }, desc: 'Keeper of the Company’s clocks, who can wind a wounded man back five minutes, and a healthy one forward an hour.' }),
  U({ id: 'sidereal_locomotive', name: 'Armoured Locomotive', race: 'sidereal', tier: 3, cost: 125, upkeepGold: 4, upkeepMana: 0, hp: 32, attack: 6, defense: 9, damage: 5, resistance: 7, ranged: { attack: 7, damage: 6, range: 5, ammo: 4, kind: 'shell' }, speed: 3, moves: 12, abilities: ['astral', 'flying', 'siege'], requires: ['academy'], plane: 2, model: { arch: 'landship', scale: 1.2, body: 0x1e4a32, trim: sd.metal, metal: 0x3a3a3a }, desc: 'A star-coal engine plated like a monitor, running on rails of nothing across the open aether. Its guns are bolted to the tender.' }),
  U({ id: 'sidereal_express', name: 'The Celestial Express', race: 'sidereal', tier: 4, cost: 235, upkeepGold: 7, upkeepMana: 0, hp: 50, attack: 6, defense: 10, damage: 6, resistance: 8, ranged: { attack: 10, damage: 8, range: 6, ammo: 5, kind: 'shell' }, speed: 3, moves: 14, abilities: ['astral', 'flying', 'fear', 'siege', 'lantern'], requires: ['wonder'], plane: 2, model: { arch: 'airship', scale: 1.6, body: 0x2a5a3a, trim: sd.metal, metal: 0x4a4c50 }, desc: 'The Company’s flagship: a mile of first-class carriages, gun-decks and searchlights behind an engine the size of a cathedral. It has never once been late.' }),
);

// ───────────────────────── The Republic of Lights ─────────────────────────
const rp = P.republic.palette;
add(
  U({ id: 'republic_colonists', name: 'Colonists of the Republic', race: 'republic', tier: 1, cost: 40, upkeepGold: 1, upkeepMana: 0, hp: 8, attack: 1, defense: 2, damage: 1, resistance: 4, speed: 2, moves: 8, abilities: ['settler'], requires: [], model: { arch: 'settler', body: 0xb8a888, trim: rp.cloth, skin: rp.skin, hat: 'slouch' }, desc: 'Schoolmasters, engineers and a prefect with a tricolour sash. Founds a new city.' }),
  U({ id: 'republic_zouaves', name: 'Zouaves', race: 'republic', tier: 1, cost: 33, upkeepGold: 1, upkeepMana: 0, hp: 10, attack: 5, defense: 3, damage: 4, resistance: 4, ranged: VOLLEY(3), speed: 3, moves: 9, abilities: ['charge'], requires: ['barracks'], model: { arch: 'rifleman', body: rp.cloth, trim: rp.accent, skin: rp.skin, metal: rp.metal, weapon: 'rifle', hat: 'crest' }, desc: 'Baggy red trousers, short blue jackets and a reputation that goes in at the double. One volley, then the bayonet.' }),
  U({ id: 'republic_chasseurs', name: 'Chasseurs Alpins', race: 'republic', tier: 1, cost: 38, upkeepGold: 1, upkeepMana: 0, hp: 9, attack: 3, defense: 3, damage: 3, resistance: 4, ranged: { attack: 5, damage: 4, range: 6, ammo: 6, kind: 'bullet' }, speed: 3, moves: 9, abilities: ['mountaineer', 'marksman'], requires: ['archery'], model: { arch: 'rifleman', body: 0x2a2e40, trim: 0x8a8a8a, skin: rp.skin, metal: rp.metal, weapon: 'rifle', hat: 'slouch' }, desc: 'The Blue Devils of the high passes, in great berets, with Lebel rifles and alpenstocks.' }),
  U({ id: 'republic_cuirassiers', name: 'Cuirassiers', race: 'republic', tier: 2, cost: 78, upkeepGold: 2, upkeepMana: 0, hp: 17, attack: 6, defense: 6, damage: 5, resistance: 5, speed: 5, moves: 13, abilities: ['charge'], requires: ['stables'], model: { arch: 'cavalry', body: 0x2a3466, trim: 0xd8d0c0, skin: rp.skin, metal: 0xd8dce0, weapon: 'sword', mount: 'horse', hat: 'crest' }, desc: 'Steel breastplates, horsehair crests and sabres the length of a man. They have charged at every war since Austerlitz and see no reason to stop.' }),
  U({ id: 'republic_medium', name: 'Spiritist Medium', race: 'republic', tier: 2, cost: 72, upkeepGold: 2, upkeepMana: 0, hp: 10, attack: 3, defense: 4, damage: 3, resistance: 9, ranged: { attack: 6, damage: 4, range: 4, ammo: 4, kind: 'magic' }, speed: 3, moves: 8, abilities: ['healer', 'scout'], requires: ['temple'], model: { arch: 'mage', body: 0x3a2a3a, trim: rp.metal, skin: rp.skin, glow: 0xd8c8ff, weapon: 'staff', hat: 'hood' }, desc: 'Of the school of M. Kardec. The dead of a hundred battles tell her where the enemy lies, and what he is thinking.' }),
  U({ id: 'republic_aerostiers', name: 'Aérostiers', race: 'republic', tier: 2, cost: 74, upkeepGold: 2, upkeepMana: 0, hp: 12, attack: 2, defense: 4, damage: 2, resistance: 6, ranged: { attack: 5, damage: 5, range: 4, ammo: 4, kind: 'grenade' }, speed: 3, moves: 13, abilities: ['flying', 'scout'], requires: ['workshop'], model: { arch: 'airship', scale: 0.75, body: 0xd8c8a0, trim: rp.accent, metal: rp.metal }, desc: 'The balloon corps of the Republic, which has dropped bombs on its enemies since the siege of 1870 and never quite got out of the habit.' }),
  U({ id: 'republic_75', name: 'Battery of Seventy-Fives', race: 'republic', tier: 3, cost: 118, upkeepGold: 4, upkeepMana: 0, hp: 14, attack: 2, defense: 4, damage: 2, resistance: 5, ranged: { attack: 7, damage: 7, range: 7, ammo: 5, kind: 'shell' }, speed: 2, moves: 8, abilities: ['siege'], requires: ['academy'], model: { arch: 'artillery', body: 0x5a6068, trim: rp.cloth, skin: rp.skin, metal: 0x3a3e42 }, desc: 'The quick-firing field gun of 1897, which fires fifteen rounds a minute and has never once recoiled.' }),
  U({ id: 'republic_dame', name: 'La Dame de Fer', race: 'republic', tier: 4, cost: 235, upkeepGold: 7, upkeepMana: 0, hp: 56, attack: 10, defense: 9, damage: 8, resistance: 8, ranged: { attack: 8, damage: 7, range: 5, ammo: 4, kind: 'lightning' }, speed: 2, moves: 8, abilities: ['fear', 'siege', 'lantern'], requires: ['wonder'], model: { arch: 'tower', scale: 1.25, body: 0x5a4a3a, trim: 0x8a7258, glow: 0xa8d8ff }, desc: 'Seven thousand tons of puddled iron in lattice, built by M. Eiffel for the Exposition and never taken down. Now it walks, with an aether-mast for a head.' }),
);

// ───────────────────────── The Morlocks of the Deep Engine ─────────────────────────
const mk = P.morlock.palette;
add(
  U({ id: 'morlock_diggers', name: 'Morlock Diggers', race: 'morlock', tier: 1, cost: 38, upkeepGold: 1, upkeepMana: 0, hp: 9, attack: 2, defense: 2, damage: 2, resistance: 4, speed: 2, moves: 8, abilities: ['settler', 'darksight'], requires: [], plane: 1, model: { arch: 'settler', body: mk.cloth, trim: mk.metal, skin: mk.skin, hat: 'goggles' }, desc: 'Picks, props and a boiler on a sledge. They will sink a new shaft wherever they are told. Founds a new city.' }),
  U({ id: 'morlock_tenders', name: 'Engine-Tenders', race: 'morlock', tier: 1, cost: 33, upkeepGold: 1, upkeepMana: 0, hp: 11, attack: 5, defense: 4, damage: 4, resistance: 4, speed: 3, moves: 8, abilities: ['darksight', 'firstStrike'], requires: ['barracks'], plane: 1, model: { arch: 'infantry', body: mk.cloth, trim: mk.metal, skin: mk.skin, metal: 0x6a5a40, weapon: 'hammer', hat: 'goggles' }, desc: 'Pale, wiry and strong as hydraulics, with spanners as long as an arm. They come in a crowd, and they come in the dark.' }),
  U({ id: 'morlock_sparkers', name: 'Spark-Throwers', race: 'morlock', tier: 1, cost: 37, upkeepGold: 1, upkeepMana: 0, hp: 9, attack: 3, defense: 3, damage: 3, resistance: 4, ranged: { attack: 5, damage: 4, range: 3, ammo: 5, kind: 'lightning' }, speed: 3, moves: 8, abilities: ['darksight'], requires: ['archery'], plane: 1, model: { arch: 'rifleman', body: 0x2a2a26, trim: mk.accent, skin: mk.skin, metal: mk.metal, weapon: 'staff', hat: 'goggles' }, desc: 'Arc-lamps turned inside out: copper rods that throw the Engines’ current at whatever moves. They cannot see what they hit, and do not need to.' }),
  U({ id: 'morlock_hounds', name: 'Ghoul-Hound Pack', race: 'morlock', tier: 2, cost: 70, upkeepGold: 2, upkeepMana: 0, hp: 15, attack: 6, defense: 3, damage: 5, resistance: 4, speed: 6, moves: 14, abilities: ['darksight', 'charge', 'fear'], requires: ['stables'], plane: 1, model: { arch: 'beast', scale: 1.1, body: 0xc8c4b8, trim: 0x5a4a3a, glow: 0xff5a2a }, desc: 'Hairless, eyeless and bred for the hunt in the long galleries. They follow the smell of lamplight.' }),
  U({ id: 'morlock_furnace', name: 'Furnace-Priest', race: 'morlock', tier: 2, cost: 72, upkeepGold: 2, upkeepMana: 0, hp: 11, attack: 3, defense: 4, damage: 3, resistance: 9, ranged: { attack: 6, damage: 5, range: 4, ammo: 4, kind: 'fire' }, speed: 3, moves: 8, abilities: ['darksight', 'healer', 'fireImmune'], requires: ['temple'], plane: 1, model: { arch: 'mage', body: 0x3a2a20, trim: mk.accent, skin: mk.skin, glow: 0xff8a3a, weapon: 'staff', hat: 'hood' }, desc: 'Keeper of the boilers and the rites of the First Engine. Mends with heat, and kills with it.' }),
  U({ id: 'morlock_stalkers', name: 'Night-Stalkers', race: 'morlock', tier: 2, cost: 72, upkeepGold: 2, upkeepMana: 0, hp: 12, attack: 6, defense: 4, damage: 5, resistance: 5, speed: 4, moves: 11, abilities: ['darksight', 'elusive', 'scout', 'firstStrike'], requires: ['workshop'], plane: 1, model: { arch: 'infantry', body: 0x1a1a1a, trim: 0x3a3a3a, skin: mk.skin, metal: 0x4a4a4a, weapon: 'axe', hat: 'hood' }, desc: 'The ones who go up the shafts on moonless nights and come back with things. Nobody on the Surface sees them; afterwards, nobody sees the people who did.' }),
  U({ id: 'morlock_dredger', name: 'Tunnelling Dredger', race: 'morlock', tier: 3, cost: 120, upkeepGold: 4, upkeepMana: 0, hp: 30, attack: 7, defense: 8, damage: 6, resistance: 6, ranged: { attack: 6, damage: 6, range: 3, ammo: 4, kind: 'stone' }, speed: 2, moves: 8, abilities: ['darksight', 'siege', 'mountaineer'], requires: ['academy'], plane: 1, model: { arch: 'landship', scale: 1.15, body: 0x4a3a2a, trim: mk.metal, metal: 0x3a3a3a, glow: 0xff7a2a }, desc: 'A boring-machine with a cutting-head like a cathedral rose window. It goes through rock, walls and regiments at much the same pace.' }),
  U({ id: 'morlock_engine', name: 'The Walking Engine', race: 'morlock', tier: 4, cost: 230, upkeepGold: 7, upkeepMana: 0, hp: 58, attack: 11, defense: 9, damage: 9, resistance: 8, ranged: { attack: 7, damage: 7, range: 4, ammo: 4, kind: 'fire' }, speed: 2, moves: 8, abilities: ['darksight', 'fear', 'siege', 'fireImmune', 'regenerate'], requires: ['wonder'], plane: 1, model: { arch: 'golem', scale: 1.75, body: 0x3a342c, trim: 0x8a7a5a, glow: 0xff6a20 }, desc: 'One of the lesser Engines, uncoupled from its shaft and set to walking. Its boilers have not gone out since the Flood.' }),
);

// ───────────────────────── The Dragon Throne ─────────────────────────
const dr = P.dragon.palette;
add(
  U({ id: 'dragon_settlers', name: 'Imperial Settlers', race: 'dragon', tier: 1, cost: 38, upkeepGold: 1, upkeepMana: 0, hp: 8, attack: 1, defense: 2, damage: 1, resistance: 5, speed: 2, moves: 8, abilities: ['settler'], requires: [], model: { arch: 'settler', body: 0x5a6a8a, trim: dr.accent, skin: dr.skin, hat: 'conical' }, desc: 'Farmers, a magistrate and a geomancer to choose the site. Founds a new city.' }),
  U({ id: 'dragon_newarmy', name: 'New Army Riflemen', race: 'dragon', tier: 1, cost: 32, upkeepGold: 1, upkeepMana: 0, hp: 10, attack: 4, defense: 4, damage: 4, resistance: 6, ranged: VOLLEY(), speed: 3, moves: 8, abilities: [], requires: ['barracks'], model: { arch: 'rifleman', body: dr.cloth, trim: dr.accent, skin: dr.skin, metal: dr.metal, weapon: 'rifle', hat: 'captain' }, desc: 'The modern army of the Self-Strengthening, drilled by German instructors and armed with Mausers bought by the shipload.' }),
  U({ id: 'dragon_fists', name: 'Righteous Fists', race: 'dragon', tier: 1, cost: 30, upkeepGold: 1, upkeepMana: 0, hp: 10, attack: 5, defense: 3, damage: 4, resistance: 7, speed: 4, moves: 9, abilities: ['firstStrike', 'elusive'], requires: ['archery'], model: { arch: 'infantry', body: 0x8a2a1a, trim: 0xe0b020, skin: dr.skin, metal: dr.metal, weapon: 'sword', hat: 'none' }, desc: 'Martial-arts societies of the villages, in red sashes, with broadswords and a great deal of drill. They fight fast and close, and are very hard to shoot.' }),
  U({ id: 'dragon_bannermen', name: 'Bannermen Lancers', race: 'dragon', tier: 2, cost: 76, upkeepGold: 2, upkeepMana: 0, hp: 15, attack: 6, defense: 5, damage: 5, resistance: 6, speed: 5, moves: 13, abilities: ['charge'], requires: ['stables'], model: { arch: 'cavalry', body: 0xd8c050, trim: dr.cloth, skin: dr.skin, metal: dr.metal, weapon: 'lance', mount: 'horse', hat: 'mandarin' }, desc: 'Horsemen of the Eight Banners, whose grandfathers rode with the conquest. Their banners are older than most nations.' }),
  U({ id: 'dragon_exorcist', name: 'Taoist Exorcist', race: 'dragon', tier: 2, cost: 72, upkeepGold: 2, upkeepMana: 0, hp: 10, attack: 3, defense: 4, damage: 3, resistance: 10, ranged: { attack: 6, damage: 5, range: 4, ammo: 4, kind: 'magic' }, speed: 3, moves: 8, abilities: ['healer'], requires: ['temple'], model: { arch: 'mage', body: 0xd8c8a0, trim: 0x2a2a2a, skin: dr.skin, glow: 0xffd860, weapon: 'sword', hat: 'mandarin' }, desc: 'A priest with a peachwood sword, a compass and a sheaf of yellow talismans. Spirits, ghosts and the walking dead have reason to fear him; so, it turns out, do riflemen.' }),
  U({ id: 'dragon_hopping', name: 'The Hopping Dead', race: 'dragon', tier: 2, cost: 62, upkeepGold: 1, upkeepMana: 1, hp: 16, attack: 6, defense: 5, damage: 5, resistance: 4, speed: 3, moves: 8, abilities: ['undead', 'fear', 'regenerate'], requires: ['shrine'], model: { arch: 'infantry', body: 0x2a3a4a, trim: 0xd8c050, skin: 0x9aa89a, metal: dr.metal, weapon: 'none', hat: 'mandarin' }, desc: 'Corpses in the robes of officials, driven home across the provinces by the corpse-walkers, a talisman on every brow. Taken off, they stop being obedient.' }),
  U({ id: 'dragon_kites', name: 'Dragon-Kite Corps', race: 'dragon', tier: 2, cost: 70, upkeepGold: 2, upkeepMana: 0, hp: 11, attack: 2, defense: 4, damage: 2, resistance: 6, ranged: { attack: 5, damage: 4, range: 4, ammo: 4, kind: 'grenade' }, speed: 4, moves: 14, abilities: ['flying', 'scout'], requires: ['workshop'], model: { arch: 'airship', scale: 0.7, body: 0xc83a2a, trim: 0xe0b020, metal: dr.metal }, desc: 'Man-lifting kites painted as dragons, flown on steel cable from galloping carts. The observers drop grenades, and opinions.' }),
  U({ id: 'dragon_rockets', name: 'Fire-Dragon Battery', race: 'dragon', tier: 3, cost: 116, upkeepGold: 4, upkeepMana: 0, hp: 14, attack: 2, defense: 4, damage: 2, resistance: 6, ranged: { attack: 7, damage: 7, range: 6, ammo: 4, kind: 'fire' }, speed: 2, moves: 8, abilities: ['siege', 'fear'], requires: ['academy'], model: { arch: 'artillery', body: 0x6a2a1a, trim: dr.accent, skin: dr.skin, metal: 0x3a3a3a }, desc: 'Racks of war-rockets on the oldest pattern in the world, with the newest powder. They scream as they come.' }),
  U({ id: 'dragon_ironclad', name: 'Beiyang Ironclad', race: 'dragon', tier: 3, cost: 120, upkeepGold: 4, upkeepMana: 0, hp: 34, attack: 4, defense: 9, damage: 4, resistance: 6, ranged: { attack: 8, damage: 7, range: 5, ammo: 4, kind: 'shell' }, speed: 3, moves: 14, abilities: ['naval', 'ram', 'siege'], requires: ['navalyard'], model: { arch: 'ship', scale: 1.15, body: 0x2a2e34, trim: dr.accent, metal: 0x4a4c50, turrets: 2 }, desc: 'A turret ship built at Stettin for the Northern Fleet, with twelve-inch Krupp guns and a dragon on the bows.' }),
  U({ id: 'dragon_azure', name: 'The Azure Dragon', race: 'dragon', tier: 4, cost: 240, upkeepGold: 7, upkeepMana: 0, hp: 54, attack: 11, defense: 9, damage: 9, resistance: 10, ranged: { attack: 9, damage: 7, range: 4, ammo: 4, kind: 'lightning' }, speed: 4, moves: 15, abilities: ['flying', 'fear', 'regenerate'], requires: ['wonder'], model: { arch: 'drake', scale: 1.45, body: 0x2a7a7a, trim: 0xe0b020, glow: 0x9ae8ff }, desc: 'Guardian of the East, risen from the river mists at the Throne’s summons: a storm with scales, and a long memory for insults.' }),
);

// ───────────────────────── The Vanguard of Mars ─────────────────────────
const ms = P.mars.palette;
add(
  U({ id: 'mars_seed', name: 'Seed Cylinder', race: 'mars', tier: 1, cost: 42, upkeepGold: 1, upkeepMana: 0, hp: 10, attack: 1, defense: 4, damage: 1, resistance: 6, speed: 2, moves: 8, abilities: ['settler', 'astral'], requires: [], plane: 2, model: { arch: 'landship', scale: 0.7, body: ms.metal, trim: 0x5a5a60, metal: 0x3a3a3a, glow: 0x9aff6a }, desc: 'A crawling cylinder of red-weed seed and handling-machines. Wherever it stops, a pit is dug and a city grows. Founds a new city.' }),
  U({ id: 'mars_handlers', name: 'Handling-Machine', race: 'mars', tier: 1, cost: 34, upkeepGold: 1, upkeepMana: 0, hp: 12, attack: 5, defense: 4, damage: 4, resistance: 6, speed: 3, moves: 8, abilities: ['astral', 'firstStrike'], requires: ['barracks'], plane: 2, model: { arch: 'spider', scale: 0.95, body: ms.metal, trim: 0x5a5a60, glow: 0xff3a1a }, desc: 'A crab of bright metal with five jointed legs and a fistful of tentacles, built for digging, carrying and taking things apart, people included.' }),
  U({ id: 'mars_scouts', name: 'Heat-Ray Scout', race: 'mars', tier: 1, cost: 40, upkeepGold: 1, upkeepMana: 0, hp: 9, attack: 2, defense: 3, damage: 2, resistance: 6, ranged: { attack: 5, damage: 4, range: 5, ammo: 4, kind: 'fire' }, speed: 4, moves: 10, abilities: ['astral', 'scout'], requires: ['archery'], plane: 2, model: { arch: 'tripod', scale: 0.7, body: ms.metal, trim: 0x5a5a60, glow: 0xff3a1a }, desc: 'A small tripod on stilts, with a hood, an eye and a heat-ray on a jointed arm. It looks over walls, and then through them.' }),
  U({ id: 'mars_brain', name: 'Martian Intelligence', race: 'mars', tier: 2, cost: 74, upkeepGold: 2, upkeepMana: 0, hp: 11, attack: 2, defense: 4, damage: 2, resistance: 10, ranged: { attack: 6, damage: 5, range: 4, ammo: 4, kind: 'eldritch' }, speed: 2, moves: 8, abilities: ['astral', 'fear', 'healer'], requires: ['temple'], plane: 2, model: { arch: 'shoggoth', scale: 0.65, body: 0x8a8a7c, trim: 0x5a5a50, glow: 0xff8a6a }, desc: 'One of the Martians themselves: a great grey brain with a beak and a ring of tentacles, in a travelling-chair. It thinks at people, which they do not enjoy.' }),
  U({ id: 'mars_flyer', name: 'Flying-Machine', race: 'mars', tier: 2, cost: 78, upkeepGold: 2, upkeepMana: 0, hp: 14, attack: 4, defense: 4, damage: 4, resistance: 6, ranged: { attack: 6, damage: 5, range: 4, ammo: 4, kind: 'fire' }, speed: 5, moves: 15, abilities: ['astral', 'flying'], requires: ['stables'], plane: 2, model: { arch: 'airship', scale: 0.8, body: ms.metal, trim: 0x5a5a60, metal: 0x3a3a3a, glow: 0xff3a1a }, desc: 'A machine built in the cylinders on the long fall, that flies without wings. It was meant for the Earth’s thick air; in the aether it goes like a shot.' }),
  U({ id: 'mars_smoke', name: 'Black Smoke Projector', race: 'mars', tier: 2, cost: 76, upkeepGold: 2, upkeepMana: 0, hp: 13, attack: 2, defense: 4, damage: 2, resistance: 6, ranged: { attack: 6, damage: 4, range: 5, ammo: 3, kind: 'grenade' }, speed: 2, moves: 8, abilities: ['astral', 'poison', 'siege'], requires: ['workshop'], plane: 2, model: { arch: 'tripod', scale: 0.8, body: 0x3a3a40, trim: 0x1a1a1a, glow: 0x6a6a6a }, desc: 'It fires canisters of the black smoke, a heavy vapour that sinks into trenches and cellars and kills whatever breathes there.' }),
  U({ id: 'mars_tripod', name: 'Fighting-Machine', race: 'mars', tier: 3, cost: 128, upkeepGold: 4, upkeepMana: 0, hp: 32, attack: 7, defense: 8, damage: 6, resistance: 8, ranged: { attack: 8, damage: 7, range: 5, ammo: 4, kind: 'fire' }, speed: 3, moves: 11, abilities: ['astral', 'fear', 'siege'], requires: ['academy'], plane: 2, model: { arch: 'tripod', scale: 1.15, body: ms.metal, trim: 0x5a5a60, glow: 0xff3a1a }, desc: 'A hundred feet of glittering metal on three legs, striding faster than a horse can gallop, with the heat-ray in its arms. The last thing most armies see.' }),
  U({ id: 'mars_overlord', name: 'The Ninth Machine', race: 'mars', tier: 4, cost: 240, upkeepGold: 7, upkeepMana: 0, hp: 56, attack: 10, defense: 10, damage: 8, resistance: 9, ranged: { attack: 10, damage: 9, range: 6, ammo: 5, kind: 'fire' }, speed: 3, moves: 11, abilities: ['astral', 'fear', 'siege', 'regenerate'], requires: ['wonder'], plane: 2, model: { arch: 'tripod', scale: 1.65, body: 0xc8c8d0, trim: 0x2a2a30, glow: 0xff2a10 }, desc: 'The machine the Elder Brain built from the hull of the ninth cylinder: a fighting-machine so tall the aether-clouds break on its hood.' }),
);

// ───────────────────────── Shared navy ─────────────────────────
add(
  U({ id: 'navy_troopship', name: 'Troopship', race: 'navy', tier: 1, cost: 50, upkeepGold: 1, upkeepMana: 0, hp: 16, attack: 1, defense: 4, damage: 2, resistance: 4, speed: 2, moves: 14, abilities: ['naval', 'transport'], requires: ['navalyard'], model: { arch: 'ship', scale: 1.0, body: 0x2a2a30, trim: 0xb8a070, metal: 0x8a6a4a, turrets: 0 }, desc: 'A requisitioned steamer that carries four companies of troops across the water. Barely armed.' }),
  U({ id: 'navy_monitor', name: 'Ironclad Monitor', race: 'navy', tier: 2, cost: 90, upkeepGold: 2, upkeepMana: 0, hp: 24, attack: 4, defense: 8, damage: 4, resistance: 5, ranged: { attack: 7, damage: 5, range: 5, ammo: 5, kind: 'shell' }, speed: 3, moves: 16, abilities: ['naval', 'siege', 'ram'], requires: ['navalyard'], model: { arch: 'ship', scale: 1.1, body: 0x3a3c40, trim: 0x8a2a22, metal: 0x5a5c60, turrets: 1 }, desc: 'A low, armoured steam gunboat with a single heavy turret and an iron ram at the bow.' }),
  U({ id: 'navy_torpedo', name: 'Torpedo Boat', race: 'navy', tier: 1, cost: 60, upkeepGold: 1, upkeepMana: 0, hp: 12, attack: 2, defense: 4, damage: 2, resistance: 4, ranged: { attack: 5, damage: 3, range: 3, ammo: 6, kind: 'bullet' }, speed: 5, moves: 20, abilities: ['naval', 'torpedo'], requires: ['navalyard'], model: { arch: 'ship', scale: 0.75, body: 0x2a2c30, trim: 0x5a5c60, metal: 0x3a3c40, turrets: 0 }, desc: 'A low, fast steam launch with a quick-firing gun and two torpedo tubes. Fragile, and feared by every battleship captain.' }),
  U({ id: 'navy_cruiser', name: 'Protected Cruiser', race: 'navy', tier: 3, cost: 150, upkeepGold: 4, upkeepMana: 0, hp: 36, attack: 4, defense: 9, damage: 4, resistance: 6, ranged: { attack: 8, damage: 6, range: 6, ammo: 6, kind: 'shell' }, speed: 4, moves: 20, abilities: ['naval', 'lantern'], requires: ['navalyard', 'academy'], model: { arch: 'ship', scale: 1.3, body: 0x8a8a84, trim: 0x2a2a30, metal: 0x5a5c60, turrets: 2 }, desc: 'Armoured deck, twin turrets and searchlights: the workhorse of every navy, from the Channel to the lightless seas below.' }),
  U({ id: 'navy_dreadnought', name: 'Dreadnought', race: 'navy', tier: 4, cost: 230, upkeepGold: 7, upkeepMana: 0, hp: 52, attack: 5, defense: 11, damage: 5, resistance: 7, ranged: { attack: 10, damage: 8, range: 7, ammo: 5, kind: 'shell' }, speed: 3, moves: 18, abilities: ['naval', 'fear', 'siege'], requires: ['navalyard', 'academy'], model: { arch: 'ship', scale: 1.5, body: 0x6a6e74, trim: 0x8a2a22, metal: 0x4a4c50, turrets: 3 }, desc: 'An all-big-gun battleship. Shells coastal cities from beyond the horizon.' }),
);

// ───────────────────────── Companions ─────────────────────────
// Unique extraordinary individuals who offer their services from time to time.
add(
  U({ id: 'comp_detective', name: 'The Consulting Detective', race: 'companion', tier: 3, cost: 0, upkeepGold: 3, upkeepMana: 0, hp: 16, attack: 5, defense: 6, damage: 4, resistance: 9, ranged: { attack: 6, damage: 4, range: 4, ammo: 6, kind: 'bullet' }, speed: 3, moves: 11, abilities: ['companion', 'scout', 'marksman', 'darksight'], requires: [], model: { arch: 'infantry', body: 0x6a5a44, trim: 0x3a3028, skin: 0xe2b996, metal: 0x3a3a3a, weapon: 'pistol', hat: 'deerstalker' }, desc: 'Sees what others merely look at. +2 sight; never misses at range.' }),
  U({ id: 'comp_invisible', name: 'The Invisible Gentleman', race: 'companion', tier: 3, cost: 0, upkeepGold: 3, upkeepMana: 0, hp: 15, attack: 7, defense: 7, damage: 5, resistance: 8, speed: 4, moves: 11, abilities: ['companion', 'elusive', 'firstStrike'], requires: [], model: { arch: 'infantry', body: 0x2a2a30, trim: 0x1a1a1e, skin: 0xf0ece0, metal: 0x8a8a8a, weapon: 'cane', hat: 'bandages' }, desc: 'A scientist who made himself unseen and cannot make himself seen again. Hard to shoot.' }),
  U({ id: 'comp_captain', name: 'The Submersible Captain', race: 'companion', tier: 3, cost: 0, upkeepGold: 3, upkeepMana: 0, hp: 34, attack: 5, defense: 9, damage: 5, resistance: 9, ranged: { attack: 9, damage: 7, range: 4, ammo: 5, kind: 'shell' }, speed: 3, moves: 18, abilities: ['companion', 'naval', 'leader', 'elusive'], requires: [], model: { arch: 'submarine', scale: 1.2, body: 0x3a4a4a, trim: 0xc8a050, metal: 0x5a6a6a, glow: 0x9ae8ff }, desc: 'Master of an electric submarine that answers to no flag. Leads any fleet he sails with.' }),
  U({ id: 'comp_countess', name: 'The Vampire Countess', race: 'companion', tier: 3, cost: 0, upkeepGold: 3, upkeepMana: 0, hp: 20, attack: 8, defense: 6, damage: 6, resistance: 9, speed: 4, moves: 13, abilities: ['companion', 'flying', 'lifesteal', 'regenerate', 'darksight', 'fear'], requires: [], model: { arch: 'mage', body: 0x5a1020, trim: 0x1a0a10, skin: 0xe8e0dc, glow: 0xff3a4a, weapon: 'none', hat: 'tiara', wings: 'bat' }, desc: 'Eight centuries old and newly interested in politics. Feeds as she fights.' }),
  U({ id: 'comp_huntress', name: 'The Big-Game Huntress', race: 'companion', tier: 3, cost: 0, upkeepGold: 3, upkeepMana: 0, hp: 15, attack: 5, defense: 5, damage: 4, resistance: 6, ranged: { attack: 8, damage: 5, range: 7, ammo: 6, kind: 'bullet' }, speed: 4, moves: 12, abilities: ['companion', 'marksman', 'forester', 'mountaineer'], requires: [], model: { arch: 'rifleman', body: 0xb8a070, trim: 0x5a4a30, skin: 0xd8a880, metal: 0x3a3a3a, weapon: 'rifle', hat: 'slouch' }, desc: 'Has hunted tigers, saurians and once, regrettably, a god. Deadly at any range.' }),
  U({ id: 'comp_doctor', name: 'The Galvanic Doctor', race: 'companion', tier: 3, cost: 0, upkeepGold: 3, upkeepMana: 0, hp: 14, attack: 4, defense: 5, damage: 3, resistance: 9, ranged: { attack: 7, damage: 5, range: 4, ammo: 5, kind: 'lightning' }, speed: 3, moves: 10, abilities: ['companion', 'healer', 'regenerate'], requires: [], model: { arch: 'mage', body: 0xe8e4d8, trim: 0x3a3a40, skin: 0xe2b996, glow: 0x9ad8ff, weapon: 'staff', hat: 'goggles' }, desc: 'Brings the dead back with a lightning rod. The living fare rather better.' }),
  U({ id: 'comp_adventurer', name: 'The Gentleman Adventurer', race: 'companion', tier: 3, cost: 0, upkeepGold: 3, upkeepMana: 0, hp: 18, attack: 7, defense: 6, damage: 5, resistance: 7, ranged: { attack: 5, damage: 4, range: 4, ammo: 3, kind: 'bullet' }, speed: 4, moves: 14, abilities: ['companion', 'leader', 'charge'], requires: [], model: { arch: 'infantry', body: 0x8a7a5a, trim: 0x4a3a28, skin: 0xd8a880, metal: 0xc0c0c0, weapon: 'sword', hat: 'slouch' }, desc: 'Has been around the world in a wager and under it on a dare. Inspires everyone near him.' }),
);

// ───────────────────────── The Luminary ─────────────────────────
add(
  U({ id: 'ascendant', name: 'Luminary', race: 'any', tier: 3, cost: 0, upkeepGold: 0, upkeepMana: 0, hp: 22, attack: 5, defense: 6, damage: 4, resistance: 10, ranged: { attack: 6, damage: 5, range: 5, ammo: 99, kind: 'magic' }, speed: 3, moves: 10, abilities: ['ascendant', 'darksight'], requires: [], model: { arch: 'ascendant', scale: 1.1, body: 0x2a2a3a, trim: 0xe0c070, skin: 0xd9ad88, glow: 0xa0e0ff, weapon: 'staff' }, desc: 'An extraordinary individual touched by the Rending, able to work the old arts.' }),
);

// ───────────────────────── Monsters ─────────────────────────
add(
  U({ id: 'mon_werewolf', name: 'Werewolf Pack', race: 'monster', tier: 1, cost: 30, upkeepGold: 1, upkeepMana: 0, hp: 11, attack: 5, defense: 3, damage: 4, resistance: 4, speed: 5, moves: 12, abilities: ['charge', 'forester'], requires: [], model: { arch: 'beast', body: 0x4a4440, trim: 0x2a2624, glow: 0xffd040 }, desc: 'Moor-haunting shapeshifters, bolder since the Rending.' }),
  U({ id: 'mon_highwaymen', name: 'Highwaymen', race: 'monster', tier: 1, cost: 30, upkeepGold: 1, upkeepMana: 0, hp: 9, attack: 4, defense: 3, damage: 4, resistance: 3, ranged: { attack: 4, damage: 3, range: 4, ammo: 3, kind: 'bullet' }, speed: 3, moves: 8, abilities: [], requires: [], model: { arch: 'rifleman', body: 0x3a2a22, trim: 0x1a1a1a, skin: 0xd0a07a, metal: 0x5a5a5a, weapon: 'rifle', hat: 'tophat' }, desc: 'Masked robbers squatting in ruins and coaching inns.' }),
  U({ id: 'mon_spectre', name: 'Spectre', race: 'monster', tier: 2, cost: 70, upkeepGold: 2, upkeepMana: 0, hp: 14, attack: 6, defense: 5, damage: 5, resistance: 9, speed: 4, moves: 10, abilities: ['flying', 'lifesteal', 'undead', 'darksight'], requires: [], model: { arch: 'wraith', body: 0x8a9aa8, trim: 0x7affd0, glow: 0xa0e0ff }, desc: 'A grey lady, a headless coachman, a drowned sailor — hungry all the same.' }),
  U({ id: 'mon_behemoth', name: 'Iron Behemoth', race: 'monster', tier: 3, cost: 130, upkeepGold: 4, upkeepMana: 0, hp: 34, attack: 9, defense: 9, damage: 7, resistance: 6, ranged: { attack: 7, damage: 6, range: 4, ammo: 3, kind: 'shell' }, speed: 2, moves: 8, abilities: ['fireImmune', 'siege'], requires: [], model: { arch: 'golem', scale: 1.5, body: 0x5a5048, trim: 0x2a2420, glow: 0xff8a3a }, desc: 'A runaway steam automaton from a failed exhibition. Still obeying its last order.' }),
  U({ id: 'mon_spider', name: 'Giant Cave Spider', race: 'monster', tier: 1, cost: 34, upkeepGold: 1, upkeepMana: 0, hp: 12, attack: 5, defense: 4, damage: 4, resistance: 4, speed: 4, moves: 10, abilities: ['poison', 'darksight', 'mountaineer'], requires: [], model: { arch: 'spider', body: 0x2a2430, trim: 0x8a3aa0, glow: 0xd04aff }, desc: 'Venomous hunters of the deep caverns, as big as a pony.' }),
  U({ id: 'mon_troglodytes', name: 'Troglodytes', race: 'monster', tier: 1, cost: 30, upkeepGold: 1, upkeepMana: 0, hp: 10, attack: 4, defense: 3, damage: 4, resistance: 4, speed: 3, moves: 8, abilities: ['darksight'], requires: [], model: { arch: 'infantry', body: 0x5a4a3a, trim: 0x3a2a20, skin: 0x9a9080, metal: 0x6a6a6a, weapon: 'axe' }, desc: 'Pale, eyeless cave-men with bone axes.' }),
  U({ id: 'mon_salamander', name: 'Magma Salamander', race: 'monster', tier: 2, cost: 75, upkeepGold: 2, upkeepMana: 0, hp: 18, attack: 7, defense: 5, damage: 6, resistance: 7, speed: 4, moves: 10, abilities: ['fireImmune', 'darksight'], requires: [], model: { arch: 'elemental', scale: 1.15, body: 0xff6a1a, trim: 0xffd04a, glow: 0xff8a2a }, desc: 'A spirit of living flame crawled up from the magma rivers.' }),
  U({ id: 'mon_tyrant', name: 'Tyrant Lizard', race: 'monster', tier: 3, cost: 130, upkeepGold: 4, upkeepMana: 0, hp: 36, attack: 10, defense: 7, damage: 8, resistance: 5, speed: 4, moves: 10, abilities: ['darksight', 'charge', 'fear'], requires: [], model: { arch: 'theropod', scale: 1.7, body: 0x5a6a3a, trim: 0x3a4424 }, desc: 'The king of the inner world’s saurians. All teeth.' }),
  U({ id: 'mon_serpent', name: 'Sea Serpent', race: 'monster', tier: 2, cost: 70, upkeepGold: 2, upkeepMana: 0, hp: 22, attack: 7, defense: 5, damage: 5, resistance: 5, speed: 4, moves: 14, abilities: ['naval', 'fear', 'ram'], requires: [], model: { arch: 'shoggoth', scale: 0.85, body: 0x2a5a52, trim: 0x8ac0a8, glow: 0xb8ffe0 }, desc: 'Sixty feet of scaled coil and a head like a horse’s skull. It has followed ships since the Rending, and wrecks some of them.' }),
  U({ id: 'mon_leviathan', name: 'Leviathan', race: 'monster', tier: 4, cost: 220, upkeepGold: 6, upkeepMana: 0, hp: 58, attack: 11, defense: 8, damage: 9, resistance: 8, ranged: { attack: 7, damage: 6, range: 3, ammo: 3, kind: 'stone' }, speed: 3, moves: 12, abilities: ['naval', 'fear', 'ram', 'regenerate'], requires: [], model: { arch: 'shoggoth', scale: 1.55, body: 0x1e2e34, trim: 0x4a6a6a, glow: 0x8affd8 }, desc: 'The thing the whalers whisper of. It sleeps beside the greatest wrecks, and wakes when they are disturbed.' }),
  U({ id: 'mon_lurker', name: 'Lightless Lurker', race: 'monster', tier: 3, cost: 120, upkeepGold: 4, upkeepMana: 0, hp: 34, attack: 9, defense: 6, damage: 7, resistance: 7, speed: 3, moves: 12, abilities: ['naval', 'fear', 'darksight', 'lifesteal'], requires: [], plane: 1, model: { arch: 'shoggoth', scale: 1.15, body: 0x1a1418, trim: 0x5a3a4a, glow: 0xff5a7a }, desc: 'It hunts the black water by the lamps of passing ships. The packets of Undermere carry extra lanterns on its account.' }),
  U({ id: 'mon_wisp', name: 'Aether Wisp', race: 'monster', tier: 1, cost: 30, upkeepGold: 1, upkeepMana: 0, hp: 8, attack: 4, defense: 4, damage: 4, resistance: 8, ranged: { attack: 5, damage: 3, range: 4, ammo: 6, kind: 'light' }, speed: 4, moves: 10, abilities: ['flying', 'astral'], requires: [], model: { arch: 'elemental', scale: 0.8, body: 0x3a8a8a, trim: 0x9affe0, glow: 0x9affe0 }, desc: 'A flicker of luminiferous aether with a mind of its own.' }),
  U({ id: 'mon_nightgaunt', name: 'Night-Gaunts', race: 'monster', tier: 2, cost: 70, upkeepGold: 2, upkeepMana: 0, hp: 13, attack: 6, defense: 4, damage: 5, resistance: 7, speed: 5, moves: 12, abilities: ['flying', 'astral', 'fear'], requires: [], model: { arch: 'gaunt', body: 0x16161c, trim: 0x2a2a34, wings: 'bat', horns: true }, desc: 'Faceless black flyers that tickle their prey to madness.' }),
  U({ id: 'mon_formless', name: 'Formless Spawn', race: 'monster', tier: 3, cost: 130, upkeepGold: 4, upkeepMana: 0, hp: 32, attack: 8, defense: 6, damage: 7, resistance: 8, speed: 3, moves: 8, abilities: ['astral', 'regenerate', 'fear'], requires: [], model: { arch: 'shoggoth', scale: 1.35, body: 0x1e2a2a, trim: 0x3a5050, glow: 0x9affe0 }, desc: 'Protoplasm that remembers being a city’s servants.' }),
  U({ id: 'mon_wyrm', name: 'Elder Wyrm', race: 'monster', tier: 4, cost: 260, upkeepGold: 8, upkeepMana: 0, hp: 60, attack: 12, defense: 9, damage: 9, resistance: 10, ranged: { attack: 10, damage: 7, range: 3, ammo: 3, kind: 'fire' }, speed: 5, moves: 14, abilities: ['flying', 'fireImmune', 'fear', 'darksight'], requires: [], model: { arch: 'drake', scale: 1.9, body: 0x3a4a3a, trim: 0xa08040, glow: 0xffc040, wings: 'feather', horns: true }, desc: 'A dragon older than the Rending, woken by it, and furious.' }),
  U({ id: 'mon_starspawn', name: 'Elder Star-Spawn', race: 'monster', tier: 4, cost: 260, upkeepGold: 8, upkeepMana: 0, hp: 60, attack: 11, defense: 9, damage: 9, resistance: 10, speed: 3, moves: 12, abilities: ['flying', 'astral', 'fear', 'regenerate'], requires: [], model: { arch: 'starspawn', scale: 1.8, body: 0x2a3a40, trim: 0x18222a, glow: 0x9affe0, wings: 'bat' }, desc: 'It has been dreaming between the islands since before the sun.' }),
);

// ───────────────────────── Summons ─────────────────────────
add(
  U({ id: 'sum_salamander', name: 'Salamander', race: 'summon', tier: 2, cost: 0, upkeepGold: 0, upkeepMana: 2, hp: 14, attack: 6, defense: 4, damage: 5, resistance: 6, speed: 4, moves: 10, abilities: ['summoned', 'fireImmune', 'darksight'], requires: [], model: { arch: 'beast', form: 'lizard', body: 0xd04a1a, trim: 0xffb030, glow: 0xff8a2a }, desc: 'The alchemists’ elemental of fire, bound in a crucible.' }),
  U({ id: 'sum_somnambulist', name: 'Somnambulist', race: 'summon', tier: 2, cost: 0, upkeepGold: 0, upkeepMana: 2, hp: 15, attack: 6, defense: 5, damage: 5, resistance: 8, speed: 3, moves: 10, abilities: ['summoned', 'firstStrike', 'darksight'], requires: [], model: { arch: 'infantry', body: 0x1a1a1e, trim: 0x2a2a30, skin: 0xd8d8d0, metal: 0x8a8a8a, weapon: 'sword', hat: 'none' }, desc: 'A sleepwalker under mesmeric command. Feels nothing.' }),
  U({ id: 'sum_golem', name: 'Clay Golem', race: 'summon', tier: 3, cost: 0, upkeepGold: 0, upkeepMana: 3, hp: 28, attack: 7, defense: 9, damage: 5, resistance: 8, speed: 2, moves: 7, abilities: ['summoned', 'mountaineer', 'darksight', 'siege'], requires: [], model: { arch: 'golem', scale: 1.3, body: 0x8a6a4a, trim: 0x5a4430, glow: 0xffe0a0 }, desc: 'River clay given purpose by a word on its brow.' }),
  U({ id: 'sum_balllightning', name: 'Ball Lightning', race: 'summon', tier: 2, cost: 0, upkeepGold: 0, upkeepMana: 2, hp: 12, attack: 6, defense: 3, damage: 5, resistance: 6, speed: 6, moves: 16, abilities: ['summoned', 'flying'], requires: [], model: { arch: 'elemental', body: 0x6a8aff, trim: 0xe0f0ff, glow: 0xb0d0ff }, desc: 'A sphere of crackling galvanic fire that obeys a Tesla coil.' }),
  U({ id: 'sum_stag', name: 'Herne’s Stag', race: 'summon', tier: 2, cost: 0, upkeepGold: 0, upkeepMana: 2, hp: 15, attack: 5, defense: 5, damage: 4, resistance: 8, speed: 5, moves: 12, abilities: ['summoned', 'healer', 'regenerate', 'forester'], requires: [], model: { arch: 'beast', body: 0xe8e4d4, trim: 0x8ad06a, glow: 0xd0ffa0, antlers: true }, desc: 'The white hart of the old forest answers the druid’s horn.' }),
  U({ id: 'sum_reanimated', name: 'Reanimated Dead', race: 'summon', tier: 1, cost: 0, upkeepGold: 0, upkeepMana: 1, hp: 9, attack: 4, defense: 3, damage: 3, resistance: 6, speed: 3, moves: 8, abilities: ['summoned', 'undead', 'darksight'], requires: [], model: { arch: 'skeleton', body: 0xb8b0a0, trim: 0x4a4a3a, metal: 0x6a6a6a, glow: 0x7affd0, weapon: 'rifle', hat: 'pickelhaube' }, desc: 'Dead soldiers, stitched and galvanised, still in uniform.' }),
  U({ id: 'sum_nightgaunt', name: 'Night-Gaunt', race: 'summon', tier: 2, cost: 0, upkeepGold: 0, upkeepMana: 2, hp: 13, attack: 6, defense: 4, damage: 5, resistance: 7, speed: 5, moves: 12, abilities: ['summoned', 'flying', 'astral', 'fear'], requires: [], model: { arch: 'gaunt', body: 0x16161c, trim: 0x2a2a34, wings: 'bat', horns: true }, desc: 'Called down from the outer dark. It has no face, and does not need one.' }),
);

export function unitDef(id: string): UnitDef {
  const d = UNITS[id];
  if (!d) throw new Error(`Unknown unit ${id}`);
  return d;
}

export function raceUnits(race: RaceId): UnitDef[] {
  return Object.values(UNITS).filter((u) => u.race === race);
}

/** Units a city of this faction can build: its own roster plus the shared navy. */
export function buildableUnits(race: RaceId): UnitDef[] {
  return Object.values(UNITS).filter((u) => u.race === race || u.race === 'navy');
}

export function settlerFor(race: RaceId): UnitDef {
  return raceUnits(race).find((u) => u.abilities.includes('settler'))!;
}

export function hasAbility(def: UnitDef, a: Ability): boolean {
  return def.abilities.includes(a);
}

/** A dedicated ranged unit (as opposed to infantry carrying a short volley). */
// ───────────────────────── troop transport ─────────────────────────

/** Land units each Transport can carry. */
export const TRANSPORT_CAPACITY = 4;

/** A unit that needs a ship to cross water. */
export function isCargo(def: UnitDef): boolean {
  return !hasAbility(def, 'naval') && !hasAbility(def, 'flying');
}

export function transportCapacity(defs: readonly UnitDef[]): number {
  let n = 0;
  for (const d of defs) if (hasAbility(d, 'transport')) n += TRANSPORT_CAPACITY;
  return n;
}

export function cargoCount(defs: readonly UnitDef[]): number {
  let n = 0;
  for (const d of defs) if (isCargo(d)) n++;
  return n;
}

/** A stack with land troops aboard ships that have room for all of them. */
export function canCarry(defs: readonly UnitDef[]): boolean {
  const n = cargoCount(defs);
  return n > 0 && n <= transportCapacity(defs);
}

export function isShooter(def: UnitDef): boolean {
  return !!def.ranged && def.ranged.ammo >= 3 && def.ranged.range >= 4;
}

/** Heuristic combat power of a full-health unit, used by AI and UI. */
export function unitPower(def: UnitDef, hp = def.hp, level = 0): number {
  const atk = def.attack + level;
  const dfn = def.defense + level;
  const r = def.ranged ? (def.ranged.attack * 0.8 + def.ranged.damage * 0.4) * Math.min(1, def.ranged.ammo / 4) : 0;
  const abil = 1 + def.abilities.filter((a) => a !== 'settler' && a !== 'darksight' && a !== 'naval').length * 0.06;
  return hp * (atk + dfn + r + def.damage * 0.8 + def.resistance * 0.15) * abil * 0.1;
}
