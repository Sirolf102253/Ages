/**
 * The keyboard: every action's key, rebindable in Settings and remembered in
 * the browser. Escape (menu and cancel) and the function keys stay fixed.
 */
export type KeyAction =
  | 'endTurn' | 'nextArmy' | 'foundCity' | 'sleep' | 'center'
  | 'research' | 'grimoire' | 'diplomacy' | 'heroes'
  | 'plane1' | 'plane2' | 'plane3'
  | 'panUp' | 'panDown' | 'panLeft' | 'panRight' | 'mute'
  | 'battleEnd' | 'battleDefend' | 'battleNext' | 'battleAuto';

export const KEY_ACTIONS: { id: KeyAction; label: string; group: 'Map' | 'Camera' | 'Battle'; key: string }[] = [
  { id: 'endTurn', label: 'End turn', group: 'Map', key: 'enter' },
  { id: 'nextArmy', label: 'Next army', group: 'Map', key: 'tab' },
  { id: 'center', label: 'Centre on selection', group: 'Map', key: ' ' },
  { id: 'foundCity', label: 'Found city', group: 'Map', key: 'f' },
  { id: 'sleep', label: 'Sleep / wake', group: 'Map', key: 'z' },
  { id: 'research', label: 'Research', group: 'Map', key: 'r' },
  { id: 'grimoire', label: 'Grimoire', group: 'Map', key: 'b' },
  { id: 'diplomacy', label: 'Foreign Office', group: 'Map', key: 'p' },
  { id: 'heroes', label: 'Heroes', group: 'Map', key: 'h' },
  { id: 'plane1', label: 'The Surface', group: 'Map', key: '1' },
  { id: 'plane2', label: 'The Hollow Earth', group: 'Map', key: '2' },
  { id: 'plane3', label: 'The Aether', group: 'Map', key: '3' },
  { id: 'mute', label: 'Mute', group: 'Map', key: 'm' },
  { id: 'panUp', label: 'Pan north', group: 'Camera', key: 'w' },
  { id: 'panDown', label: 'Pan south', group: 'Camera', key: 's' },
  { id: 'panLeft', label: 'Pan west', group: 'Camera', key: 'a' },
  { id: 'panRight', label: 'Pan east', group: 'Camera', key: 'd' },
  { id: 'battleEnd', label: 'End battle turn', group: 'Battle', key: 'e' },
  { id: 'battleDefend', label: 'Entrench', group: 'Battle', key: 'd' },
  { id: 'battleNext', label: 'Next unit', group: 'Battle', key: ' ' },
  { id: 'battleAuto', label: 'Auto / take command', group: 'Battle', key: 'a' },
];

const STORE = 'ages.keys';
let custom: Partial<Record<KeyAction, string>> | null = null;

function load(): Partial<Record<KeyAction, string>> {
  if (custom) return custom;
  try {
    custom = JSON.parse(localStorage.getItem(STORE) ?? '{}') ?? {};
  } catch {
    custom = {};
  }
  return custom!;
}

/** The key bound to an action (lower case; ' ' for the space bar). */
export function keyFor(action: KeyAction): string {
  return load()[action] ?? KEY_ACTIONS.find((a) => a.id === action)!.key;
}

/** Is this key (lower case) bound to that action? Arrow keys always pan as well. */
export function isKey(action: KeyAction, k: string): boolean {
  if (k === keyFor(action)) return true;
  const arrows: Partial<Record<KeyAction, string>> = { panUp: 'arrowup', panDown: 'arrowdown', panLeft: 'arrowleft', panRight: 'arrowright' };
  return arrows[action] === k;
}

export function setKey(action: KeyAction, key: string): void {
  const m = { ...load(), [action]: key };
  custom = m;
  try {
    localStorage.setItem(STORE, JSON.stringify(m));
  } catch {
    /* ignore */
  }
}

export function resetKeys(): void {
  custom = {};
  try {
    localStorage.removeItem(STORE);
  } catch {
    /* ignore */
  }
}

/** A key as people write it. */
export function keyLabel(k: string): string {
  if (k === ' ') return 'Space';
  if (k.startsWith('arrow')) return { arrowup: '↑', arrowdown: '↓', arrowleft: '←', arrowright: '→' }[k] ?? k;
  return k.length === 1 ? k.toUpperCase() : k[0].toUpperCase() + k.slice(1);
}

/** Actions in the same group sharing a key (to warn about). */
export function clashes(): Set<KeyAction> {
  const out = new Set<KeyAction>();
  for (const a of KEY_ACTIONS) for (const b of KEY_ACTIONS) {
    if (a.id >= b.id) continue;
    const sameScreen = (a.group === 'Battle') === (b.group === 'Battle');
    if (sameScreen && keyFor(a.id) === keyFor(b.id)) {
      out.add(a.id);
      out.add(b.id);
    }
  }
  return out;
}
