import type { Proposal, Relation } from './diplomacy';
import type { HeroData } from './heroes';
import type { CampaignState } from './campaign';
import type { RngState } from './rng';
import type { PlaneId, TerrainId } from './data/terrain';
import type { RaceId } from './data/races';
import type { Thread } from './data/spells';

export const NEUTRAL = -1;
export const MAX_STACK = 8;
export const TIDE_INTERVAL = 12;
export const TIDE_WARNING = 2;
export const UNBOUND_TURNS = 4;

export interface PlaneState {
  id: PlaneId;
  terrain: TerrainId[];
  /** Site id at tile or -1. */
  site: number[];
  /** 1 where a railway runs. */
  rail: number[];
}

export type QueueItem = { kind: 'unit'; id: string } | { kind: 'building'; id: string };

export interface City {
  id: number;
  name: string;
  owner: number;
  plane: PlaneId;
  tile: number;
  race: RaceId;
  pop: number;
  buildings: string[];
  queue: QueueItem[];
  stored: number;
  founded: number;
  conqueredTurn: number;
  isCapital: boolean;
  /** Consecutive turns with critical unrest. */
  riot: number;
  /** Next to ocean or shallows (can build a Naval Yard). */
  coastal: boolean;
  /** Hostile armies have the city invested: walls crumble, supplies run short. */
  siege?: Siege | null;
  /** Passing moods from the news (a strike, a fever, an exhibition): unrest until a season. */
  moods?: { v: number; until: number; why: string }[];
}

export interface Siege {
  /** The besieging Power. */
  by: number;
  /** Consecutive seasons under siege. */
  turns: number;
  /** Fraction of the walls' strength battered down, 0…0.85. */
  damage: number;
}

export interface Army {
  id: number;
  owner: number;
  plane: PlaneId;
  tile: number;
  units: number[];
  /** Turn on which this army last crossed a Seam (can't cross twice in a turn). */
  crossedTurn: number;
  /** Queued multi-turn destination (same plane). */
  dest: number | null;
  /** Skip in "next army" cycling until woken. */
  sleeping: boolean;
  /** Neutral guard armies stay put. */
  guard: boolean;
}

export interface Unit {
  id: number;
  def: string;
  owner: number;
  hp: number;
  xp: number;
  moves: number;
  /** Display name override (the Ascendant). */
  name?: string;
  /** Race for appearance (Ascendant). */
  race?: RaceId;
  /** A hero's character: attributes, skills, level and equipment. */
  hero?: HeroData;
}

export type SiteKind = 'wellspring' | 'mine' | 'ruin' | 'shrine' | 'keystone' | 'wreck';

export interface Site {
  id: number;
  kind: SiteKind;
  name: string;
  plane: PlaneId;
  tile: number;
  owner: number;
  looted: boolean;
  /** Strength level of guardians, 0 = none. */
  level: number;
  thread?: Thread;
  /** Per-turn yield for wellspring/mine. */
  yield: number;
}

export interface Seam {
  id: number;
  tile: number;
  planes: [PlaneId, PlaneId];
  anchored: boolean;
  /** Will close at the next Weave Tide. */
  closing: boolean;
}

export interface PlayerAIMemory {
  /** army id → role */
  roles: Record<number, string>;
  /** army id → target key */
  targets: Record<number, string>;
  aggression: number;
  /**
   * Rivals this player is after (a campaign chapter's objectives): their
   * towns count for more, and so do Rifts that lead to their world.
   */
  focus?: number[];
  /** Towns the orders name, by id: worth more still, whoever holds them, and they decide which world to go to. */
  goals?: number[];
  /** Never breaks a peace it has made (a player's way, for a stand-in in the player's seat). */
  keepsTreaties?: boolean;
  /** Goodwill bought with gifts and tribute: player id → points (decays). */
  gifts?: Record<number, number>;
}

export interface Player {
  id: number;
  name: string;
  title: string;
  race: RaceId;
  color: number;
  isAI: boolean;
  alive: boolean;
  gold: number;
  mana: number;
  taxRate: number;
  threads: Record<Thread, number>;
  knownSpells: string[];
  researching: string | null;
  research: number;
  castingSkill: number;
  castingLeft: number;
  ascendantId: number | null;
  /** Turns until the Ascendant re-forms; 0 when present. */
  unbound: number;
  capitalId: number | null;
  explored: number[][];
  visible: number[][];
  /** Tiles temporarily revealed (Farsight) until next turn: plane → tiles. */
  revealed: number[][];
  ai: PlayerAIMemory | null;
  /** A Companion offering service this turn, if any. */
  companionOffer: string | null;
  /** A dispatch in the paper waiting for an answer (see core/dispatches.ts). */
  dispatch?: { id: string; city?: number; rival?: number; turn: number } | null;
  /** The season of the last dispatch. */
  lastDispatch?: number;
  /** Great Work progress; -1 when not begun. */
  greatWork: number;
  /** Standing among the Powers, 0–100: broken treaties cost dearly. */
  reputation: number;
  /** Items not worn by any hero. */
  vault: string[];
  /** The Luminary's character, kept while they are unbound. */
  luminary?: HeroData;
  /** An Ironman Luminary has fallen and will not re-form. */
  heroLost?: boolean;
  /** Last computed per-turn income for UI. */
  income: { gold: number; mana: number; lore: number; upkeepGold: number; upkeepMana: number };
}

export interface GameEvent {
  turn: number;
  /** Player who should be notified; -1 = everyone. */
  to: number;
  kind:
    | 'info' | 'city-founded' | 'city-captured' | 'city-lost' | 'city-grew' | 'built' | 'trained'
    | 'research' | 'battle' | 'tide-warning' | 'tide' | 'site' | 'unbound' | 'reformed'
    | 'eliminated' | 'victory' | 'revolt' | 'desertion' | 'spell' | 'companion' | 'greatwork'
    | 'diplomacy' | 'hero' | 'dispatch';
  text: string;
  plane?: PlaneId;
  tile?: number;
  /** An item it concerns (shown with its picture). */
  item?: string;
}

export interface GameSettings {
  mapWidth: number;
  mapHeight: number;
  difficulty: 0 | 1 | 2;
}

export interface GameState {
  version: number;
  seed: number;
  rng: RngState;
  width: number;
  height: number;
  planes: PlaneState[];
  players: Player[];
  cities: Record<number, City>;
  armies: Record<number, Army>;
  units: Record<number, Unit>;
  sites: Record<number, Site>;
  seams: Seam[];
  nextId: number;
  turn: number;
  currentPlayer: number;
  nextTide: number;
  events: GameEvent[];
  winner: number | null;
  /** How the game was won, once it is. */
  victory?: 'conquest' | 'greatwork' | 'chapter';
  /** A campaign chapter: its rules, objectives and progress. */
  campaign?: CampaignState;
  /** Seasons after Spring 1899 that this game opens on (for the date shown). */
  dateOffset?: number;
  /** The lie of the land on the Surface. */
  landform?: string;
  /** The mods this game was made with (“id@version”). */
  mods?: string[];
  /** A game played from a scenario: its title and briefing. */
  scenario?: { title: string; briefing: string };
  /** Companions already taken into anyone's service (each is unique). */
  companionsHired: string[];
  /** Relations between each pair of players, keyed "a|b" with a < b. */
  diplomacy: Record<string, Relation>;
  /** Offers and demands awaiting a human player's answer. */
  proposals: Proposal[];
  settings: GameSettings;
}
