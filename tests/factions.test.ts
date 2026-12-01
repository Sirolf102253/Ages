import { describe, expect, it } from 'vitest';
import { testGame } from './helpers';
import { FACTION_TRAITS, unitCostFor } from '../src/core/data/factions';
import { RACE_IDS } from '../src/core/data/races';
import { UNITS } from '../src/core/data/units';
import { cityYields } from '../src/core/economy';
import { armyAt, armyMaxMoves, cityAt, citiesOf, createArmy, createUnit, gridOf, unitMaxHp } from '../src/core/state';
import { TERRAIN } from '../src/core/data/terrain';
import { makeEngagement } from '../src/core/engagement';
import { battleGrid, battleOutcome, createBattle, effAttack, effDefense, effRangedAttack, getUnit } from '../src/core/combat/battle';
import { cityUnrest } from '../src/core/economy';
import { itemCost } from '../src/core/cities';
import { unitTerrainCost } from '../src/core/movement';
import { beginPlayerTurn } from '../src/core/turn';
import type { GameState } from '../src/core/types';

function pair(s: GameState, plane: 0 | 1 | 2 = 0) {
  const g = gridOf(s);
  const terr = s.planes[plane].terrain;
  const free = (t: number) => TERRAIN[terr[t]].settle && !armyAt(s, plane, t) && !cityAt(s, plane, t) && s.planes[plane].site[t] < 0 && !s.seams.some((x) => x.tile === t);
  for (let t = 0; t < g.size; t++) {
    if (!free(t) || Object.values(s.cities).some((c) => c.plane === plane && g.distance(c.tile, t) < 4)) continue;
    const n = g.neighbors(t).find(free);
    if (n != null) return [t, n];
  }
  throw new Error('no pair');
}

describe('faction traits', () => {
  it('every faction has three traits of its own', () => {
    const all = new Set<string>();
    for (const r of RACE_IDS) {
      expect(FACTION_TRAITS[r]).toHaveLength(3);
      for (const t of FACTION_TRAITS[r]) all.add(t.id);
    }
    expect(all.size).toBe(RACE_IDS.length * 3);
  });

  it('some troops come cheaper to some factions', () => {
    expect(unitCostFor(UNITS.tsardom_rifles, 'tsardom')).toBeLessThan(UNITS.tsardom_rifles.cost);
    expect(unitCostFor(UNITS.navy_monitor, 'albion')).toBe(Math.round(UNITS.navy_monitor.cost * 0.75));
    expect(unitCostFor(UNITS.navy_monitor, 'electorate')).toBe(UNITS.navy_monitor.cost);
    expect(unitCostFor(UNITS.agartha_thunderlizard, 'agartha')).toBe(Math.round(UNITS.agartha_thunderlizard.cost * 0.8));
  });

  it('Albion’s cities earn more gold, the Electorate’s produce more', () => {
    const s = testGame(4, ['albion', 'electorate', 'tsardom', 'khem']);
    const city = citiesOf(s, 2)[0];
    const base = cityYields(s, city);
    s.players[2].race = 'albion';
    expect(cityYields(s, city).gold).toBeCloseTo(base.gold * 1.2, 5);
    s.players[2].race = 'electorate';
    expect(cityYields(s, city).prod).toBeGreaterThan(base.prod);
  });

  it('Krupp steel toughens the Electorate’s guns', () => {
    const s = testGame(4);
    const how = createUnit(s, 'electorate_howitzer', 3);
    expect(unitMaxHp(how)).toBe(UNITS.electorate_howitzer.hp + 2);
  });

  it('the Thin Red Line holds when Albion’s foot stand together', () => {
    const s = testGame(4);
    const [a, d] = pair(s);
    const att = createArmy(s, 0, 0, a, [createUnit(s, 'albion_fusiliers', 0).id, createUnit(s, 'albion_fusiliers', 0).id]);
    createArmy(s, 1, 0, d, [createUnit(s, 'tsardom_rifles', 1).id]);
    const b = createBattle(s, makeEngagement(s, att, 0, d));
    const g = battleGrid();
    const [x, y] = att.units.map((id) => getUnit(b, id)!);
    x.pos = g.index(1, 4);
    y.pos = g.index(1, 5);
    const together = effDefense(b, x);
    y.pos = g.index(5, 1);
    expect(effDefense(b, x)).toBe(together - 1);
  });

  it('Khem’s fallen undead rise again after a victory', () => {
    let risen = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const s = testGame(seed, ['khem', 'albion', 'tsardom', 'electorate']);
      const [a, d] = pair(s, 0);
      const att = createArmy(s, 0, 0, a, [createUnit(s, 'khem_mummies', 0).id, createUnit(s, 'khem_jackals', 0).id]);
      createArmy(s, 1, 0, d, [createUnit(s, 'albion_fusiliers', 1).id]);
      const b = createBattle(s, makeEngagement(s, att, 0, d));
      const m = getUnit(b, att.units[0])!;
      m.alive = false;
      m.hp = 0;
      for (const u of b.units) if (u.side === 1) u.alive = false;
      b.over = true;
      b.winner = 0;
      if (battleOutcome(b).hp[m.uid] === 1) risen++;
    }
    expect(risen).toBeGreaterThan(1);
    expect(risen).toBeLessThan(12);
  });

  it('General Winter bites enemies in the Tsardom’s lands', () => {
    const s = testGame(4, ['tsardom', 'albion', 'khem', 'electorate']);
    const cap = s.cities[s.players[0].capitalId!];
    const g = gridOf(s);
    const tile = g.within(cap.tile, 2).find((t) => TERRAIN[s.planes[cap.plane].terrain[t]].move != null && !armyAt(s, cap.plane, t) && !cityAt(s, cap.plane, t))!;
    const u = createUnit(s, 'albion_fusiliers', 1);
    createArmy(s, 1, cap.plane, tile, [u.id]);
    beginPlayerTurn(s, 0);
    expect(u.hp).toBe(UNITS.albion_fusiliers.hp - 2);
  });

  it('solar barques carry Khem’s armies further in the Aether', () => {
    const s = testGame(4, ['khem', 'albion', 'tsardom', 'electorate']);
    const terr = s.planes[2].terrain;
    const t = terr.findIndex((x) => TERRAIN[x].settle);
    const k = createArmy(s, 0, 2, t, [createUnit(s, 'khem_mummies', 0).id]);
    const o = createArmy(s, 1, 2, t, [createUnit(s, 'khem_mummies', 1).id]);
    expect(armyMaxMoves(s, k)).toBe(armyMaxMoves(s, o) + 3);
  });

  it('the Republic: liberty quiets its cities, its lights earn and see further, and its charges go in harder', () => {
    const s = testGame(4, ['albion', 'electorate', 'tsardom', 'khem']);
    const city = citiesOf(s, 2)[0];
    const base = cityYields(s, city);
    s.players[2].race = 'republic';
    expect(cityYields(s, city).gold).toBeCloseTo(base.gold * 1.15, 5);
    expect(cityUnrest(s, city).parts).toContainEqual(['Liberty, Equality, Fraternity', -10]);
    const [a, d] = pair(s);
    s.players[0].race = 'republic';
    const att = createArmy(s, 0, 0, a, [createUnit(s, 'republic_cuirassiers', 0).id]);
    createArmy(s, 1, 0, d, [createUnit(s, 'electorate_grenadiers', 1).id]);
    const b = createBattle(s, makeEngagement(s, att, 0, d));
    const cav = getUnit(b, att.units[0])!;
    expect(effAttack(b, cav, true)).toBe(effAttack(b, cav) + 3);
  });

  it('the Morlocks: tunnellers in the hills, stronger in the dark, dazzled in daylight, and the Engines turn', () => {
    const s = testGame(4, ['morlock', 'albion', 'tsardom', 'khem']);
    expect(unitTerrainCost(UNITS.morlock_tenders, TERRAIN.mountain)).toBe(3);
    expect(unitTerrainCost(UNITS.albion_fusiliers, TERRAIN.mountain)).toBe(TERRAIN.mountain.move);
    const city = citiesOf(s, 2)[0];
    const base = cityYields(s, city);
    s.players[2].race = 'morlock';
    expect(cityYields(s, city).prod).toBeGreaterThan(base.prod + 0.5);
    for (const plane of [1, 0] as const) {
      const [a, d] = pair(s, plane);
      const att = createArmy(s, 0, plane, a, [createUnit(s, 'morlock_tenders', 0).id]);
      createArmy(s, 1, plane, d, [createUnit(s, 'albion_fusiliers', 1).id]);
      const b = createBattle(s, makeEngagement(s, att, plane, d));
      const u = getUnit(b, att.units[0])!;
      expect(effAttack(b, u) - u.attack).toBe(plane === 1 ? 1 : -1);
    }
  });

  it('the Martians: the red weed grows, the heat-ray burns deeper, and their minds outthink ours', () => {
    const s = testGame(4, ['mars', 'albion', 'tsardom', 'khem']);
    const city = citiesOf(s, 2)[0];
    city.pop = 2;
    const base = cityYields(s, city);
    s.players[2].race = 'mars';
    const y = cityYields(s, city);
    expect(y.lore).toBeCloseTo(base.lore * 1.2, 5);
    if (base.growth > 0) expect(y.growth).toBeGreaterThan(base.growth);
    const terr = s.planes[2].terrain;
    const free = terr.map((_t, i) => i).filter((i) => TERRAIN[terr[i]].settle && !armyAt(s, 2, i) && !cityAt(s, 2, i));
    const g = gridOf(s);
    const a = free.find((t) => g.neighbors(t).some((n) => free.includes(n)))!;
    const d = g.neighbors(a).find((n) => free.includes(n))!;
    const att = createArmy(s, 0, 2, a, [createUnit(s, 'mars_tripod', 0).id]);
    createArmy(s, 1, 2, d, [createUnit(s, 'albion_fusiliers', 1).id]);
    const b = createBattle(s, makeEngagement(s, att, 2, d));
    const t = getUnit(b, att.units[0])!;
    const foe = b.units.find((u) => u.side === 1)!;
    expect(t.ranged!.damage).toBe(UNITS.mars_tripod.ranged!.damage + 1);
    s.players[0].race = 'albion';
    const b2 = createBattle(s, makeEngagement(s, att, 2, d));
    const t2 = getUnit(b2, att.units[0])!;
    expect(effRangedAttack(b, t, foe)).toBe(effRangedAttack(b2, t2, b2.units.find((u) => u.side === 1)!) + 1);
  });

  it('the Dragon Throne: cheap modern works, cheaper walls that fight harder, and talismans against sorcery', () => {
    const s = testGame(4, ['dragon', 'albion', 'tsardom', 'khem']);
    expect(itemCost({ kind: 'building', id: 'walls' }, 'dragon')).toBe(Math.round(itemCost({ kind: 'building', id: 'walls' }, 'albion') * 0.5));
    expect(itemCost({ kind: 'building', id: 'academy' }, 'dragon')).toBe(Math.round(itemCost({ kind: 'building', id: 'academy' }, 'albion') * 0.75));
    const [a, d] = pair(s);
    const att = createArmy(s, 0, 0, a, [createUnit(s, 'dragon_newarmy', 0).id]);
    createArmy(s, 1, 0, d, [createUnit(s, 'albion_fusiliers', 1).id]);
    const b = createBattle(s, makeEngagement(s, att, 0, d));
    expect(getUnit(b, att.units[0])!.resistance).toBe(UNITS.dragon_newarmy.resistance + 2);
  });

  it('under the open sky, those born below or above fight at −1 defence on the Surface', () => {
    const s = testGame(4, ['albion', 'tsardom', 'khem', 'electorate']);
    const [a, d] = pair(s, 0);
    const att = createArmy(s, 1, 0, a, [createUnit(s, 'tsardom_guards', 1).id]);
    createArmy(s, 0, 0, d, [createUnit(s, 'albion_fusiliers', 0).id]);
    const b = createBattle(s, makeEngagement(s, att, 0, d));
    const guard = getUnit(b, att.units[0])!;
    const fus = b.units.find((u) => u.side === 1)!;
    expect(effDefense(b, guard) - guard.defense).toBe(-1);
    expect(effDefense(b, fus) - fus.defense).toBeGreaterThanOrEqual(0);
  });
});
