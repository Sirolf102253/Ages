import type { PlaneId } from './terrain';

/** Faction ids. (The type keeps its historical name "race" throughout the code.) */
export type RaceId = 'albion' | 'electorate' | 'tsardom' | 'agartha' | 'khem' | 'wisdom';
export const RACE_IDS: readonly RaceId[] = ['albion', 'electorate', 'tsardom', 'agartha', 'khem', 'wisdom'];

export interface RacePalette {
  skin: number;
  cloth: number;
  metal: number;
  accent: number;
  /** Building walls/roofs used by city models. */
  wall: number;
  roof: number;
}

export type CityStyle = 'victorian' | 'teutonic' | 'onion' | 'ziggurat' | 'pyramid' | 'eldritch';
export type Headgear = 'pith' | 'shako' | 'busby' | 'pickelhaube' | 'stahlhelm' | 'papakha' | 'tophat' | 'hood' | 'nemes' | 'crest' | 'deerstalker' | 'goggles' | 'slouch' | 'bandages' | 'tiara' | 'captain' | 'none';

export interface RaceDef {
  id: RaceId;
  name: string;
  /** Short name used in compact UI. */
  short: string;
  adjective: string;
  plane: PlaneId;
  /** Base growth in thousands of population per turn. */
  growth: number;
  description: string;
  palette: RacePalette;
  /** City architecture style for the renderer. */
  style: CityStyle;
  /** Headgear worn by the faction's Luminary. */
  luminaryHat: Headgear;
  /** Per-faction display names for generic buildings. */
  buildingNames: Partial<Record<string, string>>;
  cityNames: string[];
  ascendantTitles: string[];
}

export const RACES: Record<RaceId, RaceDef> = {
  albion: {
    id: 'albion',
    name: 'Empire of Albion',
    short: 'Albion',
    adjective: 'Albionic',
    plane: 0,
    growth: 0.26,
    description: 'An island empire on which the sun never sets. Disciplined redcoats, the finest navy afloat, and the Royal Aetheric Society that tore the Veil in the first place.',
    palette: { skin: 0xe2b996, cloth: 0xa8322a, metal: 0xb8a070, accent: 0xe8c860, wall: 0x9a4a3a, roof: 0x3a4048 },
    style: 'victorian',
    luminaryHat: 'tophat',
    buildingNames: { wonder: 'Dreadnought Yards', shrine: 'Parish Chapel', temple: 'Grand Lodge', barracks: 'Drill Hall' },
    cityNames: ['Kingsport', 'Ravensmere', 'Blackwater', 'Ashbury', 'Thornbridge', 'Wexmouth', 'Carrowgate', 'Holloway', 'Pemberton', 'Saint Aldric', 'Highmoor', 'Fogwell'],
    ascendantTitles: ['Master of the Royal Aetheric Society', 'the Lion of Albion', 'Lord Protector of the Realm'],
  },
  electorate: {
    id: 'electorate',
    name: 'The Iron Electorate',
    short: 'Electorate',
    adjective: 'Electoral',
    plane: 0,
    growth: 0.24,
    description: 'A militarist union of steel-baron princes. Field grey, spiked helmets, siege howitzers and land-cruisers rolling out of foundries that never sleep.',
    palette: { skin: 0xdcb494, cloth: 0x6b7262, metal: 0x45484e, accent: 0xc0302a, wall: 0xd8ccb0, roof: 0x6a2a22 },
    style: 'teutonic',
    luminaryHat: 'pickelhaube',
    buildingNames: { wonder: 'Eisenhalle Foundry', stables: 'Assault School', shrine: 'Garrison Chapel', temple: 'Mechanicus Temple', barracks: 'Kaserne' },
    cityNames: ['Eisenburg', 'Hohenwald', 'Kaltstadt', 'Dunkelfeld', 'Rabenstein', 'Wolfsheim', 'Stahlhafen', 'Grauberg', 'Nebelhof', 'Donnerau'],
    ascendantTitles: ['Elector of the Iron Crown', 'the Clockwork Margrave', 'Feldmarschall of the Electorate'],
  },
  tsardom: {
    id: 'tsardom',
    name: 'The Boreal Tsardom',
    short: 'Tsardom',
    adjective: 'Boreal',
    plane: 1,
    growth: 0.23,
    description: 'A vast frozen empire that drilled down through the polar aperture a generation ago. Hardy, lantern-lit and mystical: cossacks, wandering holy men and bear-riding lancers.',
    palette: { skin: 0xe4c8a8, cloth: 0x2a4e7a, metal: 0xc0c4cc, accent: 0xe0b040, wall: 0xe8e2d4, roof: 0x2e8a6a },
    style: 'onion',
    luminaryHat: 'papakha',
    buildingNames: { wonder: 'Firebird Sanctum', stables: 'Cossack Stanitsa', shrine: 'Icon Chapel', temple: 'Cathedral of the Pole' },
    cityNames: ['Novaya Zarya', 'Polyarnyy', 'Severograd', 'Belaya Krepost', 'Ledovsk', 'Zvezdinsk', 'Glubograd', 'Krasny Ugol', 'Svetlaya', 'Ognevsk'],
    ascendantTitles: ['Tsar of the Pole', 'the Frost Tsarina', 'Starets of the Deep'],
  },
  agartha: {
    id: 'agartha',
    name: 'The Vril-ya of Agartha',
    short: 'Agartha',
    adjective: 'Agarthan',
    plane: 1,
    growth: 0.21,
    description: 'An ancient race who withdrew beneath the world before the first pyramid was raised. They command vril, the force behind all forces, and ride the saurians of the inner world.',
    palette: { skin: 0xa8bcb4, cloth: 0x3a2a5e, metal: 0xb4d4dc, accent: 0x4ff0d0, wall: 0x5e5274, roof: 0x2ab0a0 },
    style: 'ziggurat',
    luminaryHat: 'crest',
    buildingNames: { wonder: 'Great Saurian Pens', station: 'Vril Tram Terminus', stables: 'Raptor Pens', shrine: 'Vril Font', temple: 'Temple of the Coming Race', archery: 'Vril Range', palisade: 'Crystal Barrier', walls: 'Vril Rampart' },
    cityNames: ['Shamballa', 'Vril-Ara', 'Ithaxa', 'Zelura', 'Kethvarn', 'Omphalos', 'Ulmyra', 'Thessar', 'Aruvael', 'Nyxara'],
    ascendantTitles: ['Keeper of the Coming Race', 'Lord of Shamballa', 'the Vril-Ana'],
  },
  khem: {
    id: 'khem',
    name: 'The Undying Court of Khem',
    short: 'Khem',
    adjective: 'Khemetic',
    plane: 2,
    growth: 0.2,
    description: 'Pharaohs who sailed solar barques into the Duat when the Nile was young, and never died. Mummified legions, jackal-headed guardians and sphinxes keep their floating necropolises.',
    palette: { skin: 0xb08458, cloth: 0xe8dcb4, metal: 0xdcb440, accent: 0x3a7ad0, wall: 0xd8c08c, roof: 0xdcb440 },
    style: 'pyramid',
    luminaryHat: 'nemes',
    buildingNames: { wonder: 'Hall of the Sphinx', station: 'Sun-Road Terminus', stables: 'Chariot Yards', shrine: 'Shrine of Ra', temple: 'Temple of the Ennead', barracks: 'Embalming House', palisade: 'Mudbrick Wall', walls: 'Pylon Gates' },
    cityNames: ['Per-Ankh', 'Neb-Duat', 'Iunu Above', 'Waset of Stars', 'Sekhet-Aaru', 'Khepri’s Rest', 'Abdju', 'Ament', 'Djeser', 'Nekhen'],
    ascendantTitles: ['Pharaoh of the Duat', 'the Undying', 'Living Horus'],
  },
  wisdom: {
    id: 'wisdom',
    name: 'The Starry Wisdom',
    short: 'Starry Wisdom',
    adjective: 'Sign-bound',
    plane: 2,
    growth: 0.23,
    description: 'A secret society that went looking for what lies beyond the stars, found it, and joined it. Deep One hybrids, night-gaunt riders and formless horrors serve the Sign.',
    palette: { skin: 0x9aa89a, cloth: 0x1e3030, metal: 0x4a5a52, accent: 0x6aff9a, wall: 0x2a3836, roof: 0x3a2a4a },
    style: 'eldritch',
    luminaryHat: 'hood',
    buildingNames: { wonder: 'The Black Observatory', station: 'Pilgrim Line Station', stables: 'Gaunt Roost', shrine: 'Shrine of the Sign', temple: 'Temple of the Sunken Star', barracks: 'Spawning Pools', archery: 'Chanting Circle' },
    cityNames: ['Innsmere', 'Dunwold', 'Kadathra', 'Yhe-Vanth', 'Ulthor', 'Nox Abyssal', 'Morrowmouth', 'Gloamreach', 'Saltgrave', 'Carcosin'],
    ascendantTitles: ['Hierophant of the Sign', 'Herald of the Sunken Star', 'Voice of the Outer Dark'],
  },
};

/** Relation of A toward B, from -2 (hostile) to +2 (kin). Symmetric. */
const REL: Record<string, number> = {
  'albion|electorate': -2,
  'albion|tsardom': 0,
  'albion|agartha': 0,
  'albion|khem': -1,
  'albion|wisdom': -2,
  'electorate|tsardom': -1,
  'electorate|agartha': 1,
  'electorate|khem': 0,
  'electorate|wisdom': -1,
  'tsardom|agartha': -1,
  'tsardom|khem': 0,
  'tsardom|wisdom': -2,
  'agartha|khem': 1,
  'agartha|wisdom': -2,
  'khem|wisdom': -1,
};

export function raceRelation(a: RaceId, b: RaceId): number {
  if (a === b) return 2;
  return REL[`${a}|${b}`] ?? REL[`${b}|${a}`] ?? 0;
}
