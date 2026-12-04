/**
 * Hero modes, after the Tinman, Bronzeman and Ironman heroes of Warlords
 * Battlecry: chosen when a hero is made, they trade risk for experience. The
 * higher the stakes, the more a victory teaches, and the more a defeat costs.
 *
 * - Normal: the hero keeps what they gain, win or lose.
 * - Tinman: +25% experience for a victory; a defeat and the hero comes home as
 *   they set out (what they gained in that game is lost).
 * - Bronzeman: +50% for a victory; a defeat also drops the hero back to the
 *   start of their level.
 * - Ironman: double experience for a victory; a defeat, or a fall in battle,
 *   and the hero is gone for ever. The Luminary does not re-form.
 */
import { ATTR_POINTS_PER_LEVEL, HERO_MAX_LEVEL, LEVEL_XP, SKILL_POINTS_PER_LEVEL, levelForXp } from './data/heroes';
import type { HeroData } from './heroes';

export type HeroMode = 'normal' | 'tin' | 'bronze' | 'iron';
export const HERO_MODE_IDS: HeroMode[] = ['normal', 'tin', 'bronze', 'iron'];

export const HERO_MODES: Record<HeroMode, { name: string; bonus: number; desc: string }> = {
  normal: { name: 'Normal', bonus: 0, desc: 'No reward, no risk: the hero keeps what they gain, win or lose.' },
  tin: { name: 'Tinman', bonus: 0.25, desc: '+25% experience for a victory. A defeat, and the hero comes home as they set out: whatever they gained in that game is lost.' },
  bronze: { name: 'Bronzeman', bonus: 0.5, desc: '+50% experience for a victory. A defeat costs what was gained, and drops the hero back to the start of their level.' },
  iron: { name: 'Ironman', bonus: 1, desc: 'Double experience for a victory. A defeat, or a fall in battle, and the hero is gone for ever: struck from the Hall and remembered among the Fallen. The Luminary does not re-form, and the game is saved for you each turn, with no saving or loading by hand.' },
};

export function heroMode(h: Pick<HeroData, 'mode'> | undefined | null): HeroMode {
  return h?.mode ?? 'normal';
}

/** Add experience to a hero's data, with any levels (and points) it brings. Returns the levels gained. */
export function addHeroXp(h: HeroData, amount: number): number {
  if (amount <= 0) return 0;
  h.xp += amount;
  const gained = Math.max(0, levelForXp(h.xp) - h.level);
  for (let i = 0; i < gained; i++) {
    h.level++;
    h.attrPoints += ATTR_POINTS_PER_LEVEL;
    h.skillPoints += SKILL_POINTS_PER_LEVEL;
  }
  return gained;
}

/** The hero knocked back to the start of their level (Bronzeman). */
export function toLevelStart(h: HeroData): void {
  h.xp = LEVEL_XP[Math.min(h.level, HERO_MAX_LEVEL)] ?? 0;
}

/**
 * What a hero brings home from a game or a battle. `before` is the hero as they
 * set out, `after` as they ended it; `fell`: they fell in battle (and, being
 * Ironman, did not rise). `final`: the game itself is over (an Empire's single
 * battles are not: there an Ironman is lost only if they fall, or the Empire
 * does, and a battle lost costs them as a Bronzeman's would).
 * Returns null if the hero is lost for ever.
 */
export function heroComesHome(before: HeroData, after: HeroData, won: boolean, fell = false, final = true): HeroData | null {
  const mode = heroMode(before);
  if (mode === 'iron' && (fell || (!won && final))) return null;
  if (won) {
    const out = structuredClone(after);
    const bonus = HERO_MODES[mode].bonus;
    const gained = after.xp - before.xp;
    if (bonus > 0 && gained > 0) addHeroXp(out, Math.round(gained * bonus));
    return out;
  }
  if (mode === 'normal') return structuredClone(after);
  // Tinman, Bronzeman (and an Ironman who lost a battle but not the war): as they set out.
  const out = structuredClone(before);
  if (mode === 'bronze' || mode === 'iron') toLevelStart(out);
  return out;
}
