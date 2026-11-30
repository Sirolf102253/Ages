/**
 * The fixed world of Empire mode, baked once by tools/build_empire_world.cjs:
 * its provinces, Rifts and homelands, and a painted sheet for each of its
 * three worlds. Loaded once and shared by every Empire.
 */
import type { EmpireWorld } from '../core/empire';
import type { BorderLine, EPlane } from '../core/empireMap';
import { primeBorders, type BakedArt } from './atlas';

export interface WorldSheet extends BakedArt {
  /** The painted sheet, relative to the app's base. */
  image: string;
  borders: BorderLine[];
}

export interface WorldBundle {
  world: EmpireWorld;
  sheets: WorldSheet[];
}

let loading: Promise<WorldBundle | null> | null = null;

/** The baked world (null if it could not be loaded: a world is then drawn afresh). */
export function loadWorld(): Promise<WorldBundle | null> {
  loading ??= fetch(`${import.meta.env.BASE_URL}empire/world.json`)
    .then((r) => (r.ok ? (r.json() as Promise<WorldBundle>) : null))
    .catch(() => null);
  return loading;
}

/** Hand the baked borders and coasts to the atlas, once. */
let primed = false;
export function primeWorld(b: WorldBundle): void {
  if (primed) return;
  primed = true;
  b.sheets.forEach((s, plane) => {
    const n = b.world.provinces.length;
    primeBorders(b.world.seed, plane as EPlane, n, s.borders, s.coast);
  });
}

/** The URL of a sheet's painting. */
export function sheetUrl(s: WorldSheet): string {
  return `${import.meta.env.BASE_URL}${s.image}`;
}
