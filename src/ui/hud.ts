/** Strategic HUD: resources, plane tabs, minimap, end turn and notifications. */
import { PLANES, PLANE_IDS, TERRAIN, type PlaneId } from '../core/data/terrain';
import { SPELLS } from '../core/data/spells';
import { playerIncome, TAX_RATES } from '../core/economy';
import { armiesOf, citiesOf, gridOf } from '../core/state';
import type { GameEvent } from '../core/types';
import { TIDE_INTERVAL } from '../core/types';
import { gameDate } from '../core/calendar';
import { greatWorkPct, keystonesHeld } from '../core/greatwork';
import type { Controller } from '../game/controller';
import { h, hex, icon, signed, tip, clear } from './dom';
import { I } from './icons';
import { heroesNeedAttention, itemTip } from './heroes';
import { itemIcon } from './itemArt';
import { campaignDef } from '../core/data/campaigns';
import { rules } from '../core/campaign';

const PLANE_SWATCH: Record<PlaneId, string> = {
  0: 'radial-gradient(circle at 35% 30%, #c8d8a0, #4f7a3a 55%, #2a4a5a)',
  1: 'radial-gradient(circle at 35% 30%, #ff9a6a, #8a2a14 55%, #1a0a08)',
  2: 'radial-gradient(circle at 35% 30%, #b0fff0, #2a8a80 50%, #2a1440)',
};

export class Hud {
  readonly root: HTMLElement;
  private top = h('div', { class: 'topbar panel' });
  private planes = h('div', { class: 'planes panel' });
  private mini = h('div', { class: 'minimap panel' });
  /** Drawn at twice its size on screen, so the chart stays crisp. */
  private miniCanvas = h('canvas', { width: 440, height: 300 });
  private end = h('div', { class: 'endturn' });
  private notes = h('div', { class: 'notes' });
  private corner = h('div', { class: 'corner-tl' });
  private status = h('div', { class: 'ai-status panel', style: { display: 'none' } });
  private work = h('div', { class: 'work-strip', style: { display: 'none' } });
  private bannerHost = h('div');
  private objectives = h('div', { class: 'objectives panel', style: { display: 'none' } });
  onMenu: () => void = () => {};
  onResearch: () => void = () => {};
  onSpellbook: () => void = () => {};
  onDiplomacy: () => void = () => {};
  onHeroes: () => void = () => {};
  onDispatch: () => void = () => {};
  /** Today's paper, while a dispatch waits for an answer. */
  private paperBtn = h('button', { class: 'btn icon paper-btn', title: 'Today’s paper: a dispatch waits for your answer', onclick: () => this.onDispatch() }, icon(I.paper), h('span', { class: 'dot-badge' }));
  private heroBtn = h('button', { class: 'btn icon', title: 'Heroes (H)', onclick: () => this.onHeroes() }, icon(I.star));

  constructor(private c: Controller, host: HTMLElement) {
    this.root = h('div', { class: 'hud' }, this.top, this.work, this.objectives, this.planes, this.mini, this.end, this.notes, this.corner, this.status, this.bannerHost);
    host.appendChild(this.root);
    this.mini.appendChild(this.miniCanvas);
    this.miniCanvas.addEventListener('mousedown', (e) => this.miniClick(e));
    this.miniCanvas.addEventListener('mousemove', (e) => e.buttons & 1 && this.miniClick(e));
    this.corner.append(
      h('button', { class: 'btn icon', title: 'Menu (Esc)', onclick: () => this.onMenu() }, icon(I.menu)),
      h('button', { class: 'btn icon', title: 'Research (R)', onclick: () => this.onResearch() }, icon(I.flask)),
      h('button', { class: 'btn icon', title: 'Grimoire (B)', onclick: () => this.onSpellbook() }, icon(I.book)),
      h('button', { class: 'btn icon', title: 'Foreign Office (P)', onclick: () => this.onDiplomacy() }, icon(I.treaty)),
      this.heroBtn,
      this.paperBtn,
    );
    c.onChange(() => this.render());
    this.render();
  }

  render() {
    // A glowing dot when heroes have points to spend or relics wait in the strongroom.
    this.heroBtn.querySelector('.dot-badge')?.remove();
    if (heroesNeedAttention(this.c)) this.heroBtn.appendChild(h('span', { class: 'dot-badge' }));
    this.paperBtn.style.display = this.c.me?.dispatch ? '' : 'none';
    this.renderObjectives();
    this.renderTop();
    this.renderPlanes();
    this.renderEnd();
    this.renderMinimap();
  }

  /** A campaign chapter's orders, ticked off as they are achieved. */
  private renderObjectives() {
    const cs = this.c.state.campaign;
    clear(this.objectives);
    this.objectives.style.display = cs ? '' : 'none';
    if (!cs) return;
    const ch = campaignDef(cs.campaign)?.chapters.find((x) => x.id === cs.chapter);
    this.objectives.append(h('div', { class: 'obj-title' }, ch?.title ?? cs.title ?? 'Orders'));
    cs.objectives.forEach((o, i) => this.objectives.appendChild(h('div', { class: `obj ${cs.done[i] ? 'done' : ''}` }, h('span', null, cs.done[i] ? '\u2714' : '\u25cb'), h('span', null, o.text))));
    if (cs.deadline) {
      const left = cs.deadline - this.c.state.turn;
      this.objectives.appendChild(h('div', { class: left <= 5 ? 'warn' : 'muted', style: { marginTop: '4px' } }, `${left} season${left === 1 ? '' : 's'} remain`));
    }
  }

  private renderTop() {
    const c = this.c;
    const p = c.me;
    if (!p) return;
    const inc = playerIncome(c.state, p);
    const netGold = inc.gold - inc.upkeepGold;
    const netMana = inc.mana - inc.upkeepMana;
    clear(this.top);
    const gold = h('div', { class: 'res' }, icon(I.gold, 'ic gold'), h('b', null, Math.floor(p.gold)), h('span', { class: `delta ${netGold >= 0 ? 'good' : 'bad'}` }, signed(netGold)));
    tip(gold, () => `<div class="tt-title">Gold</div>Income <b>${inc.gold.toFixed(1)}</b><br>Upkeep <b>−${inc.upkeepGold.toFixed(0)}</b><br>Tax rate: <b>${TAX_RATES[p.taxRate].name}</b> (click to change)`);
    gold.style.cursor = 'pointer';
    gold.addEventListener('click', () => c.setTax((p.taxRate + 1) % 4));
    const mana = h('div', { class: 'res' }, icon(I.mana, 'ic mana'), h('b', null, Math.floor(p.mana)), h('span', { class: `delta ${netMana >= 0 ? 'good' : 'bad'}` }, signed(netMana)));
    tip(mana, () => `<div class="tt-title">Aether</div>The raw stuff of the Rending, spent on rituals.<br>Income <b>${inc.mana.toFixed(1)}</b><br>Summoned upkeep <b>−${inc.upkeepMana.toFixed(0)}</b>`);
    const castingEl = h('div', { class: 'res' }, icon(I.cast, 'ic mana'), h('b', null, `${Math.floor(p.castingLeft)}`), h('span', { class: 'delta muted' }, `/${p.castingSkill}`));
    tip(castingEl, '<div class="tt-title">Casting skill</div>The most aether your Luminary can channel into rituals this turn. Grows with Occult Observatories and time.');
    const r = p.researching ? SPELLS[p.researching] : null;
    const pct = r ? Math.min(100, (p.research / r.research) * 100) : 0;
    const research = h(
      'div',
      { class: 'res', style: { cursor: 'pointer' }, onclick: () => this.onResearch() },
      icon(I.lore, 'ic lore'),
      h('div', { class: 'research' }, h('span', null, r ? r.name : h('span', { class: 'warn' }, 'Choose research'), h('span', { class: 'muted' }, `  +${inc.lore.toFixed(0)}`)), h('div', { class: 'bar' }, h('i', { style: { width: `${pct}%` } }))),
    );
    tip(research, () => (r ? `<div class="tt-title">${r.name}</div>${r.desc}<br><br>${Math.floor(p.research)} / ${r.research} lore` : 'No research selected — lore is banked.'));
    const turnsToTide = c.state.nextTide - c.state.turn;
    const turn = h('div', { class: 'res' }, icon(I.turn), h('b', null, gameDate(c.state, c.state.turn)));
    tip(turn, `<div class="tt-title">${gameDate(c.state, c.state.turn)}</div>Turn ${c.state.turn}. Each turn is one season.`);
    const tide = h('div', { class: 'res' }, icon(I.seam, 'ic mana'), h('span', { class: turnsToTide <= 2 ? 'warn' : 'muted' }, `Conjunction in ${turnsToTide}`));
    tip(tide, `<div class="tt-title">Aetheric Conjunction</div>Every ${TIDE_INTERVAL} seasons the heavens align: wandering Rifts close and new ones tear open elsewhere. Closing Rifts burn red.`);
    const rl = rules(c.state);
    // A chapter without the Arcana or the other worlds leaves them off the bar.
    if (rl.spells) this.top.append(gold, h('div', { class: 'sep' }), mana, castingEl, h('div', { class: 'sep' }), research, h('div', { class: 'sep' }), turn);
    else this.top.append(gold, h('div', { class: 'sep' }), turn);
    if (rl.otherWorlds) this.top.append(tide);
    // Anyone performing the Great Work is shown to everyone.
    const workers = c.state.players.filter((pl) => pl.alive && pl.greatWork >= 0);
    clear(this.work);
    this.work.style.display = workers.length ? '' : 'none';
    for (const w of workers) {
      const pct = greatWorkPct(c.state, w);
      const chip = h('div', { class: 'work-chip' }, h('span', { class: 'dot', style: { background: hex(w.color) } }), h('span', null, w.id === c.human ? 'Your Great Work' : `${w.name}\u2019s Great Work`), h('div', { class: 'bar' }, h('i', { style: { width: `${pct}%` } })), h('b', null, `${Math.floor(pct)}%`));
      tip(chip, `<div class="tt-title">The Great Work</div>${w.name} holds ${keystonesHeld(c.state, w.id)} Keystone(s). Each turn the ritual drinks their casting skill. Seize their Keystones or unbind their Luminary to halt it.`);
      this.work.appendChild(chip);
    }
  }

  private renderPlanes() {
    const c = this.c;
    clear(this.planes);
    // A chapter without Rifts is fought in one world only.
    const onlyHome = !rules(c.state).otherWorlds;
    const homePlane = c.me.capitalId != null ? c.state.cities[c.me.capitalId]?.plane : c.view.current;
    for (const pl of PLANE_IDS) {
      if (onlyHome && pl !== homePlane) continue;
      const def = PLANES[pl];
      const armies = armiesOf(c.state, c.human).filter((a) => a.plane === pl).length;
      const cities = citiesOf(c.state, c.human).filter((x) => x.plane === pl).length;
      const btn = h(
        'button',
        { class: `plane-tab ${c.view.current === pl ? 'active' : ''}`, onclick: () => c.switchPlane(pl) },
        h('span', { class: 'swatch', style: { background: PLANE_SWATCH[pl] } }),
        h('span', { class: 'col', style: { gap: '1px' } }, h('span', { class: 'nm' }, def.name.replace('The ', '')), h('span', { class: 'sub' }, armies || cities ? `${cities} cit${cities === 1 ? 'y' : 'ies'} · ${armies} arm${armies === 1 ? 'y' : 'ies'}` : def.epithet)),
        h('span', { class: 'key' }, String(pl + 1)),
      );
      tip(btn, `<div class="tt-title">${def.name}</div>${def.description}`);
      this.planes.appendChild(btn);
    }
  }

  private renderEnd() {
    const c = this.c;
    clear(this.end);
    const idle = c.idleArmies();
    if (c.myTurn && idle > 0) {
      this.end.appendChild(h('button', { class: 'btn hint panel', onclick: () => c.nextArmy() }, icon(I.next), `${idle} arm${idle > 1 ? 'ies' : 'y'} awaiting orders (Tab)`));
    }
    const btn = h(
      'button',
      { class: `turn-btn ${c.myTurn ? '' : 'waiting'}`, onclick: () => void c.endTurn(), title: 'End turn (Enter)' },
      h('span', { class: 't1' }, c.myTurn ? 'End Turn' : 'Waiting'),
      h('span', { class: 't2' }, gameDate(c.state, c.state.turn)),
    );
    this.end.appendChild(btn);
  }

  private renderMinimap() {
    const c = this.c;
    const s = c.state;
    const cv = this.miniCanvas;
    const ctx = cv.getContext('2d')!;
    const grid = gridOf(s);
    const plane = c.view.current;
    const p = c.me;
    const W = cv.width;
    const H = cv.height;
    const sx = W / (s.width + 0.5);
    const sy = H / s.height;
    const u = W / 220;
    // Terra incognita: an old chart's dark, hatched paper, tinted by the world.
    ctx.fillStyle = chartPaper(ctx, plane);
    ctx.fillRect(0, 0, W, H);
    const terr = s.planes[plane].terrain;
    for (let t = 0; t < grid.size; t++) {
      const exp = c.view.revealMap || p.explored[plane][t];
      if (!exp) continue;
      const col = grid.col(t);
      const row = grid.row(t);
      const vis = c.view.revealMap || p.visible[plane][t];
      const base = TERRAIN[terr[t]].color;
      // The map's palette is dark and muddy; lift it a little so the land reads at this size,
      // and tint it with the world's own light (the red of the Hollow Earth, the Aether's teal).
      const k = (vis ? 1.3 : 0.8) * (TERRAIN[terr[t]].water ? 0.9 : 1);
      const [tr, tg, tb] = MINI_TINT[plane];
      const r = Math.min(255, ((base >> 16) & 255) * k * tr + 4);
      const g = Math.min(255, ((base >> 8) & 255) * k * tg + 3);
      const b = Math.min(255, (base & 255) * k * tb + 3);
      ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
      ctx.fillRect((col + (row & 1) * 0.5) * sx, row * sy, sx + 0.6, sy + 0.6);
    }
    const at = (tile: number) => {
      const col = grid.col(tile), row = grid.row(tile);
      return [(col + (row & 1) * 0.5) * sx + sx / 2, row * sy + sy / 2] as const;
    };
    ctx.lineWidth = u;
    for (const seam of s.seams) {
      if (!seam.planes.includes(plane) || !(c.view.revealMap || p.explored[plane][seam.tile])) continue;
      const [x, y] = at(seam.tile);
      ctx.strokeStyle = seam.closing ? '#ff7ab0' : '#c89aff';
      ctx.beginPath();
      ctx.arc(x, y, 3.2 * u, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (const city of Object.values(s.cities)) {
      if (city.plane !== plane || !(c.view.revealMap || p.explored[plane][city.tile])) continue;
      const [x, y] = at(city.tile);
      const r = 3.4 * u;
      // A diamond for a town, ringed in black.
      ctx.beginPath();
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r, y);
      ctx.lineTo(x, y + r);
      ctx.lineTo(x - r, y);
      ctx.closePath();
      ctx.fillStyle = city.owner === -1 ? '#b0aa9c' : hex(s.players[city.owner].color);
      ctx.fill();
      ctx.strokeStyle = 'rgba(10,8,6,0.9)';
      ctx.stroke();
    }
    for (const a of Object.values(s.armies)) {
      if (a.plane !== plane) continue;
      if (a.owner !== c.human && !(c.view.revealMap || p.visible[plane][a.tile])) continue;
      if (a.guard && a.owner === -1) continue;
      const [x, y] = at(a.tile);
      ctx.fillStyle = a.owner === -1 ? '#ccc' : hex(s.players[a.owner].color);
      ctx.strokeStyle = 'rgba(10,8,6,0.85)';
      ctx.beginPath();
      ctx.arc(x, y, 2.2 * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    // A worn edge, as if the chart had been handled.
    const edge = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.62);
    edge.addColorStop(0, 'rgba(0,0,0,0)');
    edge.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, W, H);
    // camera rectangle
    const tgt = c.engine.rig.target;
    const cx = (tgt.x / grid.worldWidth()) * W;
    const cz = (tgt.z / grid.worldHeight()) * H;
    const vw = (c.engine.rig.distance / grid.worldWidth()) * W * 1.3;
    const vh = (c.engine.rig.distance / grid.worldHeight()) * H * 0.75;
    ctx.strokeStyle = 'rgba(246,220,156,.85)';
    ctx.lineWidth = 1.5 * u;
    ctx.strokeRect(cx - vw / 2, cz - vh * 0.9, vw, vh);
  }

  private miniClick(e: MouseEvent) {
    const r = this.miniCanvas.getBoundingClientRect();
    const grid = gridOf(this.c.state);
    const x = ((e.clientX - r.left) / r.width) * grid.worldWidth();
    const z = ((e.clientY - r.top) / r.height) * grid.worldHeight();
    this.c.engine.rig.panTo(x, z + 2);
  }

  tickMinimap() {
    this.renderMinimap();
  }

  notify(ev: GameEvent) {
    if (!ev.text) return;
    const cls = ['city-lost', 'unbound', 'eliminated', 'revolt', 'desertion'].includes(ev.kind)
      ? 'bad'
      : ['city-captured', 'city-founded', 'victory', 'site', 'hero'].includes(ev.kind)
        ? 'good'
        : ['research', 'spell', 'tide', 'tide-warning', 'reformed'].includes(ev.kind)
          ? 'magic'
          : '';
    const n = ev.item
      ? h('div', { class: `note panel ${cls} with-item` }, itemIcon(ev.item, 44), h('div', null, h('div', { class: 'when' }, gameDate(this.c.state, ev.turn)), ev.text))
      : h('div', { class: `note panel ${cls}` }, h('div', { class: 'when' }, gameDate(this.c.state, ev.turn)), ev.text);
    if (ev.item) tip(n, itemTip(ev.item));
    n.addEventListener('click', () => {
      if (ev.kind === 'dispatch' && this.c.me.dispatch) this.onDispatch();
      else if (ev.plane != null && ev.tile != null) {
        this.c.focus(ev.plane, ev.tile);
        if (ev.plane !== this.c.view.current) this.c.switchPlane(ev.plane);
      }
      n.remove();
    });
    this.notes.prepend(n);
    while (this.notes.children.length > 6) this.notes.lastChild?.remove();
    setTimeout(() => n.remove(), 9000);
  }

  banner(text: string) {
    if (!text) return;
    const b = h('div', { class: 'banner-msg' }, text);
    this.bannerHost.appendChild(b);
    setTimeout(() => b.remove(), 2300);
  }

  aiStatus(text: string | null) {
    this.status.style.display = text ? '' : 'none';
    this.status.textContent = text ?? '';
  }

  destroy() {
    this.root.remove();
  }
}

const MINI_TINT: Record<PlaneId, [number, number, number]> = { 0: [1, 1, 0.96], 1: [1.12, 0.78, 0.7], 2: [0.82, 0.98, 1.02] };

const papers = new Map<number, CanvasPattern | string>();
/** Dark chart paper with faint hatching, in each world's own tint, for unexplored country. */
function chartPaper(ctx: CanvasRenderingContext2D, plane: PlaneId): CanvasPattern | string {
  const have = papers.get(plane);
  if (have) return have;
  const tile = document.createElement('canvas');
  tile.width = tile.height = 48;
  const g = tile.getContext('2d')!;
  g.fillStyle = ['#1b1812', '#1c100c', '#0e1618'][plane];
  g.fillRect(0, 0, 48, 48);
  // Blotches of age.
  for (let i = 0; i < 26; i++) {
    const x = (i * 37) % 48, y = (i * 23 + (i >> 2) * 11) % 48;
    g.fillStyle = `rgba(${['120,100,70', '120,60,40', '60,100,110'][plane]},${0.03 + (i % 5) * 0.008})`;
    g.beginPath();
    g.arc(x, y, 3 + (i % 7), 0, Math.PI * 2);
    g.fill();
  }
  // Cartographer's hatching.
  g.strokeStyle = ['rgba(170,150,110,0.09)', 'rgba(170,100,70,0.09)', 'rgba(110,160,170,0.09)'][plane];
  g.lineWidth = 1;
  for (let k = -48; k < 96; k += 6) {
    g.beginPath();
    g.moveTo(k, 0);
    g.lineTo(k + 48, 48);
    g.stroke();
  }
  const pat = ctx.createPattern(tile, 'repeat') ?? '#07060a';
  papers.set(plane, pat);
  return pat;
}
