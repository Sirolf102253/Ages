/**
 * Empire battles fought out as whole scenarios, after Warlords Battlecry:
 * invading a province (or holding one against an invader) opens a map of its
 * own, with the province's country and the province's seat to take or keep.
 * The hero leads the retinue onto it; whatever the hero learns and finds,
 * and whoever is left standing beside them, comes home to the Empire.
 */
import type { RaceId } from './data/races';
import { FACTION_THREADS } from './data/factions';
import { unitDef } from './data/units';
import { turnDate } from './calendar';
import { hash2 } from './rng';
import type { PlaneId } from './data/terrain';
import type { HeroData } from './heroes';
import type { Landform, NewGameOptions, PlayerSetup } from './mapgen';
import type { Objective, SetupOp } from './campaign';
import type { GameState, Unit } from './types';
import { armyOfUnit } from './state';
import {
  NEUTRAL_POWER, RETINUE_MAX, activeHero, checkWinner, heroAfterBattle, heroFalls, heroMaxHp, loseProvince, note, retinueCap, retinueMaxHp, seasonName, takeProvince,
  type EmpireState, type Province, type RetinueUnit,
} from './empire';

/** The campaign id a scenario's game carries, so the app knows to report back to the Empire. */
export const EMPIRE_CAMPAIGN = 'empire';

/** What a scenario is about, kept with the Empire while it is fought. */
export interface ScenarioLink {
  kind: 'invade' | 'defend';
  /** The province fought over. */
  prov: number;
  /** Where the hero set out from (invasions), or the invaders came from (defences). */
  from: number;
  /** The Empire season it was fought in. */
  turn: number;
  /** The Power holding (invasion) or attacking (defence) the province; NEUTRAL_POWER for the independents. */
  foe: number;
  /** The rival ruler takes the field in person. */
  ruler: boolean;
  /** The scenario's map seed. */
  seed: number;
}

/** How a scenario ended, as the Empire needs to know it. */
export interface ScenarioResult {
  won: boolean;
  /** The hero as they leave the field: levels, skills and equipment gained. */
  hero: HeroData | null;
  /** The hero was carried from the field (unbound) at the end. */
  heroDown: boolean;
  /** Your soldiers left standing: the Luminary's own army first, then by experience. */
  survivors: { def: string; xp: number; hp: number; maxHp: number }[];
  /** Relics found on the way. */
  items: string[];
  /** The rival Luminary as they leave the field, and whether they were struck down. */
  foeHero: HeroData | null;
  foeDown: boolean;
  /** The invaders still standing (when a defence is lost, they hold the province). */
  foeSurvivors: { def: string; hp: number }[];
  turns: number;
}

/** Natives of each world, for the independents' lords. */
export const NATIVES: Record<PlaneId, RaceId[]> = { 0: ['albion', 'electorate', 'brine'], 1: ['tsardom', 'agartha', 'undermere'], 2: ['khem', 'wisdom', 'sidereal'] };

const LORDS = ['Warden', 'Castellan', 'Margrave', 'Burgomaster', 'Reeve', 'Prefect'];

function area(poly: [number, number][]): number {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += (poly[j][0] + poly[i][0]) * (poly[j][1] - poly[i][1]);
  return Math.abs(a / 2);
}

/** A map sized to the province: great empty provinces make wide maps. */
function mapSize(es: EmpireState, p: Province): { width: number; height: number } {
  const here = es.provinces.filter((q) => q.plane === p.plane).map((q) => area(q.poly)).sort((a, b) => a - b);
  const median = here[Math.floor(here.length / 2)] || 1;
  const r = area(p.poly) / median;
  if (r > 1.45 || p.capital) return { width: 42, height: 28 };
  if (r < 0.7) return { width: 30, height: 20 };
  return { width: 36, height: 24 };
}

/**
 * The lie of the land the scenario is fought over, from the province's own:
 * an island an archipelago, a coast a coast, mountains highlands, a lake
 * province lake country, a great river two lands across it; inland, one
 * great land. Below, a lake province lies on the Lightless Sea.
 */
export function countryOf(p: Province): { landform?: Landform; lightlessSea?: number } {
  const g = p.geo;
  if (p.plane === 1) return { lightlessSea: g?.lake ? 0.3 : undefined };
  if (p.plane !== 0) return {};
  if (!g) return { landform: 'continents' };
  // Each province always the same country, but neighbours not all alike.
  const of = (xs: Landform[]) => xs[Math.floor(hash2(p.id, 41, 7) * xs.length)];
  if (g.island) return { landform: 'archipelago' };
  if (p.terrain === 'mountain' || (p.terrain === 'hills' && g.range)) return { landform: 'highlands' };
  if (g.lake) return { landform: of(['lakeland', 'lakeland', 'inland_sea']) };
  if (g.coastal) return { landform: of(['coast', 'coast', 'continents', 'inland_sea', 'twin']) };
  if (g.range || p.terrain === 'hills') return { landform: of(['highlands', 'highlands', 'pangaea']) };
  if (g.river) return { landform: of(['twin', 'twin', 'lakeland']) };
  return { landform: of(['pangaea', 'pangaea', 'lakeland', 'highlands']) };
}

/** The hero's retinue (hero excluded) as veterans for the map. */
function veterans(units: { def: string; xp?: number }[]): { def: string; xp: number }[] {
  return units.filter((u) => unitDef(u.def)).map((u) => ({ def: u.def, xp: u.xp ?? 0 }));
}

/** City improvements standing for a province's works. */
function cityWorks(p: Province): string[] {
  const out: string[] = [];
  if (p.buildings.includes('bastion') || p.capital) out.push('walls');
  if (p.buildings.includes('market')) out.push('market');
  if (p.buildings.includes('war_college')) out.push('archery', 'stables');
  if (p.buildings.includes('railway')) out.push('station');
  return out;
}

/** How many towns of the country around come under a province's seat. */
function townsOf(p: Province): number {
  return Math.min(3, Math.floor(p.income / 4) + (p.capital ? 1 : 0));
}

/** The highest rank of troops either side may raise, growing as the war drags on. */
function tierFor(es: EmpireState): 2 | 3 | 4 {
  return es.turn <= 4 ? 2 : es.turn <= 12 ? 3 : 4;
}

/** The Empire's hero unit. */
function heroUnit(es: EmpireState): RetinueUnit | undefined {
  return es.retinue.find((u) => u.hero);
}

/**
 * The scenario for invading `provId` from where the hero stands (`invade`),
 * or for holding the hero's province against the season's threat (`defend`).
 */
export function scenarioFor(es: EmpireState, provId: number, kind: 'invade' | 'defend'): { opts: NewGameOptions; link: ScenarioLink } {
  const p = es.provinces[provId];
  const me = es.powers[es.human];
  const hero = heroUnit(es)?.hero;
  const seed = Math.floor(hash2(provId, es.turn * 7 + (kind === 'defend' ? 3 : 0), es.seed) * 1e9);
  const rules = { spells: true, otherWorlds: false, navy: true, rails: true, diplomacy: false, companions: false, greatWork: false, maxTier: tierFor(es) } as const;
  const retinue = veterans(es.retinue.filter((u) => !u.hero));
  const human: PlayerSetup = {
    name: hero?.name ?? me.name, race: me.race, isAI: false, color: me.color, threads: FACTION_THREADS[me.race],
    hero: hero ? structuredClone(hero) : undefined, retinue, retinueOnly: true,
  };
  const setup: SetupOp[] = [];
  let foe: PlayerSetup;
  let foeId: number;
  let ruler = false;
  let objectives: Objective[];
  let from: number;
  if (kind === 'invade') {
    from = es.at;
    foeId = p.owner;
    human.capitalName = es.provinces[from].name;
    const garrison = veterans(p.garrison);
    if (p.owner === NEUTRAL_POWER) {
      // The independents: a local lord of the world's own people, and whatever lairs in the province.
      const natives = NATIVES[p.plane].filter((r) => r !== me.race);
      const race = natives[Math.floor(hash2(p.id, 5, es.seed) * natives.length)];
      const title = LORDS[Math.floor(hash2(p.id, 6, es.seed) * LORDS.length)];
      foe = { name: `The ${title} of ${p.name}`, race, isAI: true, color: 0x6a6258, threads: FACTION_THREADS[race], retinue: garrison, retinueOnly: true, capitalName: p.name };
      const extra = p.level >= 4 ? ['tier3', 'tier2', 'tier2'] : p.level >= 3 ? ['tier2', 'tier1'] : p.level >= 2 ? ['tier1'] : [];
      if (extra.length) setup.push({ op: 'army', player: 1, units: extra });
      setup.push({ op: 'gold', player: 1, amount: 40 * p.level });
    } else {
      const pw = es.powers[p.owner];
      const rh = activeHero(es, p.owner);
      ruler = !!rh && rh.at === p.id;
      foe = {
        name: ruler ? pw.name : `The Governor of ${p.name}`, race: pw.race, isAI: true, color: pw.color, threads: FACTION_THREADS[pw.race],
        hero: ruler ? structuredClone(rh!.data) : undefined, retinue: garrison, retinueOnly: garrison.length > 0, capitalName: p.name,
      };
      setup.push({ op: 'gold', player: 1, amount: Math.min(250, Math.floor(pw.gold / 3)) });
    }
    const works = cityWorks(p);
    if (works.length) setup.push({ op: 'buildings', player: 1, add: works, capitalOnly: true });
    if (townsOf(p)) setup.push({ op: 'cities', player: 1, count: townsOf(p) });
    objectives = [{ kind: 'capital', player: 1, text: `Take ${p.name}` }];
  } else {
    const t = es.threat!;
    from = t.from;
    foeId = t.power;
    const pw = es.powers[t.power];
    const rh = t.hero ? activeHero(es, t.power) : null;
    ruler = !!rh;
    // The garrison stands with the retinue.
    human.retinue = [...retinue, ...veterans(p.garrison)];
    human.capitalName = p.name;
    foe = {
      name: ruler ? pw.name : `${pw.name}’s Marshal`, race: pw.race, isAI: true, color: pw.color, threads: FACTION_THREADS[pw.race],
      hero: rh ? structuredClone(rh.data) : undefined, retinue: veterans(t.units), retinueOnly: true, capitalName: es.provinces[t.from].name,
    };
    const works = cityWorks(p);
    if (works.length) setup.push({ op: 'buildings', player: 0, add: works, capitalOnly: true });
    if (townsOf(p)) setup.push({ op: 'cities', player: 0, count: townsOf(p) });
    setup.push({ op: 'gold', player: 1, amount: 120 });
    const until = 13;
    objectives = [{ kind: 'survive', turn: until, text: `Hold ${p.name} until ${turnDate(until + es.turn - 1)}` }];
  }
  const link: ScenarioLink = { kind, prov: provId, from, turn: es.turn, foe: foeId, ruler, seed };
  const { landform, lightlessSea } = countryOf(p);
  const opts: NewGameOptions = {
    seed,
    ...mapSize(es, p),
    plane: p.plane,
    biome: p.terrain,
    landform,
    lightlessSea,
    dateOffset: es.turn - 1,
    players: [human, foe],
    chapter: { campaign: EMPIRE_CAMPAIGN, chapter: `${kind}:${provId}`, title: kind === 'invade' ? `The Campaign for ${p.name}` : `The Defence of ${p.name}`, rules: { ...rules }, setup, objectives },
  };
  return { opts, link };
}

const marching = (u: Unit) => {
  const d = unitDef(u.def);
  return !u.hero && !d.abilities.includes('settler') && !d.abilities.includes('naval') && d.race !== 'navy';
};

/** Read a finished scenario's outcome (the human is player 0, the foe player 1). */
export function scenarioResult(state: GameState): ScenarioResult {
  const me = state.players[0];
  const foe = state.players[1];
  const asc = me.ascendantId != null ? state.units[me.ascendantId] : undefined;
  const army = asc ? armyOfUnit(state, asc.id) : undefined;
  const mine = Object.values(state.units).filter((u) => u.owner === 0 && marching(u));
  mine.sort((a, b) => Number(!!army?.units.includes(b.id)) - Number(!!army?.units.includes(a.id)) || b.xp - a.xp || unitDef(b.def).tier - unitDef(a.def).tier);
  const fasc = foe && foe.ascendantId != null ? state.units[foe.ascendantId] : undefined;
  return {
    won: state.winner === 0,
    hero: asc?.hero ?? me.luminary ?? null,
    heroDown: !asc,
    survivors: mine.map((u) => ({ def: u.def, xp: u.xp, hp: u.hp, maxHp: unitDef(u.def).hp })),
    items: [...me.vault],
    foeHero: fasc?.hero ?? foe?.luminary ?? null,
    foeDown: !!foe && (!fasc || !foe.alive),
    foeSurvivors: Object.values(state.units).filter((u) => u.owner === 1 && marching(u)).sort((a, b) => b.xp - a.xp).map((u) => ({ def: u.def, hp: u.hp })),
    turns: state.turn,
  };
}

/**
 * Bring a scenario's outcome home: the hero and the survivors rejoin the
 * retinue (those the hero cannot lead garrison the province), relics go to
 * the vault, and the province is taken, held or lost.
 */
export function settleScenario(es: EmpireState, link: ScenarioLink, r: ScenarioResult): void {
  const p = es.provinces[link.prov];
  const hu = heroUnit(es);
  const before = hu?.hero ? structuredClone(hu.hero) : null;
  if (hu && r.hero) {
    const name = hu.hero!.name;
    hu.hero = structuredClone(r.hero);
    hu.hero.name = name;
    hu.hp = r.heroDown ? Math.max(1, Math.round(heroMaxHp(hu.hero) * 0.25)) : heroMaxHp(hu.hero);
  }
  for (const it of r.items) es.vault.push(it);
  if (r.items.length) note(es, `Brought back from ${p.name}: ${r.items.length} relic${r.items.length > 1 ? 's' : ''}.`);
  // The survivors: as many as the hero can lead march on; the rest garrison what is held.
  const room = Math.max(0, retinueCap(es) - 1);
  const march = r.survivors.slice(0, room);
  const rest = r.survivors.slice(room);
  es.retinue = [
    ...(hu ? [hu] : []),
    ...march.map((v) => {
      const u: RetinueUnit = { id: es.nextId++, def: v.def, hp: 0, xp: v.xp };
      u.hp = Math.max(1, Math.round(retinueMaxHp(u) * Math.min(1, v.hp / Math.max(1, v.maxHp))));
      return u;
    }),
  ];
  const garrisonOf = (q: Province) => {
    if (q.owner !== es.human) return;
    q.garrison = [...rest.map((v) => ({ def: v.def, hp: Math.min(unitDef(v.def).hp, v.hp) })), ...q.garrison].slice(0, RETINUE_MAX);
  };
  es.acted = true;
  const foe = link.foe >= 0 ? es.powers[link.foe] : undefined;
  const rh = foe && link.ruler ? activeHero(es, link.foe) : null;
  // The rival ruler's fortunes: wounded and carried off, or wiser for the fight.
  if (rh && r.foeHero && !r.foeDown) rh.data = structuredClone({ ...r.foeHero, name: rh.data.name });
  if (link.kind === 'invade') {
    if (r.won) {
      if (rh && r.foeDown) heroFalls(es, link.foe, es.human);
      takeProvince(es, link.prov);
      garrisonOf(p);
    } else {
      note(es, `The campaign for ${p.name} ends in retreat.`);
      garrisonOf(es.provinces[es.at]);
      checkWinner(es);
    }
  } else {
    const t = es.threat;
    if (r.won) {
      note(es, `${foe?.name ?? 'The enemy'}’s attack on ${p.name} is broken.`);
      if (rh && r.foeDown) heroFalls(es, link.foe, es.human);
      else if (rh && t) rh.at = t.from;
      p.garrison = [];
      garrisonOf(p);
    } else if (foe) {
      p.garrison = [];
      loseProvince(es, link.foe, r.foeSurvivors.slice(0, RETINUE_MAX));
      garrisonOf(es.provinces[es.at]);
    }
    es.threat = null;
  }
  // The hero's stakes: what a Tinman, Bronzeman or Ironman keeps of the campaign.
  if (before && es.winner !== NEUTRAL_POWER) heroAfterBattle(es, before, r.won, r.heroDown, `${link.kind === 'invade' ? 'the campaign for' : 'the defence of'} ${p.name}, ${seasonName(es.turn)}`);
}

/** A scenario given up (or lost track of): a defeat, the retinue falling back as it went in. */
export function abandonedResult(es: EmpireState, link: ScenarioLink): ScenarioResult {
  const t = es.threat;
  return {
    won: false,
    hero: null,
    heroDown: false,
    survivors: es.retinue.filter((u) => !u.hero).map((u) => ({ def: u.def, xp: u.xp, hp: u.hp, maxHp: retinueMaxHp(u) })),
    items: [],
    foeHero: null,
    foeDown: false,
    foeSurvivors: link.kind === 'defend' && t ? t.units : [],
    turns: 0,
  };
}

/** One line on how it went, for the Empire's dispatches. */
export function scenarioSummary(es: EmpireState, link: ScenarioLink, r: ScenarioResult): string {
  const p = es.provinces[link.prov];
  const kept = es.retinue.filter((u) => !u.hero).length;
  if (link.kind === 'invade') return r.won ? `${p.name} is yours after ${r.turns} seasons in the field. ${kept} veteran${kept === 1 ? '' : 's'} march on with your hero.` : `The campaign for ${p.name} has failed. Your hero falls back with ${kept} soldier${kept === 1 ? '' : 's'}.`;
  return r.won ? `${p.name} holds. ${kept} veteran${kept === 1 ? '' : 's'} stand with your hero.` : `${p.name} is lost. Your hero escapes with ${kept} soldier${kept === 1 ? '' : 's'}.`;
}

