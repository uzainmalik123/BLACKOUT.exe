// The pure geometry behind the title screen's cheaper drawing (D-311, D-312, D-314): where pre-rendered rows land,
// which rows can use them, the scanlines' drift, the device-pixel tiles and the edge tints' bands.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SCAN_DRIFT, SCAN_PERIOD, TINT_EDGE_X, TINT_EDGE_Y, deviceTileSize, scanOffset, tintBands } from './overlays';
import { rowMode, rowPhase, rowThresholds, stripTop } from './strips';

const CH = [6.5, 7.74, 9.13, 11];
const DPR = [1, 1.25, 1.5, 2];

describe('a row stamped once lands where stamping each character would (D-311)', () => {
  it('on its own row, exactly: the strip is copied to a whole device pixel and carries the row’s sub-pixel phase', () => {
    for (const ch of CH)
      for (const dpr of DPR)
        for (let r = 0; r < 130; r++) {
          const half = 8;
          const top = stripTop(r, r, ch, dpr, half);
          expect(Number.isInteger(top)).toBe(true);
          // the character's centre in the strip is half + phase below its top
          expect(top + half + rowPhase(r, ch, dpr)).toBeCloseTo((r + 0.5) * ch * dpr, 9);
        }
  });

  it('on a neighbouring row (her breathing), within half a device pixel', () => {
    fc.assert(
      fc.property(fc.constantFrom(...CH), fc.constantFrom(...DPR), fc.integer({ min: 1, max: 128 }), fc.constantFrom(-1, 1), (ch, dpr, src, d) => {
        const row = src + d;
        const centre = stripTop(row, src, ch, dpr, 8) + 8 + rowPhase(src, ch, dpr);
        expect(Math.abs(centre - (row + 0.5) * ch * dpr)).toBeLessThanOrEqual(0.5 + 1e-9);
      }),
    );
  });

  it('phases are sub-pixel', () => {
    for (const ch of CH)
      for (const dpr of DPR)
        for (let r = 0; r < 50; r++) {
          expect(rowPhase(r, ch, dpr)).toBeGreaterThanOrEqual(0);
          expect(rowPhase(r, ch, dpr)).toBeLessThan(1);
        }
  });
});

describe('which rows can be copied whole while she assembles', () => {
  const thr = Float32Array.from([0.1, 0.5, 0.9, 0.2, 0.3, 0.4, 0.7, 0.8, 0.6]);
  const color = Int16Array.from([3, 3, -1, -1, -1, -1, 2, 2, 2]);
  const { min, max } = rowThresholds(thr, color, 3, 3);

  it('ignores empty cells and marks an empty row', () => {
    expect([min[0], max[0]]).toEqual([Math.fround(0.1), Math.fround(0.5)]);
    expect(min[1]).toBe(Infinity);
    expect(max[1]).toBe(-Infinity);
  });

  it('copies a row only when every cell in it shows, skips it when none does, and stamps it cell by cell between', () => {
    expect(rowMode(1.2, min[0]!, max[0]!)).toBe('strip');
    expect(rowMode(0.5, min[0]!, max[0]!)).toBe('strip'); // a cell shows when its threshold is at most the gate
    expect(rowMode(0.3, min[0]!, max[0]!)).toBe('live');
    expect(rowMode(0.05, min[0]!, max[0]!)).toBe('skip');
    expect(rowMode(5, min[1]!, max[1]!)).toBe('skip');
  });

  it('agrees with the per-cell rule for any gate', () => {
    fc.assert(
      fc.property(fc.array(fc.float({ min: 0, max: 1, noNaN: true }), { minLength: 1, maxLength: 20 }), fc.float({ min: Math.fround(-0.2), max: Math.fround(1.4), noNaN: true }), (ts, gate) => {
        const { min: lo, max: hi } = rowThresholds(Float32Array.from(ts), new Int16Array(ts.length), ts.length, 1);
        const shown = Array.from(Float32Array.from(ts)).filter((t) => !(t > gate)).length;
        const mode = rowMode(gate, lo[0]!, hi[0]!);
        expect(mode).toBe(shown === 0 ? 'skip' : shown === ts.length ? 'strip' : 'live');
      }),
    );
  });
});

describe('the scanlines drift as the stylesheet had them (D-314)', () => {
  it('20 css px a second, wrapping every 4 px, on whole device pixels', () => {
    expect(SCAN_DRIFT).toBe(20);
    expect(scanOffset(0, 1, false)).toBe(0);
    expect(scanOffset(0.1, 1, false)).toBe(2);
    expect(scanOffset(0.2, 1, false)).toBe(0);
    expect(scanOffset(0.15, 2, false)).toBe(3);
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1e4, noNaN: true }), fc.constantFrom(...DPR), (t, dpr) => {
        const o = scanOffset(t, dpr, false);
        expect(o).toBeGreaterThanOrEqual(0);
        expect(o).toBeLessThan(SCAN_PERIOD);
        expect(Number.isInteger(Math.round(o * dpr * 1e6) / 1e6)).toBe(true);
      }),
    );
  });

  it('stand still when motion is reduced', () => {
    expect(scanOffset(3.7, 2, true)).toBe(0);
  });
});

describe('device-pixel tiles', () => {
  it('exist only for whole device pixels', () => {
    expect(deviceTileSize(160, 1)).toBe(160);
    expect(deviceTileSize(160, 1.25)).toBe(200);
    expect(deviceTileSize(4, 1.5)).toBe(6);
    expect(deviceTileSize(4, 1.1)).toBeNull();
    expect(deviceTileSize(4, 0)).toBeNull();
  });
});

describe('the edge tints are copied in four bands', () => {
  it('cover every edge to the tints’ reach and nothing twice', () => {
    for (const [W, H, dpr] of [[1440, 900, 1], [1440, 900, 2], [1024, 640, 1.5], [400, 300, 1]] as const) {
      const Wd = W * dpr;
      const Hd = H * dpr;
      const bands = tintBands(Wd, Hd, dpr);
      const hit = (x: number, y: number) => bands.filter(([bx, by, bw, bh]) => x >= bx && x < bx + bw && y >= by && y < by + bh).length;
      for (let y = 0; y < Hd; y += 7)
        for (let x = 0; x < Wd; x += 7) {
          const n = hit(x, y);
          expect(n).toBeLessThanOrEqual(1);
          const nearEdge = y < TINT_EDGE_Y * dpr || y >= Hd - TINT_EDGE_Y * dpr || x < TINT_EDGE_X * dpr || x >= Wd - TINT_EDGE_X * dpr;
          if (nearEdge) expect(n).toBe(1);
        }
    }
  });
});
