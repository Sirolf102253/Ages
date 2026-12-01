/**
 * Tactical AI: utility scoring per unit. Plays one side's turn at a time so it
 * can command either side of a human battle or both sides of an auto-resolve.
 */
import { SPELLS } from '../data/spells';
import { unitPower, unitDef } from '../data/units';
import type { BattleOutcome, Engagement } from '../engagement';
import type { GameState } from '../types';
import {
  adjacentEnemies, attackStructure, battleGrid, battleOutcome, breachMode, canShoot, castCombatSpell, createBattle, defendUnit,
  effResistance, endSideTurn, expectedBreach, expectedMelee, expectedRanged, has, healAlly, hitChance, isFortification, liveUnits,
  meleeAttack, meleeOptions, moveUnit, passable, rangedAttack, reachable, retreat, spellProblem, type Battle, type BUnit,
  activeProblem, activeReady, activeTargets, useActive,
} from './battle';
import type { ActiveId } from '../data/abilities';

const grid = battleGrid();

function threat(u: BUnit): number {
  let t = (u.attack + u.damage + (u.ranged ? u.ranged.attack + u.ranged.damage : 0)) * (0.5 + 0.5 * (u.hp / u.maxHp));
  if (u.ascendant) t *= 1.6;
  return t;
}

export function sidePower(b: Battle, side: 0 | 1): number {
  let p = 0;
  for (const u of liveUnits(b, side)) p += unitPower(unitDef(u.def), u.hp, u.level);
  return p;
}

/**
 * Walking distance from every hex to the nearest enemy for this unit, going
 * round walls and obstacles (other units ignored). Unreachable hexes get 99.
 */
function walkField(b: Battle, u: BUnit): Int16Array {
  const f = new Int16Array(b.tiles.length).fill(99);
  const queue: number[] = [];
  for (const e of liveUnits(b, (1 - u.side) as 0 | 1)) {
    f[e.pos] = 0;
    queue.push(e.pos);
  }
  for (let qi = 0; qi < queue.length; qi++) {
    const cur = queue[qi];
    for (const n of grid.neighbors(cur)) {
      if (f[n] <= f[cur] + 1 || !passable(b, u, n)) continue;
      f[n] = f[cur] + 1;
      queue.push(n);
    }
  }
  return f;
}

function nearestEnemyDist(b: Battle, u: BUnit, pos: number, field?: Int16Array): number {
  if (field) return field[pos];
  let best = 99;
  for (const e of liveUnits(b, (1 - u.side) as 0 | 1)) best = Math.min(best, grid.distance(pos, e.pos));
  return best;
}

/** Are the walls still keeping the two sides apart (for ground troops)? */
function sealed(b: Battle, u: BUnit): boolean {
  if (!b.walls || has(u, 'flying')) return false;
  return walkField(b, u)[u.pos] >= 99;
}

/** Storm the walls: batter the weakest stretch (the gate first) in reach, or march up to it. */
function actBreach(b: Battle, u: BUnit): boolean {
  if (!b.walls || u.side !== 0 || has(u, 'flying')) return false;
  const forts: number[] = [];
  for (let i = 0; i < b.tiles.length; i++) if (isFortification(b.tiles[i])) forts.push(i);
  if (!forts.length) return false;
  const value = (pos: number, mode: 'melee' | 'ranged') => {
    const t = b.tiles[pos];
    const dmg = expectedBreach(b, u, pos, mode);
    return dmg / Math.max(1, t.hp!) + (t.kind === 'gate' ? 0.35 : 0) + (dmg >= t.hp! * 0.9 ? 0.5 : 0) - (t.kind === 'tower' ? 0.2 : 0);
  };
  // From here, or from somewhere reachable this turn.
  let best: { from: number; pos: number; val: number } | null = null;
  const froms = [u.pos, ...reachable(b, u).keys()];
  for (const from of froms) {
    for (const pos of forts) {
      const mode = breachMode(b, u, pos, from);
      if (!mode) continue;
      const v = value(pos, mode) - (from === u.pos ? 0 : 0.05);
      if (!best || v > best.val) best = { from, pos, val: v };
    }
  }
  if (best) {
    if (best.from !== u.pos) moveUnit(b, u.uid, best.from);
    return attackStructure(b, u.uid, best.pos);
  }
  // Nothing in reach: close on the gate (or the most battered stretch).
  const goal = forts.slice().sort((x, y) => (b.tiles[x].kind === 'gate' ? -10 : 0) + b.tiles[x].hp! - ((b.tiles[y].kind === 'gate' ? -10 : 0) + b.tiles[y].hp!))[0];
  let bestPos = -1;
  let bestD = grid.distance(u.pos, goal);
  for (const [pos] of reachable(b, u)) {
    const d = grid.distance(pos, goal);
    if (d < bestD) {
      bestD = d;
      bestPos = pos;
    }
  }
  if (bestPos < 0) return false;
  moveUnit(b, u.uid, bestPos);
  const mode = breachMode(b, u, goal);
  if (mode) attackStructure(b, u.uid, goal);
  return true;
}

function aiCast(b: Battle): void {
  const side = b.active;
  const s = b.sides[side];
  if (s.ascendantUid == null || s.castThisTurn) return;
  const enemies = liveUnits(b, (1 - side) as 0 | 1);
  const allies = liveUnits(b, side);
  let best: { spell: string; target?: number; val: number } | null = null;
  for (const id of s.spells) {
    const sp = SPELLS[id];
    if (sp.mana > s.mana || sp.mana > s.castingLeft) continue;
    const eff = sp.combat!;
    const consider = (val: number, target?: number) => {
      if (spellProblem(b, side, id, target)) return;
      const v = val / Math.sqrt(sp.mana);
      if (!best || v > best.val) best = { spell: id, target, val: v };
    };
    if (eff.type === 'damage') {
      const expOn = (e: BUnit, strikes: number) => {
        if (eff.element === 'fire' && has(e, 'fireImmune')) return 0;
        if (eff.groundOnly && has(e, 'flying')) return 0;
        const d = Math.min(e.hp, strikes * hitChance(eff.attack, effResistance(e)));
        return d * (threat(e) / 6) + (d >= e.hp * 0.95 ? threat(e) : 0);
      };
      if (eff.all) consider(enemies.reduce((a, e) => a + expOn(e, eff.strikes), 0));
      else for (const e of enemies) consider(expOn(e, eff.strikes) * (eff.chain ? 1.8 : 1), e.uid);
    } else if (eff.type === 'heal') {
      if (eff.all) consider(allies.reduce((a, u) => a + Math.min(eff.amount, u.maxHp - u.hp), 0) * 1.2);
      else for (const u of allies) consider(Math.min(eff.amount, u.maxHp - u.hp) * (u.ascendant ? 2 : 1.2), u.uid);
    } else if (eff.type === 'buff') {
      for (const u of allies) if (!u.acted) consider((threat(u) / 3) * ((eff.attack ?? 0) + (eff.defense ?? 0) + (eff.speed ?? 0) * 0.7 + 0.5), u.uid);
    } else if (eff.type === 'debuff') {
      if (eff.all) consider(enemies.reduce((a, e) => a + (threat(e) / 4) * (-(eff.attack ?? 0) - (eff.defense ?? 0)), 0));
      else for (const e of enemies) consider((threat(e) / 3) * (-(eff.attack ?? 0) - (eff.defense ?? 0)), e.uid);
    }
  }
  const chosen = best as { spell: string; target?: number; val: number } | null;
  if (chosen && chosen.val > 1.2) castCombatSpell(b, side, chosen.spell, chosen.target);
}

function meleeScore(b: Battle, u: BUnit, t: BUnit, from: number): number {
  const charging = from !== u.pos && grid.distance(u.pos, from) >= 2;
  const { dealt, taken } = expectedMelee(b, u, t, charging);
  let s = dealt * (threat(t) / 6) - taken * (threat(u) / 7);
  if (dealt >= t.hp * 0.9) s += threat(t) * 0.8 + 3;
  if (t.ranged) s += 1.2;
  if (t.ascendant) s += 2;
  if (u.ascendant && u.hp < u.maxHp * 0.5) s -= 6;
  if (b.tiles[from].kind === 'rough') s += 0.4;
  return s;
}

function actRanged(b: Battle, u: BUnit): boolean {
  if (!u.ranged || u.ammo <= 0) return false;
  const enemies = liveUnits(b, (1 - u.side) as 0 | 1);
  const positions = [u.pos, ...[...reachable(b, u).keys()].filter((p) => adjacentEnemies(b, u, p).length === 0)];
  if (adjacentEnemies(b, u).length > 0) positions.shift();
  let best: { pos: number; target: BUnit; val: number } | null = null;
  for (const pos of positions) {
    for (const e of enemies) {
      if (!canShoot(b, u, e, pos)) continue;
      const exp = expectedRanged(b, u, e, pos);
      let val = exp * (threat(e) / 6) + (exp >= e.hp * 0.9 ? threat(e) : 0);
      if (pos === u.pos) val += 0.3;
      val += Math.min(3, nearestEnemyDist(b, u, pos)) * 0.15;
      if (!best || val > best.val) best = { pos, target: e, val };
    }
  }
  if (!best) return false;
  if (best.pos !== u.pos) moveUnit(b, u.uid, best.pos);
  // A ready shooting ability: area fire picks the thickest cluster, the rest the chosen target.
  for (const id of ['broadside', 'barrage', 'suppress', 'volley', 'snipe'] as ActiveId[]) {
    if (!activeReady(u, id)) continue;
    let target = best.target;
    if (id === 'barrage' || id === 'suppress') {
      let bv = -1;
      for (const e of liveUnits(b, (1 - u.side) as 0 | 1)) {
        if (activeProblem(b, u, id, e)) continue;
        const cluster = liveUnits(b, (1 - u.side) as 0 | 1).filter((o) => grid.distance(o.pos, e.pos) <= 1 && !(id === 'suppress' && o.status.suppressed)).length;
        const v = cluster * 2 + expectedRanged(b, u, e) * (threat(e) / 6);
        if (v > bv) {
          bv = v;
          target = e;
        }
      }
    }
    if (!activeProblem(b, u, id, target)) return useActive(b, u.uid, id, target.uid);
  }
  return rangedAttack(b, u.uid, best.target.uid);
}

/** Leaders rally the wavering, horrors terrify crowds, spiders and drakes use their gifts. */
function actSpecial(b: Battle, u: BUnit): boolean {
  const allies = liveUnits(b, u.side);
  const enemies = liveUnits(b, (1 - u.side) as 0 | 1);
  if (activeReady(u, 'rally')) {
    const near = allies.filter((a) => grid.distance(a.pos, u.pos) <= 2);
    const wavering = near.filter((a) => a.status.shaken || a.status.suppressed).length;
    const fresh = near.filter((a) => !a.acted && !a.status.inspired && a.uid !== u.uid).length;
    if (wavering >= 1 || (fresh >= 3 && enemies.some((e) => grid.distance(e.pos, u.pos) <= 5))) return useActive(b, u.uid, 'rally');
  }
  if (activeReady(u, 'terror')) {
    const n = enemies.filter((e) => grid.distance(e.pos, u.pos) <= 2 && !e.status.inspired && !e.status.shaken).length;
    if (n >= 2) return useActive(b, u.uid, 'terror');
  }
  // At sea: torpedoes at the worst threat, smoke when under the guns, lights in the dark.
  if (activeReady(u, 'torpedo')) {
    let best: BUnit | null = null;
    for (const [tid] of activeTargets(b, u, 'torpedo')) {
      const e = enemies.find((x) => x.uid === tid)!;
      if (!best || threat(e) > threat(best)) best = e;
    }
    if (best) return useActive(b, u.uid, 'torpedo', best.uid);
  }
  if (activeReady(u, 'smoke') && !u.status.screened) {
    const guns = enemies.filter((e) => e.ranged && e.ammo > 0 && grid.distance(e.pos, u.pos) <= (e.ranged.range ?? 0)).length;
    if (guns >= 2 && u.hp < u.maxHp * 0.75) return useActive(b, u.uid, 'smoke');
  }
  if (activeReady(u, 'searchlight')) {
    const dark = b.plane === 1 ? allies.filter((a) => grid.distance(a.pos, u.pos) <= 3 && !a.abilities.includes('darksight') && !a.status.lit).length : 0;
    const hidden = enemies.filter((e) => grid.distance(e.pos, u.pos) <= 3 && (e.status.screened || b.tiles[e.pos]?.deco === 'fog')).length;
    if (dark >= 2 || hidden >= 1) return useActive(b, u.uid, 'searchlight');
  }
  for (const id of ['firebreath', 'web'] as ActiveId[]) {
    if (!activeReady(u, id)) continue;
    let best: BUnit | null = null;
    let bv = 0;
    for (const [tid] of activeTargets(b, u, id)) {
      const e = enemies.find((x) => x.uid === tid)!;
      const v = id === 'web' ? (e.status.entangled ? 0 : threat(e) * (e.ranged ? 0.6 : 1)) : enemies.filter((o) => grid.distance(o.pos, e.pos) <= 1 && !o.abilities.includes('fireImmune')).length * 4;
      if (v > bv) {
        bv = v;
        best = e;
      }
    }
    if (best && bv >= (id === 'web' ? 5 : 4)) return useActive(b, u.uid, id, best.uid);
  }
  return false;
}

function actHeal(b: Battle, u: BUnit): boolean {
  if (!has(u, 'healer')) return false;
  const wounded = liveUnits(b, u.side).filter((a) => a.uid !== u.uid && (a.maxHp - a.hp >= 5 || a.status.poisoned || a.status.burning) && grid.distance(a.pos, u.pos) === 1);
  wounded.sort((a, c) => threat(c) - threat(a));
  if (wounded[0]) return healAlly(b, u.uid, wounded[0].uid);
  return false;
}

function advance(b: Battle, u: BUnit): boolean {
  const r = reachable(b, u);
  if (r.size === 0) return false;
  const field = b.walls && !has(u, 'flying') ? walkField(b, u) : undefined;
  const here = nearestEnemyDist(b, u, u.pos, field);
  const keepAway = !!u.ranged && u.ammo > 0;
  let bestPos = -1;
  let bestVal = -Infinity;
  for (const [pos] of r) {
    const d = nearestEnemyDist(b, u, pos, field);
    let val = keepAway ? -Math.abs(d - Math.max(2, (u.ranged?.range ?? 3) - 1)) : -d;
    if (keepAway && d <= 1) val -= 5;
    if (b.tiles[pos].kind === 'rough') val += 0.3;
    if (u.ascendant) val -= d <= 1 ? 4 : 0;
    if (val > bestVal) {
      bestVal = val;
      bestPos = pos;
    }
  }
  const curVal = keepAway ? -Math.abs(here - Math.max(2, (u.ranged?.range ?? 3) - 1)) : -here;
  if (bestPos < 0 || bestVal <= curVal) return false;
  return moveUnit(b, u.uid, bestPos);
}

function actUnit(b: Battle, u: BUnit): void {
  if (has(u, 'settler')) {
    defendUnit(b, u.uid);
    return;
  }
  if (actHeal(b, u)) return;
  if (actSpecial(b, u)) return;
  const adj = adjacentEnemies(b, u);
  // Artillery outside sealed walls pounds the gate rather than the troops behind it.
  if (b.walls && u.side === 0 && u.ranged && u.ammo > 0 && has(u, 'siege') && sealed(b, u) && actBreach(b, u)) return;
  // Weak melee shooters stepping away from contact first.
  if (u.ranged && u.ammo > 0 && (adj.length === 0 || u.attack < 4)) {
    if (actRanged(b, u)) return;
  }
  const opts = meleeOptions(b, u);
  let best: { target: number; from: number; val: number } | null = null;
  for (const [tid, from] of opts) {
    const t = b.units.find((x) => x.uid === tid)!;
    const val = meleeScore(b, u, t, from);
    if (!best || val > best.val) best = { target: tid, from, val };
  }
  const threshold = u.ranged && u.ammo > 0 ? 0.5 : -1.5;
  if (best && best.val > threshold) {
    if (best.from !== u.pos) moveUnit(b, u.uid, best.from);
    for (const id of ['ram', 'overrun', 'bayonet'] as ActiveId[]) if (activeReady(u, id) && useActive(b, u.uid, id, best.target)) return;
    if (meleeAttack(b, u.uid, best.target)) return;
  }
  // Behind intact walls the attackers must breach them; the defenders sit tight.
  if (b.walls && sealed(b, u)) {
    if (u.side === 0) {
      if (actBreach(b, u)) return;
    } else if (!u.ranged || u.ammo <= 0) {
      defendUnit(b, u.uid);
      return;
    }
  }
  // Defenders let attackers come to them in the opening rounds.
  if (u.side === 1 && b.round <= 2 && !u.ranged && b.sides[1].defenseBonus > 0) {
    defendUnit(b, u.uid);
    return;
  }
  if (u.ascendant && u.hp < u.maxHp * 0.4 && adj.length === 0) {
    defendUnit(b, u.uid);
    return;
  }
  if (advance(b, u)) {
    // after advancing, try to shoot or strike if now possible
    if (u.ranged && u.ammo > 0 && actRanged(b, u)) return;
    const o2 = meleeOptions(b, u);
    for (const [tid, from] of o2) if (from === u.pos) {
      const t = b.units.find((x) => x.uid === tid)!;
      if (meleeScore(b, u, t, from) > threshold) {
        meleeAttack(b, u.uid, tid);
        return;
      }
    }
    return;
  }
  defendUnit(b, u.uid);
}

/** Play the active side's whole turn and pass to the other side. */
export function aiPlaySide(b: Battle): void {
  if (!aiOpenSide(b)) return;
  const done = new Set<number>();
  for (let u = aiNextUnit(b, done); u && !b.over; u = aiNextUnit(b, done)) aiActUnit(b, u, done);
  if (!b.over) endSideTurn(b);
}

/**
 * The start of the active side's turn under the AI: a hopeless attacker
 * withdraws, and a ritual may be cast. False if the battle (or the turn) is over.
 */
export function aiOpenSide(b: Battle): boolean {
  if (b.over) return false;
  const side = b.active;
  // Hopeless attackers withdraw.
  if (side === 0 && b.round >= 3) {
    const mine = sidePower(b, 0);
    const theirs = sidePower(b, 1);
    if (mine < theirs * 0.25 && b.sides[0].owner !== -1) {
      retreat(b, 0);
      return false;
    }
  }
  aiCast(b);
  return !b.over;
}

/**
 * The next unit of the active side the AI would move (shooters first, then the
 * quickest), leaving out those it has already handled this turn (`done`).
 */
export function aiNextUnit(b: Battle, done: Set<number>): BUnit | null {
  if (b.over) return null;
  const order = liveUnits(b, b.active)
    .filter((u) => !u.acted && !done.has(u.uid))
    .sort((a, c) => {
      const ar = a.ranged && a.ammo > 0 ? 1 : 0;
      const cr = c.ranged && c.ammo > 0 ? 1 : 0;
      if (ar !== cr) return cr - ar;
      return c.speed - a.speed;
    });
  return order[0] ?? null;
}

/** One unit's turn under the AI (for battles played a step at a time). */
export function aiActUnit(b: Battle, u: BUnit, done: Set<number>): void {
  done.add(u.uid);
  if (!b.over && u.alive && !u.acted) actUnit(b, u);
}

export function runBattleToEnd(b: Battle): void {
  let guard = 0;
  while (!b.over && guard++ < 200) aiPlaySide(b);
}

export function autoResolve(state: GameState, e: Engagement): BattleOutcome {
  const b = createBattle(state, e, []);
  runBattleToEnd(b);
  return battleOutcome(b);
}

/** Cheap win-probability estimate used by the strategic AI. */
export function estimateOdds(attackerPower: number, defenderPower: number): number {
  if (defenderPower <= 0) return 1;
  const r = attackerPower / defenderPower;
  return Math.max(0, Math.min(1, 0.5 + (Math.log(r) / Math.log(3)) * 0.5));
}
