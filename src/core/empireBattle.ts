/**
 * Empire battles are fought with the ordinary tactical rules: this builds a
 * tiny world (three hexes wide, the province's terrain, a walled town if the
 * province is fortified) holding the two forces, so createBattle, the battle
 * AI and the battle screen work unchanged.
 */
import { STARTING_SPELL } from './data/spells';
import { emptyThreads } from './mapgen';
import { makeRng } from './rng';
import type { City, GameState, Player, Unit } from './types';
import { NEUTRAL } from './types';
import type { Engagement } from './engagement';
import { heroStats, gainHeroXp, type HeroData } from './heroes';
import { NEUTRAL_POWER, type EmpireState, type Province } from './empire';

export interface Fighter {
  def: string;
  hp: number;
  xp?: number;
  hero?: HeroData;
  /** Retinue id, to write the result back. */
  rid?: number;
}

export interface StagedBattle {
  state: GameState;
  e: Engagement;
  /** Unit ids in the staged world, in the order the fighters were given. */
  attackers: number[];
  defenders: number[];
}

const W = 3;
const H = 3;
const ATT_TILE = 3;
const DEF_TILE = 4;

function fakePlayer(es: EmpireState, id: number, hero?: HeroData): Player {
  const pw = es.powers[id];
  const casting = 20 + (hero ? heroStats(hero).casting : 0);
  return {
    id, name: pw.name, title: '', race: pw.race, color: pw.color, isAI: pw.isAI, alive: true, gold: pw.gold, mana: pw.aether, taxRate: 1,
    threads: emptyThreads(), knownSpells: id === es.human ? [STARTING_SPELL] : [], researching: null, research: 0,
    castingSkill: casting, castingLeft: casting, ascendantId: null, unbound: 0, capitalId: null,
    explored: [[], [], []], visible: [[], [], []], revealed: [[], [], []], ai: null, companionOffer: null, greatWork: -1,
    reputation: 50, vault: [], income: { gold: 0, mana: 0, lore: 0, upkeepGold: 0, upkeepMana: 0 },
  };
}

/** Stage a fight for province `prov`: `att` attacks `def`, who hold it. */
export function stageBattle(es: EmpireState, prov: Province, attOwner: number, att: Fighter[], defOwner: number, def: Fighter[]): StagedBattle {
  const n = W * H;
  const terrain = Array(n).fill(prov.terrain);
  // The fight takes place in the province's own world: darkness below, the open aether above.
  const pl = (prov.plane ?? 0) as 0 | 1 | 2;
  const plane = (id: 0 | 1 | 2) => ({ id, terrain: id === pl ? terrain : Array(n).fill(id === 0 ? 'grass' : id === 1 ? 'cavern' : 'starglass'), site: Array(n).fill(-1), rail: Array(n).fill(0) });
  const players: Player[] = es.powers.map((pw) => fakePlayer(es, pw.id, pw.id === es.human ? es.retinue.find((u) => u.hero)?.hero : undefined));
  const state = {
    version: 5, seed: es.seed, rng: makeRng(es.seed * 31 + es.turn * 977 + prov.id * 13 + 1), width: W, height: H,
    planes: [plane(0), plane(1), plane(2)], players, cities: {}, armies: {}, units: {}, sites: {}, seams: [], nextId: 1, turn: es.turn,
    currentPlayer: attOwner === NEUTRAL_POWER ? 0 : attOwner, nextTide: 999, events: [], winner: null, companionsHired: [], diplomacy: {}, proposals: [],
    settings: { mapWidth: W, mapHeight: H, difficulty: 1 },
  } as GameState;
  const owner = (o: number) => (o === NEUTRAL_POWER ? NEUTRAL : o);
  const make = (f: Fighter, o: number): number => {
    const id = state.nextId++;
    const u: Unit = { id, def: f.def, owner: owner(o), hp: f.hp, xp: f.xp ?? 0, moves: 0 };
    if (f.hero) {
      u.hero = f.hero;
      u.name = f.hero.name;
      if (o !== NEUTRAL_POWER) state.players[o].ascendantId = id;
    }
    state.units[id] = u;
    return id;
  };
  const attackers = att.map((f) => make(f, attOwner));
  const defenders = def.map((f) => make(f, defOwner));
  const attArmy = state.nextId++;
  state.armies[attArmy] = { id: attArmy, owner: owner(attOwner), plane: pl, tile: ATT_TILE, units: attackers, crossedTurn: 0, dest: null, sleeping: false, guard: false } as GameState['armies'][number];
  let defArmy: number | null = null;
  if (defenders.length) {
    defArmy = state.nextId++;
    state.armies[defArmy] = { id: defArmy, owner: owner(defOwner), plane: pl, tile: DEF_TILE, units: defenders, crossedTurn: 0, dest: null, sleeping: false, guard: false } as GameState['armies'][number];
  }
  let cityId: number | null = null;
  const walls = prov.buildings.includes('bastion') ? 'walls' : prov.buildings.includes('fort') || prov.capital ? 'palisade' : null;
  if (walls) {
    cityId = state.nextId++;
    const race = defOwner === NEUTRAL_POWER ? es.powers[0].race : es.powers[defOwner].race;
    const city: City = { id: cityId, name: prov.name, owner: owner(defOwner), plane: pl, tile: DEF_TILE, race, pop: 4, buildings: [walls], queue: [], stored: 0, founded: 0, conqueredTurn: 0, isCapital: false, riot: 0, coastal: false };
    state.cities[cityId] = city;
  }
  const e: Engagement = { attackerArmyId: attArmy, attacker: owner(attOwner), defender: owner(defOwner), plane: pl, tile: DEF_TILE, fromPlane: pl, fromTile: ATT_TILE, defenderArmyId: defArmy, cityId, siteId: null };
  return { state, e, attackers, defenders };
}

/** Write a fight's hit points, experience and hero levels back onto the fighters. */
export function battleResults(staged: StagedBattle, hp: Record<number, number>, xp: Record<number, number>): { attHp: number[]; defHp: number[]; attXp: number[] } {
  const attHp = staged.attackers.map((id) => hp[id] ?? 0);
  const defHp = staged.defenders.map((id) => hp[id] ?? 0);
  const attXp = staged.attackers.map((id) => xp[id] ?? 0);
  for (const id of [...staged.attackers, ...staged.defenders]) {
    const u = staged.state.units[id];
    if (u?.hero && (hp[id] ?? 0) > 0) gainHeroXp(null, u, (xp[id] ?? 0) * 2);
  }
  return { attHp, defHp, attXp };
}
