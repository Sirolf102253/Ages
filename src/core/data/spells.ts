export type Thread = 'ember' | 'tide' | 'stone' | 'gale' | 'bloom' | 'dusk' | 'weave';
export const THREADS: readonly Thread[] = ['ember', 'tide', 'stone', 'gale', 'bloom', 'dusk', 'weave'];
/** Threads that cost picks at game start. */
export const PICK_THREADS: readonly Thread[] = ['ember', 'tide', 'stone', 'gale', 'bloom', 'dusk'];
export const THREAD_POINTS = 5;
export const THREAD_MAX = 3;

export const THREAD_INFO: Record<Thread, { name: string; color: number; desc: string }> = {
  ember: { name: 'Ember', color: 0xff6a2a, desc: 'Fire: destruction and aggression.' },
  tide: { name: 'Tide', color: 0x3ab0e0, desc: 'Water and ice: healing and control.' },
  stone: { name: 'Stone', color: 0xb08a5a, desc: 'Earth: protection and endurance.' },
  gale: { name: 'Gale', color: 0xd0e8ff, desc: 'Air: speed and lightning.' },
  bloom: { name: 'Bloom', color: 0x8ae06a, desc: 'Life: growth and blessing.' },
  dusk: { name: 'Dusk', color: 0x9a6ad0, desc: 'Death: draining, curses and undeath.' },
  weave: { name: 'Weave', color: 0xe0c8ff, desc: 'Planar magic: threadwalking, sight and unravelling. Open to all Ascendants.' },
};

export type Element = 'fire' | 'frost' | 'lightning' | 'arcane' | 'death' | 'earth';

export type CombatEffect =
  | { type: 'damage'; strikes: number; attack: number; element: Element; lifesteal?: boolean; chain?: number; slow?: boolean; groundOnly?: boolean; all?: boolean }
  | { type: 'heal'; amount: number; all?: boolean }
  | { type: 'buff'; attack?: number; defense?: number; speed?: number; resistance?: number; all?: boolean }
  | { type: 'debuff'; attack?: number; defense?: number; speed?: number };

export type StrategicEffect =
  | { type: 'healArmy'; amount: number }
  | { type: 'summon'; unit: string; count: number }
  | { type: 'threadwalk' }
  | { type: 'reveal'; radius: number }
  | { type: 'bounty'; growth: number };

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
  stTarget?: 'ownArmy' | 'tile' | 'ownCity';
  desc: string;
}

const S = (d: SpellDef) => d;

export const SPELLS: Record<string, SpellDef> = {};
function add(...d: SpellDef[]) {
  for (const s of d) SPELLS[s.id] = s;
}

add(
  // Weave
  S({ id: 'arcane_bolt', name: 'Arcane Bolt', thread: 'weave', tier: 1, research: 0, mana: 8, kind: 'combat', target: 'enemy', combat: { type: 'damage', strikes: 6, attack: 6, element: 'arcane' }, desc: 'A lance of raw thread: 6 strikes vs resistance.' }),
  S({ id: 'mending_thread', name: 'Mending Thread', thread: 'weave', tier: 1, research: 35, mana: 14, kind: 'strategic', stTarget: 'ownArmy', strategic: { type: 'healArmy', amount: 8 }, desc: 'Heals every unit in an army by 8 HP.' }),
  S({ id: 'farsight', name: 'Farsight', thread: 'weave', tier: 1, research: 35, mana: 12, kind: 'strategic', stTarget: 'tile', strategic: { type: 'reveal', radius: 5 }, desc: 'Reveals all hexes within 5 of the target until next turn.' }),
  S({ id: 'threadwalk', name: 'Threadwalk', thread: 'weave', tier: 2, research: 110, mana: 35, kind: 'strategic', stTarget: 'ownArmy', strategic: { type: 'threadwalk' }, desc: 'Pulls an army through the Loom to the same hex on another plane.' }),
  // Ember
  S({ id: 'cinder_bolt', name: 'Cinder Bolt', thread: 'ember', tier: 1, research: 30, mana: 10, kind: 'combat', target: 'enemy', combat: { type: 'damage', strikes: 8, attack: 7, element: 'fire' }, desc: '8 fire strikes against one enemy.' }),
  S({ id: 'flame_blades', name: 'Flame Blades', thread: 'ember', tier: 2, research: 70, mana: 14, kind: 'combat', target: 'ally', combat: { type: 'buff', attack: 3 }, desc: 'An ally gains +3 attack for the battle.' }),
  S({ id: 'summon_salamander', name: 'Summon Salamander', thread: 'ember', tier: 2, research: 90, mana: 40, kind: 'strategic', stTarget: 'ownCity', strategic: { type: 'summon', unit: 'sum_salamander', count: 1 }, desc: 'Conjures a Salamander at one of your cities.' }),
  S({ id: 'firestorm', name: 'Firestorm', thread: 'ember', tier: 3, research: 170, mana: 40, kind: 'combat', target: 'allEnemies', combat: { type: 'damage', strikes: 4, attack: 6, element: 'fire', all: true }, desc: 'Rains fire on every enemy: 4 strikes each.' }),
  // Tide
  S({ id: 'frost_lance', name: 'Frost Lance', thread: 'tide', tier: 1, research: 30, mana: 10, kind: 'combat', target: 'enemy', combat: { type: 'damage', strikes: 6, attack: 6, element: 'frost', slow: true }, desc: '6 frost strikes and −1 speed.' }),
  S({ id: 'healing_rain', name: 'Healing Rain', thread: 'tide', tier: 2, research: 80, mana: 22, kind: 'combat', target: 'allAllies', combat: { type: 'heal', amount: 5, all: true }, desc: 'Heals every ally by 5 HP.' }),
  S({ id: 'summon_frostwolf', name: 'Summon Rime Wolf', thread: 'tide', tier: 2, research: 90, mana: 36, kind: 'strategic', stTarget: 'ownCity', strategic: { type: 'summon', unit: 'sum_frostwolf', count: 1 }, desc: 'Conjures a Rime Wolf at one of your cities.' }),
  // Stone
  S({ id: 'stoneskin', name: 'Stoneskin', thread: 'stone', tier: 1, research: 30, mana: 10, kind: 'combat', target: 'ally', combat: { type: 'buff', defense: 3 }, desc: 'An ally gains +3 defence for the battle.' }),
  S({ id: 'summon_golem', name: 'Summon Earthen Golem', thread: 'stone', tier: 3, research: 150, mana: 55, kind: 'strategic', stTarget: 'ownCity', strategic: { type: 'summon', unit: 'sum_golem', count: 1 }, desc: 'Raises an Earthen Golem at one of your cities.' }),
  S({ id: 'tremor', name: 'Tremor', thread: 'stone', tier: 3, research: 160, mana: 36, kind: 'combat', target: 'allEnemies', combat: { type: 'damage', strikes: 4, attack: 7, element: 'earth', all: true, groundOnly: true }, desc: 'Shakes the field: 4 strikes on every grounded enemy.' }),
  // Gale
  S({ id: 'haste', name: 'Haste', thread: 'gale', tier: 1, research: 30, mana: 8, kind: 'combat', target: 'ally', combat: { type: 'buff', speed: 2 }, desc: 'An ally gains +2 speed for the battle.' }),
  S({ id: 'chain_lightning', name: 'Chain Lightning', thread: 'gale', tier: 2, research: 90, mana: 24, kind: 'combat', target: 'enemy', combat: { type: 'damage', strikes: 6, attack: 7, element: 'lightning', chain: 3 }, desc: '6 lightning strikes that arc to up to 2 more enemies.' }),
  S({ id: 'summon_stormhawk', name: 'Summon Storm Hawk', thread: 'gale', tier: 2, research: 90, mana: 34, kind: 'strategic', stTarget: 'ownCity', strategic: { type: 'summon', unit: 'sum_stormhawk', count: 1 }, desc: 'Calls down a Storm Hawk at one of your cities.' }),
  // Bloom
  S({ id: 'rejuvenate', name: 'Rejuvenate', thread: 'bloom', tier: 1, research: 30, mana: 8, kind: 'combat', target: 'ally', combat: { type: 'heal', amount: 9 }, desc: 'Heals an ally by 9 HP.' }),
  S({ id: 'bless', name: 'Bless', thread: 'bloom', tier: 2, research: 70, mana: 16, kind: 'combat', target: 'ally', combat: { type: 'buff', attack: 2, defense: 2, resistance: 2 }, desc: '+2 attack, defence and resistance for the battle.' }),
  S({ id: 'summon_hart', name: 'Summon Gladehart', thread: 'bloom', tier: 2, research: 90, mana: 34, kind: 'strategic', stTarget: 'ownCity', strategic: { type: 'summon', unit: 'sum_hart', count: 1 }, desc: 'A radiant stag answers your call at one of your cities.' }),
  S({ id: 'fertile_bounty', name: 'Fertile Bounty', thread: 'bloom', tier: 2, research: 80, mana: 30, kind: 'strategic', stTarget: 'ownCity', strategic: { type: 'bounty', growth: 1 }, desc: 'A city instantly gains 1k population.' }),
  // Dusk
  S({ id: 'drain_life', name: 'Drain Life', thread: 'dusk', tier: 1, research: 32, mana: 11, kind: 'combat', target: 'enemy', combat: { type: 'damage', strikes: 6, attack: 6, element: 'death', lifesteal: true }, desc: '6 death strikes; the caster heals what it drains.' }),
  S({ id: 'wither', name: 'Wither', thread: 'dusk', tier: 2, research: 70, mana: 14, kind: 'combat', target: 'enemy', combat: { type: 'debuff', attack: -2, defense: -2 }, desc: 'An enemy suffers −2 attack and −2 defence for the battle.' }),
  S({ id: 'raise_fallen', name: 'Raise the Fallen', thread: 'dusk', tier: 2, research: 100, mana: 38, kind: 'strategic', stTarget: 'ownCity', strategic: { type: 'summon', unit: 'sum_skeleton', count: 2 }, desc: 'Two Risen Warriors claw up at one of your cities.' }),
);

export function spellDef(id: string): SpellDef {
  const s = SPELLS[id];
  if (!s) throw new Error(`Unknown spell ${id}`);
  return s;
}

/** Thread points needed to research a spell of a given tier. */
export function threadRequirement(tier: number): number {
  return Math.max(0, tier - 1);
}
