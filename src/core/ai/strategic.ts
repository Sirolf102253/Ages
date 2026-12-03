/**
 * Strategic AI. Written as a generator: whenever it starts a battle it yields
 * the Engagement; the caller resolves it (auto-resolve, or a tactical battle if
 * a human is involved), applies the outcome, and resumes the AI. It also yields
 * each completed move so a renderer can animate it.
 */
import { BUILDINGS, cityTier } from '../data/buildings';
import { TERRAIN, PLANE_IDS, type PlaneId } from '../data/terrain';
import { buildableUnits, hasAbility, isCargo, isShooter, raceUnits, unitDef, unitPower, TRANSPORT_CAPACITY, type UnitDef } from '../data/units';
import { SPELLS, UNIVERSAL_THREAD } from '../data/spells';
import { castStrategic, enqueue, enterSeam, foundCity, isForbidden, moveArmy, moveUnits, researchable, rushBuy, setResearch, setTax, strategicCastProblem } from '../actions';
import { buildingProblem, settleProblem, unitProblem, itemCost } from '../cities';
import { cityYields, playerIncome, rushCost } from '../economy';
import { applyBattleOutcome, type Engagement } from '../engagement';
import { companionCost, hireCompanion } from '../companions';
import { GREAT_WORK_SPELL, keystonesHeld } from '../greatwork';
import { costField, findPath, pathFromField, stackCanStand } from '../movement';
import { aiDiplomacy } from '../diplomacy';
import { aiDevelopHero, aiEquip } from '../heroes';
import { cityWallLevel, MAX_WALL_DAMAGE } from '../siege';
import { rules } from '../campaign';
import { factionHas, TEMPERAMENT } from '../data/factions';
import { autoResolve, estimateOdds } from '../combat/battleAI';
import { rand } from '../rng';
import { armiesOf, armyAt, armyMoves, armyUnits, atWar, cityAt, citiesOf, gridOf, seamAt, seamOtherPlane, siteAt } from '../state';
import type { Army, City, GameState, Player, Site } from '../types';
import { MAX_STACK, NEUTRAL } from '../types';

// ───────────────────────── across the water ─────────────────────────

/** Land masses of a world: a component id for every hex a regiment could walk (−1 for water and the impassable). */
const massCache = new Map<string, Int32Array>();
/**
 * With `open`, the roads as they stand: a neutral guard on a pass walls it off
 * like the sea does, so the land beyond counts as across the water until it is cleared.
 */
function landMasses(state: GameState, plane: PlaneId, open = false): Int32Array {
  const key = `${state.seed}:${plane}:${state.turn}:${open}`;
  const hit = massCache.get(key);
  if (hit) return hit;
  const grid = gridOf(state);
  const terr = state.planes[plane].terrain;
  const out = new Int32Array(grid.size).fill(-1);
  const guarded = new Uint8Array(grid.size);
  if (open) for (const a of Object.values(state.armies)) if (a.plane === plane && a.owner === NEUTRAL && a.guard) guarded[a.tile] = 1;
  const walk = (t: number) => !TERRAIN[terr[t]].water && TERRAIN[terr[t]].move != null && !guarded[t];
  let id = 0;
  for (let t = 0; t < grid.size; t++) {
    if (out[t] >= 0 || !walk(t)) continue;
    const q = [t];
    out[t] = id;
    while (q.length) for (const n of grid.neighbors(q.pop()!)) if (out[n] < 0 && walk(n)) {
      out[n] = id;
      q.push(n);
    }
    id++;
  }
  if (massCache.size > 24) massCache.delete(massCache.keys().next().value!);
  massCache.set(key, out);
  return out;
}

const isTroopship = (state: GameState, a: Army) => armyUnits(state, a).some((u) => hasAbility(unitDef(u.def), 'transport'));
const cargoOf = (state: GameState, a: Army) => armyUnits(state, a).filter((u) => isCargo(unitDef(u.def)));
const onWater = (state: GameState, a: Army) => !!TERRAIN[state.planes[a.plane].terrain[a.tile]].water;

/** Cities this Power would march on (at war, known), on the army's world. */
function warTargets(state: GameState, p: Player, plane: PlaneId): City[] {
  return Object.values(state.cities).filter((c) => c.plane === plane && atWar(state, p.id, c.owner) && p.explored[plane][c.tile]);
}

/**
 * A land army with nothing to fight on its own land mass while there is
 * something across the water: it wants a ship.
 */
function wantsFerry(state: GameState, p: Player, army: Army): boolean {
  return army.units.length <= TRANSPORT_CAPACITY && needsShip(state, p, army);
}

/** As wantsFerry, whatever the army's size: too big for one ship, it must go in parties. */
function needsShip(state: GameState, p: Player, army: Army): boolean {
  // Fliers go along with the rest (they need no room aboard); ships and settlers have their own business.
  const units = armyUnits(state, army);
  if (onWater(state, army) || units.some((u) => hasAbility(unitDef(u.def), 'naval') || hasAbility(unitDef(u.def), 'settler')) || !units.some((u) => isCargo(unitDef(u.def)))) return false;
  const mass = landMasses(state, army.plane, true);
  const here = mass[army.tile];
  if (here < 0) return false;
  // Orders that name towns across the water send it there, whatever else is at hand.
  const goals = p.ai?.goals?.map((id) => state.cities[id]).filter((c) => c && c.plane === army.plane && c.owner !== p.id && atWar(state, p.id, c.owner));
  if (goals?.length) return !goals.some((c) => mass[c.tile] === here) && goals.some((c) => mass[c.tile] >= 0);
  const targets = warTargets(state, p, army.plane);
  if (!targets.length || targets.some((c) => mass[c.tile] === here)) return false;
  return targets.some((c) => mass[c.tile] >= 0);
}

/** Is any of this Power's land cut off from every city it would fight? */
function islandBound(state: GameState, p: Player): boolean {
  return armiesOf(state, p.id).some((a) => !cityAt(state, a.plane, a.tile) && wantsFerry(state, p, a))
    || citiesOf(state, p.id).some((c) => {
      const mass = landMasses(state, c.plane, true);
      const t = warTargets(state, p, c.plane);
      return t.length > 0 && !t.some((x) => mass[x.tile] === mass[c.tile]);
    });
}

/** A water hex next to `tile` that `army` can reach, nearest first. */
function waterBeside(state: GameState, army: Army, tile: number, cost: Float64Array): number {
  const terr = state.planes[army.plane].terrain;
  let best = -1;
  for (const n of gridOf(state).neighbors(tile)) {
    if (!TERRAIN[terr[n]].water || !isFinite(cost[n])) continue;
    const a = armyAt(state, army.plane, n);
    if (a && a.id !== army.id) continue;
    if (best < 0 || cost[n] < cost[best]) best = n;
  }
  return best;
}

/** An empty troopship: go to the regiments waiting on the shore. */
function* actFerry(state: GameState, p: Player, ship: Army): Generator<AIStep, void, void> {
  // Garrisons don't board: their parties come down to the quay.
  const waiting = armiesOf(state, p.id).filter((a) => a.plane === ship.plane && !cityAt(state, a.plane, a.tile) && wantsFerry(state, p, a));
  if (!waiting.length) return;
  const { cost, prev } = costField(state, ship, { allowAttack: false });
  let goal = -1;
  for (const a of waiting) {
    const w = waterBeside(state, ship, a.tile, cost);
    if (w >= 0 && (goal < 0 || cost[w] < cost[goal])) goal = w;
  }
  if (goal < 0 || goal === ship.tile) return;
  const path = pathFromField(prev, ship.tile, goal);
  if (path?.length) yield* resolveMove(state, ship.id, path);
}

/** The nearest free shore hex an army could wait on for a ship (-1 if none). */
function quayFor(state: GameState, army: Army): number {
  const grid = gridOf(state);
  const terr = state.planes[army.plane].terrain;
  const shore = (t: number) => !TERRAIN[terr[t]].water && grid.neighbors(t).some((n) => TERRAIN[terr[n]].water);
  const { cost } = costField(state, army, { allowAttack: false });
  let goal = -1;
  for (let t = 0; t < grid.size; t++) if (t !== army.tile && isFinite(cost[t]) && shore(t) && !armyAt(state, army.plane, t) && !cityAt(state, army.plane, t) && (goal < 0 || cost[t] < cost[goal])) goal = t;
  return goal;
}

/** Regiments wanting a ship: board one alongside, or wait on the nearest shore. */
function* actBoard(state: GameState, p: Player, army: Army): Generator<AIStep, void, void> {
  const grid = gridOf(state);
  for (const n of grid.neighbors(army.tile)) {
    const ship = armyAt(state, army.plane, n);
    if (ship && ship.owner === p.id && isTroopship(state, ship) && cargoOf(state, ship).length + army.units.length <= TRANSPORT_CAPACITY && ship.units.length + army.units.length <= MAX_STACK) {
      yield* resolveMove(state, army.id, [n]);
      return;
    }
  }
  const terr = state.planes[army.plane].terrain;
  const shore = (t: number) => !TERRAIN[terr[t]].water && grid.neighbors(t).some((n) => TERRAIN[terr[n]].water);
  if (shore(army.tile)) return;
  const { cost, prev } = costField(state, army, { allowAttack: false });
  let goal = -1;
  for (let t = 0; t < grid.size; t++) if (isFinite(cost[t]) && shore(t) && !armyAt(state, army.plane, t) && (goal < 0 || cost[t] < cost[goal])) goal = t;
  if (goal < 0) return;
  const path = pathFromField(prev, army.tile, goal);
  if (path?.length) yield* resolveMove(state, army.id, path);
}

/**
 * An empty troopship keeps one transport and two escorts at most: a fleet
 * that piles up in one stack has no room left aboard for the regiments.
 */
function* splitFleet(state: GameState, fleet: Army): Generator<AIStep, void, void> {
  const units = armyUnits(state, fleet);
  const ship = units.find((u) => hasAbility(unitDef(u.def), 'transport'));
  if (!ship) return;
  const escorts = units.filter((u) => u !== ship && !hasAbility(unitDef(u.def), 'transport')).slice(0, 2);
  const leaving = units.filter((u) => u !== ship && !escorts.includes(u) && u.moves > 0).map((u) => u.id);
  if (!leaving.length) return;
  const terr = state.planes[fleet.plane].terrain;
  const spot = gridOf(state).neighbors(fleet.tile).find((n) => TERRAIN[terr[n]].water && !armyAt(state, fleet.plane, n) && !cityAt(state, fleet.plane, n));
  if (spot == null) return;
  const r = moveUnits(state, fleet.id, leaving, spot);
  if ('stop' in r && r.stop === 'engage' && r.engagement) yield { type: 'battle', engagement: r.engagement };
}

/** An army too big for one ship, with its war across the water: a party of four goes down to the quay. */
function* sendParty(state: GameState, army: Army): Generator<AIStep, void, void> {
  const party = armyUnits(state, army).filter((u) => u.moves > 0).sort((a, b) => unitPower(unitDef(b.def), b.hp) - unitPower(unitDef(a.def), a.hp)).slice(0, TRANSPORT_CAPACITY).map((u) => u.id);
  if (party.length < 2) return;
  const quay = quayFor(state, { ...army, units: party } as Army);
  if (quay < 0) return;
  const r = moveUnits(state, army.id, party, quay);
  if ('stop' in r && r.stop === 'engage' && r.engagement) yield { type: 'battle', engagement: r.engagement };
}

/** A loaded convoy: sail for a landing near the nearest city across the water (or storm it from the sea). */
function* actConvoy(state: GameState, p: Player, convoy: Army): Generator<AIStep, void, void> {
  const mass = landMasses(state, convoy.plane, true);
  const grid = gridOf(state);
  const terr = state.planes[convoy.plane].terrain;
  const targets = warTargets(state, p, convoy.plane).filter((c) => mass[c.tile] >= 0);
  if (!targets.length) return;
  const { cost } = costField(state, convoy);
  const cargoPower = cargoOf(state, convoy).reduce((n, u) => n + unitPower(unitDef(u.def)), 0);
  // Landing places: shore hexes near a target, on its land mass.
  let goal = -1;
  let gScore = Infinity;
  for (const c of targets) {
    const assault = grid.neighbors(c.tile).some((n) => TERRAIN[terr[n]].water) && estimateOdds(cargoPower, defensePower(state, c.plane, c.tile)) > 0.65;
    // A beach near the town; an inland town is marched on from the nearest one.
    const spots = assault ? [c.tile] : grid.within(c.tile, 8).filter((t) => mass[t] === mass[c.tile] && t !== c.tile && !armyAt(state, convoy.plane, t) && !cityAt(state, convoy.plane, t) && grid.neighbors(t).some((n) => TERRAIN[terr[n]].water));
    for (const t of spots) {
      if (!isFinite(cost[t])) continue;
      const score = cost[t] + grid.distance(t, c.tile) * 2 + (c.owner === NEUTRAL ? 4 : 0) - (p.ai?.goals?.includes(c.id) ? 12 : 0);
      if (score < gScore) {
        gScore = score;
        goal = t;
      }
    }
  }
  if (goal < 0) return;
  const path = findPath(state, convoy, goal);
  if (path?.path.length) yield* resolveMove(state, convoy.id, path.path);
}

/** What the AI generator yields: battles to resolve, and moves to (optionally) animate. */
export type AIStep =
  | { type: 'battle'; engagement: Engagement }
  | { type: 'move'; armyId: number; plane: PlaneId; tiles: number[] };

export function armyPower(state: GameState, army: Army): number {
  let p = 0;
  for (const u of armyUnits(state, army)) {
    const d = unitDef(u.def);
    if (hasAbility(d, 'settler')) continue;
    p += unitPower(d, u.hp, u.xp >= 60 ? 3 : u.xp >= 30 ? 2 : u.xp >= 12 ? 1 : 0);
  }
  return p;
}

function defensePower(state: GameState, plane: PlaneId, tile: number, damage?: number): number {
  const a = armyAt(state, plane, tile);
  let p = a ? armyPower(state, a) : 0;
  const c = cityAt(state, plane, tile);
  // Battered walls count for less.
  if (c) p *= 1 + Math.max(0, cityYields(state, c).defense - (cityWallLevel(c.buildings) ? 3 * (damage ?? c.siege?.damage ?? 0) : 0)) * 0.12;
  const t = TERRAIN[state.planes[plane].terrain[tile]];
  p *= 1 + t.defense * 0.06;
  return p;
}

function empirePower(state: GameState, pid: number): number {
  let p = 0;
  for (const a of armiesOf(state, pid)) p += armyPower(state, a);
  return p;
}

// ───────────────────────── economy ─────────────────────────

function manageEconomy(state: GameState, p: Player): void {
  const cities = citiesOf(state, p.id);
  const maxUnrest = Math.max(0, ...cities.map((c) => cityYields(state, c).unrest));
  const inc = playerIncome(state, p);
  const net = inc.gold - inc.upkeepGold;
  if (maxUnrest >= 60 && p.taxRate > 0) setTax(state, p.id, p.taxRate - 1);
  else if ((net < 2 || p.gold < 40) && maxUnrest < 35 && p.taxRate < 2) setTax(state, p.id, p.taxRate + 1);
  else if (net > 25 && p.gold > 300 && p.taxRate > 1) setTax(state, p.id, p.taxRate - 1);

  if (p.companionOffer && p.gold >= companionCost(state, p.id) + 60) hireCompanion(state, p.id);

  if (!p.researching) {
    const opts = researchable(state, p.id);
    if (opts.length) {
      const score = (id: string) => {
        const s = SPELLS[id];
        let v = 100 / (s.research + 20);
        if (s.strategic?.type === 'summon') v *= 1.6;
        if (s.combat?.type === 'damage') v *= 1.4;
        if (s.combat && 'all' in s.combat && s.combat.all) v *= 1.3;
        if (s.thread !== UNIVERSAL_THREAD) v *= 1 + p.threads[s.thread] * 0.15;
        if (s.id === GREAT_WORK_SPELL) v *= state.turn >= 30 && keystonesHeld(state, p.id) > 0 ? 40 : 0.05;
        return v;
      };
      opts.sort((a, b) => score(b.id) - score(a.id));
      setResearch(state, p.id, opts[0].id);
    }
  }
}

function bestUnitFor(state: GameState, city: City, wantRanged: boolean | null): UnitDef | null {
  // Regiments only: a nation's own ships (Undermere's packets, say) are built by the fleet rules.
  const opts = raceUnits(city.race).filter((d) => !hasAbility(d, 'settler') && !hasAbility(d, 'naval') && unitProblem(city, d, rules(state)) == null);
  if (!opts.length) return null;
  let pool = opts;
  if (wantRanged != null) {
    const f = opts.filter((d) => isShooter(d) === wantRanged);
    if (f.length) pool = f;
  }
  pool.sort((a, b) => b.tier - a.tier || unitPower(b) / b.cost - unitPower(a) / a.cost);
  return pool[0];
}

const BUILD_PRIORITY = ['palisade', 'granary', 'shrine', 'archery', 'workshop', 'market', 'station', 'library', 'navalyard', 'stables', 'temple', 'academy', 'spire', 'walls', 'wonder'];

function bestShipFor(state: GameState, city: City): UnitDef | null {
  const ships = buildableUnits(city.race).filter((d) => d.race === 'navy' && !hasAbility(d, 'transport') && unitProblem(city, d, rules(state)) == null);
  ships.sort((a, b) => b.tier - a.tier);
  return ships[0] ?? null;
}

function fleetPower(state: GameState, pid: number): number {
  let p = 0;
  for (const a of armiesOf(state, pid)) if (armyUnits(state, a).every((u) => hasAbility(unitDef(u.def), 'naval'))) p += armyPower(state, a);
  return p;
}

function goodSettleSpots(state: GameState, plane: PlaneId): number {
  const grid = gridOf(state);
  let n = 0;
  for (let t = 0; t < grid.size; t += 3) if (settleProblem(state, plane, t) == null) n++;
  return n;
}

function manageCities(state: GameState, p: Player): void {
  const cities = citiesOf(state, p.id);
  const inc = playerIncome(state, p);
  const net = inc.gold - inc.upkeepGold;
  const power = empirePower(state, p.id);
  const fleet = fleetPower(state, p.id);
  const desired = (40 + state.turn * 9) * (p.ai?.aggression ?? 0.7) * (1 + cities.length * 0.15);
  const settlersOut = Object.values(state.units).filter((u) => u.owner === p.id && hasAbility(unitDef(u.def), 'settler')).length
    + cities.reduce((n, c) => n + c.queue.filter((q) => q.kind === 'unit' && hasAbility(unitDef(q.id), 'settler')).length, 0);
  const temper = TEMPERAMENT[p.race];
  // Cut off by the sea: yards and troopships come first.
  const boundByWater = rules(state).navy && islandBound(state, p);
  // Count the ships, not the fleets they have gathered into.
  const ferries = Object.values(state.units).filter((u) => u.owner === p.id && hasAbility(unitDef(u.def), 'transport')).length
    + cities.reduce((n, c) => n + c.queue.filter((q) => q.kind === 'unit' && hasAbility(unitDef(q.id), 'transport')).length, 0);
  const wantFerries = boundByWater ? Math.min(3, 1 + Math.floor(armiesOf(state, p.id).filter((a) => wantsFerry(state, p, a)).length / 2)) : 0;
  const targetCities = Math.min(10, Math.round((2 + Math.floor(state.turn / 10)) * temper.expansion));

  for (const city of cities) {
    if (city.queue.length > 0) continue;
    const y = cityYields(state, city);
    const threatened = enemiesNear(state, p.id, city.plane, city.tile, 5) > defensePower(state, city.plane, city.tile) * 0.8;
    const garrison = armyAt(state, city.plane, city.tile);
    const gCount = garrison && garrison.owner === p.id ? garrison.units.length : 0;

    if (!threatened && cities.length + settlersOut < targetCities && city.pop >= 3 && settlersOut < 2 && goodSettleSpots(state, city.plane) > 0) {
      const settler = raceUnits(city.race).find((d) => hasAbility(d, 'settler'));
      if (settler && enqueue(state, p.id, city.id, { kind: 'unit', id: settler.id }).ok) continue;
    }

    // Warships keep the sea; they do not take towns, so they do not count against the regiments wanted.
    const wantUnits = threatened || gCount === 0 || (power - fleet < desired && (net > 1 || p.gold > 150));
    let building: string | null = null;
    // Each faction reaches first for what it values.
    for (const id of [...temper.favour, ...BUILD_PRIORITY.filter((x) => !temper.favour.includes(x))]) {
      if (buildingProblem(city, id, rules(state)) != null) continue;
      if (id === 'granary' && city.pop > y.maxPop - 2) continue;
      if (id === 'walls' && !threatened && cityTier(city.pop) < 3) continue;
      if (id === 'station' && cities.filter((c) => c.plane === city.plane).length < 2) continue;
      if (id === 'navalyard' && ((state.turn < 12 && !boundByWater) || cities.filter((c) => c.buildings.includes('navalyard')).length >= 1 + Math.floor(cities.length / 4))) continue;
      if (BUILDINGS[id].upkeep > 0 && net < 3 && id !== 'market') continue;
      building = id;
      break;
    }
    if (!wantUnits && building) {
      enqueue(state, p.id, city.id, { kind: 'building', id: building });
      continue;
    }
    // Troopships for regiments cut off by the sea.
    if (ferries < wantFerries && city.buildings.includes('navalyard')) {
      const ship = buildableUnits(city.race).find((d) => hasAbility(d, 'transport') && unitProblem(city, d, rules(state)) == null);
      if (ship && enqueue(state, p.id, city.id, { kind: 'unit', id: ship.id }).ok) continue;
    }
    if (boundByWater && city.coastal && !cities.some((c) => c.buildings.includes('navalyard') || c.queue.some((q) => q.id === 'navalyard')) && buildingProblem(city, 'navalyard', rules(state)) == null) {
      if (enqueue(state, p.id, city.id, { kind: 'building', id: 'navalyard' }).ok) continue;
    }
    // Coastal yards keep a modest fleet afloat.
    if (!threatened && city.buildings.includes('navalyard') && fleet < power * 0.25) {
      const ship = bestShipFor(state, city);
      if (ship && net > ship.upkeepGold && enqueue(state, p.id, city.id, { kind: 'unit', id: ship.id }).ok) continue;
    }
    const rangedCount = garrison ? armyUnits(state, garrison).filter((u) => isShooter(unitDef(u.def))).length : 0;
    const unit = bestUnitFor(state, city, rangedCount < gCount / 3);
    if (unit && (net > unit.upkeepGold || threatened || gCount === 0 || (p.gold > 150 && power - fleet < desired))) {
      enqueue(state, p.id, city.id, { kind: 'unit', id: unit.id });
    } else if (building) enqueue(state, p.id, city.id, { kind: 'building', id: building });
    else if (unit) enqueue(state, p.id, city.id, { kind: 'unit', id: unit.id });
  }

  // Rush purchases when rich.
  for (const city of cities) {
    const item = city.queue[0];
    if (!item) continue;
    const cost = rushCost(itemCost(item, p.race), city.stored);
    const threatened = enemiesNear(state, p.id, city.plane, city.tile, 4) > 0;
    if (cost > 0 && p.gold - cost > (threatened ? 20 : 160) && city.stored > 0) rushBuy(state, p.id, city.id);
  }
}

function enemiesNear(state: GameState, pid: number, plane: PlaneId, tile: number, radius: number): number {
  const grid = gridOf(state);
  let pow = 0;
  for (const a of Object.values(state.armies)) {
    if (a.owner === pid || a.plane !== plane || a.guard) continue;
    // Powers at peace may still turn on us; keep a wary eye on them.
    if (grid.distance(a.tile, tile) <= radius) pow += armyPower(state, a) * (atWar(state, pid, a.owner) ? 1 : 0.3);
  }
  return pow;
}

// ───────────────────────── magic ─────────────────────────

function castSpells(state: GameState, p: Player): void {
  if (p.ascendantId == null) return;
  const cities = citiesOf(state, p.id);
  // The Great Work comes before everything else.
  if (p.knownSpells.includes(GREAT_WORK_SPELL) && p.greatWork < 0 && !strategicCastProblem(state, p.id, GREAT_WORK_SPELL, {})) {
    castStrategic(state, p.id, GREAT_WORK_SPELL, {});
  }
  if (p.greatWork >= 0) return; // all casting skill goes to the ritual
  for (const id of p.knownSpells) {
    const s = SPELLS[id];
    if (s.kind !== 'strategic' || !s.strategic) continue;
    const reserve = 25;
    if (p.mana < s.mana + reserve) continue;
    const eff = s.strategic;
    if (eff.type === 'summon') {
      const cap = cities.find((c) => c.isCapital) ?? cities[0];
      if (cap && !strategicCastProblem(state, p.id, id, { cityId: cap.id })) castStrategic(state, p.id, id, { cityId: cap.id });
    } else if (eff.type === 'healArmy') {
      for (const a of armiesOf(state, p.id)) {
        const units = armyUnits(state, a);
        const missing = units.reduce((m, u) => m + (unitDef(u.def).hp - u.hp), 0);
        if (missing >= 12 && !strategicCastProblem(state, p.id, id, { armyId: a.id })) {
          castStrategic(state, p.id, id, { armyId: a.id });
          break;
        }
      }
    } else if (eff.type === 'bounty') {
      const c = cities.sort((a, b) => b.pop - a.pop)[0];
      if (c && !strategicCastProblem(state, p.id, id, { cityId: c.id })) castStrategic(state, p.id, id, { cityId: c.id });
    }
  }
}

// ───────────────────────── armies ─────────────────────────

interface Target {
  tile: number;
  value: number;
  power: number;
  kind: 'city' | 'army' | 'site' | 'explore' | 'seam' | 'settle' | 'home' | 'siege' | 'join';
}

function* resolveMove(state: GameState, armyId: number, path: number[]): Generator<AIStep, number | null, void> {
  const plane = state.armies[armyId]?.plane;
  const r = moveArmy(state, armyId, path);
  if (r.steps > 0 && plane != null) yield { type: 'move', armyId, plane, tiles: path.slice(0, r.steps) };
  if (r.stop === 'engage' && r.engagement) {
    yield { type: 'battle', engagement: r.engagement };
    return state.armies[armyId] ? armyId : null;
  }
  return state.armies[r.armyId] ? r.armyId : null;
}

function gatherTargets(state: GameState, p: Player, army: Army): Target[] {
  const out: Target[] = [];
  const plane = army.plane;
  const explored = p.explored[plane];
  const visible = p.visible[plane];
  // Anyone working the Great Work must be stopped.
  const threat = (owner: number) => (owner >= 0 && owner !== p.id && state.players[owner].greatWork >= 0 ? 2.5 : 1) * (p.ai?.focus?.includes(owner) ? 2.5 : 1);
  const siteValue = (s: Site) => (s.kind === 'keystone' ? 300 : s.kind === 'ruin' ? (s.looted ? 10 : 45 + s.level * 15) : 60 + s.yield * 6) * threat(s.owner);
  for (const c of Object.values(state.cities)) {
    if (c.plane !== plane || !atWar(state, p.id, c.owner) || !explored[c.tile]) continue;
    const w = p.ai?.goals?.includes(c.id) ? Math.max(2.5, threat(c.owner)) * 1.6 : threat(c.owner);
    out.push({ tile: c.tile, value: ((c.owner === NEUTRAL ? 90 : 120) + c.pop * 10 + (c.isCapital ? 60 : 0)) * w, power: defensePower(state, plane, c.tile), kind: 'city' });
  }
  for (const a of Object.values(state.armies)) {
    if (a.plane !== plane || !atWar(state, p.id, a.owner)) continue;
    if (cityAt(state, plane, a.tile)) continue;
    const site = siteAt(state, plane, a.tile);
    if (site) {
      if (!explored[a.tile]) continue;
      // An enemy squatting on our own site is worth driving off too.
      const v = site.owner === p.id ? (site.kind === 'keystone' ? 260 : 60) : siteValue(site);
      out.push({ tile: a.tile, value: v, power: defensePower(state, plane, a.tile), kind: 'site' });
    } else if (visible[a.tile] && !a.guard) {
      out.push({ tile: a.tile, value: 30 + armyPower(state, a) * 0.3 + (state.players[a.owner]?.ascendantId != null && a.units.includes(state.players[a.owner].ascendantId!) ? 80 : 0), power: defensePower(state, plane, a.tile), kind: 'army' });
    }
  }
  for (const s of Object.values(state.sites)) {
    if (s.plane !== plane || !explored[s.tile] || armyAt(state, plane, s.tile)) continue;
    if (s.kind === 'ruin' ? !s.looted : s.owner !== p.id && atWar(state, p.id, s.owner)) out.push({ tile: s.tile, value: s.kind === 'keystone' ? siteValue(s) : 35 + s.yield * 4, power: 0, kind: 'site' });
  }
  return out;
}

function frontier(state: GameState, p: Player, plane: PlaneId): number[] {
  const grid = gridOf(state);
  const exp = p.explored[plane];
  const out: number[] = [];
  for (let t = 0; t < grid.size; t++) {
    if (!exp[t]) continue;
    if (grid.neighbors(t).some((n) => !exp[n])) out.push(t);
  }
  return out;
}

/**
 * A guard or an enemy regiment barring the only road to an enemy town on this
 * land: the first one met on the shortest walk there (-1 if the road is open
 * or nothing we could fight blocks it).
 */
function blockerInTheWay(state: GameState, p: Player, army: Army, field: Float64Array): number {
  const mass = landMasses(state, army.plane);
  const here = mass[army.tile];
  if (here < 0) return -1;
  const goals = new Set(warTargets(state, p, army.plane).filter((c) => mass[c.tile] === here && !isFinite(field[c.tile])).map((c) => c.tile));
  if (!goals.size) return -1;
  const grid = gridOf(state);
  const prev = new Int32Array(grid.size).fill(-2);
  prev[army.tile] = -1;
  const q = [army.tile];
  let hit = -1;
  for (let i = 0; i < q.length && hit < 0; i++) {
    for (const n of grid.neighbors(q[i])) {
      if (prev[n] !== -2 || mass[n] !== here) continue;
      prev[n] = q[i];
      if (goals.has(n)) {
        hit = n;
        break;
      }
      q.push(n);
    }
  }
  let gate = -1;
  for (let t = hit; t >= 0 && t !== army.tile; t = prev[t]) {
    const a = armyAt(state, army.plane, t);
    if (a && a.owner !== p.id && (a.owner === NEUTRAL || atWar(state, p.id, a.owner)) && isFinite(field[t])) gate = t;
  }
  return gate;
}

/** Power of our other armies camped next to a town, with moves left to storm it. */
function besiegers(state: GameState, pid: number, army: Army, town: City): number {
  const grid = gridOf(state);
  let pow = 0;
  for (const a of armiesOf(state, pid)) if (a.id !== army.id && a.plane === town.plane && grid.distance(a.tile, town.tile) === 1 && armyMoves(state, a) > 0) pow += armyPower(state, a);
  return pow;
}

/** The cheapest free hex next to a town to camp on (-1 if none can be reached). */
function campTile(state: GameState, army: Army, tile: number, field: Float64Array): number {
  const grid = gridOf(state);
  let best = -1;
  for (const n of grid.neighbors(tile)) {
    if (!isFinite(field[n])) continue;
    const there = armyAt(state, army.plane, n);
    if (there && there.id !== army.id && (there.owner !== army.owner || there.units.length + army.units.length > MAX_STACK)) continue;
    if (cityAt(state, army.plane, n) || seamAt(state, army.plane, n)) continue;
    if (best < 0 || field[n] < field[best]) best = n;
  }
  return best;
}

function chooseTarget(state: GameState, p: Player, army: Army, field: Float64Array): Target | null {
  const myPower = armyPower(state, army);
  const maxMoves = Math.max(2, unitDefsMinMoves(state, army));
  const hasAsc = p.ascendantId != null && army.units.includes(p.ascendantId);
  const minOdds = hasAsc ? 0.8 : 0.62 - (p.ai?.aggression ?? 0.7) * 0.12;
  let best: Target | null = null;
  let bestScore = 0;
  const consider = (t: Target, score: number) => {
    if (score > bestScore) {
      best = t;
      bestScore = score;
    }
  };
  for (const t of gatherTargets(state, p, army)) {
    const cost = field[t.tile];
    if (!isFinite(cost)) continue;
    const town = t.kind === 'city' ? cityAt(state, army.plane, t.tile) : undefined;
    // Our other armies camped round a town storm it after us, one after another.
    const allies = town ? besiegers(state, p.id, army, town) : 0;
    const odds = t.power > 0 ? estimateOdds(myPower + allies * 0.6, t.power) : 1;
    const turns = cost / maxMoves;
    if (odds >= minOdds) {
      consider(t, (t.value * odds * odds) / (1 + turns));
      continue;
    }
    // A town too strong to storm may still be invested: camp beside it while the
    // guns batter its walls and hunger thins its garrison, and the rest join.
    // Not in the Tsardom's lands, where General Winter thins a camp faster than hunger thins a garrison.
    if (!town || hasAsc || (town.owner >= 0 && factionHas(state.players[town.owner].race, 'general_winter'))) continue;
    const walls = cityWallLevel(town.buildings);
    if (!walls && !allies) continue;
    const battered = defensePower(state, army.plane, t.tile, MAX_WALL_DAMAGE) * 0.9;
    const siegeOdds = estimateOdds(myPower + allies * 0.6, battered);
    if (siegeOdds < minOdds - 0.05) continue;
    // Not with a relieving army about that would catch us in the open.
    const relief = enemiesNear(state, p.id, army.plane, t.tile, 3) - (armyAt(state, army.plane, t.tile)?.owner === town.owner ? armyPower(state, armyAt(state, army.plane, t.tile)!) : 0);
    if (relief > myPower + allies * 0.5) continue;
    const camp = campTile(state, army, t.tile, field);
    if (camp < 0) continue;
    consider({ tile: camp, value: t.value, power: 0, kind: 'siege' }, (t.value * 0.6 * siegeOdds * siegeOdds) / (1 + field[camp] / maxMoves));
  }
  // Exploration
  const fr = frontier(state, p, army.plane);
  if (fr.length) {
    let bt = -1;
    let bc = Infinity;
    for (const t of fr) {
      const c = field[t] + rand(state.rng) * 4;
      if (c > 0 && c < bc) {
        bc = c;
        bt = t;
      }
    }
    if (bt >= 0) consider({ tile: bt, value: 18, power: 0, kind: 'explore' }, 18 / (1 + bc / maxMoves));
  }
  // Clear whatever bars the road to the enemy.
  const gate = blockerInTheWay(state, p, army, field);
  if (gate >= 0) {
    const power = defensePower(state, army.plane, gate);
    const odds = estimateOdds(myPower, power);
    if (odds >= minOdds) consider({ tile: gate, value: 90, power, kind: 'army' }, (90 * odds * odds) / (1 + field[gate] / maxMoves));
  }
  // A small band with nothing better to do joins a bigger one: an army in one
  // piece takes towns that the same troops in three pieces never would.
  const grid = gridOf(state);
  for (const a of armiesOf(state, p.id)) {
    if (a.id === army.id || a.plane !== army.plane || a.units.length + army.units.length > MAX_STACK || !isFinite(field[a.tile])) continue;
    if (cityAt(state, a.plane, a.tile) || grid.distance(a.tile, army.tile) > 14 || wantsFerry(state, p, a)) continue;
    const pow = armyPower(state, a);
    if (pow <= myPower || armyUnits(state, a).some((u) => hasAbility(unitDef(u.def), 'settler') || hasAbility(unitDef(u.def), 'naval'))) continue;
    consider({ tile: a.tile, value: 24, power: 0, kind: 'join' }, (24 * Math.min(2, pow / Math.max(1, myPower)) ** 0.5) / (1 + field[a.tile] / maxMoves));
  }
  // Seams to other planes
  // Where the orders point: the world of the towns they name, or else of the rivals they name.
  const goals = p.ai?.goals?.map((id) => state.cities[id]).filter((c) => c && c.owner !== p.id);
  const soughtIn = (plane: PlaneId) => goals?.length
    ? goals.some((c) => c.plane === plane)
    : !!p.ai?.focus?.some((f) => Object.values(state.cities).some((c) => c.owner === f && c.plane === plane));
  const focusHere = soughtIn(army.plane);
  // An army fresh through a Rift gives the new world a fair look before it turns back.
  const fresh = army.crossedTurn >= 0 && state.turn - army.crossedTurn < 12;
  for (const s of state.seams) {
    if (!s.planes.includes(army.plane) || s.closing) continue;
    const c = field[s.tile];
    if (!isFinite(c)) continue;
    const other = seamOtherPlane(s, army.plane);
    const otherDest = armyAt(state, other, s.tile);
    if (otherDest && otherDest.owner === p.id) continue;
    // No road if the far side is water, or a hex of a Power we are at peace with.
    if (!stackCanStand(state, army.units, TERRAIN[state.planes[other].terrain[s.tile]]) || isForbidden(state, p.id, other, s.tile)) continue;
    const sought = !focusHere && soughtIn(other) ? 45 : 0;
    // Nor away from the world its orders point to.
    if (!sought && (fresh || focusHere)) continue;
    const unexplored = p.explored[other].filter((x) => !x).length / p.explored[other].length;
    const v = 12 + unexplored * 14 + (state.turn > 25 ? 8 : 0) + sought;
    consider({ tile: s.tile, value: v, power: 0, kind: 'seam' }, v / (1 + c / maxMoves));
  }
  return best;
}

function unitDefsMinMoves(state: GameState, army: Army): number {
  let m = Infinity;
  for (const u of armyUnits(state, army)) m = Math.min(m, unitDef(u.def).moves);
  return m === Infinity ? 0 : m;
}

function bestSettleSpot(state: GameState, p: Player, army: Army, field: Float64Array): number {
  const grid = gridOf(state);
  let best = -1;
  let bestScore = 0;
  const exp = p.explored[army.plane];
  for (let t = 0; t < grid.size; t++) {
    if (!isFinite(field[t]) || !exp[t]) continue;
    if (settleProblem(state, army.plane, t) != null) continue;
    const terr = state.planes[army.plane].terrain;
    let food = 0;
    for (const n of grid.within(t, 1)) food += TERRAIN[terr[n]].food + TERRAIN[terr[n]].prod * 0.5;
    if (enemiesNear(state, p.id, army.plane, t, 3) > 0) continue;
    const score = food / (1 + field[t] / 16);
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

function* actSettler(state: GameState, p: Player, army: Army): Generator<AIStep, void, void> {
  if (settleProblem(state, army.plane, army.tile) == null) {
    foundCity(state, army.id);
    return;
  }
  const { cost, prev } = costField(state, army, { allowAttack: false });
  const spot = bestSettleSpot(state, p, army, cost);
  if (spot < 0) return;
  const path = pathFromField(prev, army.tile, spot);
  if (!path) return;
  const id = yield* resolveMove(state, army.id, path);
  const a = id != null ? state.armies[id] : undefined;
  if (a && a.tile === spot) foundCity(state, a.id);
}

function* actField(state: GameState, p: Player, army: Army): Generator<AIStep, void, void> {
  // Wounded ascendant retreats home.
  const hasAsc = p.ascendantId != null && army.units.includes(p.ascendantId);
  if (hasAsc) {
    const asc = state.units[p.ascendantId!];
    if (asc.hp < unitDef(asc.def).hp * 0.5 && p.capitalId != null) {
      const cap = state.cities[p.capitalId];
      if (cap.plane === army.plane && cap.tile !== army.tile) {
        const path = findPath(state, army, cap.tile, { allowAttack: false });
        if (path) yield* resolveMove(state, army.id, path.path);
        return;
      }
      if (cap.tile === army.tile && cap.plane === army.plane) return;
    }
  }
  // Defend threatened cities nearby.
  const grid = gridOf(state);
  for (const c of citiesOf(state, p.id)) {
    if (c.plane !== army.plane || grid.distance(c.tile, army.tile) > 6 || c.tile === army.tile) continue;
    const threat = enemiesNear(state, p.id, c.plane, c.tile, 3);
    if (threat > defensePower(state, c.plane, c.tile)) {
      const g = armyAt(state, c.plane, c.tile);
      if (g && g.units.length + army.units.length > MAX_STACK) continue;
      const path = findPath(state, army, c.tile, { allowAttack: false });
      if (path) {
        yield* resolveMove(state, army.id, path.path);
        return;
      }
    }
  }
  // Hold a siege until the walls are down (or we're strong enough to storm them).
  for (const c of Object.values(state.cities)) {
    if (c.plane !== army.plane || grid.distance(c.tile, army.tile) !== 1 || !atWar(state, p.id, c.owner) || !cityWallLevel(c.buildings)) continue;
    const odds = estimateOdds(armyPower(state, army) + besiegers(state, p.id, army, c) * 0.6, defensePower(state, c.plane, c.tile));
    if (odds < 0.72 && (c.siege?.damage ?? 0) < 0.6 && enemiesNear(state, p.id, army.plane, army.tile, 3) <= defensePower(state, c.plane, c.tile) * 1.1 + armyPower(state, army) * 0.5) return;
  }
  // Seam crossing intent.
  const seam = seamAt(state, army.plane, army.tile);
  const mem = p.ai!;
  if (seam && mem.targets[army.id] === 'seam' && army.crossedTurn !== state.turn) {
    delete mem.targets[army.id];
    const r = enterSeam(state, army.id);
    if ('stop' in r) {
      if (r.stop === 'engage' && r.engagement) {
        yield { type: 'battle', engagement: r.engagement };
        return;
      }
    }
  }
  const cur = state.armies[army.id];
  if (!cur || armyMoves(state, cur) <= 0) return;
  const { cost, prev } = costField(state, cur);
  const target = chooseTarget(state, p, cur, cost);
  if (!target) return;
  if (target.kind === 'seam') mem.targets[cur.id] = 'seam';
  const path = pathFromField(prev, cur.tile, target.tile);
  if (!path || path.length === 0) {
    if (target.kind === 'seam' && cur.tile === target.tile && cur.crossedTurn !== state.turn) {
      const r = enterSeam(state, cur.id);
      if ('stop' in r && r.stop === 'engage' && r.engagement) yield { type: 'battle', engagement: r.engagement };
    }
    return;
  }
  const id = yield* resolveMove(state, cur.id, path);
  if (id != null && target.kind === 'seam') {
    const a = state.armies[id];
    if (a && a.tile === target.tile && armyMoves(state, a) > 0 && a.crossedTurn !== state.turn) {
      delete mem.targets[id];
      const r = enterSeam(state, id);
      if ('stop' in r && r.stop === 'engage' && r.engagement) yield { type: 'battle', engagement: r.engagement };
    }
  }
}

function* manageGarrisons(state: GameState, p: Player): Generator<AIStep, void, void> {
  for (const city of citiesOf(state, p.id)) {
    const g = armyAt(state, city.plane, city.tile);
    if (!g || g.owner !== p.id) continue;
    const units = armyUnits(state, g);
    const settlers = units.filter((u) => hasAbility(unitDef(u.def), 'settler'));
    // Send settlers off on their own.
    for (const s of settlers) {
      if (s.moves <= 0) continue;
      const tmp = { ...g, units: [s.id] } as Army;
      const { cost } = costField(state, tmp, { allowAttack: false });
      const spot = bestSettleSpot(state, p, tmp, cost);
      if (spot >= 0) {
        const r = moveUnits(state, g.id, [s.id], spot);
        if ('stop' in r && r.stop === 'engage' && r.engagement) yield { type: 'battle', engagement: r.engagement };
      }
    }
    const g2 = armyAt(state, city.plane, city.tile);
    if (!g2 || g2.owner !== p.id) continue;
    const threat = enemiesNear(state, p.id, city.plane, city.tile, 5);
    const keep = (city.isCapital ? 2 : 1) + (threat > 0 ? 2 : 0);
    const combat = armyUnits(state, g2).filter((u) => !hasAbility(unitDef(u.def), 'settler'));
    if (combat.length <= keep + 1) continue;
    // Keep the cheapest units home; the rest form a field army.
    combat.sort((a, b) => unitPower(unitDef(a.def), a.hp) - unitPower(unitDef(b.def), b.hp));
    const leaving = combat.slice(keep).filter((u) => u.moves > 0).map((u) => u.id);
    if (leaving.length < 2) continue;
    const ascHome = p.ascendantId != null && leaving.includes(p.ascendantId);
    const tmp = { ...g2, units: leaving } as Army;
    const { cost } = costField(state, tmp);
    const target = chooseTarget(state, p, tmp, cost);
    // Nothing to fight on this shore, but something across the water (or orders that point there): down to the quay for a ship.
    const party = { ...g2, units: leaving.slice(0, TRANSPORT_CAPACITY) } as Army;
    const ordered = !!p.ai?.goals?.length && (!target || !['city', 'army', 'siege'].includes(target.kind));
    if (!target || (ordered && rules(state).navy && wantsFerry(state, p, party))) {
      if (party.units.length < 2 || !rules(state).navy || !wantsFerry(state, p, party)) continue;
      const quay = quayFor(state, party);
      if (quay < 0) continue;
      const r = moveUnits(state, g2.id, party.units, quay);
      if ('stop' in r && r.stop === 'engage' && r.engagement) yield { type: 'battle', engagement: r.engagement };
      continue;
    }
    if (ascHome && target.kind === 'explore') continue;
    const r = moveUnits(state, g2.id, leaving, target.tile);
    if ('stop' in r) {
      if (target.kind === 'seam') p.ai!.targets[r.armyId] = 'seam';
      if (r.stop === 'engage' && r.engagement) yield { type: 'battle', engagement: r.engagement };
    }
  }
}

function* mergeStragglers(state: GameState, p: Player): Generator<AIStep, void, void> {
  const grid = gridOf(state);
  const armies = armiesOf(state, p.id).filter((a) => !cityAt(state, a.plane, a.tile));
  for (const a of armies) {
    if (!state.armies[a.id] || a.units.length > 2 || armyMoves(state, a) <= 0) continue;
    if (armyUnits(state, a).some((u) => hasAbility(unitDef(u.def), 'settler') || hasAbility(unitDef(u.def), 'naval')) || wantsFerry(state, p, a)) continue;
    // Land with land: ships kept apart have room for regiments, and a party waiting for one stays small enough to board.
    const near = armies.find((b) => b.id !== a.id && state.armies[b.id] && b.plane === a.plane && grid.distance(a.tile, b.tile) <= 3 && a.units.length + b.units.length <= MAX_STACK
      && !armyUnits(state, b).some((u) => hasAbility(unitDef(u.def), 'naval')) && !wantsFerry(state, p, b));
    if (!near) continue;
    const path = findPath(state, a, near.tile, { allowAttack: false });
    if (path && path.turns[path.turns.length - 1] === 0) yield* resolveMove(state, a.id, path.path);
  }
}

export function* aiTurn(state: GameState, pid: number): Generator<AIStep, void, void> {
  const p = state.players[pid];
  if (!p.alive || !p.ai) return;
  aiDiplomacy(state, p);
  for (const u of Object.values(state.units)) if (u.owner === pid && u.hero && (u.hero.attrPoints || u.hero.skillPoints)) aiDevelopHero(state.rng, u.hero);
  aiEquip(state, pid);
  manageEconomy(state, p);
  manageCities(state, p);
  castSpells(state, p);
  yield* manageGarrisons(state, p);
  yield* mergeStragglers(state, p);
  // The strongest move first: they lead an assault, and the rest follow it up.
  const ids = armiesOf(state, pid).map((a) => [a.id, armyPower(state, a)] as const).sort((x, y) => y[1] - x[1]).map((x) => x[0]);
  for (const id of ids) {
    if (state.winner != null) return;
    const a = state.armies[id];
    if (!a || armyMoves(state, a) <= 0) continue;
    const city = cityAt(state, a.plane, a.tile);
    if (city && city.owner === pid) continue; // garrisons handled above
    if (armyUnits(state, a).some((u) => hasAbility(unitDef(u.def), 'settler'))) {
      yield* actSettler(state, p, a);
    } else if (isTroopship(state, a)) {
      if (cargoOf(state, a).length) yield* actConvoy(state, p, a);
      else {
        yield* splitFleet(state, a);
        if (state.armies[id]) yield* actFerry(state, p, a);
      }
    } else if (wantsFerry(state, p, a)) {
      yield* actBoard(state, p, a);
    } else if (rules(state).navy && a.units.length > TRANSPORT_CAPACITY && needsShip(state, p, a)) {
      yield* sendParty(state, a);
    } else {
      yield* actField(state, p, a);
    }
  }
  // Clean memory of dead armies.
  for (const k of Object.keys(p.ai.targets)) if (!state.armies[Number(k)]) delete p.ai.targets[Number(k)];
}

/** Run an AI turn headlessly, auto-resolving every battle. */
export function runAITurn(state: GameState, pid: number): void {
  const gen = aiTurn(state, pid);
  let guard = 0;
  for (let step = gen.next(); !step.done && guard++ < 2000; step = gen.next()) {
    if (step.value.type !== 'battle') continue;
    const e = step.value.engagement;
    if (!state.armies[e.attackerArmyId]) continue;
    const o = autoResolve(state, e);
    applyBattleOutcome(state, e, o);
  }
}

export function planesWithPresence(state: GameState, pid: number): PlaneId[] {
  return PLANE_IDS.filter((pl) => armiesOf(state, pid).some((a) => a.plane === pl) || citiesOf(state, pid).some((c) => c.plane === pl));
}
