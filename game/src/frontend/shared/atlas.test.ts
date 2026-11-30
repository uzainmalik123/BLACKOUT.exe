// Trimmed glyph sprites (D-313): the box copied from a slot holds every visible pixel, with a clear margin round it.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { alphaBounds, trimBox } from './atlas';

const rgba = (w: number, h: number, on: [number, number][]): Uint8ClampedArray => {
  const d = new Uint8ClampedArray(w * h * 4);
  for (const [x, y] of on) d[(y * w + x) * 4 + 3] = 1;
  return d;
};

describe('alphaBounds', () => {
  it('finds the smallest box around every pixel with any alpha', () => {
    expect(alphaBounds(rgba(10, 8, [[3, 2], [6, 5], [4, 7]]), 10, 8)).toEqual({ x: 3, y: 2, w: 4, h: 6 });
    expect(alphaBounds(rgba(4, 4, [[0, 0]]), 4, 4)).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  });

  it('is null for a clear sprite', () => {
    expect(alphaBounds(rgba(5, 5, []), 5, 5)).toBeNull();
  });
});

describe('trimBox', () => {
  it('grows the visible box by the margin and stays inside the slot', () => {
    expect(trimBox({ x: 4, y: 7, w: 29, h: 32 }, 3, 37, 47)).toEqual({ x: 1, y: 4, w: 35, h: 38 });
    expect(trimBox({ x: 1, y: 1, w: 35, h: 45 }, 3, 37, 47)).toEqual({ x: 0, y: 0, w: 37, h: 47 });
  });

  it('keeps the whole slot when nothing is visible', () => {
    expect(trimBox(null, 3, 20, 30)).toEqual({ x: 0, y: 0, w: 20, h: 30 });
  });

  it('never drops a visible pixel, and keeps the margin clear wherever the slot allows', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 4, max: 60 }),
        fc.integer({ min: 4, max: 60 }),
        fc.array(fc.tuple(fc.nat(), fc.nat()), { minLength: 1, maxLength: 30 }),
        fc.integer({ min: 0, max: 5 }),
        (w, h, pts, margin) => {
          const on = pts.map(([x, y]) => [x % w, y % h] as [number, number]);
          const box = trimBox(alphaBounds(rgba(w, h, on), w, h), margin, w, h);
          expect(box.x).toBeGreaterThanOrEqual(0);
          expect(box.y).toBeGreaterThanOrEqual(0);
          expect(box.x + box.w).toBeLessThanOrEqual(w);
          expect(box.y + box.h).toBeLessThanOrEqual(h);
          for (const [x, y] of on) {
            expect(x - box.x).toBeGreaterThanOrEqual(Math.min(margin, x));
            expect(box.x + box.w - 1 - x).toBeGreaterThanOrEqual(Math.min(margin, w - 1 - x));
            expect(y - box.y).toBeGreaterThanOrEqual(Math.min(margin, y));
            expect(box.y + box.h - 1 - y).toBeGreaterThanOrEqual(Math.min(margin, h - 1 - y));
          }
        },
      ),
    );
  });
});
