export type PlaneId = 0 | 1 | 2;
export const VERDANCE: PlaneId = 0;
export const EMBERDEEP: PlaneId = 1;
export const SKEIN: PlaneId = 2;
export const PLANE_IDS: readonly PlaneId[] = [0, 1, 2];

export interface PlaneDef {
  id: PlaneId;
  key: 'verdance' | 'emberdeep' | 'skein';
  name: string;
  epithet: string;
  description: string;
}

export const PLANES: readonly PlaneDef[] = [
  {
    id: 0,
    key: 'verdance',
    name: 'The Verdance',
    epithet: 'the Middle Strand',
    description: 'The sunlit surface world of forests, plains, seas and mountains.',
  },
  {
    id: 1,
    key: 'emberdeep',
    name: 'The Emberdeep',
    epithet: 'the Under-Strand',
    description: 'A continent-sized cavern lit by magma rivers and singing crystal. Without darksight, armies see only one hex.',
  },
  {
    id: 2,
    key: 'skein',
    name: 'The Skein',
    epithet: 'the High Strand',
    description: 'Shattered starglass islands adrift in a luminous aurora-void. Only flying or astral units may cross the void.',
  },
];

export type TerrainId =
  | 'ocean' | 'shallows' | 'grass' | 'plains' | 'forest' | 'hills' | 'mountain' | 'desert' | 'tundra' | 'swamp'
  | 'cavern' | 'fungal' | 'crystal' | 'magma' | 'bedrock'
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
  ocean: T({ id: 'ocean', name: 'Ocean', plane: 0, move: null, flyable: true, water: true, food: 1, prod: 0, mana: 0, gold: 0.5, defense: 0, settle: false, height: -0.9, color: 0x1d4f73, color2: 0x163d5c, cover: 'none' }),
  shallows: T({ id: 'shallows', name: 'Shallows', plane: 0, move: null, flyable: true, water: true, food: 1.5, prod: 0, mana: 0, gold: 0.5, defense: 0, settle: false, height: -0.32, color: 0x2f8a9a, color2: 0x3c9fa8, cover: 'none' }),
  grass: T({ id: 'grass', name: 'Grassland', plane: 0, move: 2, flyable: true, food: 3, prod: 0, mana: 0, gold: 0, defense: 0, settle: true, height: 0.12, color: 0x6f9a3e, color2: 0x88ad4a, cover: 'none' }),
  plains: T({ id: 'plains', name: 'Plains', plane: 0, move: 2, flyable: true, food: 2.5, prod: 0.3, mana: 0, gold: 0, defense: 0, settle: true, height: 0.14, color: 0xa6a456, color2: 0xbcb066, cover: 'none' }),
  forest: T({ id: 'forest', name: 'Forest', plane: 0, move: 3, flyable: true, food: 1.5, prod: 0.6, mana: 0, gold: 0, defense: 1, settle: true, height: 0.18, color: 0x3f6a2c, color2: 0x4d7a33, cover: 'trees', kind: 'wood' }),
  hills: T({ id: 'hills', name: 'Hills', plane: 0, move: 3, flyable: true, food: 1, prod: 0.8, mana: 0, gold: 0.3, defense: 1, settle: true, height: 0.55, color: 0x7f8a4a, color2: 0x8f8456, cover: 'rocks', kind: 'peak' }),
  mountain: T({ id: 'mountain', name: 'Mountains', plane: 0, move: 6, flyable: true, food: 0, prod: 1.2, mana: 0.2, gold: 0.5, defense: 2, settle: false, height: 1.25, color: 0x7d776f, color2: 0x9a948a, cover: 'rocks', kind: 'peak' }),
  desert: T({ id: 'desert', name: 'Desert', plane: 0, move: 2, flyable: true, food: 0.5, prod: 0.2, mana: 0, gold: 0.4, defense: 0, settle: true, height: 0.1, color: 0xd6bd7c, color2: 0xe2c98a, cover: 'dunes' }),
  tundra: T({ id: 'tundra', name: 'Tundra', plane: 0, move: 3, flyable: true, food: 1, prod: 0.3, mana: 0, gold: 0, defense: 0, settle: true, height: 0.16, color: 0xbfc8c4, color2: 0xe7eef0, cover: 'rocks' }),
  swamp: T({ id: 'swamp', name: 'Swamp', plane: 0, move: 4, flyable: true, food: 1.5, prod: 0.2, mana: 0.3, gold: 0, defense: 0, settle: true, height: 0.04, color: 0x4d5a38, color2: 0x3f5a4a, cover: 'reeds' }),

  cavern: T({ id: 'cavern', name: 'Cavern Floor', plane: 1, move: 2, flyable: true, food: 1.2, prod: 0.4, mana: 0, gold: 0.2, defense: 0, settle: true, height: 0.1, color: 0x5a4c44, color2: 0x6b5a4c, cover: 'rocks' }),
  fungal: T({ id: 'fungal', name: 'Fungal Grove', plane: 1, move: 3, flyable: true, food: 3, prod: 0.3, mana: 0.2, gold: 0, defense: 1, settle: true, height: 0.14, color: 0x4a3f66, color2: 0x5d4a7a, cover: 'fungi', kind: 'wood' }),
  crystal: T({ id: 'crystal', name: 'Crystal Field', plane: 1, move: 3, flyable: true, food: 0.5, prod: 0.5, mana: 1, gold: 0.5, defense: 1, settle: true, height: 0.2, color: 0x3c4f6e, color2: 0x4f6a8a, cover: 'crystals' }),
  magma: T({ id: 'magma', name: 'Magma Flow', plane: 1, move: 6, flyable: true, food: 0, prod: 1, mana: 0.5, gold: 0, defense: 0, settle: false, height: -0.18, color: 0x2a1410, color2: 0x3a1a10, cover: 'magma' }),
  bedrock: T({ id: 'bedrock', name: 'Bedrock', plane: 1, move: null, flyable: false, food: 0, prod: 0, mana: 0, gold: 0, defense: 0, settle: false, height: 2.2, color: 0x2c2522, color2: 0x3a302a, cover: 'rocks' }),

  starglass: T({ id: 'starglass', name: 'Starglass Plain', plane: 2, move: 2, flyable: true, food: 1.8, prod: 0.3, mana: 0.3, gold: 0, defense: 0, settle: true, height: 0.14, color: 0x8fa6c8, color2: 0xb2c4e0, cover: 'none' }),
  aethergrove: T({ id: 'aethergrove', name: 'Aether Grove', plane: 2, move: 3, flyable: true, food: 2.5, prod: 0.4, mana: 0.8, gold: 0, defense: 1, settle: true, height: 0.2, color: 0x4f6f8f, color2: 0x6a5fa0, cover: 'trees', kind: 'wood' }),
  cloudmoor: T({ id: 'cloudmoor', name: 'Cloudmoor', plane: 2, move: 3, flyable: true, food: 2, prod: 0.2, mana: 0.3, gold: 0, defense: 0, settle: true, height: 0.12, color: 0xc9c4dc, color2: 0xe4def0, cover: 'reeds' }),
  shardspire: T({ id: 'shardspire', name: 'Shard Spires', plane: 2, move: 5, flyable: true, food: 0.3, prod: 1, mana: 0.6, gold: 0.5, defense: 2, settle: false, height: 0.9, color: 0x6d6a8f, color2: 0x8f8ab0, cover: 'spires', kind: 'peak' }),
  void: T({ id: 'void', name: 'The Void', plane: 2, move: null, flyable: true, food: 0, prod: 0, mana: 0, gold: 0, defense: 0, settle: false, height: -3, color: 0x120c24, color2: 0x1c1036, cover: 'none' }),
};

export function terrainDef(id: TerrainId): TerrainDef {
  return TERRAIN[id];
}
