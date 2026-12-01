import { describe, expect, it } from 'vitest';
import { createGame, PLAYER_COLORS } from '../src/core/mapgen';
import { addUnit, paintTerrain, placeCity, removeCity, removeUnitAt, scenarioProblems, setCityOwner, startScenario, type ScenarioMeta } from '../src/core/scenario';
import { armyAt, cityAt, citiesOf, gridOf } from '../src/core/state';
import { TERRAIN } from '../src/core/data/terrain';
import { validateState } from '../src/core/validate';
import { runAITurn } from '../src/core/ai/strategic';
import { endTurn } from '../src/core/turn';
import { checkObjectives } from '../src/core/campaign';
import { NEUTRAL } from '../src/core/types';
import { transferCity } from '../src/core/cities';

function world() {
  return createGame({ seed: 8, width: 30, height: 20, players: (['albion', 'electorate'] as const).map((race, i) => ({ name: race, race, isAI: i > 0, color: PLAYER_COLORS[i], threads: {} })) });
}

/** A plain land hex on the Surface with nothing on it and nothing next to it. */
function openLand(s: ReturnType<typeof world>): number {
  const g = gridOf(s);
  for (let t = 0; t < g.size; t++) {
    const T = TERRAIN[s.planes[0].terrain[t]];
    if (!T.settle || armyAt(s, 0, t) || s.planes[0].site[t] >= 0) continue;
    if ([t, ...g.neighbors(t)].some((n) => cityAt(s, 0, n) || armyAt(s, 0, n))) continue;
    if (g.neighbors(t).some((n) => g.neighbors(n).some((m) => cityAt(s, 0, m)))) continue;
    return t;
  }
  throw new Error('no open land');
}

describe('the scenario editor', () => {
  it('paints the ground, but never from under a town or an army that could not stand there', () => {
    const s = world();
    const t = openLand(s);
    expect(paintTerrain(s, 0, t, 'forest')).toBeNull();
    expect(s.planes[0].terrain[t]).toBe('forest');
    expect(paintTerrain(s, 0, t, 'cavern')).toMatch(/another world/);
    const cap = s.cities[s.players[0].capitalId!];
    expect(paintTerrain(s, 0, cap.tile, 'ocean')).toMatch(/stands here/);
    // A town beside new water becomes a port.
    const g = gridOf(s);
    const shore = g.neighbors(cap.tile).find((n) => !armyAt(s, 0, n) && s.planes[0].site[n] < 0 && !cityAt(s, 0, n))!;
    const was = s.planes[0].terrain[shore];
    expect(paintTerrain(s, 0, shore, 'shallows')).toBeNull();
    expect(cap.coastal).toBe(true);
    paintTerrain(s, 0, shore, was);
    expect(validateState(s)).toEqual([]);
  });

  it('founds, hands over and razes towns, keeping every Power a capital', () => {
    const s = world();
    const t = openLand(s);
    expect(placeCity(s, 0, t, NEUTRAL)).toBeNull();
    const town = cityAt(s, 0, t)!;
    expect(town.owner).toBe(NEUTRAL);
    expect(placeCity(s, 0, gridOf(s).neighbors(t)[0], 0)).toMatch(/Too close|settled|site|army/);
    expect(setCityOwner(s, town, 1)).toBeNull();
    expect(town.owner).toBe(1);
    // The Electorate's capital may not go while it is their only other town... it has two now.
    const cap1 = s.cities[s.players[1].capitalId!];
    expect(removeCity(s, cap1)).toBeNull();
    const next = s.players[1].capitalId!;
    expect(next).not.toBe(cap1.id);
    expect(s.cities[next].owner).toBe(1);
    for (const c of citiesOf(s, 1).filter((x) => x.id !== town.id)) removeCity(s, c);
    expect(removeCity(s, town)).toMatch(/at least one town/);
    expect(validateState(s)).toEqual([]);
  });

  it('places units only where they can stand, never more than a stack, never on another’s ground', () => {
    const s = world();
    const t = openLand(s);
    expect(addUnit(s, 0, t, 0, 'albion_fusiliers')).toBeNull();
    expect(armyAt(s, 0, t)!.units).toHaveLength(1);
    expect(addUnit(s, 0, t, 1, 'electorate_grenadiers')).toMatch(/Another Power/);
    const sea = s.planes[0].terrain.findIndex((x) => TERRAIN[x].water && !armyAt(s, 0, s.planes[0].terrain.indexOf(x)));
    if (sea >= 0) expect(addUnit(s, 0, sea, 0, 'albion_fusiliers')).toMatch(/cannot stand/);
    for (let i = 0; i < 7; i++) addUnit(s, 0, t, 0, 'albion_riflemen');
    expect(addUnit(s, 0, t, 0, 'albion_riflemen')).toMatch(/at most/);
    expect(removeUnitAt(s, 0, t)).toBeNull();
    expect(armyAt(s, 0, t)!.units).toHaveLength(7);
    const asc = Object.values(s.armies).find((a) => a.units.includes(s.players[0].ascendantId!))!;
    for (let i = 0; i < 10; i++) removeUnitAt(s, 0, asc.tile);
    expect(s.players[0].ascendantId).not.toBeNull();
    expect(validateState(s)).toEqual([]);
  });

  it('a finished scenario plays from its first season, with its own objectives', () => {
    const s = world();
    const meta: ScenarioMeta = { id: 'test', title: '', briefing: 'Take the capital.', objectives: [{ kind: 'capital', player: 1, text: 'Take the Electoral capital' }], deadline: 60 };
    expect(scenarioProblems(s, meta)).toContain('Give the scenario a title.');
    meta.title = 'The Test';
    expect(scenarioProblems(s, meta)).toEqual([]);
    const play = startScenario(s, meta);
    expect(play).not.toBe(s);
    expect(play.campaign).toMatchObject({ campaign: 'scenario', chapter: 'test', title: 'The Test', deadline: 60 });
    expect(play.players[0].explored[0].some((x) => x === 1)).toBe(true);
    // Handing the human the Electoral capital wins it.
    const cap = play.cities[play.players[1].capitalId!];
    transferCity(play, cap, 0);
    checkObjectives(play, 0);
    expect(play.winner).toBe(0);
    // Without objectives it is the ordinary game, and it runs.
    const free = startScenario(s, { ...meta, objectives: [] });
    expect(free.campaign).toBeUndefined();
    for (let i = 0; i < 6; i++) {
      runAITurn(free, free.currentPlayer);
      endTurn(free);
    }
    expect(validateState(free)).toEqual([]);
    expect(citiesOf(free, 1).length).toBeGreaterThan(0);
  });
});
