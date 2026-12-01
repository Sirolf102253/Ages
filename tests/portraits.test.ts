import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { PORTRAITS } from '../src/core/data/portraitList';
import { RACE_IDS } from '../src/core/data/races';
import { defaultHero, heroForUnit, portraitsFor, rivalHero } from '../src/core/heroGen';
import { LUMINARY_NAMES, sexOfName } from '../src/core/data/luminaryNames';
import { createGame, PLAYER_COLORS } from '../src/core/mapgen';
import { makeRng } from '../src/core/rng';

const byId = new Map(PORTRAITS.map((p) => [p.id, p]));

describe('portraits', () => {
  it('every portrait has its picture', () => {
    for (const p of PORTRAITS) expect(existsSync(`public/portraits/${p.id}.jpg`), p.id).toBe(true);
  });

  it('every nation has faces of its own, ladies and gentlemen', () => {
    for (const race of RACE_IDS) for (const sex of ['m', 'f'] as const) {
      const pool = portraitsFor(race, sex);
      expect(pool.length, `${race} ${sex}`).toBeGreaterThanOrEqual(2);
      expect(pool.every((p) => p.nations.includes(race)), `${race} ${sex} has its own`).toBe(true);
      expect(pool.every((p) => p.sex === sex)).toBe(true);
    }
  });

  it('pictures kept only for old saves are offered to no one', () => {
    const hidden = PORTRAITS.filter((p) => p.hidden);
    expect(hidden.length).toBeGreaterThan(0);
    for (const race of RACE_IDS) for (const p of portraitsFor(race)) expect(p.hidden).toBeFalsy();
  });

  it('a Luminary gets a face of their own nation and sex', () => {
    expect(sexOfName('Grand Duchess Irina')).toBe('f');
    expect(sexOfName('Gräfin Adelheid von Ketteler')).toBe('f');
    expect(sexOfName('Viceroy Li of the North')).toBe('m');
    expect(sexOfName('Neferkara')).toBe('m');
    expect(sexOfName('Professor Smith')).toBeNull();
    for (const race of RACE_IDS) for (const sex of ['m', 'f'] as const) for (const name of LUMINARY_NAMES[race][sex]) {
      expect(sexOfName(name), name).toBe(sex);
      const h = defaultHero(name, race);
      expect(byId.get(h.portrait)?.nations, name).toContain(race);
      expect(byId.get(h.portrait)?.sex, name).toBe(sex);
      const r = rivalHero(makeRng(3), race, name, 2);
      expect(byId.get(r.portrait)?.nations).toContain(race);
      expect(byId.get(r.portrait)?.sex).toBe(sex);
    }
  });

  it('AI Luminaries in a game look like their people', () => {
    const races = ['dragon', 'khem', 'tsardom', 'electorate'] as const;
    const s = createGame({ seed: 4, width: 30, height: 20, players: races.map((race, i) => ({ name: LUMINARY_NAMES[race].m[0], race, isAI: true, color: PLAYER_COLORS[i], threads: {} })) });
    s.players.forEach((p) => {
      const asc = s.units[p.ascendantId!];
      expect(byId.get(asc.hero!.portrait)?.nations, p.race).toContain(p.race);
    });
    const h = heroForUnit(s, 'ascendant', 0, 'Princess Aisin Gioro Huixian');
    expect(byId.get(h.portrait)?.sex).toBe('f');
  });
});
