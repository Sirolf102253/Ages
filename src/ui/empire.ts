/**
 * The Empire screen: a painted map of provinces, your hero's retinue, the
 * province in hand (buildings, recruits, garrison, exchange) and the march
 * of the seasons. Battles are fought on the ordinary tactical battlefield.
 */
import * as THREE from 'three';
import {
  PROV_BUILDINGS, RESOURCES, RETINUE_MAX, NEUTRAL_POWER, MAP_H, MAP_W, aiSeason, build, buildCost, buildProblem, buy, detach, dismissGarrison,
  forceStrength, incomeOf, invasionTargets, itemPrice, march, marchTargets, note, provinceDefence, provinceIncome, provincesOf, recruit,
  recruitOptions, retinueMaxHp, seasonName, sell, settleDefense, settleInvasion, startSeason, type EmpireState, type ProvBuilding, type Province,
} from '../core/empire';
import { battleResults, stageBattle, type Fighter } from '../core/empireBattle';
import { autoResolve } from '../core/combat/battleAI';
import { TERRAIN } from '../core/data/terrain';
import { RARITY, itemDef } from '../core/data/items';
import { unitDef } from '../core/data/units';
import type { Engine } from '../render/engine';
import { portrait } from '../render/portraits';
import { BattleController } from '../game/battleController';
import { audio } from '../audio/audio';
import { clear, h, hex, icon, tip } from './dom';
import { I } from './icons';
import { openModal, confirmModal } from './modals';
import { hallModal, heroCreator, heroPortrait as heroPortraitBase, heroSummary, itemTip, portraitUrl } from './heroes';
import { RACES, RACE_IDS, type RaceId } from '../core/data/races';
import { PLAYER_COLORS } from '../core/mapgen';
import { defaultHero } from '../core/heroGen';
import type { HeroData } from '../core/heroes';
import { createEmpire } from '../core/empire';
import { traitList } from './menu';
import { heroSheet } from './heroes';
import type { Controller } from '../game/controller';
import type { GameState } from '../core/types';

const SAVE_KEY = 'ages.empire';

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
    return v ? (JSON.parse(v) as EmpireState) : null;
  } catch {
    return null;
  }
}

export function clearEmpire(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    /* ignore */
  }
}

const SVGNS = 'http://www.w3.org/2000/svg';
function s<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

function mix(a: number, b: number, t: number): string {
  const c = new THREE.Color(a).lerp(new THREE.Color(b), t);
  return `#${c.getHexString()}`;
}

export class EmpireScreen {
  readonly root = h('div', { class: 'empire' });
  private mapBox = h('div', { class: 'emp-map' });
  private side = h('div', { class: 'emp-side panel' });
  private top = h('div', { class: 'emp-top panel' });
  private bottom = h('div', { class: 'emp-bottom panel' });
  private logEl = h('div', { class: 'emp-log panel' });
  private svg = s('svg', { viewBox: `-20 -20 ${MAP_W + 40} ${MAP_H + 40}`, preserveAspectRatio: 'xMidYMid meet' });
  private selected: number;
  private battles: BattleController;
  private busy = false;
  private scene = new THREE.Scene();

  constructor(private engine: Engine, host: HTMLElement, labels: HTMLElement, private es: EmpireState, private onExit: () => void) {
    this.selected = es.at;
    this.scene.background = new THREE.Color(0x07060a);
    this.engine.setScene(this.scene);
    this.battles = new BattleController(engine, host, labels, () => {
      this.engine.setScene(this.scene);
      this.root.style.display = '';
      this.render();
    });
    this.mapBox.appendChild(this.svg);
    this.root.append(this.mapBox, this.top, this.side, this.bottom, this.logEl);
    host.appendChild(this.root);
    audio.setMusic('world0');
    this.render();
    if (es.threat) setTimeout(() => this.defend(), 300);
  }

  dispose() {
    this.root.remove();
  }

  // ───────────────────────── rendering ─────────────────────────

  private render() {
    this.renderMap();
    this.renderTop();
    this.renderSide();
    this.renderBottom();
    this.renderLog();
  }

  private renderMap() {
    const es = this.es;
    clear(this.svg as unknown as HTMLElement);
    const defs = s('defs');
    defs.innerHTML = `
      <radialGradient id="parch" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#3a3024"/><stop offset="1" stop-color="#15110c"/></radialGradient>
      <pattern id="waves" width="24" height="12" patternUnits="userSpaceOnUse"><path d="M0 6 Q6 2 12 6 T24 6" fill="none" stroke="#2a3a3c" stroke-width="0.8" opacity="0.6"/></pattern>
      <filter id="rough"><feTurbulence baseFrequency="0.04" numOctaves="2" seed="3"/><feDisplacementMap in="SourceGraphic" scale="3"/></filter>`;
    this.svg.appendChild(defs);
    this.svg.appendChild(s('rect', { x: -40, y: -40, width: MAP_W + 80, height: MAP_H + 80, fill: '#101a1c' }));
    this.svg.appendChild(s('rect', { x: -40, y: -40, width: MAP_W + 80, height: MAP_H + 80, fill: 'url(#waves)' }));
    const inv = new Set(invasionTargets(es));
    const mar = new Set(marchTargets(es));
    const land = s('g', { filter: 'url(#rough)' });
    for (const p of es.provinces) {
      const terr = TERRAIN[p.terrain];
      const ownerCol = p.owner >= 0 ? es.powers[p.owner].color : null;
      const fill = ownerCol != null ? mix(terr.color, ownerCol, 0.55) : mix(terr.color, 0x2a241c, 0.25);
      const poly = s('polygon', { points: p.poly.map((pt) => pt.join(',')).join(' '), fill, stroke: '#1a130c', 'stroke-width': 1.6, class: `prov ${p.id === this.selected ? 'sel' : ''} ${inv.has(p.id) ? 'inv' : ''} ${mar.has(p.id) ? 'mar' : ''}` });
      poly.addEventListener('click', () => {
        this.selected = p.id;
        audio.click();
        this.render();
      });
      poly.addEventListener('dblclick', () => {
        if (inv.has(p.id)) void this.invade(p.id);
        else if (mar.has(p.id)) this.march(p.id);
      });
      const tipText = () => this.provinceTip(p);
      poly.addEventListener('mouseenter', (e) => this.showTip(e as MouseEvent, tipText()));
      poly.addEventListener('mousemove', (e) => this.moveTip(e as MouseEvent));
      poly.addEventListener('mouseleave', () => this.hideTip());
      land.appendChild(poly);
    }
    this.svg.appendChild(land);
    // Markers and names (not displaced).
    const marks = s('g', { 'pointer-events': 'none' });
    for (const p of es.provinces) {
      const label = s('text', { x: p.x, y: p.y + 22, 'text-anchor': 'middle', class: 'prov-name' });
      label.textContent = p.name;
      marks.appendChild(label);
      if (p.capital) {
        const star = s('path', { d: `M${p.x} ${p.y - 9} l2.6 5.4 5.9 .8 -4.3 4.1 1 5.9 -5.2 -2.8 -5.2 2.8 1 -5.9 -4.3 -4.1 5.9 -.8z`, fill: '#e8c25a', stroke: '#2a1a08', 'stroke-width': 1 });
        marks.appendChild(star);
      } else if (p.buildings.includes('bastion') || p.buildings.includes('fort')) {
        marks.appendChild(s('rect', { x: p.x - 5, y: p.y - 5, width: 10, height: 10, fill: p.buildings.includes('bastion') ? '#a8a090' : '#6a5a40', stroke: '#1a130c', 'stroke-width': 1.2 }));
      } else {
        marks.appendChild(s('circle', { cx: p.x, cy: p.y, r: 3, fill: p.owner === NEUTRAL_POWER ? '#7a6a58' : '#d8c8a8', stroke: '#1a130c' }));
      }
      if (p.resource) {
        const r = s('text', { x: p.x + 12, y: p.y + 4, class: 'prov-res' });
        r.textContent = RESOURCES[p.resource].name[0];
        marks.appendChild(r);
      }
      if (p.owner === NEUTRAL_POWER) {
        const lv = s('text', { x: p.x - 13, y: p.y + 4, class: 'prov-lvl' });
        lv.textContent = '†'.repeat(p.level);
        marks.appendChild(lv);
      }
    }
    // The hero's banner.
    const here = es.provinces[es.at];
    const hero = es.retinue.find((u) => u.hero)?.hero;
    const g = s('g', { transform: `translate(${here.x - 15},${here.y - 52})` });
    g.appendChild(s('rect', { x: -2, y: -2, width: 34, height: 42, rx: 3, fill: hex(es.powers[es.human].color), stroke: '#e8c25a', 'stroke-width': 1.5 }));
    if (hero?.portrait) {
      const img = s('image', { href: portraitUrl(hero.portrait), x: 0, y: 0, width: 30, height: 38, preserveAspectRatio: 'xMidYMid slice' });
      g.appendChild(img);
    }
    g.appendChild(s('path', { d: 'M15 40 L15 52', stroke: '#e8c25a', 'stroke-width': 2 }));
    marks.appendChild(g);
    this.svg.appendChild(marks);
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
    return `<div class="tt-title">${p.name}${p.capital ? ' ★' : ''}</div>${owner} · ${TERRAIN[p.terrain].name}<br>+${inc.gold} gold${inc.aether ? `, +${inc.aether} aether` : ''} a season${p.resource ? `<br>${RESOURCES[p.resource].name}: ${RESOURCES[p.resource].desc}` : ''}<br>Garrison: ${p.garrison.length ? p.garrison.length + ' units' : 'none'} · strength ${Math.round(provinceDefence(p))}${p.buildings.length ? `<br>${p.buildings.map((b) => PROV_BUILDINGS[b].name).join(', ')}` : ''}`;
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
      h('div', { class: 'emp-powers' }, es.powers.filter((p) => p.id !== es.human).map((p) => {
        const el = h('span', { class: `emp-power ${p.alive ? '' : 'dead'}` }, h('i', { style: { background: hex(p.color) } }), `${p.name}: ${provincesOf(es, p.id).length}`);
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
      h('div', { class: 'muted' }, `${owner ? owner.name : 'Independent'} · ${TERRAIN[p.terrain].name}${p.owner === NEUTRAL_POWER ? ` · ${'†'.repeat(p.level)} danger` : ''}`),
    );
    const inc = provinceIncome(p);
    this.side.appendChild(h('div', null, `+${inc.gold} gold${inc.aether ? `, +${inc.aether} aether` : ''} a season`));
    if (p.resource) this.side.appendChild(h('div', { class: 'muted', style: { fontSize: '12px' } }, `${RESOURCES[p.resource].name}: ${RESOURCES[p.resource].desc}`));
    // Actions.
    const inv = invasionTargets(es).includes(p.id);
    const mar = marchTargets(es).includes(p.id);
    if (inv) {
      const odds = forceStrength(es.retinue) / Math.max(1, provinceDefence(p));
      this.side.appendChild(h('button', { class: 'btn primary', onclick: () => void this.invade(p.id) }, icon(I.sword), `Invade ${p.name}`));
      this.side.appendChild(h('div', { class: odds > 1.3 ? 'good' : odds > 0.9 ? 'warn' : 'bad', style: { fontSize: '12px' } }, `Your retinue ${Math.round(forceStrength(es.retinue))} against ${Math.round(provinceDefence(p))}${p.buildings.includes('fort') || p.buildings.includes('bastion') || p.capital ? ', behind walls' : ''}.`));
    } else if (mar) {
      this.side.appendChild(h('button', { class: 'btn', onclick: () => this.march(p.id) }, icon(I.next), `March to ${p.name}`));
    } else if (!here && !own && !es.acted) {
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
        h('div', { class: 'col', style: { flex: '1' } }, h('span', null, o.def.name), h('span', { class: 'muted', style: { fontSize: '11px' } }, o.problem ?? `${o.cost} gold · tier ${o.def.tier}`)),
        h('button', { class: 'btn small', disabled: !!o.problem || es.retinue.length >= RETINUE_MAX, onclick: () => { const r = recruit(es, o.def.id); if (!r.ok) this.flash(r.reason); this.save(); this.render(); } }, 'Retinue'),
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
          sl.appendChild(h('div', { class: 'vault-item', onclick: () => { sell(es, id); this.save(); this.render(); } }, h('span', { style: { color: RARITY[d.rarity].color } }, d.name), h('span', { class: 'muted', style: { marginLeft: 'auto' } }, `sell ${Math.round(itemPrice(id) * 0.375)}`)));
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
      h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('span', { class: 'title' }, `The Retinue · ${hereP.name}`), h('span', { class: 'muted' }, `${es.retinue.length}/${RETINUE_MAX}`)),
      row,
    );
    const end = h('button', { class: `turn-btn ${this.busy ? 'waiting' : ''}`, onclick: () => void this.endSeason() }, h('span', { class: 't1' }, this.busy ? 'Waiting' : 'End Season'), h('span', { class: 't2' }, seasonName(es.turn)));
    this.bottom.appendChild(h('div', { class: 'emp-end endturn' }, end));
  }

  private renderLog() {
    clear(this.logEl);
    for (const l of this.es.log.slice(-7)) this.logEl.appendChild(h('div', null, h('span', { class: 'muted' }, `${seasonName(l.turn)}: `), l.text));
  }

  private flash(text: string) {
    const n = h('div', { class: 'emp-flash panel' }, text);
    this.root.appendChild(n);
    setTimeout(() => n.remove(), 2200);
  }

  private save() {
    saveEmpire(this.es);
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

  private async askFight(title: string, text: string): Promise<'fight' | 'auto' | null> {
    return new Promise((resolve) => {
      let picked: 'fight' | 'auto' | null = null;
      openModal(title, h('div', null, text), [
        { label: '⚔ Fight', primary: true, onClick: () => { picked = 'fight'; } },
        { label: 'Auto-resolve', onClick: () => { picked = 'auto'; } },
        { label: 'Not yet' },
      ], { width: '480px', onClose: () => resolve(picked) });
    });
  }

  private async invade(provId: number) {
    const es = this.es;
    const p = es.provinces[provId];
    if (this.busy || !invasionTargets(es).includes(provId)) return;
    const how = await this.askFight(`Invade ${p.name}`, `${p.garrison.length ? `${p.garrison.length} defenders hold ${p.name}` : `${p.name} is undefended`}${p.buildings.includes('fort') || p.buildings.includes('bastion') || p.capital ? ', behind walls' : ''}.`);
    if (!how) return;
    this.busy = true;
    const st = stageBattle(es, p, es.human, this.retinueFighters(), p.owner, p.garrison.map((g) => ({ def: g.def, hp: g.hp })));
    let outcome;
    if (how === 'fight' && p.garrison.length) {
      this.root.style.display = 'none';
      outcome = await this.battles.run(st.state, st.e, [es.human]);
    } else outcome = p.garrison.length ? autoResolve(st.state, st.e) : { attackerWon: true, hp: {}, xp: {}, rounds: 0, mana: {} };
    const r = battleResults(st, outcome.hp, outcome.xp);
    es.powers[es.human].aether = Math.max(0, es.powers[es.human].aether - (outcome.mana?.[es.human] ?? 0));
    settleInvasion(es, provId, outcome.attackerWon, new Map(es.retinue.map((u, i) => [u.id, r.attHp[i]])), new Map(es.retinue.map((u, i) => [u.id, r.attXp[i]])), r.defHp);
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
    const how = (await this.askFight(`${attacker.name} attacks!`, `${t.units.length} troops of ${attacker.name} fall on ${p.name}, where your hero stands. Your retinue and the garrison defend it together.`)) ?? 'auto';
    // Defenders: the retinue, then the garrison, up to eight.
    const room = Math.max(0, RETINUE_MAX - es.retinue.length);
    const gar = p.garrison.slice(0, room);
    const st = stageBattle(es, p, t.power, t.units.map((u) => ({ def: u.def, hp: u.hp })), es.human, [...this.retinueFighters(), ...gar.map((g) => ({ def: g.def, hp: g.hp }))]);
    let outcome;
    if (how === 'fight') {
      this.root.style.display = 'none';
      outcome = await this.battles.run(st.state, st.e, [es.human]);
    } else outcome = autoResolve(st.state, st.e);
    const r = battleResults(st, outcome.hp, outcome.xp);
    const retHp = new Map(es.retinue.map((u, i) => [u.id, r.defHp[i]]));
    const garHp = p.garrison.map((g, i) => (i < gar.length ? r.defHp[es.retinue.length + i] : g.hp));
    settleDefense(es, !outcome.attackerWon, retHp, new Map(), garHp, r.attHp);
    audio.stinger(!outcome.attackerWon);
    this.selected = es.at;
    this.save();
    this.render();
    this.checkEnd();
  }

  private async endSeason() {
    const es = this.es;
    if (this.busy || es.winner != null) return;
    if (es.threat) return void this.defend();
    this.busy = true;
    this.render();
    audio.bell(45, 0.55);
    for (const pw of es.powers) {
      if (!pw.isAI || !pw.alive) continue;
      const threat = aiSeason(es, pw.id, (att, prov) => {
        const st = stageBattle(es, prov, pw.id, att, prov.owner, prov.garrison.map((g) => ({ def: g.def, hp: g.hp })));
        const o = autoResolve(st.state, st.e);
        const r = battleResults(st, o.hp, o.xp);
        return { won: o.attackerWon, attHp: r.attHp, defHp: r.defHp };
      });
      if (threat && !es.threat) es.threat = threat;
      await new Promise((r) => setTimeout(r, 0));
    }
    es.turn++;
    startSeason(es);
    note(es, `${seasonName(es.turn)} begins.`);
    this.busy = false;
    this.save();
    this.render();
    if (es.threat) await this.defend();
    this.checkEnd();
  }

  private checkEnd() {
    const es = this.es;
    if (es.winner == null) return;
    const won = es.winner === es.human;
    openModal(won ? 'The Continent Is Yours' : 'Your Empire Has Fallen', h('div', null, won ? 'Every rival empire lies broken. Your hero returns to the Hall of Heroes in glory.' : 'Your provinces are lost. Your hero returns to the Hall of Heroes, wiser.'), [
      { label: 'Main menu', primary: true, onClick: () => { clearEmpire(); this.onExit(); } },
    ], { width: '480px', closable: false });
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
      h('button', { class: 'btn', onclick: async () => { if (await confirmModal('Abandon this empire?', 'The continent will be forgotten. Your hero keeps what they gained.', 'Abandon')) { clearEmpire(); document.querySelectorAll('.modal-back').forEach((m) => m.remove()); this.onExit(); } } }, 'Abandon this empire'),
      h('button', { class: 'btn', onclick: () => { document.querySelectorAll('.modal-back').forEach((m) => m.remove()); this.onExit(); } }, 'Exit to main menu'),
    ), [{ label: 'Resume', primary: true }], { width: '380px' });
  }

}

// ───────────────────────── setup ─────────────────────────

export interface EmpireSetupOptions {
  start: (es: EmpireState) => void;
}

/** Choose a faction, a hero and rivals, and draw a new continent. */
export function empireSetup(opts: EmpireSetupOptions): void {
  const cfg = { race: 'albion' as RaceId, rivals: 3, seed: Math.floor(Math.random() * 1e6), hero: defaultHero('Lady Evelyn Ashgrove', 'albion') as HeroData };
  const body = h('div', { class: 'col', style: { gap: '12px' } });
  const render = () => {
    clear(body);
    body.appendChild(h('div', { class: 'muted', style: { lineHeight: '1.5' } }, 'A continent of provinces to conquer, one battle at a time. Your hero leads a retinue of up to eight; provinces pay every season; forts, barracks, war colleges, mines and exchanges are yours to build. Rival empires expand and strike back.'));
    body.appendChild(h('div', { class: 'field' }, h('label', null, 'Your hero'), h('div', { class: 'hero-pick' }, heroPortraitEl(cfg.hero), h('div', { class: 'col', style: { flex: '1', gap: '4px' } }, h('b', null, cfg.hero.name), h('span', { class: 'muted', style: { fontSize: '12px' } }, heroSummary(cfg.hero))),
      h('button', { class: 'btn small', onclick: () => heroCreator({ race: cfg.race, onDone: (hr) => { cfg.hero = hr; render(); } }) }, 'Design\u2026'),
      h('button', { class: 'btn small', onclick: () => hallModal({ race: cfg.race, pick: (r) => { cfg.hero = structuredClone(r.hero); render(); } }) }, 'From the Hall\u2026'))));
    const cards = h('div', { class: 'racecards' });
    for (const r of RACE_IDS) cards.appendChild(h('div', { class: `racecard ${cfg.race === r ? 'sel' : ''}`, onclick: () => { cfg.race = r; if (!cfg.hero.recordId) cfg.hero = defaultHero(cfg.hero.name, r); render(); } }, h('img', { src: portrait('ascendant', PLAYER_COLORS[0], r) }), h('div', null, RACES[r].short)));
    body.appendChild(h('div', { class: 'field' }, h('label', null, 'Empire'), cards));
    body.appendChild(h('div', { class: 'muted', style: { fontSize: '12px' } }, RACES[cfg.race].description));
    body.appendChild(traitList(cfg.race));
    body.appendChild(h('div', { class: 'field' }, h('label', null, 'Rival empires'), h('div', { class: 'seg' }, [2, 3, 4].map((n) => h('button', { class: `btn ${cfg.rivals === n ? 'active' : ''}`, onclick: () => { cfg.rivals = n; render(); } }, String(n))))));
  };
  render();
  openModal('A New Empire', body, [
    {
      label: 'Draw the map',
      primary: true,
      onClick: () => {
        const others = RACE_IDS.filter((r) => r !== cfg.race).sort(() => Math.random() - 0.5).slice(0, cfg.rivals);
        const names = ['Margrave von Ketteler', 'Grand Duchess Irina', 'Neferkara', 'The Hierophant', 'The Vril-Ya'];
        const es = createEmpire({
          seed: cfg.seed, race: cfg.race, name: cfg.hero.name, color: PLAYER_COLORS[0], hero: cfg.hero,
          rivals: others.map((r, i) => ({ race: r, name: names[i], color: PLAYER_COLORS[i + 1] })),
        });
        saveEmpire(es);
        opts.start(es);
      },
    },
    { label: 'Back' },
  ], { width: '760px' });
}

function heroPortraitEl(hero: HeroData): HTMLElement {
  return heroPortraitBase(hero, 64);
}
