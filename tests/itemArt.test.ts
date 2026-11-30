import { describe, expect, it } from 'vitest';
import { ITEMS } from '../src/core/data/items';
import { ITEM_LOOK_IDS, itemSvg } from '../src/ui/itemArt';

/** Opening and closing tags pair up. */
function balanced(svg: string): boolean {
  const stack: string[] = [];
  for (const m of svg.matchAll(/<(\/?)([a-zA-Z]+)[^>]*?(\/?)>/g)) {
    const [, close, tag, self] = m;
    if (self) continue;
    if (close) {
      if (stack.pop() !== tag) return false;
    } else stack.push(tag);
  }
  return stack.length === 0;
}

describe('item pictures', () => {
  it('every item is drawn in a look of its own', () => {
    for (const id of Object.keys(ITEMS)) expect(ITEM_LOOK_IDS, id).toContain(id);
  });

  it('every picture is well-formed SVG with nothing missing', () => {
    for (const id of Object.keys(ITEMS)) {
      for (const plate of [true, false]) {
        const svg = itemSvg(id, plate);
        expect(svg, id).not.toMatch(/NaN|undefined|Infinity/);
        expect(balanced(svg), id).toBe(true);
        // Every gradient or pattern it refers to is defined.
        for (const [, ref] of svg.matchAll(/url\(#([\w-]+)\)/g)) expect(svg, `${id} → ${ref}`).toContain(`id="${ref}"`);
      }
    }
  });
});
