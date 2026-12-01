/**
 * The campaigns. Each tells its story in chapters on a shared timeline; the
 * first chapters are a plain war between two Powers, and each chapter after
 * opens up more of the game (railways, fleets, the Arcana, other worlds,
 * diplomacy, companions, more Powers, the Great Work). Campaigns that cover
 * the same events on the timeline intersect: the Kiel Affair is fought in
 * both the British and the German campaign, from either side.
 */
import { ALL_RULES, type ChapterRules, type Objective, type SetupOp } from '../campaign';
import type { RaceId } from './races';
import { GOLD, GREEN, RED, ROSE, STEEL, TEAL, VIOLET } from '../colors';
import type { Landform } from '../mapgen';

export interface ChapterPlayer {
  race: RaceId;
  name: string;
  /** The human player (exactly one per chapter). */
  human?: boolean;
  color: number;
}

export interface ChapterDef {
  id: string;
  title: string;
  /** In-world date of the opening, and its year for the timeline. */
  date: string;
  year: number;
  /** The newspaper that carries the briefing. */
  paper: string;
  headline: string;
  briefing: string[];
  /** What this chapter adds to the game, in a line or two. */
  newRules: string[];
  rules: ChapterRules;
  map: { seed: number; width: number; height: number; difficulty: 0 | 1 | 2; lightlessSea?: number; landform?: Landform };
  players: ChapterPlayer[];
  setup: SetupOp[];
  objectives: Objective[];
  deadline?: number;
  victory: string;
  defeat: string;
}

export interface CampaignDef {
  id: string;
  name: string;
  /** The Power the player leads. */
  faction: RaceId;
  summary: string;
  chapters: ChapterDef[];
}


const BASIC: ChapterRules = { spells: false, otherWorlds: false, navy: false, rails: false, diplomacy: false, companions: false, greatWork: false, maxTier: 1 };

export const CAMPAIGNS: CampaignDef[] = [
  {
    id: 'iron_century',
    name: 'The Iron Century',
    faction: 'albion',
    summary: 'Ten years after the Rending, the Empire of Albion and the Iron Electorate stumble from a border quarrel into the first war of the new age. Begins as a plain fight between two Powers; railways, fleets, the Arcana, other worlds and other Powers enter it chapter by chapter.',
    chapters: [
      {
        id: 'kiel',
        title: 'The Kiel Affair',
        date: 'Spring 1899',
        year: 1899,
        paper: 'The Morning Chronicle',
        headline: 'ELECTORAL TROOPS CROSS THE FRONTIER',
        briefing: [
          'Ten years have passed since the Royal Aetheric Society tore the Veil over Kensington, and the world has not been the same since. Now the Iron Electorate, never content with its share of the new age, has marched on the border towns it has long coveted.',
          'Her Majesty’s Government has resolved that this shall not stand. You are to take the field with what troops can be spared, push the Electors back, and take two of their towns as surety for their good behaviour.',
          'Rifles and bayonets, the oldest arguments of all, will decide this one. There is no talk of peace: the Elector has recalled his ambassador.',
        ],
        newRules: ['Armies, battles and cities: march, fight, and take towns. Only the first rank of troops can be raised.'],
        rules: BASIC,
        map: { seed: 18991, width: 30, height: 22, difficulty: 0 },
        players: [
          { race: 'albion', name: 'Lord Protector', human: true, color: RED },
          { race: 'electorate', name: 'Margrave von Ketteler', color: GOLD },
        ],
        setup: [{ op: 'cities', player: 1, count: 2 }, { op: 'cities', player: 0, count: 1 }, { op: 'army', player: 0, units: ['tier1', 'tier1'] }],
        objectives: [{ kind: 'take', player: 1, count: 2, text: 'Take two of the Electorate’s towns' }],
        deadline: 45,
        victory: 'The Electors sue for an armistice, and two of their towns fly the Union flag. In London they call it a famous victory. In Essen, they call it the first round.',
        defeat: 'The border towns stay in Electoral hands, and questions are asked in the House.',
      },
      {
        id: 'coal_iron',
        title: 'Coal and Iron',
        date: 'Winter 1899',
        year: 1899,
        paper: 'The Times',
        headline: 'THE RACE FOR THE COALFIELDS',
        briefing: [
          'The armistice was signed and broken within the season. Both Powers now race to settle the empty lands between them, and to bind their towns together with iron rails.',
          'Found new towns, build Railway Stations to speed your armies, and raise the second rank of troops. Whoever holds the most of this land by next winter holds the war.',
        ],
        newRules: ['Railways: a Railway Station lays track towards your other stations; armies move along it quickly.', 'Second-rank troops, and founding new towns with colonists.'],
        rules: { ...BASIC, rails: true, maxTier: 2 },
        map: { seed: 18992, width: 36, height: 24, difficulty: 1 },
        players: [
          { race: 'albion', name: 'Lord Protector', human: true, color: RED },
          { race: 'electorate', name: 'Margrave von Ketteler', color: GOLD },
        ],
        setup: [{ op: 'cities', player: 0, count: 1 }, { op: 'cities', player: 1, count: 2 }, { op: 'gold', player: 0, amount: 150 }],
        objectives: [{ kind: 'cities', count: 7, text: 'Hold seven towns at once' }],
        deadline: 60,
        victory: 'Seven towns, and the rails to bind them. The Electorate’s coalfields are within reach of British guns.',
        defeat: 'The Electorate outbuilt you, mile of track for mile of track.',
      },
      {
        id: 'naval_race',
        title: 'The Naval Race',
        date: 'Summer 1901',
        year: 1901,
        paper: 'The Illustrated London News',
        headline: 'DREADNOUGHTS ON THE SLIPWAYS',
        briefing: [
          'The Electorate has begun a fleet to challenge the Royal Navy, and its capital sits behind the sea, beyond the reach of any army that must walk.',
          'Build Naval Yards, put ships to sea, and carry your regiments across in troopships. Take the Electoral capital itself.',
        ],
        newRules: ['Fleets: Naval Yards build warships and troopships. Troops board a troopship by moving onto it, and go ashore onto an adjacent hex.', 'Third-rank troops.'],
        rules: { ...BASIC, rails: true, navy: true, maxTier: 3 },
        map: { seed: 19013, width: 40, height: 26, difficulty: 1 },
        players: [
          { race: 'albion', name: 'Lord Protector', human: true, color: RED },
          { race: 'electorate', name: 'Margrave von Ketteler', color: GOLD },
        ],
        setup: [{ op: 'cities', player: 0, count: 2 }, { op: 'cities', player: 1, count: 3 }, { op: 'buildings', player: 1, add: ['walls'], capitalOnly: true }, { op: 'gold', player: 0, amount: 250 }],
        objectives: [{ kind: 'capital', player: 1, text: 'Take the Electoral capital' }],
        deadline: 80,
        victory: 'The Electoral capital falls. The fleet that was to rule the waves rusts at anchor under British guns.',
        defeat: 'The Electorate holds its capital, and its fleet still grows.',
      },
      {
        id: 'veil_widens',
        title: 'The Veil Torn Wider',
        date: 'Autumn 1902',
        year: 1902,
        paper: 'The Aetheric Times',
        headline: 'RIFTS OPEN ACROSS THE CONTINENT',
        briefing: [
          'In the cellars of Essen, the Electors’ occultists have done what the Royal Society did in 1889, and worse. Rifts are opening across the land, down into the Hollow Earth, where the Vril-ya of Agartha have watched the surface for a thousand years and do not like what they see.',
          'Learn the old arts yourself: choose research, work rituals in battle. Follow the Electorate through the Rifts, and destroy it before it can do more harm.',
        ],
        newRules: ['The Arcana: research rituals, and work them in battle and on the map.', 'Rifts to the Hollow Earth, and the Vril-ya of Agartha, who are at war with everyone.', 'All ranks of troops.'],
        rules: { ...BASIC, rails: true, navy: true, spells: true, otherWorlds: true, maxTier: 4 },
        map: { seed: 19024, width: 42, height: 28, difficulty: 1 },
        players: [
          { race: 'albion', name: 'Lord Protector', human: true, color: RED },
          { race: 'electorate', name: 'Margrave von Ketteler', color: GOLD },
          { race: 'agartha', name: 'The Vril-Ya', color: GREEN },
        ],
        setup: [{ op: 'cities', player: 0, count: 2 }, { op: 'cities', player: 1, count: 3 }, { op: 'spells', player: 1, spells: ['aether_bolt'] }],
        objectives: [{ kind: 'eliminate', player: 1, text: 'Destroy the Iron Electorate' }],
        deadline: 110,
        victory: 'The Electorate is no more. But the Rifts it opened will not close, and something below has noticed the surface.',
        defeat: 'The Electorate endures, and its occultists dig deeper.',
      },
      {
        id: 'entente',
        title: 'The Entente',
        date: 'Spring 1904',
        year: 1904,
        paper: 'The Times',
        headline: 'TSAR AND QUEEN SIGN ENTENTE',
        briefing: [
          'A new Elector has rebuilt the Iron Electorate from its ruins, and found friends among the Undying of Khem. Albion cannot fight them all alone.',
          'The Boreal Tsardom has signed an entente with Her Majesty. Keep it, and win the war together, or go your own way: the Foreign Office is open for business. Extraordinary individuals may offer you their services.',
        ],
        newRules: ['Diplomacy: war and peace, treaties, tribute and gifts in the Foreign Office (P).', 'Companions: extraordinary heroes who offer their service.'],
        rules: { ...ALL_RULES, greatWork: false },
        map: { seed: 19045, width: 44, height: 30, difficulty: 1 },
        players: [
          { race: 'albion', name: 'Lord Protector', human: true, color: RED },
          { race: 'electorate', name: 'Elector Friedrich IX', color: GOLD },
          { race: 'tsardom', name: 'Grand Duchess Irina', color: STEEL },
          { race: 'khem', name: 'Neferkara', color: VIOLET },
        ],
        setup: [{ op: 'peace', a: 0, b: 2 }, { op: 'cities', player: 1, count: 2 }, { op: 'cities', player: 3, count: 1 }],
        objectives: [{ kind: 'eliminate', player: 1, text: 'Destroy the Iron Electorate for good' }, { kind: 'cities', count: 10, text: 'Hold ten cities' }],
        deadline: 130,
        victory: 'The Electorate is broken a second time, and the Entente holds. For now.',
        defeat: 'The Electorate and its allies carve up the continent without you.',
      },
      {
        id: 'great_work',
        title: 'The Great Work',
        date: 'Spring 1907',
        year: 1907,
        paper: 'The Aetheric Times',
        headline: 'ARCANUM KEYSTONES FOUND IN THREE WORLDS',
        briefing: [
          'Every Power on and under the earth, and in the Aether above it, now knows of the Keystones and of the Great Work: the ritual that would remake the three worlds in one Luminary’s image.',
          'Win by conquest, or by completing the Great Work yourself. Let no one else complete it.',
        ],
        newRules: ['The whole game: Arcanum Keystones and the Great Work, all three worlds, and every Power.'],
        rules: ALL_RULES,
        map: { seed: 19076, width: 48, height: 32, difficulty: 2 },
        players: [
          { race: 'albion', name: 'Lord Protector', human: true, color: RED },
          { race: 'electorate', name: 'Elector Friedrich IX', color: GOLD },
          { race: 'tsardom', name: 'Grand Duchess Irina', color: STEEL },
          { race: 'wisdom', name: 'The Hierophant', color: VIOLET },
        ],
        setup: [{ op: 'peace', a: 0, b: 2 }],
        objectives: [{ kind: 'cities', count: 16, text: 'Hold sixteen cities, or complete the Great Work' }],
        victory: 'The new age is yours to shape.',
        defeat: 'Another hand remakes the world.',
      },
    ],
  },
  {
    id: 'blut_und_eisen',
    name: 'Blood and Iron',
    faction: 'electorate',
    summary: 'The same war, from Essen. The Iron Electorate moves to secure its frontier before perfidious Albion can strike first, then races it for coal, rails and the sea. Shares its first chapters with The Iron Century.',
    chapters: [
      {
        id: 'kiel',
        title: 'The Kiel Affair',
        date: 'Spring 1899',
        year: 1899,
        paper: 'Kreuzzeitung',
        headline: 'BRITISCHE TRUPPEN AN DER GRENZE',
        briefing: [
          'British troops are massing on the frontier, and the Margrave will not wait for them to choose the hour. Strike first: take two of Albion’s border towns before the Lord Protector can bring up the Guards.',
        ],
        newRules: ['Armies, battles and cities. Only the first rank of troops can be raised.'],
        rules: BASIC,
        map: { seed: 18991, width: 30, height: 22, difficulty: 0 },
        players: [
          { race: 'albion', name: 'Lord Protector', color: RED },
          { race: 'electorate', name: 'Margrave von Ketteler', human: true, color: GOLD },
        ],
        setup: [{ op: 'cities', player: 0, count: 2 }, { op: 'cities', player: 1, count: 1 }, { op: 'army', player: 1, units: ['tier1', 'tier1'] }],
        objectives: [{ kind: 'take', player: 0, count: 2, text: 'Take two of Albion’s towns' }],
        deadline: 45,
        victory: 'Two British towns are Electoral now. London will negotiate, or it will learn.',
        defeat: 'The frontier holds against you, and the Margrave is recalled in disgrace.',
      },
      {
        id: 'coal_iron',
        title: 'Coal and Iron',
        date: 'Winter 1899',
        year: 1899,
        paper: 'Kreuzzeitung',
        headline: 'DAS RENNEN UM DIE KOHLE',
        briefing: ['The armistice has failed. Settle the lands between, bind them with rails, and outbuild the British.'],
        newRules: ['Railways and the second rank of troops.'],
        rules: { ...BASIC, rails: true, maxTier: 2 },
        map: { seed: 18992, width: 36, height: 24, difficulty: 1 },
        players: [
          { race: 'albion', name: 'Lord Protector', color: RED },
          { race: 'electorate', name: 'Margrave von Ketteler', human: true, color: GOLD },
        ],
        setup: [{ op: 'cities', player: 1, count: 1 }, { op: 'cities', player: 0, count: 2 }, { op: 'gold', player: 1, amount: 150 }],
        objectives: [{ kind: 'cities', count: 7, text: 'Hold seven towns at once' }],
        deadline: 60,
        victory: 'The coalfields are Electoral. Every forge in the realm is lit.',
        defeat: 'Albion’s rails reached the coal first.',
      },
      {
        id: 'naval_race',
        title: 'The Naval Race',
        date: 'Summer 1901',
        year: 1901,
        paper: 'Kreuzzeitung',
        headline: 'EINE FLOTTE FÜR DAS ZEITALTER',
        briefing: ['Albion’s capital lies beyond the sea. Build the fleet the Elector has dreamed of, and carry the war to London.'],
        newRules: ['Fleets and troopships, and the third rank of troops.'],
        rules: { ...BASIC, rails: true, navy: true, maxTier: 3 },
        map: { seed: 19013, width: 40, height: 26, difficulty: 1 },
        players: [
          { race: 'albion', name: 'Lord Protector', color: RED },
          { race: 'electorate', name: 'Margrave von Ketteler', human: true, color: GOLD },
        ],
        setup: [{ op: 'cities', player: 1, count: 2 }, { op: 'cities', player: 0, count: 3 }, { op: 'buildings', player: 0, add: ['walls'], capitalOnly: true }, { op: 'gold', player: 1, amount: 250 }],
        objectives: [{ kind: 'capital', player: 0, text: 'Take Albion’s capital' }],
        deadline: 80,
        victory: 'The Union flag comes down. The age of Albion is over.',
        defeat: 'The Royal Navy still rules the waves.',
      },
    ],
  },
  {
    id: 'lightless_sea',
    name: 'The Lightless Sea',
    faction: 'undermere',
    summary: 'Forty years after it was stolen from the coast of Albion and set down under the earth, the city of Undermere fights for its shore, its lamp-oil and its terms: against the Vril-Ya who were there first, the Tsardom across the black water, and at last the Powers of the world above that want it back.',
    chapters: [
      {
        id: 'forty_years',
        title: 'Forty Years Below',
        date: 'Spring 1902',
        year: 1902,
        paper: 'The Undermere Gazette',
        headline: 'VRIL-YA CLAIM THE LOWER SHORE: CITY ASKED TO REMAIN CALM',
        briefing: [
          'It is forty years this winter since Undermere was taken from the coast of Albion in a single night and set down, docks, gasworks, cathedral and all, on the shore of the Lightless Sea. The Gazette marks the anniversary in the customary manner: a minute’s silence, a minute’s darkness, and a modest rise in the price of lamp-oil.',
          'The Vril-Ya of Agartha, who were here first and do not let us forget it, have planted their crystal markers along the lower shore and declared it theirs by right of having always been. The Lord Mayor has replied that Undermere is also here now, and is not going anywhere, there being nowhere to go.',
          'You are to march on the nearest Agarthan towns and take two of them, to give the Archon something to think about. The Constabulary is at your disposal. So, regrettably, is the weather.',
        ],
        newRules: ['Armies, battles and towns in the dark of the Hollow Earth. Every soldier of Undermere carries a lamp, and fights as well below as above. Only the first rank of troops can be raised.'],
        rules: BASIC,
        map: { seed: 19021, width: 32, height: 22, difficulty: 0, lightlessSea: 0.22 },
        players: [
          { race: 'undermere', name: 'The Lord Mayor Below', human: true, color: TEAL },
          { race: 'agartha', name: 'The Vril-Ya Archon', color: GREEN },
        ],
        setup: [{ op: 'cities', player: 1, count: 2 }, { op: 'cities', player: 0, count: 1 }, { op: 'army', player: 0, units: ['tier1', 'tier1'] }],
        objectives: [{ kind: 'take', player: 1, count: 2, text: 'Take two of Agartha’s towns' }],
        deadline: 45,
        victory: 'Two Agarthan towns fly the lamp-and-anchor of Undermere. The Archon sends a letter of protest, written in light; the Gazette prints it in the dark, where it cannot be read, as a courtesy.',
        defeat: 'The crystal markers stay where they are. Undermere draws its curtains and waits, as it has always waited.',
      },
      {
        id: 'lamp_oil',
        title: 'The Lamp-Oil Wars',
        date: 'Autumn 1903',
        year: 1903,
        paper: 'The Lantern Ledger',
        headline: 'OIL AT NINE SHILLINGS THE PINT: TSARDOM BLAMED',
        briefing: [
          'Lamp-oil is the blood of Undermere, and the Tsardom has its hand on the vein. The Grand Duchess’s mammoth-hunters have taken the oil-wells on the far shore of the Lightless Sea, and the price at the Spindle Wharf exchange has reached nine shillings the pint. Three lamplighters have been found asleep at their posts, in the dark, and one of them did not wake up.',
          'The Blackwater Docks are open again. Build packets and troopships, carry the war across the black water, and take three of the Tsardom’s towns. Whatever lives under the water has been asked to keep out of it. Whether it listens is another matter.',
          'The Underground Railway is running again, at the usual fares.',
        ],
        newRules: ['Fleets on the Lightless Sea: the Blackwater Docks build Lightless Packets, warships and troopships, and carry regiments across the water.', 'Railways, and the second rank of troops.'],
        rules: { ...BASIC, navy: true, rails: true, maxTier: 2 },
        map: { seed: 19034, width: 38, height: 26, difficulty: 1, lightlessSea: 0.36 },
        players: [
          { race: 'undermere', name: 'The Lord Mayor Below', human: true, color: TEAL },
          { race: 'tsardom', name: 'Grand Duchess Irina', color: STEEL },
        ],
        setup: [{ op: 'cities', player: 0, count: 1 }, { op: 'cities', player: 1, count: 3 }, { op: 'gold', player: 0, amount: 200 }],
        objectives: [{ kind: 'take', player: 1, count: 3, text: 'Take three of the Tsardom’s towns' }],
        deadline: 70,
        victory: 'The oil-wells of the far shore are Undermere’s, and the lamps of the city burn a little brighter. The Grand Duchess has gone back to her cold halls, taking her mammoths and her opinion of us.',
        defeat: 'Lamp-oil reaches eleven shillings the pint. The city goes to bed early, and some of it does not get up.',
      },
      {
        id: 'terms',
        title: 'Terms and Conditions',
        date: 'Spring 1904',
        year: 1904,
        paper: 'The Undermere Gazette',
        headline: 'THE BRASS EMBASSY OFFERS ASSISTANCE: SMALL PRINT TO FOLLOW',
        briefing: [
          'The Brass Embassy, which has kept a house on Mirrorgate since the city arrived and has never once been seen to open its curtains, has written to the Lord Mayor. It offers the Arcana, the services of its clerks, and its good offices with our neighbours, at a price to be agreed later.',
          'The Lord Mayor has signed. The Gazette has seen the contract and is not permitted to say what is in it, but notes that the ink was warm.',
          'With the Embassy’s blessing Undermere may treat with the Tsardom, which is tired of losing, and turn on the Vril-Ya, who are not. Take Shamballa, the Agarthan capital, and the lower shore is ours for good.',
        ],
        newRules: ['The Arcana: research rituals and cast them, on the map and in battle.', 'Diplomacy: peace, treaties and tribute through the Foreign Office. You begin at peace with the Tsardom.', 'The third rank of troops.'],
        rules: { ...BASIC, navy: true, rails: true, spells: true, diplomacy: true, maxTier: 3 },
        map: { seed: 19041, width: 42, height: 28, difficulty: 1, lightlessSea: 0.28 },
        players: [
          { race: 'undermere', name: 'The Lord Mayor Below', human: true, color: TEAL },
          { race: 'agartha', name: 'The Vril-Ya Archon', color: GREEN },
          { race: 'tsardom', name: 'Grand Duchess Irina', color: STEEL },
        ],
        setup: [
          { op: 'cities', player: 0, count: 2 }, { op: 'cities', player: 1, count: 3 }, { op: 'cities', player: 2, count: 2 },
          { op: 'buildings', player: 1, add: ['walls'], capitalOnly: true }, { op: 'peace', a: 0, b: 2 }, { op: 'gold', player: 0, amount: 200 },
        ],
        objectives: [{ kind: 'capital', player: 1, text: 'Take Shamballa, the Agarthan capital' }],
        deadline: 90,
        victory: 'Shamballa is lit by gas tonight. The Embassy sends its congratulations, and an invoice.',
        defeat: 'The Vril-Ya hold Shamballa. The Embassy sends its condolences, and an invoice.',
      },
      {
        id: 'way_home',
        title: 'The Way Home',
        date: 'Summer 1907',
        year: 1907,
        paper: 'The Undermere Gazette, Late Edition',
        headline: 'RIFTS OPEN OVER THE CITY: ALBION ASKS FOR ITS PORT BACK',
        briefing: [
          'Forty-five years ago Albion lost a city and did not look very hard for it. Now the Rifts have opened over the Lightless Sea, the sky can be seen through them (it is smaller than we remembered), and the Lord Protector has written to say that Undermere is the property of the Crown and is to be returned, with interest.',
          'The Brine Court of Ys, which drowned the old harbour Undermere left behind, says the same, more wetly.',
          'The Lord Mayor’s reply is that Undermere will come home when it chooses, on its own terms, and may bring the terms with it. Go up through the Rifts. Take Albion’s capital, hold ten towns in any world, and let them see what forty years in the dark has made of us.',
        ],
        newRules: ['Rifts to the Surface and the Aether: armies cross between the worlds, and so do the enemy’s.', 'Companions, and the fourth rank of troops.'],
        rules: { ...ALL_RULES, greatWork: false },
        map: { seed: 19075, width: 46, height: 30, difficulty: 1, lightlessSea: 0.28 },
        players: [
          { race: 'undermere', name: 'The Lord Mayor Below', human: true, color: TEAL },
          { race: 'albion', name: 'Lord Protector', color: RED },
          { race: 'brine', name: 'Queen Dahut', color: VIOLET },
          { race: 'agartha', name: 'The Vril-Ya Archon', color: GREEN },
        ],
        setup: [
          { op: 'cities', player: 0, count: 3 }, { op: 'cities', player: 1, count: 3 }, { op: 'cities', player: 2, count: 2 }, { op: 'cities', player: 3, count: 1 },
          { op: 'buildings', player: 1, add: ['walls'], capitalOnly: true }, { op: 'gold', player: 0, amount: 300 },
        ],
        objectives: [{ kind: 'capital', player: 1, text: 'Take Albion’s capital' }, { kind: 'cities', count: 10, text: 'Hold ten towns in any world' }],
        deadline: 130,
        victory: 'The lamp-and-anchor flies over the capital of Albion. Undermere has come home, and found it smaller than it remembered; it has decided to stay below after all, and keep the capital as a souvenir.',
        defeat: 'Undermere stays where it was put. The Rifts close one by one, and the sky goes back to being a rumour.',
      },
    ],
  },
  {
    id: 'mandate',
    name: 'The Mandate of Heaven',
    faction: 'dragon',
    summary: 'The oldest empire on Earth meets the Rending as it has met every calamity: with an edict, a commission and a long memory. From the leased territories on its coast to the Rift that opens beneath the Forbidden City, the Dragon Throne takes back what was taken, and decides what the Mandate of Heaven means in a world with three skies.',
    chapters: [
      {
        id: 'leased_territory',
        title: 'The Leased Territory',
        date: 'Summer 1900',
        year: 1900,
        paper: 'The Peking Gazette',
        headline: 'KRUPP GUNS AT KIAO-CHAU: THE THRONE IS NOT AMUSED',
        briefing: [
          'Three years ago the Iron Electorate leased a stretch of our coast for ninety-nine years: a bay, a town, and a grievance concerning a missionary. Since the Rending it has built a fortress there, laid a railway towards the interior, and begun charging the fishermen for the sea.',
          'The Throne has issued an edict. The Viceroy of the North is to take back what was lent, with the New Army that the Self-Strengthening has bought: German rifles against German fortresses, a symmetry the Bureau of Rites considers pleasing.',
          'Take two of the Electorate’s towns on our coast. Only the first rank of the New Army has been raised; the rest are still learning which end of the Mauser to hold.',
        ],
        newRules: ['A plain war on the Surface between two Powers, with the first rank of troops: New Army Riflemen, Righteous Fists and Imperial Settlers.'],
        rules: BASIC,
        map: { seed: 19001, width: 32, height: 22, difficulty: 0, landform: 'coast' },
        players: [
          { race: 'dragon', name: 'Viceroy Li of the North', human: true, color: ROSE },
          { race: 'electorate', name: 'Margrave von Ketteler', color: GOLD },
        ],
        setup: [{ op: 'cities', player: 1, count: 2 }, { op: 'cities', player: 0, count: 1 }, { op: 'army', player: 0, units: ['tier1', 'tier1'] }],
        objectives: [{ kind: 'take', player: 1, count: 2, text: 'Take two of the Electorate’s towns' }],
        deadline: 45,
        victory: 'The Electorate’s eagle comes down over the bay, and the fishermen go back to not paying for the sea. Berlin protests by telegraph; the Gazette prints the protest in full, beside the price of fish.',
        defeat: 'The leased territory stays leased. The Throne issues another edict, longer than the first.',
      },
      {
        id: 'beiyang',
        title: 'The Beiyang Fleet',
        date: 'Summer 1901',
        year: 1901,
        paper: 'Shen Bao',
        headline: 'IRONCLADS FROM STETTIN REACH THE YELLOW SEA: ALBION’S SQUADRON STANDS IN',
        briefing: [
          'The naval race between Albion and the Electorate has reached our waters. Albion’s China Squadron holds Weihaiwei and the islands off the coast, and its admiral lets it be known that the Yellow Sea is a British lake with Chinese fish in it.',
          'The Fuzhou Arsenal has been refitted, and the Beiyang Fleet is ready for sea: turret ships from Stettin, with twelve-inch Krupp guns and a dragon on every bow. Railways run inland from the treaty ports, and the Bannermen ride again.',
          'Take three of Albion’s towns along the coast and among the islands. Our ships can carry regiments across the water. Theirs will try to sink them.',
        ],
        newRules: ['Fleets: the Fuzhou Arsenal builds Beiyang Ironclads, warships and troopships that carry regiments across the water.', 'Railways, and the second rank of troops: Bannermen Lancers, Taoist Exorcists, the Hopping Dead and the Dragon-Kite Corps.'],
        rules: { ...BASIC, navy: true, rails: true, maxTier: 2 },
        map: { seed: 19012, width: 38, height: 26, difficulty: 1, landform: 'archipelago' },
        players: [
          { race: 'dragon', name: 'Viceroy Li of the North', human: true, color: ROSE },
          { race: 'albion', name: 'Lord Protector', color: RED },
        ],
        setup: [{ op: 'cities', player: 0, count: 1 }, { op: 'cities', player: 1, count: 3 }, { op: 'gold', player: 0, amount: 200 }],
        objectives: [{ kind: 'take', player: 1, count: 3, text: 'Take three of Albion’s towns' }],
        deadline: 70,
        victory: 'Albion’s squadron steams for Singapore, and the Yellow Sea has Chinese fish in it again. The Admiralty asks for more ships; the Electorate offers to sell them to both sides.',
        defeat: 'The Union flag flies over Weihaiwei for another ninety-nine years, or until someone notices.',
      },
      {
        id: 'bureau_of_rites',
        title: 'The Bureau of Rites',
        date: 'Spring 1904',
        year: 1904,
        paper: 'The Peking Gazette',
        headline: 'RIFT OPENS BENEATH THE FORBIDDEN CITY: TSARDOM CROSSES THE AMUR UNDERGROUND',
        briefing: [
          'In the third month the earth opened beneath the Hall of Supreme Harmony, and up through the Rift came cold air, the smell of pine, and a column of the Boreal Tsardom’s Polar Guards, who had been marching under Manchuria for a fortnight and were surprised to see daylight.',
          'The Grand Duchess claims the north-east by right of having arrived. The Bureau of Rites has opened its archives: exorcists, talismans, the long-forbidden rituals, and the services of the corpse-walkers, whose charges hop. The Foreign Office has made peace with Albion, which would rather watch.',
          'Go down through the Rift. Take the Tsardom’s capital in the Hollow Earth, and close the road under Manchuria for good.',
        ],
        newRules: ['The Arcana: research rituals and cast them, on the map and in battle.', 'Rifts to the Hollow Earth and the Aether: armies cross between the worlds.', 'Diplomacy: you begin at peace with Albion. The third rank of troops: the Fire-Dragon Battery and the Beiyang Ironclad.'],
        rules: { ...BASIC, navy: true, rails: true, spells: true, otherWorlds: true, diplomacy: true, maxTier: 3 },
        map: { seed: 19043, width: 42, height: 28, difficulty: 1 },
        players: [
          { race: 'dragon', name: 'Viceroy Li of the North', human: true, color: ROSE },
          { race: 'tsardom', name: 'Grand Duchess Irina', color: STEEL },
          { race: 'albion', name: 'Lord Protector', color: RED },
        ],
        setup: [
          { op: 'cities', player: 0, count: 2 }, { op: 'cities', player: 1, count: 3 }, { op: 'cities', player: 2, count: 2 },
          { op: 'buildings', player: 1, add: ['walls'], capitalOnly: true }, { op: 'peace', a: 0, b: 2 }, { op: 'gold', player: 0, amount: 200 },
        ],
        objectives: [{ kind: 'capital', player: 1, text: 'Take the Tsardom’s capital in the Hollow Earth' }],
        deadline: 95,
        victory: 'The Tsardom’s capital flies the dragon banner, and the road under Manchuria is closed with a seal from the Bureau of Rites and a great deal of concrete. The Grand Duchess goes home the long way.',
        defeat: 'The Polar Guards hold the road under the earth, and the Hall of Supreme Harmony has a draught.',
      },
      {
        id: 'mandate_of_heaven',
        title: 'The Mandate of Heaven',
        date: 'Spring 1907',
        year: 1907,
        paper: 'The Peking Gazette, Special Edition',
        headline: 'THE POWERS RACE FOR THE KEYSTONES: THE THRONE CONSULTS THE ORACLE BONES',
        briefing: [
          'Albion and the Electorate are racing to complete the Great Work, which the Royal Society says will mend the Rending and the Kriegsschule says will win it. Either way the world will be remade by whoever finishes first, and neither has thought to ask us.',
          'The Mandate of Heaven passes to those who keep order beneath it. The Azure Dragon has been seen over the Yellow River for the first time in a thousand years, and the Hall of Supreme Harmony has been swept to receive it.',
          'Hold twelve towns across the worlds, or seize the Arcanum Keystones and complete the Great Work yourself, and let the Powers learn what a long memory is for.',
        ],
        newRules: ['Everything: the Aether, Companions, the fourth rank of troops (the Azure Dragon) and the Great Work.'],
        rules: ALL_RULES,
        map: { seed: 19071, width: 46, height: 30, difficulty: 1 },
        players: [
          { race: 'dragon', name: 'Viceroy Li of the North', human: true, color: ROSE },
          { race: 'albion', name: 'Lord Protector', color: RED },
          { race: 'electorate', name: 'Elector Friedrich IX', color: GOLD },
          { race: 'tsardom', name: 'Grand Duchess Irina', color: STEEL },
        ],
        setup: [
          { op: 'cities', player: 0, count: 3 }, { op: 'cities', player: 1, count: 3 }, { op: 'cities', player: 2, count: 3 }, { op: 'cities', player: 3, count: 2 },
          { op: 'gold', player: 0, amount: 300 },
        ],
        objectives: [{ kind: 'cities', count: 12, text: 'Hold twelve towns in any world (or complete the Great Work)' }],
        deadline: 140,
        victory: 'The Azure Dragon coils above the Hall of Supreme Harmony, and the Powers send envoys with gifts, which the Bureau of Rites records as tribute. The Mandate of Heaven, it turns out, extends to other skies.',
        defeat: 'The Great Work is finished in a language we do not speak. The Throne issues an edict on the subject, and the world, for once, does not read it.',
      },
    ],
  },
];

export function campaignDef(id: string): CampaignDef | undefined {
  return CAMPAIGNS.find((c) => c.id === id);
}

/** Chapters of other campaigns that take place in the same year (where the stories cross). */
export function crossings(campaignId: string, year: number): { campaign: CampaignDef; chapter: ChapterDef }[] {
  const out: { campaign: CampaignDef; chapter: ChapterDef }[] = [];
  for (const c of CAMPAIGNS) {
    if (c.id === campaignId) continue;
    for (const ch of c.chapters) if (ch.year === year) out.push({ campaign: c, chapter: ch });
  }
  return out;
}
