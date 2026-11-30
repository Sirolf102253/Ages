/**
 * The Hall of Heroes: characters you design are kept between games, as in
 * Warlords Battlecry. Take one into a new game as your Luminary and they come
 * back with whatever they gained: levels, skills and the equipment they wore.
 */
import type { RaceId } from '../core/data/races';
import type { HeroData } from '../core/heroes';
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
}

const KEY = 'ages.hall';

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

/**
 * Carry the human Luminary's progress back to their Hall record (if they came
 * from one). `finished` counts the game, and a win.
 */
export function recordProgress(state: GameState, pid: number, finished = false): void {
  const p = state.players[pid];
  if (!p) return;
  const u = p.ascendantId != null ? state.units[p.ascendantId] : undefined;
  const hero = u?.hero ?? p.luminary;
  if (!hero?.recordId) return;
  const list = read();
  const rec = list.find((r) => r.id === hero.recordId);
  if (!rec) return;
  rec.hero = structuredClone(hero);
  rec.race = p.race;
  rec.lastPlayed = Date.now();
  if (finished) {
    rec.games++;
    if (state.winner === pid) rec.victories++;
  }
  write(list);
}
