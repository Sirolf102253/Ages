/**
 * Game controller: owns the GameState for a session, translates input into
 * core actions, drives AI turns and battles, and notifies the UI.
 */
import { audio } from '../audio/audio';
import type { PlaneId } from '../core/data/terrain';
import { PLANE_IDS, TERRAIN } from '../core/data/terrain';
import { SPELLS } from '../core/data/spells';
import { hasAbility, unitDef } from '../core/data/units';
import * as A from '../core/actions';
import type { QueueItem } from '../core/types';
import { aiTurn } from '../core/ai/strategic';
import { hireCompanion } from '../core/companions';
import { answerDispatch } from '../core/dispatches';
import { applyBattleOutcome, type BattleOutcome, type Engagement } from '../core/engagement';
import { autoResolve } from '../core/combat/battleAI';
import { findPath, reachableThisTurn, type PathResult } from '../core/movement';
import { armiesOf, armyAt, armyMoves, armyOfUnit, atPeace, cityAt, gridOf, seamAt } from '../core/state';
import type { DiploResult } from '../core/diplomacy';
import { beginPlayerTurn, endTurn } from '../core/turn';
import { updateAllVision } from '../core/vision';
import { gameDate } from '../core/calendar';
import type { GameEvent, GameState } from '../core/types';
import type { Engine } from '../render/engine';
import { MapView } from '../render/mapView';

export interface Selection {
  armyId: number | null;
  cityId: number | null;
  /** Units chosen within the army for split moves (empty = whole army). */
  units: Set<number>;
}

export type CastMode = { spellId: string } | null;

export interface BattleRunner {
  /** Show a tactical battle and resolve with its outcome. */
  run(state: GameState, e: Engagement, humanSides: number[]): Promise<BattleOutcome>;
}

export interface Prompter {
  battlePrompt(state: GameState, e: Engagement, humanIsAttacker: boolean): Promise<'fight' | 'auto' | 'cancel'>;
  battleResult(state: GameState, e: Engagement, o: BattleOutcome, human: number): Promise<{ raze: boolean }>;
  notify(ev: GameEvent): void;
  banner(text: string): void;
  gameOver(state: GameState, human: number): void;
  /** Hot-seat: the seat passes to another person; resolves when they are ready. */
  handover?(state: GameState, pid: number): Promise<void>;
  aiStatus(text: string | null): void;
  choosePlane(options: PlaneId[]): Promise<PlaneId | null>;
  researchDone(): void;
  companionOffer(): void;
  /** A dispatch in the paper wants an answer. */
  dispatch(): void;
  /** Offers and demands from other Powers await an answer. */
  proposals(): void;
}

export class Controller {
  state: GameState;
  /** The person in the seat (in a hot-seat game, whoever's turn it last was). */
  human: number;
  readonly view: MapView;
  sel: Selection = { armyId: null, cityId: null, units: new Set() };
  cast: CastMode = null;
  busy = false;
  hoverTile = -1;
  private path: PathResult | null = null;
  private listeners: (() => void)[] = [];
  private seenEvents = 0;
  prompter!: Prompter;
  battles!: BattleRunner;
  /** Called when the human's turn comes round again (autosaves). */
  onTurn: (() => void) | null = null;
  animateAI = true;

  constructor(readonly engine: Engine, state: GameState, labelLayer: HTMLElement) {
    this.state = state;
    // Hot-seat: whoever's turn it is, if a person; otherwise the first person at the table.
    this.human = state.players[state.currentPlayer] && !state.players[state.currentPlayer].isAI ? state.currentPlayer : state.players.findIndex((p) => !p.isAI);
    this.view = new MapView(engine, state, Math.max(0, this.human), labelLayer);
    this.seenEvents = state.events.length;
  }

  // ───────────────────────── plumbing ─────────────────────────

  onChange(fn: () => void): () => void {
    this.listeners.push(fn);
    return () => (this.listeners = this.listeners.filter((f) => f !== fn));
  }

  changed() {
    this.view.updateFog();
    this.view.sync();
    this.refreshOverlay();
    for (const f of this.listeners) f();
    this.flushEvents();
  }

  private flushEvents() {
    const evs = this.state.events;
    if (this.seenEvents > evs.length) this.seenEvents = 0;
    for (let i = this.seenEvents; i < evs.length; i++) {
      const e = evs[i];
      if (e.to === -1 || e.to === this.human) {
        this.prompter?.notify(e);
        if (e.kind === 'city-captured' || e.kind === 'city-lost') audio.bell(e.kind === 'city-lost' ? 41 : 50, 0.4);
        else if (e.kind === 'greatwork' || e.kind === 'companion') audio.chime();
      }
    }
    this.seenEvents = evs.length;
  }

  get me() {
    return this.state.players[this.human];
  }

  get myTurn(): boolean {
    return this.state.currentPlayer === this.human && !this.busy && this.state.winner == null;
  }

  start() {
    const cap = this.me.capitalId != null ? this.state.cities[this.me.capitalId] : undefined;
    const asc = this.me.ascendantId != null ? armyOfUnit(this.state, this.me.ascendantId) : undefined;
    const focus = asc ?? (cap ? { plane: cap.plane, tile: cap.tile } : undefined);
    this.view.updateFog();
    this.view.sync();
    if (focus) {
      this.view.showPlane(focus.plane);
      this.view.centerOn(focus.plane, focus.tile, true);
    } else this.view.showPlane(0);
    if (asc) this.selectArmy(asc.id);
    this.changed();
    // If an AI is to move first (loaded game mid-round), run it.
    if (this.state.currentPlayer !== this.human) void this.runAIs();
    else if (this.me.dispatch) this.prompter.dispatch();
  }

  /** Answer the paper's dispatch. */
  answerDispatch(i: number): boolean {
    const r = answerDispatch(this.state, this.human, i);
    if (!r.ok) {
      this.prompter.banner(r.reason);
      return false;
    }
    this.view.updateFog();
    this.view.sync();
    this.changed();
    return true;
  }

  // ───────────────────────── selection ─────────────────────────

  selectArmy(id: number | null) {
    // The figures come to the ready when an army is newly taken in hand.
    if (id != null && id !== this.sel.armyId) this.view.salute(id);
    this.sel = { armyId: id, cityId: null, units: new Set() };
    this.cast = null;
    if (id != null) {
      const a = this.state.armies[id];
      if (a) {
        const city = cityAt(this.state, a.plane, a.tile);
        if (city && city.owner === this.human) this.sel.cityId = city.id;
      }
    }
    this.path = null;
    this.changed();
  }

  selectCity(id: number | null) {
    this.sel = { armyId: null, cityId: id, units: new Set() };
    if (id != null) {
      const c = this.state.cities[id];
      const g = armyAt(this.state, c.plane, c.tile);
      if (g && g.owner === this.human) this.sel.armyId = g.id;
    }
    this.path = null;
    this.changed();
  }

  toggleUnit(unitId: number) {
    if (this.sel.units.has(unitId)) this.sel.units.delete(unitId);
    else this.sel.units.add(unitId);
    this.path = null;
    this.refreshOverlay();
    for (const f of this.listeners) f();
  }

  clickTile(tile: number) {
    if (tile < 0) return;
    const plane = this.view.current;
    if (this.cast) {
      this.castAtTile(plane, tile);
      return;
    }
    const army = armyAt(this.state, plane, tile);
    const city = cityAt(this.state, plane, tile);
    if (army && army.owner === this.human) {
      if (this.sel.armyId === army.id && city && city.owner === this.human && this.sel.cityId !== city.id) this.selectCity(city.id);
      else this.selectArmy(army.id);
      return;
    }
    if (city && city.owner === this.human) {
      this.selectCity(city.id);
      return;
    }
    this.selectArmy(null);
    this.inspectTile = { plane, tile };
    for (const f of this.listeners) f();
  }

  inspectTile: { plane: PlaneId; tile: number } | null = null;

  setHover(tile: number) {
    if (tile === this.hoverTile && (this.path || this.sel.armyId == null)) return;
    this.hoverTile = tile;
    this.path = null;
    const a = this.selectedArmy();
    if (a && tile >= 0 && tile !== a.tile && this.myTurn && a.plane === this.view.current) {
      const mover = this.sel.units.size && this.sel.units.size < a.units.length ? { ...a, units: [...this.sel.units] } : a;
      this.path = findPath(this.state, mover, tile);
    }
    this.refreshOverlay();
  }

  selectedArmy() {
    const id = this.sel.armyId;
    if (id == null) return undefined;
    const a = this.state.armies[id];
    if (!a || a.owner !== this.human) return undefined;
    return a;
  }

  refreshOverlay() {
    const a = this.selectedArmy();
    const plane = this.view.current;
    let range: number[] = [];
    let attack: number[] = [];
    if (a && a.plane === plane && this.myTurn) {
      const mover = this.sel.units.size && this.sel.units.size < a.units.length ? { ...a, units: [...this.sel.units] } : a;
      const r = reachableThisTurn(this.state, mover);
      for (const t of r.keys()) {
        const other = armyAt(this.state, plane, t);
        const c = cityAt(this.state, plane, t);
        if ((other && other.owner !== this.human) || (c && c.owner !== this.human)) attack.push(t);
        else range.push(t);
      }
    }
    const sel = a && a.plane === plane ? a.tile : this.sel.cityId != null && this.state.cities[this.sel.cityId]?.plane === plane ? this.state.cities[this.sel.cityId].tile : undefined;
    this.view.setOverlay({
      range,
      attack,
      path: this.path ? { tiles: this.path.path, turns: this.path.turns } : undefined,
      hover: this.hoverTile,
      selected: sel,
    });
    void attack;
    void range;
  }

  pathPreview(): PathResult | null {
    return this.path;
  }

  switchPlane(p: PlaneId) {
    if (p === this.view.current) return;
    this.view.showPlane(p);
    // Center on something of ours there, if any.
    const a = armiesOf(this.state, this.human).find((x) => x.plane === p);
    const c = Object.values(this.state.cities).find((x) => x.owner === this.human && x.plane === p);
    const focus = this.selectedArmy()?.plane === p ? this.selectedArmy() : a ?? c;
    if (focus) this.view.centerOn(p, focus.tile, true);
    this.path = null;
    this.changed();
  }

  focus(plane: PlaneId, tile: number) {
    this.view.centerOn(plane, tile);
    this.changed();
  }

  nextArmy() {
    const mine = armiesOf(this.state, this.human).filter((a) => !a.sleeping && armyMoves(this.state, a) > 0);
    if (!mine.length) return;
    const cur = this.sel.armyId;
    const idx = mine.findIndex((a) => a.id === cur);
    const next = mine[(idx + 1) % mine.length];
    this.view.centerOn(next.plane, next.tile);
    this.selectArmy(next.id);
  }

  idleArmies(): number {
    return armiesOf(this.state, this.human).filter((a) => !a.sleeping && armyMoves(this.state, a) > 0 && !cityAt(this.state, a.plane, a.tile)).length;
  }

  // ───────────────────────── orders ─────────────────────────

  async orderTo(tile: number) {
    if (!this.myTurn || tile < 0) return;
    const a = this.selectedArmy();
    if (!a || a.plane !== this.view.current) return;
    const splitting = this.sel.units.size > 0 && this.sel.units.size < a.units.length;
    const mover = splitting ? { ...a, units: [...this.sel.units] } : a;
    const path = findPath(this.state, mover, tile);
    if (!path) {
      const other = armyAt(this.state, a.plane, tile)?.owner ?? cityAt(this.state, a.plane, tile)?.owner;
      if (other != null && atPeace(this.state, this.human, other)) this.prompter.banner(`You are at peace with ${this.state.players[other].name}. Declare war in Diplomacy (P) first.`);
      return;
    }
    this.busy = true;
    const res = splitting ? A.moveUnits(this.state, a.id, [...this.sel.units], tile) : A.orderMove(this.state, a.id, tile);
    if ('ok' in res) {
      this.busy = false;
      this.changed();
      return;
    }
    // animate the walk (steps actually taken)
    const walked = path.path.slice(0, res.steps);
    this.view.sync();
    if (walked.length) audio.steps(0, this.state.armies[res.armyId]?.units.some((u) => unitDef(this.state.units[u].def).model.arch === 'cavalry') ?? false, Math.min(6, walked.length + 1));
    if (res.stop !== 'merged' && res.stop !== 'captured') await this.view.animateMove(res.armyId, a.plane, walked.filter((_, i) => i < walked.length));
    this.busy = false;
    if (res.engagement && res.stop === 'engage') {
      await this.resolve(res.engagement);
    }
    const after = this.state.armies[res.armyId];
    this.sel = { armyId: after ? after.id : null, cityId: null, units: new Set() };
    if (after) {
      const c = cityAt(this.state, after.plane, after.tile);
      if (c && c.owner === this.human) this.sel.cityId = c.id;
    }
    this.path = null;
    this.changed();
  }

  async enterSeam() {
    const a = this.selectedArmy();
    if (!a || !this.myTurn) return;
    const r = A.enterSeam(this.state, a.id);
    if ('ok' in r) {
      this.prompter.banner(r.ok ? '' : r.reason);
      return;
    }
    if (r.stop === 'engage' && r.engagement) await this.resolve(r.engagement);
    const after = this.state.armies[r.armyId];
    if (after) {
      this.view.showPlane(after.plane);
      this.view.centerOn(after.plane, after.tile, true);
      this.selectArmy(after.id);
    } else this.changed();
  }

  foundCity() {
    const a = this.selectedArmy();
    if (!a || !this.myTurn) return;
    const r = A.foundCity(this.state, a.id);
    if (!r.ok) this.prompter.banner(r.reason);
    else this.selectCity(r.value!);
    this.changed();
  }

  sleep() {
    const a = this.selectedArmy();
    if (!a) return;
    A.toggleSleep(this.state, a.id);
    this.changed();
  }

  disband(unitId: number) {
    A.disbandUnit(this.state, this.human, unitId);
    this.sel.units.delete(unitId);
    if (this.sel.armyId != null && !this.state.armies[this.sel.armyId]) this.sel.armyId = null;
    this.changed();
  }

  enqueue(cityId: number, item: QueueItem) {
    const r = A.enqueue(this.state, this.human, cityId, item);
    if (!r.ok) this.prompter.banner(r.reason);
    this.changed();
  }

  dequeue(cityId: number, idx: number) {
    A.dequeue(this.state, this.human, cityId, idx);
    this.changed();
  }

  rush(cityId: number) {
    const r = A.rushBuy(this.state, this.human, cityId);
    if (!r.ok) this.prompter.banner(r.reason);
    this.changed();
  }

  hireCompanion(): boolean {
    const r = hireCompanion(this.state, this.human);
    if (!r.ok) {
      this.prompter.banner(r.reason);
      return false;
    }
    this.changed();
    return true;
  }

  setTax(rate: number) {
    A.setTax(this.state, this.human, rate);
    this.changed();
  }

  setResearch(id: string) {
    A.setResearch(this.state, this.human, id);
    this.changed();
  }

  // ───────────────────────── magic ─────────────────────────

  beginCast(spellId: string) {
    const s = SPELLS[spellId];
    if (!s || s.kind !== 'strategic') return;
    if (s.stTarget === 'none') {
      const r = A.castStrategic(this.state, this.human, s.id, {});
      this.prompter.banner(r.ok ? s.name : r.reason);
      this.changed();
      return;
    }
    this.cast = { spellId };
    this.prompter.banner(`Choose a target for ${s.name}`);
    this.changed();
  }

  cancelCast() {
    this.cast = null;
    this.changed();
  }

  async castAtTile(plane: PlaneId, tile: number, targetPlane?: PlaneId) {
    if (!this.cast) return;
    const s = SPELLS[this.cast.spellId];
    const target: A.StrategicTarget = { plane, tile };
    if (s.stTarget === 'ownArmy') {
      const a = armyAt(this.state, plane, tile);
      target.armyId = a?.id;
      if (s.strategic?.type === 'threadwalk') {
        const valid = PLANE_IDS.filter((p) => p !== plane && A.strategicCastProblem(this.state, this.human, s.id, { armyId: a?.id, plane: p }) == null);
        if (targetPlane == null && valid.length > 1 && this.prompter.choosePlane) {
          const pick = await this.prompter.choosePlane(valid);
          if (pick == null) return;
          targetPlane = pick;
        }
        target.plane = targetPlane ?? valid[0] ?? (plane === 0 ? 1 : 0);
      }
    } else if (s.stTarget === 'ownCity') {
      target.cityId = cityAt(this.state, plane, tile)?.id;
    }
    const r = A.castStrategic(this.state, this.human, s.id, target);
    if (!r.ok) {
      this.prompter.banner(r.reason);
      return;
    }
    this.cast = null;
    if (s.strategic?.type === 'threadwalk' && target.armyId != null) {
      const a = this.state.armies[target.armyId] ?? armyAt(this.state, target.plane!, tile);
      if (a) {
        this.view.showPlane(a.plane);
        this.view.centerOn(a.plane, a.tile, true);
        this.selectArmy(a.id);
      }
    }
    this.prompter.banner(`${s.name} cast`);
    this.changed();
  }

  // ───────────────────────── battles ─────────────────────────

  /** Resolve an engagement started by anyone, involving the human or not. */
  async resolve(e: Engagement): Promise<void> {
    if (!this.state.armies[e.attackerArmyId]) return;
    if (e.defenderArmyId != null && !this.state.armies[e.defenderArmyId]) return;
    // Everyone at the table with a stake in it: two people may fight it out side by side.
    const party = this.humanIds().filter((h) => h === e.attacker || h === e.defender);
    let outcome: BattleOutcome;
    if (party.length) {
      // Hot-seat: a rival falls on someone not at the seat, so the seat passes to them.
      if (!party.includes(this.human)) await this.passSeat(party[0]);
      const humanAtt = e.attacker === this.human;
      const choice = await this.prompter.battlePrompt(this.state, e, humanAtt);
      if (choice === 'cancel') return;
      if (choice === 'fight') outcome = await this.battles.run(this.state, e, party);
      else {
        outcome = autoResolve(this.state, e);
        // Shown on the map: the clash, the fallen, the victors (or just heard, out of sight).
        if (!(await this.view.skirmish(e, outcome))) audio.volley(0, 8);
        audio.stinger(humanAtt === outcome.attackerWon);
      }
      const { raze } = await this.prompter.battleResult(this.state, e, outcome, this.human);
      applyBattleOutcome(this.state, e, outcome, { raze });
    } else {
      outcome = autoResolve(this.state, e);
      // Rivals fighting where the player can see it: a quicker clash.
      if (this.animateAI) await this.view.skirmish(e, outcome, true);
      applyBattleOutcome(this.state, e, outcome);
    }
    this.view.sync();
    if (this.state.winner != null) this.prompter.gameOver(this.state, this.human);
  }

  // ───────────────────────── turns ─────────────────────────

  async endTurn() {
    if (!this.myTurn) return;
    this.sel = { armyId: null, cityId: null, units: new Set() };
    this.cast = null;
    this.path = null;
    endTurn(this.state);
    audio.bell(45, 0.55);
    await this.runAIs();
  }

  private async runAIs() {
    this.busy = true;
    this.changed();
    let guard = 0;
    while (this.state.players[this.state.currentPlayer]?.isAI && this.state.winner == null && guard++ < 20) {
      const pid = this.state.currentPlayer;
      const p = this.state.players[pid];
      this.prompter.aiStatus(`${p.name} ${p.title} is moving…`);
      await this.playAI(pid);
      if (this.state.winner != null) break;
      endTurn(this.state);
      this.changed();
    }
    this.prompter.aiStatus(null);
    const humans = this.humanIds();
    if (!humans.length || this.state.winner != null) {
      this.busy = false;
      // In a hot-seat game the victor at the table hears it first.
      const viewer = this.state.winner != null && humans.includes(this.state.winner) ? this.state.winner : this.human;
      this.prompter.gameOver(this.state, viewer);
      this.changed();
      return;
    }
    // Hot-seat: the seat passes to the next person.
    const cur = this.state.currentPlayer;
    if (cur !== this.human && !this.state.players[cur].isAI) await this.passSeat(cur);
    this.busy = false;
    this.prompter.banner(gameDate(this.state, this.state.turn));
    this.onTurn?.();
    if (this.me.dispatch) this.prompter.dispatch();
    // Continue multi-turn moves for the human.
    await this.continueOrders();
    this.changed();
    const researched = this.state.events.some((e) => e.turn === this.state.turn && e.kind === 'research' && e.to === this.human);
    if (researched && !this.me.researching) this.prompter.researchDone();
    if (this.me.companionOffer) this.prompter.companionOffer();
    if (this.state.proposals.some((x) => x.to === this.human)) this.prompter.proposals();
  }

  /** The people playing (hot-seat: more than one), alive. */
  humanIds(): number[] {
    return this.state.players.filter((p) => !p.isAI && p.alive).map((p) => p.id);
  }

  /** Hand the seat to another person: hide the map until they are ready, then show their world. */
  private async passSeat(pid: number) {
    this.sel = { armyId: null, cityId: null, units: new Set() };
    this.cast = null;
    this.path = null;
    await this.prompter.handover?.(this.state, pid);
    this.human = pid;
    this.view.viewer = pid;
    this.view.updateFog();
    this.view.sync();
    const asc = this.me.ascendantId != null ? armyOfUnit(this.state, this.me.ascendantId) : undefined;
    const cap = this.me.capitalId != null ? this.state.cities[this.me.capitalId] : undefined;
    const at = asc ?? (cap ? { plane: cap.plane, tile: cap.tile } : undefined);
    if (at) {
      this.view.showPlane(at.plane);
      this.view.centerOn(at.plane, at.tile, true);
    }
    // What happened to them since they last sat down.
    for (const e of this.state.events.filter((x) => x.to === pid && x.turn >= this.state.turn - 1).slice(-6)) this.prompter.notify(e);
    this.changed();
  }

  /** Run a diplomatic action for the human and refresh everything. */
  diplo(fn: (s: GameState) => DiploResult): DiploResult {
    const r = fn(this.state);
    this.view.sync();
    this.changed();
    return r;
  }

  private async playAI(pid: number) {
    const gen = aiTurn(this.state, pid);
    // Think in slices of ~12 ms, letting a frame be drawn between them, so the screen never freezes.
    // Frames that carry thinking are not the graphics card's fault: keep them from lowering the resolution.
    const engine = this.engine;
    engine.beginBusy();
    try {
      let slice = performance.now();
      for (let st = gen.next(); !st.done; st = gen.next()) {
        if (performance.now() - slice > 12) {
          await nextFrame();
          slice = performance.now();
        }
        if (st.value.type === 'move') {
          engine.endBusy();
          await this.showAIMove(st.value.armyId, st.value.plane, st.value.tiles);
          engine.beginBusy();
          continue;
        }
        const e = st.value.engagement;
        const involvesHuman = e.attacker === this.human || e.defender === this.human;
        if (involvesHuman) {
          engine.endBusy();
          this.changed();
          this.view.centerOn(e.plane, e.tile);
          await sleep(350);
          await this.resolve(e);
          this.changed();
          engine.beginBusy();
        } else await this.resolve(e);
        slice = performance.now();
      }
    } finally {
      engine.endBusy();
    }
    // Let the renderer breathe between AI players.
    await sleep(this.animateAI ? 120 : 0);
  }

  /** Animate an AI army's move if the human can see any part of it. */
  private async showAIMove(armyId: number, plane: PlaneId, tiles: number[]) {
    if (!this.animateAI || plane !== this.view.current || !tiles.length) return;
    const vis = this.me.visible[plane];
    if (!tiles.some((t) => vis[t]) && !this.view.revealMap) return;
    // The marker (if it was visible) still stands at the old position.
    await this.view.animateMove(armyId, plane, tiles);
    this.view.updateFog();
    this.view.sync();
  }

  /** Armies with a remembered destination keep walking at turn start. */
  private async continueOrders() {
    for (const a of armiesOf(this.state, this.human)) {
      if (a.dest == null || a.sleeping) continue;
      const army = this.state.armies[a.id];
      if (!army || army.dest == null) continue;
      const path = findPath(this.state, army, army.dest, { allowAttack: false });
      if (!path) {
        army.dest = null;
        continue;
      }
      const res = A.moveArmy(this.state, army.id, path.path);
      if (this.state.armies[res.armyId]?.tile === army.dest) this.state.armies[res.armyId].dest = null;
    }
  }

  // ───────────────────────── info helpers ─────────────────────────

  canFound(): boolean {
    const a = this.selectedArmy();
    if (!a || !TERRAIN[this.state.planes[a.plane].terrain[a.tile]].settle) return false;
    return a.units.some((u) => hasAbility(unitDef(this.state.units[u].def), 'settler'));
  }

  onSeam(): boolean {
    const a = this.selectedArmy();
    return !!a && !!seamAt(this.state, a.plane, a.tile);
  }

  tileOwnerCity(plane: PlaneId, tile: number) {
    const grid = gridOf(this.state);
    let best: { name: string; d: number } | null = null;
    for (const c of Object.values(this.state.cities)) {
      if (c.plane !== plane) continue;
      const d = grid.distance(c.tile, tile);
      if (d <= 3 && (!best || d < best.d)) best = { name: c.name, d };
    }
    return best;
  }

  /** Replace the state (load game). */
  loadState(state: GameState) {
    this.state = state;
    this.view.setState(state);
    updateAllVision(state);
    this.seenEvents = state.events.length;
    this.start();
  }

  beginFirstTurn() {
    beginPlayerTurn(this.state, this.state.currentPlayer);
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** Wait for the next drawn frame (or a moment, if the window is hidden and frames have stopped). */
export function nextFrame(): Promise<void> {
  return new Promise((r) => {
    const done = () => r();
    requestAnimationFrame(done);
    setTimeout(done, 50);
  });
}
