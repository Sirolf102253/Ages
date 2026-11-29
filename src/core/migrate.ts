/**
 * Bring older saved games up to the current state shape. Each step fills in
 * fields added since that version with safe defaults.
 */
import type { GameState } from './types';
import { placeKeystones } from './greatwork';
import { spawnGuards } from './mapgen';

export const STATE_VERSION = 3;
/** Oldest save version we can still load. */
export const MIN_STATE_VERSION = 2;

export function migrateState(s: GameState): GameState {
  if (s.version < 3) {
    for (const p of s.planes) if (!p.rail) p.rail = new Array(p.terrain.length).fill(0);
    for (const p of s.players) {
      if (p.companionOffer === undefined) p.companionOffer = null;
      if (p.greatWork === undefined) p.greatWork = -1;
    }
    if (!s.companionsHired) s.companionsHired = [];
    placeKeystones(s, s.rng, (plane, tile, level) => spawnGuards(s, plane, tile, level));
  }
  s.version = STATE_VERSION;
  return s;
}
