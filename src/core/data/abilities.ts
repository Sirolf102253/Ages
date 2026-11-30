/**
 * Battle abilities beyond the passive traits in units.ts: status effects
 * that linger for a few rounds, and activated abilities with cooldowns.
 * Which unit has which activated ability follows from what it is (its
 * archetype, weapon and traits), so every unit, old or new, gets a sensible
 * set without listing them by hand.
 */
import type { UnitDef } from './units';

export type StatusId = 'burning' | 'poisoned' | 'stunned' | 'suppressed' | 'shaken' | 'inspired' | 'entangled' | 'holed' | 'screened' | 'lit';

export interface StatusInfo {
  name: string;
  /** Short badge text shown over the unit. */
  badge: string;
  color: string;
  good: boolean;
  desc: string;
}

export const STATUS_INFO: Record<StatusId, StatusInfo> = {
  burning: { name: 'Burning', badge: 'Bu', color: '#e8752a', good: false, desc: 'Takes 2 damage at the start of each of its turns.' },
  poisoned: { name: 'Poisoned', badge: 'Po', color: '#7fb04a', good: false, desc: 'Takes 1 damage at the start of each of its turns and cannot regenerate or be healed.' },
  stunned: { name: 'Stunned', badge: 'St', color: '#e8d24a', good: false, desc: 'Loses its next turn.' },
  suppressed: { name: 'Suppressed', badge: 'Su', color: '#9a9a9a', good: false, desc: 'Pinned down by fire: −2 attack and −1 speed.' },
  shaken: { name: 'Shaken', badge: 'Sh', color: '#a87ad8', good: false, desc: 'Nerves broken: −1 attack and −1 defence.' },
  inspired: { name: 'Inspired', badge: 'In', color: '#e8c25a', good: true, desc: 'Rallied by a leader: +2 attack, and immune to being shaken.' },
  entangled: { name: 'Entangled', badge: 'En', color: '#d8d8c8', good: false, desc: 'Caught fast: cannot move this turn.' },
  holed: { name: 'Holed', badge: 'Ho', color: '#4a8ad8', good: false, desc: 'Holed below the waterline: takes 2 damage at the start of each of its turns and −1 speed.' },
  screened: { name: 'Screened', badge: 'Sc', color: '#b8b8b0', good: true, desc: 'Behind a smoke screen: shots against it are at −3 attack.' },
  lit: { name: 'Lit', badge: 'Li', color: '#ffe89a', good: true, desc: 'In the searchlights: no penalty for darkness, and enemies cannot hide in fog.' },
};

/** Attack / defence / speed modifiers from a unit's statuses. */
export function statusMods(status: Partial<Record<StatusId, number>>): { attack: number; defense: number; speed: number } {
  let attack = 0;
  let defense = 0;
  let speed = 0;
  if (status.suppressed) {
    attack -= 2;
    speed -= 1;
  }
  if (status.shaken) {
    attack -= 1;
    defense -= 1;
  }
  if (status.inspired) attack += 2;
  if (status.holed) speed -= 1;
  return { attack, defense, speed };
}

export type ActiveId = 'volley' | 'snipe' | 'suppress' | 'barrage' | 'bayonet' | 'overrun' | 'rally' | 'terror' | 'web' | 'firebreath' | 'broadside' | 'torpedo' | 'ram' | 'smoke' | 'searchlight';

export type ActiveTarget = 'enemy' | 'self';

export interface ActiveInfo {
  name: string;
  desc: string;
  cooldown: number;
  target: ActiveTarget;
  /** Melee abilities need an adjacent target (moving there first if need be); ranged ones a target in range. */
  reach: 'melee' | 'ranged' | 'self';
  /** Hotkey in battle. */
  key: string;
}

export const ACTIVE_INFO: Record<ActiveId, ActiveInfo> = {
  volley: { name: 'Volley Fire', desc: 'Every rifle at once: a shot with 50% more strikes at −1 attack.', cooldown: 3, target: 'enemy', reach: 'ranged', key: 'q' },
  snipe: { name: 'Aimed Shot', desc: 'A single careful shot at +3 attack that ignores cover and elusiveness.', cooldown: 3, target: 'enemy', reach: 'ranged', key: 'q' },
  suppress: { name: 'Suppressing Fire', desc: 'Hoses the target and every enemy next to it: all are Suppressed for 2 turns.', cooldown: 3, target: 'enemy', reach: 'ranged', key: 'q' },
  barrage: { name: 'Barrage', desc: 'Shells the target and the hexes around it (half strikes on the neighbours, walls included). Leaves survivors Shaken.', cooldown: 3, target: 'enemy', reach: 'ranged', key: 'q' },
  bayonet: { name: 'Bayonet Charge', desc: 'A melee attack at +2 attack; the target is Shaken if hit.', cooldown: 3, target: 'enemy', reach: 'melee', key: 'w' },
  overrun: { name: 'Overrun', desc: 'A crushing melee attack at +3 attack; 3 or more hits leave the target Stunned.', cooldown: 3, target: 'enemy', reach: 'melee', key: 'w' },
  rally: { name: 'Rally', desc: 'Allies within 2 hexes shake off Suppressed and Shaken and are Inspired for 2 turns.', cooldown: 4, target: 'self', reach: 'self', key: 'r' },
  terror: { name: 'Dreadful Visage', desc: 'Every enemy within 2 hexes is Shaken for 2 turns (unless Inspired).', cooldown: 4, target: 'self', reach: 'self', key: 'r' },
  web: { name: 'Web', desc: 'Snares a target within 3 hexes: Entangled for 1 turn and Poisoned for 2.', cooldown: 3, target: 'enemy', reach: 'ranged', key: 'q' },
  firebreath: { name: 'Breath of Fire', desc: 'Fire on a target within 2 hexes and those beside it: 5 strikes at 6 attack, setting them Burning.', cooldown: 3, target: 'enemy', reach: 'ranged', key: 'q' },
  broadside: { name: 'Full Broadside', desc: 'Every gun that bears, at once: 80% more strikes at −1 attack. Survivors are Shaken.', cooldown: 3, target: 'enemy', reach: 'ranged', key: 'q' },
  torpedo: { name: 'Torpedo', desc: 'A running shot at a ship within 3 hexes: 6 strikes at 8 attack below the armour belt (fog, smoke and shoals no help). A hit leaves it Holed.', cooldown: 4, target: 'enemy', reach: 'ranged', key: 'e' },
  ram: { name: 'Ram', desc: 'Steam into an adjacent ship (or seize it, for a beast of the deep): a melee attack at +3; a hit leaves it Holed. An ironclad rammer takes 2 damage.', cooldown: 3, target: 'enemy', reach: 'melee', key: 'w' },
  smoke: { name: 'Smoke Screen', desc: 'This ship and every ally within 1 hex are Screened for 2 turns: shots against them at −3.', cooldown: 4, target: 'self', reach: 'self', key: 'r' },
  searchlight: { name: 'Searchlights', desc: 'Allies within 3 hexes are Lit for 2 turns (no penalty for darkness); enemies within 3 lose their smoke screens.', cooldown: 3, target: 'self', reach: 'self', key: 't' },
};

const BIG = new Set(['golem', 'giant', 'sauropod', 'theropod', 'landship', 'shoggoth', 'starspawn', 'drake']);

/** The activated abilities a unit of this kind has. */
export function unitActives(d: UnitDef): ActiveId[] {
  const out: ActiveId[] = [];
  const arch = d.model.arch;
  const r = d.ranged;
  if (d.abilities.includes('settler')) return out;
  if (d.abilities.includes('naval')) {
    // Ships: broadsides and torpedoes, the ram, smoke and searchlights.
    if (r && (r.kind === 'shell' || r.kind === 'bullet' || r.kind === 'lightning' || r.kind === 'vril')) out.push('broadside');
    if (d.abilities.includes('torpedo') || arch === 'submarine') out.push('torpedo');
    if (d.abilities.includes('ram')) out.push('ram');
    if (!d.abilities.includes('transport') && d.speed >= 4 && arch !== 'submarine' && r) out.push('smoke');
    if (d.abilities.includes('lantern') || (d.model.turrets ?? 0) >= 2) out.push('searchlight');
    if (d.abilities.includes('fear')) out.push('terror');
    return out;
  }
  if (arch === 'gunteam') out.push('suppress');
  else if (r?.kind === 'shell' || arch === 'artillery') out.push('barrage');
  else if (r?.kind === 'bullet' && d.abilities.includes('marksman')) out.push('snipe');
  else if (r?.kind === 'bullet') out.push('volley');
  if (arch === 'spider') out.push('web');
  if (arch === 'drake' || arch === 'firebird') out.push('firebreath');
  if ((arch === 'infantry' || arch === 'rifleman') && (d.model.weapon === 'rifle' || d.model.weapon === 'spear')) out.push('bayonet');
  else if (BIG.has(arch) || (arch === 'cavalry' && d.abilities.includes('charge'))) out.push('overrun');
  if (d.abilities.includes('leader') || d.abilities.includes('ascendant')) out.push('rally');
  if (d.abilities.includes('fear')) out.push('terror');
  return out;
}

/** Passive on-hit effects that follow from what a unit is. */
export function stuns(d: UnitDef): boolean {
  return BIG.has(d.model.arch) && d.model.arch !== 'drake';
}
