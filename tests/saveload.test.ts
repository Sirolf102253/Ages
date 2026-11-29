import { describe, expect, it } from 'vitest';
import { testGame } from './helpers';
import { endTurn } from '../src/core/turn';
import { runAITurn } from '../src/core/ai/strategic';
import type { GameState } from '../src/core/types';

function advance(s: GameState, n: number) {
  for (let i = 0; i < n; i++) {
    runAITurn(s, s.currentPlayer);
    endTurn(s);
  }
}

describe('save / load', () => {
  it('state survives a JSON round trip and replays identically', () => {
    const a = testGame(99, ['aldermen', 'emberkin', 'lumari'], true);
    advance(a, 30);
    const b = JSON.parse(JSON.stringify(a)) as GameState;
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    advance(a, 24);
    advance(b, 24);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  }, 60000);
});
