/**
 * Tactical battle rules. A Battle is standalone state created from an
 * Engagement; the battle AI and the player's UI both drive it through the
 * same functions. Results are written back with battleOutcome().
 */
import { Grid } from '../hex';
import { makeRng, rand, randInt, shuffle, type RngState } from '../rng';
import { EMBERDEEP, SKEIN, TERRAIN, type BattleCover, type PlaneId, type TerrainId } from '../data/terrain';
import { ARCANE_KINDS, hasAbility, isCargo, isShooter, unitDef, type Ability, type RangedDef } from '../data/units';
import { SPELLS, type CombatEffect } from '../data/spells';
import { cityYields } from '../economy';
import { isFleet } from '../movement';
import type { BattleOutcome, Engagement } from '../engagement';
import { unitLevel, unitMaxHp, unitName } from '../state';
import type { GameState } from '../types';
import { NEUTRAL } from '../types';

export const BF_W = 13;
export const BF_H = 9;
export const MAX_ROUNDS = 25;
const bgrid = new Grid(BF_W, BF_H);
export function battleGrid(): Grid {
  return bgrid;
}

export type BTileKind = 'open' | 'rough' | 'block' | 'hazard' | 'water';
export interface BTile {
  kind: BTileKind;
  /** Decoration for the renderer. */
  deco: BattleCover | 'none';
}

export interface Buffs {
  attack: number;
  defense: number;
  speed: number;
  resistance: number;
}

export interface BUnit {
  uid: number;
  side: 0 | 1;
  def: string;
  name: string;
  hp: number;
  maxHp: number;
  attack: number;
  defense: number;
  damage: number;
  resistance: number;
  speed: number;
  ranged: RangedDef | null;
  ammo: number;
  abilities: Ability[];
  level: number;
  pos: number;
  movesLeft: number;
  moved: number;
  acted: boolean;
  retaliated: boolean;
  defending: boolean;
  buffs: Buffs;
  xp: number;
  alive: boolean;
  ascendant: boolean;
}

export interface BattleSide {
  owner: number;
  isAI: boolean;
  name: string;
  color: number;
  ascendantUid: number | null;
  spells: string[];
  mana: number;
  castingLeft: number;
  manaSpent: number;
  castThisTurn: boolean;
  retreated: boolean;
  /** Side-wide defence bonus (terrain for defender, walls). */
  defenseBonus: number;
}

export type BattleFx =
  | { t: 'move'; uid: number; path: number[] }
  | { t: 'melee'; uid: number; target: number; hits: number; strikes: number; dmg: number; killed: boolean; retaliation?: boolean }
  | { t: 'ranged'; uid: number; target: number; hits: number; strikes: number; dmg: number; killed: boolean; kind: string }
  | { t: 'spell'; side: 0 | 1; spell: string; caster: number | null; hits: { uid: number; dmg?: number; heal?: number; killed?: boolean }[] }
  | { t: 'heal'; uid: number; target: number; amount: number }
  | { t: 'defend'; uid: number }
  | { t: 'regen'; uid: number; amount: number }
  | { t: 'turn'; side: 0 | 1; round: number }
  | { t: 'end'; winner: 0 | 1; reason: string };

export interface Battle {
  tiles: BTile[];
  units: BUnit[];
  sides: [BattleSide, BattleSide];
  round: number;
  active: 0 | 1;
  rng: RngState;
  log: string[];
  fx: BattleFx[];
  over: boolean;
  winner: 0 | 1 | null;
  plane: PlaneId;
  terrain: TerrainId;
  cityName: string | null;
  engagement: Engagement;
}

// ───────────────────────── construction ─────────────────────────

const DEPLOY_ROWS = [4, 3, 5, 2, 6, 1, 7, 0, 8];

export type FieldMode = 'land' | 'sea' | 'shore';

function makeField(rng: RngState, terrain: TerrainId, isCity: boolean, mode: FieldMode = 'land'): BTile[] {
  if (mode === 'sea') return Array.from({ length: BF_W * BF_H }, () => ({ kind: 'water' as BTileKind, deco: 'none' as const }));
  const tiles: BTile[] = Array.from({ length: BF_W * BF_H }, () => ({ kind: 'open', deco: 'none' }));
  const cover = TERRAIN[terrain].cover;
  const counts: Record<string, [number, number]> = {
    none: [2, 1], trees: [12, 4], rocks: [7, 6], crystals: [7, 5], fungi: [10, 4], spires: [6, 7], reeds: [12, 1], dunes: [8, 2], magma: [4, 3],
  };
  const [rough, block] = counts[cover] ?? [3, 2];
  const free = shuffle(rng, Array.from({ length: BF_W * BF_H }, (_, i) => i).filter((i) => {
    const c = bgrid.col(i);
    return c >= 3 && c <= BF_W - 4;
  }));
  let k = 0;
  for (let i = 0; i < block && k < free.length; i++, k++) {
    tiles[free[k]] = { kind: cover === 'magma' ? 'hazard' : 'block', deco: cover === 'none' ? 'rocks' : cover };
  }
  for (let i = 0; i < rough && k < free.length; i++, k++) {
    tiles[free[k]] = { kind: 'rough', deco: cover === 'none' ? 'reeds' : cover };
  }
  if (mode === 'shore') {
    // The attacking fleet holds a strip of sea along the west edge.
    for (let i = 0; i < tiles.length; i++) if (bgrid.col(i) <= 2) tiles[i] = { kind: 'water', deco: 'none' };
  }
  if (isCity) {
    // Rubble and barricades near the defender's edge.
    for (let r = 0; r < BF_H; r += 2) {
      const i = bgrid.index(BF_W - 3, r);
      if (tiles[i].kind === 'open') tiles[i] = { kind: 'rough', deco: 'rocks' };
    }
  }
  return tiles;
}

function toBUnit(state: GameState, uid: number, side: 0 | 1): BUnit {
  const u = state.units[uid];
  const d = unitDef(u.def);
  const lvl = unitLevel(u);
  return {
    uid,
    side,
    def: u.def,
    name: unitName(u),
    hp: u.hp,
    maxHp: unitMaxHp(u),
    attack: d.attack + lvl,
    defense: d.defense + lvl,
    damage: d.damage,
    resistance: d.resistance + (lvl >= 3 ? 1 : 0),
    speed: d.speed,
    ranged: d.ranged ? { ...d.ranged, attack: d.ranged.attack + lvl } : null,
    ammo: d.ranged?.ammo ?? 0,
    abilities: [...d.abilities],
    level: lvl,
    pos: -1,
    movesLeft: 0,
    moved: 0,
    acted: false,
    retaliated: false,
    defending: false,
    buffs: { attack: 0, defense: 0, speed: 0, resistance: 0 },
    xp: 0,
    alive: u.hp > 0,
    ascendant: d.abilities.includes('ascendant'),
  };
}

function deploy(b: Battle, side: 0 | 1) {
  const units = b.units.filter((u) => u.side === side);
  const front = side === 0 ? 1 : BF_W - 2;
  const back = side === 0 ? 0 : BF_W - 1;
  const shooter = (u: BUnit) => isShooter(unitDef(u.def)) && !u.abilities.includes('settler');
  const melee = units.filter((u) => !shooter(u));
  const shooters = units.filter((u) => shooter(u));
  const place = (list: BUnit[], col: number, fallback: number) => {
    let ri = 0;
    for (const u of list) {
      let placed = false;
      while (ri < DEPLOY_ROWS.length && !placed) {
        const i = bgrid.index(col, DEPLOY_ROWS[ri++]);
        if ((b.tiles[i].kind === 'open' || b.tiles[i].kind === 'water') && terrainOk(b, u, i) && !b.units.some((o) => o.pos === i)) {
          u.pos = i;
          placed = true;
        }
      }
      if (!placed) {
        for (let r = 0; r < BF_H && !placed; r++) {
          const i = bgrid.index(fallback, DEPLOY_ROWS[r]);
          if (!b.units.some((o) => o.pos === i)) {
            u.pos = i;
            b.tiles[i] = { kind: has(u, 'naval') ? 'water' : 'open', deco: 'none' };
            placed = true;
          }
        }
      }
    }
  };
  place(melee, front, back);
  place(shooters, back, front);
}

export function createBattle(state: GameState, e: Engagement, humanControlled: number[] = []): Battle {
  const seed = randInt(state.rng, 1, 2 ** 31 - 1);
  const rng = makeRng(seed);
  const attackerArmy = state.armies[e.attackerArmyId];
  const defArmy = e.defenderArmyId != null ? state.armies[e.defenderArmyId] : undefined;
  const city = e.cityId != null ? state.cities[e.cityId] : undefined;
  const terrain = state.planes[e.plane].terrain[e.tile];

  // Troops carried aboard ship sit out a sea battle (and drown if their ships are sunk).
  // A landing party fights ashore, so this keys on where the battle is, not where the army stands.
  const seaBattle = !!TERRAIN[terrain].water;
  const fighters = (army: typeof attackerArmy | undefined): number[] => {
    if (!army) return [];
    if (!seaBattle) return army.units;
    return army.units.filter((id) => !isCargo(unitDef(state.units[id].def)));
  };
  const attUnits = fighters(attackerArmy);
  const defUnits = fighters(defArmy);
  const sideFor = (owner: number, armyUnits: number[], defenseBonus: number): BattleSide => {
    const p = owner === NEUTRAL ? undefined : state.players[owner];
    const asc = p?.ascendantId != null && armyUnits.includes(p.ascendantId) ? p.ascendantId : null;
    return {
      owner,
      isAI: owner === NEUTRAL || !humanControlled.includes(owner),
      name: p ? p.name : 'Independents',
      color: p ? p.color : 0x8a8a8a,
      ascendantUid: asc,
      spells: p ? p.knownSpells.filter((s) => SPELLS[s].kind === 'combat') : [],
      mana: p?.mana ?? 0,
      castingLeft: p?.castingLeft ?? 0,
      manaSpent: 0,
      castThisTurn: false,
      retreated: false,
      defenseBonus,
    };
  };
  const cityDef = city ? cityYields(state, city).defense : 0;
  const terrDef = TERRAIN[terrain].defense;
  const b: Battle = {
    tiles: makeField(rng, terrain, !!city, TERRAIN[terrain].water ? 'sea' : isFleet(attackerArmy.units.map((id) => unitDef(state.units[id].def))) ? 'shore' : 'land'),
    units: [],
    sides: [sideFor(e.attacker, attUnits, 0), sideFor(e.defender, defUnits, terrDef + cityDef)],
    round: 1,
    active: 0,
    rng,
    log: [],
    fx: [],
    over: false,
    winner: null,
    plane: e.plane,
    terrain,
    cityName: city?.name ?? null,
    engagement: e,
  };
  for (const uid of attUnits) b.units.push(toBUnit(state, uid, 0));
  for (const uid of defUnits) b.units.push(toBUnit(state, uid, 1));
  deploy(b, 0);
  deploy(b, 1);
  startSideTurn(b, 0);
  checkEnd(b);
  return b;
}

// ───────────────────────── queries ─────────────────────────

export function unitAt(b: Battle, pos: number): BUnit | undefined {
  return b.units.find((u) => u.alive && u.pos === pos);
}

export function liveUnits(b: Battle, side?: 0 | 1): BUnit[] {
  return b.units.filter((u) => u.alive && (side == null || u.side === side));
}

export function getUnit(b: Battle, uid: number): BUnit | undefined {
  return b.units.find((u) => u.uid === uid);
}

export function has(u: BUnit, a: Ability): boolean {
  return u.abilities.includes(a);
}

export function adjacentEnemies(b: Battle, u: BUnit, pos = u.pos): BUnit[] {
  const out: BUnit[] = [];
  for (const n of bgrid.neighbors(pos)) {
    const o = unitAt(b, n);
    if (o && o.side !== u.side) out.push(o);
  }
  return out;
}

/** Planar battlefield conditions. */
function planePenalty(b: Battle, u: BUnit): { attack: number; defense: number; range: number } {
  if (b.plane === EMBERDEEP && !has(u, 'darksight')) return { attack: -1, defense: 0, range: -1 };
  if (b.plane === SKEIN && !has(u, 'astral') && !has(u, 'flying')) return { attack: 0, defense: -1, range: 0 };
  return { attack: 0, defense: 0, range: 0 };
}

/** +1 attack while another living unit on the same side has Leader. */
export function leaderBonus(b: Battle, u: BUnit): number {
  return b.units.some((o) => o.alive && o.side === u.side && o.uid !== u.uid && has(o, 'leader')) ? 1 : 0;
}

/** Ranged attack value of `a` shooting `d` from `from`, all modifiers included. */
export function effRangedAttack(b: Battle, a: BUnit, d: BUnit, from = a.pos): number {
  if (!a.ranged) return 0;
  let atk = a.ranged.attack + a.buffs.attack + planePenalty(b, a).attack + leaderBonus(b, a);
  if (bgrid.distance(from, d.pos) > Math.ceil(effRange(b, a) / 2) && !has(a, 'marksman')) atk -= 2;
  if (has(d, 'elusive')) atk -= 3;
  return atk;
}

export function effAttack(b: Battle, u: BUnit, charging = false): number {
  let a = u.attack + u.buffs.attack + planePenalty(b, u).attack + leaderBonus(b, u);
  if (charging && has(u, 'charge')) a += 2;
  for (const e of adjacentEnemies(b, u)) if (has(e, 'fear')) {
    a -= 1;
    break;
  }
  return a;
}

export function effDefense(b: Battle, u: BUnit): number {
  let d = u.defense + u.buffs.defense + planePenalty(b, u).defense + b.sides[u.side].defenseBonus;
  if (b.tiles[u.pos]?.kind === 'rough' && !has(u, 'flying')) d += 1;
  if (u.defending) d += 2;
  return d;
}

export function effResistance(u: BUnit): number {
  return u.resistance + u.buffs.resistance;
}

export function effRange(b: Battle, u: BUnit): number {
  if (!u.ranged) return 0;
  return Math.max(1, u.ranged.range + planePenalty(b, u).range);
}

export function hitChance(attack: number, defense: number): number {
  return Math.max(0.1, Math.min(0.95, 0.55 + 0.08 * (attack - defense)));
}

function roll(b: Battle, attack: number, defense: number, strikes: number): number {
  const p = hitChance(attack, defense);
  let hits = 0;
  for (let i = 0; i < strikes; i++) if (rand(b.rng) < p) hits++;
  return hits;
}

/** Tactical move cost into a tile, or null if it can't be entered. */
function tileCost(b: Battle, u: BUnit, pos: number): number | null {
  const t = b.tiles[pos];
  if (has(u, 'naval')) return t.kind === 'water' ? 1 : null;
  if (has(u, 'flying')) return 1; // flyers hop over anything
  if (t.kind === 'water') return null;
  if (t.kind === 'block') return null;
  if (t.kind === 'hazard') return has(u, 'fireImmune') ? 1 : null;
  if (t.kind === 'rough') return has(u, 'forester') || has(u, 'mountaineer') ? 1 : 2;
  return 1;
}

/** Can this unit stand on this tile's terrain at all (ignoring occupants)? */
function terrainOk(b: Battle, u: BUnit, pos: number): boolean {
  const t = b.tiles[pos];
  if (has(u, 'naval')) return t.kind === 'water';
  if (t.kind === 'water') return has(u, 'flying');
  return true;
}

function canEndOn(b: Battle, u: BUnit, pos: number): boolean {
  const t = b.tiles[pos];
  if (!terrainOk(b, u, pos)) return false;
  if (t.kind === 'block') return false;
  if (t.kind === 'hazard' && !has(u, 'fireImmune') && !has(u, 'flying')) return false;
  return !unitAt(b, pos);
}

function explore(b: Battle, u: BUnit): { best: Map<number, number>; prev: Map<number, number> } {
  const best = new Map<number, number>([[u.pos, u.movesLeft]]);
  const prev = new Map<number, number>();
  const queue: number[] = [u.pos];
  while (queue.length) {
    queue.sort((a, c) => best.get(c)! - best.get(a)!);
    const cur = queue.shift()!;
    const left = best.get(cur)!;
    if (cur !== u.pos && adjacentEnemies(b, u, cur).length > 0) continue; // zone of control
    for (const n of bgrid.neighbors(cur)) {
      const occ = unitAt(b, n);
      if (occ && occ.side !== u.side) continue;
      const c = tileCost(b, u, n);
      if (c == null || c > left) continue;
      const nl = left - c;
      if ((best.get(n) ?? -1) < nl) {
        best.set(n, nl);
        prev.set(n, cur);
        queue.push(n);
      }
    }
  }
  return { best, prev };
}

/**
 * Tiles the unit can move to this activation → remaining moves after.
 * Zone of control: entering a tile adjacent to an enemy ends movement.
 */
export function reachable(b: Battle, u: BUnit): Map<number, { left: number; prev: number }> {
  const out = new Map<number, { left: number; prev: number }>();
  if (u.acted || u.movesLeft <= 0) return out;
  const { best, prev } = explore(b, u);
  for (const [pos, left] of best) {
    if (pos === u.pos || !canEndOn(b, u, pos)) continue;
    out.set(pos, { left, prev: prev.get(pos)! });
  }
  return out;
}

export function pathTo(b: Battle, u: BUnit, dest: number): number[] | null {
  if (u.acted || u.movesLeft <= 0 || !canEndOn(b, u, dest)) return null;
  const { best, prev } = explore(b, u);
  if (!best.has(dest)) return null;
  const path: number[] = [];
  for (let t = dest; t !== u.pos; t = prev.get(t)!) {
    path.push(t);
    if (path.length > 50) return null;
  }
  return path.reverse();
}

export function canShoot(b: Battle, u: BUnit, target: BUnit, from = u.pos): boolean {
  if (!u.ranged || u.ammo <= 0 || u.acted || !target.alive || target.side === u.side) return false;
  if (adjacentEnemies(b, u, from).length > 0) return false;
  return bgrid.distance(from, target.pos) <= effRange(b, u);
}

export function canMelee(_b: Battle, u: BUnit, target: BUnit): boolean {
  if (u.acted || !target.alive || target.side === u.side) return false;
  if (has(u, 'settler')) return false;
  return bgrid.distance(u.pos, target.pos) === 1;
}

/** For each enemy, the best tile (or current) from which the unit can melee it this activation. */
export function meleeOptions(b: Battle, u: BUnit): Map<number, number> {
  const out = new Map<number, number>();
  if (u.acted || has(u, 'settler')) return out;
  const tiles = [u.pos, ...reachable(b, u).keys()];
  for (const t of tiles) {
    for (const e of adjacentEnemies(b, u, t)) {
      if (!out.has(e.uid)) out.set(e.uid, t);
      else if (t === u.pos) out.set(e.uid, t);
      else {
        // prefer rough terrain to attack from
        const cur = out.get(e.uid)!;
        if (cur !== u.pos && b.tiles[t].kind === 'rough' && b.tiles[cur].kind !== 'rough') out.set(e.uid, t);
      }
    }
  }
  return out;
}

// ───────────────────────── expected values (AI & UI) ─────────────────────────

export function expectedMelee(b: Battle, a: BUnit, d: BUnit, charging = false): { dealt: number; taken: number } {
  const p = hitChance(effAttack(b, a, charging), effDefense(b, d));
  let dealt = a.damage * p;
  if (has(a, 'poison')) dealt *= 1.33;
  let taken = 0;
  if (!d.retaliated && !has(d, 'settler')) {
    taken = d.damage * hitChance(effAttack(b, d), effDefense(b, a));
    if (!has(d, 'firstStrike') || has(a, 'firstStrike')) taken *= Math.max(0, 1 - dealt / Math.max(1, d.hp)) * 0.7 + 0.3;
  }
  return { dealt: Math.min(dealt, d.hp), taken: Math.min(taken, a.hp) };
}

export function rangedDefenseOf(u: BUnit, b: Battle, kind: string): number {
  return (ARCANE_KINDS as readonly string[]).includes(kind) ? effResistance(u) : effDefense(b, u);
}

export function expectedRanged(b: Battle, a: BUnit, d: BUnit, from = a.pos): number {
  if (!a.ranged) return 0;
  if (a.ranged.kind === 'fire' && has(d, 'fireImmune')) return 0;
  return Math.min(d.hp, a.ranged.damage * hitChance(effRangedAttack(b, a, d, from), rangedDefenseOf(d, b, a.ranged.kind)));
}

// ───────────────────────── actions ─────────────────────────

function damageUnit(b: Battle, u: BUnit, dmg: number): boolean {
  u.hp -= dmg;
  if (u.hp <= 0) {
    u.hp = 0;
    u.alive = false;
    b.log.push(`${u.name} falls.`);
    return true;
  }
  return false;
}

export function moveUnit(b: Battle, uid: number, dest: number): boolean {
  const u = getUnit(b, uid);
  if (!u || !u.alive || u.side !== b.active || b.over) return false;
  const r = reachable(b, u);
  const info = r.get(dest);
  if (!info) return false;
  const path = pathTo(b, u, dest) ?? [dest];
  u.movesLeft = info.left;
  u.moved += path.length;
  u.pos = dest;
  if (adjacentEnemies(b, u).length > 0) u.movesLeft = 0;
  b.fx.push({ t: 'move', uid, path });
  return true;
}

function strikeMelee(b: Battle, a: BUnit, d: BUnit, charging: boolean, retaliation: boolean): void {
  const strikes = a.damage;
  const hits = roll(b, effAttack(b, a, charging), effDefense(b, d), strikes);
  let dmg = hits;
  if (has(a, 'poison')) dmg += Math.floor(hits / 3);
  if (has(a, 'lifesteal') && !has(d, 'undead')) a.hp = Math.min(a.maxHp, a.hp + Math.floor(dmg / 2));
  dmg = Math.min(dmg, d.hp);
  const killed = damageUnit(b, d, dmg);
  a.xp += killed ? 4 : 1;
  b.fx.push({ t: 'melee', uid: a.uid, target: d.uid, hits, strikes, dmg, killed, retaliation });
  b.log.push(`${a.name} ${retaliation ? 'strikes back at' : 'attacks'} ${d.name}: ${hits}/${strikes} hits, ${dmg} damage.`);
}

export function meleeAttack(b: Battle, uid: number, targetUid: number): boolean {
  const a = getUnit(b, uid);
  const d = getUnit(b, targetUid);
  if (!a || !d || a.side !== b.active || b.over) return false;
  if (!canMelee(b, a, d)) return false;
  const charging = a.moved >= 2;
  const firstStrike = has(d, 'firstStrike') && !has(a, 'firstStrike') && !d.retaliated;
  if (firstStrike) {
    strikeMelee(b, d, a, false, true);
    d.retaliated = true;
  }
  if (a.alive) strikeMelee(b, a, d, charging, false);
  if (!firstStrike && d.alive && a.alive && !d.retaliated && !has(d, 'settler')) {
    strikeMelee(b, d, a, false, true);
    d.retaliated = true;
  }
  a.acted = true;
  a.movesLeft = 0;
  a.defending = false;
  checkEnd(b);
  return true;
}

export function rangedAttack(b: Battle, uid: number, targetUid: number): boolean {
  const a = getUnit(b, uid);
  const d = getUnit(b, targetUid);
  if (!a || !d || a.side !== b.active || b.over || !a.ranged) return false;
  if (!canShoot(b, a, d)) return false;
  a.ammo--;
  let hits = 0;
  if (!(a.ranged.kind === 'fire' && has(d, 'fireImmune'))) {
    hits = roll(b, effRangedAttack(b, a, d), rangedDefenseOf(d, b, a.ranged.kind), a.ranged.damage);
  }
  const dmg = Math.min(hits, d.hp);
  const killed = damageUnit(b, d, dmg);
  a.xp += killed ? 4 : 1;
  b.fx.push({ t: 'ranged', uid, target: targetUid, hits, strikes: a.ranged.damage, dmg, killed, kind: a.ranged.kind });
  b.log.push(`${a.name} shoots ${d.name}: ${dmg} damage.`);
  a.acted = true;
  a.movesLeft = 0;
  checkEnd(b);
  return true;
}

export function healAlly(b: Battle, uid: number, targetUid: number): boolean {
  const a = getUnit(b, uid);
  const t = getUnit(b, targetUid);
  if (!a || !t || !a.alive || !t.alive || a.side !== b.active || t.side !== a.side || a.acted) return false;
  if (!has(a, 'healer') || bgrid.distance(a.pos, t.pos) > 1 || t.hp >= t.maxHp || a.uid === t.uid) return false;
  const amount = Math.min(5, t.maxHp - t.hp);
  t.hp += amount;
  a.acted = true;
  a.movesLeft = 0;
  a.xp += 1;
  b.fx.push({ t: 'heal', uid, target: targetUid, amount });
  b.log.push(`${a.name} heals ${t.name} for ${amount}.`);
  return true;
}

export function defendUnit(b: Battle, uid: number): boolean {
  const u = getUnit(b, uid);
  if (!u || !u.alive || u.side !== b.active || u.acted) return false;
  u.defending = true;
  u.acted = true;
  u.movesLeft = 0;
  b.fx.push({ t: 'defend', uid });
  return true;
}

export function spellProblem(b: Battle, side: 0 | 1, spellId: string, targetUid?: number): string | null {
  const s = b.sides[side];
  const sp = SPELLS[spellId];
  if (!sp || sp.kind !== 'combat') return 'Not a combat spell';
  if (b.active !== side) return 'Not your turn';
  if (s.ascendantUid == null) return 'Your Luminary is not in this battle';
  const asc = getUnit(b, s.ascendantUid);
  if (!asc || !asc.alive) return 'Your Luminary has fallen';
  if (s.castThisTurn) return 'Already cast a spell this round';
  if (!s.spells.includes(spellId)) return 'Spell not known';
  if (s.mana < sp.mana) return 'Not enough aether';
  if (s.castingLeft < sp.mana) return 'Casting skill exhausted';
  if (sp.target === 'enemy' || sp.target === 'ally') {
    const t = targetUid != null ? getUnit(b, targetUid) : undefined;
    if (!t || !t.alive) return 'Choose a target';
    if (sp.target === 'enemy' && t.side === side) return 'Choose an enemy';
    if (sp.target === 'ally' && t.side !== side) return 'Choose an ally';
  }
  return null;
}

function spellDamage(b: Battle, target: BUnit, eff: Extract<CombatEffect, { type: 'damage' }>, strikes: number): number {
  if (eff.element === 'fire' && has(target, 'fireImmune')) return 0;
  if (eff.groundOnly && has(target, 'flying')) return 0;
  const hits = roll(b, eff.attack, effResistance(target), strikes);
  return Math.min(hits, target.hp);
}

export function castCombatSpell(b: Battle, side: 0 | 1, spellId: string, targetUid?: number): boolean {
  if (spellProblem(b, side, spellId, targetUid)) return false;
  const s = b.sides[side];
  const sp = SPELLS[spellId];
  const eff = sp.combat!;
  s.mana -= sp.mana;
  s.castingLeft -= sp.mana;
  s.manaSpent += sp.mana;
  s.castThisTurn = true;
  const caster = s.ascendantUid != null ? getUnit(b, s.ascendantUid) : undefined;
  const hits: { uid: number; dmg?: number; heal?: number; killed?: boolean }[] = [];
  const enemies = liveUnits(b, (1 - side) as 0 | 1);
  const allies = liveUnits(b, side);
  const target = targetUid != null ? getUnit(b, targetUid) : undefined;
  switch (eff.type) {
    case 'damage': {
      let targets: BUnit[];
      if (eff.all) targets = enemies;
      else if (eff.chain && target) {
        targets = [target];
        let last = target;
        for (let i = 1; i < eff.chain; i++) {
          const next = enemies.filter((e) => !targets.includes(e)).sort((x, y) => bgrid.distance(last.pos, x.pos) - bgrid.distance(last.pos, y.pos))[0];
          if (!next || bgrid.distance(last.pos, next.pos) > 3) break;
          targets.push(next);
          last = next;
        }
      } else targets = target ? [target] : [];
      targets.forEach((t, i) => {
        const strikes = eff.chain ? Math.max(2, eff.strikes - i * 2) : eff.strikes;
        const dmg = spellDamage(b, t, eff, strikes);
        const killed = damageUnit(b, t, dmg);
        if (eff.slow) t.buffs.speed -= 1;
        if (eff.lifesteal && caster) caster.hp = Math.min(caster.maxHp, caster.hp + dmg);
        hits.push({ uid: t.uid, dmg, killed });
      });
      break;
    }
    case 'heal': {
      const targets = eff.all ? allies : target ? [target] : [];
      for (const t of targets) {
        const amount = Math.min(eff.amount, t.maxHp - t.hp);
        t.hp += amount;
        hits.push({ uid: t.uid, heal: amount });
      }
      break;
    }
    case 'buff':
    case 'debuff': {
      const targets = eff.all ? (eff.type === 'buff' ? allies : enemies) : target ? [target] : [];
      for (const t of targets) {
        t.buffs.attack += eff.attack ?? 0;
        t.buffs.defense += eff.defense ?? 0;
        t.buffs.speed += eff.speed ?? 0;
        if (eff.type === 'buff') t.buffs.resistance += eff.resistance ?? 0;
        if ((eff.speed ?? 0) > 0 && t.side === b.active && !t.acted) t.movesLeft += eff.speed!;
        hits.push({ uid: t.uid });
      }
      break;
    }
  }
  b.fx.push({ t: 'spell', side, spell: spellId, caster: caster?.uid ?? null, hits });
  b.log.push(`${s.name} casts ${sp.name}.`);
  checkEnd(b);
  return true;
}

export function retreat(b: Battle, side: 0 | 1): void {
  if (b.over) return;
  b.sides[side].retreated = true;
  // Units in contact with the enemy suffer a parting blow.
  for (const u of liveUnits(b, side)) {
    const adj = adjacentEnemies(b, u);
    if (adj.length) {
      const e = adj[0];
      const hits = roll(b, effAttack(b, e), effDefense(b, u), Math.ceil(e.damage / 2));
      damageUnit(b, u, Math.min(hits, u.hp));
    }
  }
  finish(b, (1 - side) as 0 | 1, `${b.sides[side].name} retreats`);
}

function startSideTurn(b: Battle, side: 0 | 1) {
  b.active = side;
  b.sides[side].castThisTurn = false;
  for (const u of liveUnits(b, side)) {
    u.acted = false;
    u.moved = 0;
    u.defending = false;
    u.movesLeft = Math.max(1, u.speed + u.buffs.speed);
    if (has(u, 'regenerate') && u.hp < u.maxHp) {
      const amount = Math.min(2, u.maxHp - u.hp);
      u.hp += amount;
      b.fx.push({ t: 'regen', uid: u.uid, amount });
    }
  }
  for (const u of liveUnits(b)) if (u.side !== side) u.retaliated = false;
  b.fx.push({ t: 'turn', side, round: b.round });
}

export function endSideTurn(b: Battle): void {
  if (b.over) return;
  if (b.active === 1) {
    b.round++;
    if (b.round > MAX_ROUNDS) {
      finish(b, 1, 'The defenders hold out');
      return;
    }
    startSideTurn(b, 0);
  } else startSideTurn(b, 1);
}

function finish(b: Battle, winner: 0 | 1, reason: string) {
  if (b.over) return;
  b.over = true;
  b.winner = winner;
  b.fx.push({ t: 'end', winner, reason });
  b.log.push(`${reason}. ${b.sides[winner].name} wins.`);
}

function checkEnd(b: Battle) {
  if (b.over) return;
  const a = liveUnits(b, 0).filter((u) => !has(u, 'settler'));
  const d = liveUnits(b, 1).filter((u) => !has(u, 'settler'));
  if (d.length === 0) finish(b, 0, 'The defenders are destroyed');
  else if (a.length === 0) finish(b, 1, 'The attackers are destroyed');
}

/** Has this unit anything left to do? (UI auto-advance.) */
export function unitCanAct(b: Battle, u: BUnit): boolean {
  return u.alive && u.side === b.active && !u.acted;
}

export function battleOutcome(b: Battle): BattleOutcome {
  const hp: Record<number, number> = {};
  const xp: Record<number, number> = {};
  const attackerWon = b.winner === 0;
  for (const u of b.units) {
    // Non-combatants (settlers) are captured/lost with their side.
    let alive = u.alive;
    if (has(u, 'settler') && b.winner !== u.side) alive = false;
    hp[u.uid] = alive ? Math.max(1, u.hp) : 0;
    xp[u.uid] = u.xp + (alive && b.winner === u.side ? 2 : 0);
  }
  const mana: Record<number, number> = {};
  for (const s of b.sides) if (s.owner !== NEUTRAL && s.manaSpent > 0) mana[s.owner] = s.manaSpent;
  return {
    attackerWon,
    hp,
    xp,
    rounds: b.round,
    retreated: b.sides[0].retreated ? 'attacker' : b.sides[1].retreated ? 'defender' : undefined,
    mana,
  };
}

export function battleUnitDefHas(defId: string, a: Ability): boolean {
  return hasAbility(unitDef(defId), a);
}
