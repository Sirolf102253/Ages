/**
 * City yields, unrest, growth, empire income and domain.
 */
import { BUILDINGS, cityTier } from './data/buildings';
import { RACES, raceRelation } from './data/races';
import { TERRAIN } from './data/terrain';
import type { PlaneId } from './data/terrain';
import { unitDef } from './data/units';
import { armiesAt, gridOf } from './state';
import type { City, GameState, Player } from './types';
import { NEUTRAL } from './types';
import { isBesieged } from './siege';
import { heroStats } from './heroes';
import { factionHas } from './data/factions';

export const TAX_RATES = [
  { name: 'Low', gold: 0.5, unrest: 0 },
  { name: 'Normal', gold: 1.0, unrest: 10 },
  { name: 'High', gold: 1.5, unrest: 25 },
  { name: 'Extortionate', gold: 2.0, unrest: 45 },
];

export interface CityYields {
  prod: number;
  gold: number;
  mana: number;
  lore: number;
  growth: number;
  maxPop: number;
  unrest: number;
  defense: number;
  domain: number;
  casting: number;
  unrestParts: [string, number][];
}

function sumEffect(city: City, key: keyof (typeof BUILDINGS)[string]['effects']): number {
  let s = 0;
  for (const b of city.buildings) s += (BUILDINGS[b]?.effects[key] as number | undefined) ?? 0;
  return s;
}

export function garrisonCount(state: GameState, city: City): number {
  let n = 0;
  for (const a of armiesAt(state, city.plane, city.tile)) if (a.owner === city.owner) n += a.units.length;
  return n;
}

export function cityUnrest(state: GameState, city: City): { value: number; parts: [string, number][] } {
  const parts: [string, number][] = [];
  if (city.owner === NEUTRAL) return { value: 0, parts };
  const p = state.players[city.owner];
  const tax = TAX_RATES[p.taxRate].unrest;
  if (tax) parts.push(['Taxes', tax]);
  if (city.race !== p.race) {
    const rel = raceRelation(p.race, city.race);
    const r = Math.max(0, 15 - rel * 10);
    if (r) parts.push([`${RACES[city.race].name} dislike ${RACES[p.race].name} rule`, r]);
  }
  const since = state.turn - city.conqueredTurn;
  if (city.conqueredTurn >= 0 && since < 10) parts.push(['Recently conquered', (10 - since) * 3]);
  const tier = cityTier(city.pop);
  if (tier > 0) parts.push(['City size', tier * 4]);
  const g = Math.min(4, garrisonCount(state, city));
  if (g) parts.push(['Garrison', -g * 5]);
  const b = sumEffect(city, 'unrest');
  if (b) parts.push(['Buildings', b]);
  if (city.isCapital) parts.push(['Capital', -10]);
  if (factionHas(p.race, 'liberte')) parts.push(['Liberty, Equality, Fraternity', -10]);
  for (const m of city.moods ?? []) if (m.until > state.turn && m.v) parts.push([m.why, m.v]);
  if (p.ascendantId != null) {
    const asc = state.units[p.ascendantId];
    if (asc) {
      const here = armiesAt(state, city.plane, city.tile).some((a) => a.units.includes(asc.id));
      if (here) parts.push(['Luminary present', -15]);
    }
  }
  let v = 0;
  for (const [, x] of parts) v += x;
  return { value: Math.max(0, Math.min(100, v)), parts };
}

export function cityYields(state: GameState, city: City): CityYields {
  const grid = gridOf(state);
  const plane = state.planes[city.plane];
  let food = 0;
  let tprod = 0;
  let tmana = 0;
  let tgold = 0;
  for (const t of grid.within(city.tile, 1)) {
    const td = TERRAIN[plane.terrain[t]];
    food += td.food;
    tprod += td.prod;
    tmana += td.mana;
    tgold += td.gold;
  }
  const race = RACES[city.race];
  const unrest = cityUnrest(state, city);
  const u = unrest.value / 100;
  const maxPop = 2 + food * 0.8 + sumEffect(city, 'maxPop');

  const baseProd = 2 + city.pop * 0.8 + tprod + sumEffect(city, 'prod');
  const ownerRace = city.owner === NEUTRAL ? undefined : state.players[city.owner]?.race;
  const prod = (baseProd + (factionHas(ownerRace, 'engines_turn') ? 2 : 0)) * (1 + (sumEffect(city, 'prodPct') + heroCityProd(state, city) + (factionHas(ownerRace, 'foundries') ? 15 : 0)) / 100) * (1 - u * 0.6);

  const taxRate = city.owner === NEUTRAL ? 1 : TAX_RATES[state.players[city.owner].taxRate].gold;
  const palace = city.isCapital ? 3 : 0;
  // Coastal trade for the sea-going nations.
  const tithe = city.coastal ? (factionHas(ownerRace, 'sea_tithe') ? 3 : 0) + (factionHas(ownerRace, 'two_worlds_port') ? 2 : 0) : 0;
  const goldPct = (factionHas(ownerRace, 'lombard_street') ? 15 : 0) + (factionHas(ownerRace, 'dividends') ? 10 : 0) + (factionHas(ownerRace, 'ville_lumiere') ? 10 : 0);
  const gold = (city.pop * taxRate + tgold + palace + tithe + sumEffect(city, 'gold')) * (1 + (sumEffect(city, 'goldPct') + goldPct) / 100) * (1 - u * 0.5);
  const mana = sumEffect(city, 'mana') + tmana * 0.5;
  const lore = (1 + sumEffect(city, 'lore') + (city.isCapital ? 2 : 0)) * (factionHas(ownerRace, 'elder_brain') ? 1.2 : 1);

  let growth = 0;
  if (city.pop < maxPop) {
    const home = race.plane === city.plane ? 1.25 : 1;
    const fill = 1 - city.pop / maxPop;
    growth = race.growth * home * (1 + (sumEffect(city, 'growthPct') + (factionHas(ownerRace, 'red_weed') ? 25 : 0)) / 100) * (1 - u) * Math.min(1, fill * 2.5);
  } else if (city.pop > maxPop + 0.05) {
    growth = -0.1;
  }

  const domain = 3 + sumEffect(city, 'domain') + (city.isCapital ? 1 : 0);
  // A besieged city is cut off: half production, a little gold, no growth.
  const sieged = isBesieged(city);
  if (sieged) growth = Math.min(0, growth);
  return {
    prod: Math.max(1, sieged ? prod * 0.5 : prod),
    gold: Math.max(0, sieged ? gold * 0.6 : gold),
    mana,
    lore,
    growth,
    maxPop,
    unrest: unrest.value,
    defense: sumEffect(city, 'defense'),
    domain,
    casting: sumEffect(city, 'casting'),
    unrestParts: unrest.parts,
  };
}

export interface Income {
  gold: number;
  mana: number;
  lore: number;
  upkeepGold: number;
  upkeepMana: number;
}

export function playerIncome(state: GameState, p: Player): Income {
  let gold = 0;
  let mana = 0;
  let lore = 0;
  let upkeepGold = 0;
  let upkeepMana = 0;
  for (const c of Object.values(state.cities)) {
    if (c.owner !== p.id) continue;
    const y = cityYields(state, c);
    gold += y.gold;
    mana += y.mana;
    lore += y.lore;
    for (const b of c.buildings) upkeepGold += BUILDINGS[b]?.upkeep ?? 0;
  }
  for (const s of Object.values(state.sites)) {
    if (s.owner !== p.id) continue;
    if (s.kind === 'wellspring') mana += s.yield;
    if (s.kind === 'mine') gold += s.yield;
    if (s.kind === 'shrine') lore += s.yield;
    if (s.kind === 'keystone') {
      mana += s.yield;
      lore += s.yield;
    }
  }
  if (p.ascendantId != null && p.unbound === 0) {
    mana += 3;
    lore += 2;
  }
  for (const u of Object.values(state.units)) {
    if (u.owner !== p.id) continue;
    const d = unitDef(u.def);
    upkeepGold += d.upkeepGold * (d.abilities.includes('undead') && factionHas(p.race, 'deathless_labour') ? 0.5 : 1);
    upkeepMana += d.upkeepMana;
    if (u.hero) {
      const st = heroStats(u.hero);
      gold += st.gold;
      lore += st.lore;
    }
  }
  if (factionHas(p.race, 'vril_mastery')) mana *= 1.25;
  // Difficulty bonus for AI
  if (p.isAI) {
    const bonus = [0.9, 1.0, 1.25][state.settings.difficulty];
    gold *= bonus;
    mana *= bonus;
    lore *= bonus;
  }
  return { gold, mana, lore, upkeepGold, upkeepMana };
}

export function playerCastingSkill(state: GameState, p: Player): number {
  let s = 20;
  for (const c of Object.values(state.cities)) {
    if (c.owner !== p.id) continue;
    s += cityYields(state, c).casting;
  }
  // The Luminary's own learning and regalia.
  const asc = p.ascendantId != null ? state.units[p.ascendantId] : undefined;
  if (asc?.hero) s += heroStats(asc.hero).casting;
  if (factionHas(p.race, 'sign_ascendant')) s += 5;
  return Math.max(5, s + Math.floor(state.turn / 10) * 2);
}

/** % production a hero standing in the city adds (Industrialist). */
function heroCityProd(state: GameState, city: City): number {
  let best = 0;
  for (const a of armiesAt(state, city.plane, city.tile)) {
    if (a.owner !== city.owner) continue;
    for (const id of a.units) {
      const h = state.units[id]?.hero;
      if (h) best = Math.max(best, heroStats(h).cityProd);
    }
  }
  return best;
}

/** Domain: tiles within each owned city's domain radius on a plane. */
export function domainMask(state: GameState, owner: number, plane: PlaneId): Uint8Array {
  const grid = gridOf(state);
  const mask = new Uint8Array(grid.size);
  for (const c of Object.values(state.cities)) {
    if (c.owner !== owner || c.plane !== plane) continue;
    const r = cityYields(state, c).domain;
    for (const t of grid.within(c.tile, r)) mask[t] = 1;
  }
  return mask;
}

export function inDomain(state: GameState, owner: number, plane: PlaneId, tile: number): boolean {
  return domainMask(state, owner, plane)[tile] === 1;
}

export function turnsToBuild(cost: number, stored: number, prod: number): number {
  if (stored >= cost) return 1;
  return Math.max(1, Math.ceil((cost - stored) / Math.max(1, prod)));
}

export function rushCost(cost: number, stored: number): number {
  const remaining = Math.max(0, cost - stored);
  if (remaining === 0) return 0;
  const penalty = stored === 0 ? 1.5 : 1;
  return Math.ceil(remaining * 2 * penalty);
}
