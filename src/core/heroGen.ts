/**
 * Characters for heroes the player didn't design: AI Luminaries (a class
 * that suits their faction, a fitting portrait) and the Companions (each
 * with their own class and likeness).
 */
import type { HeroClassId } from './data/heroes';
import type { RaceId } from './data/races';
import { PORTRAITS, type PortraitInfo } from './data/portraitList';
import { sexOfName } from './data/luminaryNames';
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

/** Portrait tags that suit a faction's Luminary (when it has too few faces of its own). */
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

/**
 * Faces for a nation's heroes: its own people first (Fayum portraits for
 * Khem, Qing photographs for the Dragon Throne, Kramskoi and Repin for the
 * Tsardom…), by sex when the name says. Only a nation with too few faces of
 * its own borrows by look.
 */
export function portraitsFor(race: RaceId | undefined, sex: 'm' | 'f' | null = null): PortraitInfo[] {
  const open = PORTRAITS.filter((p) => !p.hidden && (!sex || p.sex === sex));
  if (!race) return open;
  const own = open.filter((p) => p.nations.includes(race));
  if (own.length >= 2) return own;
  const looks = FACTION_LOOK[race];
  const fit = open.filter((p) => !own.includes(p) && looks.some((t) => (t ? p.tags.includes(t) : p.tags.length === 0)));
  const pool = [...own, ...fit];
  return pool.length ? pool : open;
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
  const who = name ?? p?.name;
  const h = randomHero(state.rng, portraitsFor(p?.race, who ? sexOfName(who) : null), who, cls, 1);
  if (p) h.name = name ?? p.name;
  return h;
}

/** A starter hero for the new-game screen when the player hasn't designed one. */
export function defaultHero(name: string, race: RaceId): HeroData {
  const cls = FACTION_CLASSES[race][0];
  // A lady's portrait for a lady, of her own people.
  const sex = sexOfName(name) ?? 'm';
  const pool = portraitsFor(race, sex);
  const portrait = (pool[0] ?? portraitsFor(race)[0] ?? PORTRAITS[0])?.id ?? '';
  return newHero(name, portrait, cls, { str: 2, dex: 2, int: 2, cha: 2 });
}

/** The ruler of a rival empire in Empire mode, who leads its armies in person. */
export function rivalHero(rng: RngState, race: RaceId, name: string, level = 1): HeroData {
  const h = randomHero(rng, portraitsFor(race, sexOfName(name)), name, pick(rng, FACTION_CLASSES[race]), level);
  h.name = name;
  return h;
}
