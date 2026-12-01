/**
 * Scenarios made in the editor: kept in this browser (or the desktop app's
 * storage), and exported or imported as files to share.
 */
import type { GameState } from '../core/types';
import type { ScenarioMeta } from '../core/scenario';
import { migrateState, MIN_STATE_VERSION, STATE_VERSION } from '../core/migrate';

const INDEX = 'ages.scenarios';
const DATA = 'ages.scenario.';

export interface ScenarioFile {
  kind: 'ages-scenario';
  meta: ScenarioMeta;
  state: GameState;
}

export interface ScenarioEntry {
  id: string;
  title: string;
  date: number;
  players: string;
}

function readIndex(): ScenarioEntry[] {
  try {
    const v = JSON.parse(localStorage.getItem(INDEX) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function listScenarios(): ScenarioEntry[] {
  return readIndex().sort((a, b) => b.date - a.date);
}

export function saveScenario(meta: ScenarioMeta, state: GameState): string | null {
  try {
    const file: ScenarioFile = { kind: 'ages-scenario', meta, state };
    localStorage.setItem(DATA + meta.id, JSON.stringify(file));
    const entry: ScenarioEntry = { id: meta.id, title: meta.title || 'Untitled', date: Date.now(), players: state.players.map((p) => p.race).join(', ') };
    localStorage.setItem(INDEX, JSON.stringify([...readIndex().filter((e) => e.id !== meta.id), entry]));
    return null;
  } catch (e) {
    return `Could not save: ${(e as Error).message}`;
  }
}

function checkFile(f: unknown): ScenarioFile {
  const x = f as ScenarioFile;
  if (!x || x.kind !== 'ages-scenario' || !x.meta || !x.state || !Array.isArray(x.state.planes)) throw new Error('This is not a scenario file.');
  if (typeof x.state.version !== 'number' || x.state.version < MIN_STATE_VERSION || x.state.version > STATE_VERSION) throw new Error('This scenario was made by another version of the game.');
  migrateState(x.state);
  return x;
}

export function loadScenario(id: string): ScenarioFile | null {
  try {
    const raw = localStorage.getItem(DATA + id);
    return raw ? checkFile(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function deleteScenario(id: string): void {
  try {
    localStorage.removeItem(DATA + id);
    localStorage.setItem(INDEX, JSON.stringify(readIndex().filter((e) => e.id !== id)));
  } catch {
    /* ignore */
  }
}

export function exportScenario(meta: ScenarioMeta, state: GameState): void {
  const file: ScenarioFile = { kind: 'ages-scenario', meta, state };
  const blob = new Blob([JSON.stringify(file)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${(meta.title || 'scenario').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'scenario'}.ages-scenario.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** Read a scenario file; it is saved under a fresh id so it never overwrites one of yours. */
export async function importScenario(file: File): Promise<ScenarioFile> {
  const f = checkFile(JSON.parse(await file.text()));
  f.meta.id = newScenarioId();
  return f;
}

export function newScenarioId(): string {
  return `sc${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
}
