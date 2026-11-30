/**
 * Empire mode, after Warlords Battlecry III: a continent of provinces to
 * conquer one battle at a time. Your hero leads a retinue of up to eight
 * units from province to province; each invasion is fought out on the
 * tactical battlefield. Provinces pay gold every season and more with mines
 * and resources; build forts, barracks, war colleges and markets, recruit
 * troops, garrison the frontier and buy relics for your hero. Rival empires
 * expand and strike back.
 */
import { Delaunay } from 'd3-delaunay';
import type { RaceId } from './data/races';
import { RACES } from './data/races';
import type { TerrainId } from './data/terrain';
import { raceUnits, unitDef, type UnitDef } from './data/units';
import { ITEMS, itemValue } from './data/items';
import { makeRng, pick, rand, randInt, shuffle, type RngState } from './rng';
import { MAP_H, MAP_MARGIN, MAP_W, cellAt, geography, terrainAt } from './empireMap';
import type { HeroData } from './heroes';
import { heroStats, rollItem } from './heroes';
import { factionHas, unitCostFor } from './data/factions';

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

export interface Province {
  id: number;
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
}

export interface RetinueUnit {
  id: number;
  def: string;
  hp: number;
  xp: number;
  hero?: HeroData;
}

export interface EmpireState {
  version: 2;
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
  threat: { from: number; power: number; units: { def: string; hp: number }[] } | null;
}

export const RETINUE_MAX = 8;
export const NEUTRAL_POWER = -1;
export { MAP_W, MAP_H };

/** Is every province reachable from the first? */
function connected(ps: Province[]): boolean {
  if (!ps.length) return true;
  const seen = new Set([0]);
  const q = [0];
  while (q.length) for (const n of ps[q.pop()!].neighbors) if (!seen.has(n)) {
    seen.add(n);
    q.push(n);
  }
  return seen.size === ps.length;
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
}

/** A new continent: provinces, capitals and the starting retinue. */
export function createEmpire(o: EmpireOptions): EmpireState {
  const rng = makeRng(o.seed);
  const geo = geography(o.seed);
  // Scatter seeds on the continent with a minimum spacing.
  const target = o.provinces ?? 46;
  const pts: [number, number][] = [];
  let guard = 0;
  while (pts.length < target && guard++ < 20000) {
    const x = 30 + rand(rng) * (MAP_W - 60);
    const y = 30 + rand(rng) * (MAP_H - 60);
    const c = cellAt(geo, x, y);
    if (geo.land[c] !== 1 || geo.elev[c] < 0.035) continue;
    if (pts.some(([px, py]) => (px - x) ** 2 + (py - y) ** 2 < 62 * 62)) continue;
    pts.push([x, y]);
  }
  const del = Delaunay.from(pts);
  const vor = del.voronoi([-MAP_MARGIN, -MAP_MARGIN, MAP_W + MAP_MARGIN, MAP_H + MAP_MARGIN]);
  const names = shuffle(rng, [...REGION_NAMES]);
  const provinces: Province[] = pts.map((p, i) => {
    const poly = (vor.cellPolygon(i) ?? []).map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10] as [number, number]);
    return {
      id: i, name: names[i % names.length], x: Math.round(p[0]), y: Math.round(p[1]), poly, neighbors: [], terrain: terrainAt(geo, p[0], p[1]), owner: NEUTRAL_POWER, capital: false,
      income: 4 + randInt(rng, 0, 4), resource: rand(rng) < 0.35 ? pick(rng, Object.keys(RESOURCES) as Resource[]) : null, buildings: [], garrison: [], level: 1,
    };
  });
  // Provinces border where their land touches (not across a bay).
  const cellOwner = new Int32Array(geo.elev.length).fill(-1);
  let last = 0;
  for (let c = 0; c < cellOwner.length; c++) {
    if (geo.land[c] !== 1) continue;
    last = del.find(geo.x0 + (c % geo.gw) * geo.step, geo.y0 + Math.floor(c / geo.gw) * geo.step, last);
    cellOwner[c] = last;
  }
  const contact = new Map<number, number>();
  for (let c = 0; c < cellOwner.length; c++) {
    const a = cellOwner[c];
    if (a < 0) continue;
    for (const d of [(c % geo.gw) < geo.gw - 1 ? c + 1 : -1, c + geo.gw < cellOwner.length ? c + geo.gw : -1]) {
      const b = d >= 0 ? cellOwner[d] : -1;
      if (b < 0 || b === a) continue;
      const k = Math.min(a, b) * 4096 + Math.max(a, b);
      contact.set(k, (contact.get(k) ?? 0) + 1);
    }
  }
  const link = (minContact: number) => {
    for (const p of provinces) p.neighbors = [];
    for (const [k, v] of contact) if (v >= minContact) {
      const a = Math.floor(k / 4096);
      const b = k % 4096;
      provinces[a].neighbors.push(b);
      provinces[b].neighbors.push(a);
    }
  };
  link(3);
  if (!connected(provinces)) link(1);
  // Keep the largest connected landmass.
  const seen = new Set<number>();
  let best: number[] = [];
  for (const p of provinces) {
    if (seen.has(p.id)) continue;
    const comp: number[] = [];
    const q = [p.id];
    seen.add(p.id);
    while (q.length) {
      const c = q.pop()!;
      comp.push(c);
      for (const n of provinces[c].neighbors) if (!seen.has(n)) {
        seen.add(n);
        q.push(n);
      }
    }
    if (comp.length > best.length) best = comp;
  }
  const keep = new Set(best);
  const remap = new Map<number, number>();
  const kept = provinces.filter((p) => keep.has(p.id));
  kept.forEach((p, i) => remap.set(p.id, i));
  for (const p of kept) {
    p.neighbors = p.neighbors.filter((n) => keep.has(n)).map((n) => remap.get(n)!);
    p.id = remap.get(p.id)!;
  }

  // Powers: capitals spread far apart.
  const powers: EmpirePower[] = [{ id: 0, name: o.name, race: o.race, color: o.color, isAI: false, gold: 150, aether: 20, alive: true, capital: -1 }];
  o.rivals.forEach((r, i) => powers.push({ id: i + 1, name: r.name, race: r.race, color: r.color, isAI: true, gold: 150, aether: 20, alive: true, capital: -1 }));
  const dist = (a: Province, b: Province) => Math.hypot(a.x - b.x, a.y - b.y);
  const caps: Province[] = [];
  for (const pw of powers) {
    let bestP: Province | null = null;
    let bestD = -Infinity;
    for (const p of kept) {
      if (caps.includes(p) || p.terrain === 'mountain') continue;
      const d = caps.length ? Math.min(...caps.map((c) => dist(c, p))) : -dist(p, { x: MAP_W * (0.1 + 0.8 * rand(rng)), y: MAP_H / 2 } as Province);
      if (d > bestD) {
        bestD = d;
        bestP = p;
      }
    }
    const cap = bestP!;
    caps.push(cap);
    cap.owner = pw.id;
    cap.capital = true;
    cap.income = 10;
    cap.buildings = ['fort', 'barracks'];
    cap.name = RACES[pw.race].cityNames[0];
    pw.capital = cap.id;
    // A couple of home provinces.
    const home = cap.neighbors.map((n) => kept[n]).filter((p) => p.owner === NEUTRAL_POWER).slice(0, 2);
    for (const h of home) {
      h.owner = pw.id;
      h.name = RACES[pw.race].cityNames[1 + home.indexOf(h)] ?? h.name;
    }
  }
  const state: EmpireState = {
    version: 2, seed: o.seed, rng, turn: 1, width: MAP_W, height: MAP_H, provinces: kept, powers, human: 0, retinue: [], at: caps[0].id, acted: false,
    vault: [], shop: {}, log: [], nextId: 1, winner: null, threat: null,
  };
  // Garrisons: independents by distance from the nearest capital, Powers with their own troops.
  for (const p of kept) {
    if (p.owner === NEUTRAL_POWER) {
      const d = Math.min(...caps.map((c) => dist(c, p)));
      p.level = d < 160 ? 1 : d < 280 ? 2 : d < 400 ? 3 : 4;
      p.garrison = neutralGarrison(rng, p.level);
      if (p.level >= 3 && rand(rng) < 0.5) p.buildings.push('fort');
    } else {
      const pw = powers[p.owner];
      p.garrison = [tierUnit(pw.race, 1), tierUnit(pw.race, 1), ...(p.capital ? [tierUnit(pw.race, 2)] : [])].map((def) => ({ def, hp: unitDef(def).hp }));
    }
  }
  // The retinue: the hero and a few troops.
  const hero: RetinueUnit = { id: state.nextId++, def: 'ascendant', hp: 0, xp: 0, hero: structuredClone(o.hero) };
  hero.hp = retinueMaxHp(hero);
  state.retinue.push(hero);
  for (const t of [1, 1, 1]) {
    const def = tierUnit(o.race, t);
    state.retinue.push({ id: state.nextId++, def, hp: unitDef(def).hp, xp: 0 });
  }
  for (const p of kept) if (p.buildings.includes('market')) restock(state, p.id);
  note(state, `Spring 1899. ${o.name} takes command at ${caps[0].name}.`);
  return state;
}

export function tierUnit(race: RaceId, tier: number): string {
  const opts = raceUnits(race).filter((u) => u.tier === tier && !u.abilities.includes('settler') && u.race !== 'navy' && !u.abilities.includes('naval'));
  return (opts[0] ?? raceUnits(race).find((u) => !u.abilities.includes('settler'))!).id;
}

/** Independents by how far from civilisation they lurk. */
const MONSTERS: string[][] = [
  [],
  ['mon_highwaymen', 'mon_werewolf', 'mon_spider', 'mon_troglodytes', 'mon_wisp'],
  ['mon_highwaymen', 'mon_spectre', 'mon_salamander', 'mon_nightgaunt', 'mon_werewolf'],
  ['mon_behemoth', 'mon_tyrant', 'mon_formless', 'mon_nightgaunt', 'mon_spectre'],
  ['mon_wyrm', 'mon_starspawn', 'mon_tyrant', 'mon_formless', 'mon_behemoth'],
];

function neutralGarrison(rng: RngState, level: number): { def: string; hp: number }[] {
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
  if (factionHas(race, 'lombard_street')) gold *= 1.15;
  if (factionHas(race, 'foundries')) gold *= 1.1;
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
export function recruitOptions(state: EmpireState): { def: UnitDef; cost: number; problem: string | null }[] {
  const p = state.provinces[state.at];
  const pw = state.powers[state.human];
  const out: { def: UnitDef; cost: number; problem: string | null }[] = [];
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
    if (state.retinue.length >= RETINUE_MAX) return fail('The retinue is full (8)');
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
  if (state.retinue.length >= RETINUE_MAX) return fail('The retinue is full (8)');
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
  return state.provinces[state.at].neighbors.filter((n) => state.provinces[n].owner !== state.human);
}

export function march(state: EmpireState, to: number): Result {
  if (!marchTargets(state).includes(to)) return fail('Cannot march there this season');
  state.at = to;
  state.acted = true;
  return { ok: true };
}

/** After a fight for `prov`: write back the retinue and garrison, and take the province if won. */
export function settleInvasion(state: EmpireState, prov: number, won: boolean, retinueHp: Map<number, number>, retinueXp: Map<number, number>, garrisonHp: number[]): void {
  const p = state.provinces[prov];
  const prevOwner = p.owner;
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
  p.garrison = p.garrison.map((g, i) => ({ ...g, hp: garrisonHp[i] ?? g.hp })).filter((g) => g.hp > 0);
  state.acted = true;
  if (won) {
    p.garrison = [];
    p.owner = state.human;
    state.at = prov;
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
  } else {
    // Fall back to the nearest province of your own.
    note(state, `The attack on ${p.name} is thrown back.`);
  }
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

function checkWinner(state: EmpireState) {
  if (state.winner != null) return;
  const alive = state.powers.filter((p) => p.alive);
  if (!state.powers[state.human].alive) {
    state.winner = alive.find((p) => p.id !== state.human)?.id ?? -1;
    note(state, 'Your empire has fallen.');
  } else if (alive.length === 1) {
    state.winner = state.human;
    note(state, 'Every rival empire has fallen. The continent is yours.');
  }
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

/** One rival empire's season: collect, garrison, and perhaps attack. Returns an attack on the player's retinue to be fought, if any. */
export function aiSeason(state: EmpireState, pid: number, resolve: (att: { def: string; hp: number }[], p: Province) => { won: boolean; attHp: number[]; defHp: number[] }): EmpireState['threat'] {
  const pw = state.powers[pid];
  if (!pw.alive) return null;
  const inc = incomeOf(state, pid);
  pw.gold += inc.gold - inc.upkeep;
  pw.aether += inc.aether;
  const mine = provincesOf(state, pid);
  // Strengthen the frontier and the capital.
  const frontier = mine.filter((p) => p.neighbors.some((n) => state.provinces[n].owner !== pid)).sort((a, b) => provinceDefence(a) - provinceDefence(b));
  const tier = Math.min(4, 1 + Math.floor(state.turn / 10));
  for (const p of frontier.slice(0, 2)) {
    const def = tierUnit(pw.race, Math.max(1, tier - (rand(state.rng) < 0.5 ? 1 : 0)));
    const cost = recruitCost(state, pid, def);
    if (pw.gold >= cost + 40 && p.garrison.length < RETINUE_MAX) {
      pw.gold -= cost;
      p.garrison.push({ def, hp: unitDef(def).hp });
    }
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
  // Attack: the weakest neighbour within reach of the strongest frontier garrison.
  if (rand(state.rng) > 0.55 + Math.min(0.3, state.turn * 0.01)) return null;
  let best: { from: Province; to: Province; odds: number } | null = null;
  for (const from of frontier) {
    if (from.garrison.length < 3) continue;
    for (const n of from.neighbors) {
      const to = state.provinces[n];
      if (to.owner === pid) continue;
      const hero = to.owner === state.human && state.at === to.id ? forceStrength(state.retinue) : 0;
      const odds = forceStrength(from.garrison.slice(1)) / Math.max(1, provinceDefence(to) + hero);
      if (odds > 1.25 && (!best || odds > best.odds)) best = { from, to, odds };
    }
  }
  if (!best) return null;
  const force = best.from.garrison.splice(1);
  // Attacking the province your retinue holds: you fight it yourself.
  if (best.to.owner === state.human && state.at === best.to.id) {
    note(state, `${pw.name} attacks ${best.to.name}, where your hero stands!`);
    return { from: best.from.id, power: pid, units: force };
  }
  const r = resolve(force, best.to);
  best.to.garrison = best.to.garrison.map((g, i) => ({ ...g, hp: r.defHp[i] ?? g.hp })).filter((g) => g.hp > 0);
  const survivors = force.map((u, i) => ({ ...u, hp: r.attHp[i] ?? u.hp })).filter((u) => u.hp > 0);
  if (r.won) {
    const prev = best.to.owner;
    best.to.owner = pid;
    best.to.garrison = survivors;
    if (best.to.capital) best.to.capital = false;
    note(state, `${pw.name} takes ${best.to.name}${prev === state.human ? ' from you' : prev >= 0 ? ` from ${state.powers[prev].name}` : ''}.`);
    if (prev >= 0) checkPower(state, prev);
    if (prev === state.human && state.at === best.to.id) state.at = provincesOf(state, state.human)[0]?.id ?? state.at;
    checkWinner(state);
  } else {
    best.from.garrison.push(...survivors);
    if (best.to.owner === state.human) note(state, `${pw.name}’s attack on ${best.to.name} is beaten off.`);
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
  state.acted = false;
}

/** After defending the hero's province against `threat`: write back, and lose the province if beaten. */
export function settleDefense(state: EmpireState, won: boolean, retinueHp: Map<number, number>, retinueXp: Map<number, number>, garrisonHp: number[], attackersHp: number[]): void {
  const t = state.threat;
  if (!t) return;
  const p = state.provinces[state.at];
  state.retinue = state.retinue.filter((u) => {
    const hp = retinueHp.get(u.id) ?? u.hp;
    u.xp += retinueXp.get(u.id) ?? 0;
    u.hp = u.hero ? Math.max(1, hp) : hp;
    return u.hero || hp > 0;
  });
  p.garrison = p.garrison.map((g, i) => ({ ...g, hp: garrisonHp[i] ?? g.hp })).filter((g) => g.hp > 0);
  const pw = state.powers[t.power];
  if (won) {
    note(state, `${pw.name}’s attack on ${p.name} is broken against your lines.`);
  } else {
    p.owner = t.power;
    p.garrison = t.units.map((u, i) => ({ ...u, hp: attackersHp[i] ?? u.hp })).filter((u) => u.hp > 0);
    const wasCapital = p.capital;
    p.capital = false;
    note(state, `${p.name} falls to ${pw.name}. Your hero escapes with what is left of the retinue.`);
    const home = provincesOf(state, state.human).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
    if (home) state.at = home.id;
    if (wasCapital) checkPower(state, state.human);
    else if (!home) checkPower(state, state.human);
    checkWinner(state);
  }
  state.threat = null;
}
