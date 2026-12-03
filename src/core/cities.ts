import { BUILDINGS, BUILDING_ORDER, cityTier, type BuildingDef } from './data/buildings';
import { RACES, type RaceId } from './data/races';
import { TERRAIN, type PlaneId } from './data/terrain';
import { buildableUnits, unitDef, type UnitDef } from './data/units';
import { pick } from './rng';
import { allCities, cityAt, gridOf, newId, pushEvent, seamAt, siteAt } from './state';
import type { City, GameState, QueueItem } from './types';
import { NEUTRAL } from './types';
import { ALL_RULES, type ChapterRules } from './campaign';
import { factionHas, unitCostFor } from './data/factions';

export const MIN_CITY_DISTANCE = 4;

export function hasBuilding(city: City, id: string): boolean {
  if (city.buildings.includes(id)) return true;
  // An upgrade counts as having its predecessor.
  for (const b of city.buildings) if (BUILDINGS[b]?.replaces === id) return true;
  return false;
}

export function buildingProblem(city: City, id: string, r: ChapterRules = ALL_RULES): string | null {
  const b = BUILDINGS[id];
  if (!b) return 'Unknown building';
  if (id === 'navalyard' && !r.navy) return 'Not yet in this chapter';
  if (id === 'station' && !r.rails) return 'Not yet in this chapter';
  if (hasBuilding(city, id)) return 'Already built';
  if (city.queue.some((q) => q.kind === 'building' && q.id === id)) return 'Already queued';
  for (const r of b.requires) if (!hasBuilding(city, r) && !city.queue.some((q) => q.kind === 'building' && q.id === r)) return `Requires ${BUILDINGS[r].name}`;
  if (cityTier(city.pop) < b.tier) return `Requires a larger city`;
  if (id === 'navalyard' && !city.coastal) return 'Requires a coastal city';
  return null;
}

export function availableBuildings(city: City, r: ChapterRules = ALL_RULES): BuildingDef[] {
  return BUILDING_ORDER.map((id) => BUILDINGS[id]).filter((b) => buildingProblem(city, b.id, r) === null);
}

export function unitProblem(city: City, def: UnitDef, r: ChapterRules = ALL_RULES): string | null {
  if (def.tier > r.maxTier) return 'Not yet in this chapter';
  if (def.race === 'navy' && !r.navy) return 'Not yet in this chapter';
  for (const r of def.requires) if (!hasBuilding(city, r)) return `Requires ${BUILDINGS[r].name}`;
  if (def.abilities.includes('settler') && city.pop < 2) return 'Requires 2k population';
  return null;
}

export function cityUnitOptions(city: City, r: ChapterRules = ALL_RULES): { def: UnitDef; problem: string | null }[] {
  return buildableUnits(city.race)
    .filter((def) => def.race !== 'navy' || (city.coastal && r.navy))
    .map((def) => ({ def, problem: unitProblem(city, def, r) }));
}

/** Production cost of a queue item for a Power of faction `race` (faction traits make some troops cheaper). */
export function itemCost(item: QueueItem, race?: RaceId): number {
  if (item.kind === 'unit') return unitCostFor(unitDef(item.id), race);
  // The Brass Embassy's contractors build cheap (the terms are another matter).
  let f = factionHas(race, 'brass_embassy') ? 0.85 : 1;
  if (factionHas(race, 'self_strengthening') && ['workshop', 'academy', 'navalyard', 'station'].includes(item.id)) f *= 0.75;
  if (factionHas(race, 'great_wall') && ['palisade', 'walls'].includes(item.id)) f *= 0.5;
  return Math.round(BUILDINGS[item.id].cost * f);
}

export function itemName(item: QueueItem, race: RaceId): string {
  if (item.kind === 'unit') return unitDef(item.id).name;
  return RACES[race].buildingNames[item.id] ?? BUILDINGS[item.id].name;
}

export function settleProblem(state: GameState, plane: PlaneId, tile: number): string | null {
  const t = TERRAIN[state.planes[plane].terrain[tile]];
  if (!t.settle) return `Cannot build a city on ${t.name}`;
  if (cityAt(state, plane, tile)) return 'A city is already here';
  if (siteAt(state, plane, tile)) return 'A site occupies this hex';
  if (seamAt(state, plane, tile)) return 'Cannot build on a Seam';
  const grid = gridOf(state);
  for (const c of allCities(state)) {
    if (c.plane === plane && grid.distance(c.tile, tile) < MIN_CITY_DISTANCE) return `Too close to ${c.name}`;
  }
  return null;
}

export function newCityName(state: GameState, race: RaceId): string {
  const used = new Set(allCities(state).map((c) => c.name));
  const free = RACES[race].cityNames.filter((n) => !used.has(n));
  if (free.length) return pick(state.rng, free);
  let i = 2;
  const base = pick(state.rng, RACES[race].cityNames);
  while (used.has(`${base} ${roman(i)}`)) i++;
  return `${base} ${roman(i)}`;
}

function roman(n: number): string {
  const r: [number, string][] = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let s = '';
  for (const [v, l] of r) while (n >= v) {
    s += l;
    n -= v;
  }
  return s;
}

export function createCity(
  state: GameState,
  opts: { owner: number; race: RaceId; plane: PlaneId; tile: number; pop: number; capital?: boolean; name?: string; buildings?: string[] },
): City {
  const city: City = {
    id: newId(state),
    name: opts.name ?? newCityName(state, opts.race),
    owner: opts.owner,
    plane: opts.plane,
    tile: opts.tile,
    race: opts.race,
    pop: opts.pop,
    buildings: opts.buildings ?? [],
    queue: [],
    stored: 0,
    founded: state.turn,
    conqueredTurn: -1,
    isCapital: !!opts.capital,
    riot: 0,
    coastal: gridOf(state).neighbors(opts.tile).some((n) => TERRAIN[state.planes[opts.plane].terrain[n]].water === true),
  };
  state.cities[city.id] = city;
  if (opts.capital && opts.owner !== NEUTRAL) state.players[opts.owner].capitalId = city.id;
  return city;
}

/** Change city ownership (conquest or revolt). */
export function transferCity(state: GameState, city: City, newOwner: number): void {
  city.siege = null;
  const old = city.owner;
  if (old !== NEUTRAL) {
    const op = state.players[old];
    if (op.capitalId === city.id) {
      op.capitalId = null;
      city.isCapital = false;
      // Promote the largest remaining city.
      const rest = allCities(state).filter((c) => c.owner === old && c.id !== city.id).sort((a, b) => b.pop - a.pop);
      if (rest[0]) {
        rest[0].isCapital = true;
        op.capitalId = rest[0].id;
        pushEvent(state, { to: old, kind: 'info', text: `${rest[0].name} is now your capital.`, plane: rest[0].plane, tile: rest[0].tile });
      }
    }
  }
  city.isCapital = false;
  city.owner = newOwner;
  city.queue = [];
  city.stored = 0;
  city.conqueredTurn = state.turn;
  city.riot = 0;
  if (newOwner !== NEUTRAL) {
    const np = state.players[newOwner];
    if (np.capitalId == null) {
      city.isCapital = true;
      np.capitalId = city.id;
    }
  }
}

export function destroyCity(state: GameState, city: City): void {
  if (city.owner !== NEUTRAL) {
    const p = state.players[city.owner];
    if (p.capitalId === city.id) p.capitalId = null;
  }
  delete state.cities[city.id];
}
