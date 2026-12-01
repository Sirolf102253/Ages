/**
 * Mods: JSON files that change the game's data. A mod may adjust existing
 * units (stats, cost, abilities, what they need), add new units modelled on
 * existing ones, change buildings' cost and upkeep, and a nation's growth and
 * names. Mods are applied once, at start-up, before any game is made; every
 * game records the mods it was made with.
 *
 *   {
 *     "id": "heavier-guns", "name": "Heavier Guns",
 *     "units": { "albion_maxim": { "cost": 120, "ranged": { "attack": 6 } } },
 *     "newUnits": [{ "id": "albion_guards", "copy": "albion_fusiliers", "name": "Coldstream Guards", "attack": 5, "cost": 45, "tier": 2 }],
 *     "buildings": { "academy": { "cost": 90 } },
 *     "races": { "brine": { "growth": 0.3 } }
 *   }
 */
import { ABILITY_INFO, UNITS, type Ability, type RangedDef, type RangedKind, type UnitDef } from './data/units';
import { BUILDINGS } from './data/buildings';
import { RACES, RACE_IDS, type RaceId } from './data/races';

export interface UnitPatch {
  name?: string;
  desc?: string;
  tier?: 1 | 2 | 3 | 4;
  cost?: number;
  upkeepGold?: number;
  upkeepMana?: number;
  hp?: number;
  attack?: number;
  defense?: number;
  damage?: number;
  resistance?: number;
  speed?: number;
  moves?: number;
  abilities?: Ability[];
  requires?: string[];
  /** Merged into the unit's ranged attack (a full one to give it one; null to take it away). */
  ranged?: Partial<RangedDef> | null;
}

export interface NewUnit extends UnitPatch {
  id: string;
  /** The unit it is modelled on: its look, and everything not given. */
  copy: string;
  name: string;
  /** The nation that raises it (the copied unit's, if not given). */
  race?: RaceId;
}

export interface ModDef {
  id: string;
  name: string;
  description?: string;
  version?: string;
  units?: Record<string, UnitPatch>;
  newUnits?: NewUnit[];
  buildings?: Record<string, { name?: string; desc?: string; cost?: number; upkeep?: number; tier?: number }>;
  races?: Record<string, { name?: string; short?: string; growth?: number }>;
}

const NUMS: [keyof UnitPatch, number, number][] = [
  ['cost', 0, 999], ['upkeepGold', 0, 50], ['upkeepMana', 0, 50], ['hp', 1, 200], ['attack', 0, 40], ['defense', 0, 40],
  ['damage', 0, 40], ['resistance', 0, 40], ['speed', 0, 12], ['moves', 0, 40],
];
const KINDS: RangedKind[] = ['arrow', 'bullet', 'shell', 'grenade', 'fire', 'magic', 'light', 'lightning', 'vril', 'eldritch', 'stone'];
const ID = /^[a-z][a-z0-9_]{1,40}$/;

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const num = (x: unknown, lo: number, hi: number) => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi;

function checkPatch(where: string, p: unknown, errs: string[]): void {
  if (!isObj(p)) {
    errs.push(`${where}: not an object`);
    return;
  }
  const known = new Set(['name', 'desc', 'tier', 'cost', 'upkeepGold', 'upkeepMana', 'hp', 'attack', 'defense', 'damage', 'resistance', 'speed', 'moves', 'abilities', 'requires', 'ranged', 'id', 'copy', 'race']);
  for (const k of Object.keys(p)) if (!known.has(k)) errs.push(`${where}: unknown field “${k}”`);
  for (const [k, lo, hi] of NUMS) if (p[k] !== undefined && !num(p[k], lo, hi)) errs.push(`${where}: ${k} must be a number from ${lo} to ${hi}`);
  if (p.tier !== undefined && ![1, 2, 3, 4].includes(p.tier as number)) errs.push(`${where}: tier must be 1, 2, 3 or 4`);
  for (const k of ['name', 'desc'] as const) if (p[k] !== undefined && (typeof p[k] !== 'string' || (p[k] as string).length > 400)) errs.push(`${where}: ${k} must be text`);
  if (p.abilities !== undefined) {
    if (!Array.isArray(p.abilities)) errs.push(`${where}: abilities must be a list`);
    else for (const a of p.abilities) if (!(a in ABILITY_INFO)) errs.push(`${where}: unknown ability “${a}”`);
  }
  if (p.requires !== undefined) {
    if (!Array.isArray(p.requires)) errs.push(`${where}: requires must be a list`);
    else for (const b of p.requires) if (!BUILDINGS[b as string]) errs.push(`${where}: unknown building “${b}”`);
  }
  if (p.ranged !== undefined && p.ranged !== null) {
    const r = p.ranged;
    if (!isObj(r)) errs.push(`${where}: ranged must be an object or null`);
    else {
      for (const [k, lo, hi] of [['attack', 0, 40], ['damage', 0, 40], ['range', 1, 12], ['ammo', 1, 30]] as const) if (r[k] !== undefined && !num(r[k], lo, hi)) errs.push(`${where}: ranged.${k} must be a number from ${lo} to ${hi}`);
      if (r.kind !== undefined && !KINDS.includes(r.kind as RangedKind)) errs.push(`${where}: ranged.kind must be one of ${KINDS.join(', ')}`);
    }
  }
}

/** Is this a mod we can apply? The problems, in plain words (none if it is sound). */
export function checkMod(m: unknown): string[] {
  const errs: string[] = [];
  if (!isObj(m)) return ['A mod is a JSON object.'];
  if (typeof m.id !== 'string' || !/^[a-z0-9][a-z0-9_-]{1,40}$/.test(m.id)) errs.push('id: lower-case letters, digits, “-” or “_”');
  if (typeof m.name !== 'string' || !m.name.trim()) errs.push('name: required');
  const known = new Set(['id', 'name', 'description', 'version', 'units', 'newUnits', 'buildings', 'races']);
  for (const k of Object.keys(m)) if (!known.has(k)) errs.push(`unknown section “${k}”`);
  if (m.units !== undefined) {
    if (!isObj(m.units)) errs.push('units: an object of unit id → changes');
    else for (const [id, p] of Object.entries(m.units)) {
      if (!UNITS[id]) errs.push(`units: no unit called “${id}”`);
      else checkPatch(`units.${id}`, p, errs);
    }
  }
  if (m.newUnits !== undefined) {
    if (!Array.isArray(m.newUnits)) errs.push('newUnits: a list');
    else m.newUnits.forEach((u, i) => {
      const where = `newUnits[${i}]`;
      checkPatch(where, u, errs);
      if (!isObj(u)) return;
      if (typeof u.id !== 'string' || !ID.test(u.id)) errs.push(`${where}: id must be lower-case letters, digits and “_”`);
      else if (UNITS[u.id]) errs.push(`${where}: “${u.id}” already exists (change it under “units” instead)`);
      if (typeof u.copy !== 'string' || !UNITS[u.copy]) errs.push(`${where}: copy must name an existing unit`);
      if (typeof u.name !== 'string' || !u.name.trim()) errs.push(`${where}: name required`);
      if (u.race !== undefined && !RACE_IDS.includes(u.race as RaceId)) errs.push(`${where}: no nation called “${u.race}”`);
      if (u.ranged && isObj(u.ranged) && typeof u.copy === 'string' && UNITS[u.copy] && !UNITS[u.copy].ranged) {
        for (const k of ['attack', 'damage', 'range', 'ammo', 'kind']) if (u.ranged[k] === undefined) errs.push(`${where}: a new ranged attack needs ${k}`);
      }
    });
  }
  if (m.buildings !== undefined) {
    if (!isObj(m.buildings)) errs.push('buildings: an object of building id → changes');
    else for (const [id, p] of Object.entries(m.buildings)) {
      if (!BUILDINGS[id]) errs.push(`buildings: no building called “${id}”`);
      else if (!isObj(p)) errs.push(`buildings.${id}: not an object`);
      else {
        for (const k of Object.keys(p)) if (!['name', 'desc', 'cost', 'upkeep', 'tier'].includes(k)) errs.push(`buildings.${id}: unknown field “${k}”`);
        if (p.cost !== undefined && !num(p.cost, 0, 999)) errs.push(`buildings.${id}: cost from 0 to 999`);
        if (p.upkeep !== undefined && !num(p.upkeep, 0, 50)) errs.push(`buildings.${id}: upkeep from 0 to 50`);
        if (p.tier !== undefined && !num(p.tier, 0, 4)) errs.push(`buildings.${id}: tier from 0 to 4`);
      }
    }
  }
  if (m.races !== undefined) {
    if (!isObj(m.races)) errs.push('races: an object of nation id → changes');
    else for (const [id, p] of Object.entries(m.races)) {
      if (!RACES[id as RaceId]) errs.push(`races: no nation called “${id}”`);
      else if (!isObj(p)) errs.push(`races.${id}: not an object`);
      else {
        for (const k of Object.keys(p)) if (!['name', 'short', 'growth'].includes(k)) errs.push(`races.${id}: unknown field “${k}”`);
        if (p.growth !== undefined && !num(p.growth, 0.05, 1)) errs.push(`races.${id}: growth from 0.05 to 1`);
      }
    }
  }
  return errs;
}

function patchUnit(d: UnitDef, p: UnitPatch): void {
  for (const k of ['name', 'desc', 'tier', 'cost', 'upkeepGold', 'upkeepMana', 'hp', 'attack', 'defense', 'damage', 'resistance', 'speed', 'moves'] as const) {
    if (p[k] !== undefined) (d as unknown as Record<string, unknown>)[k] = p[k];
  }
  if (p.abilities) d.abilities = [...p.abilities];
  if (p.requires) d.requires = [...p.requires];
  if (p.ranged === null) delete d.ranged;
  else if (p.ranged) d.ranged = { ...(d.ranged ?? { attack: 0, damage: 0, range: 1, ammo: 1, kind: 'bullet' }), ...p.ranged } as RangedDef;
}

const applied: { id: string; name: string; version?: string }[] = [];

/** The mods in force, as a game records them (“id@version”). */
export function activeMods(): string[] {
  return applied.map((m) => (m.version ? `${m.id}@${m.version}` : m.id));
}

/** Apply mods in order; a mod with problems is skipped whole. Returns each skipped mod's problems. */
export function applyMods(mods: unknown[]): Record<string, string[]> {
  const skipped: Record<string, string[]> = {};
  for (const raw of mods) {
    const errs = checkMod(raw);
    const m = raw as ModDef;
    const key = typeof m?.id === 'string' ? m.id : '(unnamed)';
    if (errs.length) {
      skipped[key] = errs;
      continue;
    }
    if (applied.some((x) => x.id === m.id)) continue;
    for (const [id, p] of Object.entries(m.units ?? {})) patchUnit(UNITS[id], p);
    for (const u of m.newUnits ?? []) {
      const base = UNITS[u.copy];
      const d: UnitDef = structuredClone(base);
      d.id = u.id;
      d.race = u.race ?? base.race;
      patchUnit(d, u);
      UNITS[d.id] = d;
    }
    for (const [id, p] of Object.entries(m.buildings ?? {})) Object.assign(BUILDINGS[id], p);
    for (const [id, p] of Object.entries(m.races ?? {})) Object.assign(RACES[id as RaceId], p);
    applied.push({ id: m.id, name: m.name, version: m.version });
  }
  return skipped;
}
