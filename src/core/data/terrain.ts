export type PlaneId = 0 | 1 | 2;
export const VERDANCE: PlaneId = 0;
export const EMBERDEEP: PlaneId = 1;
export const SKEIN: PlaneId = 2;
export const PLANE_IDS: readonly PlaneId[] = [0, 1, 2];

export interface PlaneDef {
  id: PlaneId;
  key: 'surface' | 'hollow' | 'aether';
  name: string;
  epithet: string;
  description: string;
}

export const PLANES: readonly PlaneDef[] = [
  {
    id: 0,
    key: 'surface',
    name: 'The Surface',
    epithet: 'the Waking World',
    description: 'The familiar world of empires, coal smoke, telegraph wires and dreadnought yards.',
  },
  {
    id: 1,
    key: 'hollow',
    name: 'The Hollow Earth',
    epithet: 'Agartha Below',
    description: 'A continent of caverns beneath the crust, lit by magma, vril crystal and the dim red Smoky God. Without darksight, armies see only one hex and fight at a disadvantage.',
  },
  {
    id: 2,
    key: 'aether',
    name: 'The Aether',
    epithet: 'the Luminiferous Sea',
    description: 'Islands of meteoric stone adrift in the luminiferous aether above the sky. Only flying or aetheric units may cross the open aether; others suffer aether-sickness in battle.',
  },
];

export type TerrainId =
  | 'ocean' | 'shallows' | 'grass' | 'plains' | 'forest' | 'hills' | 'mountain' | 'desert' | 'tundra' | 'swamp'
  | 'cavern' | 'fungal' | 'crystal' | 'magma' | 'bedrock' | 'undersea'
  | 'starglass' | 'aethergrove' | 'cloudmoor' | 'shardspire' | 'void';

export type BattleCover = 'none' | 'trees' | 'rocks' | 'crystals' | 'fungi' | 'spires' | 'reeds' | 'dunes' | 'magma';

export interface TerrainDef {
  id: TerrainId;
  name: string;
  plane: PlaneId;
  /** Strategic move cost for walkers; null = impassable to walkers. */
  move: number | null;
  /** Can flying units cross it? */
  flyable: boolean;
  water?: boolean;
  /** Food (city growth capacity). */
  food: number;
  /** Production bonus for an adjacent city. */
  prod: number;
  mana: number;
  gold: number;
  /** Battle defence bonus for units fighting here. */
  defense: number;
  /** Can a city be founded here? */
  settle: boolean;
  /** Base render height (world units). */
  height: number;
  /** Surface colour (sRGB hex). */
  color: number;
  /** Secondary colour used for noise variation. */
  color2: number;
  cover: BattleCover;
  /** Forester/mountaineer reduce cost on matching terrain. */
  kind?: 'wood' | 'peak';
}

const T = (d: TerrainDef) => d;

export const TERRAIN: Record<TerrainId, TerrainDef> = {
  ocean: T({ id: 'ocean', name: 'Ocean', plane: 0, move: null, flyable: true, water: true, food: 1, prod: 0, mana: 0, gold: 0.5, defense: 0, settle: false, height: -0.9, color: 0x1b2a2e, color2: 0x16232a, cover: 'none' }),
  shallows: T({ id: 'shallows', name: 'Shallows', plane: 0, move: null, flyable: true, water: true, food: 1.5, prod: 0, mana: 0, gold: 0.5, defense: 0, settle: false, height: -0.32, color: 0x34463f, color2: 0x3d4f47, cover: 'none' }),
  grass: T({ id: 'grass', name: 'Pasture', plane: 0, move: 2, flyable: true, food: 3, prod: 0, mana: 0, gold: 0, defense: 0, settle: true, height: 0.12, color: 0x4c5532, color2: 0x565c36, cover: 'none' }),
  plains: T({ id: 'plains', name: 'Heath', plane: 0, move: 2, flyable: true, food: 2.5, prod: 0.3, mana: 0, gold: 0, defense: 0, settle: true, height: 0.14, color: 0x6a5f3e, color2: 0x766a45, cover: 'none' }),
  forest: T({ id: 'forest', name: 'Forest', plane: 0, move: 3, flyable: true, food: 1.5, prod: 0.6, mana: 0, gold: 0, defense: 1, settle: true, height: 0.18, color: 0x2c3523, color2: 0x343b28, cover: 'trees', kind: 'wood' }),
  hills: T({ id: 'hills', name: 'Hills', plane: 0, move: 3, flyable: true, food: 1, prod: 0.8, mana: 0, gold: 0.3, defense: 1, settle: true, height: 0.55, color: 0x575236, color2: 0x605840, cover: 'rocks', kind: 'peak' }),
  mountain: T({ id: 'mountain', name: 'Mountains', plane: 0, move: 6, flyable: true, food: 0, prod: 1.2, mana: 0.2, gold: 0.5, defense: 2, settle: false, height: 1.25, color: 0x5a5651, color2: 0x6c6762, cover: 'rocks', kind: 'peak' }),
  desert: T({ id: 'desert', name: 'Desert', plane: 0, move: 2, flyable: true, food: 0.5, prod: 0.2, mana: 0, gold: 0.4, defense: 0, settle: true, height: 0.1, color: 0x8f7b5a, color2: 0x9c8762, cover: 'dunes' }),
  tundra: T({ id: 'tundra', name: 'Tundra', plane: 0, move: 3, flyable: true, food: 1, prod: 0.3, mana: 0, gold: 0, defense: 0, settle: true, height: 0.16, color: 0x767c7a, color2: 0x8c9290, cover: 'rocks' }),
  swamp: T({ id: 'swamp', name: 'Fen', plane: 0, move: 4, flyable: true, food: 1.5, prod: 0.2, mana: 0.3, gold: 0, defense: 0, settle: true, height: 0.04, color: 0x333828, color2: 0x2c352d, cover: 'reeds' }),

  cavern: T({ id: 'cavern', name: 'Cavern Floor', plane: 1, move: 2, flyable: true, food: 1.2, prod: 0.4, mana: 0, gold: 0.2, defense: 0, settle: true, height: 0.1, color: 0x463a33, color2: 0x524439, cover: 'rocks' }),
  fungal: T({ id: 'fungal', name: 'Fungus Forest', plane: 1, move: 3, flyable: true, food: 3, prod: 0.3, mana: 0.2, gold: 0, defense: 1, settle: true, height: 0.14, color: 0x332a42, color2: 0x3e3150, cover: 'fungi', kind: 'wood' }),
  crystal: T({ id: 'crystal', name: 'Vril Crystals', plane: 1, move: 3, flyable: true, food: 0.5, prod: 0.5, mana: 1, gold: 0.5, defense: 1, settle: true, height: 0.2, color: 0x2a3548, color2: 0x344358, cover: 'crystals' }),
  magma: T({ id: 'magma', name: 'Magma Flow', plane: 1, move: 6, flyable: true, food: 0, prod: 1, mana: 0.5, gold: 0, defense: 0, settle: false, height: -0.18, color: 0x1e0e0b, color2: 0x2a120c, cover: 'magma' }),
  undersea: T({ id: 'undersea', name: 'Lightless Sea', plane: 1, move: null, flyable: true, water: true, food: 1, prod: 0, mana: 0.4, gold: 0.4, defense: 0, settle: false, height: -0.9, color: 0x0c1416, color2: 0x101c20, cover: 'none' }),
  bedrock: T({ id: 'bedrock', name: 'Bedrock', plane: 1, move: null, flyable: false, food: 0, prod: 0, mana: 0, gold: 0, defense: 0, settle: false, height: 2.2, color: 0x221c1a, color2: 0x2c2420, cover: 'rocks' }),

  starglass: T({ id: 'starglass', name: 'Meteoric Plain', plane: 2, move: 2, flyable: true, food: 1.8, prod: 0.3, mana: 0.3, gold: 0, defense: 0, settle: true, height: 0.14, color: 0x5a5e70, color2: 0x686c7e, cover: 'none' }),
  aethergrove: T({ id: 'aethergrove', name: 'Aether Coral', plane: 2, move: 3, flyable: true, food: 2.5, prod: 0.4, mana: 0.8, gold: 0, defense: 1, settle: true, height: 0.2, color: 0x2e5052, color2: 0x3a4864, cover: 'trees', kind: 'wood' }),
  cloudmoor: T({ id: 'cloudmoor', name: 'Nebula Moor', plane: 2, move: 3, flyable: true, food: 2, prod: 0.2, mana: 0.3, gold: 0, defense: 0, settle: true, height: 0.12, color: 0x5c566a, color2: 0x686278, cover: 'reeds' }),
  shardspire: T({ id: 'shardspire', name: 'Cyclopean Monoliths', plane: 2, move: 5, flyable: true, food: 0.3, prod: 1, mana: 0.6, gold: 0.5, defense: 2, settle: false, height: 0.9, color: 0x34343e, color2: 0x40404a, cover: 'spires', kind: 'peak' }),
  void: T({ id: 'void', name: 'Open Aether', plane: 2, move: null, flyable: true, food: 0, prod: 0, mana: 0, gold: 0, defense: 0, settle: false, height: -3, color: 0x0a1820, color2: 0x10242c, cover: 'none' }),
};

export function terrainDef(id: TerrainId): TerrainDef {
  return TERRAIN[id];
}
