/**
 * Runs a tactical battle with a human commanding one side: input handling,
 * AI turns for the other side, animation playback and the battle HUD.
 */
import * as B from '../core/combat/battle';
import { aiActUnit, aiNextUnit, aiOpenSide } from '../core/combat/battleAI';
import { SPELLS } from '../core/data/spells';
import { ABILITY_INFO, unitDef } from '../core/data/units';
import { ACTIVE_INFO, STATUS_INFO, type ActiveId, type StatusId } from '../core/data/abilities';
import { PLANES, TERRAIN } from '../core/data/terrain';
import type { BattleOutcome, Engagement } from '../core/engagement';
import type { GameState } from '../core/types';
import type { Engine, SceneLook } from '../render/engine';
import { BattleView } from '../render/battleView';
import { audio } from '../audio/audio';
import { portrait } from '../render/portraits';
import { clear, h, hex, icon, tip } from '../ui/dom';
import { I } from '../ui/icons';
import { confirmModal } from '../ui/modals';
import type { BattleRunner } from './controller';
import { isKey, keyFor, keyLabel } from '../ui/keymap';

/** How the battle bar names the lie of the field. */
const LAYOUT_NAMES: Record<string, string> = {
  river: 'a river crossing', village: 'a village', ridge: 'a ridge', copses: 'copses', ruins: 'ruins', trenches: 'entrenchments',
  chasm: 'a chasm', pillars: 'a pillared hall', pools: 'black pools', islets: 'islets in the void',
};

export class BattleController implements BattleRunner {
  /** The battle on screen, if any (handy from the dev console). */
  active: BattleSession | null = null;

  constructor(private engine: Engine, private uiHost: HTMLElement, private labels: HTMLElement, private restore: () => void) {}

  run(state: GameState, e: Engagement, humanSides: number[]): Promise<BattleOutcome> {
    const b = B.createBattle(state, e, humanSides);
    this.engine.beginBusy();
    const session = new BattleSession(this.engine, this.uiHost, this.labels, state, b);
    this.engine.endBusy();
    this.active = session;
    audio.setBattle(true);
    audio.setMusic('battle');
    return session.play().then((o) => {
      this.active = null;
      audio.stinger(humanSides.includes(e.attacker) === o.attackerWon);
      audio.setBattle(false);
      session.dispose();
      this.restore();
      return o;
    });
  }
}

class BattleSession {
  private view: BattleView;
  private hud = h('div', { class: 'battle-hud' });
  private top = h('div', { class: 'battle-top panel' });
  private bottom = h('div', { class: 'battle-bottom panel' });
  private logEl = h('div', { class: 'blog panel scroll' });
  private selected: number | null = null;
  private hover = -1;
  private spellMode: string | null = null;
  /** An activated ability waiting for its target. */
  private abilityMode: ActiveId | null = null;
  private humanSide: 0 | 1;
  private endTurnResolve: (() => void) | null = null;
  /** The player's side is fought by the AI (switched on and off at will). */
  private auto = false;
  private acting = false;
  /** The side-turn the AI has opened (retreat check and ritual), and the units it has handled in it. */
  private aiTurn = '';
  private aiDone = new Set<number>();
  private savedRig: { d: number; gd: number; bounds: [number, number, number, number]; heightAt: (x: number, z: number) => number; near: number; far: number; tx: number; tz: number };
  private prevLook: SceneLook;
  private prevScene: import('three').Scene;
  private listeners: [EventTarget, string, EventListener][] = [];

  constructor(private engine: Engine, private uiHost: HTMLElement, labels: HTMLElement, private state: GameState, private b: B.Battle) {
    this.humanSide = b.sides[0].isAI ? 1 : 0;
    this.view = new BattleView(engine, b, labels);
    // Ascendant appearance follows their race
    for (const s of b.sides) {
      if (s.ascendantUid != null) {
        const u = state.units[s.ascendantUid];
        if (u?.race) this.view.setAscendantRace(s.ascendantUid, u.race);
      }
    }
    const rig = engine.rig;
    this.savedRig = { d: rig.distance, gd: rig.goalDistance, bounds: [rig.bounds.min.x, rig.bounds.min.y, rig.bounds.max.x, rig.bounds.max.y], heightAt: rig.heightAt, near: rig.pitchNear, far: rig.pitchFar, tx: rig.goal.x, tz: rig.goal.z };
    this.prevLook = { ...engine.look };
    this.prevScene = engine.scene;
    engine.setScene(this.view.scene, this.view.look());
    rig.heightAt = () => 0;
    rig.bounds.min.set(-6, -4);
    rig.bounds.max.set(6, 6);
    rig.pitchNear = 0.85;
    rig.pitchFar = 1.05;
    rig.minDistance = 9;
    rig.maxDistance = 30;
    rig.jumpTo(0, 1.2);
    rig.distance = rig.goalDistance = 21;

    document.body.classList.add('in-battle');
    this.hud.append(this.top, this.bottom, this.logEl);
    uiHost.appendChild(this.hud);
    this.bindInput();
  }

  private on(t: EventTarget, ev: string, fn: EventListener) {
    t.addEventListener(ev, fn);
    this.listeners.push([t, ev, fn]);
  }

  private bindInput() {
    const canvas = this.engine.canvas;
    this.on(canvas, 'mousemove', ((e: MouseEvent) => {
      const t = this.view.pickTile(e.clientX, e.clientY);
      if (t !== this.hover) {
        this.hover = t;
        this.refresh();
      }
    }) as EventListener);
    this.on(canvas, 'mousedown', ((e: MouseEvent) => {
      if (e.button === 0 || e.button === 2) void this.click(this.view.pickTile(e.clientX, e.clientY), e.button === 2);
    }) as EventListener);
    this.on(canvas, 'contextmenu', ((e: Event) => e.preventDefault()) as EventListener);
    this.on(window, 'keydown', ((e: KeyboardEvent) => {
      if (document.querySelector('.modal-back')) return;
      const k = e.key.toLowerCase();
      if (isKey('battleAuto', k)) this.toggleAuto();
      else if (k === 'enter' || isKey('battleEnd', k)) this.endTurn();
      else if (isKey('battleDefend', k)) this.defend();
      else if (isKey('battleNext', k) || k === 'tab') {
        e.preventDefault();
        this.selectNext(true);
      } else if (k === 'escape') {
        this.spellMode = null;
        this.abilityMode = null;
        this.render();
      } else {
        // Ability hotkeys (Q, W, R) for the selected unit.
        const sel = this.unit(this.selected);
        const id = sel?.actives.find((a) => ACTIVE_INFO[a].key === k);
        if (sel && id) void this.startAbility(id);
      }
    }) as EventListener);
    this.on(canvas, 'wheel', ((e: WheelEvent) => {
      this.engine.rig.zoomBy(e.deltaY > 0 ? 1.1 : 0.9);
    }) as EventListener);
  }

  private get myTurn(): boolean {
    return !this.b.over && this.b.active === this.humanSide && !this.auto && !this.acting;
  }

  async play(): Promise<BattleOutcome> {
    this.render();
    await this.view.playFx(this.drain(), true);
    let guard = 0;
    while (!this.b.over && guard++ < 1000) {
      const active = this.b.active as 0 | 1;
      const person = !this.b.sides[active].isAI;
      if (person && !this.auto) {
        // The side whose turn it is takes the controls (two people at the table: each in turn).
        this.humanSide = active;
        this.selectNext(false);
        this.render();
        // Ends with the turn, or when Auto is switched on part-way through it.
        await new Promise<void>((res) => (this.endTurnResolve = res));
        this.endTurnResolve = null;
      } else await this.aiSideTurn(active, person);
    }
    await this.view.playFx(this.drain(), true);
    // The field is won: the victors cheer before the field closes.
    if (this.b.winner != null) this.view.celebrate(this.b.winner);
    await new Promise((r) => setTimeout(r, this.b.winner != null ? 1100 : 500));
    return B.battleOutcome(this.b);
  }

  /**
   * The AI plays the active side a unit at a time, so the player can take
   * command back between any two of them (their own side under Auto).
   */
  private async aiSideTurn(active: 0 | 1, person: boolean) {
    const b = this.b;
    // Auto switched on in the middle of the player's own action: let it finish first.
    while (this.acting) await new Promise((r) => setTimeout(r, 40));
    const key = `${b.round}:${active}`;
    const fast = person;
    if (this.aiTurn !== key) {
      this.aiTurn = key;
      this.aiDone = new Set();
      this.render();
      const going = aiOpenSide(b);
      await this.view.playFx(this.drain(), fast);
      if (!going) return;
    }
    while (!b.over && b.active === active) {
      // The player has taken command again: hand back the rest of the turn.
      if (person && !this.auto) return;
      const u = aiNextUnit(b, this.aiDone);
      if (!u) {
        B.endSideTurn(b);
        break;
      }
      aiActUnit(b, u, this.aiDone);
      this.render();
      await this.view.playFx(this.drain(), fast);
    }
    this.render();
  }

  private drain(): B.BattleFx[] {
    const fx = this.b.fx.splice(0, this.b.fx.length);
    for (const f of fx) if (f.t === 'turn') this.render();
    return fx;
  }

  private unit(uid: number | null): B.BUnit | undefined {
    return uid == null ? undefined : B.getUnit(this.b, uid);
  }

  private selectNext(cycle: boolean) {
    const mine = B.liveUnits(this.b, this.humanSide).filter((u) => B.unitCanAct(this.b, u) && !B.has(u, 'settler'));
    if (!mine.length) {
      this.selected = null;
      this.refresh();
      return;
    }
    const idx = mine.findIndex((u) => u.uid === this.selected);
    if (!cycle && idx >= 0) return;
    this.selected = mine[(idx + 1) % mine.length].uid;
    this.refresh();
  }

  private async click(tile: number, right: boolean) {
    if (!this.myTurn || tile < 0) return;
    const b = this.b;
    const target = B.unitAt(b, tile);
    if (this.spellMode) {
      if (target) await this.castSpell(this.spellMode, target.uid);
      return;
    }
    if (this.abilityMode) {
      const sel0 = this.unit(this.selected);
      const id = this.abilityMode;
      this.abilityMode = null;
      if (sel0 && target && target.side !== this.humanSide && B.activeTargets(b, sel0, id).has(target.uid)) {
        this.acting = true;
        try {
          B.useActive(b, sel0.uid, id, target.uid);
          await this.view.playFx(this.drain());
        } finally {
          this.acting = false;
        }
        this.selectNext(true);
      }
      this.render();
      return;
    }
    const sel = this.unit(this.selected);
    if (target && target.side === this.humanSide && !right) {
      this.selected = target.uid;
      this.refresh();
      return;
    }
    if (!sel || !B.unitCanAct(b, sel)) return;
    this.acting = true;
    try {
      if (target && target.side !== this.humanSide) {
        if (B.canShoot(b, sel, target)) B.rangedAttack(b, sel.uid, target.uid);
        else {
          const opts = B.meleeOptions(b, sel);
          const from = opts.get(target.uid);
          if (from == null) return;
          if (from !== sel.pos) B.moveUnit(b, sel.uid, from);
          B.meleeAttack(b, sel.uid, target.uid);
        }
      } else if (target && target.side === this.humanSide && B.has(sel, 'healer')) {
        B.healAlly(b, sel.uid, target.uid);
      } else if (!target && B.isFortification(b.tiles[tile])) {
        // Batter the wall, gate or tower — stepping up to it first if need be.
        const from = this.breachFrom(sel, tile);
        if (from == null) return;
        if (from !== sel.pos) B.moveUnit(b, sel.uid, from);
        B.attackStructure(b, sel.uid, tile);
      } else if (!target) {
        if (!B.moveUnit(b, sel.uid, tile)) return;
      }
      await this.view.playFx(this.drain());
    } finally {
      this.acting = false;
    }
    const s2 = this.unit(this.selected);
    if (!s2 || !B.unitCanAct(b, s2) || (s2.movesLeft <= 0 && !this.hasAttackOption(s2))) this.selectNext(true);
    this.render();
  }

  private hasAttackOption(u: B.BUnit): boolean {
    return B.meleeOptions(this.b, u).size > 0 || B.liveUnits(this.b, (1 - u.side) as 0 | 1).some((e) => B.canShoot(this.b, u, e)) || this.breachable(u).length > 0;
  }

  /** Where `u` could strike the fortification at `pos` from this activation (here first), or null. */
  private breachFrom(u: B.BUnit, pos: number): number | null {
    if (B.breachMode(this.b, u, pos)) return u.pos;
    for (const from of B.reachable(this.b, u).keys()) if (B.breachMode(this.b, u, pos, from) === 'melee') return from;
    return null;
  }

  private breachable(u: B.BUnit): number[] {
    if (!this.b.walls || u.side !== 0) return [];
    const out: number[] = [];
    for (let i = 0; i < this.b.tiles.length; i++) if (B.isFortification(this.b.tiles[i]) && this.breachFrom(u, i) != null) out.push(i);
    return out;
  }

  private defend() {
    if (!this.myTurn || this.selected == null) return;
    B.defendUnit(this.b, this.selected);
    void this.view.playFx(this.drain());
    this.selectNext(true);
    this.render();
  }

  private endTurn() {
    if (!this.myTurn) return;
    this.spellMode = null;
    B.endSideTurn(this.b);
    this.endTurnResolve?.();
  }

  private async castSpell(spellId: string, targetUid?: number) {
    const prob = B.spellProblem(this.b, this.humanSide, spellId, targetUid);
    if (prob) return;
    this.acting = true;
    B.castCombatSpell(this.b, this.humanSide, spellId, targetUid);
    this.spellMode = null;
    await this.view.playFx(this.drain());
    this.acting = false;
    this.render();
  }

  private async startSpell(spellId: string) {
    const sp = SPELLS[spellId];
    if (sp.target === 'allEnemies' || sp.target === 'allAllies') await this.castSpell(spellId);
    else {
      this.spellMode = spellId;
      this.refresh();
    }
  }

  private async startAbility(id: ActiveId) {
    const sel = this.unit(this.selected);
    if (!this.myTurn || !sel || !B.activeReady(sel, id) || sel.acted) return;
    this.spellMode = null;
    if (ACTIVE_INFO[id].target === 'self') {
      this.acting = true;
      try {
        B.useActive(this.b, sel.uid, id);
        await this.view.playFx(this.drain());
      } finally {
        this.acting = false;
      }
      this.selectNext(true);
      this.render();
      return;
    }
    if (B.activeTargets(this.b, sel, id).size === 0) return;
    this.abilityMode = this.abilityMode === id ? null : id;
    this.render();
  }

  private async retreat() {
    if (!this.myTurn) return;
    if (!(await confirmModal('Retreat?', 'Your units withdraw. Those in contact with the enemy suffer a parting blow, and the battle is lost.', 'Retreat'))) return;
    B.retreat(this.b, this.humanSide);
    this.endTurnResolve?.();
  }

  /** Hand the battle to the AI, or take command back (from the next unit on). */
  private toggleAuto() {
    if (this.b.over) return;
    this.auto = !this.auto;
    this.spellMode = null;
    this.abilityMode = null;
    if (this.auto) this.endTurnResolve?.();
    this.render();
  }

  // ───────────────────────── rendering ─────────────────────────

  private refresh() {
    const b = this.b;
    const sel = this.unit(this.selected);
    let reach: number[] = [];
    let attack: number[] = [];
    let spell: number[] = [];
    if (this.myTurn && this.spellMode) {
      const sp = SPELLS[this.spellMode];
      const side = sp.target === 'ally' ? this.humanSide : ((1 - this.humanSide) as 0 | 1);
      spell = B.liveUnits(b, side).map((u) => u.pos);
    } else if (this.myTurn && this.abilityMode && sel) {
      for (const [uid] of B.activeTargets(b, sel, this.abilityMode)) spell.push(B.getUnit(b, uid)!.pos);
    } else if (this.myTurn && sel && B.unitCanAct(b, sel)) {
      reach = [...B.reachable(b, sel).keys()];
      const melee = B.meleeOptions(b, sel);
      for (const e of B.liveUnits(b, (1 - this.humanSide) as 0 | 1)) if (melee.has(e.uid) || B.canShoot(b, sel, e)) attack.push(e.pos);
      attack.push(...this.breachable(sel));
    }
    this.view.highlight({ reach, attack, spell, hover: this.hover, selected: this.selected });
  }

  private render() {
    this.refresh();
    const b = this.b;
    const s0 = b.sides[0];
    const s1 = b.sides[1];
    clear(this.top);
    const side = (s: B.BattleSide, i: number) => h('span', { class: 'side', style: { opacity: b.active === i ? '1' : '0.55' } }, h('span', { class: 'dot', style: { background: hex(s.color) } }), s.name, h('span', { class: 'muted', style: { fontFamily: 'var(--font)', fontSize: '12px' } }, `${B.liveUnits(b, i as 0 | 1).length} unit${B.liveUnits(b, i as 0 | 1).length === 1 ? '' : 's'}`));
    this.top.append(side(s0, 0), h('span', { class: 'vs' }, `Round ${b.round} · ${TERRAIN[b.terrain].name}${b.layout && LAYOUT_NAMES[b.layout] ? ` (${LAYOUT_NAMES[b.layout]})` : ''}, ${PLANES[b.plane].name}${b.cityName ? ' · ' + b.cityName : ''}`), side(s1, 1));

    clear(this.bottom);
    const sel = this.unit(this.selected);
    if (sel) {
      const d = unitDef(sel.def);
      const owner = b.sides[sel.side].color;
      const race = sel.ascendant ? this.state.units[sel.uid]?.race : undefined;
      const stats = h(
        'div',
        { class: 'bstats' },
        h('span', null, icon(I.heart), ` ${sel.hp}/${sel.maxHp}`),
        h('span', null, icon(I.sword), ` ${B.effAttack(b, sel)} × ${sel.damage}`),
        h('span', null, icon(I.shield), ` ${B.effDefense(b, sel)}`),
        h('span', null, icon(I.resist), ` ${B.effResistance(sel)}`),
        h('span', null, icon(I.boot), ` ${sel.movesLeft}/${sel.speed + sel.buffs.speed}`),
        sel.ranged ? h('span', null, icon(I.bow), ` ${sel.ranged.attack} × ${sel.ranged.damage} · ${sel.ammo}`) : h('span'),
      );
      const abil = h('div', { class: 'blist' }, ...sel.abilities.filter((a) => a !== 'summoned').map((a) => {
        const t = h('span', { class: 'tag' }, ABILITY_INFO[a].name);
        tip(t, ABILITY_INFO[a].desc);
        return t;
      }), ...(Object.entries(sel.status) as [StatusId, number][]).map(([st, n]) => {
        const info = STATUS_INFO[st];
        const t = h('span', { class: 'tag status', style: { borderColor: info.color, color: info.color } }, `${info.name} ${n}`);
        tip(t, `<div class="tt-title">${info.name}</div>${info.desc}<br>${n} more turn${n > 1 ? 's' : ''}.`);
        return t;
      }));
      this.bottom.append(h('div', { class: 'binfo' }, h('img', { src: portrait(sel.def, owner, race) }), h('div', { class: 'col', style: { gap: '4px' } }, h('b', { class: 'title' }, sel.name), h('span', { class: 'muted', style: { fontSize: '11px' } }, d.desc), stats, abil)));
    }
    const acts = h('div', { class: 'col', style: { gap: '6px', justifyContent: 'center' } });
    const row1 = h('div', { class: 'row' });
    const row2 = h('div', { class: 'row' });
    const my = this.myTurn;
    row1.append(
      h('button', { class: 'btn', disabled: !my || this.selected == null, onclick: () => this.defend() }, icon(I.shield), 'Entrench (D)'),
      h('button', { class: 'btn', disabled: !my, onclick: () => this.selectNext(true) }, icon(I.next), 'Next (Space)'),
      h('button', { class: 'btn primary', disabled: !my, onclick: () => this.endTurn() }, 'End Turn (E)'),
    );
    const side0 = b.sides[this.humanSide];
    const spells = side0.ascendantUid != null && B.getUnit(b, side0.ascendantUid)?.alive ? side0.spells : [];
    // The selected unit's activated abilities.
    if (sel && sel.side === this.humanSide) {
      for (const id of sel.actives) {
        const info = ACTIVE_INFO[id];
        const cd = sel.cooldowns[id] ?? 0;
        const usable = my && !sel.acted && cd === 0 && (info.target === 'self' || B.activeTargets(b, sel, id).size > 0);
        const btn = h('button', { class: `btn small ability ${this.abilityMode === id ? 'active' : ''}`, disabled: !usable, onclick: () => void this.startAbility(id) }, `${info.name} (${info.key.toUpperCase()})`, cd ? h('span', { class: 'cd' }, ` ${cd}`) : null);
        tip(btn, `<div class="tt-title">${info.name}</div>${info.desc}<br>Cooldown ${info.cooldown} turns.${cd ? `<br><b class="bad">Ready in ${cd} turn${cd > 1 ? 's' : ''}.</b>` : ''}`);
        row2.appendChild(btn);
      }
    }
    for (const id of spells) {
      const sp = SPELLS[id];
      const prob = B.spellProblem(b, this.humanSide, id, sp.target === 'enemy' || sp.target === 'ally' ? -1 : undefined);
      const blocking = prob && !/Choose/.test(prob);
      const btn = h('button', { class: `btn small ${this.spellMode === id ? 'active' : ''}`, disabled: !my || !!blocking, onclick: () => void this.startSpell(id) }, icon(I.cast, 'ic lore'), `${sp.name} (${sp.mana})`);
      tip(btn, `<div class="tt-title">${sp.name}</div>${sp.desc}<br>Aether ${sp.mana} · you have ${side0.mana}${blocking ? `<br><b class="bad">${prob}</b>` : ''}`);
      row2.appendChild(btn);
    }
    row2.append(
      h('span', { class: 'spacer' }),
      h('button', { class: `btn small ${this.auto ? 'active' : ''}`, disabled: b.over, title: this.auto ? 'Take command again from the next unit' : 'Let your officers fight it out; switch back at any time', onclick: () => this.toggleAuto() }, icon(I.auto), this.auto ? `Take command (${keyLabel(keyFor('battleAuto'))})` : `Auto (${keyLabel(keyFor('battleAuto'))})`),
      h('button', { class: 'btn small danger', disabled: !my, onclick: () => void this.retreat() }, icon(I.run), 'Retreat'),
    );
    acts.append(row1, row2);
    if (!my) acts.appendChild(h('div', { class: 'muted', style: { fontSize: '12px', textAlign: 'center' } }, this.auto ? 'Your officers have the field \u2014 take command at any time.' : `${b.sides[b.active].name} is acting…`));
    else if (this.abilityMode) acts.appendChild(h('div', { class: 'warn', style: { fontSize: '12px', textAlign: 'center' } }, `Choose a target for ${ACTIVE_INFO[this.abilityMode].name} (Esc to cancel)`));
    else if (this.spellMode) acts.appendChild(h('div', { class: 'warn', style: { fontSize: '12px', textAlign: 'center' } }, `Choose a target for ${SPELLS[this.spellMode].name} (Esc to cancel)`));
    this.bottom.appendChild(acts);

    clear(this.logEl);
    this.logEl.style.display = b.log.length ? '' : 'none';
    for (const line of b.log.slice(-14)) this.logEl.appendChild(h('div', null, line));
    this.logEl.scrollTop = this.logEl.scrollHeight;
  }

  dispose() {
    for (const [t, ev, fn] of this.listeners) t.removeEventListener(ev, fn);
    this.view.dispose();
    this.hud.remove();
    document.body.classList.remove('in-battle');
    const rig = this.engine.rig;
    rig.heightAt = this.savedRig.heightAt;
    rig.bounds.min.set(this.savedRig.bounds[0], this.savedRig.bounds[1]);
    rig.bounds.max.set(this.savedRig.bounds[2], this.savedRig.bounds[3]);
    rig.pitchNear = this.savedRig.near;
    rig.pitchFar = this.savedRig.far;
    rig.minDistance = 6;
    rig.maxDistance = 48;
    rig.distance = this.savedRig.d;
    rig.goalDistance = this.savedRig.gd;
    rig.jumpTo(this.savedRig.tx, this.savedRig.tz);
    this.engine.setScene(this.prevScene, this.prevLook);
    void this.uiHost;
  }
}
