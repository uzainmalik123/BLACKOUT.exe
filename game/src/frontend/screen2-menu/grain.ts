// The menu's film grain (D-315): the same noise tile and jitter the stylesheet's `.ms-grain` had, painted on the
// transparent canvas above the forest instead of as one more full-screen layer over it. Firefox recomposited that
// layer on every frame, which by itself held the menu near 30 fps there.

/** The noise tile, as the stylesheet had it: 180 css px of grey fractal noise. */
export const GRAIN_SVG =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>";
export const GRAIN_TILE = 180;
export const GRAIN_OPACITY = 0.06;
/** `ms-grain`: five positions, each held for a tenth of a second, as fractions of the layer's own size. */
const STEPS: readonly (readonly [number, number])[] = [
  [0, 0],
  [-0.04, 0.03],
  [0.03, -0.05],
  [-0.02, -0.02],
  [0.05, 0.04],
];
const CYCLE = 0.5;

/**
 * Where the grain's tile starts at time `t` (s), in css px: the layer reached 20% past each edge (1.4 × the screen)
 * and jumped between five offsets of its own size every tenth of a second; it stood still when motion is reduced.
 */
export function grainOrigin(t: number, W: number, H: number, reducedMotion: boolean): { x: number; y: number } {
  const p = reducedMotion ? 0 : (((t % CYCLE) + CYCLE) % CYCLE) / CYCLE;
  const [fx, fy] = STEPS[Math.min(STEPS.length - 1, Math.floor(p * STEPS.length))]!;
  return { x: -0.2 * W + fx * 1.4 * W, y: -0.2 * H + fy * 1.4 * H };
}

/** The tile rasterized once at device resolution, as the page drew the background; null if it can't be. */
export async function grainTile(dpr: number): Promise<HTMLCanvasElement | null> {
  const img = new Image();
  img.src = GRAIN_SVG;
  try {
    await img.decode();
  } catch {
    return null;
  }
  const c = document.createElement('canvas');
  c.width = c.height = Math.round(GRAIN_TILE * dpr);
  const g = c.getContext('2d');
  if (!g) return null;
  g.drawImage(img, 0, 0, c.width, c.height);
  return c;
}
