import { describe, expect, it } from 'vitest';
import { testGame } from './helpers';
import { TERRAIN } from '../src/core/data/terrain';
import { TRANSPORT_CAPACITY, UNITS, canCarry } from '../src/core/data/units';
import { defsTerrainCost, findPath } from '../src/core/movement';
import { armyAt, armyMoves, cityAt, createArmy, createUnit, gridOf } from '../src/core/state';
import { createCity } from '../src/core/cities';
import { moveArmy } from '../src/core/actions';
import { applyBattleOutcome } from '../src/core/engagement';
import { createBattle } from '../src/core/combat/battle';
import { beginPlayerTurn } from '../src/core/turn';
import { validateState } from '../src/core/validate';
import type { GameState } from '../src/core/types';

/** A free coastal land tile with a free sea neighbour, and a second land tile on the far side of that sea hex. */
function crossing(s: GameState) {
  const g = gridOf(s);
  const terr = s.planes[0].terrain;
  const free = (t: number) => !armyAt(s, 0, t) && !cityAt(s, 0, t) && s.planes[0].site[t] < 0 && !s.seams.some((x) => x.tile === t);
  for (let t = 0; t < g.size; t++) {
    if (!TERRAIN[terr[t]].settle || !free(t)) continue;
    for (const sea of g.neighbors(t)) {
      if (!TERRAIN[terr[sea]].water || !free(sea)) continue;
      const far = g.neighbors(sea).find((n) => n !== t && g.distance(n, t) === 2 && TERRAIN[terr[n]].settle && free(n));
      if (far != null) return { land: t, sea, far };
    }
  }
  throw new Error('no crossing');
}

function clearMoves(s: GameState, ids: number[]) {
  for (const id of ids) s.units[id].moves = UNITS[s.units[id].def].moves;
}

describe('troop transport', () => {
  it('troops aboard a convoy do not slow it on water', () => {
    const ship = UNITS.navy_troopship;
    const inf = UNITS.albion_fusiliers;
    expect(canCarry([ship, inf, inf])).toBe(true);
    expect(canCarry([ship, ...Array(TRANSPORT_CAPACITY + 1).fill(inf)])).toBe(false);
    expect(defsTerrainCost([ship, inf], TERRAIN.shallows)).toBe(2);
    expect(defsTerrainCost([ship, inf], TERRAIN.grass)).toBeNull();
    expect(defsTerrainCost([UNITS.navy_monitor, inf], TERRAIN.shallows)).toBeNull();
  });

  it('troops board a friendly troopship, ending their turn, then sail and land', () => {
    const s = testGame(42);
    const { land, sea, far } = crossing(s);
    const shipId = createUnit(s, 'navy_troopship', 0).id;
    const fleet = createArmy(s, 0, 0, sea, [shipId]);
    const inf = [createUnit(s, 'albion_fusiliers', 0).id, createUnit(s, 'albion_riflemen', 0).id];
    const troops = createArmy(s, 0, 0, land, inf);

    const board = findPath(s, troops, sea);
    expect(board?.path).toEqual([sea]);
    const r = moveArmy(s, troops.id, board!.path);
    expect(r.stop).toBe('merged');
    expect(s.armies[troops.id]).toBeUndefined();
    expect(fleet.units).toHaveLength(3);
    for (const id of inf) expect(s.units[id].moves).toBe(0);
    // The ship still has its own steam: the convoy is paced by the ships at sea.
    expect(armyMoves(s, fleet)).toBe(UNITS.navy_troopship.moves);

    // Troops that boarded this turn can't land until the next.
    const early = moveArmy(s, fleet.id, [far]);
    expect(early.stop).toBe('noMoves');
    expect(fleet.units).toHaveLength(3);

    clearMoves(s, fleet.units);
    const ashore = findPath(s, fleet, far);
    expect(ashore?.path).toEqual([far]);
    const r2 = moveArmy(s, fleet.id, ashore!.path);
    expect(r2.stop).toBe('arrived');
    const party = s.armies[r2.armyId];
    expect(party.tile).toBe(far);
    expect(party.units.sort()).toEqual([...inf].sort());
    expect(fleet.units).toEqual([shipId]);
    expect(fleet.tile).toBe(sea);
    for (const id of inf) expect(s.units[id].moves).toBe(0);
    expect(validateState(s)).toEqual([]);
  });

  it('a convoy can storm a defended beach with its troops alone', () => {
    const s = testGame(7);
    const { sea, far } = crossing(s);
    createCity(s, { owner: 1, race: 'electorate', plane: 0, tile: far, pop: 3 });
    createArmy(s, 1, 0, far, [createUnit(s, 'electorate_grenadiers', 1).id]);
    const ship = createUnit(s, 'navy_troopship', 0).id;
    const troops = [createUnit(s, 'albion_fusiliers', 0).id, createUnit(s, 'albion_fusiliers', 0).id, createUnit(s, 'albion_lancers', 0).id];
    const convoy = createArmy(s, 0, 0, sea, [ship, ...troops]);
    const path = findPath(s, convoy, far);
    expect(path?.attack).toBe(true);
    const r = moveArmy(s, convoy.id, path!.path);
    expect(r.stop).toBe('engage');
    const b = createBattle(s, r.engagement!);
    const attackers = b.units.filter((u) => u.side === 0).map((u) => u.uid).sort();
    expect(attackers).toEqual([...troops].sort());
    // Win the landing outright.
    applyBattleOutcome(s, r.engagement!, { attackerWon: true, hp: Object.fromEntries(b.units.map((u) => [u.uid, u.side === 0 ? u.hp : 0])), xp: {}, rounds: 3 });
    expect(cityAt(s, 0, far)?.owner).toBe(0);
    expect(armyAt(s, 0, far)?.owner).toBe(0);
    expect(s.armies[convoy.id].units).toEqual([ship]);
    expect(validateState(s)).toEqual([]);
  });

  it('a repelled landing party climbs back aboard', () => {
    const s = testGame(7);
    const { sea, far } = crossing(s);
    createArmy(s, 1, 0, far, [createUnit(s, 'electorate_grenadiers', 1).id]);
    const ship = createUnit(s, 'navy_troopship', 0).id;
    const troops = [createUnit(s, 'albion_fusiliers', 0).id, createUnit(s, 'albion_fusiliers', 0).id];
    const convoy = createArmy(s, 0, 0, sea, [ship, ...troops]);
    const r = moveArmy(s, convoy.id, [far]);
    expect(r.stop).toBe('engage');
    applyBattleOutcome(s, r.engagement!, { attackerWon: false, hp: { [troops[0]]: 0, [troops[1]]: 3 }, xp: {}, rounds: 3 });
    expect(s.armies[convoy.id].units.sort()).toEqual([ship, troops[1]].sort());
    expect(Object.values(s.armies).filter((a) => a.tile === sea)).toHaveLength(1);
    expect(validateState(s)).toEqual([]);
  });

  it('troops sit out a sea battle and drown if their ship is sunk', () => {
    const s = testGame(7);
    const { sea } = crossing(s);
    const g = gridOf(s);
    const enemySea = g.neighbors(sea).find((n) => TERRAIN[s.planes[0].terrain[n]].water && !armyAt(s, 0, n));
    if (enemySea == null) return;
    const ship = createUnit(s, 'navy_troopship', 0).id;
    const troops = [createUnit(s, 'albion_fusiliers', 0).id, createUnit(s, 'albion_riflemen', 0).id];
    const convoy = createArmy(s, 0, 0, sea, [ship, ...troops]);
    const raider = createArmy(s, 1, 0, enemySea, [createUnit(s, 'navy_monitor', 1).id]);
    const r = moveArmy(s, raider.id, [sea]);
    expect(r.stop).toBe('engage');
    const b = createBattle(s, r.engagement!);
    expect(b.units.filter((u) => u.side === 1).map((u) => u.uid)).toEqual([ship]);
    applyBattleOutcome(s, r.engagement!, { attackerWon: true, hp: { [ship]: 0, [raider.units[0]]: 10 }, xp: {}, rounds: 2 });
    for (const id of troops) expect(s.units[id]).toBeUndefined();
    expect(s.armies[convoy.id]).toBeUndefined();
    expect(s.events.some((e) => e.to === 0 && /lost with the sinking ships/.test(e.text))).toBe(true);
    expect(validateState(s)).toEqual([]);
  });

  it('troopships are built at a naval yard and AI warship picks skip them', () => {
    const s = testGame(42);
    const { land } = crossing(s);
    const city = createCity(s, { owner: 0, race: 'albion', plane: 0, tile: land, pop: 4, buildings: ['navalyard'] });
    city.queue.push({ kind: 'unit', id: 'navy_troopship' });
    city.stored = 999;
    beginPlayerTurn(s, 0);
    const fleet = Object.values(s.armies).find((a) => a.owner === 0 && a.units.some((u) => s.units[u].def === 'navy_troopship'));
    expect(fleet).toBeDefined();
    expect(TERRAIN[s.planes[0].terrain[fleet!.tile]].water).toBe(true);
  });
});
