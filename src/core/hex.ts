/**
 * Hex grid math. Pointy-top hexes, "odd-r" offset layout (odd rows shifted right).
 * Tiles are addressed by index = row * width + col.
 */

export const SQRT3 = Math.sqrt(3);
/** Distance from hex centre to corner in world units. */
export const HEX_SIZE = 1;

export interface Axial {
  q: number;
  r: number;
}

export function offsetToAxial(col: number, row: number): Axial {
  return { q: col - (row - (row & 1)) / 2, r: row };
}

export function axialToOffset(q: number, r: number): { col: number; row: number } {
  return { col: q + (r - (r & 1)) / 2, row: r };
}

export function axialDistance(a: Axial, b: Axial): number {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

/** Axial direction vectors, clockwise from east. */
export const AXIAL_DIRS: readonly Axial[] = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

/** World-space centre of a hex (x, z). y is up in the renderer. */
export function hexCenter(col: number, row: number): { x: number; z: number } {
  return {
    x: SQRT3 * HEX_SIZE * (col + 0.5 * (row & 1)),
    z: 1.5 * HEX_SIZE * row,
  };
}

/** Fractional axial from world, then cube-rounded to the containing hex. */
export function worldToAxial(x: number, z: number): Axial {
  const q = ((SQRT3 / 3) * x - (1 / 3) * z) / HEX_SIZE;
  const r = ((2 / 3) * z) / HEX_SIZE;
  return cubeRound(q, r);
}

export function cubeRound(fq: number, fr: number): Axial {
  const fs = -fq - fr;
  let q = Math.round(fq);
  let r = Math.round(fr);
  const s = Math.round(fs);
  const dq = Math.abs(q - fq);
  const dr = Math.abs(r - fr);
  const ds = Math.abs(s - fs);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  return { q, r };
}

/**
 * A rectangular grid of hexes. Cheap to construct; neighbour tables are cached
 * per (width, height) so many Grid instances share them.
 */
export class Grid {
  readonly width: number;
  readonly height: number;
  readonly size: number;
  private readonly nbr: Int32Array;

  private static cache = new Map<string, Int32Array>();

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.size = width * height;
    const key = `${width}x${height}`;
    let nbr = Grid.cache.get(key);
    if (!nbr) {
      nbr = new Int32Array(this.size * 6).fill(-1);
      for (let i = 0; i < this.size; i++) {
        const a = this.axial(i);
        for (let d = 0; d < 6; d++) {
          const dir = AXIAL_DIRS[d];
          nbr[i * 6 + d] = this.axialToIndex(a.q + dir.q, a.r + dir.r);
        }
      }
      Grid.cache.set(key, nbr);
    }
    this.nbr = nbr;
  }

  index(col: number, row: number): number {
    if (col < 0 || row < 0 || col >= this.width || row >= this.height) return -1;
    return row * this.width + col;
  }

  col(i: number): number {
    return i % this.width;
  }

  row(i: number): number {
    return Math.floor(i / this.width);
  }

  axial(i: number): Axial {
    return offsetToAxial(this.col(i), this.row(i));
  }

  axialToIndex(q: number, r: number): number {
    const o = axialToOffset(q, r);
    return this.index(o.col, o.row);
  }

  /** Neighbour index in direction d (0..5) or -1. */
  neighbor(i: number, d: number): number {
    return this.nbr[i * 6 + d];
  }

  neighbors(i: number): number[] {
    const out: number[] = [];
    for (let d = 0; d < 6; d++) {
      const n = this.nbr[i * 6 + d];
      if (n >= 0) out.push(n);
    }
    return out;
  }

  distance(a: number, b: number): number {
    return axialDistance(this.axial(a), this.axial(b));
  }

  /** All tile indices within `radius` of `center` (inclusive). */
  within(center: number, radius: number): number[] {
    const c = this.axial(center);
    const out: number[] = [];
    for (let dq = -radius; dq <= radius; dq++) {
      const lo = Math.max(-radius, -dq - radius);
      const hi = Math.min(radius, -dq + radius);
      for (let dr = lo; dr <= hi; dr++) {
        const idx = this.axialToIndex(c.q + dq, c.r + dr);
        if (idx >= 0) out.push(idx);
      }
    }
    return out;
  }

  /** Tiles at exactly `radius` from centre. */
  ring(center: number, radius: number): number[] {
    if (radius === 0) return [center];
    return this.within(center, radius).filter((i) => this.distance(center, i) === radius);
  }

  center(i: number): { x: number; z: number } {
    return hexCenter(this.col(i), this.row(i));
  }

  fromWorld(x: number, z: number): number {
    const a = worldToAxial(x, z);
    return this.axialToIndex(a.q, a.r);
  }

  /** Width/height of the map in world units (approximate bounding box). */
  worldWidth(): number {
    return SQRT3 * HEX_SIZE * (this.width + 0.5);
  }

  worldHeight(): number {
    return 1.5 * HEX_SIZE * (this.height - 1) + 2 * HEX_SIZE;
  }

  /** Hexes along a straight line from a to b (inclusive), for line-of-sight/tunnels. */
  line(a: number, b: number): number[] {
    const A = this.axial(a);
    const B = this.axial(b);
    const n = axialDistance(A, B);
    const out: number[] = [];
    for (let i = 0; i <= n; i++) {
      const t = n === 0 ? 0 : i / n;
      const h = cubeRound(A.q + (B.q - A.q) * t + 1e-6, A.r + (B.r - A.r) * t + 1e-6);
      const idx = this.axialToIndex(h.q, h.r);
      if (idx >= 0 && out[out.length - 1] !== idx) out.push(idx);
    }
    return out;
  }
}
