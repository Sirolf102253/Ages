/**
 * The Great Powers ledger (after the ledgers of grand-strategy games): every
 * power's lands, purse, troops and ruler side by side, and a chart of the
 * provinces each has held, season by season.
 */
import { activeHero, atWar, canDeclareWar, forceStrength, incomeOf, provincesOf, relationOf, seasonName, type EmpireState } from '../core/empire';
import { HERO_CLASSES } from '../core/data/heroes';
import { RACES } from '../core/data/races';
import { EPLANES } from '../core/empireMap';
import { PLANES } from '../core/data/terrain';
import { clear, h, hex } from './dom';
import { openModal } from './modals';

const SVGNS = 'http://www.w3.org/2000/svg';
function s<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

/** What the ledger's buttons do (war and peace with you, and the chronicle). */
export interface LedgerActions {
  declare(pid: number): void;
  sue(pid: number): void;
  chronicle(): void;
}

export function ledgerModal(es: EmpireState, act?: LedgerActions): void {
  const body = h('div', { class: 'ledger' });
  let m: { close(): void } | null = null;
  const then = (f: () => void) => () => {
    m?.close();
    f();
  };
  body.appendChild(ledgerTable(es, act && { declare: (pid) => then(() => act.declare(pid))(), sue: (pid) => then(() => act.sue(pid))(), chronicle: then(act.chronicle) }));
  body.appendChild(h('div', { class: 'ledger-sub' }, 'Provinces held, season by season'));
  body.appendChild(ledgerChart(es));
  const buttons: { label: string; primary?: boolean; onClick?: () => void }[] = [{ label: 'Close', primary: true }];
  if (act) buttons.unshift({ label: '⏳ The chronicle', onClick: () => setTimeout(act.chronicle, 0) });
  m = openModal('The Great Powers', body, buttons, { width: '1060px' });
}

/** Where a power stands with you: at war, at peace, or under a truce; and what you can do about it. */
function stanceCell(es: EmpireState, pid: number, act?: LedgerActions): HTMLElement {
  const td = h('td', { class: 'ledger-stance' });
  if (pid === es.human || !es.powers[pid].alive) return td;
  const rel = relationOf(es, es.human, pid);
  if (rel.war) {
    td.append(h('b', { class: 'bad' }, '⚔ War'));
    if (act) td.append(h('button', { class: 'btn small', onclick: () => act.sue(pid) }, 'Sue for peace'));
  } else {
    const truce = rel.truce && rel.truce > es.turn;
    td.append(h('span', { class: 'good' }, 'Peace'), truce ? h('span', { class: 'muted' }, ` · truce to ${seasonName(rel.truce!)}`) : '');
    if (act && canDeclareWar(es, es.human, pid)) td.append(h('button', { class: 'btn small danger', onclick: () => act.declare(pid) }, 'Declare war'));
  }
  return td;
}

/** The powers a power is at war with, as banner chips. */
function warsCell(es: EmpireState, pid: number): HTMLElement {
  const td = h('td', { class: 'ledger-wars' });
  if (!es.powers[pid].alive) return td;
  const foes = es.powers.filter((o) => o.alive && o.id !== pid && atWar(es, pid, o.id));
  if (!foes.length) td.append(h('span', { class: 'muted' }, '—'));
  for (const o of foes) td.append(h('i', { title: `At war with ${o.name}`, style: { background: hex(o.color) } }));
  return td;
}

function ledgerTable(es: EmpireState, act?: LedgerActions): HTMLElement {
  const rows = [...es.powers].sort((a, b) => Number(b.alive) - Number(a.alive) || provincesOf(es, b.id).length - provincesOf(es, a.id).length);
  const head = h('tr', null, h('th', null, 'Power'), h('th', { class: 'num' }, 'Provinces'), ...EPLANES.map((pl) => h('th', { class: 'num', title: PLANES[pl].name }, PLANES[pl].name.replace(/^The /, '').replace(/ Earth$/, ''))), h('th', { class: 'num' }, 'Income'), h('th', { class: 'num' }, 'Troops'), h('th', null, 'Ruler'), h('th', null, 'Capital'), h('th', null, 'At war with'), h('th', null, 'With you'));
  const body = rows.map((pw) => {
    const mine = provincesOf(es, pw.id);
    const inc = incomeOf(es, pw.id);
    const net = inc.gold - inc.upkeep;
    const units = mine.flatMap((p) => p.garrison).concat(pw.id === es.human ? es.retinue.map((u) => ({ def: u.def, hp: u.hp })) : []);
    let ruler = '—';
    let rulerTip = '';
    if (pw.id === es.human) {
      const hh = es.retinue.find((u) => u.hero)?.hero;
      if (hh) ruler = `${hh.name}, ${HERO_CLASSES[hh.cls].name} ${hh.level}`;
    } else if (pw.hero) {
      const rh = pw.hero;
      ruler = activeHero(es, pw.id) ? `${HERO_CLASSES[rh.data.cls].name} ${rh.data.level}` : rh.back ? 'Wounded' : '—';
      if (rh.back && !activeHero(es, pw.id)) rulerTip = `Back in the field ${seasonName(rh.back)}`;
    }
    const cap = pw.alive ? es.provinces[pw.capital]?.name ?? '—' : 'Fallen';
    return h('tr', { class: `${pw.id === es.human ? 'you' : ''}${pw.alive ? '' : ' dead'}` },
      h('td', null, h('span', { class: 'ledger-power' }, h('i', { style: { background: hex(pw.color) } }), h('b', null, pw.name), h('span', { class: 'muted' }, ` ${RACES[pw.race].short}${pw.id === es.human ? ' (you)' : ''}`))),
      h('td', { class: 'num' }, h('b', null, String(mine.length))),
      ...EPLANES.map((pl) => h('td', { class: 'num muted' }, String(mine.filter((p) => (p.plane ?? 0) === pl).length || '·'))),
      h('td', { class: `num ${net >= 0 ? '' : 'bad'}` }, `${net >= 0 ? '+' : ''}${net}`),
      h('td', { class: 'num', title: `Strength ${Math.round(forceStrength(units))}` }, String(units.length)),
      h('td', { title: rulerTip }, ruler),
      h('td', null, cap),
      warsCell(es, pw.id),
      stanceCell(es, pw.id, act));
  });
  return h('div', { class: 'ledger-scroll' }, h('table', { class: 'ledger-table' }, h('thead', null, head), h('tbody', null, ...body)));
}

/** Provinces held over the seasons: one line per power, in its banner colour, named at its end. */
function ledgerChart(es: EmpireState): HTMLElement {
  const hist = es.history ?? [];
  const wrap = h('div', { class: 'ledger-chart' });
  if (hist.length < 2) {
    wrap.appendChild(h('div', { class: 'muted' }, 'The chart fills in as the seasons pass.'));
    return wrap;
  }
  // Legend: always, for two or more powers.
  wrap.appendChild(h('div', { class: 'ledger-legend' }, es.powers.map((pw) => h('span', null, h('i', { style: { background: hex(pw.color) } }), pw.name))));
  const W = 760;
  const H = 230;
  const L = 34;
  const R = 150;
  const T = 10;
  const B = 24;
  const t0 = hist[0].turn;
  const t1 = hist[hist.length - 1].turn;
  const max = Math.max(5, ...hist.flatMap((e) => e.provinces));
  const top = Math.ceil(max / (max > 40 ? 20 : max > 20 ? 10 : 5)) * (max > 40 ? 20 : max > 20 ? 10 : 5);
  const x = (t: number) => L + ((t - t0) / Math.max(1, t1 - t0)) * (W - L - R);
  const y = (v: number) => T + (1 - v / top) * (H - T - B);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'ledger-svg' });
  // Recessive grid and axes: solid hairlines.
  for (let i = 0; i <= 4; i++) {
    const v = (top / 4) * i;
    svg.appendChild(s('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: i ? 'grid' : 'axis' }));
    const lab = s('text', { x: L - 6, y: y(v) + 3.5, class: 'tick', 'text-anchor': 'end' });
    lab.textContent = String(Math.round(v));
    svg.appendChild(lab);
  }
  // Years along the bottom (each spring), thinned to fit.
  const years: number[] = [];
  for (let t = t0; t <= t1; t++) if ((t - 1) % 4 === 0) years.push(t);
  const every = Math.max(1, Math.ceil(years.length / 8));
  years.forEach((t, i) => {
    if (i % every) return;
    const lab = s('text', { x: x(t), y: H - 6, class: 'tick', 'text-anchor': 'middle' });
    lab.textContent = String(1899 + Math.floor((t - 1) / 4));
    svg.appendChild(lab);
  });
  // A line per power, ending where it fell.
  const ends: { y: number; pw: (typeof es.powers)[number]; v: number }[] = [];
  for (const pw of es.powers) {
    const pts: string[] = [];
    let last: { t: number; v: number } | null = null;
    for (const e of hist) {
      const v = e.provinces[pw.id] ?? 0;
      pts.push(`${x(e.turn).toFixed(1)},${y(v).toFixed(1)}`);
      last = { t: e.turn, v };
      if (v === 0 && !pw.alive && pts.length > 1) break;
    }
    svg.appendChild(s('polyline', { points: pts.join(' '), fill: 'none', stroke: hex(pw.color), 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    if (last) {
      svg.appendChild(s('circle', { cx: x(last.t), cy: y(last.v), r: 4, fill: hex(pw.color), stroke: '#18110c', 'stroke-width': 2 }));
      ends.push({ y: y(last.v), pw, v: last.v });
    }
  }
  // Names at the line ends, nudged apart so they never collide.
  ends.sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 13);
  const over = ends.length ? ends[ends.length - 1].y - (H - B) : 0;
  if (over > 0) for (const e of ends) e.y -= over;
  for (let i = ends.length - 2; i >= 0; i--) ends[i].y = Math.min(ends[i].y, ends[i + 1].y - 13);
  for (const e of ends) {
    const t = s('text', { x: W - R + 10, y: e.y + 4, class: `end${e.pw.id === es.human ? ' you' : ''}${e.pw.alive ? '' : ' dead'}` });
    t.textContent = `${e.pw.name} ${e.v}`;
    svg.appendChild(t);
  }
  // Hover: a crosshair and every power's count that season.
  const cross = s('line', { y1: T, y2: H - B, class: 'cross', visibility: 'hidden' });
  const dots = s('g', { visibility: 'hidden' });
  svg.append(cross, dots);
  const tipEl = h('div', { class: 'ledger-tip' });
  const hit = s('rect', { x: L, y: T, width: W - L - R, height: H - T - B, fill: 'transparent' });
  svg.appendChild(hit);
  hit.addEventListener('mousemove', (ev) => {
    const r = svg.getBoundingClientRect();
    const px = ((ev.clientX - r.left) / r.width) * W;
    const t = Math.round(t0 + ((px - L) / (W - L - R)) * (t1 - t0));
    const e = hist.reduce((a, b) => (Math.abs(b.turn - t) < Math.abs(a.turn - t) ? b : a));
    cross.setAttribute('x1', String(x(e.turn)));
    cross.setAttribute('x2', String(x(e.turn)));
    cross.setAttribute('visibility', 'visible');
    clear(dots as unknown as HTMLElement);
    for (const pw of es.powers) {
      const v = e.provinces[pw.id] ?? 0;
      dots.appendChild(s('circle', { cx: x(e.turn), cy: y(v), r: 4, fill: hex(pw.color), stroke: '#18110c', 'stroke-width': 2 }));
    }
    dots.setAttribute('visibility', 'visible');
    clear(tipEl);
    tipEl.appendChild(h('div', { class: 'tt-title' }, seasonName(e.turn)));
    for (const pw of [...es.powers].sort((a, b) => (e.provinces[b.id] ?? 0) - (e.provinces[a.id] ?? 0))) {
      tipEl.appendChild(h('div', { class: 'row' }, h('i', { style: { background: hex(pw.color) } }), h('span', null, pw.name), h('b', null, String(e.provinces[pw.id] ?? 0))));
    }
    // Beside the crosshair, inside the plot (clear of the names at the line ends).
    const left = (x(e.turn) / W) * r.width;
    const right = ((W - R) / W) * r.width;
    tipEl.style.display = 'block';
    tipEl.style.left = `${left + 14 + 180 > right ? left - 190 : left + 14}px`;
  });
  hit.addEventListener('mouseleave', () => {
    cross.setAttribute('visibility', 'hidden');
    dots.setAttribute('visibility', 'hidden');
    tipEl.style.display = 'none';
  });
  wrap.append(svg, tipEl);
  return wrap;
}
