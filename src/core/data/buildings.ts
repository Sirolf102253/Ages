import type { RaceId } from './races';
import { RACES } from './races';

export interface BuildingEffects {
  prod?: number;
  prodPct?: number;
  gold?: number;
  goldPct?: number;
  mana?: number;
  lore?: number;
  growthPct?: number;
  maxPop?: number;
  unrest?: number;
  /** Defence bonus for city defenders in battle. */
  defense?: number;
  domain?: number;
  casting?: number;
  vision?: number;
}

export interface BuildingDef {
  id: string;
  name: string;
  /** Minimum city size tier (0 outpost .. 4 metropolis). */
  tier: number;
  cost: number;
  upkeep: number;
  requires: string[];
  /** Building replaces this one (upgrade). */
  replaces?: string;
  effects: BuildingEffects;
  desc: string;
}

export const BUILDINGS: Record<string, BuildingDef> = {
  palisade: { id: 'palisade', name: 'Palisade', tier: 0, cost: 30, upkeep: 0, requires: [], effects: { defense: 1, unrest: -5 }, desc: 'Timber walls. +1 defence for defenders, −5% unrest.' },
  walls: { id: 'walls', name: 'Stone Walls', tier: 2, cost: 95, upkeep: 1, requires: ['palisade'], replaces: 'palisade', effects: { defense: 3, unrest: -8 }, desc: 'Great walls. +3 defence for defenders, −8% unrest.' },
  barracks: { id: 'barracks', name: 'Barracks', tier: 0, cost: 30, upkeep: 0, requires: [], effects: {}, desc: 'Trains tier-1 infantry.' },
  archery: { id: 'archery', name: 'Archery Range', tier: 0, cost: 36, upkeep: 0, requires: [], effects: {}, desc: 'Trains tier-1 ranged units.' },
  granary: { id: 'granary', name: 'Granary', tier: 0, cost: 40, upkeep: 0, requires: [], effects: { growthPct: 30, maxPop: 4 }, desc: '+30% growth, +4k max population.' },
  shrine: { id: 'shrine', name: 'Shrine', tier: 0, cost: 40, upkeep: 0, requires: [], effects: { mana: 2, unrest: -10 }, desc: '+2 mana, −10% unrest.' },
  workshop: { id: 'workshop', name: 'Workshop', tier: 1, cost: 60, upkeep: 1, requires: [], effects: { prod: 3, prodPct: 15 }, desc: '+3 production, +15% production.' },
  market: { id: 'market', name: 'Market', tier: 1, cost: 65, upkeep: 0, requires: [], effects: { gold: 2, goldPct: 25 }, desc: '+2 gold, +25% gold.' },
  library: { id: 'library', name: 'Library', tier: 1, cost: 60, upkeep: 1, requires: [], effects: { lore: 3 }, desc: '+3 lore.' },
  stables: { id: 'stables', name: 'Stables', tier: 1, cost: 70, upkeep: 1, requires: ['barracks'], effects: {}, desc: 'Trains fast tier-2 units.' },
  temple: { id: 'temple', name: 'Temple', tier: 2, cost: 100, upkeep: 1, requires: ['shrine'], replaces: 'shrine', effects: { mana: 4, unrest: -18 }, desc: '+4 mana, −18% unrest. Trains support casters.' },
  academy: { id: 'academy', name: 'War Academy', tier: 2, cost: 110, upkeep: 2, requires: ['barracks'], effects: {}, desc: 'Trains elite tier-3 units.' },
  spire: { id: 'spire', name: 'Arcane Spire', tier: 2, cost: 140, upkeep: 2, requires: ['library'], effects: { mana: 4, lore: 4, domain: 1, casting: 3 }, desc: '+4 mana, +4 lore, +1 domain radius, +3 casting skill.' },
  wonder: { id: 'wonder', name: 'Wonder', tier: 3, cost: 220, upkeep: 3, requires: ['academy'], effects: { unrest: -5 }, desc: 'A racial wonder. Trains the mightiest tier-4 unit.' },
};

export const BUILDING_ORDER = ['palisade', 'walls', 'barracks', 'archery', 'granary', 'shrine', 'temple', 'workshop', 'market', 'library', 'stables', 'academy', 'spire', 'wonder'];

export function buildingName(id: string, race: RaceId): string {
  return RACES[race].buildingNames[id] ?? BUILDINGS[id].name;
}

export const CITY_TIERS = [
  { name: 'Outpost', min: 0 },
  { name: 'Village', min: 2 },
  { name: 'Town', min: 5 },
  { name: 'City', min: 9 },
  { name: 'Metropolis', min: 14 },
];

export function cityTier(pop: number): number {
  let t = 0;
  for (let i = 0; i < CITY_TIERS.length; i++) if (pop >= CITY_TIERS[i].min) t = i;
  return t;
}
