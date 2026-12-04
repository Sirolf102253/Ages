import { describe, expect, it } from 'vitest';
import {
  activeHero, aiSeason, build, createEmpire, defendersOf, incomeOf, invasionTargets, marchTargets, provincesOf, recruit, recruitOptions, retinueCap,
  settleInvasion, startSeason, NEUTRAL_POWER, type EmpireState,
  acceptPeace, atWar, canDeclareWar, declareWar, makePeace, migrateEmpire, ownersAt, peaceTerms, setOwner, worldSeason, GRACE, TRUCE,
} from '../src/core/empire';
import { ARTIFACTS, ITEMS, itemLevel } from '../src/core/data/items';
import { rollArtifact } from '../src/core/heroes';
import { makeRng } from '../src/core/rng';
import { unitDef } from '../src/core/data/units';
import { battleResults, stageBattle } from '../src/core/empireBattle';
import { autoResolve } from '../src/core/combat/battleAI';
import { createBattle } from '../src/core/combat/battle';
import { newHero } from '../src/core/heroes';
import { MAP_H, MAP_W, cellAt, drainage, geography, provinceRegions, rivers, riversOf } from '../src/core/empireMap';
import { TERRAIN } from '../src/core/data/terrain';

function empire(seed = 11): EmpireState {
  return createEmpire({
    seed, race: 'albion', name: 'Lady Test', color: 0x4a72a8, hero: newHero('Lady Test', 'aic11', 'officer'),
    rivals: [{ race: 'electorate', name: 'Margrave', color: 0xa83a2a }, { race: 'tsardom', name: 'Duchess', color: 0xb89430 }],
  });
}

/** Fight it out with the battle AI on both sides. */
function fight(es: EmpireState, prov: number) {
  const p = es.provinces[prov];
  const st = stageBattle(es, p, es.human, es.retinue.map((u) => ({ def: u.def, hp: u.hp, xp: u.xp, hero: u.hero, rid: u.id })), p.owner, p.garrison.map((g) => ({ def: g.def, hp: g.hp })));
  const o = autoResolve(st.state, st.e);
  const r = battleResults(st, o.hp, o.xp);
  const hp = new Map(es.retinue.map((u, i) => [u.id, r.attHp[i]]));
  const xp = new Map(es.retinue.map((u, i) => [u.id, r.attXp[i]]));
  settleInvasion(es, prov, o.attackerWon, hp, xp, r.defHp);
  return o.attackerWon;
}

describe('empire mode', () => {
  it('makes a connected continent with a capital for every power', () => {
    const es = empire();
    expect(es.provinces.length).toBeGreaterThan(25);
    const seen = new Set([0]);
    const q = [0];
    while (q.length) for (const n of es.provinces[q.pop()!].neighbors) if (!seen.has(n)) seen.add(n), q.push(n);
    expect(seen.size).toBe(es.provinces.length);
    for (const pw of es.powers) {
      expect(es.provinces[pw.capital].owner).toBe(pw.id);
      expect(es.provinces[pw.capital].capital).toBe(true);
    }
    expect(es.retinue[0].hero?.name).toBe('Lady Test');
    expect(es.at).toBe(es.powers[0].capital);
  });

  it('draws its geography from the seed: provinces on the continent, terrain from the fields', () => {
    const es = empire();
    const g = geography(es.seed);
    expect(geography(es.seed)).toBe(g);
    for (const p of es.provinces) {
      const gp = geography(es.seed, p.plane);
      expect(gp.land[cellAt(gp, p.x, p.y)]).toBe(1);
      expect(TERRAIN[p.terrain].water).toBeFalsy();
      expect(p.poly.length).toBeGreaterThan(4);
      expect(p.desc.length).toBeGreaterThan(40);
      for (const n of p.neighbors) expect(es.provinces[n].neighbors).toContain(p.id);
    }
    const kinds = new Set(es.provinces.map((p) => p.terrain));
    expect(kinds.size).toBeGreaterThanOrEqual(4);
    expect(es.provinces.filter((p) => p.plane === 0).length).toBeGreaterThan(50);
    // Not an island: the land runs off at least one edge of the map, and there is open sea off another.
    const edgeLand = (cells: number[]) => cells.filter((c) => g.land[c] === 1).length / cells.length;
    const col = (i: number) => Array.from({ length: g.gh }, (_, j) => j * g.gw + i);
    const row = (j: number) => Array.from({ length: g.gw }, (_, i) => j * g.gw + i);
    const edges = [col(0), col(g.gw - 1), row(0), row(g.gh - 1)].map(edgeLand);
    expect(Math.max(...edges)).toBeGreaterThan(0.25);
    expect(Math.min(...edges)).toBeLessThan(0.1);
    expect(MAP_W * MAP_H).toBeGreaterThan(1_000_000);
  });

  it('borders run along the great rivers', () => {
    const es = empire();
    const g = geography(es.seed);
    const owner = provinceRegions(g, es.provinces.filter((p) => p.plane === 0).map((p) => [p.x, p.y]));
    let onBorder = 0;
    let total = 0;
    for (const r of riversOf(g)) {
      if (!r.name) continue;
      for (const c of r.cells) {
        if (g.land[c] !== 1 || owner[c] < 0) continue;
        total++;
        const ci = c % g.gw;
        const near = [c - 1, c + 1, c - g.gw, c + g.gw, c - 2, c + 2, c - 2 * g.gw, c + 2 * g.gw].filter((d) => d >= 0 && d < owner.length && Math.abs((d % g.gw) - ci) <= 2);
        if (near.some((d) => owner[d] >= 0 && owner[d] !== owner[c])) onBorder++;
      }
    }
    expect(total).toBeGreaterThan(100);
    expect(onBorder / total).toBeGreaterThan(0.5);
  });

  it('rivers run downhill to the sea or into another river', () => {
    const g = geography(11);
    const { down } = drainage(g);
    const rs = rivers(g);
    expect(rs.length).toBeGreaterThan(2);
    for (const r of rs) {
      expect(r.pts.length).toBe(r.flow.length);
      // Flow never shrinks downstream.
      for (let i = 1; i < r.flow.length; i++) expect(r.flow[i]).toBeGreaterThanOrEqual(r.flow[i - 1] - 1e-6);
    }
    // Every land cell drains somewhere.
    for (let c = 0; c < g.land.length; c += 97) if (g.land[c] === 1) expect(down[c]).toBeGreaterThanOrEqual(0);
  });

  it('a fortified province is fought behind walls', () => {
    const es = empire();
    const p = es.provinces.find((x) => x.owner === -1)!;
    p.buildings = ['fort', 'bastion'];
    const st = stageBattle(es, p, 0, [{ def: 'albion_fusiliers', hp: 10 }], -1, p.garrison);
    const b = createBattle(st.state, st.e);
    expect(b.walls?.level).toBe(2);
  });

  it('invading and winning takes the province, with plunder', () => {
    const es = empire();
    // A strong retinue against the weakest neighbour.
    for (let i = 0; i < 4; i++) es.retinue.push({ id: es.nextId++, def: 'albion_riflemen', hp: 10, xp: 0 });
    // From one of your provinces on the frontier.
    es.at = provincesOf(es, 0).find((p) => p.neighbors.some((n) => es.provinces[n].owner !== 0))!.id;
    const target = invasionTargets(es).sort((a, b) => es.provinces[a].garrison.length - es.provinces[b].garrison.length)[0];
    const gold = es.powers[0].gold;
    const won = fight(es, target);
    expect(es.acted).toBe(true);
    if (won) {
      expect(es.provinces[target].owner).toBe(0);
      expect(es.at).toBe(target);
      expect(es.powers[0].gold).toBeGreaterThan(gold);
    }
    expect(es.retinue[0].hero).toBeDefined();
    expect(invasionTargets(es)).toEqual([]);
    expect(marchTargets(es)).toEqual([]);
  });

  it('provinces pay, buildings cost, and recruiting needs barracks', () => {
    const es = empire();
    const inc = incomeOf(es, 0);
    expect(inc.gold).toBeGreaterThan(10);
    const before = es.powers[0].gold;
    startSeason(es);
    expect(es.powers[0].gold).toBe(before + inc.gold - inc.upkeep);
    const cap = es.provinces[es.powers[0].capital];
    es.powers[0].gold = 1000;
    // A seasoned hero leads more.
    es.retinue[0].hero!.level = 6;
    expect(recruit(es, 'albion_fusiliers').ok).toBe(true);
    expect(es.retinue).toHaveLength(5);
    expect(recruit(es, 'albion_lancers').ok).toBe(true);
    const other = provincesOf(es, 0).find((p) => !p.capital)!;
    es.at = other.id;
    expect(recruit(es, 'albion_fusiliers')).toEqual({ ok: false, reason: 'Needs Barracks here' });
    expect(build(es, other.id, 'barracks').ok).toBe(true);
    expect(recruit(es, 'albion_fusiliers').ok).toBe(true);
    expect(build(es, cap.id, 'bastion').ok).toBe(true);
  });

  it('rival empires take their seasons without breaking anything', () => {
    const es = empire(23);
    const resolve = (att: Parameters<Parameters<typeof aiSeason>[2]>[0], p: (typeof es.provinces)[number]) => {
      const st = stageBattle(es, p, 1, att, p.owner, defendersOf(es, p));
      const o = autoResolve(st.state, st.e);
      const r = battleResults(st, o.hp, o.xp);
      return { won: o.attackerWon, attHp: r.attHp, defHp: r.defHp };
    };
    for (let t = 0; t < 40; t++) {
      for (const pw of es.powers) if (pw.isAI) {
        const threat = aiSeason(es, pw.id, (att, p) => resolve(att, p));
        if (threat) es.threat = null;
      }
      es.turn++;
      startSeason(es);
    }
    for (const p of es.provinces) expect(p.garrison.length).toBeLessThanOrEqual(8);
    // Rival rulers have grown in the field.
    for (const pw of es.powers) if (pw.isAI && pw.hero) expect(pw.hero.data.level).toBeGreaterThan(1);
    expect(es.powers.filter((p) => p.alive).length).toBeGreaterThan(0);
    // Someone has grown beyond the three provinces they began with.
    expect(Math.max(...es.powers.filter((p) => p.isAI).map((p) => provincesOf(es, p.id).length))).toBeGreaterThan(3);
  }, 60000);

  it('rival empires muster at the front, campaign on several fronts, and keep a history', () => {
    const es = empire(23);
    expect(es.history).toHaveLength(1);
    const resolve = (pid: number) => (att: Parameters<Parameters<typeof aiSeason>[2]>[0], p: (typeof es.provinces)[number]) => {
      const st = stageBattle(es, p, pid, att, p.owner, defendersOf(es, p));
      const o = autoResolve(st.state, st.e);
      const r = battleResults(st, o.hp, o.xp);
      return { won: o.attackerWon, attHp: r.attHp, defHp: r.defHp };
    };
    // Troops in a quiet interior province march one step towards the front.
    const def = es.provinces[es.powers[1].capital].garrison[0].def;
    const inner = es.provinces.find((p) => p.owner === NEUTRAL_POWER && !p.capital && p.neighbors.every((n) => !es.provinces[n].capital && es.provinces[n].owner === NEUTRAL_POWER))!;
    inner.owner = 1;
    inner.garrison = Array.from({ length: 5 }, () => ({ def, hp: unitDef(def).hp }));
    for (const n of inner.neighbors) {
      es.provinces[n].owner = 1;
      es.provinces[n].garrison = [];
    }
    aiSeason(es, 1, resolve(1));
    expect(inner.garrison).toHaveLength(1);
    expect(inner.neighbors.reduce((k, n) => k + es.provinces[n].garrison.length, 0)).toBeGreaterThanOrEqual(4);
    let multi = false;
    for (let t = 0; t < 30; t++) {
      es.events = [];
      for (const p of es.powers) if (p.isAI && p.alive) {
        const before = es.events.length;
        const threat = aiSeason(es, p.id, resolve(p.id));
        if (threat) es.threat = null;
        // One power may open several fronts, but strikes at you only once a season.
        const mineNow = es.events.slice(before);
        if (mineNow.length > 1) multi = true;
        expect(mineNow.filter((e) => e.prev === es.human).length).toBeLessThanOrEqual(1);
        for (const e of mineNow) {
          expect(e.power).toBe(p.id);
          if (e.won) expect(es.provinces[e.to].owner === p.id || es.provinces[e.to].owner !== e.prev).toBe(true);
        }
      }
      es.turn++;
      startSeason(es);
    }
    expect(multi).toBe(true);
    expect(es.history!.length).toBe(31);
    const last = es.history![es.history!.length - 1];
    expect(last.turn).toBe(es.turn);
    expect(last.provinces).toEqual(es.powers.map((p) => provincesOf(es, p.id).length));
    for (const p of es.provinces) expect(p.garrison.length).toBeLessThanOrEqual(8);
  }, 60000);

  it('war and peace: the powers begin at peace, declare war, and make peace with a truce', () => {
    const es = empire(23);
    for (const a of es.powers) for (const b of es.powers) if (a.id !== b.id) expect(atWar(es, a.id, b.id)).toBe(false);
    // The independents are fair game to everyone.
    expect(atWar(es, 0, NEUTRAL_POWER)).toBe(true);
    // At peace, a rival's provinces are not yours to invade.
    const rival = es.provinces.find((p) => p.owner === 1 && p.neighbors.length)!;
    es.at = rival.neighbors[0];
    es.provinces[es.at].owner = 0;
    expect(invasionTargets(es)).not.toContain(rival.id);
    expect(canDeclareWar(es, 0, 1)).toBe(true);
    declareWar(es, 0, 1);
    expect(atWar(es, 1, 0)).toBe(true);
    expect(es.news?.[0]).toMatchObject({ kind: 'war', a: 0, b: 1 });
    expect(invasionTargets(es)).toContain(rival.id);
    expect(canDeclareWar(es, 0, 1)).toBe(false);
    // Too young a war, with nothing taken: no terms yet.
    expect(peaceTerms(es, 1, 0)).toBeNull();
    // You take three of theirs: they will pay for peace.
    const theirs = provincesOf(es, 1).filter((p) => !p.capital).slice(0, 3);
    es.turn++;
    for (const p of theirs) setOwner(es, p, 0);
    const terms = peaceTerms(es, 1, 0)!;
    expect(terms.tribute).toBeGreaterThan(0);
    const gold = es.powers[0].gold;
    es.powers[1].gold = 500;
    expect(acceptPeace(es, terms).ok).toBe(true);
    expect(es.powers[0].gold).toBe(gold + terms.tribute);
    expect(atWar(es, 0, 1)).toBe(false);
    // A truce: no war for TRUCE seasons.
    expect(canDeclareWar(es, 0, 1)).toBe(false);
    expect(canDeclareWar(es, 1, 0)).toBe(false);
    es.turn += TRUCE;
    expect(canDeclareWar(es, 1, 0)).toBe(true);
    // Peace asked of you costs gold you must have.
    declareWar(es, 1, 0);
    es.powers[0].gold = 10;
    expect(acceptPeace(es, { from: 1, tribute: -50 }).ok).toBe(false);
    expect(atWar(es, 0, 1)).toBe(true);
    makePeace(es, 0, 1);
    expect(atWar(es, 0, 1)).toBe(false);
  });

  it('rivals leave you be in the first years, and fight only those they are at war with', () => {
    // A map where the two rivals soon share a border.
    const es = empire(11);
    const resolve = (pid: number) => (att: Parameters<Parameters<typeof aiSeason>[2]>[0], p: (typeof es.provinces)[number]) => {
      const st = stageBattle(es, p, pid, att, p.owner, defendersOf(es, p));
      const o = autoResolve(st.state, st.e);
      const r = battleResults(st, o.hp, o.xp);
      return { won: o.attackerWon, attHp: r.attHp, defHp: r.defHp };
    };
    let wars = 0;
    for (let t = 0; t < 40; t++) {
      es.events = [];
      es.news = [];
      for (const p of es.powers) if (p.isAI && p.alive) {
        const before = es.events.length;
        const threat = aiSeason(es, p.id, resolve(p.id));
        if (threat) {
          expect(atWar(es, p.id, es.human)).toBe(true);
          es.threat = null;
        }
        for (const e of es.events.slice(before)) {
          if (e.prev >= 0) expect(atWar(es, e.power, e.prev)).toBe(true);
          if (es.turn < GRACE) expect(e.prev).not.toBe(es.human);
        }
      }
      worldSeason(es);
      es.offers = [];
      wars += es.news.filter((n) => n.kind === 'war').length;
      if (es.turn < GRACE) expect(es.news.some((n) => n.kind === 'war' && n.b === es.human)).toBe(false);
      es.turn++;
      startSeason(es);
    }
    expect(wars).toBeGreaterThan(0);
  }, 60000);

  it('an ungarrisoned conquest grows restless and rises; a garrisoned one keeps the peace', () => {
    const es = empire(23);
    // Two of the Margrave's provinces next to the Margrave's lands, taken by you, far from your hero.
    const taken = provincesOf(es, 1).filter((p) => !p.capital && p.neighbors.some((n) => es.provinces[n].owner === 1)).slice(0, 2);
    expect(taken).toHaveLength(2);
    for (const p of taken) setOwner(es, p, 0);
    const [bare, held] = taken;
    bare.garrison = [];
    held.garrison = [{ def: 'albion_riflemen', hp: 10 }, { def: 'albion_riflemen', hp: 10 }];
    expect(bare.from).toBe(1);
    let rose = false;
    for (let t = 0; t < 6 && !rose; t++) {
      es.news = [];
      worldSeason(es);
      if (t === 0) {
        expect(bare.unrest).toBe(1);
        expect(es.news.some((n) => n.kind === 'unrest' && n.prov === bare.id)).toBe(true);
      }
      expect(held.unrest ?? 0).toBe(0);
      rose = bare.owner !== 0;
      if (rose) expect(es.news.find((n) => n.kind === 'revolt')).toMatchObject({ a: 0, prov: bare.id });
      es.turn++;
    }
    expect(rose).toBe(true);
    // It returns to the Margrave, who still holds the land next door, or declares itself free.
    expect([1, NEUTRAL_POWER]).toContain(bare.owner);
    expect(bare.garrison.length).toBeGreaterThan(0);
    expect(held.owner).toBe(0);
  });

  it('the chronicle can say who held what in any season', () => {
    const es = empire(23);
    const start = es.provinces.map((p) => p.owner);
    const resolve = (pid: number) => (att: Parameters<Parameters<typeof aiSeason>[2]>[0], p: (typeof es.provinces)[number]) => {
      const st = stageBattle(es, p, pid, att, p.owner, defendersOf(es, p));
      const o = autoResolve(st.state, st.e);
      const r = battleResults(st, o.hp, o.xp);
      return { won: o.attackerWon, attHp: r.attHp, defHp: r.defHp };
    };
    const snaps: number[][] = [];
    for (let t = 0; t < 12; t++) {
      for (const p of es.powers) if (p.isAI && p.alive) if (aiSeason(es, p.id, resolve(p.id))) es.threat = null;
      worldSeason(es);
      snaps.push(es.provinces.map((p) => p.owner));
      es.turn++;
      startSeason(es);
    }
    expect(es.changes!.length).toBeGreaterThan(0);
    expect(ownersAt(es, es.start!.turn - 1)).toEqual(start);
    snaps.forEach((owners, i) => expect(ownersAt(es, es.start!.turn + i)).toEqual(owners));
  }, 60000);

  it('an empire saved before diplomacy loads at war with everyone, its chronicle starting then', () => {
    const es = empire(23);
    delete es.relations;
    delete es.start;
    delete es.changes;
    es.turn = 9;
    migrateEmpire(es);
    for (const a of es.powers) for (const b of es.powers) if (a.id !== b.id) expect(atWar(es, a.id, b.id)).toBe(true);
    expect(es.start!.turn).toBe(9);
    expect(ownersAt(es, 9)).toEqual(es.provinces.map((p) => p.owner));
  });

  it('the map holds ruins, shrines, academies and free companies', () => {
    const es = empire();
    const by = (k: string) => es.provinces.filter((p) => p.site === k);
    expect(by('ruins').length).toBeGreaterThanOrEqual(3);
    expect(by('shrine').length).toBeGreaterThanOrEqual(2);
    expect(by('academy').length).toBeGreaterThanOrEqual(2);
    expect(by('company').length).toBeGreaterThanOrEqual(2);
    for (const p of by('ruins')) expect(p.level).toBeGreaterThanOrEqual(2);
    for (const p of by('company')) expect(p.mercs!.length).toBe(3);
  });

  it('taking a site claims it: a relic, an attribute point, a skill point, mercenaries', () => {
    const es = empire();
    const hero = es.retinue[0].hero!;
    const take = (kind: string) => {
      const p = es.provinces.find((x) => x.site === kind)!;
      es.acted = false;
      settleInvasion(es, p.id, true, new Map(), new Map(), []);
      return p;
    };
    const vault = es.vault.length;
    const ruins = take('ruins');
    expect(ruins.siteDone).toBe(true);
    expect(es.vault.length).toBeGreaterThanOrEqual(vault + 1);
    const ap = hero.attrPoints;
    take('shrine');
    expect(hero.attrPoints).toBe(ap + 1);
    const sp = hero.skillPoints;
    take('academy');
    expect(hero.skillPoints).toBe(sp + 1);
    const co = take('company');
    es.at = co.id;
    es.powers[0].gold = 1000;
    const mercs = recruitOptions(es).filter((o) => o.merc);
    expect(mercs.map((o) => o.def.id)).toEqual(co.mercs!.filter((m) => unitDef(m).race !== 'albion'));
    expect(mercs.every((o) => !o.problem)).toBe(true);
  });

  it('the retinue grows with the hero', () => {
    const es = empire();
    const hero = es.retinue[0].hero!;
    const start = retinueCap(es);
    hero.level = 9;
    expect(retinueCap(es)).toBe(start + 3);
    hero.level = 20;
    hero.attrs.cha = 30;
    expect(retinueCap(es)).toBe(10);
  });

  it('a rival ruler defends in person and, beaten, leaves something behind', () => {
    const es = empire();
    const pw = es.powers[1];
    const rh = activeHero(es, 1)!;
    expect(rh).toBeTruthy();
    const cap = es.provinces[pw.capital];
    rh.at = cap.id;
    const defs = defendersOf(es, cap);
    expect(defs).toHaveLength(cap.garrison.length + 1);
    expect(defs[defs.length - 1].hero?.name).toBe(pw.name);
    const vault = es.vault.length;
    settleInvasion(es, cap.id, true, new Map(), new Map(), defs.map(() => 0));
    expect(activeHero(es, 1)).toBeNull();
    expect(pw.hero!.back).toBe(es.turn + 3);
    expect(es.vault.length).toBeGreaterThan(vault);
  });

  it('a commission pays out when its province is taken', () => {
    const es = empire();
    const p = es.provinces.find((x) => x.owner === -1 && !x.site)!;
    es.commission = { prov: p.id, by: es.turn + 4, gold: 100, item: 'webley', patron: 'Lloyd’s of London' };
    const gold = es.powers[0].gold;
    settleInvasion(es, p.id, true, new Map(), new Map(), []);
    expect(es.commission).toBeNull();
    expect(es.vault).toContain('webley');
    expect(es.powers[0].gold).toBeGreaterThanOrEqual(gold + 100);
  });

  it('artifacts are unique and need a seasoned hero', () => {
    expect(ARTIFACTS.length).toBeGreaterThanOrEqual(10);
    const rng = makeRng(3);
    const held = [...ARTIFACTS.slice(1)];
    expect(rollArtifact(rng, held)).toBe(ARTIFACTS[0]);
    expect(rollArtifact(rng, ARTIFACTS)).toBeNull();
    for (const a of ARTIFACTS) expect(itemLevel(a)).toBe(6);
    expect(Object.values(ITEMS).length).toBeGreaterThan(70);
  });

  it('three worlds: the Surface, the Hollow Earth and the Aether, joined by Rifts', () => {
    const es = createEmpire({
      seed: 31, race: 'albion', name: 'Lady Test', color: 0x4a72a8, hero: newHero('Lady Test', 'aic11', 'officer'),
      rivals: [{ race: 'agartha', name: 'Archon', color: 0xa83a2a }, { race: 'khem', name: 'Neferkara', color: 0xb89430 }],
    });
    const on = (pl: number) => es.provinces.filter((p) => p.plane === pl);
    expect(on(0).length).toBeGreaterThan(on(1).length);
    expect(on(1).length).toBeGreaterThan(15);
    expect(on(2).length).toBeGreaterThan(12);
    for (const pl of [1, 2]) for (const p of on(pl)) expect(TERRAIN[p.terrain].plane).toBe(pl);
    // Capitals in each nation's own world.
    expect(es.provinces[es.powers[0].capital].plane).toBe(0);
    expect(es.provinces[es.powers[1].capital].plane).toBe(1);
    expect(es.provinces[es.powers[2].capital].plane).toBe(2);
    // Rifts join different worlds, and everything is reachable.
    expect(es.rifts.length).toBe(7);
    for (const [a, b] of es.rifts) {
      expect(es.provinces[a].plane).not.toBe(es.provinces[b].plane);
      expect(es.provinces[a].neighbors).toContain(b);
    }
    const seen = new Set([0]);
    const q = [0];
    while (q.length) for (const n of es.provinces[q.pop()!].neighbors) if (!seen.has(n)) seen.add(n), q.push(n);
    expect(seen.size).toBe(es.provinces.length);
    // Below and above, the independents are worse.
    const avg = (ps: typeof es.provinces) => ps.reduce((s, p) => s + p.level, 0) / ps.length;
    expect(avg(on(2).filter((p) => p.owner < 0))).toBeGreaterThan(avg(on(0).filter((p) => p.owner < 0)));
    // A battle below is fought in the dark of the Hollow Earth.
    const deep = on(1).find((p) => p.owner < 0)!;
    const st = stageBattle(es, deep, 0, [{ def: 'albion_fusiliers', hp: 10 }], -1, deep.garrison);
    expect(st.e.plane).toBe(1);
    expect(createBattle(st.state, st.e).plane).toBe(1);
  });

  it('provinces differ in size: crowded in rich country, vast in the wilds', () => {
    const es = empire();
    const g = geography(es.seed);
    const here = es.provinces.filter((p) => p.plane === 0);
    const owner = provinceRegions(g, here.map((p) => [p.x, p.y]));
    const area = new Array(here.length).fill(0);
    for (const o of owner) if (o >= 0) area[o]++;
    area.sort((a, b) => a - b);
    expect(area[area.length - 1] / area[Math.floor(area.length / 2)]).toBeGreaterThan(2.5);
    expect(area[area.length - 1] / Math.max(1, area[0])).toBeGreaterThan(6);
  });
});
