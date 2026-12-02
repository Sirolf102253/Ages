/**
 * Balance sweep: many AI-only games among random nations, and how each nation
 * fares. Writes tools/balance/results-<seed>.json and prints a table.
 *
 *   npx vitest run --config tools/balance/vitest.config.ts
 *   SWEEP_GAMES=120 SWEEP_TURNS=180 npx vitest run --config tools/balance/vitest.config.ts
 *   SWEEP_WITH=brine SWEEP_GAMES=40 npx vitest run --config tools/balance/vitest.config.ts
 */
import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { createGame, PLAYER_COLORS } from '../../src/core/mapgen';
import { runAITurn } from '../../src/core/ai/strategic';
import { endTurn } from '../../src/core/turn';
import { citiesOf } from '../../src/core/state';
import { makeRng, shuffle } from '../../src/core/rng';
import { RACE_IDS, type RaceId } from '../../src/core/data/races';

const GAMES = Number(process.env.SWEEP_GAMES ?? 72);
const TURNS = Number(process.env.SWEEP_TURNS ?? 150);
const SEED = Number(process.env.SWEEP_SEED ?? 1);

interface Row { games: number; wins: number; alive: number; cities: number; share: number; eliminatedAt: number[] }

it('faction sweep', () => {
  const rows = Object.fromEntries(RACE_IDS.map((r) => [r, { games: 0, wins: 0, alive: 0, cities: 0, share: 0, eliminatedAt: [] } as Row])) as Record<RaceId, Row>;
  const rng = makeRng(SEED * 7919);
  const t0 = Date.now();
  const games: unknown[] = [];
  for (let g = 0; g < GAMES; g++) {
    // Each nation takes its turn at the table in rotation, so every one appears about as often.
    let races = shuffle(rng, [...RACE_IDS]).slice(0, 4) as RaceId[];
    // SWEEP_WITH=brine puts one nation at every table (for a close look at it).
    const fixed = process.env.SWEEP_WITH as RaceId | undefined;
    if (fixed && !races.includes(fixed)) races = [fixed, ...races.slice(0, 3)];
    const s = createGame({
      seed: SEED * 1000 + g, width: 44, height: 30,
      players: races.map((race, i) => ({ name: race, race, isAI: true, color: PLAYER_COLORS[i], threads: {} })),
    });
    const fell: Record<number, number> = {};
    // Who takes whose towns, and in which world.
    const owner = new Map(Object.values(s.cities).map((c) => [c.id, c.owner]));
    const captures: { from: string; to: string; plane: number; turn: number }[] = [];
    const nameOf = (pid: number) => (pid < 0 ? 'independent' : s.players[pid].race);
    while (s.turn <= TURNS && s.winner == null) {
      runAITurn(s, s.currentPlayer);
      endTurn(s);
      for (const p of s.players) if (!p.alive && fell[p.id] == null) fell[p.id] = s.turn;
      for (const c of Object.values(s.cities)) {
        const was = owner.get(c.id);
        if (was != null && was !== c.owner) captures.push({ from: nameOf(was), to: nameOf(c.owner), plane: c.plane, turn: s.turn });
        owner.set(c.id, c.owner);
      }
    }
    const total = s.players.reduce((n, p) => n + citiesOf(s, p.id).length, 0) || 1;
    s.players.forEach((p) => {
      const r = rows[p.race];
      const c = citiesOf(s, p.id).length;
      r.games++;
      if (s.winner === p.id) r.wins++;
      if (p.alive) r.alive++;
      r.cities += c;
      r.share += c / total;
      if (fell[p.id] != null) r.eliminatedAt.push(fell[p.id]);
    });
    games.push({
      seed: SEED * 1000 + g, races, winner: s.winner, turn: s.turn, cities: s.players.map((p) => citiesOf(s, p.id).length),
      byPlane: s.players.map((p) => [0, 1, 2].map((pl) => citiesOf(s, p.id).filter((c) => c.plane === pl).length)),
      captures,
    });
  }
  const table = RACE_IDS.map((r) => {
    const x = rows[r];
    const n = Math.max(1, x.games);
    return { race: r, games: x.games, winRate: +(x.wins / n).toFixed(2), survival: +(x.alive / n).toFixed(2), cities: +(x.cities / n).toFixed(1), share: +(x.share / n).toFixed(2) };
  }).sort((a, b) => b.share - a.share);
  writeFileSync(`tools/balance/results-${SEED}.json`, JSON.stringify({ games: GAMES, turns: TURNS, seed: SEED, seconds: Math.round((Date.now() - t0) / 1000), table, detail: games }, null, 1));
  // A fair share is a quarter of the table's towns.
  process.stdout.write('\nrace        games  win  alive  towns  share\n' + table.map((t) => `${t.race.padEnd(11)} ${String(t.games).padStart(5)} ${t.winRate.toFixed(2)}  ${t.survival.toFixed(2)}  ${t.cities.toFixed(1).padStart(5)}  ${t.share.toFixed(2)}`).join('\n') + '\n');
});
