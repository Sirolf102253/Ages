/**
 * Characters for heroes the player didn't design: AI Luminaries (a class
 * that suits their faction, a fitting portrait) and the Companions (each
 * with their own class and likeness).
 */
import type { HeroClassId } from './data/heroes';
import type { RaceId } from './data/races';
import { PORTRAITS } from './data/portraitList';
import { newHero, randomHero, type HeroData } from './heroes';
import { pick, type RngState } from './rng';
import { unitDef } from './data/units';
import type { GameState } from './types';

/** Classes each faction's Luminaries favour. */
export const FACTION_CLASSES: Record<RaceId, HeroClassId[]> = {
  albion: ['officer', 'hunter', 'occultist', 'chaplain', 'aeronaut'],
  electorate: ['engineer', 'officer', 'aeronaut'],
  tsardom: ['officer', 'duellist', 'alienist', 'chaplain'],
  agartha: ['occultist', 'engineer', 'spiritualist'],
  khem: ['occultist', 'alienist', 'spiritualist'],
  wisdom: ['alienist', 'occultist', 'duellist', 'anarchist', 'spiritualist'],
  brine: ['duellist', 'spiritualist', 'occultist', 'hunter'],
  undermere: ['duellist', 'alienist', 'anarchist', 'engineer', 'spiritualist'],
  sidereal: ['aeronaut', 'engineer', 'officer'],
  republic: ['officer', 'spiritualist', 'duellist', 'engineer', 'anarchist'],
  morlock: ['engineer', 'alienist', 'anarchist'],
  mars: ['alienist', 'spiritualist', 'occultist'],
  dragon: ['officer', 'occultist', 'duellist', 'engineer', 'chaplain'],
};

/** Portrait tags that suit a faction's Luminary. */
const FACTION_LOOK: Record<RaceId, string[]> = {
  albion: ['noble', 'military', ''],
  electorate: ['military', 'noble', ''],
  tsardom: ['noble', 'rough', 'old'],
  agartha: ['mystic', 'young', ''],
  khem: ['dark', 'old', 'mystic'],
  wisdom: ['mystic', 'dark'],
  brine: ['dark', 'mystic', 'old'],
  undermere: ['', 'rough', 'noble'],
  sidereal: ['noble', 'military', ''],
  republic: ['noble', 'military', 'young'],
  morlock: ['rough', 'dark', 'old'],
  mars: ['mystic', 'dark', 'old'],
  dragon: ['noble', 'old', 'military'],
};

/** The Companions, with the class and likeness that fit each. */
export const COMPANION_HEROES: Record<string, { cls: HeroClassId; portrait: string; level: number }> = {
  comp_detective: { cls: 'duellist', portrait: 'aic11', level: 3 },
  comp_invisible: { cls: 'duellist', portrait: 'aic185846', level: 3 },
  comp_captain: { cls: 'officer', portrait: 'aic147150', level: 4 },
  comp_countess: { cls: 'occultist', portrait: 'aic69287', level: 4 },
  comp_huntress: { cls: 'hunter', portrait: 'aic80450', level: 3 },
  comp_doctor: { cls: 'engineer', portrait: 'aic66244', level: 3 },
  comp_adventurer: { cls: 'officer', portrait: 'aic72951', level: 3 },
};

function portraitsFor(race: RaceId | undefined) {
  if (!race) return PORTRAITS;
  const looks = FACTION_LOOK[race];
  const fit = PORTRAITS.filter((p) => looks.some((t) => (t ? p.tags.includes(t) : p.tags.length === 0)));
  return fit.length ? fit : PORTRAITS;
}

/** A character for a hero unit of this kind that lacks one. */
export function heroForUnit(state: GameState, defId: string, owner: number, name?: string): HeroData {
  const comp = COMPANION_HEROES[defId];
  if (comp) {
    const h = randomHero(state.rng, [], name ?? unitDef(defId).name, comp.cls, comp.level);
    h.portrait = comp.portrait;
    return h;
  }
  const p = state.players[owner];
  const cls = p ? pick(state.rng, FACTION_CLASSES[p.race]) : undefined;
  const h = randomHero(state.rng, portraitsFor(p?.race), name ?? p?.name, cls, 1);
  if (p) h.name = name ?? p.name;
  return h;
}

/** A starter hero for the new-game screen when the player hasn't designed one. */
export function defaultHero(name: string, race: RaceId): HeroData {
  const cls = FACTION_CLASSES[race][0];
  // A lady's portrait for a lady.
  const sex = /^(lady|mrs|miss|madame|mme|countess|baroness|princess|duchess|grand duchess|dame|frau|fr\u00e4ulein)\b/i.test(name.trim()) ? 'f' : 'm';
  const pool = portraitsFor(race);
  const portrait = (pool.find((p) => p.sex === sex) ?? PORTRAITS.find((p) => p.sex === sex) ?? pool[0])?.id ?? '';
  return newHero(name, portrait, cls, { str: 2, dex: 2, int: 2, cha: 2 });
}

/** The ruler of a rival empire in Empire mode, who leads its armies in person. */
export function rivalHero(rng: RngState, race: RaceId, name: string, level = 1): HeroData {
  const h = randomHero(rng, portraitsFor(race), name, pick(rng, FACTION_CLASSES[race]), level);
  h.name = name;
  return h;
}
