import { describe, expect, it } from 'vitest';
import { Grid, hexCenter, worldToAxial, offsetToAxial } from '../src/core/hex';

describe('hex grid', () => {
  const g = new Grid(10, 8);
  it('round-trips offset/axial', () => {
    for (let i = 0; i < g.size; i++) {
      const a = g.axial(i);
      expect(g.axialToIndex(a.q, a.r)).toBe(i);
    }
  });
  it('has 6 neighbours in the interior, all at distance 1', () => {
    const i = g.index(4, 4);
    const n = g.neighbors(i);
    expect(n.length).toBe(6);
    for (const x of n) expect(g.distance(i, x)).toBe(1);
  });
  it('within(radius) has 1 + 3r(r+1) tiles in the interior', () => {
    const i = g.index(5, 4);
    expect(g.within(i, 1).length).toBe(7);
    expect(g.within(i, 2).length).toBe(19);
  });
  it('maps world centres back to the same hex', () => {
    for (let i = 0; i < g.size; i++) {
      const c = hexCenter(g.col(i), g.row(i));
      expect(g.fromWorld(c.x + 0.3, c.z - 0.3)).toBe(i);
    }
  });
  it('worldToAxial matches offsetToAxial at centres', () => {
    const c = hexCenter(3, 5);
    expect(worldToAxial(c.x, c.z)).toEqual(offsetToAxial(3, 5));
  });
  it('line connects endpoints with unit steps', () => {
    const a = g.index(0, 0);
    const b = g.index(9, 7);
    const l = g.line(a, b);
    expect(l[0]).toBe(a);
    expect(l[l.length - 1]).toBe(b);
    for (let k = 1; k < l.length; k++) expect(g.distance(l[k - 1], l[k])).toBe(1);
  });
});
