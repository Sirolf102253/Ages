/**
 * Application shell: main menu with a living world behind it, starting and
 * ending game sessions, input bindings and the in-game menu.
 */
import { createGame, LANDFORMS, PLAYER_COLORS, type Landform, type NewGameOptions } from '../core/mapgen';
import { gameDate } from '../core/calendar';
import { RACES } from '../core/data/races';
import { isKey, type KeyAction } from '../ui/keymap';
import { PLANES, type PlaneId } from '../core/data/terrain';
import type { GameState } from '../core/types';
import { armyOfUnit } from '../core/state';
import { Engine, type Quality } from '../render/engine';
import { MapView } from '../render/mapView';
import { Hud } from '../ui/hud';
import { ArmyPanel, CityPanel } from '../ui/panels';
import { battlePromptModal, battleResultModal, companionModal, confirmModal, openModal, researchModal, spellbookModal } from '../ui/modals';
import { loadModal, mainMenu, settingsModal, type MenuHooks } from '../ui/menu';
import { h, tip } from '../ui/dom';
import { Controller } from './controller';
import { BattleController } from './battleController';
import { deleteSave, exportSave, loadGame, saveGame } from './saves';
import { audio } from '../audio/audio';
import { diplomacyModal, proposalsModal } from '../ui/diplomacy';
import { heroSheet, itemTip } from '../ui/heroes';
import { itemIcon } from '../ui/itemArt';
import { dispatchModal } from '../ui/dispatches';
import { clearField, recordProgress, setField } from './hall';
import { HERO_MODES, heroMode } from '../core/heroModes';
import type { HeroData } from '../core/heroes';
import { completeChapter, saveRetinue } from './campaigns';
import { retinueOf } from '../core/campaign';
import { unitDef } from '../core/data/units';
import { campaignDef } from '../core/data/campaigns';
import { campaignScreen } from '../ui/campaign';
import { EmpireScreen, abandonEmpire, abandonText, clearEmpire, empireSetup, loadEmpire, saveEmpire, voyageModal } from '../ui/empire';
import { empireHero, seasonName, type EmpireState } from '../core/empire';
import { EMPIRE_CAMPAIGN, scenarioResult, scenarioSummary, settleScenario } from '../core/empireScenario';
import { loadWorld } from '../ui/empireWorld';
import { EditorSession } from './editor';
import { scenariosModal } from '../ui/scenarioMenus';
import { startScenario, type ScenarioMeta } from '../core/scenario';

/** The save slot of an Empire scenario under way. */
const EMPIRE_SLOT = 'empire-battle';
const isEmpireBattle = (s: GameState) => s.campaign?.campaign === EMPIRE_CAMPAIGN;

function storedQuality(): Quality | null {
  try {
    const q = localStorage.getItem('ages.quality');
    if (q === 'low' || q === 'medium' || q === 'high') return q;
  } catch {
    /* ignore */
  }
  return null;
}

function storedFlag(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    return v == null ? fallback : v === '1';
  } catch {
    return fallback;
  }
}

function storeFlag(key: string, v: boolean) {
  try {
    localStorage.setItem(key, v ? '1' : '0');
  } catch {
    /* ignore */
  }
}

interface Session {
  controller: Controller;
  hud: Hud;
  dispose: () => void;
}

export class App {
  readonly engine: Engine;
  private ui = document.getElementById('ui')!;
  private labels = document.getElementById('labels')!;
  private closeMenu: (() => void) | null = null;
  private session: Session | null = null;
  private hooks: MenuHooks;
  private empire: EmpireScreen | null = null;
  private editor: EditorSession | null = null;

  private perfHud: HTMLElement | null = null;

  constructor(canvas: HTMLCanvasElement) {
    const chosen = storedQuality();
    this.engine = new Engine(canvas, chosen ?? 'medium');
    // No GPU acceleration: start on Low unless the player picked a quality themselves.
    if (this.engine.gpu.software && !chosen) this.engine.setQuality('low');
    this.engine.dynamicResolution = storedFlag('ages.dynres', true);
    this.hooks = {
      newGame: (o) => this.newGame(o),
      empire: () => this.openEmpire(),
      load: (s) => this.withLoading('Consulting the archives…', () => this.startSession(s)),
      quality: () => this.engine.quality,
      setQuality: (q) => {
        this.engine.setQuality(q);
        try {
          localStorage.setItem('ages.quality', q);
        } catch {
          /* ignore */
        }
      },
      gpu: () => ({ ...this.engine.gpu }),
      showFps: () => !!this.perfHud,
      setShowFps: (v) => this.setPerfHud(v),
      dynamicResolution: () => this.engine.dynamicResolution,
      setDynamicResolution: (v) => {
        this.engine.dynamicResolution = v;
        storeFlag('ages.dynres', v);
        if (!v && this.engine.renderScale !== 1) {
          this.engine.renderScale = 1;
          this.engine.resize();
        }
      },
      scenarios: () => scenariosModal({ play: (s, m) => this.playScenario(s, m), edit: (s, m) => this.openEditor(s, m) }),
    };
    this.engine.start();
    this.setPerfHud(storedFlag('ages.fps', false));
    // F3 toggles the frame-rate readout anywhere.
    window.addEventListener('keydown', (e) => {
      if (e.key === 'F3') {
        e.preventDefault();
        this.setPerfHud(!this.perfHud);
      }
    });
  }

  /** Frame rate, render scale and graphics driver, for diagnosing slow machines. */
  private setPerfHud(on: boolean) {
    storeFlag('ages.fps', on);
    if (!on) {
      this.perfHud?.remove();
      this.perfHud = null;
      return;
    }
    if (this.perfHud) return;
    const el = h('div', { class: 'perf-hud' });
    document.body.appendChild(el);
    this.perfHud = el;
    let acc = 0;
    const unhook = this.engine.onFrame((dt) => {
      if (!this.perfHud) {
        unhook();
        return;
      }
      acc += dt;
      if (acc < 0.5) return;
      acc = 0;
      const e = this.engine;
      const w = e.renderer.domElement.width;
      const hh = e.renderer.domElement.height;
      el.textContent = `${e.fps.toFixed(0)} fps · ${w}×${hh} (${Math.round(e.renderScale * 100)}%) · ${e.quality} · ${e.gpu.software ? 'SOFTWARE ' : ''}${e.gpu.renderer}`;
      el.classList.toggle('bad', e.fps < 25 || e.gpu.software);
    });
  }

  // ───────────────────────── menu ─────────────────────────

  /** Show the Empire map (the baked world loaded first). */
  private showEmpire(es: EmpireState, after?: () => void) {
    void loadWorld().then((world) => {
      document.querySelectorAll('.modal-back').forEach((m) => m.remove());
      this.closeMenu?.();
      this.closeMenu = null;
      this.endSession();
      this.empire?.dispose();
      this.empire = new EmpireScreen(this.engine, this.ui, this.labels, es, () => this.showMenu(), {
        world,
        scenario: (opts) => this.withLoading('Marching on…', () => {
          const state = createGame(opts);
          saveGame(state, EMPIRE_SLOT);
          this.empire?.dispose();
          this.empire = null;
          this.startSession(state);
        }),
        resume: () => {
          const state = loadGame(EMPIRE_SLOT);
          if (!state || !isEmpireBattle(state)) return false;
          this.empire?.dispose();
          this.empire = null;
          this.withLoading('Back to the field…', () => this.startSession(state));
          return true;
        },
        restart: (next) => this.showEmpire(next),
      });
      after?.();
    });
  }

  /** Empire mode: continue the saved empire, or set up a new one. */
  private openEmpire() {
    const saved = loadEmpire();
    const start = (es: EmpireState) => this.showEmpire(es);
    // A world won and not yet left: the voyage is still open.
    if (saved && saved.winner === saved.human && empireHero(saved)) {
      const world = saved.worldName ?? 'The continent';
      const again = () => this.openEmpire();
      openModal(`${world} Is Yours`, h('div', { class: 'muted' }, `${world} was won in ${seasonName(saved.turn)}. Beyond the charts lie other worlds, with rivals harder than these.`), [
        { label: 'Sail for a new world', primary: true, onClick: () => { setTimeout(() => voyageModal(saved, start, again), 0); } },
        { label: 'A new Empire', onClick: () => { clearEmpire(); setTimeout(() => empireSetup({ start }), 0); } },
      ], { width: '460px' });
      return;
    }
    if (!saved || saved.winner != null) return empireSetup({ start });
    openModal('Empire', h('div', { class: 'muted' }, `Your empire stands at ${seasonName(saved.turn)}.`), [
      { label: 'Continue', primary: true, onClick: () => start(saved) },
      {
        label: 'Begin anew',
        onClick: () => {
          setTimeout(async () => {
            if (!(await confirmModal('Begin anew?', abandonText(saved), 'Begin anew'))) return;
            abandonEmpire(saved);
            empireSetup({ start });
          }, 0);
        },
      },
    ], { width: '420px' });
  }

  showMenu() {
    this.empire?.dispose();
    this.empire = null;
    this.editor?.dispose();
    this.editor = null;
    this.endSession();
    const seed = 1000 + Math.floor(Math.random() * 9000);
    const demo = createGame({
      seed,
      width: 36,
      height: 24,
      players: [
        { name: 'A', race: 'albion', isAI: true, color: PLAYER_COLORS[0], threads: {} },
        { name: 'B', race: 'khem', isAI: true, color: PLAYER_COLORS[1], threads: {} },
        { name: 'C', race: 'tsardom', isAI: true, color: PLAYER_COLORS[2], threads: {} },
      ],
    });
    const view = new MapView(this.engine, demo, 0, this.labels);
    view.scoreFollowsWorld = false;
    audio.setMusic('menu');
    view.revealMap = true;
    view.updateFog();
    view.sync();
    const plane = (Math.floor(Math.random() * 3) as PlaneId);
    view.showPlane(plane);
    const cap = Object.values(demo.cities).find((c) => c.plane === plane && c.owner >= 0) ?? Object.values(demo.cities)[0];
    view.centerOn(cap.plane, cap.tile, true);
    this.engine.rig.distance = this.engine.rig.goalDistance = 15;
    let t = 0;
    const start = this.engine.rig.goal.clone();
    const drift = this.engine.onFrame((dt) => {
      t += dt;
      this.engine.rig.goal.set(start.x + Math.sin(t * 0.05) * 6 - 4, 0, start.z + Math.cos(t * 0.04) * 3);
    });
    const close = mainMenu(this.ui, this.hooks);
    // The backdrop is scenery: no town names or army badges over it.
    document.body.classList.add('in-menu');
    this.closeMenu = () => {
      close();
      drift();
      view.dispose();
      document.body.classList.remove('in-menu');
    };
  }

  /** The scenario editor, on a world of the player's making. */
  private openEditor(state: GameState, meta: ScenarioMeta) {
    this.closeMenu?.();
    this.closeMenu = null;
    this.endSession();
    this.editor?.dispose();
    audio.setMusic('menu');
    this.editor = new EditorSession(this.engine, this.ui, this.labels, state, meta, {
      play: (s, m) => this.playScenario(s, m),
      exit: () => this.showMenu(),
    });
  }

  private playScenario(state: GameState, meta: ScenarioMeta) {
    this.editor?.dispose();
    this.editor = null;
    this.withLoading('Setting the scene…', () => this.startSession(startScenario(state, meta)));
  }

  /** A scenario's opening: its title, briefing and what wins it. */
  private scenarioBriefing(c: Controller) {
    const sc = c.state.scenario!;
    const cs = c.state.campaign;
    const body = h('div', { class: 'col', style: { gap: '10px' } },
      sc.briefing.trim() ? h('div', { style: { lineHeight: '1.55', whiteSpace: 'pre-wrap' } }, sc.briefing) : null,
      h('div', { class: 'sect-title' }, 'To win'),
      cs ? h('ul', { style: { margin: '0', paddingLeft: '18px' } }, cs.objectives.map((o) => h('li', null, o.text)), cs.deadline ? h('li', null, `By ${gameDate(c.state, cs.deadline)}`) : null)
        : h('div', null, 'Conquer every rival Luminary, or complete the Great Work.'),
      h('div', { class: 'muted' }, `${c.me.name}, ${c.me.title} · ${gameDate(c.state, c.state.turn)}`),
    );
    openModal(sc.title || 'Scenario', body, [{ label: 'To the field', primary: true }], { width: '540px' });
  }

  /** The end of a scenario with objectives of its own. */
  private scenarioOver(state: GameState, human: number, fate: HTMLElement | null = null) {
    const won = state.winner === human;
    const cs = state.campaign!;
    const late = cs.deadline != null && state.turn > cs.deadline && !won;
    const body = h('div', { class: 'col', style: { gap: '10px' } },
      h('div', { class: 'title', style: { fontSize: '26px', color: won ? 'var(--good)' : 'var(--bad)' } }, `${state.scenario?.title ?? cs.title ?? 'The scenario'}: ${won ? 'won' : 'lost'}`),
      h('div', null, won ? 'Every objective is met.' : late ? 'Time has run out.' : 'Your cause is lost.'),
      h('ul', { style: { margin: '0', paddingLeft: '18px' } }, cs.objectives.map((o, i) => h('li', { class: cs.done[i] ? 'good' : 'muted' }, `${cs.done[i] ? '✓' : '✗'} ${o.text}`))),
      fate,
      h('div', { class: 'muted' }, gameDate(state, state.turn)),
    );
    openModal(won ? 'Victory' : 'Defeat', body, [
      { label: 'Main menu', primary: true, onClick: () => this.showMenu() },
      { label: 'Keep watching' },
    ], { width: '500px' });
  }

  private newGame(o: NewGameOptions) {
    this.withLoading('Tearing the Veil…', () => this.startSession(createGame(o)));
  }

  /** Show a loading veil, then run heavy work on the next frame. */
  withLoading(text: string, work: () => void) {
    const veil = h('div', { class: 'loading-veil' }, h('div', { class: 'title' }, text));
    this.ui.appendChild(veil);
    this.engine.beginBusy();
    requestAnimationFrame(() => setTimeout(() => {
      try {
        work();
      } finally {
        veil.remove();
        this.engine.endBusy();
      }
    }, 30));
  }

  // ───────────────────────── session ─────────────────────────

  startSession(state: GameState) {
    this.closeMenu?.();
    this.closeMenu = null;
    this.endSession();
    this.editor?.dispose();
    this.editor = null;
    const c = new Controller(this.engine, state, this.labels);
    const hud = new Hud(c, this.ui);
    const army = new ArmyPanel(c, this.ui);
    const city = new CityPanel(c, this.ui);
    c.battles = new BattleController(this.engine, this.ui, this.labels, () => {
      c.view.showPlane(c.view.current);
      c.changed();
    });
    c.prompter = {
      battlePrompt: (s, e, att) => battlePromptModal(s, e, att),
      battleResult: (s, e, o, hm) => battleResultModal(s, e, o, hm),
      notify: (ev) => hud.notify(ev),
      banner: (t) => hud.banner(t),
      aiStatus: (t) => hud.aiStatus(t),
      gameOver: (s, hm) => this.gameOver(s, hm),
      choosePlane: (opts) =>
        new Promise((resolve) => {
          let picked: PlaneId | null = null;
          openModal('Transposition — choose a world', h('div', { class: 'muted' }, 'Into which world should the stack be shifted?'),
            opts.map((p) => ({ label: PLANES[p].name, primary: true, onClick: () => { picked = p; } })),
            { width: '460px', onClose: () => resolve(picked) });
        }),
      researchDone: () => researchModal(c.state, c.human, (id) => c.setResearch(id)),
      companionOffer: () => setTimeout(() => companionModal(c.state, c.human, () => c.hireCompanion()), 400),
      dispatch: () => setTimeout(() => dispatchModal(c), 700),
      handover: (s, pid) => new Promise<void>((resolve) => {
        // Hot-seat: cover the map until the next person has the seat.
        const p = s.players[pid];
        document.querySelectorAll('.modal-back').forEach((m) => m.remove());
        const veil = h('div', { class: 'handover-veil' },
          h('div', { class: 'handover panel' },
            h('div', { class: 'muted' }, 'The seat passes to'),
            h('div', { class: 'title' }, p.name),
            h('div', null, `${p.title} · ${RACES[p.race].name}`),
            h('div', { class: 'muted' }, gameDate(s, s.turn)),
            h('div', { class: 'muted', style: { fontSize: '12px', marginTop: '6px' } }, 'Everyone else, look away.'),
            h('button', { class: 'btn primary', style: { marginTop: '14px' }, onclick: () => { veil.remove(); resolve(); } }, `I am ${p.name}`)));
        document.body.appendChild(veil);
      }),
      proposals: () => proposalsModal(c),
    };
    hud.onMenu = () => this.gameMenu();
    hud.onResearch = () => researchModal(c.state, c.human, (id) => c.setResearch(id));
    hud.onSpellbook = () => spellbookModal(c.state, c.human, (id) => c.beginCast(id));
    hud.onDiplomacy = () => diplomacyModal(c);
    hud.onHeroes = () => heroSheet(c);
    hud.onDispatch = () => dispatchModal(c);
    const unbind = this.bindInput(c, hud);
    const miniTimer = setInterval(() => hud.tickMinimap(), 250);
    this.session = {
      controller: c,
      hud,
      dispose: () => {
        unbind();
        clearInterval(miniTimer);
        hud.destroy();
        army.el.remove();
        city.el.remove();
        c.view.dispose();
        document.querySelectorAll('.modal-back').forEach((m) => m.remove());
      },
    };
    c.start();
    const iron = this.ironSlot(state, c.human);
    if (iron && state.winner == null) {
      const hero = this.humanHero(state, c.human)!;
      setField(hero.recordId!, iron, this.whereOf(state).replace(/, [^,]*$/, ''));
      saveGame(c.state, iron);
      c.onTurn = () => {
        if (c.state.winner == null) saveGame(c.state, iron);
      };
    }
    if (isEmpireBattle(state)) {
      c.onTurn = () => {
        if (state.winner == null) saveGame(c.state, EMPIRE_SLOT);
      };
      if (state.turn === 1) setTimeout(() => this.empireBriefing(c), 300);
    } else if (state.scenario && state.turn === 1 && state.currentPlayer === c.human) {
      setTimeout(() => {
        hud.banner(state.scenario!.title || `${c.me.name}`);
        this.scenarioBriefing(c);
      }, 300);
    } else if (state.campaign && state.turn === 1) {
      const ch = campaignDef(state.campaign.campaign)?.chapters.find((x) => x.id === state.campaign!.chapter);
      setTimeout(() => hud.banner(ch ? `${ch.title} \u2014 ${ch.date}` : `${c.me.name}`), 300);
    } else if (state.turn === 1 && state.currentPlayer === c.human && !c.me.researching) {
      setTimeout(() => {
        hud.banner(`${c.me.name}, ${c.me.title}`);
        this.welcome(c);
      }, 300);
    }
  }

  private endSession() {
    this.session?.dispose();
    this.session = null;
  }

  private welcome(c: Controller) {
    const body = h(
      'div',
      { class: 'col', style: { gap: '8px' } },
      h('p', { style: { margin: '0' } }, 'Ten years ago the Luminiferous Engine tore the Veil. Rifts now hang in the air over moors and harbours, opening on the Hollow Earth below and the Aether above. You are a Luminary — one of the extraordinary few touched by the Rending and able to work the old arts.'),
      h('p', { style: { margin: '0' } }, 'Grow your cities, raise regiments and fleets, claim ley nexuses and plunder ruins, and march through the Rifts to strike at rival Luminaries in other worlds. Every three years an Aetheric Conjunction moves the wandering Rifts.'),
      h('p', { class: 'muted', style: { margin: '0' } }, 'Start by choosing a ritual to research, send your colonists to found a second city, and lead your Luminary\u2019s retinue to plunder a nearby ruin.'),
    );
    openModal('Spring, 1899', body, [
      { label: 'Choose research', primary: true, onClick: () => { setTimeout(() => researchModal(c.state, c.human, (id) => c.setResearch(id)), 50); } },
      { label: 'Close' },
    ], { width: '560px' });
  }

  /** The opening of an Empire scenario: where, against whom, and what for. */
  private empireBriefing(c: Controller) {
    const es = loadEmpire();
    const link = es?.battle;
    const cs = c.state.campaign;
    if (!es || !link || !cs) return;
    const p = es.provinces[link.prov];
    const foe = c.state.players[1];
    const title = link.kind === 'invade' ? `The Campaign for ${p.name}` : `The Defence of ${p.name}`;
    c.prompter.banner(`${title} — ${seasonName(es.turn)}`);
    const body = h('div', { class: 'col', style: { gap: '10px', lineHeight: '1.55' } },
      h('div', { style: { fontStyle: 'italic' } }, p.desc),
      h('div', null, link.kind === 'invade'
        ? `${foe.name} holds ${p.name}. Your hero marches in from ${es.provinces[link.from].name} with the retinue, and nothing else: found towns, raise regiments and take the seat of the province.`
        : `${foe.name} has fallen on ${p.name}, out of ${es.provinces[link.from].name}. Hold the province's seat, or drive the invaders from the field.`),
      h('div', null, h('b', null, 'Objectives: '), cs.objectives.map((o) => o.text).join('; '), '.'),
      c.state.landform && LANDFORMS[c.state.landform as Landform] ? h('div', null, h('b', null, 'The country: '), `${LANDFORMS[c.state.landform as Landform].name}. ${LANDFORMS[c.state.landform as Landform].desc}`) : null,
      h('div', { class: 'muted' }, 'Your hero keeps all they learn and find here, and the soldiers left standing at the end come home with them. The campaign is saved every season; from the menu you may withdraw from the field.'),
    );
    openModal(title, body, [{ label: 'To the field', primary: true }], { width: '560px' });
  }

  /** An Empire scenario is over: bring the outcome home and return to the Empire. */
  private empireBattleOver(state: GameState) {
    if (this.settled === state) return;
    this.settled = state;
    const es = loadEmpire();
    const link = es?.battle;
    deleteSave(EMPIRE_SLOT);
    if (!es || !link || state.campaign?.chapter !== `${link.kind}:${link.prov}`) {
      openModal('The Empire', h('div', null, 'This campaign belonged to an Empire that is no more.'), [{ label: 'Main menu', primary: true, onClick: () => this.showMenu() }], { width: '420px' });
      return;
    }
    const r = scenarioResult(state);
    settleScenario(es, link, r);
    es.battle = null;
    saveEmpire(es);
    const won = r.won;
    const body = h('div', { class: 'col', style: { gap: '10px' } },
      h('div', { class: 'title', style: { fontSize: '26px', color: won ? 'var(--good)' : 'var(--bad)' } }, won ? (link.kind === 'invade' ? 'The Province Is Taken' : 'The Province Holds') : link.kind === 'invade' ? 'The Campaign Has Failed' : 'The Province Is Lost'),
      h('div', { style: { lineHeight: '1.55' } }, scenarioSummary(es, link, r)),
      r.items.length ? h('div', { class: 'col', style: { gap: '6px' } }, h('div', { class: 'muted' }, 'Relics carried home to the strongroom:'), h('div', { class: 'relic-row' }, ...r.items.map((id) => {
        const el = itemIcon(id, 48);
        tip(el, itemTip(id));
        return el;
      }))) : null,
    );
    openModal(won ? 'Victory' : 'Defeat', body, [
      { label: 'Back to the Empire', primary: true, onClick: () => this.showEmpire(es) },
      { label: 'Stay on the field' },
    ], { width: '520px' });
  }

  private settled: GameState | null = null;
  /** Games whose hero has already come home to the Hall. */
  private recorded = new WeakSet<GameState>();

  /** The human Luminary's hero, on the field or fallen. */
  private humanHero(state: GameState, pid: number): HeroData | undefined {
    const p = state.players[pid];
    if (!p) return undefined;
    const u = p.ascendantId != null ? state.units[p.ascendantId] : undefined;
    return u?.hero ?? p.luminary;
  }

  /** An Ironman's game: saved for them each turn, in a slot of its own. */
  private ironSlot(state: GameState, pid: number): string | null {
    if (isEmpireBattle(state)) return null;
    const hero = this.humanHero(state, pid);
    return hero?.mode === 'iron' && hero.recordId ? `iron-${hero.recordId}` : null;
  }

  /** Where a game was decided, for the roll of the Fallen. */
  private whereOf(state: GameState): string {
    const cs = state.campaign;
    const ch = cs ? campaignDef(cs.campaign)?.chapters.find((x) => x.id === cs.chapter) : undefined;
    const what = state.scenario?.title || ch?.title || 'a war of the three worlds';
    return `${what}, ${gameDate(state, state.turn)}`;
  }

  /** The hero comes home (once a game): their mode settled. Returns a line on their fate. */
  private heroFate(state: GameState, human: number): HTMLElement | null {
    if (this.recorded.has(state) || isEmpireBattle(state)) return null;
    this.recorded.add(state);
    const hero = this.humanHero(state, human);
    const slot = this.ironSlot(state, human);
    if (slot) deleteSave(slot);
    if (hero?.recordId) clearField(hero.recordId);
    const fallen = recordProgress(state, human, true, this.whereOf(state));
    if (!hero?.recordId) return null;
    const mode = heroMode(hero);
    const won = state.winner === human;
    const name = hero.name;
    if (fallen) return h('div', { class: 'hero-fate bad' }, `${name} is lost: struck from the Hall of Heroes, and remembered among the Fallen.`);
    if (mode === 'normal') return null;
    const m = HERO_MODES[mode];
    if (won) return h('div', { class: 'hero-fate good' }, `${m.name}: ${name} comes home with ${Math.round(m.bonus * 100)}% more experience for the victory.`);
    return h('div', { class: 'hero-fate warn' }, mode === 'tin' ? `Tinman: ${name} comes home as they set out; what they gained is lost.` : `${m.name}: ${name} comes home as they set out, and back at the start of their level.`);
  }

  private gameMenu() {
    const c = this.session?.controller;
    if (!c) return;
    const empire = isEmpireBattle(c.state);
    const ironman = !!this.ironSlot(c.state, c.human) || this.humanHero(c.state, c.human)?.mode === 'iron';
    const withdraw = () => {
      if (c.state.winner == null) {
        c.state.winner = 1;
        c.state.victory = 'chapter';
      }
      this.gameOver(c.state, c.human);
    };
    const m = openModal('Menu', h('div', { class: 'col', style: { gap: '8px', minWidth: '300px' } },
      empire ? h('button', { class: 'btn', onclick: () => {
        m.close();
        if (this.settled === c.state) {
          const es = loadEmpire();
          if (es) this.showEmpire(es);
          else this.showMenu();
        } else if (c.state.winner != null) this.gameOver(c.state, c.human);
        else void confirmModal('Withdraw from the field?', 'The campaign is lost. Your hero falls back with the soldiers still at their side.', 'Withdraw').then((ok) => ok && withdraw());
      } }, c.state.winner != null ? 'Back to the Empire' : 'Withdraw from the field') : null,
      ...(ironman ? [h('div', { class: 'muted', style: { fontSize: '12px', lineHeight: '1.45' } }, `Ironman: the game is saved for you each turn, and may not be saved or loaded by hand. Exit, and continue it later from ${empire ? 'the Empire' : 'Load game'}.`)] : [
        h('button', { class: 'btn', onclick: () => { recordProgress(c.state, c.human); const err = saveGame(c.state, 'quick'); c.prompter.banner(err ?? 'Game saved'); m.close(); } }, 'Quick save'),
        h('button', { class: 'btn', onclick: () => { recordProgress(c.state, c.human); const err = saveGame(c.state, `s${Date.now()}`); c.prompter.banner(err ?? 'Game saved'); m.close(); } }, 'Save as new slot'),
        h('button', { class: 'btn', onclick: () => exportSave(c.state) }, 'Export save file'),
        h('button', { class: 'btn', onclick: () => { m.close(); loadModal((s) => this.startSession(s)); } }, 'Load game'),
      ]),
      h('button', { class: 'btn', onclick: () => { m.close(); settingsModal(this.hooks); } }, 'Settings'),
      h('button', { class: 'btn danger', onclick: () => { m.close(); this.showMenu(); } }, 'Exit to main menu'),
    ), [{ label: 'Resume', primary: true }], { width: '380px' });
  }

  private gameOver(state: GameState, human: number) {
    if (isEmpireBattle(state)) {
      this.empireBattleOver(state);
      return;
    }
    // The Luminary returns to the Hall of Heroes with what they gained (or not, as their mode has it).
    const fate = this.heroFate(state, human);
    if (state.campaign?.campaign === 'scenario') {
      this.scenarioOver(state, human, fate);
      return;
    }
    if (state.campaign) {
      this.chapterOver(state, human, fate);
      return;
    }
    const won = state.winner === human;
    const work = state.victory === 'greatwork';
    const winner = state.winner != null ? state.players[state.winner] : null;
    const title = won ? (work ? 'The Great Work Is Done' : 'Master of Three Worlds') : work ? 'Remade Without You' : 'Into the Outer Dark';
    const text = won
      ? work
        ? 'The Magnum Opus is complete. The Surface, the Hollow Earth and the Aether fold into one pattern, and the pattern is yours.'
        : 'Every rival Luminary has fallen. The Surface, the Hollow Earth and the Aether answer to you alone.'
      : work && winner
        ? `${winner.name} completed the Great Work. The worlds are being remade in their image, and there is no place in it for you.`
        : 'Your faction is broken and your Luminary lost. History will be written by another.';
    const body = h('div', { class: 'col', style: { gap: '10px' } },
      h('div', { class: 'title', style: { fontSize: '28px', color: won ? 'var(--good)' : 'var(--bad)' } }, title),
      h('div', null, text),
      fate,
      h('div', { class: 'muted' }, gameDate(state, state.turn)),
    );
    openModal(won ? 'Victory' : 'Defeat', body, [
      { label: 'Main menu', primary: true, onClick: () => this.showMenu() },
      { label: 'Keep watching' },
    ], { width: '480px' });
  }

  /** The end of a campaign chapter: its debrief, and on to the next. */
  private chapterOver(state: GameState, human: number, fate: HTMLElement | null = null) {
    const cs = state.campaign!;
    const camp = campaignDef(cs.campaign);
    const ch = camp?.chapters.find((x) => x.id === cs.chapter);
    const won = state.winner === human;
    const veterans = won ? retinueOf(state, human) : [];
    if (won) {
      completeChapter(cs.campaign, cs.chapter);
      saveRetinue(cs.campaign, veterans);
    }
    const next = camp && ch ? camp.chapters[camp.chapters.indexOf(ch) + 1] : undefined;
    const body = h('div', { class: 'col', style: { gap: '10px' } },
      h('div', { class: 'title', style: { fontSize: '26px', color: won ? 'var(--good)' : 'var(--bad)' } }, won ? `${ch?.title ?? 'The chapter'}: won` : `${ch?.title ?? 'The chapter'}: lost`),
      h('div', { style: { lineHeight: '1.55' } }, won ? ch?.victory ?? '' : ch?.defeat ?? ''),
      won && next ? h('div', { class: 'muted' }, `Next: ${next.title} (${next.date}).`) : null,
      won && !next ? h('div', { class: 'muted' }, 'The campaign is complete.') : null,
      fate ?? h('div', { class: 'muted' }, 'Your hero returns to the Hall of Heroes with everything they gained.'),
      won && next && veterans.length ? h('div', null, `Marching with your hero into the next chapter: ${veterans.map((v) => unitDef(v.def).name).join(', ')}.`) : null,
      won && next && !veterans.length ? h('div', { class: 'muted' }, 'No veterans march with your hero: keep soldiers in the Luminary’s army to bring them into the next chapter.') : null,
    );
    const back = () => {
      this.showMenu();
      setTimeout(() => campaignScreen(this.hooks, cs.campaign), 50);
    };
    openModal(won ? 'Victory' : 'Defeat', body, [
      { label: won ? (next ? 'On to the next chapter' : 'Back to the campaign') : 'Back to the campaign', primary: true, onClick: back },
      { label: 'Keep watching' },
    ], { width: '540px' });
  }

  // ───────────────────────── input ─────────────────────────

  private bindInput(c: Controller, hud: Hud): () => void {
    const canvas = this.engine.canvas;
    const keys = new Set<string>();
    let down: { x: number; y: number; moved: boolean; button: number } | null = null;
    const inBattle = () => document.body.classList.contains('in-battle');
    const modalOpen = () => !!document.querySelector('.modal-back');

    const onDown = (e: MouseEvent) => {
      if (inBattle()) return;
      down = { x: e.clientX, y: e.clientY, moved: false, button: e.button };
    };
    const onMove = (e: MouseEvent) => {
      if (inBattle()) return;
      if (down && down.button === 0 && (e.buttons & 1)) {
        const dx = e.clientX - down.x;
        const dy = e.clientY - down.y;
        if (down.moved || Math.abs(dx) + Math.abs(dy) > 5) {
          const k = this.engine.rig.distance / 600;
          this.engine.rig.panBy(-dx * k, -dy * k * 1.3);
          down.x = e.clientX;
          down.y = e.clientY;
          down.moved = true;
        }
        return;
      }
      c.setHover(e.target === canvas ? c.view.pickTile(e.clientX, e.clientY) : -1);
    };
    const onUp = (e: MouseEvent) => {
      if (inBattle() || !down) return;
      const wasDrag = down.moved;
      const btn = down.button;
      down = null;
      if (wasDrag) return;
      const tile = c.view.pickTile(e.clientX, e.clientY);
      if (btn === 0) c.clickTile(tile);
      else if (btn === 2) {
        if (c.cast) c.cancelCast();
        else void c.orderTo(tile);
      }
    };
    const onWheel = (e: WheelEvent) => {
      if (inBattle()) return;
      e.preventDefault();
      this.engine.rig.zoomBy(e.deltaY > 0 ? 1.12 : 0.89);
    };
    const onCtx = (e: Event) => e.preventDefault();
    const onKeyDown = (e: KeyboardEvent) => {
      if (inBattle() || modalOpen()) return;
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      const k = e.key.toLowerCase();
      keys.add(k);
      if (isKey('plane1', k) || isKey('plane2', k) || isKey('plane3', k)) c.switchPlane((isKey('plane1', k) ? 0 : isKey('plane2', k) ? 1 : 2) as PlaneId);
      else if (isKey('nextArmy', k)) {
        e.preventDefault();
        c.nextArmy();
      } else if (isKey('endTurn', k)) void c.endTurn();
      else if (isKey('foundCity', k)) c.foundCity();
      else if (isKey('sleep', k)) c.sleep();
      else if (isKey('research', k)) hud.onResearch();
      else if (isKey('grimoire', k)) hud.onSpellbook();
      else if (isKey('diplomacy', k)) hud.onDiplomacy();
      else if (isKey('heroes', k)) heroSheet(c, c.selectedArmy()?.units.find((id) => c.state.units[id]?.hero));
      else if (isKey('center', k)) {
        e.preventDefault();
        const a = c.selectedArmy();
        if (a) c.view.centerOn(a.plane, a.tile);
        else if (c.me.ascendantId != null) {
          const asc = armyOfUnit(c.state, c.me.ascendantId);
          if (asc) c.view.centerOn(asc.plane, asc.tile);
        }
      } else if (k === 'escape') {
        if (c.cast) c.cancelCast();
        else if (c.sel.armyId != null || c.sel.cityId != null) {
          c.selectArmy(null);
        } else this.gameMenu();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
    const panHook = this.engine.onFrame((dt) => {
      if (inBattle() || modalOpen()) return;
      const sp = this.engine.rig.distance * 0.9 * dt;
      let dx = 0;
      let dz = 0;
      const held = (a: KeyAction) => [...keys].some((k) => isKey(a, k));
      if (held('panUp')) dz -= sp;
      if (held('panDown')) dz += sp;
      if (held('panLeft')) dx -= sp;
      if (held('panRight')) dx += sp;
      if (dx || dz) this.engine.rig.panBy(dx, dz);
    });
    const onBlur = () => keys.clear();
    canvas.addEventListener('mousedown', onDown);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('contextmenu', onCtx);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      canvas.removeEventListener('mousedown', onDown);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onCtx);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      panHook();
    };
  }

  /** Debug/automation access. */
  get current(): Controller | null {
    return this.session?.controller ?? null;
  }
}
