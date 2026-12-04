/**
 * Engagements: what happens when an army moves into a hostile hex, and how a
 * battle's outcome is written back into the game state.
 */
import type { FieldLayout } from './combat/battle';
import type { PlaneId } from './data/terrain';
import { isCargo, raceUnits, transportCapacity, unitDef } from './data/units';
import { destroyCity, transferCity } from './cities';
import { pick, rand, randInt } from './rng';
import { gainHeroXp, grantItem, itemsInPlay, rollArtifact, rollItem } from './heroes';
import type { Rarity } from './data/items';
import { armiesAt, armyAt, atWar, cityAt, citiesOf, createArmy, createUnit, gridOf, pushEvent, removeUnit, siteAt, terrainAt } from './state';
import type { Army, GameState, Site } from './types';
import { MAX_STACK, NEUTRAL, UNBOUND_TURNS } from './types';
import { updateVision } from './vision';
import { canUnitStand, stackCanStand } from './movement';

export interface Engagement {
  attackerArmyId: number;
  attacker: number;
  defender: number;
  /** Where the fight is (the defender's hex). */
  plane: PlaneId;
  tile: number;
  /** Where the attacker stands; differs in plane when attacking through a Seam. */
  fromPlane: PlaneId;
  fromTile: number;
  defenderArmyId: number | null;
  cityId: number | null;
  siteId: number | null;
  /** Tiles the attacker walked this move (oldest first) — used to step back off shared hexes. */
  trail?: number[];
  /** Fight on this battlefield rather than one suited to the ground (scenarios, tests). */
  layout?: FieldLayout;
}

export interface BattleOutcome {
  attackerWon: boolean;
  /** Final HP of every participating unit (≤ 0 means slain). */
  hp: Record<number, number>;
  xp: Record<number, number>;
  rounds: number;
  /** Defender fled; survivors are pushed back. */
  retreated?: 'attacker' | 'defender';
  /** Mana spent on combat spells, by player id. */
  mana?: Record<number, number>;
}

export function describeEngagement(state: GameState, e: Engagement): string {
  const city = e.cityId != null ? state.cities[e.cityId] : undefined;
  const site = e.siteId != null ? state.sites[e.siteId] : undefined;
  if (city) return `the city of ${city.name}`;
  if (site) return `the guardians of ${site.name}`;
  const d = e.defenderArmyId != null ? state.armies[e.defenderArmyId] : undefined;
  if (d) return d.owner === NEUTRAL ? 'a band of monsters' : `the forces of ${state.players[d.owner].name}`;
  return 'the enemy';
}

export function makeEngagement(state: GameState, army: Army, plane: PlaneId, tile: number): Engagement {
  const def = armyAt(state, plane, tile);
  const city = cityAt(state, plane, tile);
  const site = siteAt(state, plane, tile);
  return {
    attackerArmyId: army.id,
    attacker: army.owner,
    defender: def ? def.owner : city ? city.owner : NEUTRAL,
    plane,
    tile,
    fromPlane: army.plane,
    fromTile: army.tile,
    defenderArmyId: def ? def.id : null,
    cityId: city ? city.id : null,
    siteId: site ? site.id : null,
  };
}

/** Units of the defender army (empty if none). */
export function defenderUnits(state: GameState, e: Engagement): number[] {
  if (e.defenderArmyId == null) return [];
  return state.armies[e.defenderArmyId]?.units.slice() ?? [];
}

/** The Ascendant falls: they are unbound and will re-form at the capital. */
export function unbindAscendant(state: GameState, unitId: number): void {
  const u = state.units[unitId];
  if (!u) return;
  const p = state.players[u.owner];
  // The Luminary's character outlives the body: experience, skills and equipment return with them.
  if (p && u.hero) p.luminary = u.hero;
  removeUnit(state, unitId);
  if (!p) return;
  p.ascendantId = null;
  if (u.hero?.mode === 'iron') {
    // An Ironman does not re-form.
    p.unbound = 0;
    p.heroLost = true;
    pushEvent(state, { to: -1, kind: 'unbound', text: `${p.name}, ${p.title}, has fallen, never to rise again.` });
  } else {
    p.unbound = UNBOUND_TURNS;
    pushEvent(state, { to: -1, kind: 'unbound', text: `${p.name}, ${p.title}, has fallen! Their aetheric pattern will re-coalesce in ${UNBOUND_TURNS} seasons.` });
  }
  checkElimination(state, p.id);
}

export function checkElimination(state: GameState, pid: number): void {
  const p = state.players[pid];
  if (!p || !p.alive) return;
  const hasCity = citiesOf(state, pid).length > 0;
  const ascAlive = p.ascendantId != null && !!state.units[p.ascendantId];
  if (!hasCity && !ascAlive) {
    p.alive = false;
    for (const u of Object.values(state.units)) if (u.owner === pid) removeUnit(state, u.id);
    pushEvent(state, { to: -1, kind: 'eliminated', text: `${p.name}, ${p.title}, has been cast into the outer dark forever.` });
    checkVictory(state);
  }
}

export function checkVictory(state: GameState): void {
  const alive = state.players.filter((p) => p.alive);
  if (alive.length === 1 && state.winner == null) {
    state.winner = alive[0].id;
    state.victory = 'conquest';
    pushEvent(state, { to: -1, kind: 'victory', text: `${alive[0].name}, ${alive[0].title}, stands alone as master of the three worlds!` });
  }
}

export function lootRuin(state: GameState, site: Site, pid: number): string {
  const p = state.players[pid];
  site.looted = true;
  const lvl = Math.max(1, site.level || 1);
  const roll = randInt(state.rng, 0, 3);
  let text = '';
  if (roll === 0) {
    const g = 40 * lvl + randInt(state.rng, 0, 40);
    p.gold += g;
    text = `${g} gold`;
  } else if (roll === 1) {
    const m = 30 * lvl + randInt(state.rng, 0, 30);
    p.mana += m;
    text = `${m} aether`;
  } else if (roll === 2) {
    const l = 30 * lvl + randInt(state.rng, 0, 20);
    p.research += l;
    text = `${l} lore in forgotten journals`;
  } else {
    const tier = Math.min(3, lvl + 1);
    const opts = raceUnits(p.race).filter((u) => u.tier === tier && !u.abilities.includes('settler'));
    const def = opts.length ? pick(state.rng, opts) : raceUnits(p.race).find((u) => u.tier === 1 && !u.abilities.includes('settler'))!;
    const army = armyAt(state, site.plane, site.tile);
    if (army && army.owner === pid && army.units.length < MAX_STACK && canUnitStand(def, terrainAt(state, site.plane, site.tile))) {
      const u = createUnit(state, def.id, pid);
      u.moves = 0;
      army.units.push(u.id);
      text = `${def.name} who join your cause`;
    } else {
      const g = 60 * lvl;
      p.gold += g;
      text = `${g} gold`;
    }
  }
  pushEvent(state, { to: pid, kind: 'site', text: `Explored ${site.name}: found ${text}.`, plane: site.plane, tile: site.tile });
  // A relic for a hero, more often in the deeper ruins.
  // The greatest hoards may hold an artifact.
  const art = lvl >= 3 && rand(state.rng) < 0.12 * (lvl - 2) ? rollArtifact(state.rng, itemsInPlay(state)) : null;
  if (art) grantItem(state, pid, art, `In ${site.name}`);
  else if (rand(state.rng) < 0.35 + 0.12 * lvl) grantItem(state, pid, rollItem(state.rng, Math.min(4, 1 + lvl) as Rarity), `In ${site.name}`);
  return text;
}

/** An army stands on a site hex with no guardians left. */
export function visitSite(state: GameState, army: Army): void {
  const site = siteAt(state, army.plane, army.tile);
  if (!site || army.owner === NEUTRAL) return;
  if (site.kind === 'ruin' || site.kind === 'wreck') {
    if (!site.looted) lootRuin(state, site, army.owner);
    return;
  }
  if (site.owner !== army.owner && atWar(state, army.owner, site.owner)) {
    const prev = site.owner;
    site.owner = army.owner;
    site.level = 0;
    const what = site.kind === 'wellspring' ? `+${site.yield} aether` : site.kind === 'mine' ? `+${site.yield} gold` : site.kind === 'keystone' ? `+${site.yield} aether and lore; enables the Great Work` : `+${site.yield} lore`;
    pushEvent(state, { to: army.owner, kind: 'site', text: `Claimed ${site.name} (${what} per turn).`, plane: site.plane, tile: site.tile });
    if (prev !== NEUTRAL) pushEvent(state, { to: prev, kind: 'site', text: `${site.name} was seized by ${state.players[army.owner].name}.`, plane: site.plane, tile: site.tile });
  }
}

export interface ApplyResult {
  cityCaptured?: number;
  ascendantsFallen: number[];
}

/**
 * Write a battle outcome into the world. If the attacker wins, its army moves
 * into the contested hex (capturing any city or site there).
 */
export function applyBattleOutcome(state: GameState, e: Engagement, o: BattleOutcome, opts: { raze?: boolean } = {}): ApplyResult {
  const res: ApplyResult = { ascendantsFallen: [] };
  for (const [pid, spent] of Object.entries(o.mana ?? {})) {
    const p = state.players[Number(pid)];
    if (p) {
      p.mana = Math.max(0, p.mana - spent);
      p.castingLeft = Math.max(0, p.castingLeft - spent);
    }
  }
  for (const [idStr, hp] of Object.entries(o.hp)) {
    const id = Number(idStr);
    const u = state.units[id];
    if (!u) continue;
    if (hp <= 0) {
      if (unitDef(u.def).abilities.includes('ascendant')) {
        res.ascendantsFallen.push(u.owner);
        unbindAscendant(state, id);
      } else removeUnit(state, id);
    } else {
      u.hp = hp;
      const gain = o.xp[id] ?? 0;
      u.xp += unitDef(u.def).abilities.includes('companion') ? gain * 2 : gain;
      if (u.hero) gainHeroXp(state, u, gain * 2);
    }
  }
  // Troops at sea whose ships went down are lost with them.
  for (const a of armiesAt(state, e.plane, e.tile)) drownStranded(state, a);
  if (terrainAt(state, e.plane, e.tile).water && state.armies[e.attackerArmyId]) drownStranded(state, state.armies[e.attackerArmyId]);
  const att = state.armies[e.attackerArmyId];
  if (att) for (const uid of att.units) state.units[uid].moves = 0;

  const attackerName = state.players[e.attacker]?.name ?? 'Independents';
  const defenderName = e.defender === NEUTRAL ? 'the independents' : state.players[e.defender]?.name;
  const what = describeEngagement(state, e);

  const canLand = !!att && att.units.every((uid) => canUnitStand(unitDef(state.units[uid].def), terrainAt(state, e.plane, e.tile)));
  if (o.attackerWon && att && !canLand) {
    // Shore bombardment: the defenders are destroyed but ships cannot land.
    for (const a of armiesAt(state, e.plane, e.tile)) if (a.owner !== e.attacker) pushBack(state, a);
    const site = e.siteId != null ? state.sites[e.siteId] : undefined;
    if (site && !armyAt(state, e.plane, e.tile)) site.level = 0;
    pushEvent(state, { to: e.attacker, kind: 'battle', text: `Your fleet\u2019s bombardment destroyed the defenders of ${what}. Send troops ashore to take it.`, plane: e.plane, tile: e.tile });
  } else if (o.attackerWon && att) {
    // Any defenders still alive (e.g. fled) are destroyed if they cannot retreat.
    for (const a of armiesAt(state, e.plane, e.tile)) if (a.owner !== e.attacker) pushBack(state, a);
    att.plane = e.plane;
    att.tile = e.tile;
    att.dest = null;
    const city = e.cityId != null ? state.cities[e.cityId] : undefined;
    if (city && city.owner !== e.attacker) {
      const prevOwner = city.owner;
      if (opts.raze) {
        pushEvent(state, { to: -1, kind: 'city-captured', text: `${attackerName} razed ${city.name} to the ground.`, plane: city.plane, tile: city.tile });
        destroyCity(state, city);
      } else {
        transferCity(state, city, e.attacker);
        res.cityCaptured = city.id;
        pushEvent(state, { to: e.attacker, kind: 'city-captured', text: `You captured ${city.name}!`, plane: city.plane, tile: city.tile });
        if (prevOwner !== NEUTRAL) pushEvent(state, { to: prevOwner, kind: 'city-lost', text: `${city.name} has fallen to ${attackerName}!`, plane: city.plane, tile: city.tile });
      }
      if (prevOwner !== NEUTRAL) checkElimination(state, prevOwner);
    }
    const site = e.siteId != null ? state.sites[e.siteId] : undefined;
    // Monsters guard hoards: beating them may turn up something for your heroes.
    if (e.defender === NEUTRAL && e.attacker !== NEUTRAL) {
      const lvl = site?.level ?? 1;
      if (rand(state.rng) < 0.2 + 0.12 * lvl) grantItem(state, e.attacker, rollItem(state.rng, Math.min(4, 1 + lvl) as Rarity), `Among the spoils at ${what}`);
    }
    if (site) site.level = 0;
    visitSite(state, att);
  } else {
    pushEvent(state, { to: e.attacker, kind: 'battle', text: `Your attack on ${what} was repelled.`, plane: e.plane, tile: e.tile });
  }
  // Whatever the outcome, an attacker left on a hex it shares (a fleet that bombarded from
  // among its own ships, a beaten column) steps back along its way or joins its friends.
  const after = state.armies[e.attackerArmyId];
  if (after) resolveSharedTile(state, after, e.trail);
  if (e.defender !== NEUTRAL && state.players[e.defender]) {
    pushEvent(state, {
      to: e.defender,
      kind: 'battle',
      text: o.attackerWon ? `${attackerName} defeated your forces.` : `You repelled an attack by ${attackerName}.`,
      plane: e.plane,
      tile: e.tile,
    });
  }
  void defenderName;
  for (const p of state.players) if (p.alive) updateVision(state, p);
  return res;
}

/** Land troops left at sea without enough ships to carry them are lost. */
export function drownStranded(state: GameState, army: Army): void {
  if (!state.armies[army.id] || !terrainAt(state, army.plane, army.tile).water) return;
  let room = transportCapacity(army.units.map((uid) => unitDef(state.units[uid].def)));
  const lost: string[] = [];
  for (const uid of [...army.units]) {
    const d = unitDef(state.units[uid].def);
    if (!isCargo(d)) continue;
    if (room > 0) {
      room--;
      continue;
    }
    lost.push(d.name);
    if (d.abilities.includes('ascendant')) unbindAscendant(state, uid);
    else removeUnit(state, uid);
  }
  if (lost.length && army.owner !== NEUTRAL) {
    const who = lost.length === 1 ? `${lost[0]} was` : `${lost.length} units were`;
    pushEvent(state, { to: army.owner, kind: 'battle', text: `${who} lost with the sinking ships.`, plane: army.plane, tile: army.tile });
  }
}

/**
 * Armies may pass through friendly stacks mid-move. If one ends up stopped on
 * a hex shared with another friendly army, merge them or step aside.
 */
export function resolveSharedTile(state: GameState, army: Army, trail: number[] = []): Army {
  const sharer = (tile: number) => Object.values(state.armies).find((a) => a.id !== army.id && a.plane === army.plane && a.tile === tile);
  const other = sharer(army.tile);
  if (!other || other.owner !== army.owner) return army;
  if (other.units.length + army.units.length <= MAX_STACK) {
    other.units.push(...army.units);
    delete state.armies[army.id];
    return other;
  }
  // Walk back along the trail to the last hex we can stand on alone (or merge into).
  for (let i = trail.length - 1; i >= 0; i--) {
    const t = trail[i];
    if (t === army.tile) continue;
    const o = sharer(t);
    if (!o) {
      army.tile = t;
      return army;
    }
    if (o.owner === army.owner && o.units.length + army.units.length <= MAX_STACK) {
      o.units.push(...army.units);
      delete state.armies[army.id];
      return o;
    }
  }
  const grid = gridOf(state);
  for (const n of grid.neighbors(army.tile)) {
    if (armyAt(state, army.plane, n) || cityAt(state, army.plane, n)) continue;
    const t = terrainAt(state, army.plane, n);
    if (stackCanStand(state, army.units, t)) {
      army.tile = n;
      return army;
    }
  }
  return army;
}

/** Push an army out of a hex into a free neighbour, or destroy it. */
function pushBack(state: GameState, army: Army): void {
  const grid = gridOf(state);
  for (const n of grid.neighbors(army.tile)) {
    if (armyAt(state, army.plane, n) || cityAt(state, army.plane, n)) continue;
    const t = terrainAt(state, army.plane, n);
    if (stackCanStand(state, army.units, t)) {
      army.tile = n;
      return;
    }
  }
  for (const uid of [...army.units]) {
    const u = state.units[uid];
    if (u && unitDef(u.def).abilities.includes('ascendant')) unbindAscendant(state, uid);
    else removeUnit(state, uid);
  }
  delete state.armies[army.id];
}

/** Spawn rebels for a city that revolts. */
export function spawnRebels(state: GameState, cityId: number): void {
  const city = state.cities[cityId];
  const units = raceUnits(city.race).filter((u) => u.tier === 1 && !u.abilities.includes('settler'));
  const ids = [createUnit(state, pick(state.rng, units).id, NEUTRAL).id, createUnit(state, pick(state.rng, units).id, NEUTRAL).id];
  const existing = armyAt(state, city.plane, city.tile);
  if (existing && existing.owner === NEUTRAL) existing.units.push(...ids);
  else if (!existing) createArmy(state, NEUTRAL, city.plane, city.tile, ids).guard = true;
}
