import { beforeEach, describe, expect, it } from 'vitest';
import { LEVEL_XP } from '../src/core/data/heroes';
import { ITEMS } from '../src/core/data/items';
import { newHero, type HeroData } from '../src/core/heroes';
import { HERO_MODES, addHeroXp, heroComesHome, toLevelStart } from '../src/core/heroModes';
import { unbindAscendant } from '../src/core/engagement';
import { beginPlayerTurn } from '../src/core/turn';
import {
  NEUTRAL_POWER, NEW_WORLDS, createEmpire, empireHero, heroAfterBattle, invasionTargets, newWorldName, nextWorld, provincesOf, settleInvasion, type EmpireState,
} from '../src/core/empire';
import { empireHeroHome, getHero, listConquests, listFallen, recordConquest, recordProgress, saveHero, setField } from '../src/game/hall';
import { testGame } from './helpers';

/** A hero at the given level, with a little way to go to the next. */
function hero(mode: HeroData['mode'], level = 3): HeroData {
  const h = newHero('Captain Test', 'aic11', 'officer');
  h.mode = mode;
  h.level = level;
  h.xp = LEVEL_XP[level] + 10;
  return h;
}

/** The same hero after a game that taught them `xp`. */
function after(before: HeroData, xp: number): HeroData {
  const a = structuredClone(before);
  addHeroXp(a, xp);
  return a;
}

function empire(mode: HeroData['mode'], seed = 11): EmpireState {
  const es = createEmpire({
    seed, race: 'albion', name: 'Captain Test', color: 0x4a72a8, hero: hero(mode),
    rivals: [{ race: 'electorate', name: 'Margrave', color: 0xa83a2a }, { race: 'tsardom', name: 'Duchess', color: 0xb89430 }],
  });
  // On the frontier, with somewhere to invade.
  es.at = provincesOf(es, 0).find((p) => p.neighbors.some((n) => es.provinces[n].owner !== 0))!.id;
  return es;
}

// The Hall lives in localStorage: a plain in-memory one will do here.
const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
};

describe('hero modes (Tinman, Bronzeman, Ironman)', () => {
  beforeEach(() => store.clear());

  it('a victory teaches more the higher the stakes', () => {
    for (const [mode, bonus] of [['normal', 0], ['tin', 0.25], ['bronze', 0.5], ['iron', 1]] as const) {
      const b = hero(mode);
      const home = heroComesHome(b, after(b, 40), true)!;
      expect(home.xp - b.xp).toBe(40 + Math.round(40 * bonus));
      expect(HERO_MODES[mode].bonus).toBe(bonus);
    }
  });

  it('the bonus brings its levels, and their points', () => {
    const b = hero('iron');
    const gap = LEVEL_XP[4] - b.xp;
    const a = after(b, gap - 1);
    expect(a.level).toBe(3);
    const home = heroComesHome(b, a, true)!;
    expect(home.level).toBeGreaterThanOrEqual(4);
    expect(home.attrPoints).toBeGreaterThan(a.attrPoints);
    expect(home.skillPoints).toBeGreaterThan(a.skillPoints);
  });

  it('a defeat: Normal keeps what was gained, Tinman comes home as they set out, Bronzeman back at the start of the level', () => {
    const normal = hero('normal');
    expect(heroComesHome(normal, after(normal, 30), false)!.xp).toBe(normal.xp + 30);
    const tin = hero('tin');
    const tinHome = heroComesHome(tin, after(tin, 30), false)!;
    expect(tinHome.xp).toBe(tin.xp);
    expect(tinHome.level).toBe(3);
    const bronze = hero('bronze');
    const bronzeHome = heroComesHome(bronze, after(bronze, 300), false)!;
    expect(bronzeHome.level).toBe(3);
    expect(bronzeHome.xp).toBe(LEVEL_XP[3]);
  });

  it('an Ironman is lost in a defeat, or a fall; a lost battle in a war still going costs them as a Bronzeman', () => {
    const b = hero('iron');
    expect(heroComesHome(b, after(b, 30), false)).toBeNull();
    expect(heroComesHome(b, after(b, 30), true, true)).toBeNull();
    const battle = heroComesHome(b, after(b, 30), false, false, false)!;
    expect(battle.xp).toBe(LEVEL_XP[3]);
    const h = hero('iron');
    toLevelStart(h);
    expect(h.xp).toBe(LEVEL_XP[3]);
  });

  it('an Ironman Luminary does not re-form', () => {
    const s = testGame(3);
    const p = s.players[0];
    const lum = s.units[p.ascendantId!];
    lum.hero!.mode = 'iron';
    unbindAscendant(s, lum.id);
    expect(p.heroLost).toBe(true);
    expect(p.unbound).toBe(0);
    for (let i = 0; i < 6; i++) beginPlayerTurn(s, 0);
    expect(p.ascendantId).toBeNull();
    // A normal Luminary still does.
    const s2 = testGame(3);
    const p2 = s2.players[0];
    unbindAscendant(s2, p2.ascendantId!);
    expect(p2.heroLost).toBeFalsy();
    expect(p2.unbound).toBeGreaterThan(0);
  });

  it('the Hall: an Ironman defeated is struck from it and remembered among the Fallen; a Tinman comes home as they set out', () => {
    for (const mode of ['iron', 'tin'] as const) {
      const s = testGame(3);
      const p = s.players[0];
      const lum = s.units[p.ascendantId!];
      const rec = saveHero(hero(mode), 'albion');
      lum.hero = structuredClone(rec.hero);
      lum.hero.recordId = rec.id;
      addHeroXp(lum.hero, 50);
      s.winner = 1;
      const fallen = recordProgress(s, 0, true, 'the field of Test');
      if (mode === 'iron') {
        expect(fallen?.where).toBe('the field of Test');
        expect(getHero(rec.id)).toBeUndefined();
        expect(listFallen().map((f) => f.id)).toContain(rec.id);
      } else {
        expect(fallen).toBeNull();
        expect(getHero(rec.id)!.hero.xp).toBe(rec.hero.xp);
        expect(getHero(rec.id)!.games).toBe(rec.games + 1);
      }
    }
  });

  it('only an Ironman is held in the field', () => {
    const iron = saveHero(hero('iron'), 'albion');
    const tin = saveHero(hero('tin'), 'albion');
    setField(iron.id, 'empire', 'the Empire in Hesperia');
    setField(tin.id, 'empire', 'the Empire in Hesperia');
    expect(getHero(iron.id)!.field?.what).toBe('the Empire in Hesperia');
    expect(getHero(tin.id)!.field).toBeUndefined();
    const h = structuredClone(iron.hero);
    h.recordId = iron.id;
    empireHeroHome(h, 'albion', { won: true });
    expect(getHero(iron.id)!.field).toBeUndefined();
    expect(getHero(iron.id)!.victories).toBe(1);
  });
});

describe('hero modes in the Empire', () => {
  it('an Ironman who loses a battle comes back to the start of their level, and the war goes on', () => {
    const es = empire('iron');
    const before = structuredClone(empireHero(es)!.hero!);
    addHeroXp(empireHero(es)!.hero!, 40);
    heroAfterBattle(es, before, false, false, 'the attack on Test');
    expect(empireHero(es)!.hero!.xp).toBe(LEVEL_XP[3]);
    expect(es.winner).toBeNull();
    expect(es.heroFell).toBeFalsy();
  });

  it('a Bronzeman who wins earns half again', () => {
    const es = empire('bronze');
    const before = structuredClone(empireHero(es)!.hero!);
    addHeroXp(empireHero(es)!.hero!, 40);
    heroAfterBattle(es, before, true, false, 'the attack on Test');
    expect(empireHero(es)!.hero!.xp).toBe(before.xp + 60);
  });

  it('an Ironman who falls in an invasion ends the Empire', () => {
    const es = empire('iron');
    const hu = empireHero(es)!;
    const before = structuredClone(hu.hero!);
    const prov = invasionTargets(es)[0];
    expect(prov).toBeDefined();
    const hp = new Map(es.retinue.map((u) => [u.id, u.hero ? 0 : u.hp]));
    const xp = new Map(es.retinue.map((u) => [u.id, 0]));
    settleInvasion(es, prov, false, hp, xp, es.provinces[prov].garrison.map((g) => g.hp), before);
    expect(es.winner).toBe(NEUTRAL_POWER);
    expect(es.heroFell?.name).toBe('Captain Test');
    expect(es.heroFell?.where).toContain(es.provinces[prov].name);
  });

  it('a normal hero who falls is only wounded', () => {
    const es = empire('normal');
    const before = structuredClone(empireHero(es)!.hero!);
    const prov = invasionTargets(es)[0];
    const hp = new Map(es.retinue.map((u) => [u.id, u.hero ? 0 : u.hp]));
    const xp = new Map(es.retinue.map((u) => [u.id, 0]));
    settleInvasion(es, prov, false, hp, xp, es.provinces[prov].garrison.map((g) => g.hp), before);
    expect(es.winner).toBeNull();
    expect(empireHero(es)!.hp).toBe(1);
  });
});

describe('new worlds', () => {
  beforeEach(() => store.clear());

  it('names a world not yet conquered', () => {
    const taken = NEW_WORLDS.slice(0, NEW_WORLDS.length - 1);
    expect(newWorldName(5, taken)).toBe(NEW_WORLDS[NEW_WORLDS.length - 1]);
    // With every name taken, the names come round again.
    expect(NEW_WORLDS).toContain(newWorldName(5, NEW_WORLDS));
    expect(newWorldName(7)).toBe(newWorldName(7));
  });

  it('remembers each world won once', () => {
    recordConquest({ world: 'Hesperia', seed: 31, hero: 'Captain Test', race: 'albion', turn: 40 });
    recordConquest({ world: 'Hesperia', seed: 31, hero: 'Captain Test', race: 'albion', turn: 40 });
    recordConquest({ world: 'Lemuria', seed: 9, hero: 'Captain Test', race: 'albion', turn: 33 });
    expect(listConquests().map((c) => c.world)).toEqual(['Hesperia', 'Lemuria']);
  });

  it('sails on with the hero, the veterans and the strongroom, against harder rivals', () => {
    const es = empire('iron');
    const hu = empireHero(es)!;
    addHeroXp(hu.hero!, 500);
    for (const u of es.retinue) if (!u.hero) u.xp = 40;
    es.vault.push(Object.keys(ITEMS)[0]);
    es.powers[0].gold = 1600;
    es.winner = 0;
    const first = createEmpire({ seed: 77, race: 'albion', name: 'X', color: 0x4a72a8, hero: hero('normal'), rivals: [{ race: 'electorate', name: 'M', color: 0xa83a2a }, { race: 'tsardom', name: 'D', color: 0xb89430 }] });
    const next = nextWorld(es, { seed: 77, name: 'Lemuria', rivals: [{ race: 'electorate', name: 'M', color: 0xa83a2a }, { race: 'tsardom', name: 'D', color: 0xb89430 }] });
    expect(next.worldName).toBe('Lemuria');
    expect(next.winner).toBeNull();
    expect(next.hardship).toBe(1);
    expect(next.conquered).toEqual([es.worldName ?? 'the Continent']);
    const h2 = empireHero(next)!.hero!;
    expect(h2.name).toBe(hu.hero!.name);
    expect(h2.level).toBe(hu.hero!.level);
    expect(h2.mode).toBe('iron');
    expect(next.retinue.filter((u) => !u.hero).every((u) => u.xp === 40)).toBe(true);
    expect(next.vault).toEqual(es.vault);
    // Half the treasury, up to 500, on top of the usual start.
    expect(next.powers[0].gold).toBe(first.powers[0].gold + 500);
    // The rivals are richer and better led than on a first world.
    for (let i = 1; i < next.powers.length; i++) {
      expect(next.powers[i].gold).toBeGreaterThan(first.powers[i].gold);
    }
    expect(provincesOf(next, 0).length).toBeGreaterThan(0);
    expect(next.log.some((l) => l.text.includes('makes landfall'))).toBe(true);
  });
});
