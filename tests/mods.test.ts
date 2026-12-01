import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { activeMods, applyMods, checkMod } from '../src/core/mods';
import { UNITS, buildableUnits, raceUnits } from '../src/core/data/units';
import { BUILDINGS } from '../src/core/data/buildings';
import { RACES } from '../src/core/data/races';
import { createGame, PLAYER_COLORS } from '../src/core/mapgen';
import { citiesOf } from '../src/core/state';
import { enqueue } from '../src/core/actions';
import { validateState } from '../src/core/validate';

describe('mods', () => {
  it('a mod with mistakes is refused, and says what is wrong', () => {
    expect(checkMod('nonsense')).toEqual(['A mod is a JSON object.']);
    const errs = checkMod({
      id: 'Bad Id', name: '',
      units: { nosuch_unit: { attack: 3 }, albion_fusiliers: { attack: 99, abilities: ['teleport'], requires: ['moonbase'], colour: 'red' } },
      newUnits: [{ id: 'albion_fusiliers', copy: 'nothing', name: 'X' }],
      races: { atlantis: { growth: 0.3 } },
      weather: {},
    });
    const all = errs.join('\n');
    for (const s of ['id:', 'name:', 'no unit called “nosuch_unit”', 'attack must be a number', 'unknown ability “teleport”', 'unknown building “moonbase”', 'unknown field “colour”', 'already exists', 'copy must name', 'no nation called “atlantis”', 'unknown section “weather”']) {
      expect(all).toContain(s);
    }
    // Refused whole: nothing changes.
    const before = UNITS.albion_fusiliers.attack;
    expect(applyMods([{ id: 'broken', name: 'Broken', units: { albion_fusiliers: { attack: 99 } } }])).toHaveProperty('broken');
    expect(UNITS.albion_fusiliers.attack).toBe(before);
  });

  it('the example mod is sound, changes units, buildings and nations, and adds a unit games can build', () => {
    const example = JSON.parse(readFileSync('docs/example-mod.json', 'utf8'));
    expect(checkMod(example)).toEqual([]);
    expect(applyMods([example])).toEqual({});
    expect(activeMods()).toEqual([`${example.id}@${example.version}`]);
    // Patched.
    for (const [id, p] of Object.entries(example.units as Record<string, Record<string, unknown>>)) {
      for (const [k, v] of Object.entries(p)) if (typeof v === 'number') expect((UNITS[id] as unknown as Record<string, unknown>)[k]).toBe(v);
    }
    for (const [id, p] of Object.entries(example.buildings as Record<string, { cost?: number }>)) if (p.cost != null) expect(BUILDINGS[id].cost).toBe(p.cost);
    for (const [id, p] of Object.entries(example.races as Record<string, { growth?: number }>)) if (p.growth != null) expect(RACES[id as keyof typeof RACES].growth).toBe(p.growth);
    // A new unit, raised by its nation, looking like the one it was copied from.
    const nu = example.newUnits[0];
    const d = UNITS[nu.id];
    expect(d.name).toBe(nu.name);
    expect(d.model).toEqual(UNITS[nu.copy].model);
    expect(raceUnits(d.race as 'albion').map((u) => u.id)).toContain(nu.id);
    expect(buildableUnits(d.race as 'albion').map((u) => u.id)).toContain(nu.id);
    // A game remembers its mods, and a city can raise the new unit.
    const s = createGame({ seed: 3, width: 30, height: 20, players: (['albion', 'electorate'] as const).map((race, i) => ({ name: race, race, isAI: i > 0, color: PLAYER_COLORS[i], threads: {} })) });
    expect(s.mods).toEqual(activeMods());
    const city = citiesOf(s, 0)[0];
    city.buildings.push(...d.requires);
    city.pop = 9;
    expect(enqueue(s, 0, city.id, { kind: 'unit', id: nu.id }).ok).toBe(true);
    expect(validateState(s)).toEqual([]);
  });
});
