/**
 * Map effects for the rival empires' campaigns, played back at the end of a
 * season: an arrow drawn from the province the attack set out from, the
 * province flushing with the victor's colour, or a cross where it was beaten off.
 */
import type { Province } from '../core/empire';

const SVGNS = 'http://www.w3.org/2000/svg';
function s<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

const INK = '#1e140c';

/** A campaign arrow, curving from `a` to just short of `b`. `far`: it came through a Rift or over the sea lanes. */
export function campaignArrow(a: { x: number; y: number }, b: { x: number; y: number }, color: string, far = false, k = 1): SVGGElement {
  const g = s('g', { class: 'emp-arrow' });
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  // Leave the towns themselves clear.
  const sx = a.x + ux * 9 * k;
  const sy = a.y + uy * 9 * k;
  const ex = b.x - ux * 13 * k;
  const ey = b.y - uy * 13 * k;
  const bend = Math.min(40, len * 0.22);
  const cx = (sx + ex) / 2 - uy * bend;
  const cy = (sy + ey) / 2 + ux * bend;
  const d = `M${sx.toFixed(1)},${sy.toFixed(1)}Q${cx.toFixed(1)},${cy.toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)}`;
  g.appendChild(s('path', { d, class: 'shaft-ink', pathLength: 1, stroke: INK, 'stroke-width': 9 * k, ...(far ? { 'stroke-dasharray': '0.06 0.04' } : {}) }));
  g.appendChild(s('path', { d, class: 'shaft', pathLength: 1, stroke: color, 'stroke-width': 5 * k, ...(far ? { 'stroke-dasharray': '0.06 0.04' } : {}) }));
  // The head points along the curve's last tangent.
  const tx = ex - cx;
  const ty = ey - cy;
  const tl = Math.hypot(tx, ty) || 1;
  const hx = tx / tl;
  const hy = ty / tl;
  const tip = [ex + hx * 9 * k, ey + hy * 9 * k];
  const l = [ex - hy * 7 * k, ey + hx * 7 * k];
  const r = [ex + hy * 7 * k, ey - hx * 7 * k];
  g.appendChild(s('polygon', { points: [tip, l, r].map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' '), class: 'head', fill: color, stroke: INK, 'stroke-width': 1.6 * k, 'stroke-linejoin': 'round' }));
  return g;
}

/** The province changes hands: it flushes with the victor's colour. */
export function provinceFlash(p: Province, color: string, k = 1): SVGPolygonElement {
  return s('polygon', { points: p.poly.map((pt) => pt.join(',')).join(' '), class: 'emp-flip', fill: color, stroke: '#fff4d6', 'stroke-width': 2.5 * k });
}

/** The attack was beaten off. */
export function repulseMark(p: Province, k = 1): SVGGElement {
  const g = s('g', { class: 'emp-repulse', transform: `translate(${p.x},${p.y - 4}) scale(${k})` });
  g.appendChild(s('path', { d: 'M-8,-8L8,8M8,-8L-8,8', stroke: INK, 'stroke-width': 6, 'stroke-linecap': 'round' }));
  g.appendChild(s('path', { d: 'M-8,-8L8,8M8,-8L-8,8', stroke: '#f2e6c8', 'stroke-width': 3, 'stroke-linecap': 'round' }));
  return g;
}

/** The province rises against its masters: a flame over the town. */
export function risingMark(p: Province, k = 1): SVGGElement {
  const g = s('g', { class: 'emp-repulse', transform: `translate(${p.x},${p.y - 10}) scale(${k})` });
  g.appendChild(s('path', { d: 'M0,-14C6,-7 9,-2 7,4C6,8 3,10 0,10C-3,10 -6,8 -7,4C-9,-2 -4,-5 -2,-9C-1,-6 0,-5 1,-4C2,-7 1,-11 0,-14Z', fill: '#e8602a', stroke: INK, 'stroke-width': 2, 'stroke-linejoin': 'round' }));
  g.appendChild(s('path', { d: 'M0,-3C3,0 4,3 3,6C2,8 1,8.5 0,8.5C-1,8.5 -2.5,8 -3,6C-3.5,3 -1.5,1 0,-3Z', fill: '#ffd070' }));
  return g;
}
