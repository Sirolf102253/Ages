/**
 * A few lines of description for every province of an Empire map, as an
 * old gazetteer would give them: the lie of the land, its rivers, coast and
 * mountains, what it lives by, what stands there, and what people say.
 */
import type { TerrainId } from './terrain';
import { hash2 } from '../rng';

export interface LoreInput {
  seed: number;
  id: number;
  /** 0 the Surface, 1 the Hollow Earth, 2 the Aether. */
  plane: 0 | 1 | 2;
  /** A Rift here leads to this world. */
  rift?: 0 | 1 | 2;
  terrain: TerrainId;
  coastal: boolean;
  island: boolean;
  /** A great river running through the province. */
  river?: string;
  /** A great river along its border. */
  borderRiver?: string;
  /** A mountain range within it. */
  range?: string;
  lake: boolean;
  /** 0 in the far north … 1 in the far south. */
  lat: number;
  resource: string | null;
  site?: string;
  siteName?: string;
}

const LAND: Partial<Record<TerrainId, string[]>> = {
  grass: [
    'Green pasture and hedged lanes, where the cattle are fat and the parsons thin.',
    'Rolling meadowland of mills, market crosses and slow brown streams.',
    'A quiet shire of orchards and water-meadows, too pleasant to be entirely trusted.',
    'Dairy country of stone barns and village greens, with a cricket pitch behind every church.',
  ],
  plains: [
    'Open wheatland under a wide sky, the furrows running to the horizon.',
    'Flat country of granges and windmills, where a man can see the weather coming a day off.',
    'Plains of rye and sunflowers, crossed by telegraph wires and little else.',
    'A broad, dusty champaign that has been fought over since the Romans, and looks it.',
  ],
  forest: [
    'Old forest, dark and close, where the charcoal-burners keep to the roads.',
    'Endless pine and birch, logged at the edges and unknown at the heart.',
    'A forest of oak and beech, half royal chase and half something older.',
    'Deep woods of moss and silence, where the foresters carry rifles and rowan.',
  ],
  hills: [
    'Rolling downland of chalk and sheep-runs, with barrows on every skyline.',
    'Hill country of slate villages and fast streams, every valley its own chapel.',
    'Rugged uplands of heather and peat, where the mist comes down without warning.',
    'A country of terraced vineyards and hilltop towns, each with a grudge against the next.',
  ],
  mountain: [
    'High country of crags, glaciers and goat-tracks, held by whoever holds the passes.',
    'A tangle of peaks and gorges; the railway gave up here, and so did the Romans.',
    'Mountain fastness: monasteries on the cliffs and smugglers in the valleys.',
    'Grey peaks above dark pinewoods, where the snow lies until midsummer.',
  ],
  swamp: [
    'Fen and mere, reed-beds and causeways, and lights that are not lanterns.',
    'A drowned country of sluices and dykes, where every acre is argued from the water.',
    'Marshland of mist and ague, crossed only by those who know the paths.',
  ],
  desert: [
    'Dry scrub and red rock, hot by day and bitter by night.',
    'A sun-hammered country of salt pans and dry wadis, where the caravans still come.',
    'Stony hills and olive groves gone wild, under a white and merciless sky.',
  ],
  tundra: [
    'Cold moorland under a low sky: lichen, stone and the cry of curlews.',
    'Bleak northern heath, snowbound half the year and iron-hard the rest.',
    'A land of reindeer and birch scrub, where the sun barely sets in June and barely rises in December.',
  ],
  cavern: [
    'A vaulted hall of stone so vast that clouds form under its roof.',
    'Galleries of dripstone and black pools, lit by the dull red glow of the Smoky God.',
    'A cavern floor of grey sand and fallen columns, warm underfoot and silent overhead.',
  ],
  fungal: [
    'A forest of fungus taller than oaks, its caps glowing violet in the gloom.',
    'Spore-thick groves where the air tastes of mushrooms and the light comes from below.',
    'Gardens of the Vril-ya gone wild: puffballs like houses, and the hum of things that eat them.',
  ],
  crystal: [
    'Fields of vril crystal that sing faintly when the wind passes through the galleries.',
    'A grotto of blue crystal, every facet throwing back a stranger’s face.',
  ],
  magma: [
    'The hot deeps: rivers of molten rock under a roof of smoke.',
    'Black glass and red fire; the air shimmers, and the stone groans as it cools.',
  ],
  starglass: [
    'An island of meteoric glass adrift in the luminiferous aether, smooth as a frozen lake.',
    'A plain of black star-iron and glittering dust, drifting above the clouds of the world below.',
  ],
  aethergrove: [
    'Reefs of aether coral, pale and branching, where shoals of light-fish feed.',
    'Groves of luminous coral that bloom when the island turns toward the sun.',
  ],
  cloudmoor: [
    'A moor of solid nebula, soft as wool and treacherous as a bog.',
    'Mist-meadows where the ground is half cloud, and footprints fill with starlight.',
  ],
  shardspire: [
    'Cyclopean monoliths older than any race of men, carved with angles that hurt the eye.',
    'Black spires of meteoric stone, humming in a key the ear cannot hold.',
  ],
};

const RESOURCE: Record<string, string[]> = {
  coal: ['Colliery chimneys smoke over every valley.', 'The pits run deep here, and the miners’ chapels are full on Sundays.'],
  iron: ['Its ironworks glow all night, and the streams run rust-red.', 'Iron ore is dug from the hills and smelted in a hundred furnaces.'],
  horses: ['Its studs breed the finest cavalry remounts on the continent.', 'Horse fairs here draw buyers from every army in the world.'],
  aether: ['Aetherium seeps from the rocks, and the miners do not sleep well.', 'Strange blue crystal is quarried here, and the quarrymen glow faintly at night.'],
  silver: ['Silver from its mines has paid for more than one war.', 'Its silver mines are old, rich, and haunted, the miners say.'],
  lore: ['Its old university keeps libraries the Church would rather burn.', 'Scholars come from far off to read in its cathedral library.'],
};

const SITE: Record<string, string[]> = {
  ruins: ['%s lies in ruin here; the locals will not go near it after dark.', 'Something still lairs in %s, and the shepherds lose a sheep a week.'],
  shrine: ['Pilgrims come to %s, and some come back changed.', '%s draws the sick and the curious; the waters are said to heal.'],
  company: ['Hard men gather at %s, selling their swords to any flag.', '%s recruits for any cause that pays, and asks no questions.'],
  academy: ['%s trains the officers of half the continent.', 'At %s, young gentlemen learn fencing, mathematics and contempt.'],
};

const RUMOUR = [
  'The railway stops here, and nobody asks why.',
  'Locals speak of lights in the sky on moonless nights.',
  'A comet was seen here in ’82; the children born that year are strange.',
  'Its people are wary of strangers, and of each other.',
  'The roads are bad and the inns are worse.',
  'There is a saying here: never count the standing stones twice.',
  'The gentry hunt something on the moors that is not a fox.',
  'A good wine is made here, and a better brandy.',
  'Its regiments have a name for stubbornness.',
  'Half the young men have gone to the cities and the other half to the colonies.',
  'Bandits keep the high road, and worse things keep the woods.',
  'A tithe barn here is older than the kingdom it pays.',
  'The census-takers count one more child than the parish records, every time.',
  'Its folk songs all end in drowning.',
];

const DEEP_RUMOUR = [
  'The Vril-ya say the surface is a myth told to frighten children.',
  'Miners who come down here forget the sky within a month.',
  'There are footprints in the dust that do not belong to anything living.',
  'The saurians here have learned to fear rifles. Some of them.',
  'A Norwegian expedition passed this way in ’93, and never left.',
];
const SKY_RUMOUR = [
  'The island drifts a little every year; the charts are never right.',
  'Sailors of the aether swear the stars here are closer than they should be.',
  'On clear nights the world below can be seen, turning slowly.',
  'The monoliths were here before the Rending. So were the things that carved them.',
  'Aeronauts leave offerings at the cliff edge, and do not say to whom.',
];

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** A gazetteer entry for a province. */
export function provinceLore(i: LoreInput): string {
  const r = (k: number, n: number) => Math.floor(hash2(i.id, k, i.seed) * n);
  const pickOf = (arr: string[], k: number) => arr[r(k, arr.length)];
  const out: string[] = [];
  out.push(pickOf(LAND[i.terrain] ?? LAND.grass!, 1));
  if (i.borderRiver) out.push(pickOf([`${cap(i.borderRiver)} marks its border.`, `Its border runs along the banks of ${i.borderRiver}.`, `${cap(i.borderRiver)} divides it from its neighbours, and the bridges are guarded.`], 2));
  else if (i.river) out.push(pickOf([`${cap(i.river)} winds through it on the way to the sea.`, `Barges ply ${i.river}, which runs through its heart.`, `Its towns crowd the banks of ${i.river}.`], 2));
  if (i.range) out.push(pickOf([`The slopes of ${i.range} rise above it.`, `It lies in the shadow of ${i.range}.`, `Passes lead from here into ${i.range}.`], 3));
  if (i.plane === 1) {
    if (i.island) out.push('A sealed cavern, reached only by a long and narrow passage.');
    else if (i.coastal) out.push(pickOf(['Its halls end in sheer walls of living rock.', 'Its galleries narrow into crawlways that nobody maps twice.'], 4));
    if (i.lake) out.push(pickOf(['A lightless lake fills its lowest hall; something in it is very large.', 'An underground sea laps at its shore, warm and faintly luminous.'], 5));
  } else if (i.plane === 2) {
    if (i.island) out.push('A lonely island, reached only along the aether-currents.');
    else if (i.coastal) out.push(pickOf(['Its cliffs drop away into the open aether.', 'From its edge one can look down through the clouds at the world.'], 4));
    if (i.lake) out.push('A pool of liquid starlight lies at its heart.');
  } else {
    if (i.island) out.push(pickOf(['An island, reached only by the packet boat.', 'Islanders, and proud of it; the mainland is a rumour.'], 4));
    else if (i.coastal) out.push(pickOf(['Fishing ports and smugglers’ coves line its shore.', 'Its harbour looks out on grey water and the ships of every nation.', 'A lighthouse marks its headland; wreckers are said to move it.'], 4));
    if (i.lake) out.push(pickOf(['A long lake lies at its heart, said to be bottomless.', 'A still, black lake lies among its fields; nobody swims in it.'], 5));
    if (i.lat < 0.18 && i.terrain !== 'tundra') out.push('The winters are long and the summers short.');
    if (i.lat > 0.85 && i.terrain !== 'desert') out.push('The summers are fierce, and the river beds run dry by August.');
  }
  if (i.rift === 0) out.push(i.plane === 1 ? 'A Rift here opens onto the world above.' : 'A Rift here opens onto the Surface, far below.');
  if (i.rift === 1) out.push('A Rift here leads down into the Hollow Earth.');
  if (i.rift === 2) out.push(i.plane === 0 ? 'A Rift here opens onto the Aether, and the sky through it is the wrong colour.' : 'A Rift here opens upward onto the Aether.');
  if (i.resource && RESOURCE[i.resource]) out.push(pickOf(RESOURCE[i.resource], 6));
  if (i.site && i.siteName && SITE[i.site]) out.push(cap(pickOf(SITE[i.site], 7).replace('%s', i.siteName)));
  if (r(8, 10) < 6) out.push(pickOf(i.plane === 1 ? DEEP_RUMOUR : i.plane === 2 ? SKY_RUMOUR : RUMOUR, 9));
  return out.join(' ');
}
