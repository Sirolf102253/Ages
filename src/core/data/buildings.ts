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
  palisade: { id: 'palisade', name: 'Earthworks', tier: 0, cost: 30, upkeep: 0, requires: [], effects: { defense: 1, unrest: -5 }, desc: 'Trenches, sandbags and wire. +1 defence for defenders, −5% unrest.' },
  walls: { id: 'walls', name: 'Bastion', tier: 2, cost: 95, upkeep: 1, requires: ['palisade'], replaces: 'palisade', effects: { defense: 3, unrest: -8 }, desc: 'Star-fort ramparts and casemated guns. +3 defence for defenders, −8% unrest.' },
  barracks: { id: 'barracks', name: 'Drill Hall', tier: 0, cost: 30, upkeep: 0, requires: [], effects: {}, desc: 'Trains tier-1 line infantry.' },
  archery: { id: 'archery', name: 'Rifle Range', tier: 0, cost: 36, upkeep: 0, requires: [], effects: {}, desc: 'Trains tier-1 sharpshooters.' },
  granary: { id: 'granary', name: 'Granary', tier: 0, cost: 40, upkeep: 0, requires: [], effects: { growthPct: 30, maxPop: 4 }, desc: 'Grain stores and a cannery. +30% growth, +4k max population.' },
  shrine: { id: 'shrine', name: 'Chapel', tier: 0, cost: 40, upkeep: 0, requires: [], effects: { mana: 2, unrest: -10 }, desc: '+2 aether, −10% unrest.' },
  workshop: { id: 'workshop', name: 'Factory', tier: 1, cost: 60, upkeep: 1, requires: [], effects: { prod: 3, prodPct: 15 }, desc: 'Steam mills and smokestacks. +3 production, +15% production.' },
  market: { id: 'market', name: 'Exchange', tier: 1, cost: 65, upkeep: 0, requires: [], effects: { gold: 2, goldPct: 25 }, desc: 'A bourse and a bank. +2 gold, +25% gold.' },
  library: { id: 'library', name: 'Athenaeum', tier: 1, cost: 60, upkeep: 1, requires: [], effects: { lore: 3 }, desc: 'Reading rooms and a learned society. +3 lore.' },
  stables: { id: 'stables', name: 'Cavalry Depot', tier: 1, cost: 70, upkeep: 1, requires: ['barracks'], effects: {}, desc: 'Trains fast tier-2 units.' },
  station: { id: 'station', name: 'Railway Station', tier: 1, cost: 70, upkeep: 1, requires: ['workshop'], effects: { gold: 2 }, desc: 'Lays railway to every other station city within 10 hexes on the same world. Moving along rails costs 1. +2 gold.' },
  navalyard: { id: 'navalyard', name: 'Naval Yard', tier: 1, cost: 80, upkeep: 1, requires: [], effects: { gold: 1 }, desc: 'Slipways and a dry dock. Builds ironclads and dreadnoughts. Coastal cities only.' },
  temple: { id: 'temple', name: 'Grand Lodge', tier: 2, cost: 100, upkeep: 1, requires: ['shrine'], replaces: 'shrine', effects: { mana: 4, unrest: -18 }, desc: '+4 aether, −18% unrest. Trains support casters.' },
  academy: { id: 'academy', name: 'Staff College', tier: 2, cost: 110, upkeep: 2, requires: ['barracks'], effects: {}, desc: 'Trains elite tier-3 units.' },
  spire: { id: 'spire', name: 'Occult Observatory', tier: 2, cost: 140, upkeep: 2, requires: ['library'], effects: { mana: 4, lore: 4, domain: 1, casting: 3 }, desc: 'Telescopes and aetheric apparatus. +4 aether, +4 lore, +1 sphere of influence, +3 casting skill.' },
  wonder: { id: 'wonder', name: 'Wonder', tier: 3, cost: 220, upkeep: 3, requires: ['academy'], effects: { unrest: -5 }, desc: 'The faction’s great work of industry or sorcery. Trains its tier-4 unit.' },
};

export const BUILDING_ORDER = ['palisade', 'walls', 'barracks', 'archery', 'granary', 'shrine', 'temple', 'workshop', 'market', 'library', 'station', 'stables', 'navalyard', 'academy', 'spire', 'wonder'];

export function buildingName(id: string, race: RaceId): string {
  return RACES[race].buildingNames[id] ?? BUILDINGS[id].name;
}

export const CITY_TIERS = [
  { name: 'Hamlet', min: 0 },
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
