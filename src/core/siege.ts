/**
 * Sieges on the strategic map. A city with an enemy army camped next to it
 * is besieged: its walls are battered down season by season (twice as fast
 * with siege engines), it neither grows nor produces at full strength, and
 * after a few seasons hunger weakens the garrison. When the besiegers leave,
 * the walls are slowly repaired.
 */
import { hasAbility, unitDef } from './data/units';
import { armyAt, atWar, gridOf, pushEvent } from './state';
import type { Army, City, GameState } from './types';
import { NEUTRAL } from './types';

/** Seasons of siege before hunger sets in. */
export const STARVE_AFTER = 4;
export const MAX_WALL_DAMAGE = 0.85;

/** The fortification level of a city: 2 with a Bastion, 1 with Earthworks, else 0. */
export function cityWallLevel(buildings: string[]): 0 | 1 | 2 {
  return buildings.includes('walls') ? 2 : buildings.includes('palisade') ? 1 : 0;
}

export function isBesieged(city: City): boolean {
  return !!city.siege && city.siege.turns > 0;
}

/** Hostile Powers' armies on hexes next to the city. */
export function besiegers(state: GameState, city: City): Army[] {
  const grid = gridOf(state);
  const near = new Set(grid.neighbors(city.tile));
  return Object.values(state.armies).filter((a) => a.plane === city.plane && near.has(a.tile) && a.owner !== NEUTRAL && a.owner !== city.owner && atWar(state, a.owner, city.owner));
}

function siegeEngines(state: GameState, armies: Army[]): number {
  let n = 0;
  for (const a of armies) for (const uid of a.units) if (hasAbility(unitDef(state.units[uid].def), 'siege')) n++;
  return n;
}

/** Advance every city's siege by one season (called once per round). */
export function updateSieges(state: GameState): void {
  for (const city of Object.values(state.cities)) {
    const camp = besiegers(state, city);
    if (!camp.length) {
      if (!city.siege) continue;
      if (city.siege.turns > 0) {
        pushEvent(state, { to: city.owner, kind: 'info', text: `The siege of ${city.name} is lifted.`, plane: city.plane, tile: city.tile });
        city.siege.turns = 0;
      }
      // Masons at work: walls mend 15% a season.
      city.siege.damage = Math.max(0, city.siege.damage - 0.15);
      if (city.siege.damage <= 0) city.siege = null;
      continue;
    }
    // The strongest camp leads the siege.
    const by = camp.slice().sort((a, b) => b.units.length - a.units.length)[0].owner;
    const fresh = !city.siege || city.siege.turns === 0;
    city.siege ??= { by, turns: 0, damage: 0 };
    city.siege.by = by;
    city.siege.turns++;
    if (cityWallLevel(city.buildings) > 0) {
      const before = city.siege.damage;
      const engines = Math.min(3, siegeEngines(state, camp));
      city.siege.damage = Math.min(MAX_WALL_DAMAGE, before + 0.1 + 0.1 * engines);
      if (before < 0.5 && city.siege.damage >= 0.5) {
        pushEvent(state, { to: city.owner, kind: 'battle', text: `The walls of ${city.name} are crumbling under bombardment.`, plane: city.plane, tile: city.tile });
      }
    }
    if (fresh) {
      const name = state.players[by]?.name ?? 'The enemy';
      pushEvent(state, { to: city.owner, kind: 'battle', text: `${name} lays siege to ${city.name}!`, plane: city.plane, tile: city.tile });
      pushEvent(state, { to: by, kind: 'battle', text: `Your armies have invested ${city.name}.`, plane: city.plane, tile: city.tile });
    }
    // Hunger in the garrison.
    if (city.siege.turns > STARVE_AFTER) {
      const g = armyAt(state, city.plane, city.tile);
      if (g && g.owner === city.owner) {
        for (const uid of g.units) {
          const u = state.units[uid];
          if (!hasAbility(unitDef(u.def), 'undead')) u.hp = Math.max(1, u.hp - 2);
        }
      }
      if (city.siege.turns === STARVE_AFTER + 1) pushEvent(state, { to: city.owner, kind: 'battle', text: `Hunger stalks ${city.name}: the garrison weakens.`, plane: city.plane, tile: city.tile });
    }
  }
}

/** How much of the walls still stands, 0…1 (1 with no siege damage). */
export function wallsStanding(city: City): number {
  return 1 - (city.siege?.damage ?? 0);
}
