import type { PlaneId } from './terrain';

/** Faction ids. (The type keeps its historical name "race" throughout the code.) */
export type RaceId = 'albion' | 'electorate' | 'tsardom' | 'agartha' | 'khem' | 'wisdom' | 'brine' | 'undermere' | 'sidereal' | 'republic' | 'morlock' | 'mars' | 'dragon';
export const RACE_IDS: readonly RaceId[] = ['albion', 'electorate', 'brine', 'republic', 'dragon', 'tsardom', 'agartha', 'undermere', 'morlock', 'khem', 'wisdom', 'sidereal', 'mars'];

export interface RacePalette {
  skin: number;
  cloth: number;
  metal: number;
  accent: number;
  /** Building walls/roofs used by city models. */
  wall: number;
  roof: number;
}

export type CityStyle = 'victorian' | 'teutonic' | 'onion' | 'ziggurat' | 'pyramid' | 'eldritch' | 'pagoda' | 'mansard' | 'foundry' | 'cylinder' | 'drowned' | 'lamplit' | 'terminus';
export type Headgear = 'pith' | 'shako' | 'busby' | 'pickelhaube' | 'stahlhelm' | 'papakha' | 'tophat' | 'hood' | 'nemes' | 'crest' | 'deerstalker' | 'goggles' | 'slouch' | 'bandages' | 'tiara' | 'captain' | 'conical' | 'mandarin' | 'none';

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
  brine: {
    id: 'brine',
    name: 'The Brine Court of Ys',
    short: 'Brine Court',
    adjective: 'Drowned',
    plane: 0,
    growth: 0.21,
    description: 'When the Rending split the floor of the sea, the drowned came home. The Court rules from sunken Ys under a queen who has not drawn breath in nine hundred years: drowned sailors, harpooners, sirens, coral giants and the beasts of the abyss. They come in with the tide, and take the coasts back.',
    palette: { skin: 0x8aa8a0, cloth: 0x1e4a4e, metal: 0x8a9a7a, accent: 0xe8d8a8, wall: 0x5a7a76, roof: 0x2a5a5e },
    style: 'drowned',
    luminaryHat: 'tiara',
    buildingNames: { wonder: 'The Abyssal Throne', barracks: 'Drowning Pools', stables: 'Eel Pens', shrine: 'Pearl Shrine', temple: 'Temple of the Tide', navalyard: 'Coral Docks', archery: 'Harpoon Galleries', palisade: 'Coral Reef Wall', walls: 'Breakwater Ramparts' },
    cityNames: ['Ys', 'Lyonesse', 'Kelpmarrow', 'Tidewrack', 'Coralhold', 'Brinespire', 'Drownwater', 'Pearlhaven', 'Wreckmere', 'Saltmourn'],
    ascendantTitles: ['Queen of the Drowned', 'the Brine Regent', 'Voice of the Tide'],
  },
  undermere: {
    id: 'undermere',
    name: 'The Stolen City of Undermere',
    short: 'Undermere',
    adjective: 'Undermere',
    plane: 1,
    growth: 0.25,
    description: 'In the winter of 1862 a whole port vanished from the coast of Albion in a single night: docks, gasworks, cathedral and all. It turned up under the earth on the shore of the Lightless Sea, by arrangement with persons unknown. Forty years on it is the strangest port in any world: kiln-men load the ships, devils keep the accounts, and lamp-oil is dearer than gold.',
    palette: { skin: 0xd8c4b0, cloth: 0x2a2a34, metal: 0xb89a5a, accent: 0xe8d070, wall: 0x6a5a50, roof: 0x2a2a30 },
    style: 'lamplit',
    luminaryHat: 'tophat',
    buildingNames: { wonder: 'The Brass Embassy', barracks: 'Constabulary', stables: 'Bat-Lofts', shrine: 'Chapel of Lost Things', temple: 'Lamplighters’ Guild', navalyard: 'Blackwater Docks', archery: 'The Rookeries', academy: 'University Below', station: 'Underground Railway' },
    cityNames: ['Undermere', 'Lanternside', 'Saint Wren-in-the-Dark', 'Coalhaven', 'Lampblack', 'Spindle Wharf', 'Mirrorgate', 'Candlemas', 'Ashbourne Under', 'Gaslight Reach'],
    ascendantTitles: ['Lord Mayor Below', 'the Lantern-Bearer', 'Master of the Lightless Docks'],
  },
  sidereal: {
    id: 'sidereal',
    name: 'The Sidereal Company',
    short: 'Sidereal Co.',
    adjective: 'Company',
    plane: 2,
    growth: 0.24,
    description: 'Chartered by royal warrant in 1889 to run steam locomotives across the luminiferous aether, the Company has become a nation in all but name. It mints its own coin, keeps its own time (Company Time runs three minutes fast, to encourage punctuality), burns star-coal, and hangs its debtors from the signal gantries.',
    palette: { skin: 0xe0c0a0, cloth: 0x1e4a32, metal: 0xd0a850, accent: 0xe8e0d0, wall: 0x8a8478, roof: 0x3a4a3a },
    style: 'terminus',
    luminaryHat: 'captain',
    buildingNames: { wonder: 'The Grand Celestial Terminus', barracks: 'Company Barracks', stables: 'Comet Stables', shrine: 'Chapel of the Fixed Stars', temple: 'The Observatory', station: 'Star-Line Station', archery: 'Rifle Range', academy: 'Company College' },
    cityNames: ['Meridian', 'Terminus', 'Greenwich Above', 'Halcyon Junction', 'Perihelion', 'Signal Gantry', 'Brass Hours', 'Starcoal Yards', 'Zodiac Halt', 'Apogee'],
    ascendantTitles: ['Chairman of the Board', 'Director-General of the Heavens', 'Keeper of Company Time'],
  },
  republic: {
    id: 'republic',
    name: 'The Republic of Lights',
    short: 'The Republic',
    adjective: 'Republican',
    plane: 0,
    growth: 0.25,
    description: 'Paris kept its head when the Veil tore, and lost it only a little afterwards. The Republic of Lights is the Third Republic electrified: the great iron tower on the Champ de Mars is an aether-mast, the Academy of Sciences sits in permanent session, mediums hold séances in the ministries, and the Zouaves still wear red. Liberty, Equality, Fraternity, and Electricity.',
    palette: { skin: 0xe2c6aa, cloth: 0x2a3466, metal: 0xc8b070, accent: 0xb8282a, wall: 0xd6cdb8, roof: 0x4a5058 },
    style: 'mansard',
    luminaryHat: 'shako',
    buildingNames: { wonder: 'The Tower of Lights', barracks: 'Caserne', stables: 'Haras National', archery: 'École de Tir', shrine: 'Salon of Mediums', temple: 'The Panthéon', academy: 'École Polytechnique', navalyard: 'Arsenal of Toulon', station: 'Gare', market: 'La Bourse', library: 'Académie des Sciences' },
    cityNames: ['Lutèce', 'Lumière', 'Valmy', 'Saint-Ombre', 'Montmartre', 'Bellevue', 'Austerlitz', 'Marseillan', 'Carcassonne-la-Neuve', 'Port-Électrique'],
    ascendantTitles: ['Citizen-Luminary', 'First Consul of the Lights', 'President of the Directory'],
  },
  morlock: {
    id: 'morlock',
    name: 'The Morlocks of the Deep Engine',
    short: 'Morlocks',
    adjective: 'Morlock',
    plane: 1,
    growth: 0.27,
    description: 'Below the mines, below even the halls of the Hollow Earth, the great Engines have been turning since before the Flood, and the Morlocks have tended them for as long as anyone can tell. Pale, light-blind and patient, they come up the shafts at night with spanners and appetites. The Rending drove the Engines to full steam, and a surface engineer who went down the shaft to see why has stayed to lead them.',
    palette: { skin: 0xdcdcd2, cloth: 0x3a3a34, metal: 0x8a7a5a, accent: 0xff7a2a, wall: 0x4a4440, roof: 0x2a2826 },
    style: 'foundry',
    luminaryHat: 'goggles',
    buildingNames: { wonder: 'The First Engine', barracks: 'Shift-Hall', stables: 'Hound Pens', archery: 'Spark Gallery', shrine: 'Engine Shrine', temple: 'Furnace Chapel', academy: 'The Deep Works', navalyard: 'Sump Docks', station: 'Shaft-Lift', market: 'Scrap Exchange', library: 'Hall of Blueprints' },
    cityNames: ['Deep Engine', 'Gearwell', 'Sump', 'Cog Hollow', 'Clinkerdeep', 'Boilerhall', 'Pistonvault', 'Slagpit', 'Flywheel', 'Last Shaft'],
    ascendantTitles: ['Chief Engineer of the Deep', 'the Foreman Below', 'Keeper of the First Engine'],
  },
  dragon: {
    id: 'dragon',
    name: 'The Dragon Throne',
    short: 'Dragon Throne',
    adjective: 'Imperial',
    plane: 0,
    growth: 0.28,
    description: 'The oldest empire on Earth met the Rending as it has met every calamity: with an edict, a commission and a long memory. The Self-Strengthening Movement has given the Dragon Throne Krupp guns and German-built ironclads; the Bureau of Rites has given it exorcists, talismans and the services of things that hop in the night; and the Azure Dragon has been seen over the Yellow River for the first time in a thousand years.',
    palette: { skin: 0xe2c49a, cloth: 0x24345a, metal: 0xc8a050, accent: 0xe0b020, wall: 0xc8bca8, roof: 0x2a5a4a },
    style: 'pagoda',
    luminaryHat: 'mandarin',
    buildingNames: { wonder: 'The Hall of Supreme Harmony', barracks: 'Yamen Barracks', stables: 'Banner Stables', archery: 'Rifle Ground', shrine: 'Temple of the City God', temple: 'Bureau of Rites', academy: 'Tianjin Military Academy', navalyard: 'Fuzhou Arsenal', station: 'Imperial Railway Station', market: 'Hong Merchants’ Hall', library: 'Hanlin Academy', walls: 'The Great Wall', palisade: 'Rammed-Earth Walls' },
    cityNames: ['Northern Capital', 'Jade Spring', 'Dragon Gate', 'Pearl River', 'Phoenix Hill', 'Red Cliff', 'Ninefold Gate', 'Cloud Terrace', 'Thousand Lanterns', 'Western Capital'],
    ascendantTitles: ['Viceroy of the Dragon Throne', 'Grand Councillor', 'Keeper of the Mandate'],
  },
  mars: {
    id: 'mars',
    name: 'The Vanguard of Mars',
    short: 'Martians',
    adjective: 'Martian',
    plane: 2,
    growth: 0.22,
    description: 'The cylinders were aimed at the Earth and fell short, into the Aether, where they have been unscrewing themselves ever since. The Martians are great grey brains with hands of tentacles, who built their fighting-machines while they waited and grow the red weed wherever they settle. They are not, as yet, very interested in talking, except through the Voice: the one human being they have found worth keeping.',
    palette: { skin: 0x8a8a7c, cloth: 0x4a4444, metal: 0xb4b4bc, accent: 0xff3a1a, wall: 0x8a3a2a, roof: 0x3a3a40 },
    style: 'cylinder',
    luminaryHat: 'hood',
    buildingNames: { wonder: 'The Ninth Cylinder', barracks: 'Handling Pit', stables: 'Flying-Machine Sheds', archery: 'Ray Gallery', shrine: 'The Brain-Vats', temple: 'Cylinder of Rest', academy: 'The Machine Pit', navalyard: 'Canal Works', station: 'Pneumatic Tube', market: 'Requisition Hall', library: 'Archive of the Old Planet' },
    cityNames: ['The First Cylinder', 'Horsell Pit', 'New Syrtis', 'Tharsis', 'Hellas Pit', 'Cydonia', 'Elysium', 'Arsia', 'Olympus Pit', 'Red Weed'],
    ascendantTitles: ['the Voice of Mars', 'Herald of the Cylinders', 'Interpreter to the Elder Brain'],
  },
};

/** Relation of A toward B, from -2 (hostile) to +2 (kin). Symmetric. */
const REL: Record<string, number> = {
  'dragon|albion': -1,
  'dragon|electorate': 0,
  'dragon|tsardom': -1,
  'dragon|republic': -1,
  'dragon|khem': 1,
  'dragon|agartha': 1,
  'dragon|wisdom': -2,
  'dragon|mars': -2,
  'dragon|brine': -1,
  'republic|electorate': -2,
  'republic|albion': 1,
  'republic|tsardom': 1,
  'republic|wisdom': -1,
  'republic|undermere': 0,
  'morlock|agartha': -2,
  'morlock|undermere': -1,
  'morlock|electorate': 1,
  'morlock|tsardom': -1,
  'mars|albion': -2,
  'mars|republic': -2,
  'mars|electorate': -2,
  'mars|tsardom': -2,
  'mars|sidereal': -2,
  'mars|khem': -1,
  'mars|wisdom': 1,
  'mars|morlock': 0,
  'albion|brine': -2,
  'albion|undermere': -1,
  'albion|sidereal': 1,
  'brine|wisdom': 1,
  'brine|undermere': -1,
  'brine|electorate': -1,
  'undermere|agartha': -1,
  'undermere|sidereal': 1,
  'undermere|tsardom': 0,
  'sidereal|khem': -1,
  'sidereal|wisdom': -2,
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
