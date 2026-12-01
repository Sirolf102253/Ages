/**
 * Mods installed in this browser (or the desktop app's storage): the JSON as
 * given, and whether each is switched on. Applied at start-up by main.ts.
 */
import type { ModDef } from '../core/mods';

const KEY = 'ages.mods';

export interface InstalledMod {
  def: ModDef;
  enabled: boolean;
}

export function installedMods(): InstalledMod[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => x && x.def && typeof x.def.id === 'string') : [];
  } catch {
    return [];
  }
}

function save(list: InstalledMod[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

/** Add a mod (replacing an older copy with the same id), switched on. */
export function installMod(def: ModDef): void {
  save([...installedMods().filter((m) => m.def.id !== def.id), { def, enabled: true }]);
}

export function removeMod(id: string): void {
  save(installedMods().filter((m) => m.def.id !== id));
}

export function setModEnabled(id: string, enabled: boolean): void {
  save(installedMods().map((m) => (m.def.id === id ? { ...m, enabled } : m)));
}

/** The mods to apply at start-up, in the order they were added. */
export function enabledMods(): ModDef[] {
  return installedMods().filter((m) => m.enabled).map((m) => m.def);
}
