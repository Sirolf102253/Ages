import { describe, expect, it } from 'vitest';
import { createGame } from '../src/core/mapgen';
import { armyPower, runAITurn } from '../src/core/ai/strategic';
import { testGame } from './helpers';
import { createCity } from '../src/core/cities';
import { cityYields } from '../src/core/economy';
import { TERRAIN } from '../src/core/data/terrain';
import { armiesOf, armyAt, armyUnits, cityAt, createArmy, createUnit, gridOf } from '../src/core/state';
import { endTurn } from '../src/core/turn';
import { makeRng } from '../src/core/rng';
import { hasAbility, unitDef, unitPower } from '../src/core/data/units';
import { CAMPAIGNS } from '../src/core/data/campaigns';
import { TEMPERAMENT } from '../src/core/data/factions';
import { chapterGame } from '../src/game/campaigns';
import { objectiveTowns } from '../src/core/campaign';
import type { GameState } from '../src/core/types';

/** A campaign chapter with the AI in the player's seat, as the campaign sweep plays it. */
function standIn(campaign: string, chapter: string, run = 0): { s: GameState; human: number } {
  const c = CAMPAIGNS.find((x) => x.id === campaign)!;
  const ch = c.chapters.find((x) => x.id === chapter)!;
  const s = createGame(chapterGame(c.id, ch, null));
  s.rng = makeRng(ch.map.seed * 97 + run * 7919 + 1);
  const human = s.players.findIndex((p) => !p.isAI);
  const focus = ch.objectives.flatMap((o) => ('player' in o ? [o.player] : []));
  s.players[human].ai = { roles: {}, targets: {}, aggression: Math.min(1.1, 0.75 * TEMPERAMENT[s.players[human].race].aggression), focus, goals: objectiveTowns(s), keepsTreaties: true };
  for (const f of focus) for (const id of s.campaign!.startCities[f] ?? []) {
    const town = s.cities[id];
    if (town) s.players[human].explored[town.plane][town.tile] = 1;
  }
  return { s, human };
}

describe('strategic AI', () => {
  it('does not shuttle back and forth through a Rift', () => {
    // Vril Ascendant: Agartha's target is on the Surface. Armies used to cross,
    // find the Rift home cheaper than anything in sight, and cross back, every season.
    const { s, human } = standIn('coming_race', 'vril_ascendant');
    const crossings = new Map<number, number>();
    const plane = new Map<number, number>();
    while (s.turn <= 40 && s.winner == null) {
      runAITurn(s, s.currentPlayer);
      if (s.currentPlayer === human) for (const a of armiesOf(s, human)) {
        for (const u of a.units) {
          if (plane.has(u) && plane.get(u) !== a.plane) crossings.set(u, (crossings.get(u) ?? 0) + 1);
          plane.set(u, a.plane);
        }
      }
      endTurn(s);
    }
    const most = Math.max(0, ...crossings.values());
    expect(most).toBeLessThanOrEqual(3);
  }, 120_000);

  it('raises regiments, not troopships, and sends them out of town', () => {
    // The Lamp-Oil Wars: Undermere's best "regiment" used to be its own packet,
    // so it built troopship after troopship and never an army to put in them.
    const { s, human } = standIn('lightless_sea', 'lamp_oil');
    let ships = 0;
    let fielded = 0;
    while (s.turn <= 45 && s.winner == null) {
      runAITurn(s, s.currentPlayer);
      endTurn(s);
      ships = Math.max(ships, Object.values(s.units).filter((u) => u.owner === human && hasAbility(unitDef(u.def), 'transport')).length);
      const field = armiesOf(s, human).filter((a) => !cityAt(s, a.plane, a.tile) && armyUnits(s, a).every((u) => !hasAbility(unitDef(u.def), 'naval')));
      fielded = Math.max(fielded, field.reduce((n, a) => n + a.units.length, 0));
    }
    expect(ships).toBeLessThanOrEqual(3);
    expect(fielded).toBeGreaterThanOrEqual(6);
  }, 120_000);

  it('invests a walled town it cannot yet storm, and storms it once the walls are down', () => {
    const s = testGame(77);
    s.players[0].ai = { roles: {}, targets: {}, aggression: 0.75 };
    const g = gridOf(s);
    const terr = s.planes[0].terrain;
    const open = (t: number) => TERRAIN[terr[t]].settle && TERRAIN[terr[t]].defense === 0 && !armyAt(s, 0, t) && !cityAt(s, 0, t) && s.planes[0].site[t] < 0 && !s.seams.some((x) => x.tile === t);
    let tile = -1;
    for (let t = 0; t < g.size && tile < 0; t++) {
      if (!open(t) || Object.values(s.cities).some((c) => c.plane === 0 && g.distance(c.tile, t) < 7)) continue;
      if (g.within(t, 3).filter(open).length >= 20) tile = t;
    }
    expect(tile).toBeGreaterThanOrEqual(0);
    const town = createCity(s, { owner: 3, plane: 0, tile, race: 'electorate', name: 'Teststadt', capital: false, pop: 4 });
    town.buildings.push('walls');
    createArmy(s, 3, 0, tile, [0, 1, 2, 3].map(() => createUnit(s, 'electorate_grenadiers', 3).id));
    // It knows the country round the town, and nothing of the rest of the map.
    s.players[0].explored[0].fill(0);
    for (const t of g.within(tile, 6)) s.players[0].explored[0][t] = 1;
    // A field army a little too weak to storm the Bastion, strong enough once it is battered.
    const garrison = armyPower(s, armyAt(s, 0, tile)!);
    const walled = garrison * (1 + cityYields(s, town).defense * 0.12);
    const fus = unitPower(unitDef('albion_fusiliers'));
    const n = Math.round((walled * 0.85) / fus);
    const camp = g.within(tile, 3).find((t) => g.distance(t, tile) === 3 && open(t))!;
    const army = createArmy(s, 0, 0, camp, Array.from({ length: n }, () => createUnit(s, 'albion_fusiliers', 0).id));
    expect(estimate(armyPower(s, army), walled)).toBeLessThan(0.5);
    let invested = 0;
    for (let i = 0; i < 80 && town.owner === 3; i++) {
      if (s.currentPlayer === 0) runAITurn(s, 0);
      const a = s.armies[army.id];
      if (a && g.distance(a.tile, tile) === 1) invested++;
      endTurn(s);
    }
    expect(invested).toBeGreaterThan(0);
    expect(town.owner).toBe(0);
  }, 60_000);
});

/** The AI's odds rule of thumb. */
function estimate(a: number, d: number): number {
  return Math.max(0, Math.min(1, 0.5 + (Math.log(a / d) / Math.log(3)) * 0.5));
}
