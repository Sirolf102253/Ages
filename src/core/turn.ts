/**
 * Turn processing. Players act in sequence; each player's turn begins with
 * income, production, growth and healing. After the last player, a new
 * round starts and world events (Aetheric Conjunctions) resolve.
 */
import { BUILDINGS, cityTier, CITY_TIERS } from './data/buildings';
import { PLANE_IDS, TERRAIN } from './data/terrain';
import { hasAbility, unitDef } from './data/units';
import { SPELLS } from './data/spells';
import { buildingProblem, itemCost, itemName, transferCity } from './cities';
import { cityUnrest, cityYields, garrisonCount, inDomain, playerCastingSkill, playerIncome } from './economy';
import { checkElimination, spawnRebels } from './engagement';
import { canUnitStand } from './movement';
import { placeSeam } from './mapgen';
import { armyAt, armyHeroMoves, armyUnits, atWar, cityAt, createArmy, createUnit, gridOf, pushEvent, removeUnit, terrainAt, unitDefOf, unitMaxHp } from './state';
import { heroStats } from './heroes';
import { factionHas } from './data/factions';
import type { City, GameState, Player } from './types';
import { MAX_STACK, NEUTRAL, TIDE_INTERVAL, TIDE_WARNING } from './types';
import { updateVision } from './vision';
import { layRails } from './rails';
import { rollCompanionOffer } from './companions';
import { advanceGreatWork } from './greatwork';
import { diplomacyRound } from './diplomacy';
import { updateSieges } from './siege';
import { checkObjectives } from './campaign';
import { rollDispatch } from './dispatches';

function completeItem(state: GameState, city: City, p: Player): boolean {
  const item = city.queue[0];
  if (item.kind === 'building') {
    if (buildingProblem({ ...city, queue: [] }, item.id) === 'Already built') return true;
    const b = BUILDINGS[item.id];
    if (b.replaces) city.buildings = city.buildings.filter((x) => x !== b.replaces);
    city.buildings.push(item.id);
    pushEvent(state, { to: p.id, kind: 'built', text: `${city.name} completed the ${itemName(item, city.race)}.`, plane: city.plane, tile: city.tile });
    return true;
  }
  const def = unitDef(item.id);
  if (hasAbility(def, 'settler')) {
    if (city.pop < 2) return false;
  }
  const grid = gridOf(state);
  let army = armyAt(state, city.plane, city.tile);
  if (army && army.owner !== p.id) return false;
  if (!canUnitStand(def, terrainAt(state, city.plane, city.tile))) {
    // Ships launch into an adjacent sea hex, joining a friendly fleet there if it has room.
    let launched = false;
    for (const t of grid.neighbors(city.tile)) {
      if (!canUnitStand(def, terrainAt(state, city.plane, t)) || cityAt(state, city.plane, t)) continue;
      const there = armyAt(state, city.plane, t);
      if (there && (there.owner !== p.id || there.units.length >= MAX_STACK)) continue;
      const u = createUnit(state, def.id, p.id);
      if (factionHas(p.race, 'kriegsschule')) u.xp = Math.max(u.xp, 12);
      if (there) there.units.push(u.id);
      else createArmy(state, p.id, city.plane, t, [u.id]);
      launched = true;
      break;
    }
    if (!launched) return false;
  } else if (!army || army.units.length < MAX_STACK) {
    const u = createUnit(state, def.id, p.id);
    if (factionHas(p.race, 'kriegsschule')) u.xp = Math.max(u.xp, 12);
    if (army) army.units.push(u.id);
    else army = createArmy(state, p.id, city.plane, city.tile, [u.id]);
  } else {
    const spot = grid
      .neighbors(city.tile)
      .find((t) => !armyAt(state, city.plane, t) && !cityAt(state, city.plane, t) && canUnitStand(def, terrainAt(state, city.plane, t)));
    if (spot == null) return false;
    const u = createUnit(state, def.id, p.id);
    if (factionHas(p.race, 'kriegsschule')) u.xp = Math.max(u.xp, 12);
    createArmy(state, p.id, city.plane, spot, [u.id]);
  }
  if (hasAbility(def, 'settler')) city.pop -= 1;
  pushEvent(state, { to: p.id, kind: 'trained', text: `${city.name} trained ${def.name}.`, plane: city.plane, tile: city.tile });
  return true;
}

function processCity(state: GameState, city: City, p: Player): void {
  if (city.moods) {
    city.moods = city.moods.filter((m) => m.until > state.turn);
    if (!city.moods.length) delete city.moods;
  }
  const y = cityYields(state, city);
  const item = city.queue[0];
  if (item) {
    city.stored += y.prod;
    const cost = itemCost(item, p.race);
    if (city.stored >= cost) {
      if (completeItem(state, city, p)) {
        city.stored -= cost;
        city.queue.shift();
        if (city.queue.length === 0) city.stored = Math.min(city.stored, 20);
      } else city.stored = cost;
    }
  } else {
    p.gold += y.prod * 0.5;
  }
  const oldTier = cityTier(city.pop);
  city.pop = Math.max(0.5, city.pop + y.growth);
  const newTier = cityTier(city.pop);
  if (newTier > oldTier) pushEvent(state, { to: p.id, kind: 'city-grew', text: `${city.name} has grown into a ${CITY_TIERS[newTier].name}.`, plane: city.plane, tile: city.tile });

  // Unrest & revolt
  const unrest = cityUnrest(state, city).value;
  if (unrest >= 80) city.riot++;
  else city.riot = Math.max(0, city.riot - 1);
  if (city.riot >= 3 && garrisonCount(state, city) < 2 && !city.isCapital) {
    pushEvent(state, { to: p.id, kind: 'revolt', text: `${city.name} has risen in revolution and declared itself a free city!`, plane: city.plane, tile: city.tile });
    // Any garrison is expelled.
    const g = armyAt(state, city.plane, city.tile);
    if (g && g.owner === p.id) {
      for (const uid of [...g.units]) if (!hasAbility(unitDef(state.units[uid].def), 'ascendant')) removeUnit(state, uid);
    }
    if (!armyAt(state, city.plane, city.tile)) {
      transferCity(state, city, NEUTRAL);
      spawnRebels(state, city.id);
    }
    checkElimination(state, p.id);
  } else if (city.riot === 2) {
    pushEvent(state, { to: p.id, kind: 'revolt', text: `Strikes and riots in ${city.name}! Lower taxes or station troops before revolution breaks out.`, plane: city.plane, tile: city.tile });
  }
}

function healUnits(state: GameState, p: Player): void {
  for (const a of Object.values(state.armies)) {
    if (a.owner !== p.id) continue;
    const units = armyUnits(state, a);
    const inCity = cityAt(state, a.plane, a.tile)?.owner === p.id;
    const healer = units.some((u) => hasAbility(unitDefOf(u), 'healer'));
    // Heroes' field surgeons and mechanics, and their staff work.
    let heroHeal = 0;
    for (const u of units) if (u.hero) heroHeal = Math.max(heroHeal, heroStats(u.hero).armyHeal);
    const armyMoves = armyHeroMoves(state, a);
    const terr = TERRAIN[state.planes[a.plane].terrain[a.tile]];
    for (const u of units) {
      const d = unitDefOf(u);
      const max = unitMaxHp(u);
      let heal = 1 + (inCity ? 3 : 0) + (healer ? 2 : 0) + heroHeal + (factionHas(p.race, 'lifeforce') ? 3 : 0);
      if (hasAbility(d, 'regenerate') || u.xp >= 60) heal = max;
      u.hp = Math.min(max, u.hp + heal);
      if (terr.id === 'magma' && !hasAbility(d, 'fireImmune') && !hasAbility(d, 'flying')) u.hp = Math.max(1, u.hp - 4);
      u.moves = d.moves + armyMoves;
    }
  }
}

function reformAscendant(state: GameState, p: Player): void {
  if (p.unbound <= 0) return;
  p.unbound--;
  if (p.unbound > 0) return;
  const cap = p.capitalId != null ? state.cities[p.capitalId] : undefined;
  if (!cap) {
    p.unbound = 1; // keep waiting for a capital
    return;
  }
  let army = armyAt(state, cap.plane, cap.tile);
  if (army && army.owner === p.id && army.units.length >= MAX_STACK) {
    p.unbound = 1;
    return;
  }
  const asc = createUnit(state, 'ascendant', p.id);
  asc.name = p.name;
  asc.race = p.race;
  if (p.luminary) {
    asc.hero = p.luminary;
    p.luminary = undefined;
    asc.hp = unitMaxHp(asc);
  }
  p.ascendantId = asc.id;
  if (army && army.owner === p.id) army.units.push(asc.id);
  else army = createArmy(state, p.id, cap.plane, cap.tile, [asc.id]);
  pushEvent(state, { to: -1, kind: 'reformed', text: `${p.name}, ${p.title}, has re-coalesced at ${cap.name}.`, plane: cap.plane, tile: cap.tile });
}

function handleDeficits(state: GameState, p: Player): void {
  if (p.gold < 0) {
    const units = Object.values(state.units)
      .filter((u) => u.owner === p.id && unitDef(u.def).upkeepGold > 0 && !hasAbility(unitDef(u.def), 'ascendant'))
      .sort((a, b) => unitDef(b.def).upkeepGold - unitDef(a.def).upkeepGold);
    if (units[0]) {
      pushEvent(state, { to: p.id, kind: 'desertion', text: `Unpaid, your ${unitDef(units[0].def).name} deserted.` });
      removeUnit(state, units[0].id);
    }
    p.gold = 0;
  }
  if (p.mana < 0) {
    const sums = Object.values(state.units).filter((u) => u.owner === p.id && unitDef(u.def).upkeepMana > 0);
    if (sums[0]) {
      pushEvent(state, { to: p.id, kind: 'desertion', text: `Without aether, your ${unitDef(sums[0].def).name} faded away.` });
      removeUnit(state, sums[0].id);
    }
    p.mana = 0;
  }
}

export function beginPlayerTurn(state: GameState, pid: number): void {
  const p = state.players[pid];
  if (!p || !p.alive) return;
  p.revealed = PLANE_IDS.map(() => []);

  const inc = playerIncome(state, p);
  p.income = inc;
  p.gold += inc.gold - inc.upkeepGold;
  p.mana += inc.mana - inc.upkeepMana;
  p.research += inc.lore;
  if (p.researching) {
    const s = SPELLS[p.researching];
    if (p.research >= s.research) {
      p.research -= s.research;
      p.knownSpells.push(s.id);
      pushEvent(state, { to: pid, kind: 'research', text: `Research complete: ${s.name}.` });
      p.researching = null;
    }
  }
  handleDeficits(state, p);

  for (const c of Object.values(state.cities)) if (c.owner === pid) processCity(state, c, p);
  generalWinter(state, p);
  layRails(state, pid);
  rollCompanionOffer(state, pid);
  rollDispatch(state, pid);
  healUnits(state, p);
  reformAscendant(state, p);

  p.castingSkill = playerCastingSkill(state, p);
  p.castingLeft = p.castingSkill;
  advanceGreatWork(state, pid);
  updateVision(state, p);
}

/** General Winter: enemies inside the Tsardom's lands freeze. */
function generalWinter(state: GameState, p: Player): void {
  if (!factionHas(p.race, 'general_winter')) return;
  const hit = new Set<number>();
  for (const a of Object.values(state.armies)) {
    if (a.owner === p.id || a.owner === NEUTRAL || !atWar(state, p.id, a.owner) || !inDomain(state, p.id, a.plane, a.tile)) continue;
    for (const id of a.units) {
      const u = state.units[id];
      if (!hasAbility(unitDefOf(u), 'undead')) u.hp = Math.max(1, u.hp - 2);
    }
    hit.add(a.owner);
  }
  for (const o of hit) pushEvent(state, { to: o, kind: 'info', text: `General Winter: your troops in ${p.name}\u2019s lands are freezing.` });
}

function weaveTide(state: GameState): void {
  if (state.turn === state.nextTide - TIDE_WARNING) {
    const wandering = state.seams.filter((s) => !s.anchored);
    let n = 0;
    for (const s of wandering) {
      if (n < Math.ceil(wandering.length / 2) && (state.rng.s + s.id) % 2 === 0) {
        s.closing = true;
        n++;
      }
    }
    if (n === 0 && wandering[0]) wandering[0].closing = true;
    pushEvent(state, { to: -1, kind: 'tide-warning', text: `Astronomers warn of an Aetheric Conjunction in ${TIDE_WARNING} seasons: flickering Rifts will close.` });
  }
  if (state.turn >= state.nextTide) {
    const closing = state.seams.filter((s) => s.closing);
    state.seams = state.seams.filter((s) => !s.closing);
    const avoid = Object.values(state.cities).map((c) => ({ plane: c.plane, tile: c.tile }));
    for (const s of closing) placeSeam(state, state.rng, s.planes[0], s.planes[1], false, avoid);
    state.nextTide += TIDE_INTERVAL;
    pushEvent(state, { to: -1, kind: 'tide', text: `The Conjunction passes: ${closing.length} Rifts closed and new ones tore open.` });
  }
}

/** End the current player's turn and begin the next living player's. */
export function endTurn(state: GameState): void {
  if (state.winner != null) return;
  const n = state.players.length;
  let next = state.currentPlayer;
  for (let i = 0; i < n; i++) {
    next = (next + 1) % n;
    if (next === 0) {
      state.turn++;
      weaveTide(state);
      diplomacyRound(state);
      updateSieges(state);
    }
    if (state.players[next].alive) break;
  }
  state.currentPlayer = next;
  beginPlayerTurn(state, next);
  if (state.campaign) {
    const human = state.players.find((p) => !p.isAI);
    if (human) checkObjectives(state, human.id);
  }
}

export function currentPlayer(state: GameState): Player {
  return state.players[state.currentPlayer];
}
