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
  map: { seed: number; width: number; height: number; difficulty: 0 | 1 | 2 };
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

const BLUE = 0x4a72a8;
const RED = 0xa83a2a;
const GOLD = 0xb89430;
const GREEN = 0x4a8a52;
const VIOLET = 0x84509a;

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
          { race: 'albion', name: 'Lord Protector', human: true, color: BLUE },
          { race: 'electorate', name: 'Margrave von Ketteler', color: RED },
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
          { race: 'albion', name: 'Lord Protector', human: true, color: BLUE },
          { race: 'electorate', name: 'Margrave von Ketteler', color: RED },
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
          { race: 'albion', name: 'Lord Protector', human: true, color: BLUE },
          { race: 'electorate', name: 'Margrave von Ketteler', color: RED },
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
          { race: 'albion', name: 'Lord Protector', human: true, color: BLUE },
          { race: 'electorate', name: 'Margrave von Ketteler', color: RED },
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
          { race: 'albion', name: 'Lord Protector', human: true, color: BLUE },
          { race: 'electorate', name: 'Elector Friedrich IX', color: RED },
          { race: 'tsardom', name: 'Grand Duchess Irina', color: GOLD },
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
        date: '1907',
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
          { race: 'albion', name: 'Lord Protector', human: true, color: BLUE },
          { race: 'electorate', name: 'Elector Friedrich IX', color: RED },
          { race: 'tsardom', name: 'Grand Duchess Irina', color: GOLD },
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
          { race: 'albion', name: 'Lord Protector', color: BLUE },
          { race: 'electorate', name: 'Margrave von Ketteler', human: true, color: RED },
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
          { race: 'albion', name: 'Lord Protector', color: BLUE },
          { race: 'electorate', name: 'Margrave von Ketteler', human: true, color: RED },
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
          { race: 'albion', name: 'Lord Protector', color: BLUE },
          { race: 'electorate', name: 'Margrave von Ketteler', human: true, color: RED },
        ],
        setup: [{ op: 'cities', player: 1, count: 2 }, { op: 'cities', player: 0, count: 3 }, { op: 'buildings', player: 0, add: ['walls'], capitalOnly: true }, { op: 'gold', player: 1, amount: 250 }],
        objectives: [{ kind: 'capital', player: 0, text: 'Take Albion’s capital' }],
        deadline: 80,
        victory: 'The Union flag comes down. The age of Albion is over.',
        defeat: 'The Royal Navy still rules the waves.',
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
