/**
 * Pictures of hero equipment: every item drawn as a small engraved plate,
 * after the inventory of Warlords Battlecry. Each item is built from a
 * family of shapes (sabres, rifles, hats, boots, rings, amulets, curios…)
 * in its own metals, leathers, cloths and stones, on a plate framed in the
 * colour of its rarity. Drawn once as SVG and kept as a data URL.
 */
import { RARITY, itemDef, type Rarity } from '../core/data/items';

const INK = '#1a130c';

/** Materials: light, mid and dark tones, and whether it shines like metal. */
const MATS: Record<string, [string, string, string, boolean?]> = {
  brass: ['#f7e3a0', '#c39440', '#6a4814', true],
  gold: ['#fff2b0', '#dcaa30', '#6e4a08', true],
  steel: ['#f2f5f7', '#99a3aa', '#3c444a', true],
  blued: ['#b9c6d6', '#4c5a6c', '#161c26', true],
  iron: ['#bcb7ae', '#6b6760', '#25231f', true],
  silver: ['#ffffff', '#c6cacf', '#5a6066', true],
  copper: ['#ffcfa2', '#c06c38', '#5a2a10', true],
  bronze: ['#f0c98a', '#a8742e', '#4e3010', true],
  verdigris: ['#a8d8b8', '#4f9478', '#1e3e30', true],
  pewter: ['#dcdcd4', '#8c8c84', '#3c3c36', true],
  leather: ['#c08a56', '#7c4c26', '#3a200c'],
  darkleather: ['#7a5638', '#43301e', '#170e08'],
  black: ['#5c5c66', '#26262c', '#060608'],
  wood: ['#c8935c', '#82562e', '#3a220e'],
  walnut: ['#a8724a', '#663e22', '#2a160a'],
  bone: ['#fbf4e0', '#d0c29c', '#76684a'],
  paper: ['#f4ead0', '#cdbb8e', '#7c6a46'],
  vellum: ['#e8d6a8', '#b49a62', '#5e4a26'],
  linen: ['#f2e8cc', '#c8b88a', '#6e6040'],
  khaki: ['#d8c592', '#a08c58', '#4c4024'],
  red: ['#e8664e', '#9c2a1a', '#3e0c06'],
  crimson: ['#d04060', '#801830', '#300810'],
  navy: ['#6a7eaa', '#2c3a62', '#0c1226'],
  purple: ['#a07ac0', '#5a3478', '#22102e'],
  white: ['#ffffff', '#dcdad2', '#8a8676'],
  green: ['#8ac07a', '#3e7a36', '#142e10'],
  jade: ['#b8f0c8', '#3e9c6a', '#0e3a22'],
  lapis: ['#7ea6ff', '#2a4cc0', '#0a1648'],
  ruby: ['#ff8a9a', '#d01834', '#4a0010'],
  garnet: ['#c85060', '#701020', '#24040a'],
  sapphire: ['#9ad0ff', '#2a6ad8', '#0a1c52'],
  emerald: ['#9cf0b4', '#20a058', '#04361a'],
  amber: ['#ffe08a', '#e09a20', '#6a3c04'],
  diamond: ['#ffffff', '#d4e6f4', '#7c94aa'],
  aether: ['#e6d8ff', '#8a6ae8', '#2a1a6a'],
  vril: ['#d8fbff', '#46c8e8', '#0a4a6a'],
  obsidian: ['#6a5a78', '#241c2c', '#050308'],
  rubber: ['#5a5a5a', '#262626', '#050505'],
  tweed: ['#b4a27a', '#7a6a48', '#3a3020'],
  fur: ['#fff6e6', '#ddcbaa', '#8a7656'],
  canvas: ['#d8cca4', '#a8986c', '#55492c'],
  glass: ['#ffffff', '#cfe6ee', '#6a8a98'],
  smoke: ['#7a7468', '#3a342c', '#100c08'],
  ivory: ['#fffaf0', '#e4d8bc', '#8c7e5c'],
  velvet: ['#c04050', '#701828', '#2a0610'],
  felt: ['#3e3a40', '#1e1c22', '#060608'],
};

/** A little drawing kit: paths filled with material gradients, outlined in ink. */
class Pen {
  private used = new Set<string>();
  private glows: string[] = [];
  private defs: string[] = [];
  readonly out: string[] = [];
  private uid = 0;

  fill(m: string): string {
    if (m === 'none' || m.startsWith('#') || m.startsWith('rgba') || m.startsWith('url(')) return m;
    this.used.add(m);
    return `url(#m-${m})`;
  }

  private attrs(m: string, o: Opt): string {
    const sw = o.sw ?? 1.1;
    return `fill="${this.fill(m)}" stroke="${o.stroke ?? INK}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"${o.op != null ? ` opacity="${o.op}"` : ''}${o.t ? ` transform="${o.t}"` : ''}`;
  }

  path(d: string, m: string, o: Opt = {}) {
    this.out.push(`<path d="${d}" ${this.attrs(m, o)}/>`);
    return this;
  }
  circle(cx: number, cy: number, r: number, m: string, o: Opt = {}) {
    this.out.push(`<circle cx="${cx}" cy="${cy}" r="${r}" ${this.attrs(m, o)}/>`);
    return this;
  }
  ellipse(cx: number, cy: number, rx: number, ry: number, m: string, o: Opt = {}) {
    this.out.push(`<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" ${this.attrs(m, o)}/>`);
    return this;
  }
  rect(x: number, y: number, w: number, h: number, rx: number, m: string, o: Opt = {}) {
    this.out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" ${this.attrs(m, o)}/>`);
    return this;
  }
  /** A stroke only. */
  line(d: string, color: string, w = 1, op = 1, extra = '') {
    this.out.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" opacity="${op}"${extra ? ' ' + extra : ''}/>`);
    return this;
  }
  /** A glint of light along an edge. */
  hi(d: string, w = 1, op = 0.55) {
    return this.line(d, '#ffffff', w, op);
  }
  /** A soft light of the given colour. */
  glow(cx: number, cy: number, r: number, color: string, op = 0.8) {
    const id = `g${this.glows.length}`;
    this.glows.push(`<radialGradient id="${id}"><stop offset="0" stop-color="${color}" stop-opacity="${op}"/><stop offset="0.45" stop-color="${color}" stop-opacity="${op * 0.35}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`);
    this.out.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#${id})"/>`);
    return this;
  }
  /** A gradient or pattern of one's own; returns its url. */
  def(make: (id: string) => string): string {
    const id = `d${this.uid++}`;
    this.defs.push(make(id));
    return `url(#${id})`;
  }
  raw(s: string) {
    this.out.push(s);
    return this;
  }
  group(t: string, draw: () => void) {
    this.out.push(`<g transform="${t}">`);
    draw();
    this.out.push('</g>');
    return this;
  }
  /** Sparks of light. */
  sparkle(x: number, y: number, s: number, color = '#ffffff', op = 0.95) {
    return this.line(`M${x - s} ${y}L${x + s} ${y}M${x} ${y - s}L${x} ${y + s}`, color, 0.9, op).line(`M${x - s * 0.45} ${y - s * 0.45}L${x + s * 0.45} ${y + s * 0.45}M${x - s * 0.45} ${y + s * 0.45}L${x + s * 0.45} ${y - s * 0.45}`, color, 0.6, op * 0.8);
  }

  gradients(): string {
    const g: string[] = [];
    for (const m of this.used) {
      const c = MATS[m];
      if (!c) continue;
      const [l, mid, d, metal] = c;
      g.push(
        metal
          ? `<linearGradient id="m-${m}" x1="0" y1="0" x2="0.85" y2="1"><stop offset="0" stop-color="${l}"/><stop offset="0.38" stop-color="${mid}"/><stop offset="0.62" stop-color="${l}" stop-opacity="0.9"/><stop offset="0.66" stop-color="${mid}"/><stop offset="1" stop-color="${d}"/></linearGradient>`
          : `<linearGradient id="m-${m}" x1="0" y1="0" x2="0.7" y2="1"><stop offset="0" stop-color="${l}"/><stop offset="0.5" stop-color="${mid}"/><stop offset="1" stop-color="${d}"/></linearGradient>`,
      );
    }
    return g.join('') + this.glows.join('') + this.defs.join('');
  }
}

interface Opt {
  sw?: number;
  op?: number;
  t?: string;
  stroke?: string;
}

/** How an item is drawn: its shape and the materials it is made of. */
interface Look {
  s: string;
  /** Main material. */
  m?: string;
  /** Second material (fittings, bands, trim). */
  a?: string;
  /** A stone or a glow. */
  g?: string;
  /** A variant of the shape. */
  v?: string;
  /** An aura of this colour behind it. */
  aura?: string;
}

// ───────────────────────── shapes ─────────────────────────

type Shape = (p: Pen, l: Look) => void;

const SHAPES: Record<string, Shape> = {
  // ── blades ──
  sabre(p, l) {
    const v = l.v ?? '';
    const curve = v === 'shashka' ? 0.6 : v === 'tulwar' ? 1.3 : 1;
    const wide = v === 'tulwar' ? 1.5 : 1;
    // Blade: from the hilt (21,44) curving up to the point (55,8).
    const bx = (t: number) => 21 + 34 * t;
    const by = (t: number) => 44 - 36 * t - Math.sin(t * Math.PI) * 6 * curve;
    const back: string[] = [];
    const edge: string[] = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const w = (3.6 - 3.1 * t * t) * wide;
      const dx = by(t + 0.01) - by(t);
      const dy = -(bx(t + 0.01) - bx(t));
      const n = Math.hypot(dx, dy);
      back.push(`${(bx(t) - (dx / n) * w * 0.4).toFixed(1)} ${(by(t) - (dy / n) * w * 0.4).toFixed(1)}`);
      edge.push(`${(bx(t) + (dx / n) * w).toFixed(1)} ${(by(t) + (dy / n) * w).toFixed(1)}`);
    }
    p.path(`M${back.join('L')}L${[...edge].reverse().join('L')}Z`, v === 'tulwar' ? 'steel' : l.m ?? 'steel');
    if (v === 'tulwar') for (let k = 0; k < 6; k++) p.line(`M${bx(0.1 + k * 0.13)} ${by(0.1 + k * 0.13) + 1.5}q2 -2 1 -4`, '#3c444a', 0.6, 0.5);
    p.line(`M${back.slice(1, 10).join('L')}`, '#ffffff', 0.8, 0.7);
    // Hilt.
    const hm = l.a ?? 'brass';
    if (v === 'shashka') {
      p.path('M22 43 L25 46 L15 57 Q11 59 10 56 L11 53 Z', 'darkleather');
      p.path('M10 56 Q7 58 8 53 Q10 51 13 53 Z', hm);
      p.line('M14 51L17 54M16 49L19 52M18 47L21 50', l.a === 'silver' ? '#e8eaec' : '#f0d890', 0.7, 0.8);
      p.rect(20.5, 42.5, 4.5, 3, 0.8, hm, { t: 'rotate(45 22.7 44)' });
    } else {
      p.path('M21 45 L24 48 L16 56 L13 53 Z', l.v === 'tulwar' ? 'black' : 'darkleather');
      for (let k = 0; k < 4; k++) p.line(`M${15 + k * 2} ${53 - k * 2}l2.5 2.5`, '#e8d08a', 0.6, 0.8);
      if (v === 'tulwar') {
        p.path('M16 40 Q22 44 28 50', 'none', { sw: 3 }).line('M16 40 Q22 44 28 50', MATS[hm][1], 2);
        p.circle(15.5, 39.5, 1.6, hm).circle(28.5, 50.5, 1.6, hm);
        p.ellipse(12, 57.5, 4.5, 2.4, hm, { t: 'rotate(-45 12 57.5)' });
      } else {
        p.ellipse(22.5, 46, 4.6, 2, hm, { t: 'rotate(-45 22.5 46)' });
        p.path('M25 47 C27 53 21 60 13 58', 'none', { sw: 3.2 }).line('M25 47 C27 53 21 60 13 58', MATS[hm][1], 2);
        p.hi('M25.4 49 C25.6 53 22 57.5 16 58', 0.6, 0.6);
        p.circle(13, 56.5, 2.3, hm);
      }
      if (v === 'knot') {
        p.line('M24 49 q-4 2 -3 6 q1 3 -1 5', '#e8c060', 1.2);
        p.path('M18.5 59 l3 0 l1 4 l-5 0 Z', 'gold', { sw: 0.7 });
      }
    }
  },

  sword(p, l) {
    if (l.v === 'cane') {
      p.circle(12.5, 55.5, 4, l.a ?? 'silver');
      p.hi('M10.5 53.5 a2.5 2.5 0 0 1 3 -1', 0.8, 0.8);
      p.path('M13.8 50.8 L17.7 54.7 L39.7 32.7 L35.8 28.8 Z', 'walnut');
      p.hi('M16 51.5 L37 30.5', 0.6, 0.35);
      p.path('M35 29 L39.5 33.5 L41 32 L36.5 27.5 Z', l.a ?? 'silver');
      p.path('M38 29 L56.5 7 L58.5 8.5 L41 31.6 Z', 'steel', { sw: 0.8 });
      p.hi('M39 29.5 L56.5 8', 0.5, 0.8);
      return;
    }
    if (l.aura) p.glow(40, 24, 24, l.aura, 0.55);
    p.path('M22.5 43 L52 11 L57 7 L54 12.5 L25.5 46 Z', l.m ?? 'steel');
    p.line('M24 44.5 L54.5 9.5', '#56606a', 0.7, 0.7);
    p.hi('M23.6 43.3 L52.5 11.5', 0.7, 0.8);
    const gm = l.a ?? 'gold';
    p.path('M15.5 37.5 Q18 37 19.5 39 L30.5 50 Q32.5 51.5 32 54 Q29 54 27.5 52.5 L17 42 Q15 40 15.5 37.5 Z', gm);
    p.path('M21 46 L24.5 49.5 L16 58 L12.5 54.5 Z', 'darkleather');
    for (let k = 0; k < 4; k++) p.line(`M${14 + k * 2} ${55 - k * 2}l2.5 2.5`, '#e8d08a', 0.6, 0.8);
    p.circle(12, 58.5, 3.2, gm);
    if (l.g) p.circle(12, 58.5, 1.6, l.g, { sw: 0.6 });
    if (l.g) p.circle(24, 48, 1.5, l.g, { sw: 0.6 });
  },

  lance(p, l) {
    p.glow(46, 18, 20, l.aura ?? '#ffd27a', 0.6);
    p.path('M8 59 L11 62 L38 33 L35 30 Z', 'walnut');
    p.hi('M9.5 59.5 L36 31.5', 0.6, 0.3);
    // Leaf-shaped head with the nail bound in gold wire.
    p.path('M33 31 Q37 22 46 15 Q52 10 58 6 Q55 13 50 19 Q43 28 36 34 Z', l.m ?? 'iron');
    p.line('M35.5 32.5 Q45 22 57 7', '#2a2622', 0.8, 0.7);
    p.hi('M35 30 Q40 22 47 16.5', 0.7, 0.5);
    p.path('M39 26 L44.5 31.5', 'none', { sw: 4.5 }).line('M39.2 26.2 L44.3 31.3', '#e6b848', 3);
    for (let k = 0; k < 5; k++) p.line(`M${39.6 + k} ${25.8 + k}l-1.6 1.6`, '#7a5410', 0.5, 0.9);
    p.path('M41 24 L52 16 L53 17 L42 25 Z', 'iron', { sw: 0.6 });
  },

  rod(p, l) {
    p.glow(51, 13, 18, '#7ae0ff', 0.85);
    p.path('M10 57 L13 60 L45 22 L42 19 Z', l.m ?? 'silver');
    p.hi('M11.5 57.5 L43 20.5', 0.6, 0.6);
    for (const t of [0.15, 0.45, 0.75]) {
      const x = 11.5 + 32 * t;
      const y = 58.5 - 38 * t;
      p.ellipse(x, y, 3.2, 1.6, l.a ?? 'brass', { t: `rotate(-50 ${x} ${y})` });
    }
    p.path('M40 21 L43 16 L48 17 L46 22 L42 24 Z', l.a ?? 'brass');
    p.path('M44 18 L52 6 L57 9 L49 21 Z', 'vril', { sw: 0.9 });
    p.line('M47 15 L53 7.5', '#ffffff', 0.8, 0.8);
    p.sparkle(54, 7, 3.5);
  },

  gauntlet(p, l) {
    p.line('M22 12 l-3 -4 l3 -1 l-2 -5M34 10 l2 -5 l-3 0 l3 -4M44 14 l4 -3 l-1 3 l4 -2', '#9ae8ff', 1.1, 0.95);
    p.glow(33, 12, 14, '#7ad8ff', 0.6);
    // Cuff.
    p.path('M17 58 L47 58 L45 40 L19 40 Z', l.m ?? 'steel');
    p.line('M19 46 L45 46M18 52 L46 52', '#3a4248', 0.8, 0.6);
    for (const x of [21, 27, 33, 39, 43]) p.circle(x, 43, 0.9, 'brass', { sw: 0.4 });
    // Leyden jars.
    for (const x of [15, 45]) {
      p.rect(x - 3.5, 42, 7, 13, 2, 'glass', { op: 0.95 });
      p.rect(x - 3.5, 48, 7, 7, 1.5, 'copper', { sw: 0.7 });
      p.rect(x - 2.5, 39.5, 5, 3, 1, 'brass', { sw: 0.7 });
      p.line(`M${x} 39.5v-4`, '#c06c38', 1);
      p.circle(x, 35, 1.4, 'brass', { sw: 0.5 });
    }
    // The fist.
    p.path('M20 40 Q16 30 20 22 Q22 16 28 16 L42 16 Q47 17 46 24 L45 40 Z', l.m ?? 'steel');
    p.line('M22 22 L44 22M21.5 28 L45 28M21 34 L45 34', '#2c3236', 0.8, 0.8);
    p.line('M28 16 v18M34 16 v18M40 16 v18', '#2c3236', 0.6, 0.6);
    p.path('M19 30 Q12 28 13 22 Q15 19 20 22 Z', l.m ?? 'steel');
    p.hi('M24 18 L41 18', 0.8, 0.7);
    p.rect(26, 25, 12, 6, 1.5, 'copper', { sw: 0.7 });
    for (const x of [28, 31, 34, 37]) p.line(`M${x} 25v6`, '#5a2a10', 0.6, 0.8);
  },

  teleforce(p) {
    p.glow(56, 26, 14, '#b8f0ff', 0.9);
    p.group('rotate(-24 32 32)', () => {
      p.path('M10 36 L18 36 L22 48 L15 50 Z', 'walnut');
      p.rect(8, 26, 30, 10, 4, 'copper');
      for (const x of [16, 20, 24, 28, 32]) p.ellipse(x, 31, 1.4, 5.6, 'brass', { sw: 0.6 });
      p.circle(8, 31, 6, 'glass', { op: 0.9 });
      p.glow(8, 31, 6, '#a0f0ff', 0.9);
      p.line('M5 31 l2 -2 l2 4 l2 -3', '#ffffff', 0.7, 0.9);
      p.rect(37, 28, 10, 6, 1, 'steel');
      p.path('M46 22 Q54 31 46 40 L50 40 Q58 31 50 22 Z', 'brass');
      p.circle(52, 31, 2.2, 'vril', { sw: 0.6 });
      p.line('M54 31 l4 -2 l2 3 l4 -2', '#dffaff', 1.2, 0.95);
      p.path('M22 36 Q24 42 20 44', 'none', { sw: 1.4 });
    });
  },

  // ── guns ──
  rifle(p, l) {
    const v = l.v ?? '';
    p.group('rotate(-38 32 32)', () => {
      const wood = l.a ?? 'walnut';
      // Stock.
      p.path('M-4 29 Q2 27 9 28.5 L24 29.5 L24 35 L19 35.5 Q12 37 4 41.5 L-4 42 Z', wood);
      p.rect(-5, 28.5, 2.2, 13.8, 0.8, 'black', { sw: 0.6 });
      p.hi('M0 29 Q8 28.4 22 30', 0.6, 0.35);
      // Receiver and trigger.
      p.rect(23, 28.5, 12, 6, 1, v === 'express' ? 'silver' : 'blued');
      if (v === 'express') p.line('M25 30.5 q2 2 4 0 q2 -2 4 0M25 32.5 q2 2 4 0', '#7a6420', 0.6, 0.9);
      p.path('M27 34.5 Q27 39 31 39 Q33 39 33 34.5', 'none', { sw: 1.1 });
      p.line('M30 34.5 l-0.5 3', INK, 0.9);
      // Forestock and barrel(s).
      p.path(`M34 31 L${v === 'express' ? 48 : 56} 31 L${v === 'express' ? 48 : 56} 34.5 L34 35 Z`, wood);
      if (v === 'express') {
        p.rect(33, 27.3, 36, 2.2, 0.8, 'blued', { sw: 0.7 });
        p.rect(33, 29.4, 36, 2.2, 0.8, 'blued', { sw: 0.7 });
        p.line('M34 27.8 L68 27.8', '#ffffff', 0.5, 0.5);
      } else {
        p.rect(33, 28.4, 36, 2.6, 0.8, 'blued', { sw: 0.8 });
        p.line('M34 29 L68 29', '#ffffff', 0.5, 0.5);
        p.rect(64, 27, 1.4, 1.6, 0.3, 'blued', { sw: 0.4 });
        for (const x of [41, 52]) p.rect(x, 28, 2, 7, 0.5, 'brass', { sw: 0.5 });
      }
      if (v === 'bolt') {
        p.rect(26, 34.5, 5, 5, 0.8, 'blued', { sw: 0.8 });
        p.line('M28 28.5 L26 24.5', '#3a4250', 1.4);
        p.circle(25.6, 23.8, 1.5, 'steel', { sw: 0.6 });
      }
      if (v === 'lever') {
        p.path('M24 35 Q22 41 14 39.5 L13 37.5 Q20 38.5 22 34.5 Z', 'blued', { sw: 0.8 });
        p.circle(24, 27.5, 1.2, 'brass', { sw: 0.5 });
      }
      p.line('M10 37 Q16 35 21 35.5', '#c8a050', 0.7, 0.6);
    });
  },

  revolver(p, l) {
    p.group('rotate(-18 32 32)', () => {
      p.path('M14 29 L22 29 L19 48 Q18 52 13 51 L9 50 Q8 46 10 41 Z', l.a ?? 'walnut');
      for (let k = 0; k < 4; k++) p.line(`M${12 + k * 1.5} ${36 + k * 3}l4 0.6`, '#2a160a', 0.5, 0.6);
      p.circle(14, 51, 1.5, 'none', { sw: 0.8 });
      p.path('M14 24 L34 24 L34 33 L24 33 Q22 37 19 37 L15 33 Z', 'blued');
      p.rect(23, 23.5, 11, 10, 2, 'blued');
      for (const y of [25.5, 28.5, 31.5]) p.line(`M24.5 ${y}L32.5 ${y}`, '#9aa8b8', 0.6, 0.7);
      p.rect(33, 24, 26, 4.6, 1, 'blued');
      p.rect(33, 28.4, 13, 2.6, 0.8, 'blued', { sw: 0.7 });
      p.rect(56, 22.4, 1.6, 1.8, 0.4, 'blued', { sw: 0.5 });
      p.hi('M15 25 L57 25', 0.6, 0.6);
      p.path('M13 24 L11 19.5 L14 19 L17 24 Z', 'blued', { sw: 0.8 });
      p.path('M21 33 Q21 40 27 39 Q29 38.5 29 33', 'none', { sw: 1.1 });
      p.line('M24 33 l0.5 3.5', INK, 1);
    });
  },

  pistol(p, l) {
    if (l.v === 'derringer') {
      p.group('translate(32 34) scale(1.35) translate(-30 -36) rotate(-14 32 32)', () => {
        p.path('M17 30 Q13 36 14 44 Q16 49 21 47 L24 36 L26 31 Z', 'ivory');
        p.line('M17 34 q2 3 1 8', '#a89878', 0.6, 0.8);
        p.rect(22, 25, 26, 4, 1.2, 'brass', { sw: 0.8 });
        p.rect(22, 29, 26, 4, 1.2, 'brass', { sw: 0.8 });
        p.hi('M23 26 L47 26', 0.6, 0.7);
        p.path('M20 24 L28 24 L28 33 L22 33 Z', 'silver');
        p.line('M22 31 q4 -1 7 4', '#a0a4a8', 0.6);
        p.path('M18 24 L16 20 L19 20 L21 24 Z', 'silver', { sw: 0.7 });
        p.path('M25 33 Q25 38 28 37', 'none', { sw: 1 });
      });
      return;
    }
    // Broom-handle Mauser.
    p.group('rotate(-16 32 32)', () => {
      p.path('M12 30 L20 30 L18 49 Q17 53 12.5 52.5 Q9 52 9 48 Z', l.a ?? 'walnut');
      for (let k = 0; k < 6; k++) p.line(`M${11 + k * 0.4} ${33 + k * 3}L${18.5 - k * 0.2} ${33 + k * 3}`, '#2a160a', 0.6, 0.6);
      p.circle(12, 53, 1.6, 'none', { sw: 0.9 });
      p.rect(11, 23, 24, 8, 1.5, 'blued');
      p.rect(24, 30.5, 8, 10, 1, 'blued');
      for (const y of [33, 35.5, 38]) p.line(`M25 ${y}L31 ${y}`, '#8a98a8', 0.5, 0.6);
      p.rect(34, 24.2, 25, 3.4, 1, 'blued');
      p.rect(56, 22.6, 1.4, 1.8, 0.4, 'blued', { sw: 0.5 });
      p.hi('M12 24 L58 25', 0.6, 0.6);
      p.circle(12, 21.5, 2, 'blued', { sw: 0.7 });
      p.path('M20 31 Q20 37 25 36', 'none', { sw: 1 });
    });
  },

  dynamite(p) {
    for (const [x, r] of [[24, -8], [31, -2], [38, 6], [44, 12]] as const) {
      p.group(`rotate(${r} ${x} 40)`, () => {
        p.rect(x - 3.2, 14, 6.4, 26, 2.5, 'red');
        p.hi(`M${x - 1.6} 16 L${x - 1.6} 36`, 0.7, 0.5);
        p.line(`M${x} 14 q1 -5 -2 -7`, '#3a2a1a', 1);
      });
    }
    p.glow(21, 7, 7, '#ffcc55', 0.95);
    p.sparkle(21, 7, 3, '#fff2b0');
    p.path('M12 32 Q32 28 52 32 L49 58 Q32 61 15 58 Z', 'canvas');
    p.path('M12 32 Q32 28 52 32 L50 40 Q32 37 14 40 Z', 'khaki', { sw: 0.9 });
    p.rect(29, 37, 6, 7, 1, 'brass', { sw: 0.8 });
    p.line('M14 46 Q32 44 50 46', '#6a5a38', 0.6, 0.6);
    p.line('M8 30 Q16 20 20 32M56 30 Q48 20 44 32', '#5a4a2a', 1.4);
  },

  // ── shields ──
  targe(p, l) {
    p.circle(32, 33, 25, l.m ?? 'leather');
    p.circle(32, 33, 21, 'none', { sw: 0.7, stroke: '#2a1608' });
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      p.line(`M${32 + Math.cos(a) * 8} ${33 + Math.sin(a) * 8}L${32 + Math.cos(a) * 20} ${33 + Math.sin(a) * 20}`, '#2a1608', 0.7, 0.5);
    }
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      p.circle(+(32 + Math.cos(a) * 22.6).toFixed(1), +(33 + Math.sin(a) * 22.6).toFixed(1), 1.2, l.a ?? 'brass', { sw: 0.4 });
    }
    p.circle(32, 33, 7, l.a ?? 'brass');
    p.hi('M27.5 30 a5.5 5.5 0 0 1 6 -3', 1, 0.8);
    p.hi('M14 24 a20 20 0 0 1 12 -10', 1, 0.3);
  },

  coilshield(p) {
    p.circle(32, 33, 25, 'steel');
    let d = 'M32 33';
    for (let k = 0; k < 60; k++) {
      const a = k * 0.42;
      const r = 3 + k * 0.29;
      d += `L${(32 + Math.cos(a) * r).toFixed(1)} ${(33 + Math.sin(a) * r).toFixed(1)}`;
    }
    p.line(d, '#5a2a10', 2.2).line(d, '#d98a50', 1.2);
    p.circle(32, 33, 5.5, 'glass');
    p.glow(32, 33, 9, '#a8eaff', 0.95);
    for (const [x, y] of [[8, 18], [56, 22], [50, 56], [10, 50]]) p.line(`M${x} ${y} l${x < 32 ? -3 : 3} -2 l1 3 l${x < 32 ? -3 : 3} -2`, '#bff4ff', 1, 0.9);
  },

  boudicca(p) {
    p.glow(32, 32, 26, '#ffcf6a', 0.4);
    p.path('M22 5 Q32 2 42 5 Q46 8 45 14 L45 50 Q46 56 42 59 Q32 62 22 59 Q18 56 19 50 L19 14 Q18 8 22 5 Z', 'bronze');
    for (const y of [14, 32, 50]) {
      p.circle(32, y, 6.5, 'bronze');
      p.circle(32, y, 3.4, 'bronze');
      p.circle(32, y, 1.4, 'crimson', { sw: 0.5 });
    }
    p.line('M25 20 Q32 26 39 20M25 44 Q32 38 39 44', '#4e3010', 1, 0.8);
    for (const [x, y] of [[23.5, 9], [40.5, 9], [23.5, 55], [40.5, 55]]) p.circle(x, y, 1.2, 'crimson', { sw: 0.4 });
    p.hi('M21 12 L21 48', 1, 0.45);
  },

  // ── books and papers ──
  book(p, l) {
    const v = l.v ?? '';
    p.path('M18 9 L48 7 L50 53 L20 57 Z', 'paper');
    for (let k = 0; k < 7; k++) p.line(`M${48 + k * 0.25} ${10 + k * 6}L${49.5} ${10 + k * 6 - 0.3}`, '#8a7a56', 0.4, 0.8);
    p.path('M13 10 L45 7 L46 53 L15 57 Z', l.m ?? 'darkleather');
    p.path('M13 10 L17 9.5 L19 56.5 L15 57 Z', l.m ?? 'darkleather', { sw: 0.8 });
    p.line('M17.5 9.8 L19.2 56.5', '#000000', 0.8, 0.45);
    p.hi('M14 11 L15.6 55.5', 0.6, 0.35);
    for (const y of [17, 47]) p.line(`M14 ${y} L18 ${y - 0.3}`, MATS[l.a ?? 'gold'][1], 1.2);
    if (v === 'iron') {
      for (const [x, y] of [[19, 10], [43, 8], [44, 51], [19, 55]]) p.path(`M${x - 3} ${y - 3}l6 0l0 6l-6 0Z`, 'iron', { sw: 0.7 });
      p.rect(29, 15, 4, 32, 0.5, 'iron', { sw: 0.7 });
      p.rect(22, 27, 18, 4, 0.5, 'iron', { sw: 0.7 });
      for (const [x, y] of [[31, 17], [31, 45], [24, 29], [38, 29]]) p.circle(x, y, 0.9, 'steel', { sw: 0.3 });
    } else if (v === 'atlas') {
      p.circle(31, 30, 10, 'none', { sw: 1.2, stroke: '#e0b850' });
      p.ellipse(31, 30, 4.5, 10, 'none', { sw: 0.7, stroke: '#e0b850' });
      p.line('M21 30 L41 30M23 24 L39 24M23 36 L39 36', '#e0b850', 0.7);
      p.circle(31, 30, 3, '#140c06', { sw: 0.6, stroke: '#e0b850' });
      p.line('M22 47 L40 46', '#e0b850', 1);
    } else {
      // Pentacle in a circle.
      p.circle(30.5, 31, 9.5, 'none', { sw: 1, stroke: '#d8b04a' });
      const pts = [0, 1, 2, 3, 4].map((k) => [30.5 + Math.sin((k * 4 * Math.PI) / 5) * 9, 31 - Math.cos((k * 4 * Math.PI) / 5) * 9]);
      p.line(`M${pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`, '#d8b04a', 0.9);
      p.glow(30.5, 31, 6, '#ff7040', 0.5);
    }
    // Clasp.
    p.path('M41 26 L52 25 L52 32 L41 33 Z', l.a ?? 'brass', { sw: 0.8 });
    p.circle(48, 28.8, 1.2, 'iron', { sw: 0.4 });
  },

  leaves(p) {
    p.glow(32, 30, 22, '#a0303a', 0.35);
    const sheet = (t: string, m: string) => p.group(t, () => {
      p.path('M18 8 L46 10 L45 15 L47 22 L44 30 L46 40 L44 56 L17 54 L19 46 L16 38 L19 28 L17 18 Z', m);
      for (let k = 0; k < 9; k++) {
        let d = `M21 ${15 + k * 4.4}`;
        for (let j = 0; j < 7; j++) d += `l${2 + ((k * 7 + j) % 3) * 0.6} ${((k + j) % 2 ? -1 : 1) * 0.8}`;
        p.line(d, '#6a1218', 0.7, 0.75);
      }
    });
    sheet('rotate(-14 32 32) translate(-3 1)', 'vellum');
    sheet('rotate(6 32 32) translate(3 0)', 'vellum');
    sheet('rotate(-3 32 32)', 'paper');
    p.circle(31, 34, 3.5, 'none', { sw: 0.8, stroke: '#6a1218' });
    p.line('M10 44 Q32 50 54 40', '#5a3a1a', 1.6);
  },

  maps(p) {
    p.group('rotate(-8 32 32)', () => {
      p.path('M8 18 L22 14 L36 18 L52 14 L54 48 L38 52 L24 48 L10 52 Z', 'paper');
      p.path('M22 14 L24 48 L10 52 L8 18 Z', 'vellum', { sw: 0.8 });
      p.path('M36 18 L38 52 L24 48 L22 14 Z', 'paper', { sw: 0.8 });
      for (let k = 0; k < 5; k++) p.line(`M${12 + k * 2} ${24 + k * 3} q8 -6 14 2 q8 6 22 -3`, '#8a6a3a', 0.5, 0.6);
      p.line('M14 44 Q20 30 28 34 T46 22', '#b02818', 1.1, 0.9, 'stroke-dasharray="2 1.5"');
      p.path('M45 20 l2 2 l-2 2 l-2 -2 Z', '#b02818', { sw: 0.4 });
      p.line('M40 40 L50 40M45 35 L45 45', '#2a2216', 0.6, 0.8);
    });
    p.path('M38 50 L56 34 L58 36 L40 52 Z', 'amber', { sw: 0.7 });
    p.path('M38 50 L40 52 L36.5 53.5 Z', 'wood', { sw: 0.5 });
  },

  planchette(p) {
    p.glow(32, 14, 14, '#c8e0ff', 0.6);
    p.line('M32 22 C26 18 38 14 32 10 C27 6 34 3 30 1', '#dfefff', 1.2, 0.7);
    p.path('M32 58 C22 52 8 44 10 32 C12 22 24 20 32 28 C40 20 52 22 54 32 C56 44 42 52 32 58 Z', 'wood', { t: 'translate(0 2)' });
    p.hi('M13 33 C14 25 23 23 30 29', 0.8, 0.4);
    p.circle(32, 44, 5.5, 'brass');
    p.circle(32, 44, 3.8, 'glass', { sw: 0.7 });
    p.hi('M30 42.5 a2 2 0 0 1 2.5 -1', 0.8, 0.9);
    for (const [x, y] of [[18, 31], [46, 31]]) p.circle(x, y, 1.6, 'ivory', { sw: 0.6 });
    p.line('M20 38 q4 -3 6 0M38 38 q4 -3 6 0', '#5a3a1a', 0.6, 0.7);
  },

  // ── head ──
  tophat(p, l) {
    p.ellipse(32, 50, 25, 7.5, l.m ?? 'black');
    p.path('M18 49 L20 12 Q32 8 44 12 L46 49 Q32 54 18 49 Z', l.m ?? 'black');
    p.ellipse(32, 12, 12, 3.4, l.m ?? 'black');
    p.path('M18.5 40 Q32 44 45.5 40 L46 47 Q32 51 18 47 Z', 'felt');
    p.hi('M24 14 L23 39', 2, 0.25);
    p.hi('M27 14 L26.4 38', 0.6, 0.45);
    p.hi('M10 50 Q20 56 32 56.5', 0.7, 0.3);
  },

  bowler(p, l) {
    p.path('M6 46 Q8 40 18 42 Q32 45 46 42 Q56 40 58 46 Q58 52 32 54 Q6 52 6 46 Z', l.m ?? 'black');
    p.path('M14 44 Q12 20 32 18 Q52 20 50 44 Q32 49 14 44 Z', l.m ?? 'black');
    p.path('M14 40 Q32 45 50 40 L50 44 Q32 49 14 44 Z', 'felt');
    p.hi('M20 28 Q24 21 32 20', 1.4, 0.3);
    p.hi('M9 46 Q20 50 32 50.5', 0.7, 0.4);
    if (l.a) p.line('M8 47 Q32 55 56 47', MATS[l.a][1], 0.9, 0.8);
  },

  kepi(p) {
    p.group('rotate(-8 32 34)', () => {
      p.path('M16 48 L21 14 Q32 10 43 13 L47 48 Q32 52 16 48 Z', 'white');
      p.ellipse(32, 13.5, 11, 3.4, 'white', { t: 'rotate(5 32 13.5)' });
      p.hi('M24 16 L20 44', 1.6, 0.45);
      p.path('M17 38 Q32 42 46 38 L47 48 Q32 52 16 48 Z', 'navy');
      p.line('M18.5 27 Q32 30.5 45 27', '#b02818', 1, 0.9);
      p.path('M15 47 Q22 56 36 57 Q46 57 50 50 Q42 53 32 52 Q22 51 15 47 Z', 'black');
      p.hi('M22 53 Q32 56 44 54', 0.7, 0.6);
      p.circle(32, 33, 2.8, 'brass', { sw: 0.6 });
      p.path('M30.4 31 Q32 25.5 33.6 31 Z', '#e85020', { sw: 0.4 });
      p.rect(16.5, 44, 30, 1.6, 0.4, 'gold', { sw: 0.3 });
    });
  },

  deerstalker(p) {
    const tw = p.def((id) => `<pattern id="${id}" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="4" fill="#8e7c56"/><path d="M0 0H4M0 2H4" stroke="#5e4e32" stroke-width="0.6"/><path d="M1 0V4M3 0V4" stroke="#b4a27a" stroke-width="0.5" opacity="0.8"/></pattern>`);
    p.path('M8 40 Q10 34 18 36 L46 36 Q54 34 56 40 Q48 44 32 44 Q16 44 8 40 Z', tw);
    p.path('M14 38 Q12 16 32 14 Q52 16 50 38 Q32 42 14 38 Z', tw);
    p.path('M14 38 Q32 42 50 38 L52 42 Q48 46 32 46 Q16 46 12 42 Z', tw);
    p.path('M15 38 Q13 46 17 52 Q22 52 23 44 Z', tw);
    p.path('M49 38 Q51 46 47 52 Q42 52 41 44 Z', tw);
    p.line('M32 14 L32 40M23 16 Q21 26 22 39M41 16 Q43 26 42 39', '#3a301e', 0.6, 0.7);
    p.circle(32, 14, 2, 'tweed', { sw: 0.6 });
    p.line('M22 18 q10 -4 20 0', '#3a301e', 0.8, 0.9);
    p.path('M28 13 q4 -4 8 0', 'none', { sw: 0.9 });
    p.hi('M19 25 Q22 18 29 16', 1, 0.3);
  },

  pith(p, l) {
    p.path('M4 44 Q12 36 22 38 L42 38 Q52 36 60 44 Q48 50 32 50 Q16 50 4 44 Z', l.m ?? 'white');
    p.path('M12 40 Q12 14 32 12 Q52 14 52 40 Q32 45 12 40 Z', l.m ?? 'white');
    p.path('M12.5 34 Q32 39 51.5 34 L52 40 Q32 45 12 40 Z', 'khaki');
    for (let k = 0; k < 6; k++) p.line(`M${15 + k * 6.5} ${35.5 + Math.sin(k) * 0.6}l2 4`, '#6a5a38', 0.5, 0.7);
    p.line('M32 12 Q30 24 32 37M22 15 Q19 26 21 37M42 15 Q45 26 43 37', '#a49a7a', 0.5, 0.6);
    p.circle(32, 12, 2.4, l.a ?? 'brass', { sw: 0.7 });
    p.hi('M17 28 Q20 17 30 14.5', 1.2, 0.5);
  },

  pickelhaube(p) {
    p.path('M10 44 Q8 50 22 50 L32 46 Z', 'black');
    p.path('M13 42 Q12 18 32 16 Q52 18 51 42 Q32 47 13 42 Z', 'black');
    p.path('M50 40 Q56 44 56 48 Q50 46 44 44 Z', 'black');
    p.path('M26 16 Q32 13 38 16 L36 18 L28 18 Z', 'brass', { sw: 0.8 });
    p.path('M29.5 16 L32 2 L34.5 16 Z', 'brass');
    p.hi('M31.5 4 L30.5 15', 0.6, 0.8);
    p.path('M24 24 Q32 21 40 24 L39 36 Q32 41 25 36 Z', 'brass');
    p.path('M28 28 L32 25 L36 28 L34 33 L32 31 L30 33 Z', 'brass', { sw: 0.6 });
    p.line('M14 42 Q20 50 30 50', '#c39440', 2, 0.9);
    p.line('M14 42 Q20 50 30 50', INK, 0.6, 0.6, 'stroke-dasharray="1 1.4"');
    p.circle(13.5, 41.5, 2, 'brass', { sw: 0.6 });
    p.hi('M18 30 Q20 21 27 18', 1.4, 0.35);
  },

  goggles(p) {
    p.path('M4 34 Q10 46 22 40 M42 40 Q54 46 60 34', 'none', { sw: 5 }).line('M4 34 Q10 46 22 40 M42 40 Q54 46 60 34', '#5a3a1e', 3.4);
    for (const x of [21, 43]) {
      p.circle(x, 34, 11, 'brass');
      p.circle(x, 34, 8, 'smoke', { sw: 0.9 });
      p.hi(`M${x - 5} 30 a6 6 0 0 1 5 -3`, 1.2, 0.7);
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        p.circle(+(x + Math.cos(a) * 9.5).toFixed(1), +(34 + Math.sin(a) * 9.5).toFixed(1), 0.6, 'iron', { sw: 0.3 });
      }
    }
    p.path('M30 32 Q32 29 34 32 L34 36 Q32 34 30 36 Z', 'brass', { sw: 0.8 });
  },

  monocle(p) {
    p.line('M44 46 C52 52 44 58 38 56 C30 54 34 60 28 62', '#e0b850', 1.1);
    p.line('M44 46 C52 52 44 58 38 56 C30 54 34 60 28 62', INK, 0.4, 0.6, 'stroke-dasharray="1 1"');
    p.glow(30, 28, 24, '#a080ff', 0.6);
    p.circle(30, 28, 19, 'gold', { sw: 1.2 });
    p.circle(30, 28, 15.5, 'aether', { sw: 1, op: 0.9 });
    let d = 'M30 28';
    for (let k = 0; k < 40; k++) {
      const a = k * 0.45;
      const r = k * 0.32;
      d += `L${(30 + Math.cos(a) * r).toFixed(1)} ${(28 + Math.sin(a) * r).toFixed(1)}`;
    }
    p.line(d, '#ffffff', 0.7, 0.45);
    p.hi('M20 22 a12 12 0 0 1 9 -8', 1.6, 0.8);
    p.circle(43.5, 43, 2.2, 'gold', { sw: 0.7 });
  },

  mask(p) {
    p.path('M10 22 Q12 6 32 5 Q52 6 54 22 L58 50 Q46 46 44 40 L20 40 Q18 46 6 50 Z', 'lapis');
    for (let k = 0; k < 6; k++) p.line(`M${11 - k * 0.8} ${26 + k * 4}L${20} ${24 + k * 3}M${53 + k * 0.8} ${26 + k * 4}L${44} ${24 + k * 3}`, '#f0c040', 1.4, 0.9);
    p.path('M18 16 Q32 8 46 16 Q48 34 44 44 Q38 56 32 57 Q26 56 20 44 Q16 34 18 16 Z', 'gold');
    p.path('M22 26 Q26 23 30 26 Q26 28 22 26 Z M34 26 Q38 23 42 26 Q38 28 34 26 Z', '#1a1008', { sw: 0.6 });
    p.line('M21 22 Q26 19 30 22M34 22 Q38 19 43 22', '#1a1008', 1);
    p.line('M32 28 L30 37 Q32 38.5 34 37', '#6e4a08', 0.9);
    p.path('M27 43 Q32 46 37 43 Q32 44.5 27 43 Z', '#8a3a18', { sw: 0.7 });
    p.path('M30 50 L34 50 L33.5 58 L30.5 58 Z', 'gold', { sw: 0.8 });
    p.hi('M23 18 Q21 30 24 40', 1.4, 0.5);
  },

  crown(p) {
    p.glow(32, 30, 28, '#ffe08a', 0.5);
    p.path('M14 30 Q32 18 50 30 L48 46 L16 46 Z', 'velvet');
    p.path('M12 46 L10 22 L18 32 L24 18 L32 30 L40 18 L46 32 L54 22 L52 46 Z', 'gold');
    p.rect(11, 44, 42, 9, 2, 'gold');
    for (const [x, y] of [[10, 22], [24, 18], [40, 18], [54, 22]]) p.circle(x, y, 1.8, 'gold', { sw: 0.6 });
    p.path('M30.5 10 L33.5 10 L33.5 14 L37 14 L37 17 L33.5 17 L33.5 24 L30.5 24 L30.5 17 L27 17 L27 14 L30.5 14 Z', 'gold', { sw: 0.8 });
    for (const [x, m] of [[19, 'sapphire'], [32, 'ruby'], [45, 'emerald']] as const) p.ellipse(x, 48.5, x === 32 ? 3.2 : 2.4, 2.4, m, { sw: 0.6 });
    for (const x of [25.5, 38.5]) p.circle(x, 48.5, 1.3, 'ivory', { sw: 0.4 });
    p.circle(32, 36, 2.6, 'ruby', { sw: 0.6 });
    p.hi('M14 46 L13 28', 0.8, 0.6);
    p.sparkle(45, 47, 3);
  },

  // ── body ──
  coat(p, l) {
    const v = l.v ?? '';
    const m = l.m ?? 'navy';
    const long = v === 'jacket' ? 0 : 1;
    const hem = 46 + long * 12;
    p.path(`M18 10 Q12 12 8 18 L4 ${36 + long * 6} L10 ${38 + long * 6} L14 26 L14 ${hem - 2} Q32 ${hem + 2} 50 ${hem - 2} L50 26 L54 ${38 + long * 6} L60 ${36 + long * 6} L56 18 Q52 12 46 10 L38 8 Q32 12 26 8 Z`, m);
    p.line(`M32 12 L32 ${hem}`, '#000000', 0.8, 0.5);
    p.path('M26 8 Q32 12 38 8 L36 22 L32 28 L28 22 Z', v === 'cassock' ? 'white' : v === 'jacket' ? 'fur' : v === 'robe' ? 'purple' : m, { sw: 0.9 });
    if (v === 'cassock') {
      p.path('M26 8 Q32 12 38 8 L37.5 11 Q32 15 26.5 11 Z', 'black', { sw: 0.6 });
      for (let k = 0; k < 9; k++) p.circle(32.8, 17 + k * 4.2, 0.8, 'black', { sw: 0.3, stroke: '#666' });
      p.path('M14 34 Q32 38 50 34 L50 38 Q32 42 14 38 Z', 'purple', { sw: 0.7 });
    } else if (v === 'robe') {
      p.circle(24, 22, 5, 'none', { sw: 0.9, stroke: '#d8dce0' });
      p.line('M21 22 L27 22M24 19 L24 25M21.5 19.5 L26.5 24.5', '#d8dce0', 0.6);
      p.line(`M14.5 ${hem - 4} Q32 ${hem} 49.5 ${hem - 4}`, '#d8dce0', 1.2, 0.9);
      p.line('M5 39 L9.5 40.5M55 39 L59 37.5', '#d8dce0', 1, 0.9);
    } else if (v === 'jacket') {
      p.path('M22 10 L26 8 L28 22 L22 28 Z M42 10 L38 8 L36 22 L42 28 Z', 'fur', { sw: 0.8 });
      p.rect(14, 40, 36, 4, 1, 'darkleather', { sw: 0.8 });
      p.rect(30, 39.5, 4, 5, 0.6, 'brass', { sw: 0.5 });
      p.line('M20 30 L20 37M44 30 L44 37', '#2a160a', 0.7, 0.6);
    } else {
      for (let k = 0; k < 5; k++) for (const x of [27, 37]) p.circle(x, 20 + k * 6, 1.3, l.a ?? 'brass', { sw: 0.4 });
      if (v === 'greatcoat') {
        for (const [x, s] of [[13, 1], [51, -1]] as const) p.path(`M${x - 4 * s} 11 L${x + 4 * s} 10 L${x + 5 * s} 15 L${x - 5 * s} 16 Z`, l.a ?? 'brass', { sw: 0.7 });
        p.line(`M16 ${hem - 12} L48 ${hem - 12}`, '#000', 0.6, 0.4);
      }
    }
    p.hi('M12 16 Q8 26 7 36', 1, 0.3);
    p.hi('M16 14 L16 40', 0.8, 0.25);
  },

  cuirass(p, l) {
    const v = l.v ?? '';
    if (v === 'mail') {
      const ring = p.def((id) => `<pattern id="${id}" width="3" height="3" patternUnits="userSpaceOnUse"><rect width="3" height="3" fill="#3a4044"/><circle cx="1.5" cy="1.5" r="1.05" fill="none" stroke="#c4ccd2" stroke-width="0.55"/><circle cx="0" cy="0" r="1.05" fill="none" stroke="#8e989e" stroke-width="0.5"/><circle cx="3" cy="3" r="1.05" fill="none" stroke="#8e989e" stroke-width="0.5"/></pattern>`);
      p.path('M18 8 L26 8 L32 26 L38 8 L46 8 Q50 18 50 26 L52 54 Q42 58 32 56 Q22 58 12 54 L14 26 Q14 18 18 8 Z', ring);
      p.path('M18 8 L26 8 L32 26 L38 8 L46 8 Q50 18 50 26 L52 54 Q42 58 32 56 Q22 58 12 54 L14 26 Q14 18 18 8 Z', 'none', { sw: 1.2 });
      p.path('M26 8 L32 26 L38 8 L36 8 L32 21 L28 8 Z', 'darkleather', { sw: 0.6 });
      for (let k = 0; k < 4; k++) p.circle(32, 30 + k * 6, 1.3, 'brass', { sw: 0.4 });
      p.path('M14 40 L22 40 L22 44 L14 44 Z M42 40 L50 40 L50 44 L42 44 Z', 'darkleather', { sw: 0.6 });
      return;
    }
    if (v === 'lamellar') {
      p.path('M16 8 L48 8 L52 20 L52 56 Q32 60 12 56 L12 20 Z', 'darkleather');
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
        const x = 13 + c * 4.9;
        const y = 12 + r * 5.6;
        p.rect(x, y, 4.4, 5.2, 1.4, r % 2 ? 'bronze' : 'brass', { sw: 0.45 });
      }
      p.line('M13 22.5 L52 22.5M13 34 L52 34M13 45 L52 45', '#a01818', 0.8, 0.9);
      p.path('M22 4 L42 4 L44 10 L20 10 Z', 'red', { sw: 0.8 });
      return;
    }
    p.path('M14 10 Q20 6 26 9 Q32 12 38 9 Q44 6 50 10 L52 18 Q50 22 50 30 Q52 44 48 54 Q32 60 16 54 Q12 44 14 30 Q14 22 12 18 Z', l.m ?? 'steel');
    p.line('M32 12 Q34 32 32 56', '#3a4248', 0.9, 0.6);
    p.line('M16 40 Q32 46 48 40', '#3a4248', 0.8, 0.6);
    p.hi('M18 16 Q16 30 19 46', 1.6, 0.4);
    p.hi('M27 14 Q30 30 29 50', 0.8, 0.4);
    for (const [x, y] of [[17, 12], [47, 12], [18, 50], [46, 50]]) p.circle(x, y, 1, 'brass', { sw: 0.4 });
    if (v === 'clockwork') {
      const gear = (cx: number, cy: number, r: number, n: number) => {
        let d = '';
        for (let k = 0; k < n * 2; k++) {
          const a = (k / (n * 2)) * Math.PI * 2;
          const rr = k % 2 ? r : r * 0.78;
          d += `${k ? 'L' : 'M'}${(cx + Math.cos(a) * rr).toFixed(1)} ${(cy + Math.sin(a) * rr).toFixed(1)}`;
        }
        p.path(d + 'Z', 'brass', { sw: 0.7 });
        p.circle(cx, cy, r * 0.32, 'steel', { sw: 0.5 });
      };
      gear(25, 28, 7, 10);
      gear(37, 36, 5.5, 8);
      gear(30, 45, 4, 7);
      p.rect(42, 20, 5, 12, 1.5, 'copper', { sw: 0.6 });
    }
  },

  wrappings(p) {
    p.ellipse(28, 38, 18, 16, 'linen');
    for (let k = 0; k < 6; k++) p.ellipse(28, 38, 18 - k * 3, 16 - k * 2.7, 'none', { sw: 0.6, stroke: '#7a6a44' });
    p.ellipse(28, 38, 2.5, 2.2, '#3a2e1a', { sw: 0.5 });
    p.path('M44 32 Q54 30 56 20 Q58 12 52 8 L49 10 Q53 14 51 20 Q49 27 42 28 Z', 'linen');
    p.line('M50 10 l2 -3M52 9 l3 -1', '#7a6a44', 0.6);
    p.line('M14 26 Q22 18 34 22', '#ffffff', 0.9, 0.4);
    for (const [x, y] of [[20, 44], [34, 30], [38, 46]]) p.circle(x, y, 1.6, '#6a5a2a', { op: 0.35, sw: 0 });
  },

  wings(p) {
    for (const s of [-1, 1]) {
      const X = (x: number) => 32 + s * x;
      const d = `M${X(3)} 30 L${X(26)} 8 Q${X(30)} 18 ${X(29)} 24 Q${X(31)} 30 ${X(28)} 36 Q${X(29)} 44 ${X(22)} 48 Q${X(16)} 46 ${X(12)} 50 Q${X(8)} 44 ${X(3)} 40 Z`;
      p.path(d, 'linen');
      for (const [x, y] of [[26, 8], [29, 24], [28, 36], [22, 48], [12, 50]]) p.line(`M${X(3)} 34 L${X(x)} ${y}`, '#4a3a22', 1, 0.9);
    }
    p.rect(28, 24, 8, 20, 2, 'walnut');
    p.line('M18 52 Q32 46 46 52', '#4a3a22', 1.2);
    p.hi('M8 12 Q20 16 30 28', 0.8, 0.4);
  },

  // ── feet ──
  boots(p, l) {
    const v = l.v ?? '';
    const tall = v === 'climbing' || v === 'galoshes' || v === 'puttees' ? 0 : 1;
    const m = l.m ?? 'black';
    const boot = (dx: number, dy: number, back: boolean) => {
      p.group(`translate(${dx} ${dy})`, () => {
        const top = tall ? 6 : v === 'galoshes' ? 32 : 22;
        if (v === 'puttees') {
          p.path('M17 6 L29 6 L30 30 L16 30 Z', 'khaki');
          for (let k = 0; k < 7; k++) p.line(`M16.5 ${9 + k * 3.4}L29.5 ${7 + k * 3.4}`, '#5e5030', 0.7, 0.8);
        }
        const d = v === 'galoshes'
          ? `M14 ${top} L30 ${top} Q31 40 34 42 Q44 44 48 49 L48 53 L12 53 Q11 44 14 ${top} Z`
          : `M15 ${top} L30 ${top} L30 ${tall ? 38 : 36} Q32 42 40 43 Q48 45 49 50 L49 53 L12 53 L13 44 Z`;
        p.path(d, back ? m : m, { op: back ? 0.85 : 1 });
        p.path('M11.5 52 L49.5 52 L49.5 55 L11 55 Z', v === 'galoshes' ? 'rubber' : 'darkleather', { sw: 0.8 });
        p.path('M11 52 L19 52 L19 57 L11.5 57 Z', 'darkleather', { sw: 0.8 });
        if (tall) p.hi('M17 9 L17 40', 1.4, back ? 0.2 : 0.45);
        if (v === 'hessian') {
          p.path(`M15 ${top} L22.5 ${top + 6} L30 ${top} Z`, '#1a1a20', { sw: 0.8 });
          p.line(`M22.5 ${top + 6} L22.5 ${top + 12}`, '#e0b040', 0.9);
          p.path(`M21 ${top + 12} L24 ${top + 12} L25 ${top + 16} L20 ${top + 16} Z`, 'gold', { sw: 0.5 });
        }
        if (v === 'riding') {
          p.rect(14.5, 8, 16, 4, 1, 'leather', { sw: 0.7 });
          p.line('M12 46 L6 45', '#c6cacf', 1.6);
          p.circle(5.5, 45, 2, 'silver', { sw: 0.5 });
        }
        if (v === 'league') {
          for (const y of [18, 28, 38]) {
            p.rect(13.8, y, 17, 3, 0.8, 'darkleather', { sw: 0.6 });
            p.rect(24, y - 0.5, 4, 4, 0.6, 'silver', { sw: 0.5 });
          }
        }
        if (v === 'climbing' || v === 'puttees') {
          for (let k = 0; k < 4; k++) p.line(`M24 ${top + 4 + k * 4} L32 ${top + 6 + k * 4}`, '#e8dcc0', 0.7, 0.9);
          for (let k = 0; k < 8; k++) p.circle(14 + k * 4.6, 56.2, 0.7, 'steel', { sw: 0.3 });
        }
        if (v === 'galoshes') {
          p.rect(24, 34, 6, 4, 0.8, 'brass', { sw: 0.5 });
          p.hi('M16 36 Q30 44 46 48', 0.8, 0.5);
        }
        if (v === 'piston') {
          p.path('M13 6 L32 6 Q34 20 31 36 L14 36 Q12 20 13 6 Z', 'brass');
          p.rect(31, 8, 5, 24, 1.5, 'steel', { sw: 0.7 });
          p.rect(32.2, 4, 2.6, 6, 0.6, 'steel', { sw: 0.5 });
          p.line('M14 16 L31 16M14 26 L31 26', '#6a4814', 0.7, 0.8);
          p.line('M36 14 Q42 16 40 24', '#c06c38', 1.6);
          p.hi('M16 8 L15.5 34', 1, 0.5);
        }
      });
    };
    if (v === 'league') p.glow(32, 34, 28, '#b8a4ff', 0.5);
    boot(-6, -2, true);
    boot(6, 4, false);
    if (v === 'league') {
      p.sparkle(50, 22, 3, '#efe8ff');
      p.sparkle(8, 40, 2.2, '#efe8ff');
    }
  },

  // ── neck ──
  gorget(p) {
    p.line('M8 8 Q32 24 56 8', '#2a3a6a', 1.6);
    p.path('M8 18 Q32 30 56 18 Q54 46 32 50 Q10 46 8 18 Z', 'brass');
    p.path('M14 23 Q32 33 50 23 Q48 41 32 44 Q16 41 14 23 Z', 'none', { sw: 0.6, stroke: '#6a4814' });
    p.path('M26 30 L38 30 L36 39 L28 39 Z', 'silver', { sw: 0.6 });
    p.line('M29 34 q3 -3 6 0M30 36.5 L34 36.5', '#5a6066', 0.7);
    for (const x of [8, 56]) {
      p.circle(x, 18, 4.5, 'navy', { sw: 0.8 });
      p.circle(x, 18, 1.6, 'brass', { sw: 0.4 });
    }
    p.path('M43 38 l2 3 l-3 1 Z', '#000', { op: 0.6, sw: 0 });
    p.hi('M12 22 Q18 38 30 46', 1.2, 0.5);
  },

  amulet(p, l) {
    const v = l.v ?? '';
    const chain = v === 'medal' ? '' : 'M14 4 Q12 22 32 22 Q52 22 50 4';
    if (chain) {
      p.line(chain, v === 'cord' ? '#4a2a14' : MATS[l.a ?? 'gold'][1], v === 'cord' ? 1.4 : 1.2);
      if (v !== 'cord') p.line(chain, INK, 0.4, 0.6, 'stroke-dasharray="1.2 1"');
    }
    const m = l.m ?? 'gold';
    if (l.aura) p.glow(32, 40, 22, l.aura, 0.6);
    switch (v) {
      case 'ankh':
        p.path('M32 22 Q22 22 23 31 Q24 37 29 38.5 L19 38.5 L19 44 L29 44 L29 60 L35 60 L35 44 L45 44 L45 38.5 L35 38.5 Q40 37 41 31 Q42 22 32 22 Z M32 27 Q37 27 36.5 31.5 Q36 35 32 36 Q28 35 27.5 31.5 Q27 27 32 27 Z', m, { t: 'translate(0 0)' });
        p.line('M32 46 L32 58', '#2a4cc0', 2);
        p.hi('M24 31 Q25 25 30 23.5', 0.8, 0.7);
        break;
      case 'sign':
        p.circle(32, 40, 14, m);
        p.circle(32, 40, 11, 'obsidian', { sw: 0.8 });
        p.line('M27 32 Q35 33 31 38 Q26 43 34 45 M31 38 Q38 37 39 44 M31 38 Q24 36 24 44 M34 45 Q36 50 31 49', '#f0d040', 1.3);
        p.glow(32, 40, 10, '#f0d040', 0.4);
        break;
      case 'locket':
        p.ellipse(32, 41, 11, 14, m);
        p.ellipse(32, 41, 8, 11, 'none', { sw: 0.6, stroke: '#5a6066' });
        p.line('M27 35 q5 -4 10 0 q-5 4 -10 0M27 47 q5 4 10 0', '#6a7076', 0.7, 0.8);
        p.circle(32, 41, 1.8, 'garnet', { sw: 0.4 });
        p.circle(32, 26.5, 1.8, m, { sw: 0.6 });
        p.hi('M24 36 Q25 30 30 28', 1, 0.7);
        break;
      case 'spiral': {
        p.circle(32, 40, 14, m);
        p.circle(32, 40, 11.5, 'white', { sw: 0.7 });
        let d = 'M32 40';
        for (let k = 0; k < 46; k++) {
          const a = k * 0.42;
          const r = k * 0.24;
          d += `L${(32 + Math.cos(a) * r).toFixed(1)} ${(40 + Math.sin(a) * r).toFixed(1)}`;
        }
        p.line(d, '#14101c', 1.6);
        break;
      }
      case 'scarab':
        p.path('M24 28 L20 24M40 28 L44 24M22 38 L16 38M42 38 L48 38M23 47 L18 52M41 47 L46 52', 'none', { sw: 1.4 });
        p.line('M24 28 L20 24M40 28 L44 24M22 38 L16 38M42 38 L48 38M23 47 L18 52M41 47 L46 52', '#8a6a20', 1.2);
        p.ellipse(32, 30, 6, 4.5, m === 'gold' ? 'jade' : m);
        p.ellipse(32, 42, 10, 12, 'jade');
        p.line('M32 31 L32 54', '#0e3a22', 1);
        p.line('M24 36 Q32 32 40 36', '#0e3a22', 0.7, 0.7);
        p.hi('M25 38 Q26 33 30 32', 1, 0.6);
        p.circle(32, 23.5, 1.8, 'gold', { sw: 0.5 });
        break;
      case 'eye':
        p.path('M12 38 Q32 22 52 38 Q32 50 12 38 Z', m);
        p.path('M17 38 Q32 28 47 38 Q32 46 17 38 Z', 'white', { sw: 0.7 });
        p.circle(32, 37.5, 5.5, 'lapis', { sw: 0.8 });
        p.circle(32, 37.5, 2.4, '#06081a', { sw: 0 });
        p.path('M12 30 Q32 18 52 28 L52 31 Q32 22 12 33 Z', 'lapis', { sw: 0.7 });
        p.path('M28 44 L26 56 Q24 60 20 58 L22 56 Q24 54 24 50 L25 44 Z', m, { sw: 0.8 });
        p.path('M38 44 Q46 46 46 54 Q42 56 42 52 Q42 48 36 46 Z', m, { sw: 0.8 });
        p.hi('M30 35 a2 2 0 0 1 2 -1.5', 0.8, 0.9);
        break;
      case 'vial':
        p.rect(28, 24, 8, 5, 1.2, 'wood', { sw: 0.7 });
        p.path('M27 29 L37 29 L37 34 Q44 38 44 48 Q44 60 32 60 Q20 60 20 48 Q20 38 27 34 Z', 'glass', { op: 0.95 });
        p.path('M21 46 Q32 42 43 46 Q44 59 32 59 Q20 59 21 46 Z', '#4ad04a', { op: 0.85, sw: 0 });
        p.glow(32, 50, 12, '#7aff6a', 0.6);
        for (const [x, y, r] of [[28, 52, 1.4], [35, 49, 1], [31, 47, 0.8]]) p.circle(x, y, r, '#c8ffb8', { sw: 0, op: 0.9 });
        p.hi('M24 42 Q24 52 27 56', 1.2, 0.7);
        break;
      case 'medal':
        p.path('M22 4 L42 4 L42 26 L22 26 Z', 'red');
        p.path('M27 4 L37 4 L37 26 L27 26 Z', 'navy', { sw: 0.6 });
        p.line('M29.5 4 L29.5 26M34.5 4 L34.5 26', '#e8e0c8', 1);
        for (const y of [11, 18]) p.rect(20, y, 24, 3.6, 0.8, 'silver', { sw: 0.6 });
        p.circle(32, 42, 12, l.m ?? 'silver');
        p.circle(32, 42, 9, 'none', { sw: 0.6, stroke: '#5a6066' });
        p.path('M32 35 L34 40 L39 40 L35 43 L36.5 48 L32 45 L27.5 48 L29 43 L25 40 L30 40 Z', 'silver', { sw: 0.5 });
        p.rect(30, 26, 4, 5, 1, 'silver', { sw: 0.5 });
        break;
      default:
        p.circle(32, 40, 10, m);
    }
  },

  // ── rings ──
  ring(p, l) {
    const v = l.v ?? '';
    const m = l.m ?? 'gold';
    if (l.aura) p.glow(32, 32, 24, l.aura, 0.55);
    const op = v === 'gyges' ? 0.75 : 1;
    p.path('M32 22 C48 22 52 34 50 42 C48 52 38 56 32 56 C26 56 16 52 14 42 C12 34 16 22 32 22 Z M32 30 C22 30 21 37 22 42 C23 47 28 49 32 49 C36 49 41 47 42 42 C43 37 42 30 32 30 Z', m, { op });
    p.hi('M17 40 C16 32 22 25 30 24', 1, 0.6);
    switch (v) {
      case 'signet':
        p.ellipse(32, 22, 10, 6, m);
        p.ellipse(32, 21.5, 7.5, 4.3, m, { sw: 0.6 });
        p.line('M28 21 q4 -3 8 0M30 23 L34 23M32 19 L32 24', '#6e4a08', 0.7, 0.9);
        break;
      case 'stone':
      case 'gyges':
        p.path('M24 22 L28 16 L36 16 L40 22 L36 27 L28 27 Z', m, { op });
        p.path('M26 21.5 L29.5 15 L34.5 15 L38 21.5 L34.5 26 L29.5 26 Z', l.g ?? 'ruby', { sw: 0.7 });
        p.line('M29.5 15 L32 21.5 L34.5 15M26 21.5 L38 21.5M32 21.5 L29.5 26M32 21.5 L34.5 26', '#ffffff', 0.4, 0.6);
        p.sparkle(35, 17, 2.4);
        break;
      case 'garnet':
        p.ellipse(32, 22, 8.5, 6.5, 'gold');
        p.ellipse(32, 22, 6.4, 4.6, 'garnet', { sw: 0.6 });
        p.hi('M28.5 20.5 a4 3 0 0 1 3 -1.5', 0.8, 0.8);
        for (const a of [-2.4, -0.8, 0.8, 2.4]) p.line(`M${32 + Math.sin(a) * 17} ${40 - Math.cos(a) * 15}l1 1.5`, '#e0b040', 0.6, 0.8);
        break;
      case 'regimental':
        p.ellipse(32, 22, 9.5, 6.5, 'gold');
        p.ellipse(32, 22, 7.2, 4.8, 'navy', { sw: 0.6 });
        p.path('M32 18.5 L34 22 L32 25.5 L30 22 Z', 'red', { sw: 0.4 });
        p.line('M27 22 L37 22', '#e0b040', 0.6);
        break;
      case 'vril':
        p.glow(32, 39, 22, '#70e0ff', 0.6);
        p.line('M20 34 Q32 28 44 34M19 44 Q32 52 45 44', '#ffffff', 0.7, 0.8);
        break;
      case 'iron':
        for (let k = 0; k < 7; k++) {
          const a = -1.2 + k * 0.4;
          p.line(`M${32 + Math.sin(a) * 15.5} ${40 + Math.cos(a) * 13}l0.3 2.2`, '#d0ccc4', 0.6, 0.7);
        }
        break;
      case 'orrery':
        p.circle(32, 21, 4, 'ivory', { sw: 0.6 });
        p.ellipse(32, 21, 12, 4, 'none', { sw: 0.8, stroke: '#c6cacf', t: 'rotate(-14 32 21)' });
        p.ellipse(32, 21, 9, 7, 'none', { sw: 0.6, stroke: '#9ea4aa', t: 'rotate(30 32 21)' });
        for (const [x, y, c] of [[21, 23, 'ruby'], [42, 17.5, 'sapphire'], [36, 27, 'emerald'], [26, 15, 'gold']] as const) p.circle(x, y, 1.6, c, { sw: 0.4 });
        break;
    }
  },

  // ── curios ──
  trapezohedron(p) {
    p.glow(32, 26, 22, '#ff3040', 0.55);
    for (const x of [22, 32, 42]) p.line(`M${x} 38 L${x + (32 - x) * 0.3} 56`, '#6a6a72', 1.4);
    p.path('M14 56 L50 56 L46 60 L18 60 Z', 'iron', { sw: 0.8 });
    p.path('M32 6 L46 18 L44 34 L32 42 L20 34 L18 18 Z', 'obsidian');
    p.path('M32 6 L46 18 L32 24 Z', '#4a3a5a', { sw: 0.6 });
    p.path('M32 6 L18 18 L32 24 Z', '#2a2236', { sw: 0.6 });
    p.path('M18 18 L32 24 L20 34 Z', '#120c18', { sw: 0.6 });
    p.path('M46 18 L32 24 L44 34 Z', '#3a2c48', { sw: 0.6 });
    p.path('M20 34 L32 24 L32 42 Z', '#1a1224', { sw: 0.6 });
    p.path('M44 34 L32 24 L32 42 Z', '#0a060e', { sw: 0.6 });
    p.line('M24 20 L30 30 L28 36M38 14 L36 26 L41 30', '#ff3040', 0.8, 0.9);
    p.hi('M32 7 L44 17.5', 0.7, 0.6);
  },

  watch(p, l) {
    p.line('M32 10 C40 2 52 4 54 12 C56 20 50 24 56 30', MATS[l.m ?? 'gold'][1], 1.3);
    p.line('M32 10 C40 2 52 4 54 12 C56 20 50 24 56 30', INK, 0.4, 0.6, 'stroke-dasharray="1.2 1"');
    p.circle(32, 10, 3.5, 'none', { sw: 2.2, stroke: MATS[l.m ?? 'gold'][2] });
    p.rect(29.5, 12, 5, 5, 1.2, l.m ?? 'gold', { sw: 0.8 });
    p.circle(32, 37, 21, l.m ?? 'gold');
    p.circle(32, 37, 17, 'ivory', { sw: 0.8 });
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      p.line(`M${32 + Math.sin(a) * 14} ${37 - Math.cos(a) * 14}L${32 + Math.sin(a) * (k % 3 ? 15.5 : 12.5)} ${37 - Math.cos(a) * (k % 3 ? 15.5 : 12.5)}`, '#1a1008', k % 3 ? 0.7 : 1.3);
    }
    p.line('M32 37 L32 26M32 37 L39 41', '#1a1008', 1.2);
    p.circle(32, 37, 1.2, '#1a1008', { sw: 0 });
    p.circle(32, 46, 3, 'none', { sw: 0.4, stroke: '#6a5a40' });
    p.hi('M16 30 a17 17 0 0 1 10 -10', 1.4, 0.7);
  },

  telescope(p) {
    p.group('rotate(-36 32 32)', () => {
      p.rect(2, 26, 22, 12, 2, 'darkleather');
      for (const x of [6, 10, 14, 18]) p.line(`M${x} 26.5L${x} 37.5`, '#000', 0.6, 0.5);
      p.rect(23, 27, 16, 10, 1.5, 'brass');
      p.rect(38, 28, 14, 8, 1.2, 'brass');
      p.rect(51, 29, 11, 6, 1, 'brass');
      p.rect(0, 25, 4, 14, 1, 'brass', { sw: 0.8 });
      for (const x of [23, 38, 51]) p.rect(x - 1.2, x === 23 ? 26 : x === 38 ? 27 : 28, 2.4, x === 23 ? 12 : x === 38 ? 10 : 8, 0.6, 'brass', { sw: 0.6 });
      p.hi('M24 29 L62 30.5', 0.9, 0.6);
      p.ellipse(62.5, 32, 1, 3, 'glass', { sw: 0.5 });
    });
  },

  flask(p, l) {
    const m = l.m ?? 'silver';
    p.rect(27, 6, 10, 7, 1.5, m);
    for (let k = 0; k < 4; k++) p.line(`M${28 + k * 2.6} 6.5L${28 + k * 2.6} 12.5`, '#000', 0.5, 0.35);
    p.rect(29, 12, 6, 4, 0.8, m, { sw: 0.8 });
    p.path('M14 20 Q32 12 50 20 L52 50 Q32 60 12 50 Z', m);
    if (l.v === 'leather') {
      p.path('M13 34 Q32 40 51 34 L52 50 Q32 60 12 50 Z', 'leather');
      for (let k = 0; k < 9; k++) p.line(`M${15 + k * 4.3} ${36 + Math.sin(k / 2.6) * 1.5}l0 2`, '#e8d8b0', 0.6, 0.8);
    } else {
      p.path('M22 26 Q32 22 42 26 L42 38 Q32 42 22 38 Z', 'none', { sw: 0.7, stroke: '#7a8086' });
      p.line('M26 30 q6 4 12 0M27 34 L37 34', '#7a8086', 0.6, 0.9);
    }
    p.hi('M17 22 Q15 34 16 46', 1.6, 0.55);
  },

  phial(p) {
    p.glow(32, 38, 24, '#a080ff', 0.75);
    p.rect(27, 6, 10, 7, 1.5, 'crimson');
    p.path('M26 12 L38 12 L37 15 L27 15 Z', 'crimson', { sw: 0.7 });
    p.path('M28 15 L36 15 L36 26 Q46 32 46 44 Q46 58 32 58 Q18 58 18 44 Q18 32 28 26 Z', 'glass', { op: 0.9 });
    p.path('M19 40 Q32 36 45 40 Q46 57 32 57 Q18 57 19 40 Z', 'aether', { sw: 0, op: 0.95 });
    p.line('M22 46 Q28 40 32 48 T42 44', '#ffffff', 0.8, 0.7);
    p.sparkle(26, 50, 2.2);
    p.sparkle(38, 46, 1.6);
    p.hi('M22 34 Q20 44 23 52', 1.4, 0.8);
  },

  barometer(p) {
    p.circle(32, 34, 22, 'brass');
    p.circle(32, 34, 18, 'ivory', { sw: 0.8 });
    for (let k = 0; k <= 20; k++) {
      const a = -2.3 + (k / 20) * 4.6;
      p.line(`M${32 + Math.sin(a) * 15} ${34 - Math.cos(a) * 15}L${32 + Math.sin(a) * (k % 5 ? 16.5 : 13)} ${34 - Math.cos(a) * (k % 5 ? 16.5 : 13)}`, '#1a1008', k % 5 ? 0.5 : 0.9);
    }
    p.line('M20 42 Q32 48 44 42', '#8a2a18', 0.8, 0.8);
    p.line('M32 34 L22 24', '#1a1008', 1.3);
    p.line('M32 34 L40 22', '#b02818', 0.9);
    p.circle(32, 34, 2, 'brass', { sw: 0.5 });
    p.rect(28, 8, 8, 6, 1.5, 'brass', { sw: 0.8 });
    p.circle(32, 7, 3, 'none', { sw: 1.6, stroke: '#7a5518' });
    p.hi('M15 27 a18 18 0 0 1 10 -10', 1.4, 0.5);
  },

  diamond(p) {
    p.glow(32, 30, 28, '#ffffff', 0.55);
    p.ellipse(32, 54, 20, 5, 'velvet');
    p.path('M14 24 L22 12 L42 12 L50 24 L32 52 Z', 'diamond');
    p.path('M14 24 L50 24', 'none', { sw: 0.8 });
    p.line('M22 12 L27 24 L32 12 L37 24 L42 12M14 24 L32 52 L27 24M50 24 L32 52 L37 24', '#6c8aa4', 0.6, 0.9);
    p.path('M22 12 L27 24 L14 24 Z', '#ffffff', { sw: 0.4, op: 0.7 });
    p.path('M42 12 L50 24 L37 24 Z', '#a8c4dc', { sw: 0.4, op: 0.8 });
    p.path('M27 24 L32 52 L37 24 Z', '#ffffff', { sw: 0.4, op: 0.5 });
    p.sparkle(22, 14, 4);
    p.sparkle(44, 30, 3);
    p.sparkle(30, 40, 2.2);
  },

  compass(p) {
    p.circle(32, 33, 23, 'brass');
    p.circle(32, 33, 19, 'verdigris', { sw: 0.8 });
    p.circle(32, 33, 19, '#0e2a2a', { op: 0.35, sw: 0 });
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      p.line(`M${32 + Math.cos(a) * 15} ${33 + Math.sin(a) * 15}L${32 + Math.cos(a) * 17.5} ${33 + Math.sin(a) * 17.5}`, '#e0d8a8', k % 4 ? 0.5 : 1);
    }
    p.path('M32 16 L35 30 L48 33 L35 36 L32 50 L29 36 L16 33 L29 30 Z', 'ivory', { sw: 0.6 });
    p.path('M32 16 L35 30 L32 33 L29 30 Z', 'red', { sw: 0.5 });
    let d = 'M32 33';
    for (let k = 0; k < 28; k++) {
      const a = k * 0.4;
      const r = 0.6 + k * 0.14;
      d += `L${(32 + Math.cos(a) * r).toFixed(1)} ${(33 + Math.sin(a) * r).toFixed(1)}`;
    }
    p.line(d, '#6a4814', 0.8);
    p.rect(28.5, 6, 7, 5, 1.5, 'brass', { sw: 0.8 });
    p.hi('M15 25 a19 19 0 0 1 11 -10', 1.4, 0.6);
  },

  antikythera(p) {
    p.glow(32, 32, 26, '#a8d8b8', 0.35);
    p.path('M10 18 L24 8 L44 10 L56 24 L52 46 L38 56 L18 52 L8 36 Z', 'verdigris');
    const gear = (cx: number, cy: number, r: number, n: number, m: string) => {
      let d = '';
      for (let k = 0; k < n * 2; k++) {
        const a = (k / (n * 2)) * Math.PI * 2;
        const rr = k % 2 ? r : r * 0.84;
        d += `${k ? 'L' : 'M'}${(cx + Math.cos(a) * rr).toFixed(1)} ${(cy + Math.sin(a) * rr).toFixed(1)}`;
      }
      p.path(d + 'Z', m, { sw: 0.6 });
      p.circle(cx, cy, r * 0.62, 'none', { sw: 0.5, stroke: '#1e3e30' });
      p.line(`M${cx - r * 0.6} ${cy}L${cx + r * 0.6} ${cy}M${cx} ${cy - r * 0.6}L${cx} ${cy + r * 0.6}`, '#1e3e30', 0.7, 0.8);
    };
    gear(28, 30, 14, 24, 'bronze');
    gear(45, 40, 8, 14, 'bronze');
    gear(20, 46, 6, 11, 'verdigris');
    for (const [x, y] of [[14, 22], [40, 18], [36, 50], [48, 26]]) p.circle(x, y, 2.5, '#5aa888', { sw: 0, op: 0.6 });
    p.line('M12 38 L18 36 L16 30M50 18 L46 22', '#1e3e30', 0.7, 0.8);
  },
};

/** Each item's shape and materials. */
const LOOKS: Record<string, Look> = {
  wellington_sabre: { s: 'sabre', a: 'brass', v: 'knot' },
  brass_gorget: { s: 'gorget' },
  hessian_boots: { s: 'boots', m: 'black', v: 'hessian' },
  aether_monocle: { s: 'monocle' },
  orrery_ring: { s: 'ring', m: 'silver', v: 'orrery' },
  society_robe: { s: 'coat', m: 'black', v: 'robe' },
  pith_helmet: { s: 'pith', m: 'white' },
  elephant_gun: { s: 'rifle', v: 'express', a: 'walnut' },
  seven_league_boots: { s: 'boots', m: 'darkleather', v: 'league' },
  ankh_of_thoth: { s: 'amulet', v: 'ankh', m: 'gold', a: 'gold' },
  death_mask: { s: 'mask' },
  mummy_linen: { s: 'wrappings' },
  trapezohedron: { s: 'trapezohedron' },
  yellow_sign: { s: 'amulet', v: 'sign', m: 'gold' },
  necronomicon_leaves: { s: 'leaves' },
  galvanic_gauntlet: { s: 'gauntlet', m: 'steel' },
  clockwork_cuirass: { s: 'cuirass', m: 'steel', v: 'clockwork' },
  piston_greaves: { s: 'boots', m: 'black', v: 'piston' },
  webley: { s: 'revolver', a: 'walnut' },
  sword_cane: { s: 'sword', v: 'cane', a: 'silver' },
  lee_metford: { s: 'rifle', v: 'bolt', a: 'wood' },
  shashka: { s: 'sabre', v: 'shashka', a: 'silver' },
  mauser_c96: { s: 'pistol', a: 'walnut' },
  vril_rod: { s: 'rod', m: 'silver', a: 'brass' },
  excalibur_replica: { s: 'sword', a: 'gold', g: 'ruby', aura: '#9ac8ff' },
  buckler: { s: 'targe', m: 'leather', a: 'brass' },
  tesla_shield: { s: 'coilshield' },
  derringer: { s: 'pistol', v: 'derringer' },
  grimoire: { s: 'book', m: 'crimson', a: 'brass' },
  top_hat: { s: 'tophat', m: 'black' },
  goggles: { s: 'goggles' },
  pickelhaube: { s: 'pickelhaube' },
  greatcoat: { s: 'coat', m: 'khaki', a: 'brass', v: 'greatcoat' },
  chainmail_vest: { s: 'cuirass', v: 'mail' },
  riding_boots: { s: 'boots', m: 'leather', v: 'riding' },
  climbing_boots: { s: 'boots', m: 'leather', v: 'climbing' },
  locket: { s: 'amulet', v: 'locket', m: 'silver', a: 'silver' },
  mesmeric_pendant: { s: 'amulet', v: 'spiral', m: 'silver', a: 'silver' },
  signet_ring: { s: 'ring', m: 'gold', v: 'signet' },
  vril_ring: { s: 'ring', m: 'vril', v: 'vril' },
  ring_of_iron: { s: 'ring', m: 'iron', v: 'iron' },
  ring_of_gyges: { s: 'ring', m: 'gold', v: 'gyges', g: 'diamond', aura: '#fff0b0' },
  pocket_watch: { s: 'watch', m: 'gold' },
  telescope: { s: 'telescope' },
  laudanum_flask: { s: 'flask', m: 'silver' },
  brandy_flask: { s: 'flask', m: 'pewter', v: 'leather' },
  atlas_hollow: { s: 'book', m: 'navy', a: 'gold', v: 'atlas' },
  phial_of_aether: { s: 'phial' },
  bowler: { s: 'bowler', m: 'black', a: 'steel' },
  kepi: { s: 'kepi' },
  deerstalker: { s: 'deerstalker' },
  cassock: { s: 'coat', m: 'black', v: 'cassock' },
  flying_jacket: { s: 'coat', m: 'leather', v: 'jacket' },
  lamellar: { s: 'cuirass', v: 'lamellar' },
  dynamite: { s: 'dynamite' },
  psalter: { s: 'book', m: 'darkleather', a: 'iron', v: 'iron' },
  planchette: { s: 'planchette' },
  cavalry_sabre: { s: 'sabre', a: 'steel' },
  martini_henry: { s: 'rifle', v: 'lever', a: 'walnut' },
  tulwar: { s: 'sabre', v: 'tulwar', a: 'gold' },
  puttees: { s: 'boots', m: 'darkleather', v: 'puttees' },
  galoshes: { s: 'boots', m: 'rubber', v: 'galoshes' },
  campaign_medal: { s: 'amulet', v: 'medal', m: 'silver' },
  scarab: { s: 'amulet', v: 'scarab', m: 'jade', a: 'gold' },
  garnet_ring: { s: 'ring', m: 'black', v: 'garnet' },
  regimental_ring: { s: 'ring', m: 'gold', v: 'regimental' },
  barometer: { s: 'barometer' },
  cartes: { s: 'maps' },
  koh_i_noor: { s: 'diamond' },
  holy_lance: { s: 'lance', m: 'iron' },
  nemo_compass: { s: 'compass' },
  teleforce: { s: 'teleforce' },
  antikythera: { s: 'antikythera' },
  prester_crown: { s: 'crown' },
  jekyll_tincture: { s: 'amulet', v: 'vial', a: 'silver' },
  boudicca_shield: { s: 'boudicca' },
  lilienthal_wings: { s: 'wings' },
  eye_of_horus: { s: 'amulet', v: 'eye', m: 'gold', a: 'gold', aura: '#ffd060' },
};

/** A look for any item not listed: by its slot. */
const BY_SLOT: Record<string, Look> = {
  head: { s: 'bowler' }, body: { s: 'coat' }, weapon: { s: 'sabre' }, offhand: { s: 'targe' }, feet: { s: 'boots' }, neck: { s: 'amulet', v: 'locket' }, ring: { s: 'ring', v: 'stone' }, trinket: { s: 'watch' },
};

/** The plate an item sits on, framed in the colour of its rarity. */
function plate(rarity: Rarity): string {
  const c = RARITY[rarity].color;
  const studs = rarity >= 4 ? [[5, 5], [59, 5], [5, 59], [59, 59]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.6" fill="${c}" stroke="${INK}" stroke-width="0.6"/>`).join('') : '';
  return `<radialGradient id="plate" cx="0.42" cy="0.36" r="0.75"><stop offset="0" stop-color="#3b332a"/><stop offset="0.7" stop-color="#1c1813"/><stop offset="1" stop-color="#0d0b08"/></radialGradient>
<radialGradient id="halo"><stop offset="0" stop-color="${c}" stop-opacity="${rarity >= 5 ? 0.42 : rarity >= 3 ? 0.18 : 0.08}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>
<filter id="drop" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="1.2" dy="1.8" stdDeviation="1.1" flood-color="#000" flood-opacity="0.7"/></filter>
</defs><rect x="0.8" y="0.8" width="62.4" height="62.4" rx="7" fill="url(#plate)" stroke="${c}" stroke-opacity="0.85" stroke-width="1.4"/>
<rect x="3.2" y="3.2" width="57.6" height="57.6" rx="5" fill="none" stroke="${rarity >= 4 ? c : '#ffffff'}" stroke-opacity="${rarity >= 4 ? 0.45 : 0.07}" stroke-width="0.8"/>${studs}
<circle cx="32" cy="32" r="30" fill="url(#halo)"/>`;
}

const cache = new Map<string, string>();

/** The item's picture as SVG markup (on its plate, or bare). */
export function itemSvg(id: string, withPlate = true): string {
  const d = itemDef(id);
  const look = LOOKS[id] ?? BY_SLOT[d.slot];
  const pen = new Pen();
  (SHAPES[look.s] ?? SHAPES.watch)(pen, look);
  const body = `<g filter="url(#drop)" transform="translate(32 32) scale(${withPlate ? 0.86 : 1}) translate(-32 -32)">${pen.out.join('')}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs>${pen.gradients()}${withPlate ? plate(d.rarity) : '<filter id="drop" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="1" dy="1.5" stdDeviation="1" flood-color="#000" flood-opacity="0.6"/></filter></defs>'}${body}</svg>`;
}

/** The item's picture as a data URL (cached). */
export function itemImage(id: string, withPlate = true): string {
  const key = `${id}:${withPlate ? 1 : 0}`;
  let url = cache.get(key);
  if (!url) {
    url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(itemSvg(id, withPlate))}`;
    cache.set(key, url);
  }
  return url;
}

/** An <img> of the item, `size` pixels square. */
export function itemIcon(id: string, size = 40, cls = ''): HTMLImageElement {
  const img = document.createElement('img');
  img.src = itemImage(id);
  img.width = size;
  img.height = size;
  img.alt = '';
  img.className = `item-icon ${cls}`.trim();
  img.draggable = false;
  return img;
}

/** The same, as HTML for tooltips. */
export function itemIconHtml(id: string, size = 64, style = ''): string {
  return `<img class="item-icon" src="${itemImage(id)}" width="${size}" height="${size}" alt="" style="${style}">`;
}

/** Every item that has a look of its own (for tests). */
export const ITEM_LOOK_IDS = Object.keys(LOOKS);
