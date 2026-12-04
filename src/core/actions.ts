/**
 * Player commands. The UI and the AI both go through these functions; each
 * validates its input and returns a result instead of throwing.
 */
import { BUILDINGS } from './data/buildings';
import type { PlaneId } from './data/terrain';
import { PLANE_IDS } from './data/terrain';
import { SPELLS, THREAD_INFO, UNIVERSAL_THREAD, threadRequirement, type SpellDef } from './data/spells';
import { hasAbility, isCargo, unitDef } from './data/units';
import { buildingProblem, createCity, itemCost, settleProblem, unitProblem } from './cities';
import { inDomain, rushCost } from './economy';
import { applyBattleOutcome, makeEngagement, resolveSharedTile, visitSite, type Engagement } from './engagement';
import { armyStepCost, canEmbark, canLandOn, findPath, isFleet, stackCanStand } from './movement';
import { armyDefs, armyAt, armyMoves, atPeace, atWar, armyOfUnit, cityAt, createArmy, createUnit, gridOf, pushEvent, removeUnit, seamAt, seamOtherPlane, terrainAt } from './state';
import type { Army, GameState, QueueItem } from './types';
import { MAX_STACK } from './types';
import { updateVision } from './vision';
import { beginGreatWork, keystonesHeld } from './greatwork';
import { rules } from './campaign';

export type ActionResult<T = unknown> = { ok: true; value?: T } | { ok: false; reason: string };

const fail = (reason: string): ActionResult<never> => ({ ok: false, reason });

export interface MoveResult {
  steps: number;
  stop: 'arrived' | 'noMoves' | 'blocked' | 'engage' | 'merged' | 'captured';
  engagement?: Engagement;
  armyId: number;
}

/** Is there an army or city of someone `owner` is at war with on this hex? */
export function isHostile(state: GameState, owner: number, plane: PlaneId, tile: number): boolean {
  const a = armyAt(state, plane, tile);
  if (a && atWar(state, owner, a.owner)) return true;
  const c = cityAt(state, plane, tile);
  return !!c && atWar(state, owner, c.owner);
}

/** Is this hex held by a Power `owner` is at peace with (so it may not be entered)? */
export function isForbidden(state: GameState, owner: number, plane: PlaneId, tile: number): boolean {
  const a = armyAt(state, plane, tile);
  if (a && atPeace(state, owner, a.owner)) return true;
  const c = cityAt(state, plane, tile);
  return !!c && atPeace(state, owner, c.owner);
}

/** Move an army along a path (tiles excluding its current tile). */
export function moveArmy(state: GameState, armyId: number, path: number[]): MoveResult {
  const trail: number[] = [];
  const r = moveArmyRaw(state, armyId, path, trail);
  if (r.engagement) r.engagement.trail = trail;
  if (r.stop !== 'engage' && r.stop !== 'merged' && r.stop !== 'captured') {
    const a = state.armies[r.armyId];
    if (a) r.armyId = resolveSharedTile(state, a, trail).id;
  }
  return r;
}

/**
 * Move along a path; a move cut short on a friendly army's hex (passing
 * through, then blocked) joins that army, or steps back if there is no room.
 */
function moveArmyRaw(state: GameState, armyId: number, path: number[], trail: number[]): MoveResult {
  const start = state.armies[armyId]?.tile;
  const r = moveArmyInner(state, armyId, path, trail);
  if (r.stop === 'engage' || r.stop === 'captured' || r.stop === 'merged') return r;
  const army = state.armies[r.armyId];
  if (!army) return r;
  const other = Object.values(state.armies).find((a) => a.id !== army.id && a.plane === army.plane && a.tile === army.tile);
  if (!other || other.owner !== army.owner) return r;
  if (other.units.length + army.units.length <= MAX_STACK) {
    other.units.push(...army.units);
    other.sleeping = false;
    delete state.armies[army.id];
    return { ...r, stop: 'merged', armyId: other.id };
  }
  // No room: back to the last hex where it stood alone (at worst, where it set out from).
  const alone = (t: number) => !Object.values(state.armies).some((a) => a.id !== army.id && a.plane === army.plane && a.tile === t);
  const back = [...trail.slice(0, -1).reverse(), ...(start != null ? [start] : [])].find(alone);
  if (back != null) army.tile = back;
  return r;
}

function moveArmyInner(state: GameState, armyId: number, path: number[], trail: number[]): MoveResult {
  const army = state.armies[armyId];
  if (!army) return { steps: 0, stop: 'blocked', armyId };
  trail.push(army.tile);
  const grid = gridOf(state);
  const owner = state.players[army.owner];
  let steps = 0;
  for (let i = 0; i < path.length; i++) {
    const tile = path[i];
    if (grid.distance(army.tile, tile) !== 1) return { steps, stop: 'blocked', armyId };
    if (armyMoves(state, army) <= 0) return { steps, stop: 'noMoves', armyId };
    const cost = armyStepCost(state, army, army.plane, army.tile, tile);
    if (isForbidden(state, army.owner, army.plane, tile)) return { steps, stop: 'blocked', armyId };
    const hostile = isHostile(state, army.owner, army.plane, tile);
    if (cost == null) {
      // Ships can't go ashore, but may bombard defenders on an adjacent shore hex.
      const bombard = hostile && isFleet(armyDefs(state, army)) && !!armyAt(state, army.plane, tile);
      if (bombard) return { steps, stop: 'engage', engagement: makeEngagement(state, army, army.plane, tile), armyId };
      // Not from a hex the convoy is only passing through (another fleet lies there).
      if (canLandOn(state, army, tile)) {
        if (Object.values(state.armies).some((a) => a.id !== army.id && a.plane === army.plane && a.tile === army.tile)) return { steps, stop: 'blocked', armyId };
        return goAshore(state, army, tile, hostile, steps);
      }
      const host = armyAt(state, army.plane, tile);
      if (host && canEmbark(state, army, host)) {
        // Boarding takes the rest of the troops' turn.
        for (const uid of army.units) state.units[uid].moves = 0;
        host.units.push(...army.units);
        host.sleeping = false;
        delete state.armies[army.id];
        if (owner) updateVision(state, owner);
        return { steps: steps + 1, stop: 'merged', armyId: host.id };
      }
      return { steps, stop: 'blocked', armyId };
    }

    if (hostile) {
      const defender = armyAt(state, army.plane, tile);
      const city = cityAt(state, army.plane, tile);
      if (!defender && city) {
        // Undefended city: walk in and take it.
        const eng = makeEngagement(state, army, army.plane, tile);
        applyEmptyCapture(state, eng);
        return { steps: steps + 1, stop: 'captured', armyId, engagement: eng };
      }
      return { steps, stop: 'engage', engagement: makeEngagement(state, army, army.plane, tile), armyId };
    }

    const friend = armyAt(state, army.plane, tile);
    const isLast = i === path.length - 1;
    const after = Math.max(0, armyMoves(state, army) - cost);
    if (friend && friend.id !== army.id && (isLast || after <= 0)) {
      if (friend.units.length + army.units.length > MAX_STACK) return { steps, stop: 'blocked', armyId };
      for (const uid of army.units) state.units[uid].moves = Math.max(0, state.units[uid].moves - cost);
      friend.units.push(...army.units);
      friend.sleeping = false;
      delete state.armies[army.id];
      if (owner) updateVision(state, owner);
      return { steps: steps + 1, stop: 'merged', armyId: friend.id };
    }

    for (const uid of army.units) state.units[uid].moves = Math.max(0, state.units[uid].moves - cost);
    army.tile = tile;
    trail.push(tile);
    steps++;
    visitSite(state, army);
    if (owner) updateVision(state, owner);
  }
  if (army.dest === army.tile) army.dest = null;
  return { steps, stop: 'arrived', armyId };
}

/**
 * Put a convoy's troops ashore on the adjacent `tile`: they leave the ships as
 * a new army, spending the rest of their turn. Onto a hostile hex this is an
 * amphibious assault fought by the troops alone. Troops that boarded this
 * turn (no movement left) must wait until the next.
 */
function goAshore(state: GameState, convoy: Army, tile: number, hostile: boolean, steps: number): MoveResult {
  const cargo = convoy.units.filter((uid) => isCargo(unitDef(state.units[uid].def)));
  if (cargo.some((uid) => state.units[uid].moves <= 0)) return { steps, stop: 'noMoves', armyId: convoy.id };
  const ashore = hostile ? undefined : armyAt(state, convoy.plane, tile);
  if (ashore && ashore.units.length + cargo.length > MAX_STACK) return { steps, stop: 'blocked', armyId: convoy.id };
  const owner = state.players[convoy.owner];
  convoy.units = convoy.units.filter((uid) => !cargo.includes(uid));
  convoy.dest = null;
  const party = createArmy(state, convoy.owner, convoy.plane, convoy.tile, cargo);
  party.crossedTurn = convoy.crossedTurn;
  if (hostile) {
    const city = cityAt(state, convoy.plane, tile);
    const eng = makeEngagement(state, party, convoy.plane, tile);
    eng.trail = [convoy.tile];
    if (!armyAt(state, convoy.plane, tile) && city) {
      for (const uid of cargo) state.units[uid].moves = 0;
      applyEmptyCapture(state, eng);
      return { steps: steps + 1, stop: 'captured', armyId: party.id, engagement: eng };
    }
    return { steps, stop: 'engage', engagement: eng, armyId: party.id };
  }
  for (const uid of cargo) state.units[uid].moves = 0;
  const friend = armyAt(state, convoy.plane, tile);
  if (friend) {
    friend.units.push(...cargo);
    delete state.armies[party.id];
    if (owner) updateVision(state, owner);
    return { steps: steps + 1, stop: 'merged', armyId: friend.id };
  }
  party.tile = tile;
  visitSite(state, party);
  if (owner) updateVision(state, owner);
  return { steps: steps + 1, stop: 'arrived', armyId: party.id };
}

/** Walking into an undefended enemy city takes it without a battle. */
function applyEmptyCapture(state: GameState, eng: Engagement) {
  applyBattleOutcome(state, eng, { attackerWon: true, hp: {}, xp: {}, rounds: 0 });
}

/** Path to a target and move as far as possible this turn; remembers destination. */
export function orderMove(state: GameState, armyId: number, target: number): MoveResult | ActionResult {
  const army = state.armies[armyId];
  if (!army) return fail('No such army');
  const res = findPath(state, army, target);
  if (!res) return fail('No path');
  army.dest = target;
  army.sleeping = false;
  return moveArmy(state, armyId, res.path);
}

/** Split `unitIds` out of an army into a new army on the same hex and move it. */
export function moveUnits(state: GameState, armyId: number, unitIds: number[], target: number): MoveResult | ActionResult {
  const army = state.armies[armyId];
  if (!army) return fail('No such army');
  if (unitIds.length === 0) return fail('No units selected');
  if (unitIds.length >= army.units.length) return orderMove(state, armyId, target);
  if (!unitIds.every((u) => army.units.includes(u))) return fail('Unit not in army');
  if (unitIds.some((u) => state.units[u].moves <= 0)) return fail('A selected unit has no movement left');
  army.units = army.units.filter((u) => !unitIds.includes(u));
  const split = createArmy(state, army.owner, army.plane, army.tile, [...unitIds]);
  split.crossedTurn = army.crossedTurn;
  const res = findPath(state, split, target);
  if (!res) {
    army.units.push(...unitIds);
    delete state.armies[split.id];
    return fail('No path');
  }
  const mr = moveArmy(state, split.id, res.path);
  if (mr.steps === 0 && mr.stop !== 'engage' && state.armies[split.id]) {
    army.units.push(...unitIds);
    delete state.armies[split.id];
    return fail('Cannot move there');
  }
  if (state.armies[split.id]) state.armies[split.id].dest = target;
  return mr;
}

/** Walk an army through the Seam it stands on. */
export function enterSeam(state: GameState, armyId: number): MoveResult | ActionResult {
  const army = state.armies[armyId];
  if (!army) return fail('No such army');
  const seam = seamAt(state, army.plane, army.tile);
  if (!seam) return fail('There is no Rift here');
  if (army.crossedTurn === state.turn) return fail('This army already crossed a Rift this turn');
  if (armyMoves(state, army) <= 0) return fail('No movement left');
  const to = seamOtherPlane(seam, army.plane);
  return shiftPlane(state, army, to, 4);
}

function shiftPlane(state: GameState, army: Army, to: PlaneId, cost: number): MoveResult | ActionResult {
  const t = terrainAt(state, to, army.tile);
  if (!stackCanStand(state, army.units, t)) return fail(`Some units cannot stand on ${t.name}`);
  if (isForbidden(state, army.owner, to, army.tile)) return fail('That hex is held by a Power you are at peace with');
  if (isHostile(state, army.owner, to, army.tile)) {
    const defender = armyAt(state, to, army.tile);
    const eng = makeEngagement(state, army, to, army.tile);
    if (!defender) {
      applyEmptyCapture(state, eng);
      army.crossedTurn = state.turn;
      return { steps: 1, stop: 'captured', armyId: army.id, engagement: eng };
    }
    return { steps: 0, stop: 'engage', engagement: eng, armyId: army.id };
  }
  const friend = armyAt(state, to, army.tile);
  for (const uid of army.units) state.units[uid].moves = Math.max(0, state.units[uid].moves - cost);
  army.crossedTurn = state.turn;
  if (friend) {
    if (friend.units.length + army.units.length > MAX_STACK) return fail('The army on the far side is too large to join');
    friend.units.push(...army.units);
    friend.crossedTurn = state.turn;
    delete state.armies[army.id];
    updateVision(state, state.players[friend.owner]);
    return { steps: 1, stop: 'merged', armyId: friend.id };
  }
  army.plane = to;
  army.dest = null;
  visitSite(state, army);
  updateVision(state, state.players[army.owner]);
  return { steps: 1, stop: 'arrived', armyId: army.id };
}

export function foundCity(state: GameState, armyId: number): ActionResult<number> {
  const army = state.armies[armyId];
  if (!army) return fail('No such army');
  const settlerId = army.units.find((u) => hasAbility(unitDef(state.units[u].def), 'settler'));
  if (settlerId == null) return fail('No colonists in this army');
  const prob = settleProblem(state, army.plane, army.tile);
  if (prob) return fail(prob);
  const settler = state.units[settlerId];
  const race = unitDef(settler.def).race;
  if (race === 'monster' || race === 'summon' || race === 'any' || race === 'navy' || race === 'companion') return fail('These colonists cannot found a city');
  const plane = army.plane;
  const tile = army.tile;
  removeUnit(state, settlerId);
  const city = createCity(state, { owner: army.owner, race, plane, tile, pop: 1.2 });
  pushEvent(state, { to: army.owner, kind: 'city-founded', text: `The city of ${city.name} has been founded.`, plane, tile });
  updateVision(state, state.players[army.owner]);
  return { ok: true, value: city.id };
}

export function queueProblem(state: GameState, cityId: number, item: QueueItem): string | null {
  const city = state.cities[cityId];
  if (!city) return 'No such city';
  if (item.kind === 'building') return buildingProblem(city, item.id, rules(state));
  return unitProblem(city, unitDef(item.id), rules(state));
}

export function enqueue(state: GameState, pid: number, cityId: number, item: QueueItem, front = false): ActionResult {
  const city = state.cities[cityId];
  if (!city || city.owner !== pid) return fail('Not your city');
  const prob = queueProblem(state, cityId, item);
  if (prob) return fail(prob);
  if (city.queue.length >= 6) return fail('Queue is full');
  if (front) {
    city.queue.unshift(item);
  } else city.queue.push(item);
  return { ok: true };
}

export function dequeue(state: GameState, pid: number, cityId: number, index: number): ActionResult {
  const city = state.cities[cityId];
  if (!city || city.owner !== pid) return fail('Not your city');
  if (index < 0 || index >= city.queue.length) return fail('Bad index');
  city.queue.splice(index, 1);
  // Drop items whose requirements vanished.
  city.queue = city.queue.filter((q) => q.kind !== 'building' || BUILDINGS[q.id].requires.every((r) => city.buildings.includes(r) || city.queue.some((x) => x.id === r) || city.buildings.some((b) => BUILDINGS[b].replaces === r)));
  return { ok: true };
}

export function rushBuy(state: GameState, pid: number, cityId: number): ActionResult {
  const city = state.cities[cityId];
  if (!city || city.owner !== pid) return fail('Not your city');
  const item = city.queue[0];
  if (!item) return fail('Nothing in production');
  const cost = rushCost(itemCost(item, state.players[city.owner]?.race), city.stored);
  const p = state.players[pid];
  if (cost <= 0) return fail('Already complete');
  if (p.gold < cost) return fail(`Need ${cost} gold`);
  p.gold -= cost;
  city.stored = itemCost(item, state.players[city.owner]?.race);
  return { ok: true };
}

export function setTax(state: GameState, pid: number, rate: number): ActionResult {
  if (rate < 0 || rate > 3) return fail('Bad rate');
  state.players[pid].taxRate = rate;
  return { ok: true };
}

export function researchProblem(state: GameState, pid: number, spellId: string): string | null {
  const p = state.players[pid];
  const s = SPELLS[spellId];
  if (!s) return 'Unknown spell';
  if (!rules(state).spells) return 'The Arcana are not yet known in this chapter';
  if (p.knownSpells.includes(spellId)) return 'Already known';
  if (s.thread !== UNIVERSAL_THREAD && p.threads[s.thread] < threadRequirement(s.tier)) return `Requires ${threadRequirement(s.tier)} points in ${THREAD_INFO[s.thread].name}`;
  if (s.thread !== UNIVERSAL_THREAD && p.threads[s.thread] === 0) return `You have no aptitude for ${THREAD_INFO[s.thread].name}`;
  return null;
}

export function researchable(state: GameState, pid: number): SpellDef[] {
  return Object.values(SPELLS).filter((s) => researchProblem(state, pid, s.id) === null).sort((a, b) => a.research - b.research);
}

export function setResearch(state: GameState, pid: number, spellId: string): ActionResult {
  const prob = researchProblem(state, pid, spellId);
  if (prob) return fail(prob);
  state.players[pid].researching = spellId;
  return { ok: true };
}

export interface StrategicTarget {
  armyId?: number;
  cityId?: number;
  plane?: PlaneId;
  tile?: number;
}

function castLocationOk(state: GameState, pid: number, plane: PlaneId, tile: number): boolean {
  const p = state.players[pid];
  if (inDomain(state, pid, plane, tile)) return true;
  if (p.ascendantId != null) {
    const a = armyOfUnit(state, p.ascendantId);
    if (a && a.plane === plane && gridOf(state).distance(a.tile, tile) <= 1) return true;
  }
  return false;
}

export function strategicCastProblem(state: GameState, pid: number, spellId: string, target: StrategicTarget): string | null {
  const p = state.players[pid];
  const s = SPELLS[spellId];
  if (!s || s.kind !== 'strategic') return 'Not a strategic spell';
  if (!rules(state).spells) return 'The Arcana are not yet known in this chapter';
  if (!p.knownSpells.includes(spellId)) return 'Spell not known';
  if (p.ascendantId == null) return 'Your Luminary is unbound';
  if (p.mana < s.mana) return 'Not enough aether';
  if (p.castingLeft < s.mana) return 'Casting skill exhausted this turn';
  if (s.stTarget === 'ownArmy') {
    const a = target.armyId != null ? state.armies[target.armyId] : undefined;
    if (!a || a.owner !== pid) return 'Choose one of your armies';
    if (!castLocationOk(state, pid, a.plane, a.tile)) return 'Target is outside your domain';
    if (s.strategic?.type === 'threadwalk') {
      if (target.plane == null || target.plane === a.plane) return 'Choose a destination plane';
      const t = terrainAt(state, target.plane, a.tile);
      if (!stackCanStand(state, a.units, t)) return `Some units cannot stand on ${t.name} there`;
      const other = armyAt(state, target.plane, a.tile);
      if (other && atPeace(state, pid, other.owner)) return 'The destination is held by a Power you are at peace with';
      if (other && other.owner !== pid) return 'The destination is occupied by an enemy';
      if (other && other.units.length + a.units.length > MAX_STACK) return 'The destination army is too large';
      if (cityAt(state, target.plane, a.tile) && cityAt(state, target.plane, a.tile)!.owner !== pid) return 'Cannot threadwalk into a foreign city';
    }
  } else if (s.stTarget === 'ownCity') {
    const c = target.cityId != null ? state.cities[target.cityId] : undefined;
    if (!c || c.owner !== pid) return 'Choose one of your cities';
    if (s.strategic?.type === 'summon') {
      const g = armyAt(state, c.plane, c.tile);
      const need = s.strategic.count;
      if (g && g.units.length + need > MAX_STACK) return 'The garrison is full';
    }
  } else if (s.stTarget === 'tile') {
    if (target.plane == null || target.tile == null) return 'Choose a location';
  }
  if (s.strategic?.type === 'greatwork') {
    if (p.greatWork >= 0) return 'The Great Work is already under way';
    if (keystonesHeld(state, pid) === 0) return 'Requires an Arcanum Keystone';
  }
  return null;
}

export function castStrategic(state: GameState, pid: number, spellId: string, target: StrategicTarget): ActionResult {
  const prob = strategicCastProblem(state, pid, spellId, target);
  if (prob) return fail(prob);
  const p = state.players[pid];
  const s = SPELLS[spellId];
  const eff = s.strategic!;
  p.mana -= s.mana;
  p.castingLeft -= s.mana;
  const grid = gridOf(state);
  switch (eff.type) {
    case 'healArmy': {
      const a = state.armies[target.armyId!];
      for (const uid of a.units) {
        const u = state.units[uid];
        u.hp = Math.min(unitDef(u.def).hp + (u.xp >= 30 ? 2 : 0) + (u.xp >= 60 ? 2 : 0), u.hp + eff.amount);
      }
      break;
    }
    case 'summon': {
      const c = state.cities[target.cityId!];
      let g = armyAt(state, c.plane, c.tile);
      if (g && g.owner !== pid) return fail('Garrison blocked');
      const ids: number[] = [];
      for (let i = 0; i < eff.count; i++) {
        const u = createUnit(state, eff.unit, pid);
        ids.push(u.id);
      }
      if (g) g.units.push(...ids);
      else g = createArmy(state, pid, c.plane, c.tile, ids);
      pushEvent(state, { to: pid, kind: 'spell', text: `${s.name}: ${unitDef(eff.unit).name} appears at ${c.name}.`, plane: c.plane, tile: c.tile });
      break;
    }
    case 'threadwalk': {
      const a = state.armies[target.armyId!];
      const r = shiftPlane(state, a, target.plane!, 0);
      if ('ok' in r && !r.ok) return r;
      break;
    }
    case 'reveal': {
      const tiles = grid.within(target.tile!, eff.radius);
      p.revealed[target.plane!].push(...tiles);
      updateVision(state, p);
      break;
    }
    case 'greatwork': {
      beginGreatWork(state, pid);
      break;
    }
    case 'bounty': {
      const c = state.cities[target.cityId!];
      c.pop += eff.growth;
      break;
    }
  }
  return { ok: true };
}

export function disbandUnit(state: GameState, pid: number, unitId: number): ActionResult {
  const u = state.units[unitId];
  if (!u || u.owner !== pid) return fail('Not your unit');
  if (hasAbility(unitDef(u.def), 'ascendant')) return fail('You cannot disband your Luminary');
  removeUnit(state, unitId);
  return { ok: true };
}

export function toggleSleep(state: GameState, armyId: number): void {
  const a = state.armies[armyId];
  if (a) a.sleeping = !a.sleeping;
}

export function allPlanes(): readonly PlaneId[] {
  return PLANE_IDS;
}
