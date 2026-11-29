import { describe, expect, it } from 'vitest';
import { testGame } from './helpers';
import { armiesOf, armyMoves, gridOf, armyAt } from '../src/core/state';
import { findPath, reachableThisTurn, unitTerrainCost } from '../src/core/movement';
import { moveArmy, enterSeam, foundCity, enqueue, setResearch, researchable } from '../src/core/actions';
import { endTurn } from '../src/core/turn';
import { cityYields, playerIncome } from '../src/core/economy';
import { TERRAIN } from '../src/core/data/terrain';
import { UNITS } from '../src/core/data/units';

describe('movement', () => {
  it('terrain costs respect abilities', () => {
    expect(unitTerrainCost(UNITS.electorate_jaeger, TERRAIN.forest)).toBe(2);
    expect(unitTerrainCost(UNITS.albion_fusiliers, TERRAIN.forest)).toBe(3);
    expect(unitTerrainCost(UNITS.albion_fusiliers, TERRAIN.ocean)).toBeNull();
    expect(unitTerrainCost(UNITS.albion_dreadnought, TERRAIN.ocean)).toBe(2);
    expect(unitTerrainCost(UNITS.khem_mummies, TERRAIN.void)).toBe(2);
    expect(unitTerrainCost(UNITS.albion_fusiliers, TERRAIN.void)).toBeNull();
    expect(unitTerrainCost(UNITS.tsardom_rifles, TERRAIN.mountain)).toBe(3);
  });

  it('finds paths and moves armies, spending movement', () => {
    const s = testGame(42);
    const p0 = s.players[0];
    const army = armiesOf(s, p0.id).find((a) => a.units.includes(p0.ascendantId!))!;
    const reach = reachableThisTurn(s, army);
    expect(reach.size).toBeGreaterThan(3);
    const [target] = [...reach.entries()].sort((a, b) => a[1] - b[1]);
    const path = findPath(s, army, target[0])!;
    expect(path.turns.every((t) => t === 0)).toBe(true);
    const before = armyMoves(s, army);
    const res = moveArmy(s, army.id, path.path);
    expect(['arrived', 'merged', 'engage', 'captured']).toContain(res.stop);
    if (res.stop === 'arrived') {
      expect(s.armies[army.id].tile).toBe(target[0]);
      expect(armyMoves(s, army)).toBeLessThan(before);
    }
  });

  it('crosses Seams to another plane', () => {
    const s = testGame(42);
    const p0 = s.players[0];
    const army = armiesOf(s, p0.id).find((a) => a.units.includes(p0.ascendantId!))!;
    const grid = gridOf(s);
    const seam = s.seams.filter((x) => x.planes.includes(army.plane)).sort((a, b) => grid.distance(a.tile, army.tile) - grid.distance(b.tile, army.tile))[0];
    // teleport next to it for the test
    army.tile = seam.tile;
    const other = seam.planes[0] === army.plane ? seam.planes[1] : seam.planes[0];
    if (armyAt(s, other, seam.tile)) return; // occupied — skip
    const r = enterSeam(s, army.id);
    expect('stop' in r && r.stop).toBe('arrived');
    expect(s.armies[army.id].plane).toBe(other);
    // can't cross back the same turn
    const r2 = enterSeam(s, army.id);
    expect('ok' in r2 && r2.ok).toBe(false);
  });
});

describe('economy & turns', () => {
  it('cities yield and grow, production completes', () => {
    const s = testGame(7);
    const p0 = s.players[0];
    const cap = s.cities[p0.capitalId!];
    const y = cityYields(s, cap);
    expect(y.prod).toBeGreaterThan(2);
    expect(y.gold).toBeGreaterThan(0);
    const inc = playerIncome(s, p0);
    expect(inc.gold).toBeGreaterThan(0);
    const startPop = cap.pop;
    const startUnits = Object.values(s.units).filter((u) => u.owner === 0).length;
    for (let i = 0; i < 4 * 12; i++) endTurn(s);
    expect(s.turn).toBeGreaterThan(10);
    expect(cap.pop).toBeGreaterThan(startPop);
    const endUnits = Object.values(s.units).filter((u) => u.owner === 0).length;
    expect(endUnits).toBeGreaterThan(startUnits);
  });

  it('settlers found cities', () => {
    const s = testGame(42);
    const p0 = s.players[0];
    const settlerArmy = armiesOf(s, 0).find((a) => a.units.some((u) => UNITS[s.units[u].def].abilities.includes('settler')))!;
    const grid = gridOf(s);
    // find a valid settle spot at distance >= 4
    let ok = false;
    for (const t of grid.within(settlerArmy.tile, 7)) {
      if (grid.distance(t, settlerArmy.tile) < 5) continue;
      if (TERRAIN[s.planes[settlerArmy.plane].terrain[t]].settle && !armyAt(s, settlerArmy.plane, t) && s.planes[settlerArmy.plane].site[t] < 0) {
        settlerArmy.tile = t;
        const r = foundCity(s, settlerArmy.id);
        if (r.ok) {
          ok = true;
          break;
        }
      }
    }
    expect(ok).toBe(true);
    expect(Object.values(s.cities).filter((c) => c.owner === p0.id).length).toBe(2);
  });

  it('research completes spells', () => {
    const s = testGame(3);
    const p0 = s.players[0];
    const opts = researchable(s, 0);
    expect(opts.length).toBeGreaterThan(3);
    expect(setResearch(s, 0, opts[0].id).ok).toBe(true);
    for (let i = 0; i < 4 * 15; i++) endTurn(s);
    expect(p0.knownSpells).toContain(opts[0].id);
  });

  it('weave tides move wandering seams', () => {
    const s = testGame(11);
    const before = s.seams.filter((x) => !x.anchored).map((x) => x.tile).join(',');
    for (let i = 0; i < 4 * 13; i++) endTurn(s);
    const after = s.seams.filter((x) => !x.anchored).map((x) => x.tile).join(',');
    expect(after).not.toBe(before);
    expect(s.events.some((e) => e.kind === 'tide')).toBe(true);
  });

  it('enqueue validates requirements', () => {
    const s = testGame(3);
    const cap = s.cities[s.players[0].capitalId!];
    expect(enqueue(s, 0, cap.id, { kind: 'unit', id: 'albion_lancers' }).ok).toBe(false);
    expect(enqueue(s, 0, cap.id, { kind: 'building', id: 'stables' }).ok).toBe(true);
    expect(enqueue(s, 0, cap.id, { kind: 'building', id: 'granary' }).ok).toBe(true);
    expect(enqueue(s, 0, cap.id, { kind: 'building', id: 'granary' }).ok).toBe(false);
  });
});
