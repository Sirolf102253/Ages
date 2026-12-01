/**
 * The scenario editor: a world on screen, a palette of tools (ground, towns,
 * armies) and the scenario's particulars (title, briefing, Powers,
 * objectives, deadline). Left click (or drag) uses the tool, right click
 * takes away, right drag pans, the wheel zooms, 1–3 change worlds.
 */
import type { Engine } from '../render/engine';
import { MapView } from '../render/mapView';
import { TERRAIN, PLANES, PLANE_IDS, type PlaneId, type TerrainId } from '../core/data/terrain';
import { RACES, type RaceId } from '../core/data/races';
import { UNITS, buildableUnits, hasAbility, type UnitDef } from '../core/data/units';
import { NEUTRAL, type GameState } from '../core/types';
import { addUnit, paintTerrain, placeCity, removeCity, removeUnitAt, scenarioProblems, setCityOwner, type ScenarioMeta } from '../core/scenario';
import type { Objective } from '../core/campaign';
import { cityAt } from '../core/state';
import { gameDate } from '../core/calendar';
import { clear, h, hex, icon } from '../ui/dom';
import { I } from '../ui/icons';
import { confirmModal } from '../ui/modals';
import { exportScenario, saveScenario } from './scenarios';
import { isKey } from '../ui/keymap';

type Tool = 'ground' | 'towns' | 'armies';

export interface EditorHooks {
  play(state: GameState, meta: ScenarioMeta): void;
  exit(): void;
}

export class EditorSession {
  readonly view: MapView;
  private tool: Tool = 'ground';
  private terrain: TerrainId;
  private owner = 0;
  private unit: string;
  private left: HTMLElement;
  private right: HTMLElement;
  private toast: HTMLElement;
  private toastTimer = 0;
  private listeners: [EventTarget, string, EventListener][] = [];
  private painted = false;
  private hover = -1;
  private unhookPan: () => void;
  private keys = new Set<string>();
  private dirty = false;

  constructor(private engine: Engine, ui: HTMLElement, labels: HTMLElement, readonly state: GameState, readonly meta: ScenarioMeta, private hooks: EditorHooks) {
    this.view = new MapView(engine, state, 0, labels);
    this.view.revealMap = true;
    this.view.updateFog();
    this.view.sync();
    const cap = state.cities[state.players[0].capitalId ?? -1] ?? Object.values(state.cities)[0];
    this.view.showPlane(cap?.plane ?? 0);
    if (cap) this.view.centerOn(cap.plane, cap.tile, true);
    this.terrain = this.terrains()[0];
    this.unit = this.units()[0]?.id ?? 'mon_werewolf';
    this.left = h('div', { class: 'editor-tools panel' });
    this.right = h('div', { class: 'editor-side panel' });
    this.toast = h('div', { class: 'editor-toast' });
    ui.append(this.left, this.right, this.toast);
    document.body.classList.add('in-editor');
    this.bind();
    this.unhookPan = engine.onFrame((dt) => {
      if (document.querySelector('.modal-back') || document.activeElement?.matches('input, textarea, select')) return;
      const sp = engine.rig.distance * 0.9 * dt;
      const held = (a: 'panUp' | 'panDown' | 'panLeft' | 'panRight') => [...this.keys].some((k) => isKey(a, k));
      const dx = (held('panRight') ? sp : 0) - (held('panLeft') ? sp : 0);
      const dz = (held('panDown') ? sp : 0) - (held('panUp') ? sp : 0);
      if (dx || dz) engine.rig.panBy(dx, dz);
    });
    this.render();
  }

  // ───────────────────────── tools ─────────────────────────

  private get plane(): PlaneId {
    return this.view.current;
  }

  private terrains(): TerrainId[] {
    return (Object.keys(TERRAIN) as TerrainId[]).filter((t) => TERRAIN[t].plane === this.plane);
  }

  /** What an owner may field: a Power's own troops and the navy; independents, monsters and the world's own peoples. */
  private units(): UnitDef[] {
    const ok = (d: UnitDef) => !hasAbility(d, 'ascendant') && !hasAbility(d, 'companion') && !hasAbility(d, 'summoned') && (d.plane == null || d.plane === this.plane);
    if (this.owner !== NEUTRAL) return buildableUnits(this.state.players[this.owner].race).filter(ok);
    const natives = (Object.keys(RACES) as RaceId[]).filter((r) => RACES[r].plane === this.plane);
    return Object.values(UNITS).filter((d) => ok(d) && (d.race === 'monster' || natives.includes(d.race as RaceId)) && !hasAbility(d, 'settler'));
  }

  private apply(tile: number, remove: boolean): void {
    if (tile < 0) return;
    let err: string | null = null;
    if (this.tool === 'ground') {
      if (remove) return;
      if (this.state.planes[this.plane].terrain[tile] === this.terrain) return;
      err = paintTerrain(this.state, this.plane, tile, this.terrain);
      if (!err) this.painted = true;
    } else if (this.tool === 'towns') {
      const city = cityAt(this.state, this.plane, tile);
      if (remove) err = city ? removeCity(this.state, city) : null;
      else err = city ? setCityOwner(this.state, city, this.owner) : placeCity(this.state, this.plane, tile, this.owner);
    } else if (this.tool === 'armies') {
      err = remove ? removeUnitAt(this.state, this.plane, tile) : addUnit(this.state, this.plane, tile, this.owner, this.unit);
    }
    if (err) this.say(err);
    else {
      this.dirty = true;
      if (this.tool !== 'ground') {
        this.view.sync();
        this.render();
      }
    }
  }

  private say(text: string): void {
    this.toast.textContent = text;
    this.toast.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toast.classList.remove('show'), 2600);
  }

  // ───────────────────────── input ─────────────────────────

  private on(t: EventTarget, ev: string, fn: EventListener, opts?: AddEventListenerOptions) {
    t.addEventListener(ev, fn, opts);
    this.listeners.push([t, ev, fn]);
  }

  private bind(): void {
    const canvas = this.engine.canvas;
    let down: { x: number; y: number; button: number; moved: boolean } | null = null;
    let last = -1;
    this.on(canvas, 'mousedown', ((e: MouseEvent) => {
      down = { x: e.clientX, y: e.clientY, button: e.button, moved: false };
      if (e.button === 0) {
        last = this.view.pickTile(e.clientX, e.clientY);
        this.apply(last, false);
      }
    }) as EventListener);
    this.on(window, 'mousemove', ((e: MouseEvent) => {
      const t = e.target === canvas ? this.view.pickTile(e.clientX, e.clientY) : -1;
      if (t !== this.hover) {
        this.hover = t;
        this.view.setOverlay({ hover: t });
      }
      if (!down) return;
      if (down.button === 2 && (e.buttons & 2)) {
        const dx = e.clientX - down.x;
        const dy = e.clientY - down.y;
        if (down.moved || Math.abs(dx) + Math.abs(dy) > 5) {
          const k = this.engine.rig.distance / 600;
          this.engine.rig.panBy(-dx * k, -dy * k * 1.3);
          down.x = e.clientX;
          down.y = e.clientY;
          down.moved = true;
        }
      } else if (down.button === 0 && (e.buttons & 1) && this.tool === 'ground' && t >= 0 && t !== last) {
        // Painting as the brush is dragged.
        last = t;
        this.apply(t, false);
      }
    }) as EventListener);
    this.on(window, 'mouseup', ((e: MouseEvent) => {
      if (!down) return;
      const d = down;
      down = null;
      if (d.button === 2 && !d.moved) this.apply(this.view.pickTile(e.clientX, e.clientY), true);
      if (d.button === 0 && this.painted) {
        this.painted = false;
        this.view.rebuildPlane(this.plane);
        this.view.setOverlay({ hover: this.hover });
        this.render();
      }
    }) as EventListener);
    this.on(canvas, 'contextmenu', ((e: Event) => e.preventDefault()) as EventListener);
    this.on(canvas, 'wheel', ((e: WheelEvent) => {
      e.preventDefault();
      this.engine.rig.zoomBy(e.deltaY > 0 ? 1.12 : 0.89);
    }) as EventListener, { passive: false });
    this.on(window, 'keydown', ((e: KeyboardEvent) => {
      if (document.querySelector('.modal-back') || (e.target as HTMLElement)?.matches?.('input, textarea, select')) return;
      const k = e.key.toLowerCase();
      this.keys.add(k);
      if (isKey('plane1', k) || isKey('plane2', k) || isKey('plane3', k)) this.switchPlane((isKey('plane1', k) ? 0 : isKey('plane2', k) ? 1 : 2) as PlaneId);
    }) as EventListener);
    this.on(window, 'keyup', ((e: KeyboardEvent) => {
      this.keys.delete(e.key.toLowerCase());
    }) as EventListener);
    this.on(window, 'blur', (() => this.keys.clear()) as EventListener);
  }

  private switchPlane(p: PlaneId): void {
    this.view.showPlane(p);
    const anchor = Object.values(this.state.cities).find((c) => c.plane === p);
    if (anchor) this.view.centerOn(p, anchor.tile, true);
    if (!this.terrains().includes(this.terrain)) this.terrain = this.terrains()[0];
    if (!this.units().some((u) => u.id === this.unit)) this.unit = this.units()[0]?.id ?? this.unit;
    this.render();
  }

  // ───────────────────────── panels ─────────────────────────

  private ownerName(o: number): string {
    return o === NEUTRAL ? 'Independent' : this.state.players[o].name;
  }

  private render(): void {
    this.renderTools();
    this.renderSide();
  }

  private renderTools(): void {
    const el = this.left;
    clear(el);
    el.appendChild(h('div', { class: 'seg' }, PLANE_IDS.map((p) => h('button', { class: `btn small ${this.plane === p ? 'active' : ''}`, onclick: () => this.switchPlane(p) }, PLANES[p].name.replace(/^The /, '')))));
    el.appendChild(h('div', { class: 'seg' }, (['ground', 'towns', 'armies'] as Tool[]).map((t) => h('button', { class: `btn ${this.tool === t ? 'active' : ''}`, onclick: () => { this.tool = t; this.render(); } }, t === 'ground' ? 'Ground' : t === 'towns' ? 'Towns' : 'Armies'))));
    if (this.tool === 'ground') {
      el.appendChild(h('div', { class: 'muted editor-hint' }, 'Click or drag to paint. Towns, armies and sites keep the ground they need.'));
      el.appendChild(h('div', { class: 'editor-terrains' }, this.terrains().map((t) => h('button', { class: `btn small terrain-pick ${this.terrain === t ? 'active' : ''}`, onclick: () => { this.terrain = t; this.render(); } },
        h('span', { class: 'swatch', style: { background: hex(TERRAIN[t].color) } }), TERRAIN[t].name))));
    } else {
      const owners = [...this.state.players.map((p) => p.id), NEUTRAL];
      el.appendChild(h('div', { class: 'field' }, h('label', null, 'For'), h('div', { class: 'editor-owners' }, owners.map((o) => h('button', {
        class: `btn small ${this.owner === o ? 'active' : ''}`,
        onclick: () => { this.owner = o; if (!this.units().some((u) => u.id === this.unit)) this.unit = this.units()[0]?.id ?? this.unit; this.render(); },
      }, h('span', { class: 'swatch', style: { background: o === NEUTRAL ? '#6a6258' : hex(this.state.players[o].color) } }), this.ownerName(o))))));
      if (this.tool === 'towns') {
        el.appendChild(h('div', { class: 'muted editor-hint' }, 'Click land to found a town, or a town to hand it over. Right-click a town to raze it. A Power’s first town is its capital.'));
      } else {
        el.appendChild(h('div', { class: 'muted editor-hint' }, 'Click to add to the stack there (eight at most); right-click to take one away.'));
        const sel = h('select', { class: 'editor-unit', onchange: (e: Event) => { this.unit = (e.target as HTMLSelectElement).value; } }) as HTMLSelectElement;
        for (const tier of [1, 2, 3, 4]) {
          const group = h('optgroup', { label: `Rank ${tier}` });
          for (const d of this.units().filter((u) => u.tier === tier)) group.appendChild(h('option', { value: d.id, selected: d.id === this.unit }, `${d.name}${d.race === 'navy' ? ' (navy)' : ''}`));
          if (group.childElementCount) sel.appendChild(group);
        }
        el.appendChild(h('div', { class: 'field' }, h('label', null, 'Unit'), sel));
      }
    }
    el.appendChild(h('div', { class: 'muted editor-hint' }, 'Right-drag or WASD to pan · wheel to zoom · 1 2 3 for the worlds.'));
  }

  private objectiveText(o: Objective): string {
    const name = (p: number) => this.state.players[p]?.name ?? '?';
    switch (o.kind) {
      case 'capital': return `Take ${name(o.player)}’s capital`;
      case 'eliminate': return `Destroy ${name(o.player)}`;
      case 'take': return `Take ${o.count} of ${name(o.player)}’s towns`;
      case 'cities': return `Hold ${o.count} towns at once`;
      case 'survive': return `Keep your capital until ${gameDate(this.state, o.turn)}`;
    }
  }

  private renderSide(): void {
    const el = this.right;
    const m = this.meta;
    clear(el);
    const title = h('input', { type: 'text', value: m.title, placeholder: 'The scenario’s title', maxlength: '60', oninput: (e: Event) => { m.title = (e.target as HTMLInputElement).value; this.dirty = true; } });
    const brief = h('textarea', { rows: '4', placeholder: 'The briefing: who, where, and what for.', oninput: (e: Event) => { m.briefing = (e.target as HTMLTextAreaElement).value; this.dirty = true; } }, m.briefing);
    el.append(h('div', { class: 'field' }, h('label', null, 'Title'), title), h('div', { class: 'field' }, h('label', null, 'Briefing'), brief));

    el.appendChild(h('div', { class: 'sect-title' }, 'Powers'));
    for (const p of this.state.players) {
      const name = h('input', { type: 'text', value: p.name, maxlength: '40', onchange: (e: Event) => { p.name = (e.target as HTMLInputElement).value.trim() || p.name; this.dirty = true; this.render(); } });
      el.appendChild(h('div', { class: 'editor-power' },
        h('span', { class: 'swatch', style: { background: hex(p.color) } }), name,
        h('span', { class: 'muted', style: { fontSize: '11px' } }, RACES[p.race].short),
        h('button', { class: `btn small ${p.isAI ? '' : 'active'}`, title: 'Played by a person or by the AI', onclick: () => { p.isAI = !p.isAI; this.dirty = true; this.render(); } }, p.isAI ? 'AI' : 'Person')));
    }

    el.appendChild(h('div', { class: 'sect-title' }, 'Victory'));
    if (!m.objectives.length) el.appendChild(h('div', { class: 'muted', style: { fontSize: '12px' } }, 'No objectives: the ordinary game (conquest, or the Great Work).'));
    m.objectives.forEach((o, i) => el.appendChild(h('div', { class: 'editor-objective' }, h('span', null, o.text),
      h('button', { class: 'btn small danger', onclick: () => { m.objectives.splice(i, 1); this.dirty = true; this.render(); } }, icon(I.close)))));
    const rivals = this.state.players.filter((p) => p.isAI);
    const kind = h('select', null, h('option', { value: 'capital' }, 'Take a capital'), h('option', { value: 'eliminate' }, 'Destroy a Power'), h('option', { value: 'take' }, 'Take some of its towns'), h('option', { value: 'cities' }, 'Hold so many towns'), h('option', { value: 'survive' }, 'Hold out until…')) as HTMLSelectElement;
    const who = h('select', null, rivals.map((p) => h('option', { value: String(p.id) }, p.name))) as HTMLSelectElement;
    const n = h('input', { type: 'number', min: '1', max: '200', value: '3', style: { width: '64px' } }) as HTMLInputElement;
    const add = h('button', { class: 'btn small', onclick: () => {
      const k = kind.value as Objective['kind'];
      const count = Math.max(1, Math.round(Number(n.value) || 1));
      const player = Number(who.value);
      const o = (k === 'capital' || k === 'eliminate' ? { kind: k, player, text: '' } : k === 'take' ? { kind: k, player, count, text: '' } : k === 'cities' ? { kind: k, count, text: '' } : { kind: k, turn: count, text: '' }) as Objective;
      if ('player' in o && !rivals.length) return this.say('There is no AI rival to name.');
      o.text = this.objectiveText(o);
      m.objectives.push(o);
      this.dirty = true;
      this.render();
    } }, icon(I.plus), 'Add');
    el.appendChild(h('div', { class: 'editor-add' }, kind, who, n, add));
    el.appendChild(h('div', { class: 'muted', style: { fontSize: '11px' } }, 'The number is the count of towns, or the season to hold out until (1 is the first).'));
    const dl = h('input', { type: 'number', min: '0', max: '500', value: m.deadline ? String(m.deadline) : '', placeholder: 'none', style: { width: '80px' }, onchange: (e: Event) => {
      const v = Math.round(Number((e.target as HTMLInputElement).value));
      m.deadline = v > 0 ? v : undefined;
      this.dirty = true;
      this.render();
    } });
    el.appendChild(h('div', { class: 'field row', style: { alignItems: 'center', gap: '8px' } }, h('label', { style: { margin: '0' } }, 'Deadline (seasons)'), dl,
      m.deadline ? h('span', { class: 'muted', style: { fontSize: '11px' } }, `by ${gameDate(this.state, m.deadline)}`) : null));

    const problems = scenarioProblems(this.state, m);
    if (problems.length) el.appendChild(h('div', { class: 'editor-problems' }, problems.slice(0, 5).map((p) => h('div', { class: 'warn' }, p))));
    el.appendChild(h('div', { class: 'row editor-actions' },
      h('button', { class: 'btn', onclick: () => this.save() }, 'Save'),
      h('button', { class: 'btn', onclick: () => exportScenario(m, this.state) }, 'Export…'),
      h('button', { class: 'btn primary', disabled: problems.length > 0, onclick: () => { this.save(); this.hooks.play(this.state, m); } }, 'Play'),
      h('button', { class: 'btn', onclick: () => void this.leave() }, 'Close')));
  }

  private save(): void {
    const err = saveScenario(this.meta, this.state);
    if (err) this.say(err);
    else {
      this.dirty = false;
      this.say(`Saved “${this.meta.title || 'Untitled'}”.`);
    }
  }

  private async leave(): Promise<void> {
    if (this.dirty && !(await confirmModal('Leave the editor?', 'There are changes since the scenario was last saved.', 'Leave without saving'))) return;
    this.hooks.exit();
  }

  dispose(): void {
    for (const [t, ev, fn] of this.listeners) t.removeEventListener(ev, fn);
    this.unhookPan();
    clearTimeout(this.toastTimer);
    this.left.remove();
    this.right.remove();
    this.toast.remove();
    document.body.classList.remove('in-editor');
    this.view.dispose();
  }
}
