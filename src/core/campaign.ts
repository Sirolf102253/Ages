/**
 * Campaign chapters: a chapter switches features on and off (so a campaign
 * can begin as a plain two-Power war and grow more complex), sets objectives
 * that decide victory and defeat, and adjusts the generated world before
 * play (extra cities, armies, treasury, buildings).
 */
import { BUILDINGS } from './data/buildings';
import type { RaceId } from './data/races';
import { raceUnits, unitDef } from './data/units';
import { createCity, settleProblem, transferCity } from './cities';
import { armyAt, citiesOf, createArmy, createUnit, gridOf, pushEvent } from './state';
import type { GameState } from './types';
import { heroStats, type HeroData } from './heroes';
import { NEUTRAL } from './types';

/** What a chapter allows. Everything is on outside the campaign. */
export interface ChapterRules {
  /** Research and rituals (the Arcana). */
  spells: boolean;
  /** Rifts to the Hollow Earth and the Aether. */
  otherWorlds: boolean;
  /** Naval Yards, ships and troop transport. */
  navy: boolean;
  /** Railway Stations and the rail network. */
  rails: boolean;
  /** Peace, treaties and the Foreign Office (without it, everyone is at war). */
  diplomacy: boolean;
  /** Companions offering their service. */
  companions: boolean;
  /** Arcanum Keystones and the Great Work. */
  greatWork: boolean;
  /** Highest unit tier that may be raised. */
  maxTier: 1 | 2 | 3 | 4;
}

export const ALL_RULES: ChapterRules = { spells: true, otherWorlds: true, navy: true, rails: true, diplomacy: true, companions: true, greatWork: true, maxTier: 4 };

export function rules(state: GameState): ChapterRules {
  return state.campaign?.rules ?? ALL_RULES;
}

export type Objective =
  /** Destroy a Power (take every city and unbind their Luminary for good). */
  | { kind: 'eliminate'; player: number; text: string }
  /** Take a Power's capital. */
  | { kind: 'capital'; player: number; text: string }
  /** Hold at least this many cities at once. */
  | { kind: 'cities'; count: number; text: string }
  /** Take this many of a Power's cities (counted from the start). */
  | { kind: 'take'; player: number; count: number; text: string }
  /** Keep your capital until this turn. */
  | { kind: 'survive'; turn: number; text: string };

export interface CampaignState {
  campaign: string;
  chapter: string;
  rules: ChapterRules;
  objectives: Objective[];
  done: boolean[];
  /** Fail if the objectives aren't met by this turn. */
  deadline?: number;
  /** A heading for the orders (when the campaign has no chapter list of its own). */
  title?: string;
  /** Cities each Power held at the start (for 'take'). */
  startCities: Record<number, number[]>;
  /** Each Power's capital at the start (for 'capital': taking it wins, even if another town takes the title). */
  startCapitals?: Record<number, number | null>;
}

export type SetupOp =
  /** Hand this Power the n independent cities nearest its capital. */
  | { op: 'cities'; player: number; count: number }
  /** Extra troops at the capital (unit ids or 'tierN' for the faction's best of that tier). */
  | { op: 'army'; player: number; units: string[] }
  | { op: 'gold'; player: number; amount: number }
  | { op: 'buildings'; player: number; add: string[]; capitalOnly?: boolean }
  /** Rituals known from the start. */
  | { op: 'spells'; player: number; spells: string[] }
  | { op: 'peace'; a: number; b: number };

export function resolveUnit(race: RaceId, id: string): string {
  const m = /^tier(\d)$/.exec(id);
  if (!m) return id;
  const tier = Number(m[1]);
  const opts = raceUnits(race).filter((u) => u.tier === tier && !u.abilities.includes('settler') && !u.abilities.includes('naval'));
  return (opts[opts.length - 1] ?? raceUnits(race)[0]).id;
}

/** Shape a freshly generated world to a chapter's opening position. */
export function applySetup(state: GameState, ops: SetupOp[]): void {
  const grid = gridOf(state);
  for (const op of ops) {
    const p = 'player' in op ? state.players[op.player] : undefined;
    const cap = p?.capitalId != null ? state.cities[p.capitalId] : undefined;
    switch (op.op) {
      case 'cities': {
        if (!p || !cap) break;
        const free = Object.values(state.cities)
          .filter((c) => c.owner === NEUTRAL && c.plane === cap.plane)
          .sort((a, b) => grid.distance(a.tile, cap.tile) - grid.distance(b.tile, cap.tile))
          .slice(0, op.count);
        const garrison = (plane: typeof cap.plane, tile: number) => createArmy(state, p.id, plane, tile, [createUnit(state, resolveUnit(p.race, 'tier1'), p.id).id]);
        for (const c of free) {
          const g = armyAt(state, c.plane, c.tile);
          if (g && g.owner === NEUTRAL) {
            for (const id of g.units) delete state.units[id];
            delete state.armies[g.id];
          }
          transferCity(state, c, p.id);
          c.race = p.race;
          garrison(c.plane, c.tile);
        }
        // Too few independent towns nearby: found new ones on good ground.
        let short = op.count - free.length;
        const spots = grid.within(cap.tile, 9).filter((t) => grid.distance(t, cap.tile) >= 4).sort((a, b) => grid.distance(a, cap.tile) - grid.distance(b, cap.tile));
        for (const t of spots) {
          if (short <= 0) break;
          if (settleProblem(state, cap.plane, t) || armyAt(state, cap.plane, t)) continue;
          createCity(state, { owner: p.id, race: p.race, plane: cap.plane, tile: t, pop: 2.5, buildings: ['palisade'] });
          garrison(cap.plane, t);
          short--;
        }
        break;
      }
      case 'army': {
        if (!p || !cap) break;
        const ids = op.units.map((u) => createUnit(state, resolveUnit(p.race, u), p.id).id);
        const here = armyAt(state, cap.plane, cap.tile);
        // Spill over into a second stack beside the capital when the garrison is full.
        if (here && here.owner === p.id && here.units.length + ids.length <= 8) here.units.push(...ids);
        else {
          const spot = grid.neighbors(cap.tile).find((t) => !armyAt(state, cap.plane, t) && unitDef(state.units[ids[0]].def) && state.planes[cap.plane].site[t] < 0) ?? cap.tile;
          createArmy(state, p.id, cap.plane, spot, ids);
        }
        break;
      }
      case 'gold':
        if (p) p.gold += op.amount;
        break;
      case 'buildings':
        if (!p) break;
        for (const c of citiesOf(state, p.id)) {
          if (op.capitalOnly && !c.isCapital) continue;
          for (const b of op.add) if (BUILDINGS[b] && !c.buildings.includes(b)) {
            const repl = BUILDINGS[b].replaces;
            if (repl) c.buildings = c.buildings.filter((x) => x !== repl);
            c.buildings.push(b);
          }
        }
        break;
      case 'spells':
        if (p) for (const s of op.spells) if (!p.knownSpells.includes(s)) p.knownSpells.push(s);
        break;
      case 'peace': {
        const k = op.a < op.b ? `${op.a}|${op.b}` : `${op.b}|${op.a}`;
        const r = state.diplomacy[k];
        if (r) Object.assign(r, { stance: 'peace', met: true, since: 0, truceUntil: 0 });
        break;
      }
    }
  }
}

export function startCampaignState(state: GameState, c: Omit<CampaignState, 'done' | 'startCities' | 'startCapitals'>): void {
  const startCities: Record<number, number[]> = {};
  const startCapitals: Record<number, number | null> = {};
  for (const p of state.players) {
    startCities[p.id] = citiesOf(state, p.id).map((x) => x.id);
    startCapitals[p.id] = p.capitalId;
  }
  state.campaign = { ...c, done: c.objectives.map(() => false), startCities, startCapitals };
}

/** The capital a 'capital' objective means: the rival's capital when the chapter began. */
function capitalTarget(state: GameState, player: number): number | undefined {
  const cs = state.campaign!;
  const known = cs.startCapitals?.[player];
  if (known != null) return known;
  const cap = cs.startCities[player]?.map((id) => state.cities[id]).find((c) => c?.isCapital || c?.id === cs.startCities[player][0]);
  return cap?.id ?? cs.startCities[player]?.[0];
}

/** The towns a chapter's orders name, by id (a capital to take, towns of which to take some). */
export function objectiveTowns(state: GameState): number[] {
  const cs = state.campaign;
  if (!cs) return [];
  return cs.objectives.flatMap((o) => {
    if (o.kind === 'capital') { const id = capitalTarget(state, o.player); return id != null ? [id] : []; }
    if (o.kind === 'take') return cs.startCities[o.player] ?? [];
    return [];
  });
}

function met(state: GameState, human: number, o: Objective): boolean {
  switch (o.kind) {
    case 'eliminate':
      return !state.players[o.player]?.alive;
    case 'capital': {
      const id = capitalTarget(state, o.player);
      const target = id != null ? state.cities[id] : undefined;
      return !target || target.owner === human;
    }
    case 'cities':
      return citiesOf(state, human).length >= o.count;
    case 'take':
      return (state.campaign!.startCities[o.player] ?? []).filter((id) => state.cities[id]?.owner === human).length >= o.count;
    case 'survive':
      return state.turn >= o.turn && state.players[human].alive;
  }
}

/**
 * Tick off objectives; the chapter is won when all are met, lost if the
 * deadline passes first or the human loses their capital in a 'survive' chapter.
 */
export function checkObjectives(state: GameState, human: number): void {
  const cs = state.campaign;
  if (!cs || state.winner != null) return;
  cs.objectives.forEach((o, i) => {
    if (cs.done[i]) return;
    if (met(state, human, o)) {
      cs.done[i] = true;
      pushEvent(state, { to: human, kind: 'victory', text: `Objective achieved: ${o.text}` });
    }
  });
  if (cs.done.every(Boolean)) {
    state.winner = human;
    state.victory = 'chapter';
    pushEvent(state, { to: -1, kind: 'victory', text: 'The chapter is won.' });
    return;
  }
  const human0 = state.players[human];
  const lostCapital = cs.objectives.some((o) => o.kind === 'survive') && human0.capitalId == null;
  if ((cs.deadline != null && state.turn > cs.deadline) || lostCapital) {
    // Someone else carries the day.
    const rival = state.players.find((p) => p.alive && p.id !== human);
    state.winner = rival ? rival.id : -1;
    state.victory = 'chapter';
    pushEvent(state, { to: -1, kind: 'victory', text: lostCapital ? 'Your capital has fallen. The chapter is lost.' : 'Time has run out. The chapter is lost.' });
  }
}

// ───────────────────────── the retinue ─────────────────────────

/** A veteran who follows the hero from chapter to chapter, as in Warlords Battlecry. */
export interface Veteran {
  def: string;
  xp: number;
}

/** How many veterans a hero can bring into the next chapter. */
export function campaignRetinueCap(h: HeroData): number {
  const cha = heroStats(h).attrs.cha;
  return Math.min(4, 1 + Math.floor(h.level / 4) + (cha >= 14 ? 1 : 0) + (h.skills.leadership ? 1 : 0));
}

/** At a chapter's end: the most seasoned soldiers marching with the Luminary (ships, settlers and companions stay behind). */
export function retinueOf(state: GameState, pid: number): Veteran[] {
  const p = state.players[pid];
  const asc = p?.ascendantId != null ? state.units[p.ascendantId] : undefined;
  if (!asc?.hero) return [];
  const army = Object.values(state.armies).find((a) => a.units.includes(asc.id));
  if (!army) return [];
  return army.units
    .map((id) => state.units[id])
    .filter((u) => u && !u.hero && !unitDef(u.def).abilities.includes('settler') && !unitDef(u.def).abilities.includes('naval') && unitDef(u.def).race !== 'navy')
    .sort((a, b) => b.xp - a.xp)
    .slice(0, campaignRetinueCap(asc.hero))
    .map((u) => ({ def: u.def, xp: u.xp }));
}
