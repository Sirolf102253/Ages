import { beforeEach, describe, expect, it } from 'vitest';
import { clashes, isKey, KEY_ACTIONS, keyFor, keyLabel, resetKeys, setKey } from '../src/ui/keymap';

describe('key map', () => {
  beforeEach(() => resetKeys());

  it('starts on the defaults, with no clashes on one screen', () => {
    for (const a of KEY_ACTIONS) expect(keyFor(a.id)).toBe(a.key);
    // D pans east on the map and entrenches in battle: different screens, no clash.
    expect(keyFor('panRight')).toBe(keyFor('battleDefend'));
    expect(clashes().size).toBe(0);
  });

  it('rebinds an action, keeps the arrows panning, and resets', () => {
    setKey('endTurn', 'n');
    expect(isKey('endTurn', 'n')).toBe(true);
    expect(isKey('endTurn', 'enter')).toBe(false);
    setKey('panUp', 'i');
    expect(isKey('panUp', 'i')).toBe(true);
    expect(isKey('panUp', 'arrowup')).toBe(true);
    expect(isKey('panUp', 'w')).toBe(false);
    resetKeys();
    expect(keyFor('endTurn')).toBe('enter');
    expect(keyFor('panUp')).toBe('w');
  });

  it('marks two actions on the same screen sharing a key', () => {
    setKey('research', 'f');
    expect([...clashes()].sort()).toEqual(['foundCity', 'research']);
    setKey('battleNext', 'f');
    // A battle key may share with a map key.
    expect(clashes().has('battleNext')).toBe(false);
  });

  it('names keys as people write them', () => {
    expect(keyLabel(' ')).toBe('Space');
    expect(keyLabel('enter')).toBe('Enter');
    expect(keyLabel('arrowleft')).toBe('←');
    expect(keyLabel('q')).toBe('Q');
  });
});
