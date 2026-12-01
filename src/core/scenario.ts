/**
 * The scenario editor's edits, each checked against the rules so a scenario
 * is always playable: terrain painted only where it leaves towns, armies and
 * sites standing; towns founded on land that can be settled; units placed
 * only where they can stand. And the setup of a finished scenario for play:
 * its objectives and deadline ride on the campaign machinery.
 */
import { TERRAIN, type PlaneId, type TerrainId } from './data/terrain';
import { RACES, RACE_IDS, type RaceId } from './data/races';
import { unitDef, hasAbility } from './data/units';
import { canUnitStand } from './movement';
import { createCity, transferCity } from './cities';
import { armyAt, cityAt, createArmy, createUnit, gridOf, removeUnit, unitMaxHp, citiesOf } from './state';
import { MAX_STACK, NEUTRAL, type City, type GameState } from './types';
import { updateAllVision } from './vision';
import { validateState } from './validate';
import { ALL_RULES, startCampaignState, type Objective } from './campaign';

export interface ScenarioMeta {
  id: string;
  title: string;
  briefing: string;
  /** What wins it (none: the ordinary game, conquest or the Great Work). */
  objectives: Objective[];
  deadline?: number;
}

/** Paint a hex. Returns what is in the way, or null when done. */
export function paintTerrain(state: GameState, plane: PlaneId, tile: number, terrain: TerrainId): string | null {
  const T = TERRAIN[terrain];
  if (!T || T.plane !== plane) return 'That ground belongs to another world.';
  const city = cityAt(state, plane, tile);
  if (city && (T.water || !T.settle)) return `${city.name} stands here: towns need ground that can be settled.`;
  const army = armyAt(state, plane, tile);
  if (army && army.units.some((id) => !canUnitStand(unitDef(state.units[id].def), T))) return 'An army stands here that could not.';
  const site = state.planes[plane].site[tile];
  if (site >= 0) {
    const s = state.sites[site];
    if (s && (s.kind === 'wreck' ? !T.water : T.water || T.move == null)) return `${s.name} lies here.`;
  }
  state.planes[plane].terrain[tile] = terrain;
  // Towns beside the hex may have gained or lost the sea.
  const grid = gridOf(state);
  for (const t of [tile, ...grid.neighbors(tile)]) {
    const c = cityAt(state, plane, t);
    if (c) c.coastal = grid.neighbors(c.tile).some((n) => TERRAIN[state.planes[plane].terrain[n]].water === true);
  }
  return null;
}

/** The people who would found a town here: the owner's, or the world's own for an independent one. */
function townRace(state: GameState, plane: PlaneId, owner: number): RaceId {
  if (owner !== NEUTRAL) return state.players[owner].race;
  return RACE_IDS.find((r) => RACES[r].plane === plane) ?? 'albion';
}

/** Found a town. Its owner's first town becomes their capital. */
export function placeCity(state: GameState, plane: PlaneId, tile: number, owner: number): string | null {
  const T = TERRAIN[state.planes[plane].terrain[tile]];
  if (!T.settle) return 'Towns need ground that can be settled.';
  if (cityAt(state, plane, tile)) return 'There is a town here already.';
  const grid = gridOf(state);
  if (grid.neighbors(tile).some((n) => cityAt(state, plane, n))) return 'Too close to another town.';
  if (state.planes[plane].site[tile] >= 0) return 'A site lies here.';
  const army = armyAt(state, plane, tile);
  if (army && army.owner !== owner) return 'Another Power’s army stands here.';
  const first = owner !== NEUTRAL && state.players[owner].capitalId == null;
  createCity(state, {
    owner, race: townRace(state, plane, owner), plane, tile, pop: first ? 4 : 3, capital: first,
    buildings: first ? ['palisade', 'barracks'] : owner === NEUTRAL ? ['palisade'] : [],
  });
  return null;
}

/** Hand a town to another Power (or make it independent). */
export function setCityOwner(state: GameState, city: City, owner: number): string | null {
  if (city.owner === owner) return null;
  if (city.owner !== NEUTRAL && citiesOf(state, city.owner).length <= 1) return 'Every Power needs at least one town.';
  const army = armyAt(state, city.plane, city.tile);
  if (army && army.owner !== owner) return 'An army of another Power holds it.';
  transferCity(state, city, owner);
  city.conqueredTurn = -1;
  return null;
}

/** Raze a town (an army standing in it stays where it is). */
export function removeCity(state: GameState, city: City): string | null {
  if (city.owner !== NEUTRAL) {
    const rest = citiesOf(state, city.owner).filter((c) => c.id !== city.id).sort((a, b) => b.pop - a.pop);
    if (!rest.length) return 'Every Power needs at least one town.';
    const p = state.players[city.owner];
    if (p.capitalId === city.id) {
      rest[0].isCapital = true;
      p.capitalId = rest[0].id;
    }
  }
  delete state.cities[city.id];
  return null;
}

/** Add a unit to the stack on a hex (or start one there). */
export function addUnit(state: GameState, plane: PlaneId, tile: number, owner: number, defId: string): string | null {
  const d = unitDef(defId);
  const T = TERRAIN[state.planes[plane].terrain[tile]];
  if (!canUnitStand(d, T)) return `${d.name} cannot stand on ${T.name.toLowerCase()}.`;
  if (d.plane != null && d.plane !== plane) return `${d.name} belongs to another world.`;
  if (hasAbility(d, 'ascendant') || hasAbility(d, 'companion')) return 'Luminaries and Companions cannot be placed.';
  const city = cityAt(state, plane, tile);
  if (city && city.owner !== owner) return `${city.name} belongs to another Power.`;
  let army = armyAt(state, plane, tile);
  if (army && army.owner !== owner) return 'Another Power’s army stands here.';
  if (army && army.units.length >= MAX_STACK) return `A stack holds ${MAX_STACK} at most.`;
  const u = createUnit(state, defId, owner);
  u.hp = unitMaxHp(u);
  if (army) army.units.push(u.id);
  else {
    army = createArmy(state, owner, plane, tile, [u.id]);
    if (owner === NEUTRAL) army.guard = true;
  }
  return null;
}

/** Take the last unit off the stack on a hex (never a Luminary). */
export function removeUnitAt(state: GameState, plane: PlaneId, tile: number): string | null {
  const army = armyAt(state, plane, tile);
  if (!army) return 'There is no army here.';
  const ids = army.units.filter((id) => !state.players.some((p) => p.ascendantId === id));
  if (!ids.length) return 'A Luminary cannot be removed.';
  removeUnit(state, ids[ids.length - 1]);
  return null;
}

/** Is it ready to play? The problems in plain words (none if it is). */
export function scenarioProblems(state: GameState, meta: ScenarioMeta): string[] {
  const out: string[] = [];
  if (!meta.title.trim()) out.push('Give the scenario a title.');
  if (!state.players.some((p) => !p.isAI)) out.push('At least one Power must be played by a person.');
  for (const p of state.players) if (p.capitalId == null) out.push(`${p.name} has no town.`);
  for (const o of meta.objectives) {
    if ('player' in o && !state.players[o.player]?.isAI) out.push(`An objective must name a Power played by the AI: “${o.text}”.`);
    if (o.kind === 'cities' && !(o.count > 0)) out.push('Hold how many towns?');
    if (o.kind === 'survive' && !(o.turn > 1)) out.push('Survive until which season?');
  }
  out.push(...validateState(state).map((e) => `Internal: ${e}`));
  return out;
}

/** A copy of the scenario, set up to be played from its first season. */
export function startScenario(state: GameState, meta: ScenarioMeta): GameState {
  const s: GameState = structuredClone(state);
  s.turn = 1;
  s.currentPlayer = 0;
  s.winner = null;
  for (const p of s.players) {
    p.explored = p.explored.map((a) => a.map(() => 0));
    p.visible = p.visible.map((a) => a.map(() => 0));
  }
  updateAllVision(s);
  delete s.campaign;
  s.scenario = { title: meta.title, briefing: meta.briefing };
  if (meta.objectives.length) {
    startCampaignState(s, { campaign: 'scenario', chapter: meta.id, rules: ALL_RULES, objectives: structuredClone(meta.objectives), deadline: meta.deadline, title: meta.title });
  }
  return s;
}
