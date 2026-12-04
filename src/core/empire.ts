/**
 * Empire mode, after Warlords Battlecry III: a continent of provinces to
 * conquer one battle at a time. Your hero leads a retinue of up to eight
 * units from province to province; each invasion is fought out on the
 * tactical battlefield. Provinces pay gold every season and more with mines
 * and resources; build forts, barracks, war colleges and markets, recruit
 * troops, garrison the frontier and buy relics for your hero. Rival empires
 * expand and strike back.
 */
import type { RaceId } from './data/races';
import { RACES, RACE_IDS } from './data/races';
import type { TerrainId } from './data/terrain';
import { raceUnits, unitDef, type UnitDef } from './data/units';
import { ITEMS, itemValue } from './data/items';
import { makeRng, pick, rand, randInt, shuffle, type RngState } from './rng';
import { EPLANES, LAKE_DEPTH, MAP_H, MAP_W, PLANE_SIZE, cellAt, drainage, fbm, geography, mainlandU, nearGreatRiver, provinceRegions, ranges, regionOutlines, riversOf, terrainAt, type EPlane } from './empireMap';
import { provinceLore, type LoreInput } from './data/provinceLore';
import type { HeroData } from './heroes';
import { aiDevelopHero, autoEquip, gainHeroXp, heroStats, rollArtifact, rollItem } from './heroes';
import { rivalHero } from './heroGen';
import { HERO_MODES, heroComesHome, heroMode } from './heroModes';
import type { Unit } from './types';
import { factionHas, unitCostFor } from './data/factions';
import type { ScenarioLink } from './empireScenario';
import { nationColors } from './colors';

export type Resource = 'coal' | 'iron' | 'aether' | 'horses' | 'lore' | 'silver';
export const RESOURCES: Record<Resource, { name: string; desc: string }> = {
  coal: { name: 'Coal', desc: '+3 gold a season, and buildings here cost a quarter less.' },
  iron: { name: 'Iron', desc: 'Troops recruited anywhere cost 10% less (each iron province, up to 30%).' },
  aether: { name: 'Aetherium', desc: '+4 aether a season.' },
  horses: { name: 'Horses', desc: 'Cavalry recruited anywhere cost a quarter less.' },
  lore: { name: 'Libraries', desc: 'Your hero gains 4 experience a season.' },
  silver: { name: 'Silver', desc: '+6 gold a season.' },
};

export type ProvBuilding = 'fort' | 'bastion' | 'barracks' | 'war_college' | 'market' | 'mine' | 'railway';
export const PROV_BUILDINGS: Record<ProvBuilding, { name: string; cost: number; desc: string; requires?: ProvBuilding }> = {
  fort: { name: 'Earthworks', cost: 60, desc: 'Defenders fight behind earthworks.' },
  bastion: { name: 'Bastion', cost: 160, desc: 'Stone walls, a gate and gun towers.', requires: 'fort' },
  barracks: { name: 'Barracks', cost: 80, desc: 'Recruit first- and second-rank troops here.' },
  war_college: { name: 'War College', cost: 200, desc: 'Recruit third- and fourth-rank troops here.', requires: 'barracks' },
  market: { name: 'Exchange', cost: 100, desc: 'Sells relics for heroes; +3 gold a season.' },
  mine: { name: 'Mine', cost: 90, desc: '+4 gold a season.' },
  railway: { name: 'Railway Depot', cost: 120, desc: 'Your retinue may move from here to any of your provinces in one season.' },
};

/** Places of note on the map, after the Warlords Battlecry campaign map. */
export type ProvSite = 'ruins' | 'shrine' | 'company' | 'academy';
export const PROV_SITES: Record<ProvSite, { name: string; desc: string; names: string[] }> = {
  ruins: {
    name: 'Ruins',
    desc: 'Guarded by whatever lairs there. Its hoard holds a relic, and in the deepest ruins perhaps an artifact.',
    names: ['the Drowned Abbey', 'the Barrow of Kings', 'the Lost Observatory', 'the Sunken Chapel', 'the Catacombs', 'the Temple of the Worm', 'the Roman Mithraeum', 'the Black Priory', 'the Sealed Mine', 'the Hanging Library'],
  },
  shrine: {
    name: 'Shrine',
    desc: 'Taking it grants your hero an attribute point; while you hold it, your hero gains 4 experience a season.',
    names: ['the Holy Well', 'the Stone Circle', 'the Hermit’s Cell', 'the Pilgrims’ Cross', 'the Oracle’s Grotto'],
  },
  company: {
    name: 'Free Company',
    desc: 'Mercenaries for hire: troops of other nations, recruited here without barracks at a third over the price.',
    names: ['the Free Company', 'the Condottieri', 'the Foreign Legion Depot', 'the Soldiers’ Tavern'],
  },
  academy: {
    name: 'Academy',
    desc: 'Taking it grants your hero a skill point; while you hold it, every soldier of the retinue gains 3 experience a season.',
    names: ['the Staff College', 'the Fencing Academy', 'the Royal Institution', 'the Military Lyceum'],
  },
};

export interface Province {
  id: number;
  /** The world it lies in: the Surface, the Hollow Earth or the Aether. */
  plane: EPlane;
  name: string;
  x: number;
  y: number;
  poly: [number, number][];
  neighbors: number[];
  terrain: TerrainId;
  owner: number;
  capital: boolean;
  income: number;
  resource: Resource | null;
  buildings: ProvBuilding[];
  garrison: { def: string; hp: number }[];
  /** How fierce the independents here are (1–4). */
  level: number;
  site?: ProvSite;
  siteName?: string;
  /** The ruins are plundered, or the shrine's or academy's gift already claimed. */
  siteDone?: boolean;
  /** Mercenaries a Free Company offers. */
  mercs?: string[];
  /** A gazetteer description. */
  desc: string;
  /** The lie of its land (for the scenario map fought over it). */
  geo?: { coastal: boolean; island: boolean; lake: boolean; river: boolean; range: boolean };
  /** Seasons of unrest: restless at 1, ready to rise at 2. */
  unrest?: number;
  /** The season it last changed hands, and who held it before. */
  taken?: number;
  from?: number;
}

/** The ruler of a rival empire, leading its armies in person. */
export interface RivalHero {
  data: HeroData;
  hp: number;
  /** Province where the hero stands. */
  at: number;
  /** When carried from the field: the season the hero returns (0 while in the field). */
  back: number;
}

/** A patron's commission: take a province by a deadline for a reward. */
export interface Commission {
  prov: number;
  by: number;
  gold: number;
  item: string;
  patron: string;
}

export interface EmpirePower {
  id: number;
  name: string;
  race: RaceId;
  color: number;
  isAI: boolean;
  gold: number;
  aether: number;
  alive: boolean;
  capital: number;
  hero?: RivalHero;
}

export interface RetinueUnit {
  id: number;
  def: string;
  hp: number;
  xp: number;
  hero?: HeroData;
}

export interface EmpireState {
  version: 5;
  /** The continent's name, for the cartouche. */
  worldName?: string;
  /** Packet-boat lanes between provinces across the water (or the aether, or the rock). */
  lanes: [number, number][];
  /** Rifts between the worlds: each joins provinces on two planes. */
  rifts: [number, number][];
  seed: number;
  rng: RngState;
  turn: number;
  width: number;
  height: number;
  provinces: Province[];
  powers: EmpirePower[];
  human: number;
  retinue: RetinueUnit[];
  /** Province where the retinue stands. */
  at: number;
  /** The retinue has invaded or marched this season. */
  acted: boolean;
  vault: string[];
  /** Market province → relics for sale. */
  shop: Record<number, string[]>;
  log: { turn: number; text: string }[];
  nextId: number;
  winner: number | null;
  /** An enemy army is attacking the province your retinue holds: fight it before the season ends. */
  threat: { from: number; power: number; units: { def: string; hp: number }[]; hero?: boolean } | null;
  commission?: Commission | null;
  /** A scenario being fought out on its own map (see empireScenario). */
  battle?: ScenarioLink | null;
  /** What the rival empires did this season, for the replay on the map. */
  events?: SeasonEvent[];
  /** Provinces held by each power, season by season (the ledger's chart). */
  history?: { turn: number; provinces: number[] }[];
  /** War and peace between the powers (absent in empires from before diplomacy: all at war). */
  relations?: Record<string, Relation>;
  /** The season's other news: wars declared, peace made, unrest and risings. */
  news?: NewsItem[];
  /** Rivals suing you for peace, to be answered at the start of your season. */
  offers?: PeaceOffer[];
  /** The chronicle: who held what when it began, and every change of hands since. */
  start?: { turn: number; owners: number[] };
  changes?: [turn: number, prov: number, owner: number, prev: number][];
  /** An Ironman hero has fallen, and the Empire with them. */
  heroFell?: { name: string; turn: number; where: string } | null;
  /** The worlds this hero's empire conquered before this one, in order. */
  conquered?: string[];
  /** How hard the rivals of this world are (0 for the first; more for each world after). */
  hardship?: number;
}

export interface Relation {
  war: boolean;
  /** The season war was declared or peace made. */
  since: number;
  /** No war may be declared before this season. */
  truce?: number;
}

export interface NewsItem {
  kind: 'war' | 'peace' | 'unrest' | 'revolt';
  /** War: the power declaring it; peace: one side; unrest and revolt: the holder. */
  a: number;
  /** War and peace: the other side; revolt: who the province goes to. */
  b: number;
  prov?: number;
}

/** A rival sues for peace: it pays `tribute` (or, if negative, asks it of you). */
export interface PeaceOffer {
  from: number;
  tribute: number;
}

/** Seasons of truce after a peace. */
export const TRUCE = 8;
/** No rival declares war on you before this season (the first two years). */
export const GRACE = 9;

const relKey = (a: number, b: number) => (a < b ? `${a}:${b}` : `${b}:${a}`);

/** War or peace between two powers. The independents are fair game to all. */
export function relationOf(state: EmpireState, a: number, b: number): Relation {
  if (a < 0 || b < 0 || a === b || !state.relations) return { war: a !== b, since: 0 };
  return state.relations[relKey(a, b)] ?? { war: false, since: 0 };
}

export function atWar(state: EmpireState, a: number, b: number): boolean {
  return relationOf(state, a, b).war;
}

/** Can `a` declare war on `b` now (not already at war, and no truce)? */
export function canDeclareWar(state: EmpireState, a: number, b: number): boolean {
  if (a < 0 || b < 0 || a === b || !state.powers[b]?.alive) return false;
  const r = relationOf(state, a, b);
  return !r.war && !(r.truce && r.truce > state.turn);
}

export function declareWar(state: EmpireState, a: number, b: number): void {
  if (!canDeclareWar(state, a, b)) return;
  (state.relations ??= {})[relKey(a, b)] = { war: true, since: state.turn };
  (state.news ??= []).push({ kind: 'war', a, b });
  note(state, a === state.human ? `You declare war on ${state.powers[b].name}.` : `${state.powers[a].name} declares war on ${b === state.human ? 'you' : state.powers[b].name}.`);
}

export function makePeace(state: EmpireState, a: number, b: number): void {
  if (!atWar(state, a, b) || a < 0 || b < 0) return;
  (state.relations ??= {})[relKey(a, b)] = { war: false, since: state.turn, truce: state.turn + TRUCE };
  (state.news ??= []).push({ kind: 'peace', a, b });
  note(state, `${state.powers[a].name} and ${b === state.human ? 'you' : state.powers[b].name} make peace, with a truce until ${seasonName(state.turn + TRUCE)}.`);
}

/** The lands beyond the known world, for the cartouche of a new one (the phantom isles of the old charts). */
export const NEW_WORLDS = [
  'Lemuria', 'Hyperborea', 'Thule', 'Mu', 'Avalonia', 'Antillia', 'Ys', 'Lyonesse', 'Hy-Brasil', 'Vinland', 'Zealandia', 'Terra Australis',
  'Frisland', 'Estotiland', 'Sannikov Land', 'Crocker Land', 'Mayda', 'Cockaigne', 'Buss Land', 'Saxemberg', 'Atlantis', 'Bermeja',
];

/** A name for the world drawn from `seed`, other than any of `taken`. */
export function newWorldName(seed: number, taken: string[] = []): string {
  const free = NEW_WORLDS.filter((n) => !taken.includes(n));
  const list = free.length ? free : NEW_WORLDS;
  return list[Math.abs(Math.floor(seed)) % list.length];
}

export interface VoyageOptions {
  seed: number;
  name: string;
  rivals: { race: RaceId; name: string; color: number }[];
  world?: EmpireWorld;
}

/**
 * Sail on from a conquered world to a new one: the hero, the veterans of the
 * retinue, the relics of the strongroom and part of the treasury go with
 * them; the new world's rivals are a step harder than the last.
 */
export function nextWorld(prev: EmpireState, o: VoyageOptions): EmpireState {
  const me = prev.powers[prev.human];
  const hu = prev.retinue.find((u) => u.hero)!;
  const hero = structuredClone(hu.hero!);
  const es = createEmpire({
    seed: o.seed, world: o.world ?? buildWorld(o.seed, o.name), gameSeed: o.seed, race: me.race, name: hero.name, color: me.color, hero,
    rivals: o.rivals, hardship: (prev.hardship ?? 0) + 1,
  });
  es.conquered = [...(prev.conquered ?? []), prev.worldName ?? 'the Continent'];
  // The veterans who march with the hero (the rest stay behind, to hold what was won).
  const vets = prev.retinue.filter((u) => !u.hero).sort((a, b) => b.xp - a.xp).slice(0, Math.max(0, retinueCap(es) - 1));
  const hero2 = es.retinue.find((u) => u.hero)!;
  es.retinue = [hero2, ...vets.map((v) => {
    const u: RetinueUnit = { id: es.nextId++, def: v.def, hp: 0, xp: v.xp };
    u.hp = retinueMaxHp(u);
    return u;
  })];
  if (es.retinue.length === 1) for (const t of [1, 1, 1]) {
    const def = tierUnit(me.race, t);
    es.retinue.push({ id: es.nextId++, def, hp: unitDef(def).hp, xp: 0 });
  }
  es.vault = [...prev.vault];
  es.powers[es.human].gold += Math.min(500, Math.floor(me.gold / 2));
  note(es, `${hero.name} makes landfall in ${es.worldName ?? o.name}, with ${es.conquered.join(', ')} behind them.`);
  return es;
}

/** Bring an empire saved before diplomacy and the chronicle up to date: everyone at war, as it was; the chronicle starts now. */
export function migrateEmpire(state: EmpireState): void {
  if (!state.relations) {
    state.relations = {};
    for (const a of state.powers) for (const b of state.powers) if (a.id < b.id) state.relations[relKey(a.id, b.id)] = { war: true, since: state.turn };
  }
  state.start ??= { turn: state.turn, owners: state.provinces.map((p) => p.owner) };
  state.changes ??= [];
}

/** Accept a peace offer (or make peace on the terms a rival names): the tribute changes hands. */
export function acceptPeace(state: EmpireState, offer: PeaceOffer): Result {
  const you = state.powers[state.human];
  const them = state.powers[offer.from];
  if (!atWar(state, state.human, offer.from)) return fail('You are not at war');
  if (offer.tribute < 0 && you.gold < -offer.tribute) return fail(`Needs ${-offer.tribute} gold`);
  const pay = offer.tribute > 0 ? Math.min(them.gold, offer.tribute) : offer.tribute;
  them.gold -= pay;
  you.gold += pay;
  makePeace(state, offer.from, state.human);
  // An attack on your hero by that power is called off.
  const t = state.threat;
  if (t && t.power === offer.from) {
    const back = state.provinces[t.from];
    if (back.owner === t.power) back.garrison.push(...t.units.slice(0, RETINUE_MAX - back.garrison.length));
    state.threat = null;
  }
  return { ok: true };
}

/** The Empire's hero, in the retinue. */
export function empireHero(state: EmpireState): RetinueUnit | undefined {
  return state.retinue.find((u) => u.hero);
}

/**
 * After one of your battles, the hero's stakes (Tinman, Bronzeman, Ironman)
 * decide what they keep. `before`: the hero as they marched out. A battle won
 * pays the mode's extra experience; a battle lost costs a Tinman what they
 * gained, a Bronzeman (or Ironman) that and their progress in the level. An
 * Ironman who falls is lost, and the Empire with them.
 */
export function heroAfterBattle(state: EmpireState, before: HeroData, won: boolean, fell: boolean, where: string): void {
  const hu = empireHero(state);
  if (!hu?.hero) return;
  const mode = heroMode(before);
  const home = heroComesHome(before, hu.hero, won, fell, false);
  if (!home) return heroLost(state, where);
  if (mode !== 'normal') {
    const gained = home.xp - hu.hero.xp;
    if (won && gained > 0) note(state, `${HERO_MODES[mode].name}: ${home.name} gains ${gained} more experience for the victory.`);
    else if (!won) note(state, `${HERO_MODES[mode].name}: ${home.name} comes home as they set out${mode === 'tin' ? '' : ', back at the start of their level'}.`);
  }
  hu.hero = home;
  hu.hp = Math.max(1, Math.min(hu.hp, retinueMaxHp(hu)));
}

/** An Ironman hero has fallen for good: the Empire falls with them. */
export function heroLost(state: EmpireState, where: string): void {
  const name = empireHero(state)?.hero?.name ?? 'Your hero';
  state.heroFell = { name, turn: state.turn, where };
  state.winner = NEUTRAL_POWER;
  note(state, `${name} has fallen (${where}), never to rise again. With them falls the Empire.`);
}

/** A province changes hands: noted in the chronicle, and fresh to unrest. */
export function setOwner(state: EmpireState, p: Province, owner: number): void {
  const prev = p.owner;
  if (prev === owner) return;
  p.owner = owner;
  p.taken = state.turn;
  p.from = prev;
  p.unrest = 0;
  const ch = (state.changes ??= []);
  ch.push([state.turn, p.id, owner, prev]);
  if (ch.length > 4000) ch.splice(0, ch.length - 4000);
}

/** Who held what at the end of season `turn` (from the chronicle). */
export function ownersAt(state: EmpireState, turn: number): number[] {
  const owners = state.start ? [...state.start.owners] : state.provinces.map((p) => p.owner);
  if (!state.start) return owners;
  for (const [t, prov, owner] of state.changes ?? []) if (t <= turn) owners[prov] = owner;
  return owners;
}

/** Provinces `winner` took from `loser` in the last `seasons` seasons. */
function gainsAgainst(state: EmpireState, winner: number, loser: number, seasons: number): number {
  let n = 0;
  for (const [t, , owner, prev] of state.changes ?? []) if (t > state.turn - seasons && owner === winner && prev === loser) n++;
  return n;
}

/** A power's might: its garrisons, its ruler, and (for you) the retinue. */
export function powerStrength(state: EmpireState, pid: number): number {
  let s = 0;
  for (const p of state.provinces) if (p.owner === pid) s += forceStrength(p.garrison);
  if (pid === state.human) s += forceStrength(state.retinue);
  const rh = activeHero(state, pid);
  if (rh) s += forceStrength([{ def: 'ascendant', hp: rh.hp }]) * (1 + rh.data.level * 0.12);
  return s;
}

/** Would rival `ai` make peace with `other` now, and for what? null if it would not. */
export function peaceTerms(state: EmpireState, ai: number, other: number): PeaceOffer | null {
  if (!atWar(state, ai, other) || ai < 0 || other < 0) return null;
  const age = state.turn - relationOf(state, ai, other).since;
  const won = gainsAgainst(state, ai, other, 6);
  const lost = gainsAgainst(state, other, ai, 6);
  const ratio = powerStrength(state, ai) / Math.max(1, powerStrength(state, other));
  // Losing, or outmatched: it pays to stop.
  if (lost > won && (lost >= 2 || ratio < 0.8)) return { from: ai, tribute: 30 + 20 * (lost - won) };
  if (age < 4) return null;
  // Winning handsomely: it will stop only for a price.
  if (won - lost >= 2 || ratio > 1.6) return { from: ai, tribute: -(40 + 25 * Math.max(1, won - lost)) };
  // A stalemate grows old.
  if (age >= 10 || ratio < 1) return { from: ai, tribute: 0 };
  return null;
}

/** A rival's foreign policy for the season: sue for peace where a war goes badly, declare it where a neighbour looks weak. */
function aiDiplomacy(state: EmpireState, pid: number, mine: Province[]) {
  const wars = () => state.powers.filter((o) => o.alive && o.id !== pid && atWar(state, pid, o.id));
  for (const o of wars()) {
    const terms = peaceTerms(state, pid, o.id);
    // Only a losing side, or a long war, starts the talks.
    if (!terms || terms.tribute < 0 || rand(state.rng) > 0.5) continue;
    if (o.id === state.human) {
      const offers = (state.offers ??= []);
      if (!offers.some((x) => x.from === pid)) offers.push(terms);
      continue;
    }
    // The other side accepts unless it is winning (and then perhaps for the tribute).
    const theirs = peaceTerms(state, o.id, pid);
    if (theirs && theirs.tribute >= 0) {
      makePeace(state, pid, o.id);
      if (terms.tribute > 0) {
        const pay = Math.min(state.powers[pid].gold, terms.tribute);
        state.powers[pid].gold -= pay;
        state.powers[o.id].gold += pay;
      }
    }
  }
  // War: a weaker neighbour, when not already fighting on two fronts.
  const now = wars().length;
  if (now >= 2) return;
  const next = new Set<number>();
  for (const p of mine) for (const n of p.neighbors) {
    const o = state.provinces[n].owner;
    if (o >= 0 && o !== pid && canDeclareWar(state, pid, o) && !(o === state.human && state.turn < GRACE)) next.add(o);
  }
  const mineS = powerStrength(state, pid);
  for (const o of next) {
    const ratio = mineS / Math.max(1, powerStrength(state, o));
    const chance = (ratio > 1.4 ? 0.3 : ratio > 1.05 ? 0.12 : 0.03) * (now ? 0.4 : 1);
    if (rand(state.rng) < chance) {
      declareWar(state, pid, o);
      return;
    }
  }
}

/**
 * Unrest and risings, once a season for every power: an empty, freshly conquered province in a
 * sprawling empire grows restless, and if it stays so it rises, back to its old nation (if that
 * nation is next door) or free. Your hero's presence keeps the peace where it stands.
 */
export function worldSeason(state: EmpireState): void {
  for (const pw of state.powers) {
    if (!pw.alive) continue;
    const mine = provincesOf(state, pw.id);
    // Hops from the capital through the empire's own lands.
    const hops = new Map<number, number>([[pw.capital, 0]]);
    const queue = [pw.capital];
    for (let i = 0; i < queue.length; i++) for (const n of state.provinces[queue[i]].neighbors) {
      if (state.provinces[n].owner !== pw.id || hops.has(n)) continue;
      hops.set(n, hops.get(queue[i])! + 1);
      queue.push(n);
    }
    for (const p of mine) {
      if (p.capital || (pw.id === state.human && state.at === p.id)) {
        p.unrest = 0;
        continue;
      }
      const g = p.garrison.length;
      let press = g === 0 ? 1 : g === 1 ? 0 : -1;
      const age = p.taken != null ? state.turn - p.taken : 99;
      if (age < 8 && p.from != null && p.from >= 0) press += 1;
      else if (age < 4) press += 0.5;
      if (mine.length > 24) press += 0.5;
      if (mine.length > 40) press += 0.5;
      if ((hops.get(p.id) ?? 99) > 5) press += 0.5;
      if (p.buildings.includes('fort') || p.buildings.includes('bastion')) press -= 0.5;
      if (press >= 2) {
        p.unrest = (p.unrest ?? 0) + 1;
        if (p.unrest === 1 && pw.id === state.human) {
          (state.news ??= []).push({ kind: 'unrest', a: pw.id, b: pw.id, prov: p.id });
          note(state, `${p.name} is restless: garrison it, or it will rise.`);
        }
      } else p.unrest = Math.max(0, (p.unrest ?? 0) - (press <= 0 ? 2 : 1));
      if ((p.unrest ?? 0) >= 2 && rand(state.rng) < 0.6) revolt(state, p);
    }
    checkPower(state, pw.id);
  }
  checkWinner(state);
}

function revolt(state: EmpireState, p: Province) {
  const was = p.owner;
  const old = p.from;
  const back = old != null && old >= 0 && old !== was && state.powers[old]?.alive && p.neighbors.some((n) => state.provinces[n].owner === old) ? old : NEUTRAL_POWER;
  evictHero(state, p);
  setOwner(state, p, back);
  if (back >= 0) {
    const race = state.powers[back].race;
    p.garrison = [tierUnit(race, 1), tierUnit(race, 1)].map((def) => ({ def, hp: unitDef(def).hp }));
  } else {
    p.level = Math.max(p.level, 2);
    p.garrison = neutralGarrison(state.rng, p.level, p.plane);
  }
  (state.news ??= []).push({ kind: 'revolt', a: was, b: back, prov: p.id });
  const whose = was === state.human ? 'your rule' : state.powers[was].name;
  note(state, `${p.name} rises against ${whose}${back >= 0 ? ` and returns to ${back === state.human ? 'you' : state.powers[back].name}` : ' and declares itself free'}.`);
  if (state.at === p.id && was === state.human) state.at = provincesOf(state, state.human)[0]?.id ?? state.at;
}

/** One rival campaign of the season: an attack from one province on another. */
export interface SeasonEvent {
  power: number;
  from: number;
  to: number;
  /** Who held `to` before. */
  prev: number;
  won: boolean;
}

/** Note down who holds how much this season (once a season). */
export function recordHistory(state: EmpireState): void {
  const h = (state.history ??= []);
  const provinces = state.powers.map((pw) => state.provinces.filter((p) => p.owner === pw.id).length);
  if (h.length && h[h.length - 1].turn === state.turn) h[h.length - 1].provinces = provinces;
  else h.push({ turn: state.turn, provinces });
  if (h.length > 400) h.splice(0, h.length - 400);
}

/** A unit as it goes into an Empire battle. */
export interface EFighter {
  def: string;
  hp: number;
  hero?: HeroData;
}

/** Most units in a garrison. */
export const RETINUE_MAX = 8;
/** Most units in the retinue, however great the hero. */
export const RETINUE_CAP = 10;

/** How many the hero can lead (hero included): grows with level, Charisma and leadership. */
export function retinueCap(state: EmpireState): number {
  const h = state.retinue.find((u) => u.hero)?.hero;
  if (!h) return 4;
  const cha = heroStats(h).attrs.cha;
  let n = 4 + Math.floor(h.level / 3) + Math.max(0, Math.floor((cha - 10) / 2));
  if (h.skills.leadership) n++;
  if (h.skills.field_marshal) n++;
  return Math.min(RETINUE_CAP, n);
}
export const NEUTRAL_POWER = -1;
export { MAP_W, MAP_H };

const NAME_HEADS = ['Ash', 'Black', 'Cold', 'Dun', 'Fell', 'Grim', 'Har', 'Iron', 'Kes', 'Lan', 'Mor', 'Neth', 'Old', 'Pell', 'Raven', 'Salt', 'Thorn', 'Um', 'Vex', 'Wych', 'Yar', 'Brack', 'Crow', 'Gal', 'Hollin', 'March', 'Stan', 'Wolver'];
const NAME_TAILS = ['moor', 'fen', 'harbour', 'cairn', 'vale', 'grund', 'mere', 'well', 'march', 'heath', 'berg', 'wick', 'cote', 'wold', 'gate', 'scar', 'dale', 'by', 'hurst', 'field', 'stead', 'holm', 'ton', 'ford'];

const DEEP_NAMES = ['Shamballa Deep', 'the Vril Halls', 'Glowmere', 'the Fungal Reach', 'Emberhollow', 'the Crystal Vaults', 'the Saurian Fens', 'the Black Warrens', 'Magmagate', 'the Echoing Deep', 'Lumen Hall', 'the Drowned Chapel', 'Symmes’ Hole', 'the Smoky Steppe', 'Gloamdelve', 'the Spore Gardens', 'Cindergrot', 'the Long Gallery', 'Mammoth Halls', 'the Pale Orchard'];
const DEEP_HEADS = ['Deep', 'Ember', 'Glow', 'Shade', 'Vril', 'Gloam', 'Cinder', 'Hollow', 'Mould', 'Lumen', 'Murk', 'Stone', 'Spore', 'Drip'];
const DEEP_TAILS = ['hold', 'delve', 'warren', 'hall', 'vault', 'pit', 'grot', 'reach', 'deep', 'chasm', 'gallery', 'well'];
const SKY_NAMES = ['Skyhold', 'the Floating Garden', 'Cirrus Reach', 'Starfall', 'the Glass Isles', 'Nimbus', 'Zephyr Rock', 'the Lantern Isles', 'Halcyon', 'the Empyrean Spire', 'Moonharbour', 'the Drift', 'Aerie', 'the Cometfall', 'Laputa', 'the Silent Isle'];
const SKY_HEADS = ['Star', 'Sky', 'Cloud', 'Glass', 'Cirrus', 'Aether', 'Moon', 'Comet', 'Halo', 'Nimbus', 'Zenith', 'Gale', 'Nova'];
const SKY_TAILS = ['spire', 'isle', 'reach', 'drift', 'haven', 'rock', 'crown', 'mere', 'fall', 'hold', 'shoal'];

/** Province names for a world: the gazetteer's own first, then names of the country; unique across worlds. */
function provinceNames(rng: RngState, n: number, plane: EPlane, used: Set<string>): string[] {
  const [fixed, heads, tails] = plane === 1 ? [DEEP_NAMES, DEEP_HEADS, DEEP_TAILS] : plane === 2 ? [SKY_NAMES, SKY_HEADS, SKY_TAILS] : [REGION_NAMES, NAME_HEADS, NAME_TAILS];
  const out = shuffle(rng, fixed.filter((x) => !used.has(x))).slice(0, n);
  for (const x of out) used.add(x);
  let guard = 0;
  while (out.length < n && guard++ < 5000) {
    const name = pick(rng, heads) + pick(rng, tails);
    if (used.has(name)) continue;
    used.add(name);
    out.push(name);
  }
  return out;
}

/** The provinces reachable from `from`. */
function reach(ps: Province[], from: number): Set<number> {
  const seen = new Set([from]);
  const q = [from];
  while (q.length) for (const n of ps[q.pop()!].neighbors) if (!seen.has(n)) {
    seen.add(n);
    q.push(n);
  }
  return seen;
}

function largestComponent(ps: Province[]): Set<number> {
  let best = new Set<number>();
  const done = new Set<number>();
  for (const p of ps) {
    if (done.has(p.id)) continue;
    const c = reach(ps, p.id);
    for (const id of c) done.add(id);
    if (c.size > best.size) best = c;
  }
  return best;
}

/** Packet-boat lanes joining islands (and any cut-off coast) to the mainland, shortest first. */
function linkIslands(ps: Province[]): [number, number][] {
  const lanes: [number, number][] = [];
  if (!ps.length) return lanes;
  for (let guard = 0; guard < ps.length; guard++) {
    const main = largestComponent(ps);
    if (main.size === ps.length) break;
    let best: [number, number] | null = null;
    let bd = Infinity;
    for (const a of ps) {
      if (main.has(a.id)) continue;
      for (const b of ps) {
        if (!main.has(b.id)) continue;
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < bd) {
          bd = d;
          best = [a.id, b.id];
        }
      }
    }
    if (!best) break;
    ps[best[0]].neighbors.push(best[1]);
    ps[best[1]].neighbors.push(best[0]);
    lanes.push(best);
  }
  return lanes;
}


const REGION_NAMES = [
  'Ashmoor', 'Blackfen', 'Coldharbour', 'Duncairn', 'Eldritch Vale', 'Felsgrund', 'Gallowmere', 'Hollowell', 'Ironmarch', 'Jarrow Heath',
  'Kesselberg', 'Lanterne', 'Mournwick', 'Nethercote', 'Oldmere', 'Pellucid Downs', 'Quarrymoor', 'Ravensgate', 'Saltmarsh', 'Thornwold',
  'Umberlee', 'Vexholm', 'Wyrmscar', 'Yarrowdale', 'Zennor', 'the Grey Marches', 'the Sunken Shires', 'Carrow', 'Brennmark', 'Stilborough',
  'Cairnhold', 'Wraithwood', 'Morrowfield', 'the Pale Reach', 'Cinderby', 'Gloamhurst', 'Highcross', 'Marrowgate', 'Owlsbury', 'Sorrowby',
  'Achterwald', 'Bleakhope', 'Corvid Fell', 'Dunwich Lees', 'Embermoor', 'Foxholt', 'Grimsditch', 'Harrowgate', 'Innisfaile', 'Kilnsey',
  'Lychfield', 'Mirefold', 'Nightingale Down', 'Orpington', 'Pendle', 'Rookhaven', 'Skelderby', 'Tallowmere', 'Ullswold', 'Vesperfield',
  'Wickhamstead', 'Yewbarrow', 'the Fenward', 'Saint Odo',
];

export interface EmpireOptions {
  seed: number;
  race: RaceId;
  name: string;
  color: number;
  hero: HeroData;
  rivals: { race: RaceId; name: string; color: number }[];
  provinces?: number;
  /** The world to play in (the fixed one); made from `seed` if absent. */
  world?: EmpireWorld;
  /** Seed for this game's dice, garrisons and heroes (defaults to `seed`). */
  gameSeed?: number;
  /** A world after the first: richer rivals, seasoned rulers, stronger capitals (one step per world). */
  hardship?: number;
}

/** How rich a country is: small, crowded provinces where it is high, great empty ones where it is low. */
const FERTILITY: Partial<Record<TerrainId, number>> = {
  grass: 1, plains: 0.85, forest: 0.5, hills: 0.55, swamp: 0.4, desert: 0.22, tundra: 0.2, mountain: 0.22,
  cavern: 0.55, fungal: 0.9, crystal: 0.45, magma: 0.15, starglass: 0.65, aethergrove: 0.9, cloudmoor: 0.5, shardspire: 0.25,
};

/** Base distance between province seats on each plane. */
const PLANE_SPACING: Record<EPlane, number> = { 0: 68, 1: 102, 2: 92 };
const PLANE_RESOURCES: Record<EPlane, Resource[]> = {
  0: ['coal', 'iron', 'aether', 'horses', 'lore', 'silver'],
  1: ['iron', 'coal', 'silver', 'aether', 'aether'],
  2: ['aether', 'aether', 'lore', 'silver'],
};

type LoreGeo = Omit<LoreInput, 'seed' | 'id' | 'terrain' | 'lat' | 'resource' | 'plane'>;

interface PlaneBuild {
  provinces: Province[];
  lanes: [number, number][];
  lore: LoreGeo[];
}

function smooth01(e0: number, e1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** One plane's provinces, with local ids (0…n−1). */
function buildPlane(seed: number, rng: RngState, plane: EPlane, used: Set<string>): PlaneBuild {
  const geo = geography(seed, plane);
  const { w, h } = PLANE_SIZE[plane];
  const near = nearGreatRiver(geo);
  // Seats stand close in rich lowlands and far apart in wild country, and on
  // the Surface farther apart the deeper into the interior.
  const spacing = (x: number, y: number) => {
    const fert = FERTILITY[terrainAt(geo, x, y)] ?? 0.5;
    const region = 0.65 + 0.75 * fbm(x, y, seed + 91 + plane, 2, 1 / 320);
    const interior = plane === 0 ? 1 + 0.8 * smooth01(0.1, 1, mainlandU(seed, x, y)) : 1;
    return (PLANE_SPACING[plane] * region * interior) / Math.sqrt(0.3 + fert * 0.8);
  };
  const pts: [number, number][] = [];
  const rs: number[] = [];
  for (let guard = 0; guard < 25000; guard++) {
    const x = Math.round(24 + rand(rng) * (w - 48));
    const y = Math.round(24 + rand(rng) * (h - 48));
    const c = cellAt(geo, x, y);
    if (geo.land[c] !== 1 || geo.elev[c] < 0.035 || near[c]) continue;
    const r = spacing(x, y);
    if (pts.some(([px, py], i) => (px - x) ** 2 + (py - y) ** 2 < ((r + rs[i]) / 2) ** 2)) continue;
    pts.push([x, y]);
    rs.push(r);
  }
  // Their lands, grown over the country, with borders on rivers and crests.
  const owner = provinceRegions(geo, pts);
  const polys = regionOutlines(geo, owner, pts.length);
  const names = provinceNames(rng, pts.length, plane, used);
  const provinces: Province[] = pts.map((p, i) => ({
    id: i, plane, name: names[i], x: p[0], y: p[1], poly: polys[i], neighbors: [], terrain: 'grass', owner: NEUTRAL_POWER, capital: false,
    income: 4, resource: rand(rng) < 0.35 ? pick(rng, PLANE_RESOURCES[plane]) : null, buildings: [], garrison: [], level: 1, desc: '',
  }));
  // What each province holds: its terrain (by majority), shore, rivers, heights, lakes.
  const { gw, gh, land } = geo;
  const riverAt = new Map<number, string>();
  for (const r of riversOf(geo)) if (r.name) for (const c of r.cells) if (land[c] === 1) riverAt.set(c, r.name);
  const rangeAt = new Int16Array(land.length).fill(-1);
  const rgs = ranges(geo);
  rgs.forEach((rg, k) => rg.cells.forEach((c) => (rangeAt[c] = k)));
  const { lake } = drainage(geo);
  type Info = { coastal: boolean; through: Map<string, number>; border: Map<string, number>; range: Map<number, number>; lake: number; terr: Map<TerrainId, number> };
  const info: Info[] = pts.map(() => ({ coastal: false, through: new Map(), border: new Map(), range: new Map(), lake: 0, terr: new Map() }));
  const bump = <K>(m: Map<K, number>, k: K) => m.set(k, (m.get(k) ?? 0) + 1);
  const contact = new Map<number, number>();
  for (let c = 0; c < land.length; c++) {
    const o = owner[c];
    if (o < 0) continue;
    const f = info[o];
    const ci = c % gw;
    const cj = (c - ci) / gw;
    const nbs = [ci > 0 ? c - 1 : -1, ci < gw - 1 ? c + 1 : -1, cj > 0 ? c - gw : -1, cj < gh - 1 ? c + gw : -1];
    const rn = riverAt.get(c);
    let edge = false;
    for (const nb of nbs) {
      if (nb < 0) continue;
      if (land[nb] === 0) f.coastal = true;
      const ob = owner[nb];
      if (ob >= 0 && ob !== o) {
        if (nb === c + 1 || nb === c + gw) {
          const k = Math.min(o, ob) * 4096 + Math.max(o, ob);
          contact.set(k, (contact.get(k) ?? 0) + 1);
        }
        if (rn) {
          edge = true;
          bump(info[ob].border, rn);
        }
      }
    }
    if (rn) bump(edge ? f.border : f.through, rn);
    if (rangeAt[c] >= 0) bump(f.range, rangeAt[c]);
    if (lake[c] > LAKE_DEPTH) f.lake++;
    if ((ci + cj) % 2 === 0) bump(f.terr, terrainAt(geo, geo.x0 + ci * geo.step, geo.y0 + cj * geo.step));
  }
  const top = <K>(m: Map<K, number>, min: number): K | undefined => {
    let best: K | undefined;
    let bv = min - 1;
    for (const [k, v] of m) if (v > bv) {
      bv = v;
      best = k;
    }
    return best;
  };
  for (const p of provinces) {
    p.terrain = top(info[p.id].terr, 1) ?? terrainAt(geo, p.x, p.y);
    // Rich land pays more; great empty provinces less.
    p.income = Math.round(2 + 6 * (FERTILITY[p.terrain] ?? 0.5) + rand(rng) * 2);
  }
  // Neighbours: where their lands touch, then lanes across the water (or the aether, or the rock).
  for (const [k, v] of contact) if (v >= 2) {
    const a = Math.floor(k / 4096);
    const b = k % 4096;
    provinces[a].neighbors.push(b);
    provinces[b].neighbors.push(a);
  }
  const lanes = linkIslands(provinces);
  const mainland = largestComponent(provinces);
  const lore = provinces.map((p): LoreGeo => {
    const f = info[p.id];
    const rangeK = top(f.range, 12);
    return {
      coastal: f.coastal,
      island: !mainland.has(p.id),
      borderRiver: top(f.border, 5),
      river: top(f.through, 5),
      range: rangeK != null ? rgs[rangeK].name : undefined,
      lake: f.lake >= 40,
    };
  });
  return { provinces, lanes, lore };
}

/**
 * Rifts: tears between the worlds, each joining a province to the one at
 * the same spot in another world (three to the Hollow Earth, three to the
 * Aether, one between those two).
 */
function placeRifts(ps: Province[], rng: RngState): [number, number][] {
  const out: [number, number][] = [];
  const used = new Set<number>();
  const pairs: [EPlane, EPlane, number][] = [[0, 1, 3], [0, 2, 3], [1, 2, 1]];
  for (const [pa, pb, n] of pairs) {
    for (let k = 0; k < n; k++) {
      const A = ps.filter((p) => p.plane === pa && !used.has(p.id));
      const B = ps.filter((p) => p.plane === pb && !used.has(p.id));
      if (!A.length || !B.length) break;
      const placed = ps.filter((p) => p.plane === pa && used.has(p.id));
      let a = A[0];
      let ad = -Infinity;
      for (const c of A) {
        const d = placed.length ? Math.min(...placed.map((o) => Math.hypot(o.x - c.x, o.y - c.y))) : rand(rng);
        if (d > ad) {
          ad = d;
          a = c;
        }
      }
      // The same spot in the other world.
      const sa = PLANE_SIZE[pa];
      const sb = PLANE_SIZE[pb];
      let b = B[0];
      let bd = Infinity;
      for (const c of B) {
        const d = Math.hypot(c.x / sb.w - a.x / sa.w, c.y / sb.h - a.y / sa.h);
        if (d < bd) {
          bd = d;
          b = c;
        }
      }
      used.add(a.id);
      used.add(b.id);
      a.neighbors.push(b.id);
      b.neighbors.push(a.id);
      out.push([a.id, b.id]);
    }
  }
  return out;
}

/** Independents by world and by how far from civilisation they lurk. */
const PLANE_MONSTERS: Record<EPlane, string[][]> = {
  0: [
    [],
    ['mon_highwaymen', 'mon_werewolf', 'mon_spider', 'mon_troglodytes', 'mon_wisp'],
    ['mon_highwaymen', 'mon_spectre', 'mon_salamander', 'mon_nightgaunt', 'mon_werewolf'],
    ['mon_behemoth', 'mon_tyrant', 'mon_formless', 'mon_nightgaunt', 'mon_spectre'],
    ['mon_wyrm', 'mon_starspawn', 'mon_tyrant', 'mon_formless', 'mon_behemoth'],
  ],
  1: [[], ['mon_troglodytes', 'mon_spider'], ['mon_salamander', 'mon_spider', 'mon_troglodytes'], ['mon_tyrant', 'mon_behemoth', 'mon_salamander'], ['mon_wyrm', 'mon_tyrant', 'mon_behemoth']],
  2: [[], ['mon_wisp', 'mon_wisp', 'mon_spectre'], ['mon_nightgaunt', 'mon_wisp', 'mon_spectre'], ['mon_formless', 'mon_nightgaunt', 'mon_spectre'], ['mon_starspawn', 'mon_formless', 'mon_nightgaunt']],
};

/** The fixed world of Empire mode: three worlds of provinces, made once and kept. */
export interface EmpireWorld {
  version: 1;
  seed: number;
  /** What the cartouche calls the continent. */
  name: string;
  /** Provinces as the world holds them (independent, ungarrisoned). */
  provinces: Province[];
  lanes: [number, number][];
  rifts: [number, number][];
  /** Each nation's homeland: the province of its capital. */
  homelands: Partial<Record<RaceId, number>>;
}

/** Every nation's home province, far apart in each world; the sea-going ones on the coast. */
function placeHomelands(seed: number, provinces: Province[], lore: LoreGeo[], riftEnds: Set<number>): Partial<Record<RaceId, number>> {
  const out: Partial<Record<RaceId, number>> = {};
  const unfit = new Set<TerrainId>(['mountain', 'magma', 'shardspire']);
  for (const plane of EPLANES) {
    const races = RACE_IDS.filter((r) => (RACES[r].plane as EPlane) === plane);
    const pool = provinces.filter((p) => p.plane === plane && !unfit.has(p.terrain) && !riftEnds.has(p.id) && p.neighbors.length >= 2);
    if (!pool.length) continue;
    const chosen: Province[] = [];
    // Start from the province farthest west, then always the farthest from those chosen.
    chosen.push([...pool].sort((a, b) => a.x - b.x)[0]);
    while (chosen.length < races.length) {
      let best = pool[0];
      let bd = -1;
      for (const p of pool) {
        if (chosen.includes(p)) continue;
        const d = Math.min(...chosen.map((c) => Math.hypot(c.x - p.x, c.y - p.y)));
        if (d > bd) {
          bd = d;
          best = p;
        }
      }
      chosen.push(best);
    }
    // Each nation takes the home that suits it: the Dragon Throne the far interior where the
    // continent runs on towards the East, Albion an island or the open coast, the seafaring
    // nations the most seaward homes; the rest what is left.
    const seaward = (p: Province) => (lore[p.id]?.coastal ? 1 : 0) + p.neighbors.filter((n) => lore[n]?.coastal).length * 0.2;
    const inland = (p: Province) => (plane === 0 ? mainlandU(seed, p.x, p.y) : 0);
    const want: Partial<Record<RaceId, (p: Province) => number>> = {
      dragon: (p) => inland(p) * 3,
      brine: (p) => seaward(p) * 2 - inland(p),
      albion: (p) => (lore[p.id]?.island ? 3 : 0) + seaward(p) - inland(p) * 2,
      undermere: (p) => seaward(p) * 2,
      republic: (p) => -Math.abs(inland(p)),
    };
    const order = [...races].sort((a, b) => Number(!want[a]) - Number(!want[b]));
    const left = [...chosen];
    for (const r of order) {
      const f = want[r];
      if (f) left.sort((a, b) => f(b) - f(a));
      out[r] = left.shift()!.id;
    }
  }
  return out;
}

/** Sites of note, fixed with the world: ruins far from any homeland, shrines, academies, free companies. */
function placeWorldSites(provinces: Province[], homes: number[], rng: RngState) {
  const homeSet = new Set(homes);
  const near = new Set<number>();
  for (const h of homes) for (const n of provinces[h].neighbors) near.add(n);
  const dist = (p: Province) => Math.min(...homes.filter((h) => provinces[h].plane === p.plane).map((h) => Math.hypot(provinces[h].x - p.x, provinces[h].y - p.y)), 1e9);
  const free = shuffle(rng, provinces.filter((p) => !homeSet.has(p.id) && !near.has(p.id)));
  const farOff = [...free].sort((a, b) => dist(b) - dist(a));
  const few = Math.max(2, Math.round(provinces.length / 28));
  const want: [ProvSite, number][] = [['ruins', Math.max(3, Math.round(provinces.length / 9))], ['shrine', few], ['academy', few], ['company', few]];
  for (const [kind, n] of want) {
    const names = shuffle(rng, [...PROV_SITES[kind].names]);
    const cands = kind === 'ruins' ? farOff.slice(0, Math.ceil(farOff.length * 0.6)) : free;
    let k = 0;
    for (const p of cands) {
      if (k >= n) break;
      if (p.site) continue;
      p.site = kind;
      p.siteName = names[k % names.length];
      k++;
      if (kind === 'company') {
        const pool = RACE_IDS.flatMap((r) => raceUnits(r).filter((u) => u.tier <= 2 && !u.abilities.includes('settler') && u.race !== 'navy' && !u.abilities.includes('naval')));
        p.mercs = shuffle(rng, pool.map((u) => u.id)).slice(0, 3);
      }
    }
  }
}

/** Make the world: provinces in all three worlds, lanes, Rifts, homelands, sites and the gazetteer. */
export function buildWorld(seed: number, name = 'the Continent'): EmpireWorld {
  const rng = makeRng(seed);
  const used = new Set<string>();
  const provinces: Province[] = [];
  const lanes: [number, number][] = [];
  const lore: LoreGeo[] = [];
  for (const plane of EPLANES) {
    const b = buildPlane(seed, rng, plane, used);
    const off = provinces.length;
    for (const p of b.provinces) {
      p.id += off;
      p.neighbors = p.neighbors.map((n) => n + off);
      provinces.push(p);
    }
    for (const [a, c] of b.lanes) lanes.push([a + off, c + off]);
    lore.push(...b.lore);
  }
  const rifts = placeRifts(provinces, rng);
  const riftEnds = new Set(rifts.flat());
  const homelands = placeHomelands(seed, provinces, lore, riftEnds);
  // Homelands carry their nations' own names.
  for (const r of RACE_IDS) {
    const h = homelands[r];
    if (h == null) continue;
    const cap = provinces[h];
    cap.name = RACES[r].cityNames[0];
    cap.income = 10;
    cap.neighbors.map((n) => provinces[n]).filter((p) => p.plane === cap.plane && !Object.values(homelands).includes(p.id)).slice(0, 2)
      .forEach((p, i) => (p.name = RACES[r].cityNames[1 + i] ?? p.name));
  }
  placeWorldSites(provinces, Object.values(homelands) as number[], rng);
  // The gazetteer.
  const riftTo = new Map<number, EPlane>();
  for (const [a, b] of rifts) {
    riftTo.set(a, provinces[b].plane);
    riftTo.set(b, provinces[a].plane);
  }
  for (const p of provinces) {
    p.desc = provinceLore({
      seed, id: p.id, plane: p.plane, terrain: p.terrain, lat: p.y / PLANE_SIZE[p.plane].h, resource: p.resource, site: p.site, siteName: p.siteName,
      rift: riftTo.get(p.id), ...lore[p.id],
    });
    const l = lore[p.id];
    p.geo = { coastal: !!l.coastal, island: !!l.island, lake: !!l.lake, river: !!(l.river || l.borderRiver), range: !!l.range };
  }
  return { version: 1, seed, name, provinces, lanes, rifts, homelands };
}

/** A new game in the world (the fixed one, or one made from the seed): capitals, garrisons and the starting retinue. */
/** Albion red, the Republic blue, the Electorate yellow, in the Empire as everywhere. */
export function settleEmpireColors(powers: EmpirePower[]): void {
  nationColors(powers).forEach((c, i) => (powers[i].color = c));
}

export function createEmpire(o: EmpireOptions): EmpireState {
  const world = o.world ?? buildWorld(o.seed);
  const rng = makeRng(o.gameSeed ?? o.seed);
  const provinces: Province[] = structuredClone(world.provinces);
  const { lanes, rifts } = world;
  const riftEnds = new Set(rifts.flat());

  // Powers: capitals in their homelands.
  const powers: EmpirePower[] = [{ id: 0, name: o.name, race: o.race, color: o.color, isAI: false, gold: 150, aether: 20, alive: true, capital: -1 }];
  const hard = Math.max(0, o.hardship ?? 0);
  o.rivals.forEach((r, i) => powers.push({ id: i + 1, name: r.name, race: r.race, color: r.color, isAI: true, gold: 150 + 150 * hard, aether: 20 + 20 * hard, alive: true, capital: -1 }));
  settleEmpireColors(powers);
  const dist = (a: Province, b: Province) => Math.hypot(a.x - b.x, a.y - b.y);
  const caps: Province[] = [];
  const unfit = new Set<TerrainId>(['mountain', 'magma', 'shardspire']);
  for (const pw of powers) {
    let cap = world.homelands[pw.race] != null ? provinces[world.homelands[pw.race]!] : undefined;
    if (!cap || caps.includes(cap)) {
      // No homeland in this world: the farthest free province in the nation's own world.
      const home = RACES[pw.race].plane as EPlane;
      const cands = provinces.filter((p) => p.plane === home && !caps.includes(p) && !unfit.has(p.terrain) && !riftEnds.has(p.id));
      cap = cands.sort((a, b) => Math.min(...caps.map((c) => dist(c, b)), 1e9) - Math.min(...caps.map((c) => dist(c, a)), 1e9))[0];
      cap.name = RACES[pw.race].cityNames[0];
    }
    caps.push(cap);
    cap.owner = pw.id;
    cap.capital = true;
    cap.income = 10;
    cap.buildings = ['fort', 'barracks'];
    pw.capital = cap.id;
    // A couple of home provinces.
    cap.neighbors.map((n) => provinces[n]).filter((p) => p.owner === NEUTRAL_POWER && p.plane === cap!.plane && !p.capital).slice(0, 2).forEach((hp) => (hp.owner = pw.id));
  }
  const state: EmpireState = {
    version: 5, seed: world.seed, worldName: world.name, rng, turn: 1, width: MAP_W, height: MAP_H, provinces, powers, human: 0, retinue: [], at: caps[0].id, acted: false,
    vault: [], shop: {}, log: [], nextId: 1, winner: null, threat: null, lanes, rifts,
  };
  // Garrisons: independents fiercer the farther from any capital (or, in a
  // world with none, from the Rifts that lead there), Powers with their own troops.
  for (const plane of EPLANES) {
    const mine = provinces.filter((p) => p.plane === plane);
    const capsHere = caps.filter((c) => c.plane === plane);
    const anchors = capsHere.length ? capsHere : mine.filter((p) => riftEnds.has(p.id));
    const far = mine.map((p) => Math.min(...anchors.map((c) => dist(c, p)))).sort((a, b) => a - b);
    const q = (f: number) => far[Math.floor(f * (far.length - 1))];
    for (const p of mine) {
      if (p.owner === NEUTRAL_POWER) {
        const d = Math.min(...anchors.map((c) => dist(c, p)));
        let lvl = d < q(0.3) ? 1 : d < q(0.6) ? 2 : d < q(0.85) ? 3 : 4;
        if (!capsHere.length) lvl = Math.min(4, lvl + 1);
        // Whatever lairs in the ruins is worse than the country round about.
        if (p.site === 'ruins') lvl = Math.max(2, lvl);
        p.level = lvl;
        p.garrison = neutralGarrison(rng, p.site === 'ruins' ? Math.min(4, lvl + 1) : lvl, plane);
        if (p.site === 'ruins' && p.garrison.length < RETINUE_MAX) p.garrison.push({ def: p.garrison[0].def, hp: unitDef(p.garrison[0].def).hp });
        if (p.level >= 3 && rand(rng) < 0.5) p.buildings.push('fort');
      } else {
        const pw = powers[p.owner];
        // In the worlds after the first, rival capitals are held more strongly.
        const extra = p.capital && pw.isAI ? Math.min(2, hard) : 0;
        p.garrison = [tierUnit(pw.race, 1), tierUnit(pw.race, 1), ...(p.capital ? [tierUnit(pw.race, 2)] : []), ...Array.from({ length: extra }, () => tierUnit(pw.race, 2))].map((def) => ({ def, hp: unitDef(def).hp }));
      }
    }
  }
  // Rival rulers take the field in person.
  for (const pw of powers) if (pw.isAI) {
    const data = rivalHero(rng, pw.race, pw.name, 1 + 2 * hard);
    pw.hero = { data, hp: 0, at: pw.capital, back: 0 };
    pw.hero.hp = heroMaxHp(data);
  }
  // The retinue: the hero and a few troops.
  const hero: RetinueUnit = { id: state.nextId++, def: 'ascendant', hp: 0, xp: 0, hero: structuredClone(o.hero) };
  hero.hp = retinueMaxHp(hero);
  state.retinue.push(hero);
  for (const t of [1, 1, 1]) {
    const def = tierUnit(o.race, t);
    state.retinue.push({ id: state.nextId++, def, hp: unitDef(def).hp, xp: 0 });
  }
  for (const p of provinces) if (p.buildings.includes('market')) restock(state, p.id);
  if (hard) state.hardship = hard;
  note(state, `Spring 1899. ${o.name} takes command at ${caps[0].name}.`);
  state.relations = {};
  state.start = { turn: state.turn, owners: provinces.map((p) => p.owner) };
  state.changes = [];
  recordHistory(state);
  return state;
}

export function heroMaxHp(h: HeroData): number {
  return unitDef('ascendant').hp + heroStats(h).hp;
}

export function tierUnit(race: RaceId, tier: number): string {
  const opts = raceUnits(race).filter((u) => u.tier === tier && !u.abilities.includes('settler') && u.race !== 'navy' && !u.abilities.includes('naval'));
  return (opts[0] ?? raceUnits(race).find((u) => !u.abilities.includes('settler'))!).id;
}

function neutralGarrison(rng: RngState, level: number, plane: EPlane = 0): { def: string; hp: number }[] {
  const MONSTERS = PLANE_MONSTERS[plane];
  const n = Math.min(RETINUE_MAX, 1 + level + randInt(rng, 0, 1));
  const out: { def: string; hp: number }[] = [];
  for (let i = 0; i < n; i++) {
    // The big beasts come singly; their lesser kin make up the numbers.
    const def = i === 0 ? pick(rng, MONSTERS[level]) : pick(rng, MONSTERS[Math.max(1, level - 1)]);
    out.push({ def, hp: unitDef(def).hp });
  }
  return out;
}

export function note(state: EmpireState, text: string): void {
  state.log.push({ turn: state.turn, text });
  if (state.log.length > 200) state.log.splice(0, state.log.length - 200);
}

export function seasonName(turn: number): string {
  const s = ['Spring', 'Summer', 'Autumn', 'Winter'][(turn - 1) % 4];
  return `${s} ${1899 + Math.floor((turn - 1) / 4)}`;
}

// ───────────────────────── economy ─────────────────────────

export function provincesOf(state: EmpireState, pid: number): Province[] {
  return state.provinces.filter((p) => p.owner === pid);
}

export function provinceIncome(p: Province): { gold: number; aether: number } {
  let gold = p.income;
  let aether = 0;
  if (p.buildings.includes('mine')) gold += 4;
  if (p.buildings.includes('market')) gold += 3;
  if (p.resource === 'coal') gold += 3;
  if (p.resource === 'silver') gold += 6;
  if (p.resource === 'aether') aether += 4;
  return { gold, aether };
}

export function incomeOf(state: EmpireState, pid: number): { gold: number; aether: number; upkeep: number } {
  let gold = 0;
  let aether = 2;
  for (const p of provincesOf(state, pid)) {
    const i = provinceIncome(p);
    gold += i.gold;
    aether += i.aether;
  }
  // Troops cost upkeep; garrisons half.
  let upkeep = 0;
  if (pid === state.human) for (const u of state.retinue) upkeep += unitDef(u.def).upkeepGold;
  for (const p of provincesOf(state, pid)) for (const g of p.garrison) upkeep += unitDef(g.def).upkeepGold * 0.5;
  if (pid === state.human) for (const u of state.retinue) if (u.hero) gold += heroStats(u.hero).gold;
  // Faction traits that touch the purse.
  const race = state.powers[pid]?.race;
  if (factionHas(race, 'lombard_street')) gold *= 1.2;
  if (factionHas(race, 'dividends')) gold *= 1.1;
  if (factionHas(race, 'foundries') || factionHas(race, 'engines_turn')) gold *= 1.1;
  if (factionHas(race, 'ville_lumiere')) gold *= 1.15;
  if (factionHas(race, 'vril_mastery')) aether *= 1.25;
  gold = Math.round(gold);
  aether = Math.round(aether);
  return { gold, aether, upkeep: Math.round(upkeep) };
}

/** Price of a unit for this Power (iron and horses make troops cheaper). */
export function recruitCost(state: EmpireState, pid: number, def: string): number {
  const d = unitDef(def);
  const mine = provincesOf(state, pid);
  const iron = Math.min(3, mine.filter((p) => p.resource === 'iron').length) * 0.1;
  const horses = d.model.arch === 'cavalry' && mine.some((p) => p.resource === 'horses') ? 0.25 : 0;
  return Math.max(10, Math.round(unitCostFor(d, state.powers[pid]?.race) * (1 - iron - horses)));
}

export function buildCost(p: Province, b: ProvBuilding): number {
  return Math.round(PROV_BUILDINGS[b].cost * (p.resource === 'coal' ? 0.75 : 1));
}

export function retinueMaxHp(u: RetinueUnit): number {
  return unitDef(u.def).hp + (u.hero ? heroStats(u.hero).hp : 0);
}

// ───────────────────────── player actions ─────────────────────────

export type Result = { ok: true } | { ok: false; reason: string };
const fail = (reason: string): Result => ({ ok: false, reason });

export function buildProblem(state: EmpireState, provId: number, b: ProvBuilding): string | null {
  const p = state.provinces[provId];
  if (!p || p.owner !== state.human) return 'Not your province';
  if (p.buildings.includes(b)) return 'Already built';
  const req = PROV_BUILDINGS[b].requires;
  if (req && !p.buildings.includes(req)) return `Requires ${PROV_BUILDINGS[req].name}`;
  if (state.powers[state.human].gold < buildCost(p, b)) return 'Not enough gold';
  return null;
}

export function build(state: EmpireState, provId: number, b: ProvBuilding): Result {
  const prob = buildProblem(state, provId, b);
  if (prob) return fail(prob);
  const p = state.provinces[provId];
  state.powers[state.human].gold -= buildCost(p, b);
  p.buildings.push(b);
  if (b === 'market') restock(state, p.id);
  note(state, `${PROV_BUILDINGS[b].name} built at ${p.name}.`);
  return { ok: true };
}

/** Units the retinue can recruit where it stands. */
export function recruitOptions(state: EmpireState): { def: UnitDef; cost: number; problem: string | null; merc?: boolean }[] {
  const p = state.provinces[state.at];
  const pw = state.powers[state.human];
  const out: { def: UnitDef; cost: number; problem: string | null; merc?: boolean }[] = [];
  for (const d of raceUnits(pw.race)) {
    if (d.abilities.includes('settler') || d.race === 'navy' || d.abilities.includes('naval')) continue;
    const cost = recruitCost(state, state.human, d.id);
    let problem: string | null = null;
    if (p.owner !== state.human) problem = 'Only in your own provinces';
    else if (d.tier <= 2 && !p.buildings.includes('barracks')) problem = 'Needs Barracks here';
    else if (d.tier >= 3 && !p.buildings.includes('war_college')) problem = 'Needs a War College here';
    else if (pw.gold < cost) problem = 'Not enough gold';
    out.push({ def: d, cost, problem });
  }
  // A Free Company sells its swords to whoever holds it.
  if (p.site === 'company' && p.owner === state.human) for (const id of (p.mercs ?? []).filter((m) => unitDef(m).race !== pw.race)) {
    const d = unitDef(id);
    const cost = Math.round(recruitCost(state, state.human, id) * 1.3);
    out.push({ def: d, cost, problem: pw.gold < cost ? 'Not enough gold' : null, merc: true });
  }
  return out;
}

export function recruit(state: EmpireState, def: string, toGarrison = false): Result {
  const opt = recruitOptions(state).find((o) => o.def.id === def);
  if (!opt) return fail('Not available');
  if (opt.problem) return fail(opt.problem);
  const pw = state.powers[state.human];
  const p = state.provinces[state.at];
  if (toGarrison) {
    if (p.garrison.length >= RETINUE_MAX) return fail('The garrison is full');
    p.garrison.push({ def, hp: unitDef(def).hp });
  } else {
    if (state.retinue.length >= retinueCap(state)) return fail(`The retinue is full (${retinueCap(state)})`);
    state.retinue.push({ id: state.nextId++, def, hp: unitDef(def).hp, xp: 0 });
  }
  pw.gold -= opt.cost;
  return { ok: true };
}

/** Leave a retinue unit behind as garrison (not the hero). */
export function detach(state: EmpireState, unitId: number): Result {
  const p = state.provinces[state.at];
  if (p.owner !== state.human) return fail('Only in your own provinces');
  const u = state.retinue.find((x) => x.id === unitId);
  if (!u || u.hero) return fail('The hero stays with the retinue');
  if (p.garrison.length >= RETINUE_MAX) return fail('The garrison is full');
  state.retinue = state.retinue.filter((x) => x !== u);
  p.garrison.push({ def: u.def, hp: u.hp });
  return { ok: true };
}

export function dismissGarrison(state: EmpireState, index: number): Result {
  const p = state.provinces[state.at];
  if (p.owner !== state.human) return fail('Not your province');
  if (state.retinue.length >= retinueCap(state)) return fail(`The retinue is full (${retinueCap(state)})`);
  const g = p.garrison[index];
  if (!g) return fail('No such unit');
  p.garrison.splice(index, 1);
  state.retinue.push({ id: state.nextId++, def: g.def, hp: g.hp, xp: 0 });
  return { ok: true };
}

export function restock(state: EmpireState, provId: number): void {
  const max = Math.min(4, 1 + Math.floor(state.turn / 8)) as 1 | 2 | 3 | 4;
  state.shop[provId] = [rollItem(state.rng, max), rollItem(state.rng, max), rollItem(state.rng, Math.min(4, max + 1) as 1 | 2 | 3 | 4)];
}

export function itemPrice(id: string): number {
  return itemValue(id) * 2;
}

export function buy(state: EmpireState, provId: number, index: number): Result {
  const p = state.provinces[provId];
  if (!p || p.owner !== state.human || !p.buildings.includes('market')) return fail('No exchange here');
  if (state.at !== provId) return fail('Your hero must be there');
  const id = state.shop[provId]?.[index];
  if (!id) return fail('Sold out');
  const pw = state.powers[state.human];
  if (pw.gold < itemPrice(id)) return fail('Not enough gold');
  pw.gold -= itemPrice(id);
  state.shop[provId].splice(index, 1);
  state.vault.push(id);
  return { ok: true };
}

export function sell(state: EmpireState, itemId: string): Result {
  const i = state.vault.indexOf(itemId);
  if (i < 0) return fail('Not in the strongroom');
  state.vault.splice(i, 1);
  state.powers[state.human].gold += Math.round(itemValue(itemId) * 0.75);
  return { ok: true };
}

/** Provinces the retinue may march to this season (own provinces next door, or anywhere by rail). */
export function marchTargets(state: EmpireState): number[] {
  if (state.acted) return [];
  const here = state.provinces[state.at];
  const own = (id: number) => state.provinces[id].owner === state.human;
  const out = new Set(here.neighbors.filter(own));
  if (here.buildings.includes('railway') && own(here.id)) for (const p of provincesOf(state, state.human)) if (p.buildings.includes('railway') && p.id !== here.id) out.add(p.id);
  return [...out];
}

export function invasionTargets(state: EmpireState): number[] {
  if (state.acted || state.threat) return [];
  return state.provinces[state.at].neighbors.filter((n) => state.provinces[n].owner !== state.human && atWar(state, state.human, state.provinces[n].owner));
}

export function march(state: EmpireState, to: number): Result {
  if (!marchTargets(state).includes(to)) return fail('Cannot march there this season');
  state.at = to;
  state.acted = true;
  return { ok: true };
}

/** After a fight for `prov`: write back the retinue and garrison, and take the province if won. */
export function settleInvasion(state: EmpireState, prov: number, won: boolean, retinueHp: Map<number, number>, retinueXp: Map<number, number>, garrisonHp: number[], before?: HeroData): void {
  const p = state.provinces[prov];
  const hid = empireHero(state)?.id;
  const fell = hid != null && (retinueHp.get(hid) ?? 1) <= 0;
  state.retinue = state.retinue.filter((u) => {
    const hp = retinueHp.get(u.id) ?? u.hp;
    u.xp += retinueXp.get(u.id) ?? 0;
    if (u.hero) {
      u.hp = Math.max(1, hp);
      return true;
    }
    u.hp = hp;
    return hp > 0;
  });
  applyDefenders(state, p, garrisonHp, state.human);
  state.acted = true;
  if (won) takeProvince(state, prov);
  else note(state, `The attack on ${p.name} is thrown back.`);
  if (before) heroAfterBattle(state, before, won, fell, `the attack on ${p.name}, ${seasonName(state.turn)}`);
  checkWinner(state);
}

/** The hero's retinue has taken a province: it changes hands, with its plunder, site and commission. */
export function takeProvince(state: EmpireState, prov: number): void {
  const p = state.provinces[prov];
  const prevOwner = p.owner;
  p.garrison = [];
  evictHero(state, p);
  setOwner(state, p, state.human);
  state.at = prov;
  claimSite(state, p, state.human);
  const c = state.commission;
  if (c && c.prov === prov) {
    state.powers[state.human].gold += c.gold;
    state.vault.push(c.item);
    note(state, `${c.patron} pays out on the commission for ${p.name}: ${c.gold} gold and ${ITEMS[c.item].name}.`);
    state.commission = null;
  }
  if (prevOwner === NEUTRAL_POWER) {
    // Spoils of the independents' hoard.
    const gold = 20 + p.level * 25;
    state.powers[state.human].gold += gold;
    if (rand(state.rng) < 0.25 + 0.15 * p.level) {
      const item = rollItem(state.rng, Math.min(4, p.level + 1) as 1 | 2 | 3 | 4);
      state.vault.push(item);
      note(state, `Among the spoils of ${p.name}: ${ITEMS[item].name}.`);
    }
    note(state, `${p.name} is taken, with ${gold} gold in plunder.`);
  } else {
    note(state, `${p.name} is wrested from ${state.powers[prevOwner].name}!`);
    if (p.capital) {
      p.capital = false;
      note(state, `The capital of ${state.powers[prevOwner].name} has fallen.`);
    }
    checkPower(state, prevOwner);
  }
  if (p.buildings.includes('market')) restock(state, p.id);
  checkWinner(state);
}

function checkPower(state: EmpireState, pid: number) {
  const pw = state.powers[pid];
  if (!pw || !pw.alive) return;
  const left = provincesOf(state, pid);
  if (!left.length) {
    pw.alive = false;
    note(state, `${pw.name} is no more.`);
    return;
  }
  if (!state.provinces[pw.capital] || state.provinces[pw.capital].owner !== pid) {
    const best = left.sort((a, b) => b.income - a.income)[0];
    best.capital = true;
    pw.capital = best.id;
  }
}

export function checkWinner(state: EmpireState): void {
  if (state.winner != null) return;
  const alive = state.powers.filter((p) => p.alive);
  if (!state.powers[state.human].alive) {
    state.winner = alive.find((p) => p.id !== state.human)?.id ?? -1;
    note(state, 'Your empire has fallen.');
  } else if (alive.length === 1) {
    state.winner = state.human;
    note(state, `Every rival empire has fallen. ${state.worldName ?? 'The continent'} is yours.`);
  }
}

// ───────────────────────── sites and rival heroes ─────────────────────────

/** A rival ruler in the field (not recovering from wounds). */
export function activeHero(state: EmpireState, pid: number): RivalHero | null {
  const h = pid >= 0 ? state.powers[pid]?.hero : undefined;
  return h && !h.back && state.powers[pid].alive ? h : null;
}

/** Whoever holds a province against an attack: its garrison, and its ruler if standing there. */
export function defendersOf(state: EmpireState, p: Province): EFighter[] {
  const out: EFighter[] = p.garrison.map((g) => ({ def: g.def, hp: g.hp }));
  const rh = activeHero(state, p.owner);
  if (rh && rh.at === p.id) out.push({ def: 'ascendant', hp: rh.hp, hero: rh.data });
  return out;
}

/** Write the defenders' hit points back after a fight (as staged by defendersOf). */
function applyDefenders(state: EmpireState, p: Province, defHp: number[], attacker: number) {
  const n = p.garrison.length;
  const rh = activeHero(state, p.owner);
  const heroHere = !!rh && rh.at === p.id;
  p.garrison = p.garrison.map((g, i) => ({ ...g, hp: defHp[i] ?? g.hp })).filter((g) => g.hp > 0);
  if (heroHere && defHp.length > n) {
    rh!.hp = defHp[n];
    if (rh!.hp <= 0) heroFalls(state, p.owner, attacker);
  }
}

/** A ruler is carried from the field: back in three seasons; the victor may take something of theirs. */
export function heroFalls(state: EmpireState, pid: number, victor: number): void {
  const pw = state.powers[pid];
  const rh = pw.hero;
  if (!rh) return;
  rh.back = state.turn + 3;
  rh.hp = 0;
  rh.at = pw.capital;
  if (victor === state.human) {
    const worn = Object.entries(rh.data.items).filter(([, id]) => !!id) as [string, string][];
    let drop: string;
    if (worn.length && rand(state.rng) < 0.6) {
      const [slot, id] = pick(state.rng, worn);
      delete rh.data.items[slot as keyof HeroData['items']];
      drop = id;
    } else drop = rollItem(state.rng, Math.min(4, 1 + Math.floor(rh.data.level / 4)) as 1 | 2 | 3 | 4);
    state.vault.push(drop);
    note(state, `${pw.name} is carried wounded from the field. Taken from their baggage: ${ITEMS[drop].name}.`);
  } else note(state, `${pw.name} is carried wounded from the field.`);
}

/** A ruler still standing in a province that has just fallen falls back to the capital. */
function evictHero(state: EmpireState, p: Province) {
  const rh = activeHero(state, p.owner);
  if (rh && rh.at === p.id) rh.at = state.powers[p.owner].capital;
}

/** Everything held anywhere on the continent (for unique artifacts). */
function itemsHeld(state: EmpireState): string[] {
  const out = [...state.vault, ...Object.values(state.shop).flat()];
  if (state.commission) out.push(state.commission.item);
  for (const u of state.retinue) if (u.hero) out.push(...(Object.values(u.hero.items) as string[]));
  for (const pw of state.powers) if (pw.hero) out.push(...(Object.values(pw.hero.data.items) as string[]));
  return out.filter(Boolean);
}

function heroOfPower(state: EmpireState, pid: number): HeroData | undefined {
  return pid === state.human ? state.retinue.find((u) => u.hero)?.hero : state.powers[pid]?.hero?.data;
}

/** Whoever takes a province with a site claims what it holds. */
function claimSite(state: EmpireState, p: Province, pid: number) {
  if (!p.site || p.siteDone || p.site === 'company') return;
  p.siteDone = true;
  const hero = heroOfPower(state, pid);
  const human = pid === state.human;
  const who = state.powers[pid]?.name ?? 'Someone';
  if (p.site === 'ruins') {
    const odds = p.level >= 4 ? 0.6 : p.level >= 3 ? 0.3 : 0.08;
    const art = rand(state.rng) < odds ? rollArtifact(state.rng, itemsHeld(state)) : null;
    const item = art ?? rollItem(state.rng, Math.min(4, p.level + 1) as 1 | 2 | 3 | 4);
    const gold = 40 * p.level;
    state.powers[pid].gold += gold;
    if (human) {
      state.vault.push(item);
      note(state, `In ${p.siteName} beneath ${p.name}: ${gold} gold and ${ITEMS[item].name}${art ? ' — an artifact, the only one of its kind!' : '.'}`);
    } else {
      if (hero) autoEquip(hero, item);
      note(state, `${who} plunders ${p.siteName} at ${p.name}${art ? `, and carries off ${ITEMS[item].name}` : ''}.`);
    }
  } else if (p.site === 'shrine' && hero) {
    hero.attrPoints += 1;
    if (!human) aiDevelopHero(state.rng, hero);
    note(state, human ? `At ${p.siteName}, ${hero.name} is granted a vision: +1 attribute point.` : `${who} takes ${p.siteName}.`);
  } else if (p.site === 'academy' && hero) {
    hero.skillPoints += 1;
    if (!human) aiDevelopHero(state.rng, hero);
    note(state, human ? `${p.siteName} at ${p.name} opens its doors to ${hero.name}: +1 skill point.` : `${who} takes ${p.siteName}.`);
  }
}

/** Experience for a hero outside the main game (no world to tell). */
function heroXp(h: HeroData, amount: number): number {
  return gainHeroXp(null, { hero: h } as Unit, amount);
}

const PATRONS = ['The Royal Geographical Society', 'Lloyd’s of London', 'The Bank of Albion', 'The Vatican Archive', 'The Hermetic Order of the Golden Dawn', 'A mysterious patron', 'The Society for Psychical Research', 'The Krupp concern'];

/** Now and then a patron offers a commission: take a province within four seasons. */
function offerCommission(state: EmpireState) {
  const mine = new Set(provincesOf(state, state.human).map((p) => p.id));
  if (!mine.size) return;
  // Provinces within two steps of your lands.
  const near = new Set<number>();
  for (const id of mine) for (const n of state.provinces[id].neighbors) {
    if (!mine.has(n)) near.add(n);
    for (const m of state.provinces[n].neighbors) if (!mine.has(m)) near.add(m);
  }
  const cand = [...near].map((id) => state.provinces[id]).filter((p) => !p.capital);
  if (!cand.length) return;
  const p = pick(state.rng, cand);
  const lvl = p.owner === NEUTRAL_POWER ? p.level : 3;
  state.commission = { prov: p.id, by: state.turn + 4, gold: 50 + lvl * 30, item: rollItem(state.rng, Math.min(4, lvl + 1) as 1 | 2 | 3 | 4), patron: pick(state.rng, PATRONS) };
  note(state, `${state.commission.patron} offers a commission: take ${p.name} by ${seasonName(state.commission.by)}.`);
}

// ───────────────────────── strength and AI ─────────────────────────

export function forceStrength(units: { def: string; hp: number }[]): number {
  let s = 0;
  for (const u of units) {
    const d = unitDef(u.def);
    s += (d.attack + d.defense + d.damage + (d.ranged ? d.ranged.attack + d.ranged.damage : 0)) * (u.hp / d.hp) * (1 + d.tier * 0.35);
  }
  return s;
}

export function provinceDefence(p: Province): number {
  return forceStrength(p.garrison) * (p.buildings.includes('bastion') ? 1.6 : p.buildings.includes('fort') ? 1.3 : 1) + (p.capital ? 8 : 0);
}

/** One rival empire's season: collect, garrison, and perhaps attack (led by its ruler when at hand). Returns an attack on the player's retinue to be fought, if any. */
export function aiSeason(state: EmpireState, pid: number, resolve: (att: EFighter[], p: Province) => { won: boolean; attHp: number[]; defHp: number[] }): EmpireState['threat'] {
  const pw = state.powers[pid];
  if (!pw.alive) return null;
  const inc = incomeOf(state, pid);
  pw.gold += inc.gold - inc.upkeep;
  pw.aether += inc.aether;
  const mine = provincesOf(state, pid);
  aiDiplomacy(state, pid, mine);
  // Restless provinces get a garrison before anything else.
  for (const p of mine) {
    if (!(p.unrest ?? 0) || p.garrison.length >= 2) continue;
    const def = tierUnit(pw.race, 1);
    const cost = recruitCost(state, pid, def);
    if (pw.gold < cost) break;
    pw.gold -= cost;
    p.garrison.push({ def, hp: unitDef(def).hp });
  }
  // Strengthen the frontier: the weakest province first, then a spearhead massing for the next
  // campaign (the strongest garrison with room). A great empire raises more troops each season.
  const frontier = mine.filter((p) => p.neighbors.some((n) => state.provinces[n].owner !== pid)).sort((a, b) => provinceDefence(a) - provinceDefence(b));
  const tier = Math.min(4, 1 + Math.floor(state.turn / 10));
  const levies = 2 + Math.floor(mine.length / 6);
  for (let i = 0; i < levies && frontier.length; i++) {
    const room = frontier.filter((p) => p.garrison.length < RETINUE_MAX);
    if (!room.length) break;
    const p = i % 2 === 0 ? room[0] : room.reduce((a, b) => (forceStrength(b.garrison) > forceStrength(a.garrison) ? b : a));
    const def = tierUnit(pw.race, Math.max(1, tier - (rand(state.rng) < 0.5 ? 1 : 0)));
    const cost = recruitCost(state, pid, def);
    if (pw.gold < cost + 40) break;
    pw.gold -= cost;
    p.garrison.push({ def, hp: unitDef(def).hp });
  }
  if (pw.gold > 200 && rand(state.rng) < 0.3) {
    const p = pick(state.rng, mine);
    for (const b of ['fort', 'mine', 'barracks', 'bastion'] as ProvBuilding[]) {
      const req = PROV_BUILDINGS[b].requires;
      if (!p.buildings.includes(b) && (!req || p.buildings.includes(req)) && pw.gold >= PROV_BUILDINGS[b].cost + 60) {
        pw.gold -= PROV_BUILDINGS[b].cost;
        p.buildings.push(b);
        break;
      }
    }
  }
  // Heal garrisons.
  for (const p of mine) for (const g of p.garrison) g.hp = Math.min(unitDef(g.def).hp, g.hp + 3);
  // The ruler: back from convalescence, or growing in the field.
  const rh = pw.hero;
  if (rh && rh.back && rh.back <= state.turn) {
    rh.back = 0;
    rh.at = state.provinces[pw.capital]?.owner === pid ? pw.capital : mine[0]?.id ?? pw.capital;
    rh.hp = heroMaxHp(rh.data);
    note(state, `${pw.name} is back in the field.`);
  }
  const hero = activeHero(state, pid);
  if (hero) {
    if (state.provinces[hero.at]?.owner !== pid) hero.at = mine[0]?.id ?? hero.at;
    const gained = heroXp(hero.data, 3 + Math.floor(state.turn / 8));
    for (let i = 0; i < gained; i++) {
      aiDevelopHero(state.rng, hero.data);
      if (rand(state.rng) < 0.4) autoEquip(hero.data, rollItem(state.rng, Math.min(4, 1 + Math.floor(hero.data.level / 4)) as 1 | 2 | 3 | 4));
    }
    hero.hp = Math.min(heroMaxHp(hero.data), hero.hp + 6);
    // To the strongest frontier province, to lead from there.
    const post = [...frontier].sort((a, b) => forceStrength(b.garrison) - forceStrength(a.garrison))[0];
    if (post) hero.at = post.id;
  }
  muster(state, pid, mine);
  // Campaigns: the weakest neighbours within reach of the strongest frontier garrisons. A great
  // empire fights on several fronts at once, but strikes at you only once a season.
  if (rand(state.rng) > 0.55 + Math.min(0.3, state.turn * 0.01)) return null;
  const heroPower = (from: Province) => (hero && hero.at === from.id ? forceStrength([{ def: 'ascendant', hp: hero.hp }]) * (1 + hero.data.level * 0.12) : 0);
  const campaigns = 1 + Math.min(2, Math.floor(mine.length / 12));
  const usedFrom = new Set<number>();
  const usedTo = new Set<number>();
  let threat: EmpireState['threat'] = null;
  let struckHuman = false;
  for (let c = 0; c < campaigns && pw.alive; c++) {
    let best: { from: Province; to: Province; odds: number } | null = null;
    for (const from of frontier) {
      if (from.owner !== pid || usedFrom.has(from.id) || from.garrison.length < 3) continue;
      for (const n of from.neighbors) {
        const to = state.provinces[n];
        if (to.owner === pid || usedTo.has(to.id) || (struckHuman && to.owner === state.human) || !atWar(state, pid, to.owner)) continue;
        const ret = to.owner === state.human && state.at === to.id ? forceStrength(state.retinue) : 0;
        const rival = activeHero(state, to.owner);
        const odds = (forceStrength(from.garrison.slice(1)) + heroPower(from)) / Math.max(1, provinceDefence(to) + ret + (rival && rival.at === to.id ? 15 : 0));
        // Second and third fronts are opened only on better odds.
        if (odds > (c ? 1.45 : 1.25) && (!best || odds > best.odds)) best = { from, to, odds };
      }
    }
    if (!best) break;
    usedFrom.add(best.from.id);
    usedTo.add(best.to.id);
    if (best.to.owner === state.human) struckHuman = true;
    const t = campaign(state, pid, best.from, best.to, hero, resolve);
    if (t) threat = t;
  }
  return threat;
}

/** Rival troops in the quiet interior march one province nearer the front each season. */
function muster(state: EmpireState, pid: number, mine: Province[]) {
  const dist = new Map<number, number>();
  const queue: Province[] = [];
  for (const p of mine) if (p.neighbors.some((n) => state.provinces[n].owner !== pid)) {
    dist.set(p.id, 0);
    queue.push(p);
  }
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i];
    for (const n of p.neighbors) {
      const q = state.provinces[n];
      if (q.owner !== pid || dist.has(n)) continue;
      dist.set(n, dist.get(p.id)! + 1);
      queue.push(q);
    }
  }
  // Farthest first, so a column moves up in one season without being counted twice.
  const interior = mine.filter((p) => (dist.get(p.id) ?? 0) > 0).sort((a, b) => dist.get(b.id)! - dist.get(a.id)!);
  for (const p of interior) {
    // A token guard behind the front (and where the people are restless or newly conquered);
    // the settled deep interior sends everyone forward.
    const settled = !(p.unrest ?? 0) && (p.taken == null || state.turn - p.taken >= 8);
    const keep = p.capital ? 2 : dist.get(p.id)! >= 3 && settled ? 0 : 1;
    if (p.garrison.length <= keep) continue;
    const d = dist.get(p.id)!;
    const next = p.neighbors.map((n) => state.provinces[n]).filter((q) => q.owner === pid && dist.get(q.id) === d - 1 && q.garrison.length < RETINUE_MAX)
      .sort((a, b) => provinceDefence(a) - provinceDefence(b))[0];
    if (!next) continue;
    // The strongest go forward.
    p.garrison.sort((a, b) => forceStrength([b]) - forceStrength([a]));
    const go = p.garrison.splice(0, Math.min(p.garrison.length - keep, RETINUE_MAX - next.garrison.length));
    next.garrison.push(...go);
  }
}

/** One attack, from `from` on `to`: fought by the battle AI, or handed to you if your retinue stands there. */
function campaign(state: EmpireState, pid: number, from: Province, to: Province, hero: RivalHero | null, resolve: (att: EFighter[], p: Province) => { won: boolean; attHp: number[]; defHp: number[] }): EmpireState['threat'] {
  const pw = state.powers[pid];
  const force = from.garrison.splice(1);
  const led = !!hero && hero.at === from.id && !hero.back;
  // Attacking the province your retinue holds: you fight it yourself.
  if (to.owner === state.human && state.at === to.id) {
    note(state, `${pw.name} ${led ? 'leads an attack' : 'attacks'} on ${to.name}, where your hero stands!`);
    return { from: from.id, power: pid, units: force, hero: led };
  }
  const att: EFighter[] = [...force.map((u) => ({ def: u.def, hp: u.hp })), ...(led ? [{ def: 'ascendant', hp: hero!.hp, hero: hero!.data }] : [])];
  const r = resolve(att, to);
  const prev = to.owner;
  applyDefenders(state, to, r.defHp, pid);
  const survivors = force.map((u, i) => ({ ...u, hp: r.attHp[i] ?? u.hp })).filter((u) => u.hp > 0);
  if (led) {
    hero!.hp = r.attHp[force.length] ?? hero!.hp;
    if (hero!.hp <= 0) heroFalls(state, pid, prev);
  }
  const events = (state.events ??= []);
  if (events.length > 60) events.splice(0, events.length - 60);
  events.push({ power: pid, from: from.id, to: to.id, prev, won: r.won });
  if (r.won) {
    evictHero(state, to);
    setOwner(state, to, pid);
    to.garrison = survivors;
    if (to.capital) to.capital = false;
    if (led && !hero!.back) hero!.at = to.id;
    claimSite(state, to, pid);
    note(state, `${pw.name} takes ${to.name}${prev === state.human ? ' from you' : prev >= 0 ? ` from ${state.powers[prev].name}` : ''}.`);
    if (prev >= 0) checkPower(state, prev);
    if (prev === state.human && state.at === to.id) state.at = provincesOf(state, state.human)[0]?.id ?? state.at;
    checkWinner(state);
  } else {
    from.garrison.push(...survivors);
    if (to.owner === state.human) note(state, `${pw.name}’s attack on ${to.name} is beaten off.`);
  }
  return null;
}

/** Begin the player's season: income, healing, relic dealers, the libraries' learning. */
export function startSeason(state: EmpireState): void {
  const pw = state.powers[state.human];
  const inc = incomeOf(state, state.human);
  pw.gold += inc.gold - inc.upkeep;
  pw.aether += inc.aether;
  const here = state.provinces[state.at];
  const home = here.owner === state.human;
  for (const u of state.retinue) u.hp = Math.min(retinueMaxHp(u), u.hp + (home ? (here.buildings.includes('barracks') ? 99 : 5) : 2));
  for (const p of provincesOf(state, state.human)) for (const g of p.garrison) g.hp = Math.min(unitDef(g.def).hp, g.hp + 3);
  if (state.turn % 6 === 0) for (const id of Object.keys(state.shop)) restock(state, Number(id));
  // Shrines and academies held.
  const held = provincesOf(state, state.human);
  const hero = state.retinue.find((u) => u.hero)?.hero;
  const shrines = held.filter((p) => p.site === 'shrine').length;
  if (hero && shrines && heroXp(hero, 4 * shrines)) note(state, `${hero.name} has reached level ${hero.level}.`);
  const academies = held.filter((p) => p.site === 'academy').length;
  if (academies) for (const u of state.retinue) if (!u.hero) u.xp += 3 * academies;
  // Commissions lapse, and new ones are offered.
  const c = state.commission;
  if (c && (c.by < state.turn || state.provinces[c.prov].owner === state.human)) {
    if (state.provinces[c.prov].owner !== state.human) note(state, `The commission for ${state.provinces[c.prov].name} has lapsed.`);
    state.commission = null;
  }
  if (!state.commission && state.turn >= 3 && rand(state.rng) < 0.3) offerCommission(state);
  state.acted = false;
  recordHistory(state);
}

/** After defending the hero's province against `threat`: write back, and lose the province if beaten. */
export function settleDefense(state: EmpireState, won: boolean, retinueHp: Map<number, number>, retinueXp: Map<number, number>, garrisonHp: number[], attackersHp: number[], before?: HeroData): void {
  const t = state.threat;
  if (!t) return;
  const p = state.provinces[state.at];
  const hid = empireHero(state)?.id;
  const fell = hid != null && (retinueHp.get(hid) ?? 1) <= 0;
  const where = `the defence of ${p.name}, ${seasonName(state.turn)}`;
  state.retinue = state.retinue.filter((u) => {
    const hp = retinueHp.get(u.id) ?? u.hp;
    u.xp += retinueXp.get(u.id) ?? 0;
    u.hp = u.hero ? Math.max(1, hp) : hp;
    return u.hero || hp > 0;
  });
  p.garrison = p.garrison.map((g, i) => ({ ...g, hp: garrisonHp[i] ?? g.hp })).filter((g) => g.hp > 0);
  const pw = state.powers[t.power];
  const rh = t.hero ? activeHero(state, t.power) : null;
  if (rh) {
    rh.hp = attackersHp[t.units.length] ?? rh.hp;
    if (rh.hp <= 0) heroFalls(state, t.power, state.human);
  }
  if (won) {
    note(state, `${pw.name}’s attack on ${p.name} is broken against your lines.`);
    if (rh && !rh.back) rh.at = t.from;
  } else loseProvince(state, t.power, t.units.map((u, i) => ({ ...u, hp: attackersHp[i] ?? u.hp })).filter((u) => u.hp > 0));
  state.threat = null;
  if (before && state.winner == null) heroAfterBattle(state, before, won, fell, where);
}

/** The province your hero holds falls to `power`, whose `units` garrison it; the hero escapes to the nearest of your own. */
export function loseProvince(state: EmpireState, power: number, units: { def: string; hp: number }[]): void {
  const p = state.provinces[state.at];
  const pw = state.powers[power];
  const rh = activeHero(state, power);
  setOwner(state, p, power);
  if (rh && state.threat?.hero) rh.at = p.id;
  p.garrison = units.slice(0, RETINUE_MAX);
  const wasCapital = p.capital;
  p.capital = false;
  note(state, `${p.name} falls to ${pw.name}. Your hero escapes with what is left of the retinue.`);
  const home = provincesOf(state, state.human).sort((a, b) => (a.plane !== p.plane ? 1e6 : 0) + Math.hypot(a.x - p.x, a.y - p.y) - (b.plane !== p.plane ? 1e6 : 0) - Math.hypot(b.x - p.x, b.y - p.y))[0];
  if (home) state.at = home.id;
  if (wasCapital || !home) checkPower(state, state.human);
  checkWinner(state);
}
