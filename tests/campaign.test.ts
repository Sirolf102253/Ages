import { describe, expect, it } from 'vitest';
import { canUnitStand } from '../src/core/movement';
import { raceUnits } from '../src/core/data/units';
import { TERRAIN } from '../src/core/data/terrain';
import { gridOf } from '../src/core/state';
import { relation } from '../src/core/diplomacy';
import { CAMPAIGNS } from '../src/core/data/campaigns';
import { createGame } from '../src/core/mapgen';
import { chapterGame } from '../src/game/campaigns';
import { validateState } from '../src/core/validate';
import { campaignRetinueCap, checkObjectives, retinueOf, rules } from '../src/core/campaign';
import { researchProblem } from '../src/core/actions';
import { buildingProblem, transferCity, unitProblem } from '../src/core/cities';
import { UNITS } from '../src/core/data/units';
import { citiesOf } from '../src/core/state';
import { endTurn } from '../src/core/turn';
import { runAITurn } from '../src/core/ai/strategic';
import { newHero } from '../src/core/heroes';
import { gameDate } from '../src/core/calendar';

describe('campaigns', () => {
  for (const camp of CAMPAIGNS) {
    for (const ch of camp.chapters) {
      it(`${camp.name}: ${ch.title} builds a sound opening`, () => {
        const s = createGame(chapterGame(camp.id, ch, null));
        expect(validateState(s)).toEqual([]);
        const human = s.players.findIndex((p) => !p.isAI);
        expect(human).toBe(ch.players.findIndex((p) => p.human));
        expect(s.campaign?.chapter).toBe(ch.id);
        expect(gameDate(s, 1)).toBe(ch.date);
        const r = rules(s);
        if (!r.otherWorlds) expect(s.seams).toHaveLength(0);
        if (!r.greatWork) expect(Object.values(s.sites).some((x) => x.kind === 'keystone')).toBe(false);
        if (!r.spells) {
          expect(s.players.every((p) => p.knownSpells.length === 0)).toBe(true);
          expect(researchProblem(s, human, 'restorative_aether')).toMatch(/not yet known/);
        }
        if (!r.diplomacy) expect(Object.values(s.diplomacy).every((x) => x.stance === 'war')).toBe(true);
        for (const op of ch.setup) {
          if (op.op === 'cities') expect(citiesOf(s, op.player).length).toBeGreaterThanOrEqual(1 + Math.min(op.count, 1));
        }
      });
    }
  }

  it('the first chapter allows only the first rank of troops, and no fleets or rails', () => {
    const ch = CAMPAIGNS[0].chapters[0];
    const s = createGame(chapterGame('iron_century', ch, null));
    const city = citiesOf(s, 0)[0];
    const r = rules(s);
    expect(unitProblem(city, UNITS.albion_lancers, r)).toMatch(/chapter/);
    expect(buildingProblem({ ...city, coastal: true }, 'navalyard', r)).toMatch(/chapter/);
    expect(buildingProblem(city, 'station', r)).toMatch(/chapter/);
  });

  it('taking the towns wins the chapter; running out of time loses it', () => {
    const ch = CAMPAIGNS[0].chapters[0];
    const s = createGame(chapterGame('iron_century', ch, newHero('Major Test', 'aic11', 'officer')));
    expect(s.units[s.players[0].ascendantId!].hero?.name).toBe('Major Test');
    expect(s.players[0].name).toBe('Major Test');
    checkObjectives(s, 0);
    expect(s.winner).toBeNull();
    const theirs = s.campaign!.startCities[1].slice(0, 2);
    for (const id of theirs) transferCity(s, s.cities[id], 0);
    checkObjectives(s, 0);
    expect(s.campaign!.done).toEqual([true]);
    expect(s.winner).toBe(0);
    expect(s.victory).toBe('chapter');

    const s2 = createGame(chapterGame('iron_century', ch, null));
    s2.turn = ch.deadline! + 1;
    checkObjectives(s2, 0);
    expect(s2.winner).toBe(1);
  });

  it('the Lightless Sea is fought on the shore of a broad black sea, with Undermere’s capital on it', () => {
    const camp = CAMPAIGNS.find((c) => c.id === 'lightless_sea')!;
    expect(camp.chapters).toHaveLength(4);
    for (const ch of camp.chapters) {
      const s = createGame(chapterGame(camp.id, ch, null));
      const t = s.planes[1].terrain;
      const sea = t.filter((x) => x === 'undersea').length / t.filter((x) => x !== 'bedrock').length;
      expect(sea, ch.id).toBeGreaterThan(0.12);
      const cap = s.cities[s.players[0].capitalId!];
      expect(cap.race).toBe('undermere');
      expect(cap.plane).toBe(1);
      expect(cap.coastal, ch.id).toBe(true);
    }
  });

  it('the naval chapter on the Lightless Sea plays out under the AI', () => {
    const ch = CAMPAIGNS.find((c) => c.id === 'lightless_sea')!.chapters[1];
    const s = createGame(chapterGame('lightless_sea', ch, null));
    for (const p of s.players) p.isAI = true;
    for (const p of s.players) p.ai ??= { roles: {}, targets: {}, aggression: 0.8 };
    let errs: string[] = [];
    while (s.turn <= 40 && s.winner == null) {
      runAITurn(s, s.currentPlayer);
      const e = validateState(s);
      if (e.length && !errs.length) errs = e.slice(0, 4);
      endTurn(s);
    }
    expect(errs).toEqual([]);
    expect(citiesOf(s, 0).length).toBeGreaterThan(0);
  }, 90000);

  it('the Beiyang Fleet chapter plays out under the AI, among the islands', () => {
    const ch = CAMPAIGNS.find((c) => c.id === 'mandate')!.chapters[1];
    const s = createGame(chapterGame('mandate', ch, null));
    expect(s.landform).toBe('archipelago');
    for (const p of s.players) p.isAI = true;
    for (const p of s.players) p.ai ??= { roles: {}, targets: {}, aggression: 0.8 };
    let errs: string[] = [];
    while (s.turn <= 40 && s.winner == null) {
      runAITurn(s, s.currentPlayer);
      const e = validateState(s);
      if (e.length && !errs.length) errs = e.slice(0, 4);
      endTurn(s);
    }
    expect(errs).toEqual([]);
  }, 90000);

  it('the Bureau of Rites opens a Rift down to the Tsardom’s capital', () => {
    const ch = CAMPAIGNS.find((c) => c.id === 'mandate')!.chapters[2];
    const s = createGame(chapterGame('mandate', ch, null));
    const tsar = s.players.find((p) => p.race === 'tsardom')!;
    expect(s.cities[tsar.capitalId!].plane).toBe(1);
    expect(s.cities[s.players[0].capitalId!].plane).toBe(0);
    expect(s.seams.some((x) => x.planes.includes(0) && x.planes.includes(1))).toBe(true);
    expect(s.diplomacy).toBeTruthy();
  });

  it('Blood and Iron runs to the Great Work, crossing The Iron Century every year', () => {
    const bi = CAMPAIGNS.find((c) => c.id === 'blut_und_eisen')!;
    const ic = CAMPAIGNS.find((c) => c.id === 'iron_century')!;
    expect(bi.chapters.length).toBe(6);
    for (const ch of bi.chapters) {
      expect(ch.players.find((p) => p.human)?.race).toBe('electorate');
      expect(ic.chapters.some((x) => x.year === ch.year)).toBe(true);
    }
  });

  it('the Republic goes up through the Rifts against the Martians, at peace with Albion', () => {
    const camp = CAMPAIGNS.find((c) => c.id === 'republic_of_lights')!;
    expect(createGame(chapterGame(camp.id, camp.chapters[1], null)).landform).toBe('lakeland');
    const s = createGame(chapterGame(camp.id, camp.chapters[2], null));
    const mars = s.players.find((p) => p.race === 'mars')!;
    expect(s.cities[mars.capitalId!].plane).toBe(2);
    expect(s.seams.some((x) => x.planes.includes(0) && x.planes.includes(2))).toBe(true);
    const albion = s.players.find((p) => p.race === 'albion')!;
    expect(relation(s, 0, albion.id)?.stance).toBe('peace');
  });

  it('a chapter plays out under the AI without breaking', () => {
    const ch = CAMPAIGNS[0].chapters[1];
    const s = createGame(chapterGame('iron_century', ch, null));
    for (const p of s.players) p.isAI = true;
    for (const p of s.players) p.ai ??= { roles: {}, targets: {}, aggression: 0.8 };
    let errs: string[] = [];
    while (s.turn <= 30 && s.winner == null) {
      runAITurn(s, s.currentPlayer);
      const e = validateState(s);
      if (e.length && !errs.length) errs = e.slice(0, 4);
      endTurn(s);
    }
    expect(errs).toEqual([]);
    expect(s.seams).toHaveLength(0);
  }, 60000);

  it('the hero’s veterans march into the next chapter', () => {
    const camp = CAMPAIGNS[0];
    const hero = newHero('Lady Test', 'aic11', 'officer', { cha: 2 });
    hero.level = 8;
    const s = createGame(chapterGame(camp.id, camp.chapters[0], hero));
    const human = s.players.findIndex((p) => !p.isAI);
    const army = Object.values(s.armies).find((a) => a.units.includes(s.players[human].ascendantId!))!;
    for (const id of army.units) if (!s.units[id].hero) s.units[id].xp = 20 + id;
    const vets = retinueOf(s, human);
    expect(vets.length).toBe(Math.min(campaignRetinueCap(hero), army.units.length - 1));
    expect(vets[0].xp).toBeGreaterThanOrEqual(vets[vets.length - 1].xp);
    const next = createGame(chapterGame(camp.id, camp.chapters[1], hero, vets));
    const h2 = next.players.findIndex((p) => !p.isAI);
    const a2 = Object.values(next.armies).find((a) => a.units.includes(next.players[h2].ascendantId!))!;
    const carried = a2.units.map((id) => next.units[id]).filter((u) => u.xp >= 20);
    expect(carried.map((u) => u.def).sort()).toEqual(vets.map((v) => v.def).sort());
    expect(validateState(next)).toEqual([]);
  });
});

describe('every chapter can be won', () => {
  /**
   * From the human's capital, on foot with first-rank troops (and by ship
   * where the chapter has fleets, and through Rifts where it opens the other
   * worlds), can the towns the objectives name be reached?
   */
  for (const camp of CAMPAIGNS) for (const ch of camp.chapters) {
    const targets = ch.objectives.filter((o) => o.kind === 'capital' || o.kind === 'take' || o.kind === 'eliminate');
    if (!targets.length) continue;
    it(`${camp.name}: ${ch.title}`, () => {
      const s = createGame(chapterGame(camp.id, ch, null));
      const r = rules(s);
      const human = s.players.findIndex((p) => !p.isAI);
      const foot = raceUnits(s.players[human].race).find((d) => d.tier === 1 && !d.abilities.includes('settler'))!;
      const g = gridOf(s);
      const key = (pl: number, t: number) => pl * g.size + t;
      const cap = s.cities[s.players[human].capitalId!];
      const seen = new Set([key(cap.plane, cap.tile)]);
      const q: [number, number][] = [[cap.plane, cap.tile]];
      while (q.length) {
        const [pl, t] = q.pop()!;
        const next: [number, number][] = g.neighbors(t).map((n) => [pl, n]);
        if (r.otherWorlds) for (const sm of s.seams) if (sm.tile === t && sm.planes.includes(pl as 0 | 1 | 2)) next.push([sm.planes[0] === pl ? sm.planes[1] : sm.planes[0], t]);
        for (const [np, nt] of next) {
          if (seen.has(key(np, nt))) continue;
          const T = TERRAIN[s.planes[np].terrain[nt]];
          if (!canUnitStand(foot, T) && !(r.navy && T.water)) continue;
          seen.add(key(np, nt));
          q.push([np, nt]);
        }
      }
      for (const o of targets) {
        const p = (o as { player: number }).player;
        const theirs = (s.campaign!.startCities[p] ?? []).map((id) => s.cities[id]).filter(Boolean);
        const reach = theirs.filter((c) => seen.has(key(c.plane, c.tile)));
        const need = o.kind === 'take' ? o.count : o.kind === 'capital' ? 1 : theirs.length;
        if (o.kind === 'capital') expect(reach.map((c) => c.id), o.text).toContain(s.players[p].capitalId);
        else expect(reach.length, o.text).toBeGreaterThanOrEqual(need);
      }
    });
  }
});

describe('an AI with its orders', () => {
  /** Play a chapter with the AI in the player's seat; `focus` points it at the rivals the orders name. */
  const autopilot = (campaign: string, chapter: string, focus: boolean, turns: number) => {
    const ch = CAMPAIGNS.find((c) => c.id === campaign)!.chapters.find((x) => x.id === chapter)!;
    const s = createGame(chapterGame(campaign, ch, null));
    const human = s.players.findIndex((p) => !p.isAI);
    const rivals = ch.objectives.flatMap((o) => ('player' in o ? [o.player] : []));
    s.players[human].ai = { roles: {}, targets: {}, aggression: 0.8, focus: focus ? rivals : undefined };
    for (const f of rivals) for (const id of s.campaign!.startCities[f] ?? []) s.players[human].explored[s.cities[id].plane][s.cities[id].tile] = 1;
    while (s.winner == null && s.turn <= turns) {
      runAITurn(s, s.currentPlayer);
      endTurn(s);
    }
    return { won: s.winner === human, turn: s.turn };
  };

  it('goes after the towns its orders name, and wins The Kiel Affair well inside the deadline', () => {
    const r = autopilot('iron_century', 'kiel', true, 45);
    expect(r.won).toBe(true);
    expect(r.turn).toBeLessThan(30);
  }, 60_000);
});
