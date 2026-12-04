/**
 * The Empire screen: a painted map of provinces, your hero's retinue, the
 * province in hand (buildings, recruits, garrison, exchange) and the march
 * of the seasons. Battles are fought on the ordinary tactical battlefield.
 */
import * as THREE from 'three';
import {
  PROV_BUILDINGS, PROV_SITES, RESOURCES, RETINUE_CAP, NEUTRAL_POWER, activeHero, aiSeason, defendersOf, retinueCap, build, buildCost, buildProblem, buy, detach, dismissGarrison,
  forceStrength, incomeOf, invasionTargets, itemPrice, march, marchTargets, note, provinceDefence, provinceIncome, provincesOf, recruit,
  recruitOptions, retinueMaxHp, seasonName, sell, settleDefense, settleInvasion, startSeason, type EmpireState, type ProvBuilding, type Province, type SeasonEvent,
  acceptPeace, atWar, canDeclareWar, declareWar, migrateEmpire, ownersAt, relationOf, peaceTerms, worldSeason, type NewsItem,
} from '../core/empire';
import { ledgerModal } from './empireLedger';
import { campaignArrow, provinceFlash, repulseMark, risingMark } from './empireFx';
import { battleResults, stageBattle, type Fighter } from '../core/empireBattle';
import { autoResolve } from '../core/combat/battleAI';
import { TERRAIN } from '../core/data/terrain';
import { RARITY, itemDef } from '../core/data/items';
import { HERO_CLASSES } from '../core/data/heroes';
import { unitDef } from '../core/data/units';
import type { Engine } from '../render/engine';
import { portrait } from '../render/portraits';
import { BattleController } from '../game/battleController';
import { audio } from '../audio/audio';
import { clear, h, hex, icon, tip } from './dom';
import { I } from './icons';
import { openModal, confirmModal } from './modals';
import { hallModal, heroCreator, heroPortrait as heroPortraitBase, heroSummary, itemTip, modeBadge, portraitUrl } from './heroes';
import { itemIcon, itemIconHtml } from './itemArt';
import { RACES, RACE_IDS, type RaceId } from '../core/data/races';
import { PLAYER_COLORS } from '../core/mapgen';
import { GREEN, HOUSE_COLORS } from '../core/colors';
import { defaultHero } from '../core/heroGen';
import type { HeroData } from '../core/heroes';
import { buildWorld, createEmpire, empireHero, newWorldName, nextWorld, settleEmpireColors } from '../core/empire';
import { empireHeroHome, listConquests, recordConquest, setField } from '../game/hall';
import { HERO_MODES, heroMode } from '../core/heroModes';
import { traitList } from './menu';
import { atlasBaked, atlasBase, atlasPainted, atlasPolitics, commissionSeal, riftMark, rulerPin, sheetOf, siteMark, townMark } from './atlas';
import { loadWorld, primeWorld, sheetUrl, type WorldBundle } from './empireWorld';
import { abandonedResult, scenarioFor, settleScenario, type ScenarioLink } from '../core/empireScenario';
import type { NewGameOptions } from '../core/mapgen';
import { EPLANES, type EPlane } from '../core/empireMap';
import { PLANES } from '../core/data/terrain';

/** What the cartouche calls the continent. */
const CONTINENTS = ['Hyperborea', 'Hesperia', 'Thule', 'Lemuria', 'Avalonia', 'Antillia', 'Mu', 'Ys'];
/** Resource marks on the map. */
const RES_GLYPH: Record<string, string> = { coal: '◆', iron: '⚒', aether: '✶', horses: '♞', lore: '✎', silver: '◇' };
import { heroSheet } from './heroes';
import type { Controller } from '../game/controller';
import type { GameState } from '../core/types';

const SAVE_KEY = 'ages.empire';
const POLITICAL_KEY = 'ages.empire.political';
const REPLAY_KEY = 'ages.empire.replay';

function pref(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    return v == null ? fallback : v === '1';
  } catch {
    return fallback;
  }
}
function setPref(key: string, v: boolean) {
  try {
    localStorage.setItem(key, v ? '1' : '0');
  } catch {
    /* ignore */
  }
}

export function saveEmpire(es: EmpireState): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(es));
  } catch {
    /* storage full */
  }
}

export function loadEmpire(): EmpireState | null {
  try {
    const v = localStorage.getItem(SAVE_KEY);
    const es = v ? (JSON.parse(v) as EmpireState) : null;
    // Empires drawn before the atlas map had a different geography.
    if (!es || es.version !== 5) return null;
    settleEmpireColors(es.powers);
    migrateEmpire(es);
    return es;
  } catch {
    return null;
  }
}

/** Give an Empire up. An Ironman who abandons their war is lost with it. */
export function abandonEmpire(es: EmpireState | null): void {
  const hero = es && es.winner == null ? empireHero(es)?.hero : undefined;
  if (es && hero && heroMode(hero) === 'iron') empireHeroHome(hero, es.powers[es.human].race, { won: false, lost: `a war given up: the Empire in ${es.worldName ?? 'the Continent'}, ${seasonName(es.turn)}` });
  clearEmpire();
}

export function clearEmpire(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    /* ignore */
  }
}

/** What the Empire screen hands back to the app. */
export interface EmpireHooks {
  /** The baked world (if this Empire is played in it). */
  world?: WorldBundle | null;
  /** Fight a battle out as a whole scenario on its own map. */
  scenario?: (opts: NewGameOptions, link: ScenarioLink) => void;
  /** Return to a scenario under way (false if it cannot be found). */
  resume?: () => boolean;
  /** Start afresh with another Empire (a voyage to a new world). */
  restart?: (es: EmpireState) => void;
}

const SVGNS = 'http://www.w3.org/2000/svg';
function s<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}


export class EmpireScreen {
  readonly root = h('div', { class: 'empire' });
  private mapBox = h('div', { class: 'emp-map' });
  private side = h('div', { class: 'emp-side panel' });
  private top = h('div', { class: 'emp-top panel' });
  private bottom = h('div', { class: 'emp-bottom panel' });
  private logEl = h('div', { class: 'emp-log panel' });
  private svg = s('svg', { viewBox: '-20 -20 1640 1040', preserveAspectRatio: 'xMidYMid meet' });
  /** The world in view. */
  private plane: EPlane = 0;
  private planeTabs = h('div', { class: 'emp-planes' });
  /** The news of the season: the rival empires' campaigns. */
  private newsEl = h('div', { class: 'emp-news panel' });
  /** The season whose news was put away. */
  private newsHidden = -1;
  /** Realms in flat colour (the political map mode). */
  private political = pref(POLITICAL_KEY, true);
  /** While the season's campaigns play back: who held what at that moment. */
  private replayOwners: number[] | null = null;
  private replaying = false;
  private skipReplay: (() => void) | null = null;
  private selected: number;
  private battles: BattleController;
  private busy = false;
  private scene = new THREE.Scene();

  /** The baked world, when this Empire is played in it. */
  private baked: WorldBundle | null;

  constructor(private engine: Engine, host: HTMLElement, labels: HTMLElement, private es: EmpireState, private onExit: () => void, private hooks: EmpireHooks = {}) {
    this.selected = es.at;
    this.baked = hooks.world && hooks.world.world.seed === es.seed && hooks.world.world.provinces.length === es.provinces.length ? hooks.world : null;
    if (this.baked) {
      primeWorld(this.baked);
      // Empires begun before the world knew its provinces' geography learn it now.
      for (const p of es.provinces) p.geo ??= this.baked.world.provinces[p.id]?.geo;
    }
    this.plane = es.provinces[es.at].plane ?? 0;
    this.scene.background = new THREE.Color(0x07060a);
    this.engine.setScene(this.scene);
    this.engine.idle = true;
    this.battles = new BattleController(engine, host, labels, () => {
      this.engine.setScene(this.scene);
      this.engine.idle = true;
      this.root.style.display = '';
      this.render();
    });
    this.mapBox.appendChild(this.svg);
    this.bindPanZoom();
    // Painting the map takes a moment: show the rest first.
    const survey = h('div', { class: 'emp-survey' }, 'Surveying the continent\u2026');
    this.mapBox.appendChild(survey);
    requestAnimationFrame(() => setTimeout(() => {
      this.mapReady = true;
      this.renderMap();
      survey.remove();
      this.focus(es.provinces[es.at], 1.9);
      // An Empire decided in the field (a last campaign won, or an Ironman fallen).
      if (es.winner != null) this.checkEnd();
    }, 20));
    this.mapBox.append(this.planeTabs, this.newsEl);
    this.mapBox.addEventListener('pointerdown', () => this.skipReplay?.(), true);
    window.addEventListener('keydown', this.onKey);
    this.root.append(this.mapBox, this.top, this.side, this.bottom, this.logEl);
    host.appendChild(this.root);
    audio.setMusic('world0');
    this.render();
    if (es.battle) setTimeout(() => this.battleUnderWay(), 300);
    else if (es.threat) setTimeout(() => this.defend(), 300);
  }

  /** A scenario is still being fought: back to it, or give it up. */
  private battleUnderWay() {
    const es = this.es;
    const link = es.battle;
    if (!link) return;
    const p = es.provinces[link.prov];
    const what = link.kind === 'invade' ? `The campaign for ${p.name}` : `The defence of ${p.name}`;
    openModal(what, h('div', { style: { lineHeight: '1.5' } }, `${what} is still being fought. Your hero and the retinue are in the field.`), [
      { label: 'Return to the field', primary: true, onClick: () => { if (!this.hooks.resume?.()) setTimeout(() => this.giveUp(link), 0); } },
      { label: 'Give it up (a defeat)', onClick: () => { setTimeout(() => this.giveUp(link), 0); } },
    ], { width: '460px', onClose: () => {} });
  }

  private giveUp(link: ScenarioLink) {
    const es = this.es;
    settleScenario(es, link, abandonedResult(es, link));
    es.battle = null;
    this.save();
    this.selected = es.at;
    this.render();
    this.checkEnd();
  }

  /** Fight it out on a map of its own: the Empire waits until the scenario is won or lost. */
  private launch(provId: number, kind: 'invade' | 'defend') {
    const { opts, link } = scenarioFor(this.es, provId, kind);
    this.es.battle = link;
    this.save();
    this.hooks.scenario!(opts, link);
  }

  private onKey = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || document.querySelector('.modal-back') || this.root.style.display === 'none') return;
    if (this.replaying && (e.key === ' ' || e.key === 'Escape' || e.key === 'Enter')) {
      e.preventDefault();
      this.skipReplay?.();
    } else if (this.chron && e.key === 'Escape') {
      e.preventDefault();
      this.closeChronicle();
    } else if (this.chron && e.key === ' ') {
      e.preventDefault();
      this.chron.toggle();
    } else if (e.key === 'p' || e.key === 'P') this.togglePolitical();
    else if (e.key === 'l' || e.key === 'L') this.ledger();
    else if (e.key === 'c' || e.key === 'C') (this.chron ? this.closeChronicle() : this.openChronicle());
  };

  private togglePolitical() {
    this.political = !this.political;
    setPref(POLITICAL_KEY, this.political);
    this.polBtn.classList.toggle('active', this.political);
    this.renderMap();
  }

  dispose() {
    this.skipReplay?.();
    this.engine.idle = false;
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKey);
    this.root.remove();
  }

  // ───────────────────────── the view ─────────────────────────

  /** The part of the sheet in view (map units). */
  private view = { x: -20, y: -20, w: 1640, h: 1040 };
  private get sheet() {
    return sheetOf(this.plane);
  }
  /** A drag has just panned the map: swallow the click that ends it. */
  private dragged = false;

  private boxAspect(): number {
    const r = this.mapBox.getBoundingClientRect();
    return r.width > 0 && r.height > 0 ? r.width / r.height : this.sheet.w / this.sheet.h;
  }

  /** The whole sheet, fitted to the box. */
  private fullView() {
    const a = this.boxAspect();
    const S = this.sheet;
    return S.w / S.h > a ? { w: S.w, h: S.w / a } : { w: S.h * a, h: S.h };
  }

  private setView(cx: number, cy: number, w: number) {
    const full = this.fullView();
    const a = this.boxAspect();
    w = Math.max(full.w / 3.2, Math.min(full.w, w));
    const h = w / a;
    // Keep the sheet in view.
    const S = this.sheet;
    const x = w >= S.w ? S.x + (S.w - w) / 2 : Math.max(S.x, Math.min(S.x + S.w - w, cx - w / 2));
    const y = h >= S.h ? S.y + (S.h - h) / 2 : Math.max(S.y, Math.min(S.y + S.h - h, cy - h / 2));
    this.view = { x, y, w, h };
    this.svg.setAttribute('viewBox', `${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`);
  }

  /** Centre the view on a province, zoomed in `zoom` times over the whole map. */
  private focus(p: Province, zoom = 0) {
    if ((p.plane ?? 0) !== this.plane) return this.showPlane(p.plane, p, zoom || 1.9);
    const w = zoom ? this.fullView().w / zoom : this.view.w;
    this.setView(p.x, p.y, w);
  }

  /** Turn the map to another world (painting it first, the first time). */
  private showPlane(plane: EPlane, at?: Province, zoom = 1.6) {
    const go = () => {
      this.plane = plane;
      this.renderMap();
      const p = at ?? this.es.provinces.find((x) => x.plane === plane && x.owner === this.es.human) ?? this.es.provinces.find((x) => x.plane === plane)!;
      this.setView(p.x, p.y, this.fullView().w / zoom);
    };
    if (this.baked || atlasPainted(this.es.seed, plane)) return go();
    const survey = h('div', { class: 'emp-survey' }, plane === 1 ? 'Surveying the Hollow Earth\u2026' : plane === 2 ? 'Charting the Aether\u2026' : 'Surveying the continent\u2026');
    this.mapBox.appendChild(survey);
    requestAnimationFrame(() => setTimeout(() => {
      go();
      survey.remove();
    }, 20));
  }

  private zoomBy(f: number, fx = 0.5, fy = 0.5) {
    const v = this.view;
    const px = v.x + fx * v.w;
    const py = v.y + fy * v.h;
    const nw = Math.max(this.fullView().w / 3.2, Math.min(this.fullView().w, v.w / f));
    const nh = nw / this.boxAspect();
    this.setView(px - fx * nw + nw / 2, py - fy * nh + nh / 2, nw);
  }

  private polBtn = h('button', { class: 'btn', title: 'Political map: realms in flat colour (P)' }, '⚑');

  private onResize = () => this.setView(this.view.x + this.view.w / 2, this.view.y + this.view.h / 2, this.view.w);

  private bindPanZoom() {
    const box = this.mapBox;
    box.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = box.getBoundingClientRect();
      this.zoomBy(e.deltaY < 0 ? 1.18 : 1 / 1.18, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
    }, { passive: false });
    let drag: { x: number; y: number; moved: boolean } | null = null;
    box.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.button !== 1) return;
      drag = { x: e.clientX, y: e.clientY, moved: false };
    });
    window.addEventListener('pointermove', (e) => {
      if (!drag || !(e.buttons & 5)) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 5) return;
      if (!drag.moved) {
        drag.moved = true;
        box.classList.add('panning');
        this.hideTip();
      }
      const r = box.getBoundingClientRect();
      const k = this.view.w / r.width;
      this.setView(this.view.x + this.view.w / 2 - dx * k, this.view.y + this.view.h / 2 - dy * k, this.view.w);
      drag.x = e.clientX;
      drag.y = e.clientY;
    });
    window.addEventListener('pointerup', () => {
      if (drag?.moved) {
        this.dragged = true;
        setTimeout(() => (this.dragged = false), 0);
      }
      drag = null;
      box.classList.remove('panning');
    });
    window.addEventListener('resize', this.onResize);
    const zoom = h('div', { class: 'emp-zoom' },
      h('button', { class: 'btn', title: 'Zoom in', onclick: () => this.zoomBy(1.4) }, '+'),
      h('button', { class: 'btn', title: 'Zoom out', onclick: () => this.zoomBy(1 / 1.4) }, '−'),
      h('button', { class: 'btn', title: 'The whole map', onclick: () => this.setView(this.sheet.x + this.sheet.w / 2, this.sheet.y + this.sheet.h / 2, Infinity) }, '⤢'),
      h('button', { class: 'btn', title: 'To your hero', onclick: () => this.focus(this.es.provinces[this.es.at], 1.9) }, '⌖'),
      this.polBtn,
      h('button', { class: 'btn', title: 'The chronicle: the map season by season (C)', onclick: () => this.openChronicle() }, '⏳'));
    this.polBtn.classList.toggle('active', this.political);
    this.polBtn.onclick = () => this.togglePolitical();
    box.appendChild(zoom);
  }

  // ───────────────────────── rendering ─────────────────────────

  private render() {
    this.renderMap();
    this.renderTop();
    this.renderSide();
    this.renderBottom();
    this.renderLog();
    this.renderNews();
  }

  private bases = new Map<EPlane, SVGGElement>();
  private baseG: SVGGElement | null = null;
  private polG = s('g');
  private hitG = s('g');
  private riftG = s('g');
  private markG = s('g', { 'pointer-events': 'none' });
  private lastAt = -1;

  private mapReady = false;

  private renderMap() {
    const es = this.es;
    if (!this.mapReady) return;
    // The hero has moved into another world: follow.
    if (this.lastAt !== es.at) {
      const moved = this.lastAt >= 0;
      this.lastAt = es.at;
      const pl = es.provinces[es.at].plane ?? 0;
      if (moved && pl !== this.plane) return this.showPlane(pl, es.provinces[es.at], 1.9);
    }
    const plane = this.plane;
    let base = this.bases.get(plane);
    if (!base) {
      const title = es.worldName ?? CONTINENTS[es.seed % CONTINENTS.length];
      const sheet = this.baked?.sheets[plane];
      base = sheet ? atlasBaked(sheetUrl(sheet), sheet, title, plane) : atlasBase(es.seed, title, plane);
      this.bases.set(plane, base);
    }
    if (this.baseG !== base) {
      this.baseG?.remove();
      this.baseG = base;
      this.svg.prepend(base);
      if (!this.polG.parentNode) this.svg.append(this.polG, this.hitG, this.riftG, this.markG);
    }
    this.mapBox.classList.remove('plane-0', 'plane-1', 'plane-2');
    this.mapBox.classList.add(`plane-${plane}`);
    this.hitG.setAttribute('clip-path', `url(#atlas-land-${plane})`);
    this.polG.replaceChildren(atlasPolitics(es, plane, this.political, this.replayOwners ?? undefined, !this.chron));
    const ownerOf = (p: Province) => this.replayOwners?.[p.id] ?? p.owner;
    clear(this.hitG as unknown as HTMLElement);
    clear(this.riftG as unknown as HTMLElement);
    clear(this.markG as unknown as HTMLElement);
    this.renderPlaneTabs();
    const inv = new Set(invasionTargets(es));
    const mar = new Set(marchTargets(es));
    const here = es.provinces.filter((p) => (p.plane ?? 0) === plane);
    for (const p of here) {
      const poly = s('polygon', { points: p.poly.map((pt) => pt.join(',')).join(' '), class: `prov${inv.has(p.id) ? ' inv' : ''}${mar.has(p.id) ? ' mar' : ''}` });
      poly.addEventListener('click', () => {
        if (this.dragged) return;
        this.selected = p.id;
        audio.click();
        this.render();
      });
      poly.addEventListener('dblclick', () => {
        if (this.dragged) return;
        if (inv.has(p.id)) void this.invade(p.id);
        else if (mar.has(p.id)) this.march(p.id);
      });
      const tipText = () => this.provinceTip(p);
      poly.addEventListener('mouseenter', (e) => this.showTip(e as MouseEvent, tipText()));
      poly.addEventListener('mousemove', (e) => this.moveTip(e as MouseEvent));
      poly.addEventListener('mouseleave', () => this.hideTip());
      this.hitG.appendChild(poly);
    }
    // Where you can go, and the province in hand.
    const outline = (p: Province, cls: string) => s('polygon', { points: p.poly.map((pt) => pt.join(',')).join(' '), class: `prov-hi ${cls}` });
    const hi = s('g', { 'clip-path': `url(#atlas-land-${plane})` });
    const onPlane = (id: number) => (es.provinces[id].plane ?? 0) === plane;
    for (const id of inv) if (onPlane(id)) hi.appendChild(outline(es.provinces[id], 'inv'));
    for (const id of mar) if (onPlane(id)) hi.appendChild(outline(es.provinces[id], 'mar'));
    if (onPlane(this.selected)) hi.appendChild(outline(es.provinces[this.selected], 'sel'));
    this.markG.appendChild(hi);
    // Rifts to the other worlds: click to look through.
    for (const [a, b] of es.rifts ?? []) for (const [from, to] of [[a, b], [b, a]]) {
      const p = es.provinces[from];
      const q = es.provinces[to];
      if (!onPlane(from)) continue;
      const m = riftMark(p, q.plane);
      if (inv.has(to) || mar.has(to)) m.classList.add(inv.has(to) ? 'inv' : 'mar');
      m.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.dragged) return;
        this.selected = q.id;
        audio.click();
        this.focus(q);
        this.render();
      });
      tip(m as unknown as HTMLElement, `<div class="tt-title">A Rift</div>From ${p.name} to ${q.name}, in ${PLANES[q.plane].name}.${inv.has(to) ? '<br><b class="bad">Your retinue can invade through it.</b>' : mar.has(to) ? '<br><b class="good">Your retinue can march through it.</b>' : ''}<div class="muted">Click to look through.</div>`);
      this.riftG.appendChild(m);
    }
    // Towns, forts and capitals with their names.
    const marks = this.markG;
    for (const p of here) {
      marks.appendChild(townMark(p, ownerOf(p) >= 0 ? hex(es.powers[ownerOf(p)].color) : null));
      const label = s('text', { x: p.x, y: p.y + (p.capital ? 19 : 15), 'text-anchor': 'middle', class: `prov-name${p.capital ? ' cap' : ''}` });
      label.textContent = p.name;
      marks.appendChild(label);
      if (p.resource) {
        const r = s('text', { x: p.x + (p.capital ? 11 : 8), y: p.y - 4, class: 'prov-res' });
        r.textContent = RES_GLYPH[p.resource];
        marks.appendChild(r);
      }
      if ((p.unrest ?? 0) > 0 && p.owner === es.human && !this.replayOwners) {
        const u = s('g', { class: 'emp-unrest', transform: `translate(${p.x + 9},${p.y - 13})` });
        u.appendChild(s('circle', { r: 8 }));
        const t = s('text', { y: 4.2, 'text-anchor': 'middle' });
        t.textContent = '!';
        u.appendChild(t);
        marks.appendChild(u);
      }
      if (ownerOf(p) === NEUTRAL_POWER) {
        const lv = s('text', { x: p.x - 8, y: p.y - 4, class: 'prov-lvl' });
        lv.textContent = ['', 'I', 'II', 'III', 'IV'][p.level] ?? '';
        marks.appendChild(lv);
      }
    }
    for (const p of here) {
      const sm = siteMark(p);
      if (sm) marks.appendChild(sm);
    }
    if (es.commission && onPlane(es.commission.prov)) marks.appendChild(commissionSeal(es.provinces[es.commission.prov]));
    // Rival rulers in the field.
    for (const pw of es.powers) {
      const rh = activeHero(es, pw.id);
      if (!rh || pw.id === es.human) continue;
      const at = es.provinces[rh.at];
      if (at && onPlane(at.id)) marks.appendChild(rulerPin(at.x, at.y, hex(pw.color), rh.data.portrait ? portraitUrl(rh.data.portrait) : ''));
    }
    // The hero's banner.
    const at = es.provinces[es.at];
    if (!onPlane(at.id)) return;
    const hero = es.retinue.find((u) => u.hero)?.hero;
    const g = s('g', { transform: `translate(${at.x - 11},${at.y - 42})`, class: 'hero-pin' });
    g.appendChild(s('path', { d: 'M11 30 L11 38', stroke: '#2b2116', 'stroke-width': 1.8 }));
    g.appendChild(s('rect', { x: -1.5, y: -1.5, width: 25, height: 31, rx: 2, fill: hex(es.powers[es.human].color), stroke: '#2b2116', 'stroke-width': 1.2 }));
    if (hero?.portrait) {
      const img = s('image', { href: portraitUrl(hero.portrait), x: 0, y: 0, width: 22, height: 28, preserveAspectRatio: 'xMidYMid slice' });
      g.appendChild(img);
    }
    marks.appendChild(g);
  }

  private renderPlaneTabs() {
    const es = this.es;
    clear(this.planeTabs);
    for (const pl of EPLANES) {
      const mine = es.provinces.filter((p) => (p.plane ?? 0) === pl && p.owner === es.human).length;
      const heroHere = (es.provinces[es.at].plane ?? 0) === pl;
      this.planeTabs.appendChild(h('button', { class: `btn small ${this.plane === pl ? 'active' : ''}`, title: PLANES[pl].description, onclick: () => { if (this.plane !== pl) this.showPlane(pl); } },
        `${PLANES[pl].name}${heroHere ? ' ★' : ''}`, h('span', { class: 'muted' }, ` ${mine}`)));
    }
  }

  private tipEl: HTMLElement | null = null;
  private showTip(e: MouseEvent, html: string) {
    if (!this.tipEl) {
      this.tipEl = h('div', { class: 'tooltip' });
      document.body.appendChild(this.tipEl);
    }
    this.tipEl.innerHTML = html;
    this.tipEl.style.display = 'block';
    this.moveTip(e);
  }
  private moveTip(e: MouseEvent) {
    if (!this.tipEl) return;
    const z = Number(getComputedStyle(document.documentElement).getPropertyValue('--zoom')) || 1;
    this.tipEl.style.transform = `translate(${(e.clientX + 14) / z}px, ${(e.clientY + 14) / z}px)`;
  }
  private hideTip() {
    if (this.tipEl) this.tipEl.style.display = 'none';
  }

  private provinceTip(p: Province): string {
    const es = this.es;
    const owner = p.owner >= 0 ? es.powers[p.owner].name : 'Independent';
    const inc = provinceIncome(p);
    const rh = activeHero(es, p.owner);
    const ruler = rh && rh.at === p.id ? `<br><b class="bad">${es.powers[p.owner].name}</b> is here in person (${HERO_CLASSES[rh.data.cls].name}, level ${rh.data.level}).` : '';
    const site = p.site ? `<br><b>${p.siteName}</b> (${PROV_SITES[p.site].name}${p.siteDone && p.site !== 'company' ? ', spent' : ''}): ${PROV_SITES[p.site].desc}` : '';
    const comm = es.commission?.prov === p.id ? `<br><b class="warn">Commission:</b> take it by ${seasonName(es.commission.by)} for ${es.commission.gold} gold and ${itemDef(es.commission.item).name}.` : '';
    const first = p.desc ? `<div class="muted" style="font-style:italic;max-width:300px">${p.desc.split('. ')[0].replace(/\.$/, '')}.</div>` : '';
    const stance = p.owner >= 0 && p.owner !== es.human ? (atWar(es, es.human, p.owner) ? ' <b class="bad">(at war with you)</b>' : ' <span class="good">(at peace with you)</span>') : '';
    const unrest = (p.unrest ?? 0) > 0 ? `<br><b class="warn">Restless:</b> ${p.owner === es.human ? 'garrison it, or it will rise.' : 'it may rise against its masters.'}` : '';
    return `<div class="tt-title">${p.name}${p.capital ? ' ★' : ''}</div>${first}${owner}${stance} · ${TERRAIN[p.terrain].name}${unrest}<br>+${inc.gold} gold${inc.aether ? `, +${inc.aether} aether` : ''} a season${p.resource ? `<br>${RESOURCES[p.resource].name}: ${RESOURCES[p.resource].desc}` : ''}${site}<br>Garrison: ${p.garrison.length ? p.garrison.length + ' units' : 'none'} · strength ${Math.round(provinceDefence(p))}${p.buildings.length ? `<br>${p.buildings.map((b) => PROV_BUILDINGS[b].name).join(', ')}` : ''}${ruler}${comm}`;
  }

  private renderTop() {
    const es = this.es;
    const pw = es.powers[es.human];
    const inc = incomeOf(es, es.human);
    const net = inc.gold - inc.upkeep;
    clear(this.top);
    this.top.append(
      h('button', { class: 'btn icon', title: 'Menu', onclick: () => this.menu() }, icon(I.menu)),
      h('button', { class: 'btn icon', title: 'Hero (H)', onclick: () => this.heroSheet() }, icon(I.star)),
      h('div', { class: 'res' }, icon(I.gold, 'ic gold'), h('b', null, String(Math.floor(pw.gold))), h('span', { class: `delta ${net >= 0 ? 'good' : 'bad'}` }, `${net >= 0 ? '+' : ''}${net}`)),
      h('div', { class: 'res' }, icon(I.mana, 'ic mana'), h('b', null, String(Math.floor(pw.aether))), h('span', { class: 'delta good' }, `+${inc.aether}`)),
      h('div', { class: 'res' }, icon(I.flag), h('b', null, `${provincesOf(es, es.human).length}`), h('span', { class: 'muted' }, ` of ${es.provinces.length} provinces`)),
      h('div', { class: 'res' }, icon(I.turn), h('b', null, seasonName(es.turn))),
      es.commission ? (() => {
        const c = es.commission!;
        const el = h('div', { class: 'res emp-comm', onclick: () => { this.selected = c.prov; this.render(); } }, h('span', { class: 'seal' }, '!'), h('span', null, `Take ${es.provinces[c.prov].name} by ${seasonName(c.by)}`));
        tip(el, `<div class="tt-item">${itemIconHtml(c.item, 56)}<div><div class="tt-title">A commission</div>${c.patron} will pay ${c.gold} gold and <span style="color:${RARITY[itemDef(c.item).rarity].color}">${itemDef(c.item).name}</span> if you take ${es.provinces[c.prov].name} by ${seasonName(c.by)}.</div></div>`);
        return el;
      })() : '',
      h('div', { class: 'emp-powers', title: 'The Great Powers: war and peace (L)', onclick: () => this.ledger() }, es.powers.filter((p) => p.id !== es.human).map((p) => {
        const war = p.alive && atWar(es, es.human, p.id);
        const el = h('span', { class: `emp-power ${p.alive ? '' : 'dead'}${war ? ' war' : ''}`, title: war ? `At war with ${p.name}` : '' }, h('i', { style: { background: hex(p.color) } }), war ? '⚔ ' : '', `${p.name}: ${provincesOf(es, p.id).length}`);
        return el;
      })),
    );
  }

  private renderSide() {
    const es = this.es;
    const p = es.provinces[this.selected];
    clear(this.side);
    const own = p.owner === es.human;
    const here = es.at === p.id;
    const owner = p.owner >= 0 ? es.powers[p.owner] : null;
    this.side.append(
      h('div', { class: 'emp-prov-head' }, h('span', { class: 'title' }, p.name), p.capital ? h('span', { class: 'tag' }, '★ Capital') : null),
      h('div', { class: 'muted' }, `${owner ? owner.name : 'Independent'} · ${TERRAIN[p.terrain].name}${p.plane ? ` · ${PLANES[p.plane].name}` : ''}${p.owner === NEUTRAL_POWER ? ` · danger ${['', 'I', 'II', 'III', 'IV'][p.level]}` : ''}`),
    );
    if (p.desc) this.side.appendChild(h('div', { class: 'emp-desc' }, p.desc));
    const inc = provinceIncome(p);
    this.side.appendChild(h('div', null, `+${inc.gold} gold${inc.aether ? `, +${inc.aether} aether` : ''} a season`));
    if (p.resource) this.side.appendChild(h('div', { class: 'muted', style: { fontSize: '12px' } }, `${RESOURCES[p.resource].name}: ${RESOURCES[p.resource].desc}`));
    if (p.site) this.side.appendChild(h('div', { class: 'emp-site' }, h('b', null, `${p.siteName}`), h('span', { class: 'muted' }, ` · ${PROV_SITES[p.site].name}${p.siteDone && p.site !== 'company' ? ' (spent)' : ''}`), h('div', { class: 'muted', style: { fontSize: '12px' } }, PROV_SITES[p.site].desc)));
    const rift = (es.rifts ?? []).find(([a, b]) => a === p.id || b === p.id);
    if (rift) {
      const other = es.provinces[rift[0] === p.id ? rift[1] : rift[0]];
      this.side.appendChild(h('div', { class: 'emp-site emp-riftrow' }, h('div', null, h('b', null, 'A Rift'), h('span', { class: 'muted' }, ` to ${other.name}, in ${PLANES[other.plane].name}`)),
        h('button', { class: 'btn small', onclick: () => { this.selected = other.id; this.focus(other); this.render(); } }, 'Look through')));
    }
    if ((p.unrest ?? 0) > 0) this.side.appendChild(h('div', { class: 'warn', style: { fontSize: '12px' } }, p.owner === es.human ? `Restless: garrison ${p.name}, or it will rise against you.` : `Restless: ${p.name} may rise against ${owner?.name}.`));
    if (owner && p.owner !== es.human && owner.alive) {
      const rel = relationOf(es, es.human, p.owner);
      if (!rel.war) {
        const truce = rel.truce && rel.truce > es.turn;
        const row = h('div', { class: 'emp-stance' }, h('span', { class: 'good' }, `At peace with ${owner.name}`), truce ? h('span', { class: 'muted' }, ` · truce until ${seasonName(rel.truce!)}`) : null);
        if (!truce) row.appendChild(h('button', { class: 'btn small danger', onclick: () => void this.declareOn(p.owner) }, `Declare war`));
        this.side.appendChild(row);
      }
    }
    const rh = activeHero(es, p.owner);
    if (rh && rh.at === p.id) this.side.appendChild(h('div', { class: 'emp-ruler' }, h('img', { src: portraitUrl(rh.data.portrait) }), h('div', null, h('b', null, es.powers[p.owner].name), h('div', { class: 'muted', style: { fontSize: '12px' } }, `${HERO_CLASSES[rh.data.cls].name}, level ${rh.data.level} · ${rh.hp} HP · leads the defence in person`))));
    // Actions.
    const inv = invasionTargets(es).includes(p.id);
    const mar = marchTargets(es).includes(p.id);
    if (inv) {
      const odds = forceStrength(es.retinue) / Math.max(1, provinceDefence(p) + (rh && rh.at === p.id ? 15 : 0));
      this.side.appendChild(h('button', { class: 'btn primary', onclick: () => void this.invade(p.id) }, icon(I.sword), `Invade ${p.name}`));
      this.side.appendChild(h('div', { class: odds > 1.3 ? 'good' : odds > 0.9 ? 'warn' : 'bad', style: { fontSize: '12px' } }, `Your retinue ${Math.round(forceStrength(es.retinue))} against ${Math.round(provinceDefence(p))}${p.buildings.includes('fort') || p.buildings.includes('bastion') || p.capital ? ', behind walls' : ''}.`));
    } else if (mar) {
      this.side.appendChild(h('button', { class: 'btn', onclick: () => this.march(p.id) }, icon(I.next), `March to ${p.name}`));
    } else if (!here && !own && !es.acted && (p.owner < 0 || atWar(es, es.human, p.owner))) {
      this.side.appendChild(h('div', { class: 'muted', style: { fontSize: '12px' } }, 'Too far: your retinue can only invade a province next to where it stands.'));
    }
    if (es.acted) this.side.appendChild(h('div', { class: 'muted', style: { fontSize: '12px' } }, 'Your retinue has marched this season.'));
    // Garrison.
    this.side.appendChild(h('div', { class: 'sect-title' }, `Garrison (${p.garrison.length})`));
    const gar = h('div', { class: 'emp-units' });
    p.garrison.forEach((g, i) => {
      const d = unitDef(g.def);
      const card = h('div', { class: 'emp-unit', onclick: () => { if (own && here) { const r = dismissGarrison(es, i); if (!r.ok) this.flash(r.reason); this.render(); } } },
        h('img', { src: portrait(g.def, p.owner >= 0 ? es.powers[p.owner].color : 0x777777) }), h('span', null, d.name), h('i', { style: { width: `${(g.hp / d.hp) * 100}%` } }));
      tip(card, `<div class="tt-title">${d.name}</div>${g.hp}/${d.hp} HP${own && here ? '<br>Click to take into the retinue.' : ''}`);
      gar.appendChild(card);
    });
    if (!p.garrison.length) gar.appendChild(h('div', { class: 'muted', style: { fontSize: '12px' } }, 'None.'));
    this.side.appendChild(gar);
    if (!own) return;
    // Buildings.
    this.side.appendChild(h('div', { class: 'sect-title' }, 'Buildings'));
    const bl = h('div', { class: 'emp-builds' });
    for (const id of Object.keys(PROV_BUILDINGS) as ProvBuilding[]) {
      const has = p.buildings.includes(id);
      const prob = has ? null : buildProblem(es, p.id, id);
      const b = h('button', { class: `btn small ${has ? 'active' : ''}`, disabled: has || !!prob, onclick: () => { const r = build(es, p.id, id); if (!r.ok) this.flash(r.reason); else audio.click(); this.save(); this.render(); } },
        has ? `✔ ${PROV_BUILDINGS[id].name}` : `${PROV_BUILDINGS[id].name} (${buildCost(p, id)})`);
      tip(b, `<div class="tt-title">${PROV_BUILDINGS[id].name}</div>${PROV_BUILDINGS[id].desc}${prob && !has ? `<br><b class="bad">${prob}</b>` : ''}`);
      bl.appendChild(b);
    }
    this.side.appendChild(bl);
    if (!here) return;
    // Recruit.
    this.side.appendChild(h('div', { class: 'sect-title' }, 'Recruit'));
    const rec = h('div', { class: 'emp-recruit' });
    for (const o of recruitOptions(es)) {
      const row = h('div', { class: `emp-rec ${o.problem ? 'off' : ''}` },
        h('img', { src: portrait(o.def.id, es.powers[es.human].color) }),
        h('div', { class: 'col', style: { flex: '1' } }, h('span', null, o.def.name, o.merc ? h('span', { class: 'tag merc' }, 'Mercenary') : null), h('span', { class: 'muted', style: { fontSize: '11px' } }, o.problem ?? `${o.cost} gold · tier ${o.def.tier}`)),
        h('button', { class: 'btn small', disabled: !!o.problem || es.retinue.length >= retinueCap(es), onclick: () => { const r = recruit(es, o.def.id); if (!r.ok) this.flash(r.reason); this.save(); this.render(); } }, 'Retinue'),
        h('button', { class: 'btn small', disabled: !!o.problem, onclick: () => { const r = recruit(es, o.def.id, true); if (!r.ok) this.flash(r.reason); this.save(); this.render(); } }, 'Garrison'));
      rec.appendChild(row);
    }
    this.side.appendChild(rec);
    // Exchange.
    if (p.buildings.includes('market')) {
      this.side.appendChild(h('div', { class: 'sect-title' }, 'Exchange'));
      const shop = h('div', { class: 'vault' });
      (es.shop[p.id] ?? []).forEach((id, i) => {
        const d = itemDef(id);
        const el = h('div', { class: 'vault-item', onclick: () => { const r = buy(es, p.id, i); if (!r.ok) this.flash(r.reason); else audio.chime?.(); this.save(); this.render(); } },
          itemIcon(id, 30),
          h('span', { style: { color: RARITY[d.rarity].color } }, d.name), h('span', { class: 'muted', style: { marginLeft: 'auto' } }, `${itemPrice(id)} gold`));
        tip(el, itemTip(id) + '<div class="muted">Click to buy.</div>');
        shop.appendChild(el);
      });
      if (!(es.shop[p.id] ?? []).length) shop.appendChild(h('div', { class: 'muted' }, 'Sold out until the next consignment.'));
      this.side.appendChild(shop);
      if (es.vault.length) {
        this.side.appendChild(h('div', { class: 'muted', style: { fontSize: '11px', marginTop: '4px' } }, 'Sell from your strongroom:'));
        const sl = h('div', { class: 'vault' });
        for (const id of es.vault) {
          const d = itemDef(id);
          const row = h('div', { class: 'vault-item', onclick: () => { sell(es, id); this.save(); this.render(); } }, itemIcon(id, 26), h('span', { style: { color: RARITY[d.rarity].color } }, d.name), h('span', { class: 'muted', style: { marginLeft: 'auto' } }, `sell ${Math.round(itemPrice(id) * 0.375)}`));
          tip(row, itemTip(id) + '<div class="muted">Click to sell.</div>');
          sl.appendChild(row);
        }
        this.side.appendChild(sl);
      }
    }
  }

  private renderBottom() {
    const es = this.es;
    clear(this.bottom);
    const row = h('div', { class: 'units' });
    for (const u of es.retinue) {
      const d = unitDef(u.def);
      const max = retinueMaxHp(u);
      const card = h('div', { class: 'ucard', onclick: () => { if (u.hero) this.heroSheet(); else if (es.provinces[es.at].owner === es.human) { const r = detach(es, u.id); if (!r.ok) this.flash(r.reason); this.save(); this.render(); } } },
        u.hero?.portrait ? h('img', { class: 'hero-face', src: portraitUrl(u.hero.portrait) }) : h('img', { src: portrait(u.def, es.powers[es.human].color) }),
        u.hero ? h('span', { class: 'lvl' }, `Lv ${u.hero.level}`) : null,
        h('div', { class: 'nm' }, u.hero?.name ?? d.name),
        h('div', { class: 'bar' }, h('i', { style: { width: `${(u.hp / max) * 100}%`, background: u.hp / max > 0.6 ? 'var(--good)' : u.hp / max > 0.3 ? 'var(--warn)' : 'var(--bad)' } })));
      tip(card, `<div class="tt-title">${u.hero?.name ?? d.name}</div>${u.hp}/${max} HP${u.hero ? '<br>Click for the hero sheet.' : '<br>Click to leave behind as garrison.'}`);
      row.appendChild(card);
    }
    const hereP = es.provinces[es.at];
    this.bottom.append(
      h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('span', { class: 'row', style: { gap: '8px', alignItems: 'center' } }, h('span', { class: 'title' }, `The Retinue · ${hereP.name}`), modeBadge(empireHero(es)?.hero?.mode)), h('span', { class: 'muted', title: 'How many your hero can lead: grows with level, Charisma and Leadership' }, `${es.retinue.length}/${retinueCap(es)}`)),
      row,
    );
    const end = h('button', { class: `turn-btn ${this.busy ? 'waiting' : ''}`, onclick: () => void this.endSeason() }, h('span', { class: 't1' }, this.busy ? 'Waiting' : 'End Season'), h('span', { class: 't2' }, seasonName(es.turn)));
    this.bottom.appendChild(h('div', { class: 'emp-end endturn' }, end));
  }

  private renderLog() {
    clear(this.logEl);
    for (const l of this.es.log.slice(-7)) this.logEl.appendChild(h('div', null, h('span', { class: 'muted' }, `${seasonName(l.turn)}: `), l.text));
  }

  // ───────────────────────── the season's campaigns ─────────────────────────

  /** What a campaign comes to, in a line of the dispatches. */
  private eventLine(e: SeasonEvent): { text: string; sub: string } {
    const es = this.es;
    const pw = es.powers[e.power];
    const to = es.provinces[e.to];
    const prev = e.prev >= 0 ? (e.prev === es.human ? 'you' : es.powers[e.prev].name) : 'the independents';
    if (e.won) return { text: `${pw.name} took ${to.name}`, sub: `from ${prev}` };
    if (e.prev === es.human) return { text: `${to.name} held against ${pw.name}`, sub: 'your garrison stood' };
    return { text: `${pw.name} was beaten off at ${to.name}`, sub: `by ${prev}` };
  }

  /** War, peace, unrest and risings, in a line of the dispatches. */
  private newsLine(n: NewsItem): { text: string; sub: string; cls: string } {
    const es = this.es;
    const name = (id: number) => (id === es.human ? 'you' : id >= 0 ? es.powers[id].name : 'the independents');
    const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
    const yours = n.a === es.human || n.b === es.human;
    if (n.kind === 'war') return { text: `${cap(name(n.a))} declared war on ${name(n.b)}`, sub: '', cls: yours ? 'bad' : '' };
    if (n.kind === 'peace') return { text: `${cap(name(n.a))} and ${name(n.b)} made peace`, sub: `truce for two years`, cls: yours ? 'good' : '' };
    const p = es.provinces[n.prov!];
    if (n.kind === 'unrest') return { text: `${p.name} is restless`, sub: 'garrison it, or it will rise', cls: 'warn' };
    return { text: `${p.name} rose against ${name(n.a)}`, sub: n.b >= 0 ? `and returned to ${name(n.b)}` : 'and is free', cls: n.a === es.human ? 'bad' : n.b === es.human ? 'good' : '' };
  }

  /** The dispatches: last season's campaigns, each a click away on the map. */
  private renderNews() {
    const es = this.es;
    const el = this.newsEl;
    const events = es.events ?? [];
    clear(el);
    const news = es.news ?? [];
    el.style.display = (!events.length && !news.length) || this.replaying || this.chron || this.newsHidden === es.turn ? 'none' : '';
    if (el.style.display === 'none') return;
    const replayOn = pref(REPLAY_KEY, true);
    el.appendChild(h('div', { class: 'emp-news-head' },
      h('b', null, 'Dispatches'), h('span', { class: 'muted' }, ` ${seasonName(Math.max(1, es.turn - 1))}`),
      h('button', { class: 'btn small icon', title: 'Play the season’s campaigns again', onclick: () => { if (!this.busy) void this.replaySeason(es.events); } }, '⟲'),
      h('button', { class: 'btn small icon', title: 'Put the dispatches away', onclick: () => { this.newsHidden = es.turn; this.renderNews(); } }, '×')));
    // Your own losses and stands first, then conquests, then attacks beaten off.
    const rank = (e: SeasonEvent) => (e.prev === es.human ? 0 : e.won ? 1 : 2);
    // War and peace, risings and unrest come first.
    for (const n of news) {
      const { text, sub, cls } = this.newsLine(n);
      el.appendChild(h('div', { class: `emp-news-item ${cls}`, onclick: () => {
        if (n.prov != null) {
          const q = es.provinces[n.prov];
          this.selected = q.id;
          this.focus(q);
          this.render();
        } else this.ledger();
      } }, h('i', { class: `nk-${n.kind}`, style: { background: n.kind === 'unrest' ? '#c8902a' : hex(es.powers[n.a]?.color ?? 0x888888) } }), h('span', null, text, sub ? h('span', { class: 'muted' }, ` ${sub}`) : null)));
    }
    const list = [...events].sort((a, b) => rank(a) - rank(b));
    const MAX = Math.max(3, 7 - news.length);
    for (const e of list.slice(0, MAX)) {
      const to = es.provinces[e.to];
      const { text, sub } = this.eventLine(e);
      const where = (to.plane ?? 0) !== this.plane ? ` · ${PLANES[to.plane].name}` : '';
      el.appendChild(h('div', { class: `emp-news-item${e.prev === es.human ? (e.won ? ' bad' : ' good') : ''}${e.won ? '' : ' held'}`, onclick: () => { this.selected = to.id; this.focus(to); this.render(); } },
        h('i', { style: { background: hex(es.powers[e.power].color) } }), h('span', null, text, h('span', { class: 'muted' }, ` ${sub}${where}`))));
    }
    if (list.length > MAX) el.appendChild(h('div', { class: 'muted emp-news-more' }, `and ${list.length - MAX} more in the log`));
    const box = h('input', { type: 'checkbox' }) as HTMLInputElement;
    box.checked = replayOn;
    box.onchange = () => setPref(REPLAY_KEY, box.checked);
    el.appendChild(h('label', { class: 'emp-news-opt muted' }, box, ' Play the campaigns back each season'));
  }

  /** Glide the view to a new centre and width. */
  private glide(cx: number, cy: number, w: number, ms = 520, skipped = () => false): Promise<void> {
    const v0 = { cx: this.view.x + this.view.w / 2, cy: this.view.y + this.view.h / 2, w: this.view.w };
    const t0 = performance.now();
    return new Promise((done) => {
      const step = () => {
        const k = skipped() ? 1 : Math.min(1, (performance.now() - t0) / ms);
        const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
        this.setView(v0.cx + (cx - v0.cx) * e, v0.cy + (cy - v0.cy) * e, v0.w + (w - v0.w) * e);
        if (k < 1) requestAnimationFrame(step);
        else done();
      };
      step();
    });
  }

  /**
   * Play back the rival empires' campaigns of the season on the map, one power at a time: the
   * arrows of its attacks, then the provinces it took flushing with its colour. `before` is who
   * held what when the season turned (worked back from the campaigns if not given).
   */
  private async replaySeason(events: SeasonEvent[] = [], before?: number[]) {
    const es = this.es;
    const onPlane = (id: number) => (es.provinces[id].plane ?? 0) === this.plane;
    const shown = events.filter((e) => onPlane(e.to));
    const risen = (this.es.news ?? []).some((n) => n.kind === 'revolt' && n.prov != null && onPlane(n.prov));
    if ((!shown.length && !risen) || this.replaying || this.chron || !this.mapReady) return;
    this.replaying = true;
    let skipped = false;
    let wake: (() => void) | null = null;
    this.skipReplay = () => {
      skipped = true;
      wake?.();
    };
    const wait = (ms: number) => new Promise<void>((r) => {
      if (skipped) return r();
      const t = setTimeout(r, ms);
      wake = () => {
        clearTimeout(t);
        r();
      };
    });
    const owners = before ? [...before] : es.provinces.map((p) => p.owner);
    if (!before) for (let i = events.length - 1; i >= 0; i--) if (events[i].won) owners[events[i].to] = events[i].prev;
    this.replayOwners = owners;
    this.render();
    const fx = s('g', { class: 'emp-fx', 'pointer-events': 'none' });
    this.svg.appendChild(fx);
    const banner = h('div', { class: 'emp-replay panel' });
    this.mapBox.appendChild(banner);
    // Take in every campaign, if some lie out of view.
    const home = { cx: this.view.x + this.view.w / 2, cy: this.view.y + this.view.h / 2, w: this.view.w };
    const risings = (es.news ?? []).filter((n) => n.kind === 'revolt' && n.prov != null && onPlane(n.prov));
    const pts = shown.flatMap((e) => [es.provinces[e.to], ...(onPlane(e.from) ? [es.provinces[e.from]] : [])]).concat(risings.map((n) => es.provinces[n.prov!]));
    const v = this.view;
    const m = v.w * 0.06;
    const inView = pts.every((p) => p.x > v.x + m && p.x < v.x + v.w - m && p.y > v.y + m && p.y < v.y + v.h - m);
    if (!inView) {
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      await this.glide((x0 + x1) / 2, (y0 + y1) / 2, Math.max(v.w, x1 - x0 + 220, (y1 - y0 + 220) * this.boxAspect()), 520, () => skipped);
    }
    const lanes = new Set((es.lanes ?? []).map(([a, b]) => `${Math.min(a, b)}:${Math.max(a, b)}`));
    // Marks keep their size on screen as the map zooms out.
    const k = Math.max(1, this.view.w / 900);
    for (const pid of [...new Set(shown.map((e) => e.power))]) {
      if (skipped) break;
      const pw = es.powers[pid];
      const col = hex(pw.color);
      banner.replaceChildren(h('i', { style: { background: col } }), h('b', null, pw.name), h('span', { class: 'muted' }, ' on campaign · click to skip'));
      const mine = shown.filter((e) => e.power === pid);
      const arrows = mine.map((e) => {
        const to = es.provinces[e.to];
        const far = !onPlane(e.from) || lanes.has(`${Math.min(e.from, e.to)}:${Math.max(e.from, e.to)}`);
        const from = onPlane(e.from) ? es.provinces[e.from] : { x: to.x - 46, y: to.y - 58 };
        const a = campaignArrow(from, to, col, far, k);
        fx.appendChild(a);
        return a;
      });
      await wait(650);
      for (const e of mine) {
        if (e.won) {
          owners[e.to] = pid;
          fx.appendChild(provinceFlash(es.provinces[e.to], col, k));
        } else fx.appendChild(repulseMark(es.provinces[e.to], k));
      }
      if (mine.some((e) => e.won)) audio.click();
      this.renderMap();
      await wait(850);
      for (const a of arrows) a.classList.add('fade');
    }
    if (risings.length && !skipped) {
      banner.replaceChildren(h('b', null, 'Risings'), h('span', { class: 'muted' }, ' · click to skip'));
      for (const n of risings) {
        owners[n.prov!] = n.b;
        fx.appendChild(provinceFlash(es.provinces[n.prov!], n.b >= 0 ? hex(es.powers[n.b].color) : '#d8ceb4', k));
        fx.appendChild(risingMark(es.provinces[n.prov!], k));
      }
      this.renderMap();
      await wait(1300);
    }
    this.replayOwners = null;
    this.skipReplay = null;
    fx.remove();
    banner.remove();
    this.renderMap();
    if (!inView) await this.glide(home.cx, home.cy, home.w, 420, () => skipped);
    this.replaying = false;
    this.renderNews();
  }

  private flash(text: string) {
    const n = h('div', { class: 'emp-flash panel' }, text);
    this.root.appendChild(n);
    setTimeout(() => n.remove(), 2200);
  }

  private save() {
    saveEmpire(this.es);
    // The hero, as they stand, back to the Hall of Heroes.
    const hero = empireHero(this.es)?.hero;
    if (hero && this.es.winner == null) empireHeroHome(hero, this.es.powers[this.es.human].race);
  }

  /** The hero as they march out to a fight (their stakes are settled against it after). */
  private heroBefore(): HeroData | undefined {
    const hero = empireHero(this.es)?.hero;
    return hero ? structuredClone(hero) : undefined;
  }

  // ───────────────────────── actions ─────────────────────────

  private march(to: number) {
    const r = march(this.es, to);
    if (!r.ok) return this.flash(r.reason);
    audio.steps(0, false, 4);
    this.selected = to;
    this.save();
    this.render();
  }

  private retinueFighters(): Fighter[] {
    return this.es.retinue.map((u) => ({ def: u.def, hp: u.hp, xp: u.xp, hero: u.hero, rid: u.id }));
  }

  private async askFight(title: string, text: string, campaign: string): Promise<'scenario' | 'fight' | 'auto' | null> {
    return new Promise((resolve) => {
      let picked: 'scenario' | 'fight' | 'auto' | null = null;
      const can = !!this.hooks.scenario;
      openModal(title, h('div', { class: 'col', style: { gap: '8px', lineHeight: '1.5' } }, h('div', null, text), can ? h('div', { class: 'muted', style: { fontSize: '13px' } }, campaign) : null), [
        ...(can ? [{ label: '⚔ Lead the campaign', primary: true, onClick: () => { picked = 'scenario'; } }] : []),
        { label: can ? 'One battle' : '⚔ Fight', primary: !can, onClick: () => { picked = 'fight'; } },
        { label: 'Auto-resolve', onClick: () => { picked = 'auto'; } },
        { label: 'Not yet' },
      ], { width: '540px', onClose: () => resolve(picked) });
    });
  }

  private async invade(provId: number) {
    const es = this.es;
    const p = es.provinces[provId];
    if (es.battle) return this.battleUnderWay();
    if (this.busy || !invasionTargets(es).includes(provId)) return;
    const defs = defendersOf(es, p);
    const ruler = defs.length > p.garrison.length ? ` ${es.powers[p.owner].name} leads the defence in person.` : '';
    const how = await this.askFight(`Invade ${p.name}`, `${defs.length ? `${defs.length} defenders hold ${p.name}` : `${p.name} is undefended`}${p.buildings.includes('fort') || p.buildings.includes('bastion') || p.capital ? ', behind walls' : ''}.${ruler}`,
      `Lead the campaign: march into ${p.name} on a map of its own, found towns, raise regiments and take its seat. Your hero keeps all they learn and find, and the soldiers left standing come home with them.`);
    if (!how) return;
    if (how === 'scenario') return this.launch(provId, 'invade');
    this.busy = true;
    const before = this.heroBefore();
    const st = stageBattle(es, p, es.human, this.retinueFighters(), p.owner, defs);
    let outcome;
    if (how === 'fight' && defs.length) {
      this.root.style.display = 'none';
      this.engine.idle = false;
      outcome = await this.battles.run(st.state, st.e, [es.human]);
    } else outcome = defs.length ? autoResolve(st.state, st.e) : { attackerWon: true, hp: {}, xp: {}, rounds: 0, mana: {} };
    const r = battleResults(st, outcome.hp, outcome.xp);
    es.powers[es.human].aether = Math.max(0, es.powers[es.human].aether - (outcome.mana?.[es.human] ?? 0));
    settleInvasion(es, provId, outcome.attackerWon, new Map(es.retinue.map((u, i) => [u.id, r.attHp[i]])), new Map(es.retinue.map((u, i) => [u.id, r.attXp[i]])), r.defHp, before);
    audio.stinger(outcome.attackerWon);
    this.busy = false;
    this.selected = es.at;
    this.save();
    this.render();
    this.checkEnd();
  }

  private async defend() {
    const es = this.es;
    const t = es.threat;
    if (!t) return;
    const p = es.provinces[es.at];
    const attacker = es.powers[t.power];
    const rh = t.hero ? activeHero(es, t.power) : null;
    const how = (await this.askFight(`${attacker.name} attacks!`, `${t.units.length} troops of ${attacker.name} fall on ${p.name}, where your hero stands${rh ? `, led by ${attacker.name} in person` : ''}. Your retinue and the garrison defend it together.`,
      `Lead the campaign: hold ${p.name} on a map of its own for three years, or drive the invaders out. Your hero keeps all they learn and find.`)) ?? 'auto';
    if (how === 'scenario') return this.launch(es.at, 'defend');
    // Defenders: the retinue, then the garrison, as many as the field will hold.
    const room = Math.max(0, RETINUE_CAP - es.retinue.length);
    const gar = p.garrison.slice(0, room);
    const att = [...t.units.map((u) => ({ def: u.def, hp: u.hp })), ...(rh ? [{ def: 'ascendant', hp: rh.hp, hero: rh.data }] : [])];
    const before = this.heroBefore();
    const st = stageBattle(es, p, t.power, att, es.human, [...this.retinueFighters(), ...gar.map((g) => ({ def: g.def, hp: g.hp }))]);
    let outcome;
    if (how === 'fight') {
      this.root.style.display = 'none';
      this.engine.idle = false;
      outcome = await this.battles.run(st.state, st.e, [es.human]);
    } else outcome = autoResolve(st.state, st.e);
    const r = battleResults(st, outcome.hp, outcome.xp);
    const retHp = new Map(es.retinue.map((u, i) => [u.id, r.defHp[i]]));
    const garHp = p.garrison.map((g, i) => (i < gar.length ? r.defHp[es.retinue.length + i] : g.hp));
    settleDefense(es, !outcome.attackerWon, retHp, new Map(), garHp, r.attHp, before);
    audio.stinger(!outcome.attackerWon);
    this.selected = es.at;
    this.save();
    this.render();
    this.checkEnd();
  }

  private async endSeason() {
    const es = this.es;
    if (this.busy || es.winner != null) return;
    if (es.battle) return this.battleUnderWay();
    if (es.threat) return void this.defend();
    this.busy = true;
    this.render();
    audio.bell(45, 0.55);
    this.closeChronicle();
    const before = es.provinces.map((p) => p.owner);
    es.events = [];
    es.news = [];
    for (const pw of es.powers) {
      if (!pw.isAI || !pw.alive) continue;
      const threat = aiSeason(es, pw.id, (att, prov) => {
        const st = stageBattle(es, prov, pw.id, att, prov.owner, defendersOf(es, prov));
        const o = autoResolve(st.state, st.e);
        const r = battleResults(st, o.hp, o.xp);
        return { won: o.attackerWon, attHp: r.attHp, defHp: r.defHp };
      });
      if (threat && !es.threat) es.threat = threat;
      await new Promise((r) => setTimeout(r, 0));
    }
    worldSeason(es);
    es.turn++;
    startSeason(es);
    note(es, `${seasonName(es.turn)} begins.`);
    this.save();
    if (pref(REPLAY_KEY, true)) await this.replaySeason(es.events, before);
    this.busy = false;
    this.render();
    await this.answerOffers();
    if (es.threat) await this.defend();
    this.checkEnd();
  }

  /** Rivals suing for peace: yours to accept or refuse. */
  private async answerOffers() {
    const es = this.es;
    const offers = es.offers ?? [];
    es.offers = [];
    for (const o of offers) {
      if (!atWar(es, es.human, o.from) || !es.powers[o.from].alive) continue;
      const pw = es.powers[o.from];
      const terms = o.tribute > 0 ? `${pw.name} offers ${o.tribute} gold to end it.` : o.tribute < 0 ? `${pw.name} asks ${-o.tribute} gold of you to end it.` : 'No tribute changes hands.';
      const yes = await new Promise<boolean>((done) => {
        openModal(`${pw.name} sues for peace`, h('div', { style: { lineHeight: '1.5' } },
          h('div', null, `The war with ${pw.name} has gone on since ${seasonName(relationOf(es, es.human, o.from).since)}. ${terms}`),
          h('div', { class: 'muted', style: { marginTop: '6px' } }, `Peace brings a truce until ${seasonName(es.turn + 8)}: neither of you may attack the other before then.`)), [
          { label: 'Make peace', primary: true, onClick: () => done(true) },
          { label: 'Fight on', onClick: () => done(false) },
        ], { width: '460px', onClose: () => done(false) });
      });
      if (yes) {
        const r = acceptPeace(es, o);
        if (!r.ok) this.flash(r.reason);
      } else note(es, `You refuse ${pw.name}’s offer of peace.`);
    }
    if (offers.length) {
      this.save();
      this.render();
    }
  }

  /** Declare war on a power at peace with you (after a word of warning). */
  private async declareOn(pid: number) {
    const es = this.es;
    if (!canDeclareWar(es, es.human, pid)) return;
    const pw = es.powers[pid];
    const ok = await confirmModal(`War with ${pw.name}?`, `Your retinue may then invade ${pw.name}’s provinces, and its armies yours. Peace, when it comes, brings a truce of two years.`, 'Declare war');
    if (!ok) return;
    declareWar(es, es.human, pid);
    audio.bell(40, 0.6);
    this.save();
    this.render();
  }

  /** The Great Powers ledger, with war and peace to hand. */
  private ledger() {
    ledgerModal(this.es, {
      declare: (pid) => void this.declareOn(pid),
      sue: (pid) => this.sueForPeace(pid),
      chronicle: () => this.openChronicle(),
    });
  }

  /** Sue a rival for peace: it names its terms, or will not hear of it. */
  private sueForPeace(pid: number) {
    const es = this.es;
    const pw = es.powers[pid];
    const t = peaceTerms(es, pid, es.human);
    if (!t) {
      openModal(`${pw.name} will not treat`, h('div', null, `${pw.name} sees nothing to gain by peace yet. Take something from them, or hold out longer.`), [{ label: 'Close', primary: true }], { width: '420px' });
      return;
    }
    const you = es.powers[es.human];
    const what = t.tribute > 0 ? `${pw.name} will pay ${t.tribute} gold for peace.` : t.tribute < 0 ? `${pw.name} asks ${-t.tribute} gold for peace${you.gold < -t.tribute ? ' (more than you have)' : ''}.` : `${pw.name} will make peace on even terms.`;
    openModal(`Terms from ${pw.name}`, h('div', { style: { lineHeight: '1.5' } }, what, h('div', { class: 'muted', style: { marginTop: '6px' } }, `A truce follows until ${seasonName(es.turn + 8)}.`)), [
      { label: 'Make peace', primary: true, onClick: () => {
        const r = acceptPeace(es, t);
        if (!r.ok) { this.flash(r.reason); return false; }
        this.save();
        this.render();
      } },
      { label: 'Fight on' },
    ], { width: '440px' });
  }

  private ended = false;

  private checkEnd() {
    const es = this.es;
    if (es.winner == null) return;
    const won = es.winner === es.human;
    const hero = empireHero(es)?.hero;
    const iron = heroMode(hero) === 'iron';
    const lost = !won && iron;
    // Once: the hero comes home to the Hall (or, an Ironman whose Empire fell, among the Fallen).
    if (!this.ended && hero) {
      this.ended = true;
      empireHeroHome(hero, es.powers[es.human].race, { won, lost: lost ? es.heroFell?.where ?? `the fall of the Empire in ${es.worldName ?? 'the Continent'}, ${seasonName(es.turn)}` : undefined });
      // A world won is remembered: the worlds beyond it open.
      if (won) recordConquest({ world: es.worldName ?? 'the Continent', seed: es.seed, hero: hero.name, race: es.powers[es.human].race, turn: es.turn });
    }
    const name = hero?.name ?? 'Your hero';
    const text = won
      ? `Every rival empire lies broken. ${name} returns to the Hall of Heroes in glory.`
      : es.heroFell
        ? `${name} has fallen (${es.heroFell.where}), and will not rise again. Without them the Empire comes apart; ${name} is remembered among the Fallen.`
        : lost
          ? `Your provinces are lost, and ${name} with them: an Ironman does not come home from a lost war. They are remembered among the Fallen.`
          : `Your provinces are lost. ${name} returns to the Hall of Heroes, wiser.`;
    const world = es.worldName ?? 'the Continent';
    const body = h('div', { class: 'col', style: { gap: '10px' } }, h('div', null, text));
    if (won) body.appendChild(h('div', { class: 'muted' }, `${world} is won${(es.conquered ?? []).length ? `, after ${es.conquered!.join(', ')}` : ''}. Beyond the charts lie other worlds, with rivals harder than these.`));
    const restart = this.hooks.restart;
    openModal(won ? `${world} Is Yours` : es.heroFell ? 'The Hero Has Fallen' : 'Your Empire Has Fallen', body, [
      ...(won && hero && restart ? [{ label: 'Sail for a new world', primary: true, onClick: () => { setTimeout(() => voyageModal(es, restart, () => this.checkEnd()), 0); } }] : []),
      { label: 'Main menu', primary: !won || !restart, onClick: () => { clearEmpire(); this.onExit(); } },
      { label: 'The chronicle', onClick: () => { setTimeout(() => this.openChronicle(() => this.checkEnd()), 0); } },
    ], { width: '500px', closable: false });
  }

  // ───────────────────────── the chronicle ─────────────────────────

  private chron: { bar: HTMLElement; toggle: () => void; stop: () => void; onClose?: () => void } | null = null;

  /** Replay the map season by season, from the start of the chronicle to now. */
  private openChronicle(onClose?: () => void) {
    const es = this.es;
    if (this.chron) return;
    const t0 = es.start?.turn ?? es.turn;
    const t1 = es.turn;
    if (t1 <= t0 || this.replaying || !this.mapReady) {
      if (t1 <= t0) this.flash('The chronicle has only just begun.');
      onClose?.();
      return;
    }
    const slider = h('input', { type: 'range', min: String(t0), max: String(t1), step: '1', value: String(t0) }) as HTMLInputElement;
    const label = h('b', { class: 'emp-chron-season' });
    const tally = h('div', { class: 'emp-chron-tally' });
    const play = h('button', { class: 'btn small icon', title: 'Play or pause (Space)' }, '▶');
    let t = t0;
    let timer: number | null = null;
    const show = (to: number) => {
      t = Math.max(t0, Math.min(t1, to));
      slider.value = String(t);
      label.textContent = seasonName(t);
      const owners = ownersAt(es, t);
      this.replayOwners = owners;
      this.renderMap();
      clear(tally);
      for (const pw of es.powers) {
        const n = owners.filter((o) => o === pw.id).length;
        tally.appendChild(h('span', { class: n ? '' : 'gone' }, h('i', { style: { background: hex(pw.color) } }), String(n)));
      }
    };
    const stop = () => {
      if (timer != null) clearInterval(timer);
      timer = null;
      play.textContent = '▶';
    };
    const toggle = () => {
      if (timer != null) return stop();
      if (t >= t1) show(t0);
      play.textContent = '❚❚';
      timer = window.setInterval(() => {
        if (t >= t1) return stop();
        show(t + 1);
      }, 280);
    };
    play.onclick = toggle;
    slider.oninput = () => {
      stop();
      show(Number(slider.value));
    };
    const bar = h('div', { class: 'emp-chron panel' },
      h('span', { class: 'emp-chron-title' }, 'Chronicle'), play, slider, label, tally,
      h('button', { class: 'btn small icon', title: 'Back to the present (Esc)', onclick: () => this.closeChronicle() }, '×'));
    this.mapBox.appendChild(bar);
    this.chron = { bar, toggle, stop, onClose };
    this.newsEl.style.display = 'none';
    show(t0);
    toggle();
  }

  private closeChronicle() {
    const c = this.chron;
    if (!c) return;
    c.stop();
    c.bar.remove();
    this.chron = null;
    this.replayOwners = null;
    this.renderMap();
    this.renderNews();
    c.onClose?.();
  }

  /** The hero sheet, borrowed from the main game: a stand-in world holding the hero and the strongroom. */
  private heroSheet() {
    const es = this.es;
    const hu = es.retinue.find((u) => u.hero);
    if (!hu) return;
    const unit = { id: hu.id, def: hu.def, owner: es.human, hp: hu.hp, xp: hu.xp, moves: 0, hero: hu.hero };
    const players = es.powers.map((p) => ({ id: p.id, vault: p.id === es.human ? es.vault : [], ascendantId: p.id === es.human ? hu.id : null }));
    const fake = { state: { units: { [hu.id]: unit }, players, rng: es.rng } as unknown as GameState, human: es.human, get me() { return players[es.human]; }, view: { sync() {} }, changed: () => { hu.hp = Math.min(hu.hp, retinueMaxHp(hu)); this.save(); this.render(); }, prompter: { banner: (t: string) => this.flash(t) } };
    heroSheet(fake as unknown as Controller, hu.id);
  }

  private menu() {
    openModal('Empire', h('div', { class: 'col', style: { gap: '8px' } },
      h('div', { class: 'muted' }, 'Your empire is saved at every step.'),
      h('button', { class: 'btn', onclick: async () => { if (await confirmModal('Abandon this empire?', abandonText(this.es), 'Abandon')) { abandonEmpire(this.es); document.querySelectorAll('.modal-back').forEach((m) => m.remove()); this.onExit(); } } }, 'Abandon this empire'),
      h('button', { class: 'btn', onclick: () => { document.querySelectorAll('.modal-back').forEach((m) => m.remove()); this.onExit(); } }, 'Exit to main menu'),
    ), [{ label: 'Resume', primary: true }], { width: '380px' });
  }

}

// ───────────────────────── setup ─────────────────────────

export interface EmpireSetupOptions {
  start: (es: EmpireState) => void;
}

/** The rival rulers, by nation. */
const RULERS: Record<RaceId, string> = { albion: 'Lord Ashcombe', electorate: 'Margrave von Ketteler', tsardom: 'Grand Duchess Irina', agartha: 'The Vril-Ya Archon', khem: 'Neferkara', wisdom: 'The Hierophant', brine: 'Queen Dahut', undermere: 'Lord Mayor Gaunt', sidereal: 'Chairman Ashdown', republic: 'Citizen-Consul Vautrin', morlock: 'The Chief Engineer Below', mars: 'The Voice of Mars', dragon: 'Viceroy Li of the North' };

/** `n` rival nations for `race`, drawn at random, with their rulers and colours. */
function pickRivals(race: RaceId, n: number): { race: RaceId; name: string; color: number }[] {
  return RACE_IDS.filter((r) => r !== race).sort(() => Math.random() - 0.5).slice(0, n).map((r, i) => ({ race: r, name: RULERS[r], color: PLAYER_COLORS[i + 1] }));
}

/** Draw a world on the next frame, behind a veil. */
function survey(text: string, work: () => void): void {
  const veil = h('div', { class: 'emp-veil' }, h('div', { class: 'emp-survey' }, text));
  document.body.appendChild(veil);
  requestAnimationFrame(() => setTimeout(() => {
    try {
      work();
    } finally {
      veil.remove();
    }
  }, 20));
}

/** What abandoning an Empire costs. */
export function abandonText(es: EmpireState): string {
  const hero = empireHero(es)?.hero;
  const world = es.worldName ?? 'the continent';
  return hero && heroMode(hero) === 'iron'
    ? `${hero.name} is Ironman: an abandoned war is a lost one. They will be struck from the Hall and remembered among the Fallen.`
    : `${world} will be forgotten. Your hero keeps what they gained.`;
}

/** An Ironman takes the field in an Empire: they may not go elsewhere until it is decided. */
function holdIronman(es: EmpireState): void {
  const hero = empireHero(es)?.hero;
  if (hero?.recordId && heroMode(hero) === 'iron') setField(hero.recordId, 'empire', `the Empire in ${es.worldName ?? 'the Continent'}`);
}

/** Choose a faction, a hero and rivals, and the world: Hesperia, or (once it has been won) a new world drawn afresh. */
export function empireSetup(opts: EmpireSetupOptions): void {
  const conquests = listConquests();
  const cfg = { race: 'albion' as RaceId, rivals: 3, seed: Math.floor(Math.random() * 1e6), hero: defaultHero('Lady Evelyn Ashgrove', 'albion') as HeroData, world: 'known' as 'known' | 'new', worldSeed: Math.floor(Math.random() * 1e6) };
  const worldName = () => newWorldName(cfg.worldSeed, conquests.map((c) => c.world));
  const body = h('div', { class: 'col', style: { gap: '12px' } });
  const render = () => {
    clear(body);
    body.appendChild(h('div', { class: 'muted', style: { lineHeight: '1.5' } }, `The grand campaign across ${cfg.world === 'new' ? worldName() : 'Hesperia'}, the Hollow Earth beneath it and the Aether above. Every province you invade is fought out as a campaign of its own on its own map; your hero and the veterans who survive carry on to the next. Provinces pay every season; forts, barracks, war colleges, mines and exchanges are yours to build. Rival empires expand and strike back.`));
    // Once a world has been won, the worlds beyond it open.
    if (conquests.length) {
      const known = h('div', { class: `world-card ${cfg.world === 'known' ? 'sel' : ''}`, onclick: () => { cfg.world = 'known'; render(); } },
        h('b', null, 'Hesperia'), h('span', { class: 'muted' }, 'The known world, as the atlas has it.'));
      const fresh = h('div', { class: `world-card ${cfg.world === 'new' ? 'sel' : ''}`, onclick: () => { cfg.world = 'new'; render(); } },
        h('div', { class: 'row', style: { gap: '8px', alignItems: 'center' } }, h('b', null, worldName()),
          h('button', { class: 'btn small icon', title: 'Draw another world', onclick: (e: Event) => { e.stopPropagation(); cfg.world = 'new'; cfg.worldSeed = Math.floor(Math.random() * 1e6); render(); } }, '↻')),
        h('span', { class: 'muted' }, `A new world, drawn afresh: its coasts, its Hollow Earth and its Aether never charted before (No. ${cfg.worldSeed}).`));
      body.appendChild(h('div', { class: 'field' }, h('label', null, 'World'), h('div', { class: 'world-cards' }, known, fresh)));
      const won = conquests.slice(-4).reverse().map((c) => `${c.world} (${c.hero}, ${seasonName(c.turn)})`).join(' · ');
      body.appendChild(h('div', { class: 'muted', style: { fontSize: '12px', marginTop: '-6px' } }, `Worlds conquered: ${won}${conquests.length > 4 ? ` and ${conquests.length - 4} more` : ''}.`));
    }
    body.appendChild(h('div', { class: 'field' }, h('label', null, 'Your hero'), h('div', { class: 'hero-pick' }, heroPortraitEl(cfg.hero), h('div', { class: 'col', style: { flex: '1', gap: '4px' } }, h('div', { class: 'row', style: { gap: '8px', alignItems: 'center' } }, h('b', null, cfg.hero.name), modeBadge(cfg.hero.mode)), h('span', { class: 'muted', style: { fontSize: '12px' } }, heroSummary(cfg.hero))),
      h('button', { class: 'btn small', onclick: () => heroCreator({ race: cfg.race, onDone: (hr) => { cfg.hero = hr; render(); } }) }, 'Design…'),
      h('button', { class: 'btn small', onclick: () => hallModal({ race: cfg.race, pick: (r) => { cfg.hero = structuredClone(r.hero); render(); } }) }, 'From the Hall…'))));
    if (cfg.hero.mode === 'iron') body.appendChild(h('div', { class: 'warn', style: { fontSize: '12px', marginTop: '-6px' } }, `Ironman: if ${cfg.hero.name} falls in battle, or the Empire falls, they are lost for ever.`));
    const cards = h('div', { class: 'racecards' });
    for (const r of RACE_IDS) cards.appendChild(h('div', { class: `racecard ${cfg.race === r ? 'sel' : ''}`, onclick: () => { cfg.race = r; if (!cfg.hero.recordId) cfg.hero = defaultHero(cfg.hero.name, r); render(); } }, h('img', { src: portrait('ascendant', HOUSE_COLORS[r] ?? GREEN, r) }), h('div', null, RACES[r].short)));
    body.appendChild(h('div', { class: 'field' }, h('label', null, 'Empire'), cards));
    body.appendChild(h('div', { class: 'muted', style: { fontSize: '12px' } }, RACES[cfg.race].description));
    body.appendChild(traitList(cfg.race));
    body.appendChild(h('div', { class: 'field' }, h('label', null, 'Rival empires'), h('div', { class: 'seg' }, [2, 3, 4].map((n) => h('button', { class: `btn ${cfg.rivals === n ? 'active' : ''}`, onclick: () => { cfg.rivals = n; render(); } }, String(n))))));
  };
  render();
  openModal('A New Empire', body, [
    {
      label: 'Begin',
      primary: true,
      onClick: () => void loadWorld().then((bundle) => {
        const fresh = cfg.world === 'new';
        survey(fresh ? `Charting ${worldName()}…` : 'Surveying the continent…', () => {
          const world = fresh ? buildWorld(cfg.worldSeed, worldName()) : bundle?.world;
          const es = createEmpire({
            seed: world?.seed ?? cfg.seed, world, gameSeed: cfg.seed, race: cfg.race, name: cfg.hero.name, color: HOUSE_COLORS[cfg.race] ?? GREEN, hero: cfg.hero,
            rivals: pickRivals(cfg.race, cfg.rivals),
          });
          saveEmpire(es);
          holdIronman(es);
          opts.start(es);
        });
      }),
    },
    { label: 'Back' },
  ], { width: '760px' });
}

/** Sail on from a conquered world: the hero, the veterans and the strongroom go with them, against harder rivals. */
export function voyageModal(es: EmpireState, start: (next: EmpireState) => void, back: () => void): void {
  const taken = [...listConquests().map((c) => c.world), ...(es.conquered ?? []), es.worldName ?? ''];
  const cfg = { seed: Math.floor(Math.random() * 1e6), rivals: Math.max(2, Math.min(4, es.powers.length - 1)) };
  const name = () => newWorldName(cfg.seed, taken);
  const hero = empireHero(es)?.hero;
  const vets = es.retinue.filter((u) => !u.hero).length;
  const step = (es.hardship ?? 0) + 1;
  const body = h('div', { class: 'col', style: { gap: '12px', lineHeight: '1.5' } });
  const render = () => {
    clear(body);
    body.appendChild(h('div', { class: 'row', style: { gap: '10px', alignItems: 'center' } }, h('b', { class: 'title', style: { fontSize: '22px' } }, name()),
      h('button', { class: 'btn small icon', title: 'Another world', onclick: () => { cfg.seed = Math.floor(Math.random() * 1e6); render(); } }, '↻')));
    body.appendChild(h('div', null, `Beyond the charts lies ${name()}, with a Hollow Earth of its own beneath it and an Aether above, and nations that have never heard of ${es.worldName ?? 'the Continent'}.`));
    body.appendChild(h('ul', { style: { margin: '0', paddingLeft: '18px' } },
      h('li', null, `${hero?.name ?? 'Your hero'} sails with everything they have learned and wear${hero?.mode ? ` (still ${HERO_MODES[heroMode(hero)].name})` : ''}.`),
      h('li', null, vets ? `The veterans of the retinue (${vets}) sail with them, as many as the hero can lead.` : 'A fresh company of soldiers sails with them.'),
      es.vault.length ? h('li', null, `The strongroom's ${es.vault.length === 1 ? 'relic goes' : `${es.vault.length} relics go`} too, and half the treasury (up to 500 gold).`) : h('li', null, 'Half the treasury goes too (up to 500 gold).'),
      h('li', { class: 'warn' }, `The rivals there are ${step > 1 ? 'harder still' : 'harder'}: richer, led by seasoned rulers (level ${1 + 2 * step}), their capitals held more strongly.`)));
    body.appendChild(h('div', { class: 'field' }, h('label', null, 'Rival empires'), h('div', { class: 'seg' }, [2, 3, 4].map((n) => h('button', { class: `btn ${cfg.rivals === n ? 'active' : ''}`, onclick: () => { cfg.rivals = n; render(); } }, String(n))))));
  };
  render();
  openModal('A New World', body, [
    {
      label: 'Set sail',
      primary: true,
      onClick: () => survey(`Charting ${name()}…`, () => {
        const next = nextWorld(es, { seed: cfg.seed, name: name(), rivals: pickRivals(es.powers[es.human].race, cfg.rivals) });
        saveEmpire(next);
        holdIronman(next);
        start(next);
      }),
    },
    { label: 'Not yet', onClick: back },
  ], { width: '560px', closable: false });
}

function heroPortraitEl(hero: HeroData): HTMLElement {
  return heroPortraitBase(hero, 64);
}
