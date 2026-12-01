import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createEmpire, retinueCap, type EmpireState, type EmpireWorld } from '../src/core/empire';
import { abandonedResult, countryOf, scenarioFor, scenarioResult, settleScenario } from '../src/core/empireScenario';
import { createGame } from '../src/core/mapgen';
import { newHero } from '../src/core/heroes';
import { citiesOf, armyOfUnit } from '../src/core/state';
import { endTurn } from '../src/core/turn';
import { runAITurn } from '../src/core/ai/strategic';
import { validateState } from '../src/core/validate';
import { TERRAIN } from '../src/core/data/terrain';
import { unitDef } from '../src/core/data/units';
import { NATIVES as NATIVE_RACES } from '../src/core/empireScenario';

const world = (JSON.parse(readFileSync('public/empire/world.json', 'utf8')) as { world: EmpireWorld }).world;

function empire(): EmpireState {
  const es = createEmpire({
    seed: world.seed, world, gameSeed: 77, race: 'albion', name: 'Lady Test', color: 0x4a72a8, hero: newHero('Lady Test', 'aic11', 'officer'),
    rivals: [{ race: 'electorate', name: 'Margrave', color: 0xa83a2a }, { race: 'tsardom', name: 'Duchess', color: 0xb89430 }],
  });
  for (const u of es.retinue) if (!u.hero) u.xp = 20;
  return es;
}

/** Stand the hero on a frontier province and pick a neighbour to invade. */
function frontier(es: EmpireState): number {
  for (const q of es.provinces) {
    if (q.owner !== es.human) continue;
    const n = q.neighbors.find((x) => es.provinces[x].owner !== es.human && es.provinces[x].plane === q.plane);
    if (n != null) {
      es.at = q.id;
      return n;
    }
  }
  throw new Error('no frontier');
}

describe('Empire scenarios', () => {
  it('the fixed world is baked: every Power at home in Hesperia', () => {
    expect(world.name).toBe('Hesperia');
    const es = empire();
    expect(es.worldName).toBe('Hesperia');
    expect(es.provinces.length).toBe(world.provinces.length);
    expect(es.provinces[es.powers[0].capital].id).toBe(world.homelands.albion);
  });

  it('invading a province opens a map of its own, in its own world and country, with the hero and retinue alone', () => {
    const es = empire();
    const target = frontier(es);
    const p = es.provinces[target];
    const { opts, link } = scenarioFor(es, target, 'invade');
    expect(link).toMatchObject({ kind: 'invade', prov: target, from: es.at, foe: p.owner });
    const s = createGame(opts);
    expect(s.campaign?.campaign).toBe('empire');
    expect(s.campaign?.objectives[0]).toMatchObject({ kind: 'capital', player: 1 });
    // Both seats in the province's world, named for where the hero came from and the province.
    const mine = s.cities[s.players[0].capitalId!];
    const theirs = s.cities[s.players[1].capitalId!];
    expect(mine.plane).toBe(p.plane);
    expect(theirs.plane).toBe(p.plane);
    expect(mine.name).toBe(es.provinces[es.at].name);
    expect(theirs.name).toBe(p.name);
    // The Luminary is the Empire's hero, marching with the retinue and no one else.
    const asc = s.units[s.players[0].ascendantId!];
    expect(asc.hero?.name).toBe('Lady Test');
    const army = armyOfUnit(s, asc.id)!;
    expect(army.units.map((id) => s.units[id].def).sort()).toEqual(es.retinue.map((u) => (u.hero ? 'ascendant' : u.def)).sort());
    // The province's own country covers much of the land.
    const land = s.planes[p.plane].terrain.filter((t) => !TERRAIN[t].water);
    const share = land.filter((t) => t === (p.terrain === 'mountain' ? 'hills' : p.terrain)).length / land.length;
    expect(share).toBeGreaterThan(0.12);
    expect(validateState(s)).toEqual([]);
  });

  it('independents are led by a lord of the world’s own people, with the province’s monsters', () => {
    const es = empire();
    const neutral = es.provinces.find((q) => q.owner < 0 && q.garrison.length >= 2 && q.plane === 1)!;
    es.at = neutral.neighbors.find((n) => es.provinces[n].plane === 1) ?? es.at;
    const { opts } = scenarioFor(es, neutral.id, 'invade');
    const foe = opts.players[1];
    expect(NATIVE_RACES[1]).toContain(foe.race);
    expect(foe.name).toContain(neutral.name);
    const s = createGame(opts);
    const defs = Object.values(s.units).filter((u) => u.owner === 1).map((u) => u.def);
    for (const g of neutral.garrison) expect(defs).toContain(g.def);
  });

  it('a won scenario takes the province; the hero comes home wiser, with relics and veterans', () => {
    const es = empire();
    const target = frontier(es);
    const { opts, link } = scenarioFor(es, target, 'invade');
    es.battle = link;
    const s = createGame(opts);
    const me = s.players[0];
    const asc = s.units[me.ascendantId!];
    asc.hero!.level = 5;
    asc.hero!.items.trinket = 'pocket_watch';
    me.vault.push('top_hat');
    for (const u of Object.values(s.units)) if (u.owner === 0 && !u.hero) u.xp += 40;
    s.winner = 0;
    const r = scenarioResult(s);
    expect(r.won).toBe(true);
    settleScenario(es, link, r);
    expect(es.provinces[target].owner).toBe(es.human);
    expect(es.at).toBe(target);
    const hero = es.retinue.find((u) => u.hero)!.hero!;
    expect(hero.level).toBe(5);
    expect(hero.items.trinket).toBe('pocket_watch');
    expect(es.vault).toContain('top_hat');
    expect(es.retinue.length).toBeLessThanOrEqual(retinueCap(es));
    expect(es.retinue.filter((u) => !u.hero).every((u) => u.xp >= 40)).toBe(true);
  });

  it('a lost defence gives up the province; a scenario given up is a defeat', () => {
    const es = empire();
    const here = es.provinces[es.at];
    const from = here.neighbors[0];
    es.threat = { from, power: 1, units: [{ def: 'electorate_grenadiers', hp: 20 }, { def: 'electorate_grenadiers', hp: 20 }] };
    const { opts, link } = scenarioFor(es, es.at, 'defend');
    expect(opts.chapter!.objectives[0].kind).toBe('survive');
    const s = createGame(opts);
    expect(s.cities[s.players[0].capitalId!].name).toBe(here.name);
    s.winner = 1;
    const r = scenarioResult(s);
    settleScenario(es, link, r);
    expect(here.owner).toBe(1);
    expect(es.threat).toBeNull();
    // Giving up an invasion: nothing changes hands, but the season is spent.
    const es2 = empire();
    const t2 = frontier(es2);
    const l2 = scenarioFor(es2, t2, 'invade').link;
    const owner = es2.provinces[t2].owner;
    const before = es2.retinue.length;
    settleScenario(es2, l2, abandonedResult(es2, l2));
    expect(es2.provinces[t2].owner).toBe(owner);
    expect(es2.acted).toBe(true);
    expect(es2.retinue.length).toBe(before);
  });

  it('a scenario plays out between two AIs without breaking anything', () => {
    const es = empire();
    const target = frontier(es);
    const { opts, link } = scenarioFor(es, target, 'invade');
    opts.players[0].isAI = true;
    const s = createGame(opts);
    let firstErr: string[] = [];
    while (s.turn <= 40 && s.winner == null) {
      runAITurn(s, s.currentPlayer);
      const errs = validateState(s);
      if (errs.length && !firstErr.length) firstErr = [`turn ${s.turn}`, ...errs.slice(0, 6)];
      endTurn(s);
    }
    expect(firstErr).toEqual([]);
    expect(citiesOf(s, 0).length + citiesOf(s, 1).length).toBeGreaterThan(1);
    const r = scenarioResult(s);
    settleScenario(es, link, r);
    for (const u of es.retinue) expect(unitDef(u.def)).toBeTruthy();
    expect(es.retinue.some((u) => u.hero)).toBe(true);
  }, 120000);
});

describe('scenario country', () => {
  it('provinces are fought over in country like their own, and not all alike', () => {
    const counts = new Map<string, number>();
    for (const p of world.provinces.filter((q) => q.plane === 0)) {
      const { landform } = countryOf(p);
      counts.set(landform!, (counts.get(landform!) ?? 0) + 1);
      if (p.geo?.island) expect(landform).toBe('archipelago');
      if (p.terrain === 'mountain') expect(landform).toBe('highlands');
    }
    expect(counts.size).toBeGreaterThanOrEqual(5);
    const es = empire();
    const target = frontier(es);
    const { opts } = scenarioFor(es, target, 'invade');
    if (es.provinces[target].plane === 0) expect(opts.landform).toBe(countryOf(es.provinces[target]).landform);
    expect(createGame(opts).landform).toBe(opts.landform);
  });
});
