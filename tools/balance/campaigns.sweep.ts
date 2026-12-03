/**
 * Campaign sweep: the AI plays every campaign chapter from the player's seat,
 * a few runs each, and the table says how often and how soon it wins.
 *
 * The AI plays its usual game, pointed at the rivals the orders name (their
 * towns count for more, Rifts toward their world too, and it knows where
 * their towns are, as the objectives show them on the map). It stands in
 * for a fair but unsubtle player: a chapter it never wins may be too hard
 * or too tight for its deadline, and one it wins in a handful of seasons
 * may be too easy. Writes tools/balance/results-campaigns.json.
 *
 *   npx vitest run --config tools/balance/vitest.config.ts campaigns
 *   SWEEP_RUNS=6 SWEEP_CAMPAIGN=deep_engine npx vitest run --config tools/balance/vitest.config.ts campaigns
 */
import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { createGame } from '../../src/core/mapgen';
import { runAITurn } from '../../src/core/ai/strategic';
import { endTurn } from '../../src/core/turn';
import { citiesOf } from '../../src/core/state';
import { makeRng } from '../../src/core/rng';
import { CAMPAIGNS } from '../../src/core/data/campaigns';
import { chapterGame } from '../../src/game/campaigns';
import { TEMPERAMENT } from '../../src/core/data/factions';
import { answerProposal } from '../../src/core/diplomacy';
import { objectiveTowns } from '../../src/core/campaign';

const RUNS = Number(process.env.SWEEP_RUNS ?? 4);
const ONLY = process.env.SWEEP_CAMPAIGN?.split(',');

interface Run { won: boolean; turn: number; done: number; total: number; towns: number; alive: boolean }

it('campaign sweep', () => {
  const t0 = Date.now();
  const rows: { campaign: string; chapter: string; title: string; deadline: number | null; runs: Run[] }[] = [];
  for (const c of CAMPAIGNS) {
    if (ONLY && !ONLY.includes(c.id)) continue;
    for (const ch of c.chapters) {
      const runs: Run[] = [];
      for (let r = 0; r < RUNS; r++) {
        const s = createGame(chapterGame(c.id, ch, null));
        // The same field every run; only the dice differ.
        s.rng = makeRng(ch.map.seed * 97 + r * 7919 + 1);
        const human = s.players.findIndex((p) => !p.isAI);
        // The player's seat stays a person's (objectives count for it), but the AI plays it.
        // It goes after the rivals and towns its orders name, and knows where their towns are (the objectives show them on the map).
        const focus = ch.objectives.flatMap((o) => ('player' in o ? [o.player] : []));
        const goals = objectiveTowns(s);
        // Like a player, it keeps the treaties it starts with and takes peace when it is offered.
        s.players[human].ai = { roles: {}, targets: {}, aggression: Math.min(1.1, 0.75 * TEMPERAMENT[s.players[human].race].aggression), focus, goals, keepsTreaties: true };
        for (const f of focus) for (const id of s.campaign!.startCities[f] ?? []) {
          const town = s.cities[id];
          if (town) s.players[human].explored[town.plane][town.tile] = 1;
        }
        const limit = ch.deadline ?? 160;
        while (s.winner == null && s.turn <= limit + 1) {
          if (s.currentPlayer === human) for (const pr of [...(s.proposals ?? [])]) if (pr.to === human) answerProposal(s, pr.id, pr.kind === 'peace' && !focus.includes(pr.from) && !goals.some((id) => s.cities[id]?.owner === pr.from));
          runAITurn(s, s.currentPlayer);
          endTurn(s);
        }
        const cs = s.campaign!;
        runs.push({ won: s.winner === human, turn: s.turn, done: cs.done.filter(Boolean).length, total: cs.done.length, towns: citiesOf(s, human).length, alive: s.players[human].alive });
      }
      rows.push({ campaign: c.id, chapter: ch.id, title: ch.title, deadline: ch.deadline ?? null, runs });
    }
  }
  const table = rows.map((x) => {
    const wins = x.runs.filter((r) => r.won);
    return {
      campaign: x.campaign,
      chapter: x.chapter,
      deadline: x.deadline,
      winRate: +(wins.length / x.runs.length).toFixed(2),
      wonBy: wins.length ? Math.round(wins.reduce((n, r) => n + r.turn, 0) / wins.length) : null,
      objectives: +(x.runs.reduce((n, r) => n + r.done / r.total, 0) / x.runs.length).toFixed(2),
      towns: +(x.runs.reduce((n, r) => n + r.towns, 0) / x.runs.length).toFixed(1),
      fell: x.runs.filter((r) => !r.alive).length,
    };
  });
  writeFileSync('tools/balance/results-campaigns.json', JSON.stringify({ runs: RUNS, seconds: Math.round((Date.now() - t0) / 1000), table, detail: rows }, null, 1));
  process.stdout.write(
    '\ncampaign           chapter                 deadline  win  won-by  objectives  towns  fell\n' +
      table
        .map((t) => `${t.campaign.padEnd(18)} ${t.chapter.padEnd(23)} ${String(t.deadline ?? '-').padStart(8)}  ${t.winRate.toFixed(2)}  ${String(t.wonBy ?? '-').padStart(6)}  ${t.objectives.toFixed(2).padStart(10)}  ${t.towns.toFixed(1).padStart(5)}  ${String(t.fell).padStart(4)}`)
        .join('\n') +
      '\n',
  );
});
