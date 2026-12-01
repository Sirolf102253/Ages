/** Context panels: selected army, selected city, inspected tile. */
import { BUILDINGS, CITY_TIERS, buildingName, cityTier } from '../core/data/buildings';
import { RACES } from '../core/data/races';
import { PLANES, TERRAIN } from '../core/data/terrain';
import { ABILITY_INFO, canCarry, cargoCount, transportCapacity, unitDef, unitPower } from '../core/data/units';
import { availableBuildings, cityUnitOptions, itemCost, itemName } from '../core/cities';
import { cityYields, rushCost, turnsToBuild } from '../core/economy';
import { armyPower } from '../core/ai/strategic';
import { isFleet } from '../core/movement';
import { estimateOdds } from '../core/combat/battleAI';
import { cityWallLevel, isBesieged, STARVE_AFTER, wallsStanding } from '../core/siege';
import { LEVEL_NAMES, armyAt, armyMoves, atPeace, cityAt, ownerName, seamAt, seamOtherPlane, siteAt, unitLevel, unitMaxHp, unitMaxMoves, unitName } from '../core/state';
import { heroSheet, portraitUrl } from './heroes';
import { rules } from '../core/campaign';
import { unitCostFor } from '../core/data/factions';
import type { Unit } from '../core/types';
import type { Controller } from '../game/controller';
import { portrait } from '../render/portraits';
import { clear, h, hex, icon, signed, tip } from './dom';
import { I } from './icons';

export function unitTooltip(u: Unit): string {
  const d = unitDef(u.def);
  const lvl = unitLevel(u);
  const r = d.ranged ? `<br>Ranged <b>${d.ranged.attack + lvl}</b> atk × <b>${d.ranged.damage}</b> (range ${d.ranged.range}, ${d.ranged.ammo} shots)` : '';
  const abil = d.abilities.filter((a) => a !== 'summoned').map((a) => `<span class="tag" title="${ABILITY_INFO[a].desc}">${ABILITY_INFO[a].name}</span>`).join('');
  return `<div class="tt-title">${unitName(u)}</div>
    <span class="muted">${d.name !== unitName(u) ? d.name + ' · ' : ''}Tier ${d.tier} · ${LEVEL_NAMES[lvl]} (${u.xp} xp)</span><br>
    HP <b>${u.hp}/${unitMaxHp(u)}</b> · Attack <b>${d.attack + lvl}</b> · Defence <b>${d.defense + lvl}</b><br>
    Damage <b>${d.damage}</b> strikes · Resistance <b>${d.resistance}</b><br>
    Speed <b>${d.speed}</b> · Moves <b>${u.moves}/${d.moves}</b>${r}
    ${abil ? '<br>' + abil : ''}
    <br><span class="muted">${d.desc}</span>
    ${d.upkeepGold || d.upkeepMana ? `<br><span class="muted">Upkeep: ${d.upkeepGold ? d.upkeepGold + ' gold' : d.upkeepMana + ' mana'}</span>` : ''}`;
}

function unitCard(c: Controller, u: Unit, selected: boolean, onClick: () => void): HTMLElement {
  const d = unitDef(u.def);
  const owner = c.state.players[u.owner]?.color ?? 0x999999;
  const max = unitMaxHp(u);
  const pct = (u.hp / max) * 100;
  const lvl = unitLevel(u);
  const card = h(
    'div',
    { class: `ucard ${selected ? 'sel' : ''} ${u.moves <= 0 ? 'off' : ''} ${d.race === 'companion' ? 'companion' : ''}`, onclick: onClick },
    u.hero?.portrait ? h('img', { class: 'hero-face', src: portraitUrl(u.hero.portrait), draggable: 'false' }) : h('img', { src: portrait(u.def, owner, u.race), draggable: 'false' }),
    u.hero ? h('span', { class: 'lvl' }, `Lv ${u.hero.level}`) : lvl ? h('span', { class: 'lvl' }, '★'.repeat(lvl)) : null,
    u.hero && u.owner === c.human && (u.hero.attrPoints || u.hero.skillPoints) ? h('span', { class: 'dot-badge', style: { position: 'absolute', top: '4px', left: '4px' } }) : null,
    h('span', { class: 'mv' }, `${u.moves}/${unitMaxMoves(c.state, u)}`),
    h('div', { class: 'nm' }, unitName(u)),
    h('div', { class: 'bar' }, h('i', { style: { width: `${pct}%`, background: pct > 60 ? 'var(--good)' : pct > 30 ? 'var(--warn)' : 'var(--bad)' } })),
  );
  tip(card, () => unitTooltip(u));
  return card;
}

export class ArmyPanel {
  readonly el = h('div', { class: 'selpanel panel', style: { display: 'none' } });
  constructor(private c: Controller, host: HTMLElement) {
    host.appendChild(this.el);
    c.onChange(() => this.render());
  }

  render() {
    const c = this.c;
    const a = c.selectedArmy();
    clear(this.el);
    if (!a) {
      this.renderInspect();
      return;
    }
    this.el.style.display = '';
    const units = a.units.map((id) => c.state.units[id]);
    const terr = TERRAIN[c.state.planes[a.plane].terrain[a.tile]];
    const seam = seamAt(c.state, a.plane, a.tile);
    const asc = c.me.ascendantId != null && a.units.includes(c.me.ascendantId);
    const path = c.pathPreview();
    const defs = units.map((u) => unitDef(u.def));
    const convoy = terr.water && canCarry(defs);
    this.el.append(
      h(
        'div',
        { class: 'hdr' },
        h('span', { class: 'nm' }, asc ? `${c.me.name}\u2019s Retinue` : `${convoy ? 'Convoy' : isFleet(defs) ? 'Fleet' : 'Army'} · ${units.length} unit${units.length > 1 ? 's' : ''}`),
        h('span', { class: 'muted' }, `${terr.name} · ${PLANES[a.plane].name}`),
        convoy || transportCapacity(defs) ? h('span', { class: 'tag' }, `${cargoCount(defs)}/${transportCapacity(defs)} aboard`) : null,
        h('span', { class: 'spacer' }),
        h('span', { class: 'row muted' }, icon(I.boot), `${armyMoves(c.state, a)} moves`),
        path ? h('span', { class: 'tag' }, path.attack ? '⚔ Attack' : path.turns[path.turns.length - 1] === 0 ? 'Arrives this turn' : `${path.turns[path.turns.length - 1] + 1} turns`) : null,
      ),
    );
    const list = h('div', { class: 'units' });
    for (const u of units) list.appendChild(unitCard(c, u, c.sel.units.has(u.id), () => c.toggleUnit(u.id)));
    this.el.appendChild(list);
    const acts = h('div', { class: 'actions' });
    if (seam) {
      const other = PLANES[seamOtherPlane(seam, a.plane)].name;
      const b = h('button', { class: 'btn', onclick: () => void c.enterSeam(), disabled: !c.myTurn || a.crossedTurn === c.state.turn }, icon(I.seam), `Enter Rift → ${other}`);
      tip(b, seam.closing ? '<b class="warn">This Rift will close at the next Conjunction.</b>' : 'March the stack through to the same place in the other world. Costs 4 moves.');
      acts.appendChild(b);
    }
    if (c.canFound()) acts.appendChild(h('button', { class: 'btn primary', onclick: () => c.foundCity(), disabled: !c.myTurn }, icon(I.settle), 'Found City (F)'));
    acts.appendChild(h('button', { class: 'btn', onclick: () => c.sleep() }, icon(I.sleep), a.sleeping ? 'Wake' : 'Sleep'));
    const heroId = a.units.find((id) => c.state.units[id]?.hero);
    if (heroId != null) acts.appendChild(h('button', { class: 'btn', onclick: () => heroSheet(c, heroId) }, icon(I.star), 'Hero (H)'));
    if (c.sel.units.size) {
      acts.appendChild(h('button', { class: 'btn small', onclick: () => { c.sel.units.clear(); c.changed(); } }, 'Clear selection'));
      const dis = h('button', { class: 'btn small danger', onclick: () => { for (const u of [...c.sel.units]) c.disband(u); } }, icon(I.skull), 'Disband');
      acts.appendChild(dis);
      acts.appendChild(h('span', { class: 'muted', style: { alignSelf: 'center', fontSize: '11px' } }, `${c.sel.units.size} selected — right-click to move them as a new army`));
    } else {
      acts.appendChild(h('span', { class: 'muted', style: { alignSelf: 'center', fontSize: '11px' } }, 'Right-click to move · click units to split'));
    }
    this.el.appendChild(acts);
  }

  private renderInspect() {
    const c = this.c;
    const it = c.inspectTile;
    if (!it || it.plane !== c.view.current || !(c.view.revealMap || c.me.explored[it.plane][it.tile])) {
      this.el.style.display = 'none';
      return;
    }
    this.el.style.display = '';
    const s = c.state;
    const terr = TERRAIN[s.planes[it.plane].terrain[it.tile]];
    const army = armyAt(s, it.plane, it.tile);
    const city = cityAt(s, it.plane, it.tile);
    const site = siteAt(s, it.plane, it.tile);
    const seam = seamAt(s, it.plane, it.tile);
    const visible = c.view.revealMap || c.me.visible[it.plane][it.tile];
    const lines: (HTMLElement | string)[] = [];
    lines.push(h('div', { class: 'hdr' }, h('span', { class: 'nm' }, city ? city.name : site ? site.name : terr.name), h('span', { class: 'muted' }, city ? `${RACES[city.race].name} ${CITY_TIERS[cityTier(city.pop)].name} · ${ownerName(s, city.owner)}` : terr.name)));
    const info: string[] = [];
    info.push(`Move cost ${terr.move ?? '—'} · Defence +${terr.defense} · Food ${terr.food}`);
    if (site && site.kind === 'keystone') info.push(`Arcanum Keystone · +${site.yield} aether and lore · lets its holder perform the Great Work · ${site.owner >= 0 ? 'held by ' + ownerName(s, site.owner) : 'unclaimed'}`);
    else if (site) info.push(site.kind === 'wreck' ? (site.looted ? 'A plundered wreck' : 'A wreck — treasure in the hold, for any fleet that can take it') : site.kind === 'ruin' ? (site.looted ? 'Plundered ruin' : 'Unexplored ruin — treasure within') : `${site.kind === 'wellspring' ? `+${site.yield} aether` : site.kind === 'mine' ? `+${site.yield} gold` : `+${site.yield} lore`} per turn · ${site.owner >= 0 ? 'held by ' + ownerName(s, site.owner) : 'unclaimed'}`);
    if (city && cityWallLevel(city.buildings)) info.push(`${cityWallLevel(city.buildings) === 2 ? 'Bastion' : 'Earthworks'}: walls at ${Math.round(wallsStanding(city) * 100)}%`);
    if (city && isBesieged(city)) info.push(`Besieged by ${ownerName(s, city.siege!.by)} for ${city.siege!.turns} season${city.siege!.turns > 1 ? 's' : ''}`);
    if (seam) info.push(`Rift to ${PLANES[seamOtherPlane(seam, it.plane)].name}${seam.anchored ? ' (anchored)' : ''}${seam.closing ? ' — closing soon!' : ''}`);
    lines.push(h('div', { class: 'muted' }, info.join(' · ')));
    if (army && visible) {
      const mine = c.selectedArmy();
      const pw = armyPower(s, army);
      const units = army.units.map((id) => s.units[id]);
      const row = h('div', { class: 'units' });
      for (const u of units) row.appendChild(unitCard(c, u, false, () => {}));
      const peace = army.owner !== c.human && atPeace(s, c.human, army.owner);
      lines.push(h('div', null, h('span', null, `${ownerName(s, army.owner)} · strength ${pw.toFixed(0)}`), peace ? h('span', { class: 'good' }, ' · at peace with you') : army.owner !== c.human && army.owner >= 0 ? h('span', { class: 'bad' }, ' · at war with you') : null, mine && !peace ? h('span', { class: 'muted' }, ` · your selected army: ${armyPower(s, mine).toFixed(0)} (≈${Math.round(estimateOdds(armyPower(s, mine), pw) * 100)}% odds)`) : null));
      lines.push(row);
    } else if (army) lines.push(h('div', { class: 'muted' }, 'Something stirs here, beyond your sight.'));
    this.el.append(...lines);
  }
}

export class CityPanel {
  readonly el = h('div', { class: 'citypanel panel', style: { display: 'none' } });
  private tab: 'units' | 'buildings' = 'units';
  constructor(private c: Controller, host: HTMLElement) {
    host.appendChild(this.el);
    c.onChange(() => this.render());
  }

  render() {
    const c = this.c;
    const id = c.sel.cityId;
    const city = id != null ? c.state.cities[id] : undefined;
    clear(this.el);
    if (!city || city.owner !== c.human) {
      this.el.style.display = 'none';
      return;
    }
    this.el.style.display = '';
    const y = cityYields(c.state, city);
    const tier = cityTier(city.pop);
    const race = RACES[city.race];
    this.el.appendChild(
      h(
        'div',
        { class: 'head' },
        h('div', { class: 'row' }, h('span', { class: 'nm' }, city.name), city.isCapital ? h('span', { class: 'tag' }, '★ Capital') : null, h('span', { class: 'spacer' }), h('button', { class: 'btn icon', onclick: () => c.selectCity(null) }, icon(I.close))),
        h('div', { class: 'muted' }, `${race.name} ${CITY_TIERS[tier].name} · ${PLANES[city.plane].name}`),
      ),
    );
    const body = h('div', { class: 'body scroll' });
    this.el.appendChild(body);

    const growthTxt = y.growth >= 0 ? `+${(y.growth * 1000).toFixed(0)}` : `${(y.growth * 1000).toFixed(0)}`;
    const yields = h(
      'div',
      { class: 'yields' },
      this.yield(I.pop, `${city.pop.toFixed(1)}k`, `<div class="tt-title">Population</div>${growthTxt} per turn · max ${y.maxPop.toFixed(1)}k<br>Next size: ${CITY_TIERS[tier + 1] ? CITY_TIERS[tier + 1].name + ' at ' + CITY_TIERS[tier + 1].min + 'k' : '—'}`),
      this.yield(I.hammer, y.prod.toFixed(1), '<div class="tt-title">Production</div>2 + 0.8 per 1k pop, plus hills/forest/mountains nearby and buildings. Reduced by unrest.'),
      this.yield(I.gold, y.gold.toFixed(1), '<div class="tt-title">Gold</div>Population × tax rate, plus markets and nearby resources.', 'gold'),
      this.yield(I.mana, y.mana.toFixed(1), '<div class="tt-title">Aether</div>From chapels, lodges, observatories and aetheric terrain nearby.', 'mana'),
      this.yield(I.lore, y.lore.toFixed(1), '<div class="tt-title">Lore</div>Fuels spell research.', 'lore'),
      this.yield(I.unrest, `${y.unrest.toFixed(0)}%`, `<div class="tt-title">Unrest</div>${y.unrestParts.map(([k, v]) => `${k}: <b>${signed(v)}%</b>`).join('<br>') || 'Content'}${city.riot ? `<br><b class="bad">Riots: ${city.riot}/3</b>` : ''}`, y.unrest >= 60 ? 'bad' : y.unrest >= 35 ? 'warn' : ''),
    );
    body.appendChild(yields);

    // queue
    body.appendChild(h('div', { class: 'sect-title' }, 'Production'));
    const q = h('div', { class: 'queue' });
    if (city.queue.length === 0) q.appendChild(h('div', { class: 'muted', style: { fontSize: '12px' } }, 'Nothing queued — production is sold for gold at half value.'));
    city.queue.forEach((item, i) => {
      const cost = itemCost(item, this.c.state.players[city.owner]?.race);
      const first = i === 0;
      const turns = first ? turnsToBuild(cost, city.stored, y.prod) : turnsToBuild(cost, 0, y.prod);
      const row = h(
        'div',
        { class: `qitem ${first ? 'first' : ''}` },
        item.kind === 'unit' ? h('img', { src: portrait(item.id, c.me.color), style: { width: '28px', height: '28px', borderRadius: '5px' } }) : icon(I.city),
        h('div', { class: 'col', style: { flex: '1', gap: '3px' } }, h('div', { class: 'row' }, h('span', null, itemName(item, city.race)), h('span', { class: 'spacer' }), h('span', { class: 'muted' }, `${turns}t`)), first ? h('div', { class: 'bar' }, h('i', { style: { width: `${Math.min(100, (city.stored / cost) * 100)}%`, background: 'var(--gold)' } })) : null),
        h('button', { class: 'btn icon small', style: { width: '26px', height: '26px' }, onclick: () => c.dequeue(city.id, i) }, icon(I.close)),
      );
      q.appendChild(row);
    });
    body.appendChild(q);
    if (city.queue[0]) {
      const rc = rushCost(itemCost(city.queue[0], this.c.state.players[city.owner]?.race), city.stored);
      if (rc > 0) {
        const b = h('button', { class: 'btn small', disabled: c.me.gold < rc || !c.myTurn, onclick: () => c.rush(city.id) }, icon(I.gold, 'ic gold'), `Hurry for ${rc} gold`);
        tip(b, 'Completes the current item at the start of your next turn. Costs more if no production has been invested yet.');
        body.appendChild(b);
      }
    }

    // options
    const tabs = h(
      'div',
      { class: 'tabs' },
      h('button', { class: `tab ${this.tab === 'units' ? 'active' : ''}`, onclick: () => { this.tab = 'units'; this.render(); } }, 'Units'),
      h('button', { class: `tab ${this.tab === 'buildings' ? 'active' : ''}`, onclick: () => { this.tab = 'buildings'; this.render(); } }, 'Buildings'),
    );
    body.appendChild(h('div', { class: 'sect-title' }, 'Build'));
    body.appendChild(tabs);
    const opts = h('div', { class: 'options' });
    if (this.tab === 'units') {
      for (const { def, problem } of cityUnitOptions(city, rules(this.c.state))) {
        const o = h(
          'div',
          { class: `opt ${problem ? 'disabled' : ''}`, onclick: () => !problem && c.enqueue(city.id, { kind: 'unit', id: def.id }) },
          h('img', { src: portrait(def.id, c.me.color) }),
          h('div', { class: 'col', style: { gap: '1px' } }, h('span', null, def.name), h('span', { class: 'meta' }, problem ?? `${unitCostFor(def, this.c.state.players[city.owner]?.race)} · ${turnsToBuild(unitCostFor(def, this.c.state.players[city.owner]?.race), 0, y.prod)}t · ${def.upkeepGold}g/t`)),
        );
        tip(o, () => unitTooltip({ id: -1, def: def.id, owner: c.human, hp: def.hp, xp: 0, moves: def.moves }) + (problem ? `<br><b class="bad">${problem}</b>` : '') + `<br>Power ${unitPower(def).toFixed(0)}`);
        opts.appendChild(o);
      }
    } else {
      const avail = new Set(availableBuildings(city, rules(this.c.state)).map((b) => b.id));
      for (const b of Object.values(BUILDINGS)) {
        if (city.buildings.includes(b.id)) continue;
        if (city.buildings.some((x) => BUILDINGS[x].replaces === b.id)) continue;
        const ok = avail.has(b.id);
        const o = h(
          'div',
          { class: `opt ${ok ? '' : 'disabled'}`, onclick: () => ok && c.enqueue(city.id, { kind: 'building', id: b.id }) },
          icon(I.city),
          h('div', { class: 'col', style: { gap: '1px' } }, h('span', null, buildingName(b.id, city.race)), h('span', { class: 'meta' }, `${b.cost} · ${turnsToBuild(b.cost, 0, y.prod)}t${b.upkeep ? ` · ${b.upkeep}g/t` : ''}`)),
        );
        const reqs = b.requires.length ? `<br>Requires: ${b.requires.map((r) => buildingName(r, city.race)).join(', ')}` : '';
        tip(o, `<div class="tt-title">${buildingName(b.id, city.race)}</div>${b.desc}${reqs}${b.tier ? `<br>Needs a ${CITY_TIERS[b.tier].name} or larger.` : ''}`);
        opts.appendChild(o);
      }
    }
    body.appendChild(opts);

    body.appendChild(h('div', { class: 'sect-title' }, 'Buildings'));
    const bl = h('div', { class: 'blist' });
    for (const b of city.buildings) {
      const t = h('span', { class: 'tag' }, buildingName(b, city.race));
      tip(t, BUILDINGS[b].desc);
      bl.appendChild(t);
    }
    if (!city.buildings.length) bl.appendChild(h('span', { class: 'muted' }, 'None yet'));
    body.appendChild(bl);
    body.appendChild(h('div', { class: 'muted', style: { fontSize: '11px' } }, `Defence bonus +${y.defense} · Sphere of influence ${y.domain}`));
    const wl = cityWallLevel(city.buildings);
    if (isBesieged(city) || (city.siege && wl)) {
      const sg = city.siege!;
      const lines = isBesieged(city)
        ? [`Besieged by ${ownerName(this.c.state, sg.by)} for ${sg.turns} season${sg.turns > 1 ? 's' : ''}: production halved, no growth.`, wl ? `Walls battered to ${Math.round(wallsStanding(city) * 100)}%.` : '', sg.turns > STARVE_AFTER ? 'The garrison is starving.' : `Hunger sets in after ${STARVE_AFTER} seasons.`]
        : [`Masons are repairing the walls (${Math.round(wallsStanding(city) * 100)}%).`];
      body.appendChild(h('div', { class: 'siege-note' }, lines.filter(Boolean).join(' ')));
    }
    void hex;
  }

  private yield(ic: string, val: string, tt: string, cls = ''): HTMLElement {
    const el = h('div', { class: 'yield' }, icon(ic, `ic ${cls}`), h('b', { class: cls }, val));
    tip(el, tt);
    return el;
  }
}
