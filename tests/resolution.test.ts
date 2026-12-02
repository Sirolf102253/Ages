import { describe, expect, it } from 'vitest';
import { ResolutionGovernor } from '../src/render/resolution';

/** Feed a governor frames at a steady rate for some seconds; return the lowest scale seen. */
function run(g: ResolutionGovernor, fps: number, seconds: number): number {
  let low = g.scale;
  for (let i = 0; i < fps * seconds; i++) {
    g.frame(1 / fps);
    low = Math.min(low, g.scale);
  }
  return low;
}

describe('dynamic resolution', () => {
  it('a 50 fps game keeps its full resolution through AI turns and a world being built', () => {
    const g = new ResolutionGovernor();
    for (let turn = 0; turn < 10; turn++) {
      expect(run(g, 50, 20)).toBe(1);
      // The AI thinks between frames: those frames are slow but not the graphics card's doing.
      g.beginBusy();
      run(g, 30, 3);
      g.endBusy();
      // A world built on its first visit: one long frame.
      if (turn === 2) g.frame(0.45);
    }
    expect(g.scale).toBe(1);
  });

  it('a lone long frame or a brief dip does not blur the picture', () => {
    const g = new ResolutionGovernor();
    run(g, 60, 5);
    g.frame(0.6);
    g.frame(0.3);
    run(g, 60, 5);
    run(g, 24, 0.5);
    run(g, 60, 5);
    expect(g.scale).toBe(1);
  });

  it('a card that cannot keep up gives a little resolution, never below the floor, and takes it back', () => {
    const g = new ResolutionGovernor(0.7);
    const low = run(g, 20, 30);
    expect(low).toBeLessThan(1);
    expect(low).toBeGreaterThanOrEqual(0.7);
    run(g, 55, 30);
    expect(g.scale).toBe(1);
    // Software rendering may go lower.
    const sw = new ResolutionGovernor(0.5);
    expect(run(sw, 8, 60)).toBe(0.5);
  });

  it('a 30 fps game is left alone: playable is not a reason to blur', () => {
    const g = new ResolutionGovernor();
    expect(run(g, 31, 60)).toBe(1);
  });
});
