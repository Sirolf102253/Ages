/**
 * Tactical battle rules. A Battle is standalone state created from an
 * Engagement; the battle AI and the player's UI both drive it through the
 * same functions. Results are written back with battleOutcome().
 */
import { Grid } from '../hex';
import { makeRng, rand, randInt, shuffle, type RngState } from '../rng';
import { EMBERDEEP, SKEIN, TERRAIN, type BattleCover, type PlaneId, type TerrainId } from '../data/terrain';
import { ARCANE_KINDS, hasAbility, isCargo, isShooter, unitDef, type Ability, type RangedDef } from '../data/units';
import { ACTIVE_INFO, statusMods, stuns, unitActives, type ActiveId, type StatusId } from '../data/abilities';
import type { AuraId } from '../data/heroes';
import { factionHas, isElectoralMachine } from '../data/factions';
import { RACES, type RaceId } from '../data/races';
import { heroStats, type HeroStats } from '../heroes';
import { SPELLS, type CombatEffect } from '../data/spells';
import { cityYields } from '../economy';
import { BUILDINGS } from '../data/buildings';
import { cityWallLevel } from '../siege';
import { isFleet } from '../movement';
import type { BattleOutcome, Engagement } from '../engagement';
import { unitDefOf, unitLevel, unitMaxHp, unitName } from '../state';
import type { GameState } from '../types';
import { NEUTRAL } from '../types';

export const BF_W = 13;
export const BF_H = 9;
export const MAX_ROUNDS = 25;
const bgrid = new Grid(BF_W, BF_H);
export function battleGrid(): Grid {
  return bgrid;
}

export type BTileKind = 'open' | 'rough' | 'block' | 'hazard' | 'water' | 'wall' | 'gate' | 'tower' | 'chasm';
/** Battlefield features beyond the terrain's own cover. */
export type FieldDeco = 'rubble' | 'shoal' | 'fog' | 'ford' | 'bridge' | 'house' | 'hedge' | 'trench' | 'pillar' | 'ruin';
export interface BTile {
  kind: BTileKind;
  /** Decoration for the renderer. */
  deco: BattleCover | 'none' | FieldDeco;
  /** Fortifications (wall, gate, tower) have hit points; at 0 they fall to rubble. */
  hp?: number;
  maxHp?: number;
}

/** A city's fortifications on the battlefield: a line of wall across this column. */
export interface BattleWalls {
  col: number;
  /** 1 = earthworks (palisade), 2 = bastion (walls). */
  level: 1 | 2;
}

export const WALL_HP = { 1: { wall: 12, gate: 8, tower: 0 }, 2: { wall: 22, gate: 14, tower: 26 } } as const;
/** Defence of fortifications against breaching strikes. */
export const WALL_DEFENSE = { 1: 4, 2: 7 } as const;
/** Bonus defence against shots fired over the wall at troops behind it. */
export const WALL_COVER = 3;
export const TOWER_RANGE = 4;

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
  /** Lingering effects → turns left. */
  status: Partial<Record<StatusId, number>>;
  /** Activated abilities and their cooldowns (turns until ready again). */
  actives: ActiveId[];
  cooldowns: Partial<Record<ActiveId, number>>;
  /** Heavy blows: 3+ melee hits stun. */
  stuns: boolean;
  /** Hero auras over allies within 2 hexes. */
  auras: AuraId[];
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
  /** % off the aether cost of rituals (the Luminary's skills and items). */
  spellDiscount?: number;
  /** The side's faction (for faction traits), if it has one. */
  race?: RaceId;
}

export type BattleFx =
  | { t: 'move'; uid: number; path: number[] }
  | { t: 'melee'; uid: number; target: number; hits: number; strikes: number; dmg: number; killed: boolean; retaliation?: boolean }
  | { t: 'ranged'; uid: number; target: number; hits: number; strikes: number; dmg: number; killed: boolean; kind: string }
  | { t: 'spell'; side: 0 | 1; spell: string; caster: number | null; hits: { uid: number; dmg?: number; heal?: number; killed?: boolean }[] }
  | { t: 'heal'; uid: number; target: number; amount: number }
  | { t: 'defend'; uid: number }
  | { t: 'regen'; uid: number; amount: number }
  | { t: 'breach'; uid: number; pos: number; dmg: number; destroyed: boolean; ranged: boolean; kind?: string }
  | { t: 'tower'; pos: number; target: number; hits: number; strikes: number; dmg: number; killed: boolean }
  | { t: 'ability'; uid: number; ability: ActiveId; target?: number }
  | { t: 'status'; uid: number; status: StatusId; dmg?: number; killed?: boolean; gained?: boolean }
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
  /** Fortifications, when storming a walled city. */
  walls: BattleWalls | null;
  /** The lie of the field (land battles). */
  layout?: FieldLayout;
}

// ───────────────────────── construction ─────────────────────────

const DEPLOY_ROWS = [4, 3, 5, 2, 6, 1, 7, 0, 8];

export type FieldMode = 'land' | 'sea' | 'shore';

/** Open water with islets, shoals and fog banks (thicker fog on the dark seas below). */
function seaField(rng: RngState, dark: boolean): BTile[] {
  const tiles: BTile[] = Array.from({ length: BF_W * BF_H }, () => ({ kind: 'water' as BTileKind, deco: 'none' as const }));
  const mid = shuffle(rng, Array.from({ length: BF_W * BF_H }, (_, i) => i).filter((i) => bgrid.col(i) >= 3 && bgrid.col(i) <= BF_W - 4));
  let k = 0;
  const islets = 1 + Math.floor(rand(rng) * 3);
  for (let i = 0; i < islets && k < mid.length; i++, k++) tiles[mid[k]] = { kind: 'block', deco: 'rocks' };
  const shoals = 4 + Math.floor(rand(rng) * 4);
  for (let i = 0; i < shoals && k < mid.length; i++, k++) tiles[mid[k]] = { kind: 'water', deco: 'shoal' };
  // Fog lies in banks: a seed hex and some of its neighbours.
  const banks = (dark ? 2 : 0) + Math.floor(rand(rng) * 3);
  for (let i = 0; i < banks && k < mid.length; i++, k++) {
    const c = mid[k];
    if (tiles[c].kind !== 'water') continue;
    tiles[c] = { kind: 'water', deco: 'fog' };
    for (const n of bgrid.neighbors(c)) if (tiles[n].kind === 'water' && tiles[n].deco === 'none' && rand(rng) < 0.55) tiles[n] = { kind: 'water', deco: 'fog' };
  }
  return tiles;
}

/** The lie of a land battlefield: what stands between the two armies. */
export type FieldLayout = 'scatter' | 'river' | 'village' | 'ridge' | 'copses' | 'ruins' | 'trenches' | 'chasm' | 'pillars' | 'pools' | 'islets';

/** Which layout a battle over this ground is fought on. */
export function pickLayout(rng: RngState, terrain: TerrainId, isCity: boolean): FieldLayout {
  if (isCity) return rand(rng) < 0.75 ? 'village' : 'trenches';
  const t = TERRAIN[terrain];
  const table: [FieldLayout, number][] =
    t.plane === 2 ? [['islets', 0.55], ['scatter', 0.45]]
    : t.plane === 1 ? (terrain === 'magma' ? [['scatter', 0.5], ['chasm', 0.5]] : [['chasm', 0.3], ['pillars', 0.3], ['pools', 0.2], ['scatter', 0.2]])
    : terrain === 'forest' ? [['copses', 0.5], ['river', 0.2], ['village', 0.15], ['scatter', 0.15]]
    : terrain === 'hills' ? [['ridge', 0.45], ['ruins', 0.2], ['trenches', 0.15], ['scatter', 0.2]]
    : terrain === 'mountain' ? [['ridge', 0.4], ['chasm', 0.25], ['scatter', 0.35]]
    : terrain === 'swamp' ? [['pools', 0.5], ['river', 0.25], ['scatter', 0.25]]
    : terrain === 'desert' ? [['ruins', 0.4], ['ridge', 0.2], ['scatter', 0.4]]
    : terrain === 'tundra' ? [['river', 0.2], ['ridge', 0.3], ['scatter', 0.5]]
    : [['river', 0.25], ['village', 0.25], ['trenches', 0.15], ['ridge', 0.1], ['scatter', 0.25]];
  let x = rand(rng);
  for (const [l, w] of table) if ((x -= w) < 0) return l;
  return 'scatter';
}

/** A meandering north–south line through the middle of the field (a river, a chasm). */
function meander(rng: RngState): number[] {
  const cols: number[] = [];
  let c = 4 + Math.floor(rand(rng) * 5);
  for (let r = 0; r < BF_H; r++) {
    cols.push(c);
    c = Math.max(4, Math.min(BF_W - 5, c + (rand(rng) < 0.3 ? -1 : rand(rng) < 0.45 ? 1 : 0)));
  }
  return cols;
}

/** Lay out the middle of a land battlefield. */
function layField(rng: RngState, tiles: BTile[], layout: FieldLayout, cover: BattleCover) {
  const at = (c: number, r: number) => (c >= 0 && c < BF_W && r >= 0 && r < BF_H ? bgrid.index(c, r) : -1);
  const set = (c: number, r: number, t: BTile) => {
    const i = at(c, r);
    if (i >= 0) tiles[i] = t;
  };
  const mid = () => 3 + Math.floor(rand(rng) * (BF_W - 6));
  const row = () => Math.floor(rand(rng) * BF_H);
  switch (layout) {
    case 'river': {
      const cols = meander(rng);
      cols.forEach((c, r) => set(c, r, { kind: 'water', deco: 'none' }));
      const crossings = shuffle(rng, Array.from({ length: BF_H }, (_, r) => r)).slice(0, 2 + Math.floor(rand(rng) * 2));
      crossings.forEach((r, k) => set(cols[r], r, k === 0 && rand(rng) < 0.7 ? { kind: 'open', deco: 'bridge' } : { kind: 'rough', deco: 'ford' }));
      for (let k = 0; k < 4; k++) {
        const r = row();
        const c = cols[r] + (rand(rng) < 0.5 ? -1 : 1);
        if (tiles[at(c, r)]?.kind === 'open') set(c, r, { kind: 'rough', deco: cover === 'trees' ? 'trees' : 'reeds' });
      }
      break;
    }
    case 'village': {
      const cc = 5 + Math.floor(rand(rng) * 3);
      const cr = 2 + Math.floor(rand(rng) * 5);
      const around = shuffle(rng, bgrid.within(bgrid.index(cc, cr), 2).filter((i) => bgrid.col(i) >= 3 && bgrid.col(i) <= BF_W - 4));
      around.slice(0, 5 + Math.floor(rand(rng) * 3)).forEach((i) => (tiles[i] = { kind: 'block', deco: 'house' }));
      for (let k = 0; k < 5; k++) {
        const i = at(mid(), row());
        if (i >= 0 && tiles[i].kind === 'open' && tiles[i].deco === 'none') tiles[i] = { kind: 'rough', deco: 'hedge' };
      }
      break;
    }
    case 'ridge': {
      const cols = meander(rng);
      cols.forEach((c, r) => set(c, r, rand(rng) < 0.25 ? { kind: 'block', deco: 'rocks' } : { kind: 'rough', deco: cover === 'dunes' ? 'dunes' : 'rocks' }));
      // A gap or two through the crest.
      for (let k = 0; k < 2; k++) {
        const r = row();
        set(cols[r], r, { kind: 'open', deco: 'none' });
      }
      break;
    }
    case 'copses': {
      for (let k = 0; k < 3 + Math.floor(rand(rng) * 2); k++) {
        const c = bgrid.index(mid(), row());
        tiles[c] = { kind: 'block', deco: 'trees' };
        for (const n of bgrid.neighbors(c)) if (rand(rng) < 0.6 && bgrid.col(n) >= 3 && bgrid.col(n) <= BF_W - 4) tiles[n] = { kind: 'rough', deco: 'trees' };
      }
      break;
    }
    case 'ruins': {
      for (let k = 0; k < 4; k++) {
        const c = mid();
        const r = row();
        const len = 2 + Math.floor(rand(rng) * 2);
        for (let j = 0; j < len; j++) set(c, r + j, rand(rng) < 0.55 ? { kind: 'block', deco: 'ruin' } : { kind: 'rough', deco: 'rubble' });
      }
      break;
    }
    case 'trenches': {
      // Zig-zag trench lines before each army, with gaps for sallies.
      for (const base of [3, BF_W - 4]) {
        let c = base;
        for (let r = 0; r < BF_H; r++) {
          if (rand(rng) < 0.8) set(c, r, { kind: 'rough', deco: 'trench' });
          c = base + (r % 2);
        }
      }
      for (let k = 0; k < 2; k++) set(mid(), row(), { kind: 'block', deco: 'rocks' });
      break;
    }
    case 'chasm': {
      const cols = meander(rng);
      cols.forEach((c, r) => set(c, r, { kind: 'chasm', deco: 'none' }));
      const bridges = shuffle(rng, Array.from({ length: BF_H }, (_, r) => r)).slice(0, 1 + Math.floor(rand(rng) * 2));
      for (const r of bridges) set(cols[r], r, { kind: 'open', deco: 'bridge' });
      for (let k = 0; k < 3; k++) {
        const i = at(mid(), row());
        if (i >= 0 && tiles[i].kind === 'open' && tiles[i].deco === 'none') tiles[i] = { kind: 'block', deco: cover === 'crystals' ? 'crystals' : 'pillar' };
      }
      break;
    }
    case 'pillars': {
      for (let c = 3; c <= BF_W - 4; c++) for (let r = 0; r < BF_H; r++) {
        if ((c + r * 2) % 4 === 0 && rand(rng) < 0.75) set(c, r, { kind: 'block', deco: 'pillar' });
        else if (rand(rng) < 0.1) set(c, r, { kind: 'rough', deco: cover === 'none' ? 'rocks' : cover });
      }
      break;
    }
    case 'pools': {
      for (let k = 0; k < 2 + Math.floor(rand(rng) * 2); k++) {
        const c = bgrid.index(mid(), row());
        tiles[c] = { kind: 'water', deco: 'none' };
        for (const n of bgrid.neighbors(c)) {
          if (bgrid.col(n) < 3 || bgrid.col(n) > BF_W - 4) continue;
          if (rand(rng) < 0.45) tiles[n] = { kind: 'water', deco: 'none' };
          else if (rand(rng) < 0.4) tiles[n] = { kind: 'rough', deco: cover === 'none' ? 'reeds' : cover };
        }
      }
      break;
    }
    case 'islets': {
      // Islands adrift in the void, joined by narrow necks of rock.
      for (let i = 0; i < tiles.length; i++) {
        const c = bgrid.col(i);
        if (c >= 3 && c <= BF_W - 4) tiles[i] = { kind: 'chasm', deco: 'none' };
      }
      for (let k = 0; k < 2 + Math.floor(rand(rng) * 2); k++) {
        const c = bgrid.index(4 + Math.floor(rand(rng) * (BF_W - 8)), 1 + Math.floor(rand(rng) * (BF_H - 2)));
        tiles[c] = { kind: 'open', deco: 'none' };
        for (const n of bgrid.neighbors(c)) if (rand(rng) < 0.7) tiles[n] = rand(rng) < 0.2 ? { kind: 'rough', deco: cover === 'none' ? 'rocks' : cover } : { kind: 'open', deco: 'none' };
      }
      for (let k = 0; k < 2; k++) {
        let r = 1 + Math.floor(rand(rng) * (BF_H - 2));
        for (let c = 3; c <= BF_W - 4; c++) {
          set(c, r, tiles[at(c, r)].kind === 'chasm' ? { kind: 'open', deco: 'none' } : tiles[at(c, r)]);
          if (rand(rng) < 0.3) r = Math.max(0, Math.min(BF_H - 1, r + (rand(rng) < 0.5 ? -1 : 1)));
        }
      }
      break;
    }
    case 'scatter':
      break;
  }
}

/** Make sure a column of foot soldiers can get from one army to the other: if not, cut a way through. */
function keepCrossing(tiles: BTile[]) {
  const walk = (t: BTile) => t.kind === 'open' || t.kind === 'rough' || t.kind === 'gate';
  const seen = new Set<number>();
  const q: number[] = [];
  for (let r = 0; r < BF_H; r++) {
    const i = bgrid.index(0, r);
    if (walk(tiles[i])) {
      seen.add(i);
      q.push(i);
    }
  }
  while (q.length) for (const n of bgrid.neighbors(q.pop()!)) if (!seen.has(n) && walk(tiles[n])) {
    seen.add(n);
    q.push(n);
  }
  for (let r = 0; r < BF_H; r++) if (seen.has(bgrid.index(BF_W - 1, r))) return;
  const r = Math.floor(BF_H / 2);
  for (let c = 0; c < BF_W; c++) {
    const i = bgrid.index(c, r);
    const t = tiles[i];
    if (walk(t)) continue;
    tiles[i] = t.kind === 'water' || t.kind === 'chasm' ? { kind: 'open', deco: 'bridge' } : { kind: 'open', deco: 'none' };
  }
}

export function makeField(rng: RngState, terrain: TerrainId, isCity: boolean, mode: FieldMode = 'land', walls: BattleWalls | null = null, wallDamage = 0, layout?: FieldLayout): BTile[] {
  if (mode === 'sea') return seaField(rng, TERRAIN[terrain].plane === EMBERDEEP);
  const tiles: BTile[] = Array.from({ length: BF_W * BF_H }, () => ({ kind: 'open', deco: 'none' }));
  const cover = TERRAIN[terrain].cover;
  const lay = layout ?? (walls ? 'scatter' : pickLayout(rng, terrain, isCity));
  layField(rng, tiles, lay, cover);
  const sparse = lay !== 'scatter';
  const counts: Record<string, [number, number]> = {
    none: [2, 1], trees: [12, 4], rocks: [7, 6], crystals: [7, 5], fungi: [10, 4], spires: [6, 7], reeds: [12, 1], dunes: [8, 2], magma: [4, 3],
  };
  const [rough0, block0] = counts[cover] ?? [3, 2];
  const rough = sparse ? Math.ceil(rough0 / 3) : rough0;
  const block = sparse ? Math.ceil(block0 / 3) : block0;
  const free = shuffle(rng, Array.from({ length: BF_W * BF_H }, (_, i) => i).filter((i) => {
    const c = bgrid.col(i);
    return c >= 3 && c <= BF_W - 4;
  }));
  let k = 0;
  for (let i = 0; i < block && k < free.length; k++) {
    if (tiles[free[k]].kind !== 'open' || tiles[free[k]].deco !== 'none') continue;
    tiles[free[k]] = { kind: cover === 'magma' ? 'hazard' : 'block', deco: cover === 'none' ? 'rocks' : cover };
    i++;
  }
  for (let i = 0; i < rough && k < free.length; k++) {
    if (tiles[free[k]].kind !== 'open' || tiles[free[k]].deco !== 'none') continue;
    tiles[free[k]] = { kind: 'rough', deco: cover === 'none' ? 'reeds' : cover };
    i++;
  }
  keepCrossing(tiles);
  if (mode === 'shore') {
    // The attacking fleet holds a strip of sea along the west edge, with shoals off the beach.
    for (let i = 0; i < tiles.length; i++) if (bgrid.col(i) <= 2) tiles[i] = { kind: 'water', deco: bgrid.col(i) === 2 && rand(rng) < 0.35 ? 'shoal' : 'none' };
  }
  if (walls) {
    // A wall across the field with a gate in the middle (and towers for a bastion).
    // Consecutive rows of one column are always neighbours, so the line has no gaps.
    const hp = WALL_HP[walls.level];
    for (let r = 0; r < BF_H; r++) {
      const kind: BTileKind = r === 4 ? 'gate' : walls.level === 2 && (r === 1 || r === 7) ? 'tower' : 'wall';
      const max = hp[kind as 'wall' | 'gate' | 'tower'];
      const cur = Math.round(max * (1 - wallDamage));
      tiles[bgrid.index(walls.col, r)] = cur > 0 ? { kind, deco: 'none', hp: cur, maxHp: max } : { kind: 'rough', deco: 'rubble' };
      // Keep the ground just inside and outside the wall clear.
      for (const c of [walls.col - 1, walls.col + 1]) {
        const i = bgrid.index(c, r);
        if (tiles[i].kind === 'block' || tiles[i].kind === 'hazard') tiles[i] = { kind: 'open', deco: 'none' };
      }
    }
  } else if (isCity) {
    // Rubble and barricades near the defender's edge.
    for (let r = 0; r < BF_H; r += 2) {
      const i = bgrid.index(BF_W - 3, r);
      if (tiles[i].kind === 'open') tiles[i] = { kind: 'rough', deco: 'rocks' };
    }
  }
  return tiles;
}

/** The flat defence the city's fortification buildings would give. */
function wallBonus(buildings: string[]): number {
  let d = 0;
  for (const id of ['palisade', 'walls']) if (buildings.includes(id)) d = Math.max(d, BUILDINGS[id]?.effects.defense ?? 0);
  return d;
}



function toBUnit(state: GameState, uid: number, side: 0 | 1): BUnit {
  const u = state.units[uid];
  const d = unitDefOf(u);
  const lvl = unitLevel(u);
  const bu = baseBUnit(u, d, lvl, uid, side);
  if (u.hero) applyHero(bu, heroStats(u.hero));
  return bu;
}

/** A hero's attributes, skills and equipment on the battlefield. */
function applyHero(bu: BUnit, st: HeroStats) {
  bu.attack += st.attack;
  bu.defense += st.defense;
  bu.damage += st.damage;
  bu.resistance += st.resistance;
  bu.speed += st.speed;
  if (st.ranged && (!bu.ranged || st.ranged.attack * st.ranged.damage > bu.ranged.attack * bu.ranged.damage)) {
    bu.ranged = { ...st.ranged };
    bu.ammo = st.ranged.ammo;
  }
  if (bu.ranged) bu.ranged = { ...bu.ranged, attack: bu.ranged.attack + st.rangedAttack, damage: bu.ranged.damage + st.rangedDamage, range: bu.ranged.range + st.range };
  for (const a of st.actives) if (!bu.actives.includes(a)) bu.actives.push(a);
  bu.auras = [...st.auras];
}

function baseBUnit(u: GameState['units'][number], d: ReturnType<typeof unitDef>, lvl: number, uid: number, side: 0 | 1): BUnit {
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
    status: {},
    actives: unitActives(d),
    cooldowns: {},
    stuns: stuns(d),
    auras: [],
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
      race: p?.race,
      // The Sign Ascendant: rituals a fifth cheaper.
      spellDiscount: factionHas(p?.race, 'sign_ascendant') ? 20 : 0,
    };
  };
  const mode: FieldMode = TERRAIN[terrain].water ? 'sea' : isFleet(attackerArmy.units.map((id) => unitDef(state.units[id].def))) ? 'shore' : 'land';
  const wallLevel = city && mode === 'land' ? cityWallLevel(city.buildings) : 0;
  const walls: BattleWalls | null = wallLevel ? { col: BF_W - 4, level: wallLevel } : null;
  // On the battlefield the walls stand for themselves; only other city defences count as a flat bonus.
  const cityDef = city ? Math.max(0, cityYields(state, city).defense - (walls ? wallBonus(city.buildings) : 0)) : 0;
  // The Great Wall: the Dragon Throne's defenders behind earthworks or a bastion fight harder.
  const greatWall = city && cityWallLevel(city.buildings) && factionHas(state.players[city.owner]?.race, 'great_wall') ? 1 : 0;
  const terrDef = TERRAIN[terrain].defense;
  const layout: FieldLayout = mode === 'land' && !walls ? e.layout ?? pickLayout(rng, terrain, !!city) : 'scatter';
  const b: Battle = {
    tiles: makeField(rng, terrain, !!city, mode, walls, city?.siege?.damage ?? 0, layout),
    layout,
    units: [],
    sides: [sideFor(e.attacker, attUnits, 0), sideFor(e.defender, defUnits, terrDef + cityDef + greatWall)],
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
    walls,
  };
  for (const uid of attUnits) b.units.push(toBUnit(state, uid, 0));
  for (const uid of defUnits) b.units.push(toBUnit(state, uid, 1));
  // Terror of the Deep: the Brine Court's ships.
  for (const u of b.units) if (has(u, 'naval') && !has(u, 'fear') && factionHas(b.sides[u.side].race, 'deep_terror')) u.abilities.push('fear');
  // Talismans of the Bureau of Rites.
  for (const u of b.units) if (factionHas(b.sides[u.side].race, 'talismans')) u.resistance += 2;
  // The Heat-Ray: Martian fire weapons burn deeper.
  for (const u of b.units) if (u.ranged?.kind === 'fire' && factionHas(b.sides[u.side].race, 'heat_ray')) u.ranged = { ...u.ranged, damage: u.ranged.damage + 1 };
  deploy(b, 0);
  deploy(b, 1);
  // Esprit de corps: troops near such a hero go in Inspired.
  for (const u of liveUnits(b)) if (underAura(b, u, 'morale')) u.status.inspired = 1;
  // Ritualists cast for less.
  for (const side of [0, 1] as const) {
    const s = b.sides[side];
    const asc = s.ascendantUid != null ? state.units[s.ascendantUid] : undefined;
    if (asc?.hero) s.spellDiscount = Math.min(50, (s.spellDiscount ?? 0) + heroStats(asc.hero).spellDiscount);
  }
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
  // Under the open sky: those born in the Hollow Earth or the Aether fight at −1 defence on the Surface.
  const stranger = b.plane === 0 && homeWorld(b, u) != null && homeWorld(b, u) !== 0 ? -1 : 0;
  // Light-Blind: the Morlocks are at home in the dark and dazzled under the sky.
  if (factionHas(b.sides[u.side].race, 'light_blind') && unitDef(u.def).race === 'morlock') {
    if (b.plane === EMBERDEEP) return { attack: 1, defense: 0, range: 0 };
    if (b.plane === 0) return { attack: -1, defense: stranger, range: 0 };
  }
  if (b.plane === EMBERDEEP && !has(u, 'darksight') && !u.status.lit && !lanternNear(b, u) && !factionHas(b.sides[u.side].race, 'lamplight')) return { attack: -1, defense: 0, range: -1 };
  if (b.plane === SKEIN && !has(u, 'astral') && !has(u, 'flying')) return { attack: 0, defense: -1, range: 0 };
  return { attack: 0, defense: stranger, range: 0 };
}

/** The world a unit was born in: its nation's, or its commander's (monsters have none). */
function homeWorld(b: Battle, u: BUnit): PlaneId | null {
  const r = unitDef(u.def).race as RaceId;
  if (RACES[r]) return RACES[r].plane;
  const sr = b.sides[u.side].race;
  return sr && RACES[sr] ? RACES[sr].plane : null;
}

/** Lamps and searchlights: an allied Lantern-bearer within 2 hexes drives back the dark. */
function lanternNear(b: Battle, u: BUnit): boolean {
  return b.units.some((o) => o.alive && o.side === u.side && has(o, 'lantern') && bgrid.distance(o.pos, u.pos) <= 2);
}

/** In a fog bank (and not caught in a searchlight)? */
export function fogged(b: Battle, u: BUnit): boolean {
  return b.tiles[u.pos]?.deco === 'fog' && !u.status.lit;
}

/** Command aura: +1 attack within 2 hexes of another allied unit with Leader. */
export const LEADER_RADIUS = 2;
export function leaderBonus(b: Battle, u: BUnit): number {
  return b.units.some((o) => o.alive && o.side === u.side && o.uid !== u.uid && (has(o, 'leader') || o.auras.includes('command')) && bgrid.distance(o.pos, u.pos) <= LEADER_RADIUS) ? 1 : 0;
}

/** The Thin Red Line: Albionic foot shoulder to shoulder. */
function thinRedLine(b: Battle, u: BUnit): boolean {
  const foot = (x: BUnit) => {
    const d = unitDef(x.def);
    return d.race === 'albion' && (d.model.arch === 'infantry' || d.model.arch === 'rifleman');
  };
  if (!foot(u) || !factionHas('albion', 'thin_red_line')) return false;
  for (const n of bgrid.neighbors(u.pos)) {
    const o = unitAt(b, n);
    if (o && o.side === u.side && o.uid !== u.uid && foot(o)) return true;
  }
  return false;
}

/** Is an allied hero within 2 hexes projecting this aura (on itself too)? */
export function underAura(b: Battle, u: BUnit, aura: AuraId): boolean {
  return b.units.some((o) => o.alive && o.side === u.side && o.auras.includes(aura) && bgrid.distance(o.pos, u.pos) <= LEADER_RADIUS);
}

/** Ranged attack value of `a` shooting `d` from `from`, all modifiers included. */
export function effRangedAttack(b: Battle, a: BUnit, d: BUnit, from = a.pos): number {
  if (!a.ranged) return 0;
  let atk = a.ranged.attack + a.buffs.attack + planePenalty(b, a).attack + leaderBonus(b, a) + statusMods(a.status).attack;
  if (['bullet', 'shell', 'grenade'].includes(a.ranged.kind) && underAura(b, a, 'gunnery')) atk += 1;
  const ad = unitDef(a.def);
  if (isElectoralMachine(ad)) atk += 1;
  if (a.ranged.kind === 'vril' && factionHas(b.sides[a.side].race, 'vril_mastery')) atk += 1;
  if (a.ranged.kind === 'fire' && factionHas(b.sides[a.side].race, 'heat_ray')) atk += 1;
  if (bgrid.distance(from, d.pos) > Math.ceil(effRange(b, a) / 2) && !has(a, 'marksman')) atk -= 2;
  if (has(d, 'elusive')) atk -= 3;
  // Weather and smoke at sea.
  if (fogged(b, d)) atk -= 2;
  if (d.status.screened) atk -= 3;
  return atk;
}

export function effAttack(b: Battle, u: BUnit, charging = false): number {
  let a = u.attack + u.buffs.attack + planePenalty(b, u).attack + leaderBonus(b, u) + statusMods(u.status).attack;
  if (charging && has(u, 'charge')) a += 2 + (factionHas(b.sides[u.side].race, 'elan') ? 1 : 0);
  for (const e of adjacentEnemies(b, u)) if (has(e, 'fear')) {
    a -= 1;
    break;
  }
  return a;
}

export function effDefense(b: Battle, u: BUnit): number {
  let d = u.defense + u.buffs.defense + planePenalty(b, u).defense + b.sides[u.side].defenseBonus + statusMods(u.status).defense;
  if (underAura(b, u, 'drill')) d += 1;
  if (thinRedLine(b, u)) d += 1;
  if (b.tiles[u.pos]?.kind === 'rough' && b.tiles[u.pos]?.deco !== 'ford' && !has(u, 'flying')) d += 1;
  // Among the shoals a ship is hard to bring guns to bear on.
  if (b.tiles[u.pos]?.deco === 'shoal' && has(u, 'naval')) d += 1;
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
  if (has(u, 'naval')) return t.kind === 'water' ? (t.deco === 'shoal' ? 2 : 1) : null;
  if (has(u, 'flying')) return 1; // flyers hop over anything, walls included
  if (t.kind === 'wall' || t.kind === 'tower') return null;
  if (t.kind === 'gate') return u.side === 1 ? 1 : null;
  if (t.kind === 'water') return null;
  if (t.kind === 'chasm') return b.plane === SKEIN && has(u, 'astral') ? 1 : null;
  if (t.kind === 'block') return null;
  if (t.kind === 'hazard') return has(u, 'fireImmune') ? 1 : null;
  if (t.kind === 'rough') return has(u, 'forester') || has(u, 'mountaineer') || (unitDef(u.def).race === 'morlock' && factionHas('morlock', 'tunnellers')) ? 1 : 2;
  return 1;
}

/** Could this unit ever walk through this hex (ignoring occupants and move points)? */
export function passable(b: Battle, u: BUnit, pos: number): boolean {
  return tileCost(b, u, pos) != null;
}

/** Can this unit stand on this tile's terrain at all (ignoring occupants)? */
function terrainOk(b: Battle, u: BUnit, pos: number): boolean {
  const t = b.tiles[pos];
  if (has(u, 'naval')) return t.kind === 'water';
  if (t.kind === 'water') return has(u, 'flying');
  if (t.kind === 'chasm') return has(u, 'flying') || (b.plane === SKEIN && has(u, 'astral'));
  return true;
}

function canEndOn(b: Battle, u: BUnit, pos: number): boolean {
  const t = b.tiles[pos];
  if (!terrainOk(b, u, pos)) return false;
  if (t.kind === 'block' || t.kind === 'wall' || t.kind === 'tower') return false;
  if (t.kind === 'gate' && u.side !== 1) return false;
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

export function rangedDefenseOf(u: BUnit, b: Battle, kind: string, from?: number): number {
  if ((ARCANE_KINDS as readonly string[]).includes(kind)) return effResistance(u);
  return effDefense(b, u) + (from != null && behindWalls(b, u.pos, from) ? WALL_COVER : 0);
}

/** Is a target at `pos` sheltered by standing walls from a shot fired from `from`? */
export function behindWalls(b: Battle, pos: number, from: number): boolean {
  const w = b.walls;
  if (!w) return false;
  const tc = bgrid.col(pos);
  const fc = bgrid.col(from);
  if (!(tc >= w.col && fc < w.col)) return false;
  // The stretch of wall in the target's rows must still stand.
  const r = bgrid.row(pos);
  for (const rr of [r - 1, r, r + 1]) {
    if (rr < 0 || rr >= BF_H) continue;
    if (isFortification(b.tiles[bgrid.index(w.col, rr)])) return true;
  }
  return false;
}

export function isFortification(t: BTile | undefined): boolean {
  return !!t && (t.kind === 'wall' || t.kind === 'gate' || t.kind === 'tower') && (t.hp ?? 0) > 0;
}

export function expectedRanged(b: Battle, a: BUnit, d: BUnit, from = a.pos): number {
  if (!a.ranged) return 0;
  if (a.ranged.kind === 'fire' && has(d, 'fireImmune')) return 0;
  return Math.min(d.hp, a.ranged.damage * hitChance(effRangedAttack(b, a, d, from), rangedDefenseOf(d, b, a.ranged.kind, from)));
}

// ───────────────────────── fortifications ─────────────────────────

/** Can this unit's shots hurt stonework? (artillery, grenades, siege engines) */
export function canBombard(u: BUnit): boolean {
  return !!u.ranged && (u.ranged.kind === 'shell' || u.ranged.kind === 'grenade' || has(u, 'siege'));
}

/**
 * How the attacker `u` could strike the fortification at `pos` from `from`:
 * in melee from an adjacent hex, or with a bombarding shot within range.
 */
export function breachMode(b: Battle, u: BUnit, pos: number, from = u.pos): 'melee' | 'ranged' | null {
  if (u.side !== 0 || u.acted || has(u, 'settler') || has(u, 'naval')) return null;
  if (!isFortification(b.tiles[pos])) return null;
  const d = bgrid.distance(from, pos);
  if (d === 1) return 'melee';
  if (canBombard(u) && u.ammo > 0 && adjacentEnemies(b, u, from).length === 0 && d <= effRange(b, u)) return 'ranged';
  return null;
}

function breachStrikes(u: BUnit, mode: 'melee' | 'ranged'): { strikes: number; attack: number; mult: number } {
  const ranged = mode === 'ranged' && u.ranged;
  const strikes = ranged ? u.ranged!.damage : u.damage;
  const attack = ranged ? u.ranged!.attack : u.attack;
  return { strikes, attack: attack + u.buffs.attack, mult: has(u, 'siege') ? 3 : ranged && u.ranged!.kind === 'shell' ? 2 : 1 };
}

/** Expected damage to a fortification. */
export function expectedBreach(b: Battle, u: BUnit, pos: number, mode: 'melee' | 'ranged'): number {
  const t = b.tiles[pos];
  if (!isFortification(t) || !b.walls) return 0;
  const { strikes, attack, mult } = breachStrikes(u, mode);
  return Math.min(t.hp!, strikes * hitChance(attack, WALL_DEFENSE[b.walls.level]) * mult);
}

/** Batter a wall, gate or tower. When it falls the hex becomes passable rubble. */
export function attackStructure(b: Battle, uid: number, pos: number): boolean {
  const u = getUnit(b, uid);
  if (!u || !u.alive || u.side !== b.active || b.over || !b.walls) return false;
  const mode = breachMode(b, u, pos);
  if (!mode) return false;
  const t = b.tiles[pos];
  const { strikes, attack, mult } = breachStrikes(u, mode);
  const hits = roll(b, attack, WALL_DEFENSE[b.walls.level], strikes);
  const dmg = Math.min(t.hp!, hits * mult);
  t.hp = t.hp! - dmg;
  const destroyed = t.hp <= 0;
  const what = t.kind === 'gate' ? 'the gate' : t.kind === 'tower' ? 'a tower' : 'the wall';
  if (destroyed) {
    b.tiles[pos] = { kind: 'rough', deco: 'rubble' };
    b.log.push(`${u.name} breaches ${what}!`);
  } else b.log.push(`${u.name} batters ${what}: ${dmg} damage.`);
  if (mode === 'ranged') u.ammo--;
  u.xp += destroyed ? 3 : 1;
  u.acted = true;
  u.movesLeft = 0;
  u.defending = false;
  b.fx.push({ t: 'breach', uid, pos, dmg, destroyed, ranged: mode === 'ranged', kind: mode === 'ranged' ? u.ranged!.kind : undefined });
  return true;
}

// ───────────────────────── activated abilities ─────────────────────────

export function activeReady(u: BUnit, id: ActiveId): boolean {
  return u.actives.includes(id) && !((u.cooldowns[id] ?? 0) > 0);
}

/** Why `u` can't use `id` on `target` (from `from`) right now, or null if it can. */
export function activeProblem(b: Battle, u: BUnit, id: ActiveId, target?: BUnit, from = u.pos): string | null {
  if (!u.alive || u.side !== b.active || b.over) return 'Not now';
  if (u.acted) return 'Already acted this turn';
  if (!u.actives.includes(id)) return 'Unknown ability';
  const cd = u.cooldowns[id] ?? 0;
  if (cd > 0) return `Ready again in ${cd} turn${cd > 1 ? 's' : ''}`;
  if (ACTIVE_INFO[id].target === 'self') return null;
  if (!target || !target.alive || target.side === u.side) return 'Choose an enemy';
  const dist = bgrid.distance(from, target.pos);
  switch (id) {
    case 'torpedo':
      if (!has(target, 'naval')) return 'Only at ships';
      return dist <= 3 ? null : 'Out of range';
    case 'ram':
      if (!has(target, 'naval')) return 'Only at ships';
      return dist === 1 ? null : 'Must be next to the target';
    case 'volley':
    case 'snipe':
    case 'suppress':
    case 'barrage':
    case 'broadside':
      if (!u.ranged || u.ammo <= 0) return 'Out of ammunition';
      if (adjacentEnemies(b, u, from).length > 0) return 'Engaged in melee';
      return dist <= effRange(b, u) ? null : 'Out of range';
    case 'web':
      return dist <= 3 ? null : 'Out of range';
    case 'firebreath':
      return dist <= 2 ? null : 'Out of range';
    case 'bayonet':
    case 'overrun':
      return has(u, 'settler') ? 'Cannot fight' : dist === 1 ? null : 'Must be next to the target';
    default:
      return null;
  }
}

/** Enemies `u` could use `id` on this activation, each with the hex to act from (melee abilities may step up first). */
export function activeTargets(b: Battle, u: BUnit, id: ActiveId): Map<number, number> {
  const out = new Map<number, number>();
  if (ACTIVE_INFO[id].target === 'self' || !activeReady(u, id) || u.acted) return out;
  const froms = ACTIVE_INFO[id].reach === 'melee' ? [u.pos, ...reachable(b, u).keys()] : [u.pos];
  for (const e of liveUnits(b, (1 - u.side) as 0 | 1)) {
    for (const f of froms) {
      if (!activeProblem(b, u, id, e, f)) {
        out.set(e.uid, f);
        break;
      }
    }
  }
  return out;
}

interface ShotOpts {
  strikes?: number;
  attack?: number;
  /** Ignores wall cover and elusiveness. */
  aimed?: boolean;
  kind?: string;
  /** Costs no ammunition (part of a larger action). */
  free?: boolean;
}

/** One shot from `a` at `d`, with modifiers; returns the damage dealt. */
function shot(b: Battle, a: BUnit, d: BUnit, o: ShotOpts = {}): number {
  const kind = o.kind ?? a.ranged?.kind ?? 'bullet';
  if (!o.free) a.ammo = Math.max(0, a.ammo - 1);
  const strikes = o.strikes ?? a.ranged?.damage ?? 4;
  let atk = (a.ranged ? effRangedAttack(b, a, d) : a.attack) + (o.attack ?? 0);
  if (o.aimed && has(d, 'elusive')) atk += 3;
  const arcane = (ARCANE_KINDS as readonly string[]).includes(kind);
  const def = arcane ? effResistance(d) : o.aimed ? effDefense(b, d) : rangedDefenseOf(d, b, kind, a.pos);
  const hits = kind === 'fire' && has(d, 'fireImmune') ? 0 : roll(b, atk, def, strikes);
  const dmg = Math.min(hits, d.hp);
  const killed = damageUnit(b, d, dmg);
  a.xp += killed ? 4 : 1;
  b.fx.push({ t: 'ranged', uid: a.uid, target: d.uid, hits, strikes, dmg, killed, kind });
  if (!killed) rangedRiders(b, a, d, hits, dmg);
  return dmg;
}

/** Strike a fortification for `strikes` at `attack`, multiplied; pushes a breach effect. */
function hitStructure(b: Battle, u: BUnit, pos: number, strikes: number, attack: number, mult: number, ranged: boolean) {
  const t = b.tiles[pos];
  if (!isFortification(t) || !b.walls) return;
  const hits = roll(b, attack, WALL_DEFENSE[b.walls.level], strikes);
  const dmg = Math.min(t.hp!, hits * mult);
  t.hp = t.hp! - dmg;
  const destroyed = t.hp <= 0;
  if (destroyed) b.tiles[pos] = { kind: 'rough', deco: 'rubble' };
  b.fx.push({ t: 'breach', uid: u.uid, pos, dmg, destroyed, ranged, kind: ranged ? u.ranged?.kind : undefined });
}

/** Use an activated ability. Melee abilities step up to the target first if they must. */
export function useActive(b: Battle, uid: number, id: ActiveId, targetUid?: number): boolean {
  const u = getUnit(b, uid);
  if (!u) return false;
  let t = targetUid != null ? getUnit(b, targetUid) : undefined;
  if (ACTIVE_INFO[id].reach === 'melee') {
    if (!t) return false;
    const from = activeTargets(b, u, id).get(t.uid);
    if (from == null) return false;
    if (from !== u.pos) moveUnit(b, uid, from);
  }
  if (activeProblem(b, u, id, t)) return false;
  b.fx.push({ t: 'ability', uid, ability: id, target: targetUid });
  b.log.push(`${u.name}: ${ACTIVE_INFO[id].name}!`);
  const enemiesNear = (pos: number, r: number) => liveUnits(b, (1 - u.side) as 0 | 1).filter((e) => bgrid.distance(e.pos, pos) <= r);
  switch (id) {
    case 'volley':
      shot(b, u, t!, { strikes: Math.round((u.ranged?.damage ?? 4) * 1.5), attack: -1 });
      break;
    case 'snipe':
      shot(b, u, t!, { attack: 3, aimed: true });
      break;
    case 'suppress': {
      const pos = t!.pos;
      shot(b, u, t!);
      for (const e of enemiesNear(pos, 1)) inflict(b, e, 'suppressed', 2);
      break;
    }
    case 'barrage': {
      const pos = t!.pos;
      const half = Math.max(2, Math.round((u.ranged?.damage ?? 6) / 2));
      shot(b, u, t!, { aimed: true });
      for (const n of bgrid.neighbors(pos)) {
        const e = unitAt(b, n);
        if (e && e.side !== u.side) shot(b, u, e, { strikes: half, aimed: true, free: true });
        else if (u.side === 0 && isFortification(b.tiles[n])) hitStructure(b, u, n, half, u.ranged?.attack ?? 6, 2, true);
      }
      for (const e of enemiesNear(pos, 1)) inflict(b, e, 'shaken', 1);
      break;
    }
    case 'bayonet':
    case 'overrun': {
      const bonus = id === 'bayonet' ? 2 : 3;
      const before = t!.hp;
      const fxAt = b.fx.length;
      u.buffs.attack += bonus;
      meleeAttack(b, uid, t!.uid);
      u.buffs.attack -= bonus;
      t = getUnit(b, t!.uid);
      if (t && t.alive) {
        const strike = b.fx.slice(fxAt).find((f) => f.t === 'melee' && f.uid === uid && !f.retaliation) as Extract<BattleFx, { t: 'melee' }> | undefined;
        if (id === 'bayonet' && t.hp < before) inflict(b, t, 'shaken', 2);
        if (id === 'overrun' && strike && strike.hits >= 3) inflict(b, t, 'stunned', 1);
      }
      u.cooldowns[id] = ACTIVE_INFO[id].cooldown;
      return true;
    }
    case 'ram': {
      const before = t!.hp;
      u.buffs.attack += 3;
      meleeAttack(b, uid, t!.uid);
      u.buffs.attack -= 3;
      const tt = getUnit(b, t!.uid);
      if (tt && tt.alive && tt.hp < before) inflict(b, tt, 'holed', 3);
      // Iron rammers take a knock of their own; the beasts of the deep do not.
      if (u.alive && unitDef(u.def).race !== 'monster' && !['shoggoth', 'drake', 'beast'].includes(unitDef(u.def).model.arch)) damageUnit(b, u, Math.min(2, u.hp - 1));
      u.cooldowns[id] = ACTIVE_INFO[id].cooldown;
      checkEnd(b);
      return true;
    }
    case 'broadside': {
      const dmg = shot(b, u, t!, { strikes: Math.round((u.ranged?.damage ?? 4) * 1.8), attack: -1 });
      const tt = getUnit(b, t!.uid);
      if (dmg > 0 && tt?.alive) inflict(b, tt, 'shaken', 2);
      break;
    }
    case 'torpedo': {
      // Below the armour belt: fog, smoke and shoals are no help.
      const hits = roll(b, 8 + statusMods(u.status).attack, Math.max(0, effDefense(b, t!) - 2), 6);
      const dmg = Math.min(hits, t!.hp);
      const killed = damageUnit(b, t!, dmg);
      u.xp += killed ? 4 : 1;
      b.fx.push({ t: 'ranged', uid, target: t!.uid, hits, strikes: 6, dmg, killed, kind: 'torpedo' });
      if (!killed && hits > 0) inflict(b, t!, 'holed', 3);
      break;
    }
    case 'smoke':
      for (const a of liveUnits(b, u.side)) if (bgrid.distance(a.pos, u.pos) <= 1) inflict(b, a, 'screened', 2);
      break;
    case 'searchlight':
      for (const a of liveUnits(b, u.side)) if (bgrid.distance(a.pos, u.pos) <= 3) inflict(b, a, 'lit', 2);
      for (const e of enemiesNear(u.pos, 3)) {
        if (e.status.screened) {
          delete e.status.screened;
          b.fx.push({ t: 'status', uid: e.uid, status: 'screened', gained: false } as BattleFx);
        }
        inflict(b, e, 'lit', 1);
      }
      break;
    case 'rally':
      for (const a of liveUnits(b, u.side)) if (bgrid.distance(a.pos, u.pos) <= 2) inflict(b, a, 'inspired', 2);
      break;
    case 'terror':
      for (const e of enemiesNear(u.pos, 2)) inflict(b, e, 'shaken', 2);
      break;
    case 'web':
      b.fx.push({ t: 'ranged', uid, target: t!.uid, hits: 0, strikes: 0, dmg: 0, killed: false, kind: 'web' });
      inflict(b, t!, 'entangled', 1);
      inflict(b, t!, 'poisoned', 2);
      break;
    case 'firebreath': {
      const pos = t!.pos;
      for (const e of enemiesNear(pos, 1)) {
        const dmg = shot(b, u, e, { strikes: 5, attack: 6 - (e.uid === t!.uid ? 0 : 1), kind: 'fire', free: true });
        if (dmg > 0 && e.alive) inflict(b, e, 'burning', 2);
      }
      break;
    }
  }
  u.cooldowns[id] = ACTIVE_INFO[id].cooldown;
  u.acted = true;
  u.movesLeft = 0;
  u.defending = false;
  checkEnd(b);
  return true;
}

/** Every standing tower fires on the nearest attacker in range at the start of the defenders' turn. */
function towersFire(b: Battle) {
  if (!b.walls || b.walls.level < 2) return;
  for (let pos = 0; pos < b.tiles.length; pos++) {
    const t = b.tiles[pos];
    if (t.kind !== 'tower' || (t.hp ?? 0) <= 0) continue;
    const targets = liveUnits(b, 0).filter((u) => bgrid.distance(pos, u.pos) <= TOWER_RANGE).sort((x, y) => bgrid.distance(pos, x.pos) - bgrid.distance(pos, y.pos) || x.hp - y.hp);
    const target = targets[0];
    if (!target) continue;
    const strikes = 4;
    const hits = roll(b, 6, effDefense(b, target), strikes);
    const dmg = Math.min(hits, target.hp);
    const killed = damageUnit(b, target, dmg);
    b.fx.push({ t: 'tower', pos, target: target.uid, hits, strikes, dmg, killed });
    b.log.push(`A tower fires on ${target.name}: ${dmg} damage.`);
  }
  checkEnd(b);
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
  if (!killed && d.alive) {
    if (dmg > 0 && factionHas(b.sides[a.side].race, 'whispers')) inflict(b, d, 'shaken', 1);
    if (has(a, 'poison') && hits > 0 && !has(d, 'undead')) inflict(b, d, 'poisoned', 2);
    if (a.stuns && hits >= 3) inflict(b, d, 'stunned', 1);
  }
}

/** Put a status on a unit (refreshing its duration). Returns whether it took. */
export function inflict(b: Battle, u: BUnit, st: StatusId, turns: number): boolean {
  if (!u.alive) return false;
  if (st === 'burning' && has(u, 'fireImmune')) return false;
  if (st === 'poisoned' && (has(u, 'undead') || unitDef(u.def).model.arch === 'golem')) return false;
  if (st === 'shaken' && (u.status.inspired || has(u, 'fear'))) return false;
  if ((st === 'shaken' || st === 'suppressed') && underAura(b, u, 'discipline')) return false;
  if (st === 'entangled' && has(u, 'flying')) return false;
  if (st === 'holed' && !has(u, 'naval')) return false;
  const fresh = !u.status[st];
  u.status[st] = Math.max(u.status[st] ?? 0, turns);
  if (st === 'inspired') {
    delete u.status.shaken;
    delete u.status.suppressed;
  }
  if (fresh) b.fx.push({ t: 'status', uid: u.uid, status: st, gained: true });
  return true;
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
    hits = roll(b, effRangedAttack(b, a, d), rangedDefenseOf(d, b, a.ranged.kind, a.pos), a.ranged.damage);
  }
  const dmg = Math.min(hits, d.hp);
  const killed = damageUnit(b, d, dmg);
  a.xp += killed ? 4 : 1;
  b.fx.push({ t: 'ranged', uid, target: targetUid, hits, strikes: a.ranged.damage, dmg, killed, kind: a.ranged.kind });
  b.log.push(`${a.name} shoots ${d.name}: ${dmg} damage.`);
  if (!killed) rangedRiders(b, a, d, hits, dmg);
  a.acted = true;
  a.movesLeft = 0;
  checkEnd(b);
  return true;
}

/** What a shot does besides damage: fire sets alight, machine guns pin down, shells shake. */
function rangedRiders(b: Battle, a: BUnit, d: BUnit, hits: number, dmg: number) {
  if (!a.ranged || !d.alive) return;
  if (a.ranged.kind === 'fire' && hits > 0 && rand(b.rng) < 0.5) inflict(b, d, 'burning', 2);
  if (unitDef(a.def).model.arch === 'gunteam' && hits >= 2) inflict(b, d, 'suppressed', 1);
  if (a.ranged.kind === 'shell' && dmg >= 3) inflict(b, d, 'shaken', 1);
}

export function healAlly(b: Battle, uid: number, targetUid: number): boolean {
  const a = getUnit(b, uid);
  const t = getUnit(b, targetUid);
  if (!a || !t || !a.alive || !t.alive || a.side !== b.active || t.side !== a.side || a.acted) return false;
  const ailing = !!(t.status.poisoned || t.status.burning);
  if (!has(a, 'healer') || bgrid.distance(a.pos, t.pos) > 1 || (t.hp >= t.maxHp && !ailing) || a.uid === t.uid) return false;
  // A medic treats poison and burns first; a poisoned unit can't otherwise mend.
  delete t.status.poisoned;
  delete t.status.burning;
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

/** Aether a ritual costs this side (after the Luminary's discount). */
export function spellCost(b: Battle, side: 0 | 1, spellId: string): number {
  return Math.max(1, Math.round(SPELLS[spellId].mana * (1 - (b.sides[side].spellDiscount ?? 0) / 100)));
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
  const cost = spellCost(b, side, spellId);
  if (s.mana < cost) return 'Not enough aether';
  if (s.castingLeft < cost) return 'Casting skill exhausted';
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
  const cost = spellCost(b, side, spellId);
  s.mana -= cost;
  s.castingLeft -= cost;
  s.manaSpent += cost;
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
        if (!killed && eff.element === 'fire' && dmg > 0) inflict(b, t, 'burning', 2);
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
    u.movesLeft = Math.max(1, u.speed + u.buffs.speed + statusMods(u.status).speed);
    for (const k of Object.keys(u.cooldowns) as ActiveId[]) {
      u.cooldowns[k] = (u.cooldowns[k] ?? 0) - 1;
      if (u.cooldowns[k]! <= 0) delete u.cooldowns[k];
    }
    // Lingering harm.
    for (const [st, dmg] of [['burning', 2], ['poisoned', 1], ['holed', 2]] as const) {
      if (!u.status[st] || !u.alive) continue;
      const d = Math.min(dmg, u.hp);
      const killed = damageUnit(b, u, d);
      b.fx.push({ t: 'status', uid: u.uid, status: st, dmg: d, killed });
    }
    if (!u.alive) continue;
    if (u.status.stunned) {
      u.acted = true;
      u.movesLeft = 0;
      b.log.push(`${u.name} is stunned.`);
    }
    if (u.status.entangled) u.movesLeft = 0;
    if (has(u, 'regenerate') && u.hp < u.maxHp && !u.status.poisoned) {
      const amount = Math.min(2, u.maxHp - u.hp);
      u.hp += amount;
      b.fx.push({ t: 'regen', uid: u.uid, amount });
    }
  }
  for (const u of liveUnits(b)) if (u.side !== side) u.retaliated = false;
  b.fx.push({ t: 'turn', side, round: b.round });
  checkEnd(b);
  if (side === 1) towersFire(b);
}

/** Statuses run down at the end of their bearer's turn. */
function tickStatuses(b: Battle, side: 0 | 1) {
  for (const u of liveUnits(b, side)) {
    for (const k of Object.keys(u.status) as StatusId[]) {
      u.status[k] = (u.status[k] ?? 0) - 1;
      if (u.status[k]! <= 0) delete u.status[k];
    }
  }
}

export function endSideTurn(b: Battle): void {
  if (b.over) return;
  tickStatuses(b, b.active);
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
    // Reassembly: Khem's fallen undead rise again after a victory, half the time.
    if (!alive && b.winner === u.side && has(u, 'undead') && !u.ascendant && factionHas(b.sides[u.side].race, 'reassembly') && rand(b.rng) < 0.5) {
      alive = true;
      u.hp = 1;
      b.log.push(`${u.name} reassembles.`);
    }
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
