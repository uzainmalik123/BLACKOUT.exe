// The menu's film grain, painted (D-315): the same jitter the stylesheet's `ms-grain` animation had.
import { describe, expect, it } from 'vitest';
import { GRAIN_OPACITY, GRAIN_SVG, GRAIN_TILE, grainOrigin } from './grain';

describe('the grain jitters as the stylesheet had it', () => {
  const W = 1000;
  const H = 500;

  it('starts 20% past the top left, then jumps by fractions of its 140% size each tenth of a second', () => {
    expect(grainOrigin(0, W, H, false)).toEqual({ x: -200, y: -100 });
    expect(grainOrigin(0.15, W, H, false)).toEqual({ x: -200 - 0.04 * 1400, y: -100 + 0.03 * 700 });
    expect(grainOrigin(0.25, W, H, false)).toEqual({ x: -200 + 0.03 * 1400, y: -100 - 0.05 * 700 });
    expect(grainOrigin(0.35, W, H, false)).toEqual({ x: -200 - 0.02 * 1400, y: -100 - 0.02 * 700 });
    expect(grainOrigin(0.45, W, H, false)).toEqual({ x: -200 + 0.05 * 1400, y: -100 + 0.04 * 700 });
    expect(grainOrigin(0.5, W, H, false)).toEqual(grainOrigin(0, W, H, false));
  });

  it('holds each position for its whole tenth of a second', () => {
    expect(grainOrigin(0.11, W, H, false)).toEqual(grainOrigin(0.1999, W, H, false));
  });

  it('stays put when motion is reduced', () => {
    expect(grainOrigin(0.37, W, H, true)).toEqual({ x: -200, y: -100 });
  });

  it('keeps the stylesheet’s tile and opacity', () => {
    expect(GRAIN_TILE).toBe(180);
    expect(GRAIN_OPACITY).toBe(0.06);
    expect(GRAIN_SVG).toContain("feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2'");
  });
});
