import { describe, expect, it } from 'vitest';
import { makeRng } from '../src/core/rng';
import { testGame } from './helpers';
import { HERO_CLASSES, HERO_CLASS_IDS, LEVEL_XP, ORIGINS, ORIGIN_IDS, SKILLS, heroTitle } from '../src/core/data/heroes';
import { ITEMS, SETS } from '../src/core/data/items';
import { PORTRAITS } from '../src/core/data/portraitList';
import {
  aiDevelopHero, equipItem, gainHeroXp, heroStats, learnSkill, newHero, raiseAttr, skillProblem, unequipItem,
} from '../src/core/heroes';
import { armyAt, armyOfUnit, cityAt, createArmy, createUnit, gridOf, unitMaxHp, unitMaxMoves } from '../src/core/state';
import { TERRAIN } from '../src/core/data/terrain';
import { makeEngagement, unbindAscendant } from '../src/core/engagement';
import { battleGrid, createBattle, effDefense, getUnit } from '../src/core/combat/battle';
import { beginPlayerTurn } from '../src/core/turn';
import { migrateState } from '../src/core/migrate';
import type { GameState } from '../src/core/types';

function pair(s: GameState) {
  const g = gridOf(s);
  const terr = s.planes[0].terrain;
  const free = (t: number) => TERRAIN[terr[t]].settle && !armyAt(s, 0, t) && !cityAt(s, 0, t) && s.planes[0].site[t] < 0 && !s.seams.some((x) => x.tile === t);
  for (let t = 0; t < g.size; t++) {
    if (!free(t) || Object.values(s.cities).some((c) => c.plane === 0 && g.distance(c.tile, t) < 4)) continue;
    const n = g.neighbors(t).find(free);
    if (n != null) return [t, n];
  }
  throw new Error('no pair');
}

describe('heroes', () => {
  it('a new hero starts with class bonuses and the class skill', () => {
    const h = newHero('Lady Test', 'aic11', 'occultist', { int: 3, cha: 2 });
    expect(h.attrs.int).toBe(10 + 3 + 3);
    expect(h.skills.arcane_studies).toBe(1);
    const st = heroStats(h);
    expect(st.casting).toBe(5 + 2 * 6); // the skill, and INT 16
    expect(st.resistance).toBe(2);
    for (const c of Object.values(HERO_CLASSES)) expect(SKILLS[c.starting].cls).toBe(c.id);
  });

  it('experience brings levels, and points to spend', () => {
    const s = testGame(3);
    const lum = s.units[s.players[0].ascendantId!];
    const h = lum.hero!;
    expect(h.level).toBe(1);
    gainHeroXp(s, lum, LEVEL_XP[4]);
    expect(h.level).toBe(4);
    expect(h.attrPoints).toBe(6);
    expect(h.skillPoints).toBe(3);
    expect(s.events.some((e) => e.kind === 'hero' && e.to === 0)).toBe(true);
    expect(raiseAttr(h, 'str')).toBe(true);
    expect(h.attrPoints).toBe(5);
  });

  it('skills need their tier’s level and their prerequisites', () => {
    const h = newHero('Officer', '', 'officer');
    h.skillPoints = 5;
    expect(skillProblem(h, 'field_marshal')).toMatch(/level 4/);
    h.level = 4;
    expect(skillProblem(h, 'swordplay')).toMatch(/Duellist/);
    expect(learnSkill(h, 'field_marshal')).toBe(true); // has Drill from the start
    expect(skillProblem(h, 'staff_college')).toMatch(/level 8/);
    h.level = 8;
    expect(learnSkill(h, 'staff_college')).toBe(true);
    expect(heroStats(h).armyMoves).toBe(2);
    expect(heroStats(h).abilities).toContain('leader');
  });

  it('every Luminary has a character, with a portrait', () => {
    const s = testGame(3);
    for (const p of s.players) {
      const u = s.units[p.ascendantId!];
      expect(u.hero).toBeDefined();
      expect(u.hero!.name).toBe(p.name);
      expect(PORTRAITS.some((x) => x.id === u.hero!.portrait)).toBe(true);
      expect(u.hp).toBe(unitMaxHp(u));
    }
  });

  it('items go on and off, and sets reward the full panoply', () => {
    const s = testGame(3);
    const p = s.players[0];
    const lum = s.units[p.ascendantId!];
    p.vault.push('wellington_sabre', 'brass_gorget', 'hessian_boots', 'signet_ring', 'vril_ring');
    const moves = unitMaxMoves(s, lum);
    expect(equipItem(s, 0, lum.id, 'wellington_sabre')).toBe(true);
    expect(equipItem(s, 0, lum.id, 'hessian_boots')).toBe(true);
    expect(unitMaxMoves(s, lum)).toBe(moves + 2);
    expect(heroStats(lum.hero!).sets.iron_duke).toBe(2);
    expect(heroStats(lum.hero!).auras).toContain('drill');
    expect(heroStats(lum.hero!).abilities).not.toContain('leader');
    expect(equipItem(s, 0, lum.id, 'brass_gorget')).toBe(true);
    expect(heroStats(lum.hero!).abilities).toContain('leader');
    expect(heroStats(lum.hero!).actives).toContain('rally');
    // Two rings.
    expect(equipItem(s, 0, lum.id, 'signet_ring')).toBe(true);
    expect(equipItem(s, 0, lum.id, 'vril_ring')).toBe(true);
    expect(lum.hero!.items.ring1).toBe('signet_ring');
    expect(lum.hero!.items.ring2).toBe('vril_ring');
    expect(p.vault).toHaveLength(0);
    expect(unequipItem(s, 0, lum.id, 'neck')).toBe(true);
    expect(p.vault).toEqual(['brass_gorget']);
    for (const set of Object.keys(SETS)) expect(Object.values(ITEMS).filter((i) => i.set === set)).toHaveLength(3);
  });

  it('heroes fight with their skills and lift those around them', () => {
    const s = testGame(3);
    const [a, d] = pair(s);
    const lum = s.units[s.players[0].ascendantId!];
    lum.hero = newHero('Major', '', 'officer'); // Drill: allies within 2 hexes +1 defence
    const home = armyOfUnit(s, lum.id)!;
    home.units = home.units.filter((x) => x !== lum.id);
    const fus = createUnit(s, 'albion_fusiliers', 0);
    const att = createArmy(s, 0, 0, a, [lum.id, fus.id]);
    createArmy(s, 1, 0, d, [createUnit(s, 'tsardom_rifles', 1).id]);
    const b = createBattle(s, makeEngagement(s, att, 0, d));
    const g = battleGrid();
    const bf = getUnit(b, fus.id)!;
    const bl = getUnit(b, lum.id)!;
    bf.pos = g.index(1, 4);
    bl.pos = g.index(2, 4);
    const near = effDefense(b, bf);
    bl.pos = g.index(12, 8);
    expect(effDefense(b, bf)).toBe(near - 1);
  });

  it('a fallen Luminary returns with their character intact', () => {
    const s = testGame(3);
    const p = s.players[0];
    const lum = s.units[p.ascendantId!];
    lum.hero!.xp = LEVEL_XP[5];
    lum.hero!.level = 5;
    unbindAscendant(s, lum.id);
    expect(p.luminary?.level).toBe(5);
    p.unbound = 1;
    beginPlayerTurn(s, 0);
    const back = s.units[p.ascendantId!];
    expect(back.hero?.level).toBe(5);
    expect(p.luminary).toBeUndefined();
  });

  it('the AI spends its points along its class', () => {
    const s = testGame(3);
    const h = newHero('AI', '', 'hunter');
    h.level = 8;
    h.attrPoints = 14;
    h.skillPoints = 7;
    aiDevelopHero(s.rng, h);
    expect(h.attrPoints).toBe(0);
    expect(h.skillPoints).toBe(0);
    expect(h.attrs.dex).toBeGreaterThan(12);
  });

  it('older saves gain heroes and a strongroom', () => {
    const s = testGame(3);
    const old = JSON.parse(JSON.stringify(s)) as GameState;
    old.version = 4;
    for (const p of old.players) delete (p as Partial<typeof p>).vault;
    for (const u of Object.values(old.units)) delete u.hero;
    const m = migrateState(old);
    expect(m.players.every((p) => Array.isArray(p.vault))).toBe(true);
    expect(m.players.every((p) => m.units[p.ascendantId!].hero)).toBe(true);
  });

  it('origins add attributes at creation and a lasting gift', () => {
    for (const o of ORIGIN_IDS) {
      const h = newHero('X', '', 'officer', {}, o);
      const plain = newHero('X', '', 'officer');
      for (const a of ['str', 'dex', 'int', 'cha'] as const) expect(h.attrs[a]).toBe(plain.attrs[a] + (ORIGINS[o].attrs[a] ?? 0));
      expect(h.origin).toBe(o);
    }
    const rook = heroStats(newHero('X', '', 'officer', {}, 'rookery'));
    const base = heroStats(newHero('X', '', 'officer'));
    expect(rook.speed).toBe(base.speed + 1);
    expect(heroStats(newHero('X', '', 'officer', {}, 'frontier')).abilities).toContain('forester');
  });

  it('every calling has a starting skill, a tree of three tiers and titles', () => {
    expect(HERO_CLASS_IDS).toHaveLength(10);
    for (const c of HERO_CLASS_IDS) {
      const tree = Object.values(SKILLS).filter((s) => s.cls === c);
      expect(tree.length).toBeGreaterThanOrEqual(6);
      expect(new Set(tree.map((s) => s.tier))).toEqual(new Set([1, 2, 3]));
      expect(SKILLS[HERO_CLASSES[c].starting].cls).toBe(c);
      for (const s of tree) for (const r of s.requires ?? []) expect(SKILLS[r]).toBeDefined();
      expect(heroTitle(c, 1)).not.toBe(heroTitle(c, 20));
      // A new hero of the calling works out.
      const h = newHero('X', '', c, {}, 'scholar');
      gainHeroXp(null, { hero: h } as never, LEVEL_XP[12]);
      aiDevelopHero(makeRng(5), h);
      expect(h.skillPoints).toBe(0);
    }
    expect(heroStats(newHero('X', '', 'aeronaut')).vision).toBe(3);
    expect(heroStats(newHero('X', '', 'anarchist')).abilities).toContain('siege');
  });
});
