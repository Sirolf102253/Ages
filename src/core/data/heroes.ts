/**
 * Heroes: the Luminary and Companions as characters you design and grow.
 * Four attributes (as in Warlords Battlecry), six classes each with its own
 * skill tree (as in Age of Wonders 4), skills common to all, and levels won
 * in battle that bring attribute and skill points.
 */
import type { Ability, RangedDef } from './units';
import type { ActiveId } from './abilities';

export type Attr = 'str' | 'dex' | 'int' | 'cha';
export const ATTRS: readonly Attr[] = ['str', 'dex', 'int', 'cha'];

export const ATTR_INFO: Record<Attr, { name: string; short: string; desc: string }> = {
  str: { name: 'Strength', short: 'STR', desc: '+2 HP per point above 10; +1 melee strike for every 3 above 10.' },
  dex: { name: 'Dexterity', short: 'DEX', desc: '+1 attack and ranged attack for every 3 above 10; +1 defence for every 4.' },
  int: { name: 'Intellect', short: 'INT', desc: '+2 casting skill per point above 10 (for a Luminary); +1 resistance for every 3 above 10.' },
  cha: { name: 'Charisma', short: 'CHA', desc: 'At 14, allies within 2 hexes fight at +1 attack; at 18, +1 defence too. +2 attitude with every Power per point above 10.' },
};

export const BASE_ATTR = 10;
/** Points to spend when creating a hero, and the most any attribute may start at. */
export const CREATION_POINTS = 8;
export const CREATION_MAX = 16;
export const ATTR_POINTS_PER_LEVEL = 2;
export const SKILL_POINTS_PER_LEVEL = 1;
export const HERO_MAX_LEVEL = 20;

/** Experience needed to reach each level (index = level). */
export const LEVEL_XP: number[] = Array.from({ length: HERO_MAX_LEVEL + 1 }, (_, l) => (l <= 1 ? 0 : 10 * l * (l - 1)));

export function levelForXp(xp: number): number {
  let l = 1;
  while (l < HERO_MAX_LEVEL && xp >= LEVEL_XP[l + 1]) l++;
  return l;
}

export type HeroClassId = 'officer' | 'duellist' | 'occultist' | 'engineer' | 'alienist' | 'hunter';
export const HERO_CLASS_IDS: readonly HeroClassId[] = ['officer', 'duellist', 'occultist', 'engineer', 'alienist', 'hunter'];

export interface HeroClass {
  id: HeroClassId;
  name: string;
  /** One-line flavour. */
  tagline: string;
  desc: string;
  /** Attributes the class favours: a bonus at creation, and where the AI spends its points. */
  bonus: Partial<Record<Attr, number>>;
  /** Skill picked automatically at level 1. */
  starting: SkillId;
}

/** Battle auras a hero can project over allies within two hexes. */
export type AuraId = 'drill' | 'gunnery' | 'morale' | 'discipline' | 'command';

export interface Bonus {
  hp?: number;
  attack?: number;
  defense?: number;
  damage?: number;
  resistance?: number;
  speed?: number;
  /** Strategic movement of the hero. */
  moves?: number;
  /** Strategic movement of every unit in the hero's stack. */
  armyMoves?: number;
  /** HP restored to every unit in the hero's stack each turn. */
  armyHeal?: number;
  rangedAttack?: number;
  rangedDamage?: number;
  range?: number;
  casting?: number;
  gold?: number;
  lore?: number;
  vision?: number;
  /** % production in a city the hero stands in. */
  cityProd?: number;
  /** Attitude of every AI Power towards the hero's owner. */
  diplomacy?: number;
  /** % cheaper spells in battle. */
  spellDiscount?: number;
  attrs?: Partial<Record<Attr, number>>;
  abilities?: Ability[];
  actives?: ActiveId[];
  auras?: AuraId[];
  /** Gives the hero a ranged attack (or replaces a weaker one). */
  ranged?: RangedDef;
}

export type SkillId =
  | 'drill' | 'volley_command' | 'rally_cry' | 'field_marshal' | 'iron_discipline' | 'staff_college' | 'cavalry_officer'
  | 'swordplay' | 'pistols' | 'riposte' | 'elusive' | 'dirty_fighting' | 'death_blow' | 'nimble'
  | 'arcane_studies' | 'warding' | 'aether_lance' | 'ritualist' | 'dread' | 'astral' | 'blood_rite'
  | 'gunnery' | 'sapper' | 'fortifier' | 'industrialist' | 'mechanic' | 'grenadier'
  | 'field_surgery' | 'mesmerism' | 'antidotes' | 'morale' | 'laudanum' | 'phrenology'
  | 'marksman' | 'tracker' | 'big_game' | 'scout' | 'elephant_gun' | 'trapper'
  | 'toughness' | 'logistics' | 'leadership' | 'diplomacy' | 'wealth' | 'erudition';

export interface SkillDef {
  id: SkillId;
  name: string;
  /** The class tree it belongs to, or 'any' for general skills. */
  cls: HeroClassId | 'any';
  /** Tier in the tree: tier 1 from level 1, tier 2 from level 4, tier 3 from level 8. */
  tier: 1 | 2 | 3;
  maxRank: number;
  requires?: SkillId[];
  desc: string;
  /** The bonus for each rank (cumulative). */
  rank: Bonus;
}

export const TIER_LEVEL = { 1: 1, 2: 4, 3: 8 } as const;

const S = (d: SkillDef) => d;
export const SKILLS: Record<SkillId, SkillDef> = Object.fromEntries(
  [
    // ── Officer: command and steel ──
    S({ id: 'drill', name: 'Parade-Ground Drill', cls: 'officer', tier: 1, maxRank: 1, desc: 'Allies within 2 hexes stand firm: +1 defence.', rank: { auras: ['drill'] } }),
    S({ id: 'volley_command', name: 'Volley by Ranks', cls: 'officer', tier: 1, maxRank: 2, desc: '+1 attack and +1 defence per rank.', rank: { attack: 1, defense: 1 } }),
    S({ id: 'rally_cry', name: 'Rallying Cry', cls: 'officer', tier: 1, maxRank: 1, desc: 'Gains the Rally ability.', rank: { actives: ['rally'] } }),
    S({ id: 'field_marshal', name: 'Field Marshal', cls: 'officer', tier: 2, maxRank: 1, requires: ['drill'], desc: 'Commands the whole line: Leader (+1 attack to allies within 2 hexes).', rank: { abilities: ['leader'], auras: ['command'] } }),
    S({ id: 'iron_discipline', name: 'Iron Discipline', cls: 'officer', tier: 2, maxRank: 1, requires: ['drill'], desc: 'Allies within 2 hexes cannot be Shaken or Suppressed.', rank: { auras: ['discipline'] } }),
    S({ id: 'staff_college', name: 'Staff College', cls: 'officer', tier: 3, maxRank: 2, requires: ['field_marshal'], desc: '+2 movement for every unit in the hero’s stack per rank.', rank: { armyMoves: 2 } }),
    S({ id: 'cavalry_officer', name: 'Cavalry Officer', cls: 'officer', tier: 2, maxRank: 1, desc: 'Charge, and +2 speed in battle.', rank: { abilities: ['charge'], speed: 2, actives: ['overrun'] } }),
    // ── Duellist: blade, pistol and nerve ──
    S({ id: 'swordplay', name: 'Swordplay', cls: 'duellist', tier: 1, maxRank: 3, desc: '+2 attack per rank.', rank: { attack: 2 } }),
    S({ id: 'pistols', name: 'Brace of Pistols', cls: 'duellist', tier: 1, maxRank: 2, desc: 'A pistol shot (5 attack, 4 strikes, range 3); +1 attack per further rank.', rank: { ranged: { attack: 5, damage: 4, range: 3, ammo: 8, kind: 'bullet' }, rangedAttack: 1 } }),
    S({ id: 'riposte', name: 'Riposte', cls: 'duellist', tier: 1, maxRank: 1, desc: 'First Strike: strikes back before the attacker.', rank: { abilities: ['firstStrike'] } }),
    S({ id: 'elusive', name: 'Elusive', cls: 'duellist', tier: 2, maxRank: 1, desc: 'Ranged attacks against the hero suffer −3 attack; +1 defence.', rank: { abilities: ['elusive'], defense: 1 } }),
    S({ id: 'dirty_fighting', name: 'Dirty Fighting', cls: 'duellist', tier: 2, maxRank: 1, requires: ['swordplay'], desc: 'Envenomed blade: melee hits poison.', rank: { abilities: ['poison'] } }),
    S({ id: 'death_blow', name: 'Death Blow', cls: 'duellist', tier: 3, maxRank: 2, requires: ['swordplay'], desc: '+2 melee strikes per rank.', rank: { damage: 2 } }),
    S({ id: 'nimble', name: 'Nimble', cls: 'duellist', tier: 2, maxRank: 2, desc: '+1 speed in battle and +2 movement per rank.', rank: { speed: 1, moves: 2 } }),
    // ── Occultist: the old arts ──
    S({ id: 'arcane_studies', name: 'Arcane Studies', cls: 'occultist', tier: 1, maxRank: 3, desc: '+5 casting skill per rank (for a Luminary).', rank: { casting: 5 } }),
    S({ id: 'warding', name: 'Warding Sigils', cls: 'occultist', tier: 1, maxRank: 2, desc: '+3 resistance per rank.', rank: { resistance: 3 } }),
    S({ id: 'aether_lance', name: 'Aether Lance', cls: 'occultist', tier: 1, maxRank: 2, desc: '+2 ranged attack and +1 ranged strike per rank.', rank: { rangedAttack: 2, rangedDamage: 1 } }),
    S({ id: 'ritualist', name: 'Ritualist', cls: 'occultist', tier: 2, maxRank: 2, requires: ['arcane_studies'], desc: 'Battle rituals cost 15% less aether per rank.', rank: { spellDiscount: 15 } }),
    S({ id: 'dread', name: 'Dreadful Mien', cls: 'occultist', tier: 2, maxRank: 1, desc: 'Terror: adjacent enemies −1 attack, and the Dreadful Visage ability.', rank: { abilities: ['fear'], actives: ['terror'] } }),
    S({ id: 'astral', name: 'Astral Projection', cls: 'occultist', tier: 3, maxRank: 1, requires: ['warding'], desc: 'Aetheric: walks the open aether and hovers over the battlefield (flying).', rank: { abilities: ['astral', 'flying'] } }),
    S({ id: 'blood_rite', name: 'Blood Rite', cls: 'occultist', tier: 3, maxRank: 1, requires: ['aether_lance'], desc: 'Life Drain: heals for half the melee damage dealt.', rank: { abilities: ['lifesteal'] } }),
    // ── Engineer: iron, steam and powder ──
    S({ id: 'gunnery', name: 'Gunnery Officer', cls: 'engineer', tier: 1, maxRank: 1, desc: 'Allied guns and rifles within 2 hexes: +1 ranged attack.', rank: { auras: ['gunnery'] } }),
    S({ id: 'sapper', name: 'Sapper', cls: 'engineer', tier: 1, maxRank: 1, desc: 'Siege Engine: triple damage to walls; besieged walls fall twice as fast.', rank: { abilities: ['siege'] } }),
    S({ id: 'grenadier', name: 'Grenadier', cls: 'engineer', tier: 1, maxRank: 2, desc: 'Throws grenades (6 attack, 4 strikes, range 3); +1 strike per further rank.', rank: { ranged: { attack: 6, damage: 4, range: 3, ammo: 4, kind: 'grenade' }, rangedDamage: 1 } }),
    S({ id: 'fortifier', name: 'Fortifier', cls: 'engineer', tier: 2, maxRank: 2, desc: '+2 defence per rank.', rank: { defense: 2 } }),
    S({ id: 'industrialist', name: 'Industrialist', cls: 'engineer', tier: 2, maxRank: 2, desc: '+20% production per rank in a city the hero stands in.', rank: { cityProd: 20 } }),
    S({ id: 'mechanic', name: 'Mechanic', cls: 'engineer', tier: 3, maxRank: 1, requires: ['gunnery'], desc: 'Repairs: the hero’s stack mends 3 HP a turn.', rank: { armyHeal: 3 } }),
    // ── Alienist: physician, mesmerist, keeper of minds ──
    S({ id: 'field_surgery', name: 'Field Surgery', cls: 'alienist', tier: 1, maxRank: 2, desc: 'Healer; the hero’s stack mends 2 more HP a turn per rank.', rank: { abilities: ['healer'], armyHeal: 2 } }),
    S({ id: 'mesmerism', name: 'Mesmerism', cls: 'alienist', tier: 1, maxRank: 1, desc: 'Dreadful Visage: a gaze that shakes the enemy.', rank: { actives: ['terror'] } }),
    S({ id: 'morale', name: 'Esprit de Corps', cls: 'alienist', tier: 1, maxRank: 1, desc: 'Allies within 2 hexes begin each battle Inspired.', rank: { auras: ['morale'] } }),
    S({ id: 'antidotes', name: 'Antidotes', cls: 'alienist', tier: 2, maxRank: 1, desc: '+3 resistance and Regeneration.', rank: { resistance: 3, abilities: ['regenerate'] } }),
    S({ id: 'laudanum', name: 'Laudanum', cls: 'alienist', tier: 2, maxRank: 2, desc: '+5 HP per rank.', rank: { hp: 5 } }),
    S({ id: 'phrenology', name: 'Phrenology', cls: 'alienist', tier: 3, maxRank: 1, requires: ['mesmerism'], desc: 'Reads every Power at a glance: +15 attitude with all, +3 lore a turn.', rank: { diplomacy: 15, lore: 3 } }),
    // ── Hunter: tracker and marksman ──
    S({ id: 'marksman', name: 'Marksman', cls: 'hunter', tier: 1, maxRank: 1, desc: 'A sporting rifle (7 attack, 4 strikes, range 6) and no long-range penalty.', rank: { abilities: ['marksman'], ranged: { attack: 7, damage: 4, range: 6, ammo: 10, kind: 'bullet' }, actives: ['snipe'] } }),
    S({ id: 'tracker', name: 'Tracker', cls: 'hunter', tier: 1, maxRank: 2, desc: 'Forester and Mountaineer; +3 movement per rank.', rank: { abilities: ['forester', 'mountaineer'], moves: 3 } }),
    S({ id: 'scout', name: 'Scout', cls: 'hunter', tier: 1, maxRank: 1, desc: '+2 sight, and Darksight below.', rank: { abilities: ['scout', 'darksight'], vision: 2 } }),
    S({ id: 'big_game', name: 'Big Game', cls: 'hunter', tier: 2, maxRank: 2, desc: '+1 ranged attack and +1 ranged strike per rank.', rank: { rangedAttack: 1, rangedDamage: 1 } }),
    S({ id: 'trapper', name: 'Trapper', cls: 'hunter', tier: 2, maxRank: 1, desc: 'Lays snares: the Web ability.', rank: { actives: ['web'] } }),
    S({ id: 'elephant_gun', name: 'Elephant Gun', cls: 'hunter', tier: 3, maxRank: 1, requires: ['big_game'], desc: '+2 ranged strikes and +1 range.', rank: { rangedDamage: 2, range: 1 } }),
    // ── General ──
    S({ id: 'toughness', name: 'Toughness', cls: 'any', tier: 1, maxRank: 3, desc: '+4 HP per rank.', rank: { hp: 4 } }),
    S({ id: 'logistics', name: 'Logistics', cls: 'any', tier: 1, maxRank: 2, desc: '+1 movement for every unit in the hero’s stack per rank.', rank: { armyMoves: 1 } }),
    S({ id: 'leadership', name: 'Leadership', cls: 'any', tier: 2, maxRank: 1, desc: 'Leader: +1 attack to allies within 2 hexes.', rank: { abilities: ['leader'] } }),
    S({ id: 'diplomacy', name: 'Diplomat', cls: 'any', tier: 1, maxRank: 2, desc: '+10 attitude with every Power per rank.', rank: { diplomacy: 10 } }),
    S({ id: 'wealth', name: 'Old Money', cls: 'any', tier: 1, maxRank: 3, desc: '+4 gold a turn per rank.', rank: { gold: 4 } }),
    S({ id: 'erudition', name: 'Erudition', cls: 'any', tier: 1, maxRank: 3, desc: '+2 lore a turn per rank.', rank: { lore: 2 } }),
  ].map((s) => [s.id, s]),
) as Record<SkillId, SkillDef>;

export const HERO_CLASSES: Record<HeroClassId, HeroClass> = {
  officer: { id: 'officer', name: 'Officer', tagline: 'Command and steel', desc: 'A soldier born to lead: drills the line, rallies the wavering and moves armies faster.', bonus: { str: 1, cha: 2 }, starting: 'drill' },
  duellist: { id: 'duellist', name: 'Duellist', tagline: 'Blade, pistol and nerve', desc: 'A peerless fighter with sword-cane and pistols, hard to pin down and deadly up close.', bonus: { dex: 2, str: 1 }, starting: 'swordplay' },
  occultist: { id: 'occultist', name: 'Occultist', tagline: 'The old arts', desc: 'A student of the Rending: more casting skill, cheaper rituals, wards and an aetheric lance.', bonus: { int: 3 }, starting: 'arcane_studies' },
  engineer: { id: 'engineer', name: 'Engineer', tagline: 'Iron, steam and powder', desc: 'Guns, grenades and sapping: brings down walls, keeps the machines running, drives the factories.', bonus: { int: 1, dex: 2 }, starting: 'gunnery' },
  alienist: { id: 'alienist', name: 'Alienist', tagline: 'Physician of minds', desc: 'Surgeon and mesmerist: heals the army, steadies its nerve and unsettles the enemy.', bonus: { cha: 2, int: 1 }, starting: 'field_surgery' },
  hunter: { id: 'hunter', name: 'Big-Game Hunter', tagline: 'Tracker and marksman', desc: 'At home in any wilderness: crosses it quickly, sees far and never misses.', bonus: { dex: 2, str: 1 }, starting: 'marksman' },
};

/** Skills a hero of this class may learn (its own tree plus the general skills). */
export function skillsFor(cls: HeroClassId): SkillDef[] {
  return Object.values(SKILLS).filter((s) => s.cls === cls || s.cls === 'any');
}
