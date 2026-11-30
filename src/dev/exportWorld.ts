/**
 * Bakes the fixed world of Empire mode (run by tools/build_empire_world.cjs
 * in a browser): the provinces, lanes, Rifts and homelands, the borders and
 * lettering of each sheet, and a painted image of each sheet, so that play
 * never has to generate or paint the map.
 */
import { buildWorld } from '../core/empire';
import { EPLANES, sheetOf, simplify, type EPlane } from '../core/empireMap';
import { atlasArt, atlasBase, computeBorders } from '../ui/atlas';

const NS = 'http://www.w3.org/2000/svg';

async function rasterize(g: SVGGElement, plane: EPlane, scale: number): Promise<string> {
  const S = sheetOf(plane);
  const W = Math.round(S.w * scale);
  const H = Math.round(S.h * scale);
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('xmlns', NS);
  svg.setAttribute('width', String(W));
  svg.setAttribute('height', String(H));
  svg.setAttribute('viewBox', `${S.x} ${S.y} ${S.w} ${S.h}`);
  svg.appendChild(g);
  const xml = new XMLSerializer().serializeToString(svg);
  const img = new Image();
  img.src = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }));
  await img.decode();
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  c.getContext('2d')!.drawImage(img, 0, 0, W, H);
  return c.toDataURL('image/webp', 0.86);
}

export async function exportWorld(seed: number, name: string, scale = 1.6): Promise<{ json: string; images: string[] }> {
  const world = buildWorld(seed, name);
  const sheets = [];
  const images: string[] = [];
  for (const plane of EPLANES) {
    const art = atlasArt(seed, plane);
    images.push(await rasterize(atlasBase(seed, name, plane, 'raster'), plane, scale));
    sheets.push({
      image: `empire/plane${plane}.webp`,
      coast: art.coast,
      riverNames: art.riverNames,
      rangeNames: art.rangeNames,
      seaNames: art.seaNames,
      corners: art.corners,
      borders: computeBorders(seed, plane, world.provinces).map((l) => ({ ...l, pts: simplify(l.pts, 0.3) })),
    });
  }
  return { json: JSON.stringify({ world, sheets }), images };
}
