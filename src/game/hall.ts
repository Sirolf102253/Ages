/**
 * The Hall of Heroes: characters you design are kept between games, as in
 * Warlords Battlecry. Take one into a new game as your Luminary and they come
 * back with whatever they gained: levels, skills and the equipment they wore.
 */
import type { RaceId } from '../core/data/races';
import type { HeroData } from '../core/heroes';
import { heroComesHome, heroMode } from '../core/heroModes';
import type { GameState } from '../core/types';

export interface HeroRecord {
  id: string;
  hero: HeroData;
  /** Faction they last served. */
  race: RaceId;
  created: number;
  games: number;
  victories: number;
  lastPlayed: number;
  /** An Ironman away in a game not yet decided: its save slot ('empire' for the Empire) and what it is. */
  field?: { slot: string; what: string };
}

/** A hero lost for ever (an Ironman fallen or defeated), remembered in the Hall. */
export interface FallenRecord extends HeroRecord {
  fell: number;
  where: string;
}

const KEY = 'ages.hall';
const FALLEN_KEY = 'ages.hall.fallen';

function read(): HeroRecord[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function write(list: HeroRecord[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage full or blocked */
  }
}

export function listHeroes(): HeroRecord[] {
  return read().sort((a, b) => b.lastPlayed - a.lastPlayed);
}

export function getHero(id: string): HeroRecord | undefined {
  return read().find((r) => r.id === id);
}

/** Add a new hero to the Hall (or replace one with the same id). */
export function saveHero(hero: HeroData, race: RaceId, id?: string): HeroRecord {
  const list = read();
  const rid = id ?? hero.recordId ?? `h${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
  const old = list.find((r) => r.id === rid);
  const rec: HeroRecord = {
    id: rid,
    hero: structuredClone({ ...hero, recordId: rid }),
    race,
    created: old?.created ?? Date.now(),
    games: old?.games ?? 0,
    victories: old?.victories ?? 0,
    lastPlayed: Date.now(),
  };
  write([...list.filter((r) => r.id !== rid), rec]);
  return rec;
}

export function deleteHero(id: string): void {
  write(read().filter((r) => r.id !== id));
}

export function listFallen(): FallenRecord[] {
  try {
    const v = JSON.parse(localStorage.getItem(FALLEN_KEY) ?? '[]');
    return Array.isArray(v) ? (v as FallenRecord[]).sort((a, b) => b.fell - a.fell) : [];
  } catch {
    return [];
  }
}

/** Strike a hero from the Hall: they are remembered among the Fallen, with where they fell. */
export function strikeHero(id: string, where: string, last?: HeroData): FallenRecord | null {
  const list = read();
  const rec = list.find((r) => r.id === id);
  if (!rec) return null;
  write(list.filter((r) => r.id !== id));
  const fallen: FallenRecord = { ...rec, hero: structuredClone(last ?? rec.hero), field: undefined, fell: Date.now(), where };
  try {
    localStorage.setItem(FALLEN_KEY, JSON.stringify([...listFallen(), fallen].slice(-60)));
  } catch {
    /* storage full or blocked */
  }
  return fallen;
}

/** An Ironman takes the field: they cannot be taken into another game until this one is decided. */
export function setField(id: string, slot: string, what: string): void {
  const list = read();
  const rec = list.find((r) => r.id === id);
  if (!rec || heroMode(rec.hero) !== 'iron') return;
  rec.field = { slot, what };
  write(list);
}

export function clearField(id: string): void {
  const list = read();
  const rec = list.find((r) => r.id === id);
  if (!rec?.field) return;
  delete rec.field;
  write(list);
}

/**
 * The Empire's hero comes home to the Hall: as they stand now (the Empire has
 * applied their mode battle by battle). `end`: the Empire is decided, won or not;
 * `lost`: an Ironman who fell, or whose Empire fell, with where.
 */
export function empireHeroHome(hero: HeroData, race: RaceId, end?: { won: boolean; lost?: string }): void {
  if (!hero.recordId) return;
  const list = read();
  const rec = list.find((r) => r.id === hero.recordId);
  if (!rec) return;
  if (end) {
    rec.games++;
    if (end.won) rec.victories++;
    delete rec.field;
  }
  rec.hero = structuredClone(hero);
  rec.race = race;
  rec.lastPlayed = Date.now();
  write(list);
  if (end?.lost) strikeHero(rec.id, end.lost, hero);
}

/**
 * Carry the human Luminary's progress back to their Hall record (if they came
 * from one). `finished` counts the game, and a win, and settles the hero's
 * mode: a Tinman or Bronzeman defeated comes home as they set out (or worse),
 * an Ironman defeated or fallen is struck from the Hall. Until then only a
 * normal hero's progress is kept as the game goes. Returns the fallen record
 * if the hero is lost.
 */
export function recordProgress(state: GameState, pid: number, finished = false, where = 'in the field'): FallenRecord | null {
  const p = state.players[pid];
  if (!p) return null;
  const u = p.ascendantId != null ? state.units[p.ascendantId] : undefined;
  const hero = u?.hero ?? p.luminary;
  if (!hero?.recordId) return null;
  const list = read();
  const rec = list.find((r) => r.id === hero.recordId);
  if (!rec) return null;
  const mode = heroMode(rec.hero);
  if (!finished && mode !== 'normal') return null;
  rec.race = p.race;
  rec.lastPlayed = Date.now();
  if (!finished) {
    rec.hero = structuredClone(hero);
    write(list);
    return null;
  }
  const won = state.winner === pid;
  rec.games++;
  if (won) rec.victories++;
  delete rec.field;
  const home = heroComesHome(rec.hero, hero, won, !!p.heroLost);
  if (!home) {
    write(list);
    return strikeHero(rec.id, where, hero);
  }
  rec.hero = home;
  write(list);
  return null;
}

/** A world conquered in Empire mode, and by whom: the first opens the worlds beyond. */
export interface Conquest {
  world: string;
  seed: number;
  hero: string;
  race: RaceId;
  /** The season it was won. */
  turn: number;
  at: number;
}

const CONQUEST_KEY = 'ages.empire.conquests';

export function listConquests(): Conquest[] {
  try {
    const v = JSON.parse(localStorage.getItem(CONQUEST_KEY) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function recordConquest(c: Omit<Conquest, 'at'>): void {
  const list = listConquests();
  // Once per world won (the victory screen may be seen more than once).
  if (list.some((x) => x.seed === c.seed && x.hero === c.hero && x.turn === c.turn)) return;
  try {
    localStorage.setItem(CONQUEST_KEY, JSON.stringify([...list, { ...c, at: Date.now() }].slice(-100)));
  } catch {
    /* storage full or blocked */
  }
}
