/**
 * Hero characters: attributes, skills, levels and equipment, and how they add
 * up into the bonuses the rest of the rules read. A hero's data travels on its
 * unit (Unit.hero); a fallen Luminary's is kept on the Player until they
 * re-form.
 */
import {
  ATTRS, ATTR_POINTS_PER_LEVEL, BASE_ATTR, HERO_CLASSES, HERO_CLASS_IDS, HERO_MAX_LEVEL, LEVEL_XP, ORIGINS, ORIGIN_IDS, SKILLS, SKILL_POINTS_PER_LEVEL,
  TIER_LEVEL, levelForXp, type Attr, type AuraId, type Bonus, type HeroClassId, type OriginId, type SkillId,
} from './data/heroes';
import { ARTIFACTS, EQUIP_SLOTS, ITEMS, SETS, itemDef, itemLevel, slotOf, type EquipSlot, type Rarity, type SetId } from './data/items';
import type { ActiveId } from './data/abilities';
import type { Ability, RangedDef } from './data/units';
import { pick, rand, type RngState } from './rng';
import { pushEvent, unitMaxHp } from './state';
import type { GameState, Unit } from './types';
import type { HeroMode } from './heroModes';

export interface HeroData {
  name: string;
  portrait: string;
  cls: HeroClassId;
  /** Attributes as trained (before items). */
  attrs: Record<Attr, number>;
  xp: number;
  level: number;
  attrPoints: number;
  skillPoints: number;
  skills: Partial<Record<SkillId, number>>;
  items: Partial<Record<EquipSlot, string>>;
  /** Where the hero comes from (heroes made before origins have none). */
  origin?: OriginId;
  /** The Hall of Heroes record this hero came from, if any. */
  recordId?: string;
  /** Tinman, Bronzeman or Ironman (`core/heroModes.ts`); normal if absent. */
  mode?: HeroMode;
}

/** Everything a hero's attributes, skills, items and sets add up to. */
export interface HeroStats {
  attrs: Record<Attr, number>;
  hp: number;
  attack: number;
  defense: number;
  damage: number;
  resistance: number;
  speed: number;
  moves: number;
  armyMoves: number;
  armyHeal: number;
  rangedAttack: number;
  rangedDamage: number;
  range: number;
  casting: number;
  gold: number;
  lore: number;
  vision: number;
  cityProd: number;
  diplomacy: number;
  spellDiscount: number;
  abilities: Ability[];
  actives: ActiveId[];
  auras: AuraId[];
  ranged: RangedDef | null;
  /** Sets with 2+ pieces worn → pieces. */
  sets: Partial<Record<SetId, number>>;
}

export function newHero(name: string, portrait: string, cls: HeroClassId, spent: Partial<Record<Attr, number>> = {}, origin?: OriginId): HeroData {
  const attrs = { str: BASE_ATTR, dex: BASE_ATTR, int: BASE_ATTR, cha: BASE_ATTR };
  for (const a of ATTRS) attrs[a] += (HERO_CLASSES[cls].bonus[a] ?? 0) + (spent[a] ?? 0) + (origin ? ORIGINS[origin].attrs[a] ?? 0 : 0);
  const h: HeroData = { name, portrait, cls, attrs, xp: 0, level: 1, attrPoints: 0, skillPoints: 0, skills: { [HERO_CLASSES[cls].starting]: 1 }, items: {} };
  if (origin) h.origin = origin;
  return h;
}

function add(acc: HeroStats, b: Bonus, times = 1) {
  const num = ['hp', 'attack', 'defense', 'damage', 'resistance', 'speed', 'moves', 'armyMoves', 'armyHeal', 'rangedAttack', 'rangedDamage', 'range', 'casting', 'gold', 'lore', 'vision', 'cityProd', 'diplomacy', 'spellDiscount'] as const;
  for (const k of num) if (b[k]) acc[k] += (b[k] as number) * times;
  if (b.attrs) for (const a of ATTRS) acc.attrs[a] += (b.attrs[a] ?? 0) * times;
  for (const x of b.abilities ?? []) if (!acc.abilities.includes(x)) acc.abilities.push(x);
  for (const x of b.actives ?? []) if (!acc.actives.includes(x)) acc.actives.push(x);
  for (const x of b.auras ?? []) if (!acc.auras.includes(x)) acc.auras.push(x);
  if (b.ranged && (!acc.ranged || b.ranged.attack * b.ranged.damage > acc.ranged.attack * acc.ranged.damage)) acc.ranged = { ...b.ranged };
}

export function heroStats(h: HeroData): HeroStats {
  const s: HeroStats = {
    attrs: { ...h.attrs }, hp: 0, attack: 0, defense: 0, damage: 0, resistance: 0, speed: 0, moves: 0, armyMoves: 0, armyHeal: 0,
    rangedAttack: 0, rangedDamage: 0, range: 0, casting: 0, gold: 0, lore: 0, vision: 0, cityProd: 0, diplomacy: 0, spellDiscount: 0,
    abilities: [], actives: [], auras: [], ranged: null, sets: {},
  };
  if (h.origin && ORIGINS[h.origin]) add(s, ORIGINS[h.origin].bonus);
  for (const [id, rank] of Object.entries(h.skills) as [SkillId, number][]) if (rank && SKILLS[id]) add(s, SKILLS[id].rank, rank);
  const setCount: Partial<Record<SetId, number>> = {};
  for (const slot of EQUIP_SLOTS) {
    const id = h.items[slot];
    if (!id || !ITEMS[id]) continue;
    const d = ITEMS[id];
    add(s, d.bonus);
    if (d.set) setCount[d.set] = (setCount[d.set] ?? 0) + 1;
  }
  for (const [set, n] of Object.entries(setCount) as [SetId, number][]) {
    if (n >= 2) {
      add(s, SETS[set].two);
      s.sets[set] = n;
    }
    if (n >= 3) add(s, SETS[set].three);
  }
  // What the attributes are worth.
  const over = (a: Attr) => s.attrs[a] - BASE_ATTR;
  s.hp += 2 * over('str');
  s.damage += Math.floor(over('str') / 3);
  s.attack += Math.floor(over('dex') / 3);
  s.rangedAttack += Math.floor(over('dex') / 3);
  s.defense += Math.floor(over('dex') / 4);
  s.casting += 2 * over('int');
  s.resistance += Math.floor(over('int') / 3);
  s.diplomacy += 2 * Math.max(0, over('cha'));
  if (s.attrs.cha >= 14 && !s.auras.includes('command')) s.auras.push('command');
  if (s.attrs.cha >= 18 && !s.auras.includes('drill')) s.auras.push('drill');
  return s;
}

export function heroOf(u: Unit | undefined): HeroData | undefined {
  return u?.hero;
}

// ───────────────────────── growth ─────────────────────────

export function xpToNext(h: HeroData): number {
  return h.level >= HERO_MAX_LEVEL ? 0 : LEVEL_XP[h.level + 1] - h.xp;
}

/** Add experience; returns how many levels were gained. */
export function gainHeroXp(state: GameState | null, u: Unit, amount: number): number {
  const h = u.hero;
  if (!h || amount <= 0) return 0;
  h.xp += amount;
  const target = levelForXp(h.xp);
  const gained = Math.max(0, target - h.level);
  for (let i = 0; i < gained; i++) {
    h.level++;
    h.attrPoints += ATTR_POINTS_PER_LEVEL;
    h.skillPoints += SKILL_POINTS_PER_LEVEL;
  }
  if (gained && state) {
    pushEvent(state, { to: u.owner, kind: 'hero', text: `${h.name} has reached level ${h.level}: new attribute and skill points to spend.` });
    if (state.players[u.owner]?.ai) aiDevelopHero(state.rng, h);
  }
  return gained;
}

export function skillProblem(h: HeroData, id: SkillId): string | null {
  const s = SKILLS[id];
  if (!s) return 'Unknown skill';
  if (s.cls !== 'any' && s.cls !== h.cls) return `Only for the ${HERO_CLASSES[s.cls].name}`;
  const rank = h.skills[id] ?? 0;
  if (rank >= s.maxRank) return 'Already mastered';
  if (h.level < TIER_LEVEL[s.tier]) return `Needs level ${TIER_LEVEL[s.tier]}`;
  for (const r of s.requires ?? []) if (!h.skills[r]) return `Needs ${SKILLS[r].name} first`;
  if (h.skillPoints <= 0) return 'No skill points';
  return null;
}

export function learnSkill(h: HeroData, id: SkillId): boolean {
  if (skillProblem(h, id)) return false;
  h.skills[id] = (h.skills[id] ?? 0) + 1;
  h.skillPoints--;
  return true;
}

export function raiseAttr(h: HeroData, a: Attr): boolean {
  if (h.attrPoints <= 0) return false;
  h.attrs[a]++;
  h.attrPoints--;
  return true;
}

/** The AI (or "auto" button) spends a hero's points the way its class would. */
export function aiDevelopHero(rng: RngState, h: HeroData): void {
  const bonus = HERO_CLASSES[h.cls].bonus;
  const weights = ATTRS.map((a) => 1 + (bonus[a] ?? 0) * 2);
  while (h.attrPoints > 0) {
    let r = rand(rng) * weights.reduce((x, y) => x + y, 0);
    let i = 0;
    for (; i < weights.length - 1; i++) {
      r -= weights[i];
      if (r <= 0) break;
    }
    raiseAttr(h, ATTRS[i]);
  }
  let guard = 0;
  while (h.skillPoints > 0 && guard++ < 20) {
    const options = (Object.keys(SKILLS) as SkillId[]).filter((id) => !skillProblem(h, id));
    if (!options.length) break;
    // Prefer the class tree, and deeper tiers.
    const scored = options.map((id) => ({ id, w: (SKILLS[id].cls === h.cls ? 3 : 1) * SKILLS[id].tier * (1 + rand(rng)) }));
    scored.sort((a, b) => b.w - a.w);
    learnSkill(h, scored[0].id);
  }
}

// ───────────────────────── equipment ─────────────────────────

/** Which slot an item would go into on this hero (the free ring slot first). */
export function slotFor(h: HeroData, itemId: string): EquipSlot {
  const slot = itemDef(itemId).slot;
  if (slot === 'ring') return !h.items.ring1 ? 'ring1' : !h.items.ring2 ? 'ring2' : 'ring1';
  return slot as EquipSlot;
}

/** Put an item from the Power's strongroom on a hero; whatever was there goes back. */
export function equipItem(state: GameState, pid: number, unitId: number, itemId: string, slot?: EquipSlot): boolean {
  const p = state.players[pid];
  const u = state.units[unitId];
  if (!p || !u?.hero || u.owner !== pid) return false;
  const i = p.vault.indexOf(itemId);
  if (i < 0) return false;
  const to = slot ?? slotFor(u.hero, itemId);
  if (slotOf(to) !== itemDef(itemId).slot) return false;
  if (u.hero.level < itemLevel(itemId)) return false;
  p.vault.splice(i, 1);
  const old = u.hero.items[to];
  if (old) p.vault.push(old);
  u.hero.items[to] = itemId;
  clampHp(u);
  return true;
}

export function unequipItem(state: GameState, pid: number, unitId: number, slot: EquipSlot): boolean {
  const p = state.players[pid];
  const u = state.units[unitId];
  if (!p || !u?.hero || u.owner !== pid) return false;
  const id = u.hero.items[slot];
  if (!id) return false;
  delete u.hero.items[slot];
  p.vault.push(id);
  clampHp(u);
  return true;
}

function clampHp(u: Unit) {
  // Max HP may have changed: keep the wounds, but no more than the unit can hold.
  u.hp = Math.max(1, Math.min(u.hp, unitMaxHp(u)));
}

/** A rough value of an item for this hero, used to pick what to wear. */
export function itemScore(h: HeroData, itemId: string): number {
  const b = itemDef(itemId).bonus;
  const cls = h.cls;
  let v = itemDef(itemId).rarity * 2;
  v += (b.attack ?? 0) * (cls === 'duellist' || cls === 'officer' ? 3 : 1.5) + (b.defense ?? 0) * 2 + (b.hp ?? 0) * 0.6 + (b.damage ?? 0) * 3;
  v += (b.casting ?? 0) * (cls === 'occultist' ? 1.5 : 0.4) + (b.resistance ?? 0) + (b.moves ?? 0) + (b.speed ?? 0) * 2;
  if (b.ranged) v += (b.ranged.attack * b.ranged.damage) / (cls === 'hunter' || cls === 'engineer' ? 4 : 7);
  for (const a of ATTRS) v += (b.attrs?.[a] ?? 0) * 1.5;
  if (itemDef(itemId).set) v += 2;
  return v;
}

/** The AI wears the best it has. */
export function aiEquip(state: GameState, pid: number): void {
  const p = state.players[pid];
  if (!p?.vault.length) return;
  for (const u of Object.values(state.units)) {
    if (u.owner !== pid || !u.hero) continue;
    for (const id of [...p.vault].sort((a, b) => itemScore(u.hero!, b) - itemScore(u.hero!, a))) {
      if (u.hero.level < itemLevel(id)) continue;
      const slot = slotFor(u.hero, id);
      const cur = u.hero.items[slot];
      if (!cur || itemScore(u.hero, id) > itemScore(u.hero, cur) + 0.5) equipItem(state, pid, u.id, id, slot);
    }
  }
}

// ───────────────────────── finding items ─────────────────────────

/** Put an item straight on a hero with no strongroom (rival heroes): returns what came off, if anything. */
export function autoEquip(h: HeroData, itemId: string): string | null | false {
  if (h.level < itemLevel(itemId)) return false;
  const slot = slotFor(h, itemId);
  const cur = h.items[slot];
  if (cur && itemScore(h, itemId) <= itemScore(h, cur) + 0.5) return false;
  h.items[slot] = itemId;
  return cur ?? null;
}

/** An artifact nobody holds yet (`held` lists every item in play), or null when all are found. */
export function rollArtifact(rng: RngState, held: Iterable<string>): string | null {
  const taken = new Set(held);
  const free = ARTIFACTS.filter((a) => !taken.has(a));
  return free.length ? pick(rng, free) : null;
}

/** Every item in play in a world: strongrooms and what heroes wear. */
export function itemsInPlay(state: GameState): string[] {
  const out: string[] = [];
  for (const p of state.players) out.push(...(p.vault ?? []));
  for (const u of Object.values(state.units)) if (u.hero) out.push(...(Object.values(u.hero.items).filter(Boolean) as string[]));
  return out;
}

/** A random item of at most `maxRarity` (rarer items are rarer; artifacts never come this way). */
export function rollItem(rng: RngState, maxRarity: Rarity): string {
  const pool = Object.values(ITEMS).filter((i) => i.rarity <= maxRarity && i.rarity < 5);
  const weighted: string[] = [];
  for (const i of pool) for (let k = 0; k < [0, 8, 5, 3, 1][i.rarity]; k++) weighted.push(i.id);
  return pick(rng, weighted);
}

export function grantItem(state: GameState, pid: number, itemId: string, where: string): void {
  const p = state.players[pid];
  if (!p) return;
  p.vault.push(itemId);
  pushEvent(state, { to: pid, kind: 'hero', item: itemId, text: `${where}: ${itemDef(itemId).name} (${['', 'common', 'fine', 'rare', 'legendary', 'an artifact'][itemDef(itemId).rarity]}) is added to your strongroom.` });
  if (p.ai) aiEquip(state, pid);
}

// ───────────────────────── AI heroes ─────────────────────────

const AI_NAMES: Record<'m' | 'f', string[]> = {
  m: ['Sir Aldous Crane', 'Colonel Ivo Brandt', 'Dr Ezekiel Marsh', 'Count Orsolo', 'Major Hesketh-Vane', 'Professor Lindqvist', 'Captain Roderick Vale', 'Herr Doktor Kessler'],
  f: ['Lady Imogen Thorne', 'Madame Sévigné', 'Dr Ada Pellinore', 'Countess Valeska', 'Miss Harriet Quill', 'Baroness von Arnim', 'Mrs Cordelia Black', 'Princess Zoya'],
};

/** A hero for an AI Luminary or a Companion, levelled to `level`. */
export function randomHero(rng: RngState, portraits: { id: string; sex: string }[], name?: string, cls?: HeroClassId, level = 1): HeroData {
  const p = portraits.length ? pick(rng, portraits) : { id: '', sex: 'm' };
  const c = cls ?? pick(rng, HERO_CLASS_IDS);
  const spend: Partial<Record<Attr, number>> = {};
  for (let i = 0; i < 8; i++) {
    const a = pick(rng, ATTRS);
    spend[a] = (spend[a] ?? 0) + 1;
  }
  const h = newHero(name ?? pick(rng, AI_NAMES[p.sex === 'f' ? 'f' : 'm']), p.id, c, spend, pick(rng, ORIGIN_IDS));
  if (level > 1) {
    h.xp = LEVEL_XP[level];
    h.level = level;
    h.attrPoints = ATTR_POINTS_PER_LEVEL * (level - 1);
    h.skillPoints = SKILL_POINTS_PER_LEVEL * (level - 1);
    aiDevelopHero(rng, h);
  }
  return h;
}
