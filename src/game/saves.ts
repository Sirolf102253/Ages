/** Save games: browser storage slots plus JSON file export/import. */
import { RACES } from '../core/data/races';
import type { GameState } from '../core/types';
import { gameDate } from '../core/calendar';
import { MIN_STATE_VERSION, STATE_VERSION, migrateState } from '../core/migrate';

const PREFIX = 'ages.save.';
export const SAVE_VERSION = STATE_VERSION;

export interface SaveMeta {
  slot: string;
  name: string;
  date: number;
  turn: number;
  player: string;
  race: string;
  version?: number;
  /** Mods the game was made with. */
  mods?: string[];
}

interface SaveFile {
  meta: SaveMeta;
  state: GameState;
}

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function listSaves(): SaveMeta[] {
  const ls = safeStorage();
  if (!ls) return [];
  const out: SaveMeta[] = [];
  try {
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (!k || !k.startsWith(PREFIX + 'meta.')) continue;
      const m = JSON.parse(ls.getItem(k) ?? 'null') as SaveMeta | null;
      if (m && (m.version ?? 0) >= MIN_STATE_VERSION) out.push(m);
    }
  } catch {
    /* ignore */
  }
  return out.sort((a, b) => b.date - a.date);
}

function metaFor(state: GameState, slot: string, name?: string): SaveMeta {
  const human = state.players.find((p) => !p.isAI) ?? state.players[0];
  return { slot, name: name ?? `${human.name} — ${gameDate(state, state.turn)}`, date: Date.now(), turn: state.turn, player: human.name, race: RACES[human.race].name, version: SAVE_VERSION, mods: state.mods };
}

export function saveGame(state: GameState, slot: string, name?: string): string | null {
  const ls = safeStorage();
  if (!ls) return 'Storage is not available in this browser.';
  try {
    const meta = metaFor(state, slot, name);
    ls.setItem(PREFIX + 'data.' + slot, JSON.stringify(state));
    ls.setItem(PREFIX + 'meta.' + slot, JSON.stringify(meta));
    return null;
  } catch (e) {
    return `Could not save: ${(e as Error).message}`;
  }
}

export function loadGame(slot: string): GameState | null {
  const ls = safeStorage();
  if (!ls) return null;
  try {
    const raw = ls.getItem(PREFIX + 'data.' + slot);
    if (!raw) return null;
    return checkState(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function deleteSave(slot: string) {
  const ls = safeStorage();
  try {
    ls?.removeItem(PREFIX + 'data.' + slot);
    ls?.removeItem(PREFIX + 'meta.' + slot);
  } catch {
    /* ignore */
  }
}

function checkState(s: unknown): GameState | null {
  const st = s as GameState;
  if (!st || typeof st !== 'object' || !Array.isArray(st.planes) || !Array.isArray(st.players) || typeof st.turn !== 'number') return null;
  if (typeof st.version !== 'number' || st.version < MIN_STATE_VERSION || st.version > SAVE_VERSION) return null;
  return migrateState(st);
}

export function exportSave(state: GameState) {
  const file: SaveFile = { meta: metaFor(state, 'file'), state };
  const blob = new Blob([JSON.stringify(file)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `ages-turn${state.turn}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export function importSave(file: File): Promise<GameState> {
  return file.text().then((txt) => {
    const parsed = JSON.parse(txt) as SaveFile | GameState;
    const st = checkState('state' in parsed ? parsed.state : parsed);
    if (!st) throw new Error('Not a valid AGES save file.');
    return st;
  });
}
