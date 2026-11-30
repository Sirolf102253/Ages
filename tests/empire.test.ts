import { describe, expect, it } from 'vitest';
import {
  aiSeason, build, createEmpire, incomeOf, invasionTargets, marchTargets, provincesOf, recruit, settleInvasion, startSeason, type EmpireState,
} from '../src/core/empire';
import { battleResults, stageBattle } from '../src/core/empireBattle';
import { autoResolve } from '../src/core/combat/battleAI';
import { createBattle } from '../src/core/combat/battle';
import { newHero } from '../src/core/heroes';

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
    const resolve = (att: { def: string; hp: number }[], p: (typeof es.provinces)[number]) => {
      const st = stageBattle(es, p, 1, att, p.owner, p.garrison);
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
    expect(es.powers.filter((p) => p.alive).length).toBeGreaterThan(0);
    expect(es.provinces.some((p) => p.owner === 1 && !p.capital)).toBe(true);
  }, 60000);
});
