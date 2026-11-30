/**
 * Campaign progress (kept in the browser) and turning a chapter into a game:
 * the chapter's map, Powers, rules, opening and objectives, with the
 * campaign's hero from the Hall as the Luminary.
 */
import { campaignDef, type ChapterDef } from '../core/data/campaigns';
import type { RaceId } from '../core/data/races';
import type { Thread } from '../core/data/spells';
import type { HeroData } from '../core/heroes';
import type { NewGameOptions } from '../core/mapgen';
import type { Veteran } from '../core/campaign';

export interface CampaignProgress {
  /** Hall of Heroes record of the campaign's hero. */
  heroId: string | null;
  completed: string[];
  /** Veterans following the hero into the next chapter. */
  retinue?: Veteran[];
}

const KEY = 'ages.campaigns';

function readAll(): Record<string, CampaignProgress> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

export function progressOf(id: string): CampaignProgress {
  return readAll()[id] ?? { heroId: null, completed: [] };
}

export function saveProgress(id: string, p: CampaignProgress): void {
  const all = readAll();
  all[id] = p;
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* ignore */
  }
}

export function completeChapter(campaign: string, chapter: string): void {
  const p = progressOf(campaign);
  if (!p.completed.includes(chapter)) p.completed.push(chapter);
  saveProgress(campaign, p);
}

/** A chapter may be played once the one before it is won. */
export function chapterUnlocked(campaign: string, index: number): boolean {
  const def = campaignDef(campaign);
  if (!def) return false;
  if (index === 0) return true;
  return progressOf(campaign).completed.includes(def.chapters[index - 1].id);
}

/** Schools of the Arcana each faction's Luminary studies in the campaign. */
const THREADS: Record<RaceId, Partial<Record<Thread, number>>> = {
  albion: { alchemy: 2, galvanism: 2, druidry: 1 },
  electorate: { galvanism: 3, geomancy: 2 },
  tsardom: { necromancy: 2, mesmerism: 2, druidry: 1 },
  agartha: { geomancy: 3, alchemy: 2 },
  khem: { necromancy: 3, alchemy: 2 },
  wisdom: { mesmerism: 3, necromancy: 2 },
  brine: { necromancy: 2, druidry: 2, mesmerism: 1 },
  undermere: { alchemy: 2, mesmerism: 2, galvanism: 1 },
  sidereal: { galvanism: 3, geomancy: 2 },
};

/** Keep the veterans marching with the hero at a chapter's end. */
export function saveRetinue(campaign: string, retinue: Veteran[]): void {
  saveProgress(campaign, { ...progressOf(campaign), retinue });
}

export function chapterGame(campaign: string, ch: ChapterDef, hero: HeroData | null, retinue: Veteran[] = []): NewGameOptions {
  return {
    seed: ch.map.seed,
    width: ch.map.width,
    height: ch.map.height,
    difficulty: ch.map.difficulty,
    players: ch.players.map((p) => ({
      name: p.human && hero ? hero.name : p.name,
      race: p.race,
      isAI: !p.human,
      color: p.color,
      threads: THREADS[p.race],
      hero: p.human && hero ? structuredClone(hero) : undefined,
      retinue: p.human && hero ? retinue : undefined,
    })),
    chapter: { campaign, chapter: ch.id, rules: ch.rules, setup: ch.setup, objectives: ch.objectives, deadline: ch.deadline },
  };
}
