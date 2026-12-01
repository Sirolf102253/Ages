import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { BLUE, GOLD, GREEN, HOUSE_COLORS, nationColors, PLAYER_COLORS, RED, colorAllowed } from '../src/core/colors';
import { createGame } from '../src/core/mapgen';
import { createEmpire, type EmpireWorld } from '../src/core/empire';
import { migrateState } from '../src/core/migrate';
import { CAMPAIGNS } from '../src/core/data/campaigns';
import { newHero } from '../src/core/heroes';
import { RACE_IDS, type RaceId } from '../src/core/data/races';

const game = (races: RaceId[], colors: number[]) =>
  createGame({ seed: 5, width: 30, height: 20, players: races.map((race, i) => ({ name: race, race, isAI: i > 0, color: colors[i], threads: {} })) });

describe('banner colours', () => {
  it('Albion is red, the Republic blue and the Electorate yellow, whatever was asked for', () => {
    const s = game(['albion', 'republic', 'electorate', 'khem'], [BLUE, GOLD, RED, RED]);
    expect(s.players.map((p) => p.color).slice(0, 3)).toEqual([RED, BLUE, GOLD]);
    // Khem asked for Albion's red and gets a colour of its own instead.
    expect([RED, BLUE, GOLD]).not.toContain(s.players[3].color);
    expect(new Set(s.players.map((p) => p.color)).size).toBe(4);
  });

  it('the other nations keep their choice, unless it is taken or a house colour', () => {
    expect(nationColors([{ race: 'khem', color: GREEN }, { race: 'tsardom', color: GREEN }, { race: 'mars', color: BLUE }])).toEqual([GREEN, PLAYER_COLORS[4], PLAYER_COLORS[5]]);
    // A house colour goes to someone else only when nothing else is left.
    const many = RACE_IDS.filter((r) => !HOUSE_COLORS[r]).slice(0, 7).map((race) => ({ race, color: GREEN }));
    const out = nationColors(many);
    expect(new Set(out).size).toBe(7);
    expect(out.slice(0, 5).some((c) => [RED, BLUE, GOLD].includes(c))).toBe(false);
    // Two Albions (a civil war): the second takes another colour.
    expect(nationColors([{ race: 'albion', color: RED }, { race: 'albion', color: RED }])[1]).not.toBe(RED);
  });

  it('the picker allows a house nation only its own colour, and the others none of the three', () => {
    expect(PLAYER_COLORS.filter((c) => colorAllowed('albion', c))).toEqual([RED]);
    expect(PLAYER_COLORS.filter((c) => colorAllowed('republic', c))).toEqual([BLUE]);
    expect(PLAYER_COLORS.filter((c) => colorAllowed('electorate', c))).toEqual([GOLD]);
    expect(PLAYER_COLORS.filter((c) => colorAllowed('dragon', c)).length).toBe(PLAYER_COLORS.length - 3);
  });

  it('holds in the campaigns, the Empire and older saved games', () => {
    for (const c of CAMPAIGNS) for (const ch of c.chapters) {
      for (const p of ch.players) if (HOUSE_COLORS[p.race]) expect(p.color).toBe(HOUSE_COLORS[p.race]);
    }
    const world = (JSON.parse(readFileSync('public/empire/world.json', 'utf8')) as { world: EmpireWorld }).world;
    const es = createEmpire({
      seed: world.seed, world, gameSeed: 3, race: 'khem', name: 'Neferkara', color: BLUE, hero: newHero('Neferkara', 'aic11', 'officer'),
      rivals: [{ race: 'albion', name: 'A', color: BLUE }, { race: 'electorate', name: 'E', color: RED }, { race: 'republic', name: 'R', color: GOLD }],
    });
    expect(es.powers.map((p) => p.color).slice(1)).toEqual([RED, GOLD, BLUE]);
    expect([RED, BLUE, GOLD]).not.toContain(es.powers[0].color);
    const s = game(['albion', 'electorate'], [RED, GOLD]);
    s.players[0].color = BLUE;
    s.players[1].color = RED;
    migrateState(s);
    expect(s.players.map((p) => p.color)).toEqual([RED, GOLD]);
  });
});
