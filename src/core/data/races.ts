import type { PlaneId } from './terrain';

export type RaceId = 'aldermen' | 'thornkin' | 'forgebound' | 'emberkin' | 'lumari';
export const RACE_IDS: readonly RaceId[] = ['aldermen', 'thornkin', 'forgebound', 'emberkin', 'lumari'];

export interface RacePalette {
  skin: number;
  cloth: number;
  metal: number;
  accent: number;
  /** Building walls/roofs used by city models. */
  wall: number;
  roof: number;
}

export interface RaceDef {
  id: RaceId;
  name: string;
  adjective: string;
  plane: PlaneId;
  /** Base growth in thousands of population per turn. */
  growth: number;
  description: string;
  palette: RacePalette;
  /** City architecture style for the renderer. */
  style: 'gabled' | 'organic' | 'forge' | 'domed' | 'spire';
  /** Per-race display names for generic buildings. */
  buildingNames: Partial<Record<string, string>>;
  cityNames: string[];
  ascendantTitles: string[];
}

export const RACES: Record<RaceId, RaceDef> = {
  aldermen: {
    id: 'aldermen',
    name: 'Aldermen',
    adjective: 'Alder',
    plane: 0,
    growth: 0.26,
    description: 'Gilded human kingdoms of the Verdance. Disciplined, adaptable, and fond of banners.',
    palette: { skin: 0xd9ad88, cloth: 0x3b5fa8, metal: 0xc9c2b0, accent: 0xe0b44a, wall: 0xe8dcc4, roof: 0x9a3b2f },
    style: 'gabled',
    buildingNames: { stables: 'Stables', wonder: 'Gryphon Aerie', temple: 'Sun Cathedral', shrine: 'Sun Shrine' },
    cityNames: ['Aldmere', 'Brightwater', 'Highcrown', 'Saint Oriel', 'Marrowgate', 'Larkspur', 'Dunhallow', 'Goldmoor', 'Wrenford', 'Ashcombe', 'Kingsreach', 'Vellbridge'],
    ascendantTitles: ['the Gilded', 'Sunsworn', 'of the High Banner'],
  },
  thornkin: {
    id: 'thornkin',
    name: 'Thornkin',
    adjective: 'Thorn',
    plane: 0,
    growth: 0.24,
    description: 'Antlered sylvan folk with bark-skin. Swift in the woods and slow to forgive.',
    palette: { skin: 0x8a6a4a, cloth: 0x3f6b3a, metal: 0xa58a5a, accent: 0xc8e07a, wall: 0x6b5a3a, roof: 0x4f7a3a },
    style: 'organic',
    buildingNames: { stables: 'Stag Glade', wonder: 'Heartgrove', temple: 'Moonwell', shrine: 'Root Shrine', palisade: 'Thornhedge', walls: 'Living Wall' },
    cityNames: ['Eldergrove', 'Sylvanreach', 'Mossheart', 'Briarhold', 'Fernwhisper', 'Oakenrest', 'Thistledown', 'Willowmere', 'Hollybrook', 'Rowanshade'],
    ascendantTitles: ['the Evergreen', 'Antlerborn', 'of the First Root'],
  },
  forgebound: {
    id: 'forgebound',
    name: 'Forgebound',
    adjective: 'Forge',
    plane: 1,
    growth: 0.2,
    description: 'Rune-carving cavern dwarves of the Emberdeep. Stubborn, armoured, masters of war-engines.',
    palette: { skin: 0xc48f6a, cloth: 0x7a3a2a, metal: 0x8c8f96, accent: 0xff9a3a, wall: 0x6a625c, roof: 0x3a3330 },
    style: 'forge',
    buildingNames: { stables: 'Hall of Hammers', wonder: 'Great Forge', temple: 'Rune Temple', shrine: 'Ancestor Shrine', archery: 'Bolt Works' },
    cityNames: ['Karak Dun', 'Ironhollow', 'Deepanvil', 'Grimforge', 'Stonebarrow', 'Embervault', 'Kragmoor', 'Hammerdeep', 'Coalheart', 'Brassgate'],
    ascendantTitles: ['Runelord', 'the Unbroken', 'of the Deep Anvil'],
  },
  emberkin: {
    id: 'emberkin',
    name: 'Emberkin',
    adjective: 'Ember',
    plane: 1,
    growth: 0.25,
    description: 'Salamander-folk of the magma seas. Fire-immune, hot-blooded and relentless.',
    palette: { skin: 0xc8502a, cloth: 0x2a1a1a, metal: 0x5a4030, accent: 0xffb030, wall: 0x4a2a22, roof: 0xa83a1a },
    style: 'domed',
    buildingNames: { stables: 'Hound Kennels', wonder: 'Drake Roost', temple: 'Pyre Temple', shrine: 'Flame Shrine' },
    cityNames: ['Cinderholm', 'Scorchvale', 'Ashenmaw', 'Pyrewell', 'Magmar', 'Smoulderkeep', 'Kilnspire', 'Blazeheart', 'Obsidia', 'Sulfurreach'],
    ascendantTitles: ['the Smouldering', 'Flamecrowned', 'of the Molten Sea'],
  },
  lumari: {
    id: 'lumari',
    name: 'Lumari',
    adjective: 'Lumari',
    plane: 2,
    growth: 0.22,
    description: 'Moth-winged star-dwellers of the Skein. Fragile, graceful and steeped in magic.',
    palette: { skin: 0xd8d4f0, cloth: 0x5a4aa0, metal: 0xa8c8e8, accent: 0x9af0ff, wall: 0xd0d8f0, roof: 0x6a5ab8 },
    style: 'spire',
    buildingNames: { stables: 'Moth Roost', wonder: 'Celestial Harbour', temple: 'Star Sanctum', shrine: 'Glimmer Shrine' },
    cityNames: ['Aurelune', 'Starfall', 'Gloamspire', 'Nimbara', 'Lumenhal', 'Veilwisp', 'Selenvar', 'Duskwing', 'Astralis', 'Mirelight'],
    ascendantTitles: ['the Radiant', 'Starborn', 'of the Pale Aurora'],
  },
};

/** Relation of A toward B, from -2 (hostile) to +2 (kin). Symmetric. */
const REL: Record<string, number> = {
  'aldermen|thornkin': 1,
  'aldermen|forgebound': 1,
  'aldermen|emberkin': -1,
  'aldermen|lumari': 0,
  'thornkin|forgebound': -2,
  'thornkin|emberkin': -1,
  'thornkin|lumari': 1,
  'forgebound|emberkin': -1,
  'forgebound|lumari': 0,
  'emberkin|lumari': -1,
};

export function raceRelation(a: RaceId, b: RaceId): number {
  if (a === b) return 2;
  return REL[`${a}|${b}`] ?? REL[`${b}|${a}`] ?? 0;
}
