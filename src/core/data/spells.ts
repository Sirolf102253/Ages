/** The Arcana: seven schools of ritual magic. (The code calls a school a "thread".) */
export type Thread = 'alchemy' | 'mesmerism' | 'geomancy' | 'galvanism' | 'druidry' | 'necromancy' | 'aetherics';
export const THREADS: readonly Thread[] = ['alchemy', 'mesmerism', 'geomancy', 'galvanism', 'druidry', 'necromancy', 'aetherics'];
/** Schools that cost picks at game start. */
export const PICK_THREADS: readonly Thread[] = ['alchemy', 'mesmerism', 'geomancy', 'galvanism', 'druidry', 'necromancy'];
/** The universal school, open to every Luminary. */
export const UNIVERSAL_THREAD: Thread = 'aetherics';
export const THREAD_POINTS = 5;
export const THREAD_MAX = 3;

export const THREAD_INFO: Record<Thread, { name: string; adjective: string; color: number; desc: string }> = {
  alchemy: { name: 'Alchemy', adjective: 'Alchemical', color: 0xff7a2a, desc: 'Greek fire, tinctures and salamanders: destruction.' },
  mesmerism: { name: 'Mesmerism', adjective: 'Mesmeric', color: 0x5ab0e0, desc: 'Animal magnetism and the paralysing gaze: healing and control.' },
  geomancy: { name: 'Geomancy', adjective: 'Telluric', color: 0xc09060, desc: 'Ley lines and clay golems: protection and endurance.' },
  galvanism: { name: 'Galvanism', adjective: 'Galvanic', color: 0xa8d8ff, desc: 'Tesla arcs and storm engines: speed and lightning.' },
  druidry: { name: 'Druidry', adjective: 'Druidic', color: 0x7ad06a, desc: 'The old ways of grove and stone: growth and blessing.' },
  necromancy: { name: 'Necromancy', adjective: 'Necrotic', color: 0x9a6ad0, desc: 'Reanimation and the curse of the tomb: draining and undeath.' },
  aetherics: { name: 'Aetherics', adjective: 'Aetheric', color: 0x4affc8, desc: 'The science of the Rending: rifts, scrying and the outer dark. Open to all Luminaries.' },
};

export type Element = 'fire' | 'frost' | 'lightning' | 'arcane' | 'death' | 'earth' | 'mind';

export type CombatEffect =
  | { type: 'damage'; strikes: number; attack: number; element: Element; lifesteal?: boolean; chain?: number; slow?: boolean; groundOnly?: boolean; all?: boolean }
  | { type: 'heal'; amount: number; all?: boolean }
  | { type: 'buff'; attack?: number; defense?: number; speed?: number; resistance?: number; all?: boolean }
  | { type: 'debuff'; attack?: number; defense?: number; speed?: number; all?: boolean };

export type StrategicEffect =
  | { type: 'healArmy'; amount: number }
  | { type: 'summon'; unit: string; count: number }
  | { type: 'threadwalk' }
  | { type: 'reveal'; radius: number }
  | { type: 'bounty'; growth: number }
  | { type: 'greatwork' };

export interface SpellDef {
  id: string;
  name: string;
  thread: Thread;
  tier: 1 | 2 | 3 | 4;
  research: number;
  mana: number;
  kind: 'combat' | 'strategic';
  /** Combat targeting. */
  target?: 'enemy' | 'ally' | 'allEnemies' | 'allAllies';
  combat?: CombatEffect;
  /** Strategic targeting. */
  strategic?: StrategicEffect;
  stTarget?: 'ownArmy' | 'tile' | 'ownCity' | 'none';
  desc: string;
}

const S = (d: SpellDef) => d;

export const SPELLS: Record<string, SpellDef> = {};
function add(...d: SpellDef[]) {
  for (const s of d) SPELLS[s.id] = s;
}

/** Every Luminary starts knowing this. */
export const STARTING_SPELL = 'aether_bolt';

add(
  // Aetherics (universal)
  S({ id: 'aether_bolt', name: 'Aetheric Bolt', thread: 'aetherics', tier: 1, research: 0, mana: 8, kind: 'combat', target: 'enemy', combat: { type: 'damage', strikes: 6, attack: 6, element: 'arcane' }, desc: 'A lance of raw aether: 6 strikes against resistance.' }),
  S({ id: 'restorative_aether', name: 'Restorative Aether', thread: 'aetherics', tier: 1, research: 35, mana: 14, kind: 'strategic', stTarget: 'ownArmy', strategic: { type: 'healArmy', amount: 8 }, desc: 'Bathes a stack in luminiferous light, healing every unit 8 HP.' }),
  S({ id: 'scrying_glass', name: 'Scrying Glass', thread: 'aetherics', tier: 1, research: 35, mana: 12, kind: 'strategic', stTarget: 'tile', strategic: { type: 'reveal', radius: 5 }, desc: 'Reveals every hex within 5 of the target until next turn.' }),
  S({ id: 'transposition', name: 'Transposition', thread: 'aetherics', tier: 2, research: 110, mana: 35, kind: 'strategic', stTarget: 'ownArmy', strategic: { type: 'threadwalk' }, desc: 'Shifts a stack to the same hex in another world, no Rift required.' }),
  S({ id: 'whispers_beyond', name: 'Whispers from Beyond', thread: 'aetherics', tier: 2, research: 100, mana: 22, kind: 'combat', target: 'allEnemies', combat: { type: 'debuff', attack: -1, defense: -1, all: true }, desc: 'Every enemy hears something from the outer dark: −1 attack and defence for the battle.' }),
  S({ id: 'great_work', name: 'The Great Work', thread: 'aetherics', tier: 4, research: 400, mana: 60, kind: 'strategic', stTarget: 'none', strategic: { type: 'greatwork' }, desc: 'Begin the Magnum Opus. Needs an Arcanum Keystone. Each turn it drinks your casting skill; when complete, you win. More Keystones make it faster.' }),
  S({ id: 'summon_nightgaunt', name: 'Summon Night-Gaunt', thread: 'aetherics', tier: 2, research: 130, mana: 40, kind: 'strategic', stTarget: 'ownCity', strategic: { type: 'summon', unit: 'sum_nightgaunt', count: 1 }, desc: 'Calls a faceless flyer down from the outer dark at one of your cities.' }),
  // Alchemy
  S({ id: 'greek_fire', name: 'Greek Fire', thread: 'alchemy', tier: 1, research: 30, mana: 10, kind: 'combat', target: 'enemy', combat: { type: 'damage', strikes: 8, attack: 7, element: 'fire' }, desc: 'A flask of inextinguishable fire: 8 strikes against one enemy.' }),
  S({ id: 'berserker_tincture', name: 'Berserker Tincture', thread: 'alchemy', tier: 2, research: 70, mana: 14, kind: 'combat', target: 'ally', combat: { type: 'buff', attack: 3 }, desc: 'An ally gains +3 attack for the battle.' }),
  S({ id: 'summon_salamander', name: 'Summon Salamander', thread: 'alchemy', tier: 2, research: 90, mana: 40, kind: 'strategic', stTarget: 'ownCity', strategic: { type: 'summon', unit: 'sum_salamander', count: 1 }, desc: 'Releases a fire-elemental from the crucible at one of your cities.' }),
  S({ id: 'incendiary_rain', name: 'Incendiary Rain', thread: 'alchemy', tier: 3, research: 170, mana: 40, kind: 'combat', target: 'allEnemies', combat: { type: 'damage', strikes: 4, attack: 6, element: 'fire', all: true }, desc: 'Burning phosphorus falls on every enemy: 4 strikes each.' }),
  // Mesmerism
  S({ id: 'paralysing_gaze', name: 'Paralysing Gaze', thread: 'mesmerism', tier: 1, research: 30, mana: 10, kind: 'combat', target: 'enemy', combat: { type: 'damage', strikes: 6, attack: 6, element: 'mind', slow: true }, desc: '6 strikes against the mind and −1 speed.' }),
  S({ id: 'magnetic_cure', name: 'Magnetic Cure', thread: 'mesmerism', tier: 2, research: 80, mana: 22, kind: 'combat', target: 'allAllies', combat: { type: 'heal', amount: 5, all: true }, desc: 'Animal magnetism heals every ally 5 HP.' }),
  S({ id: 'summon_somnambulist', name: 'Summon Somnambulist', thread: 'mesmerism', tier: 2, research: 90, mana: 36, kind: 'strategic', stTarget: 'ownCity', strategic: { type: 'summon', unit: 'sum_somnambulist', count: 1 }, desc: 'A sleepwalker under your command appears at one of your cities.' }),
  // Geomancy
  S({ id: 'ley_ward', name: 'Ley Ward', thread: 'geomancy', tier: 1, research: 30, mana: 10, kind: 'combat', target: 'ally', combat: { type: 'buff', defense: 3 }, desc: 'An ally gains +3 defence for the battle.' }),
  S({ id: 'summon_golem', name: 'Raise Clay Golem', thread: 'geomancy', tier: 3, research: 150, mana: 55, kind: 'strategic', stTarget: 'ownCity', strategic: { type: 'summon', unit: 'sum_golem', count: 1 }, desc: 'Raises a clay golem at one of your cities.' }),
  S({ id: 'telluric_upheaval', name: 'Telluric Upheaval', thread: 'geomancy', tier: 3, research: 160, mana: 36, kind: 'combat', target: 'allEnemies', combat: { type: 'damage', strikes: 4, attack: 7, element: 'earth', all: true, groundOnly: true }, desc: 'The ground heaves: 4 strikes on every grounded enemy.' }),
  // Galvanism
  S({ id: 'galvanic_surge', name: 'Galvanic Surge', thread: 'galvanism', tier: 1, research: 30, mana: 8, kind: 'combat', target: 'ally', combat: { type: 'buff', speed: 2 }, desc: 'An ally gains +2 speed for the battle.' }),
  S({ id: 'tesla_arc', name: 'Tesla Arc', thread: 'galvanism', tier: 2, research: 90, mana: 24, kind: 'combat', target: 'enemy', combat: { type: 'damage', strikes: 6, attack: 7, element: 'lightning', chain: 3 }, desc: '6 lightning strikes that arc to up to 2 more enemies.' }),
  S({ id: 'summon_balllightning', name: 'Summon Ball Lightning', thread: 'galvanism', tier: 2, research: 90, mana: 34, kind: 'strategic', stTarget: 'ownCity', strategic: { type: 'summon', unit: 'sum_balllightning', count: 1 }, desc: 'A crackling sphere of galvanic fire answers your coil at one of your cities.' }),
  // Druidry
  S({ id: 'laying_on_hands', name: 'Laying on of Hands', thread: 'druidry', tier: 1, research: 30, mana: 8, kind: 'combat', target: 'ally', combat: { type: 'heal', amount: 9 }, desc: 'Heals an ally 9 HP.' }),
  S({ id: 'oak_blessing', name: 'Oak-Blessing', thread: 'druidry', tier: 2, research: 70, mana: 16, kind: 'combat', target: 'ally', combat: { type: 'buff', attack: 2, defense: 2, resistance: 2 }, desc: '+2 attack, defence and resistance for the battle.' }),
  S({ id: 'summon_stag', name: 'Call Herne’s Stag', thread: 'druidry', tier: 2, research: 90, mana: 34, kind: 'strategic', stTarget: 'ownCity', strategic: { type: 'summon', unit: 'sum_stag', count: 1 }, desc: 'The white hart comes to one of your cities.' }),
  S({ id: 'bountiful_harvest', name: 'Bountiful Harvest', thread: 'druidry', tier: 2, research: 80, mana: 30, kind: 'strategic', stTarget: 'ownCity', strategic: { type: 'bounty', growth: 1 }, desc: 'A city instantly gains 1k population.' }),
  // Necromancy
  S({ id: 'siphon_vitality', name: 'Siphon Vitality', thread: 'necromancy', tier: 1, research: 32, mana: 11, kind: 'combat', target: 'enemy', combat: { type: 'damage', strikes: 6, attack: 6, element: 'death', lifesteal: true }, desc: '6 death strikes; your Luminary heals what is drained.' }),
  S({ id: 'curse_of_the_tomb', name: 'Curse of the Tomb', thread: 'necromancy', tier: 2, research: 70, mana: 14, kind: 'combat', target: 'enemy', combat: { type: 'debuff', attack: -2, defense: -2 }, desc: 'An enemy suffers −2 attack and −2 defence for the battle.' }),
  S({ id: 'reanimation', name: 'Reanimation', thread: 'necromancy', tier: 2, research: 100, mana: 38, kind: 'strategic', stTarget: 'ownCity', strategic: { type: 'summon', unit: 'sum_reanimated', count: 2 }, desc: 'Two squads of galvanised dead rise at one of your cities.' }),
);

export function spellDef(id: string): SpellDef {
  const s = SPELLS[id];
  if (!s) throw new Error(`Unknown spell ${id}`);
  return s;
}

/** School points needed to research a ritual of a given tier. */
export function threadRequirement(tier: number): number {
  return Math.max(0, tier - 1);
}
