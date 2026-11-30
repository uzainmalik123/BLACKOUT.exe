// The title screen's three cinematic overlays (the vignette, the drifting scanlines and the edge tints), painted on
// the scene's canvas instead of as three full-screen elements over it (D-314). Same values as the stylesheet had:
// Firefox recomposited those elements every frame the canvas changed, which cost more than the whole scene.

/** The scanlines' drift: 160 px every 8 s (the old `ts-scan-drift`), so 20 css px a second. */
export const SCAN_DRIFT = 20;
/** One scanline every 4 css px: 2 px clear, then 2 px of black at 0.14. */
export const SCAN_PERIOD = 4;

/**
 * How far down the scanlines have drifted at time `t` (s), in css px within one period, snapped to a whole device
 * pixel the way a background position is. Still when motion is reduced, as the stylesheet had it.
 */
export function scanOffset(t: number, dpr: number, reducedMotion: boolean): number {
  if (reducedMotion) return 0;
  const css = (((t * SCAN_DRIFT) % SCAN_PERIOD) + SCAN_PERIOD) % SCAN_PERIOD;
  return Math.floor(css * dpr) / dpr;
}

/**
 * One period of the scanlines, 1 px wide, at `scale` pixels per css px: hard-edged at whole device pixels, as the
 * stylesheet's gradient was. Used unscaled when `scale` is the dpr and the period is a whole number of device
 * pixels; otherwise the css-px tile (scale 1) is filled under the canvas's scale.
 */
export function scanTile(scale = 1): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 1;
  c.height = Math.round(SCAN_PERIOD * scale);
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = 'rgba(0, 0, 0, 0.14)';
    g.fillRect(0, 2 * scale, 1, 2 * scale);
  }
  return c;
}

/**
 * The deep vignette: `radial-gradient(ellipse 80% 80% at 50% 50%, transparent 30%, rgba(0,0,0,0.45) 70%,
 * rgba(0,0,0,0.88) 100%)`. It was blended with `multiply`, which over an opaque picture and in black is the same as
 * laying it over, so it is laid over. `g` is in css px.
 */
export function paintVignette(g: CanvasRenderingContext2D, W: number, H: number): void {
  const rx = W * 0.8;
  const ry = H * 0.8;
  g.save();
  g.translate(W / 2, H / 2);
  g.scale(1, ry / rx);
  const grad = g.createRadialGradient(0, 0, 0, 0, 0, rx);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  grad.addColorStop(0.3, 'rgba(0, 0, 0, 0)');
  grad.addColorStop(0.7, 'rgba(0, 0, 0, 0.45)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.88)');
  g.fillStyle = grad;
  const k = rx / ry;
  g.fillRect(-W / 2, (-H / 2) * k, W, H * k);
  g.restore();
}

/** An inset box shadow on the whole canvas, as CSS draws one: the outside of the box, moved, blurred, kept inside. */
function insetShadow(g: CanvasRenderingContext2D, Wd: number, Hd: number, dpr: number, dx: number, dy: number, blur: number, color: string): void {
  const reach = blur * dpr * 2 + 64;
  const away = Wd + Hd + reach * 4;
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.beginPath();
  g.rect(-reach - away, -reach, Wd + reach * 2, Hd + reach * 2);
  g.rect(dx * dpr - away, dy * dpr, Wd, Hd);
  g.fillStyle = '#000';
  g.shadowColor = color;
  // CSS's blur radius and the canvas's shadowBlur both mean a Gaussian of half that deviation
  g.shadowBlur = blur * dpr;
  g.shadowOffsetX = away;
  g.fill('evenodd');
  g.restore();
}

/**
 * The edge tints (`.ts-overlay-aberration`): a red hairline on the left, a green one on the right, a red glow from the
 * top and a dark one from the bottom, painted the way CSS stacks box shadows (the first listed on top). Device px.
 */
export function paintEdgeTints(g: CanvasRenderingContext2D, Wd: number, Hd: number, dpr: number): void {
  insetShadow(g, Wd, Hd, dpr, 0, -40, 60, 'rgba(10, 4, 4, 0.5)');
  insetShadow(g, Wd, Hd, dpr, 0, 40, 60, 'rgba(192, 18, 31, 0.07)');
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = 'rgba(38, 224, 122, 0.04)';
  g.fillRect(Wd - 2 * dpr, 0, 2 * dpr, Hd);
  g.fillStyle = 'rgba(192, 18, 31, 0.06)';
  g.fillRect(0, 0, 2 * dpr, Hd);
  g.restore();
}

/** css px from the top and bottom edges the tints can reach: the 40 px offset plus four deviations of the 60 px blur. */
export const TINT_EDGE_Y = 40 + 4 * 30;
/** css px from the left and right edges: the hairlines and four deviations of the blur leaking round the sides. */
export const TINT_EDGE_X = 4 * 30 + 2;

/**
 * The parts of the canvas the edge tints touch, as device-px rects [x, y, w, h]: a band along the top and the bottom,
 * then the left and right between them. Outside them the tints are fully clear, so only these are copied.
 */
export function tintBands(Wd: number, Hd: number, dpr: number): [number, number, number, number][] {
  const by = Math.min(Math.ceil(TINT_EDGE_Y * dpr), Math.floor(Hd / 2));
  const bx = Math.min(Math.ceil(TINT_EDGE_X * dpr), Math.floor(Wd / 2));
  const mid = Hd - by * 2;
  const out: [number, number, number, number][] = [
    [0, 0, Wd, by],
    [0, Hd - by, Wd, by],
  ];
  if (mid > 0) out.push([0, by, bx, mid], [Wd - bx, by, bx, mid]);
  return out;
}

/** A css-px tile's size in device px, if it is a whole number of them (within float error), else null. */
export function deviceTileSize(css: number, dpr: number): number | null {
  const d = css * dpr;
  const r = Math.round(d);
  return r > 0 && Math.abs(d - r) < 1e-6 ? r : null;
}

/**
 * A repeating tile redrawn at device resolution, filled from the css-px tile the same way the canvas fills it under
 * its device-pixel scale, so filling with it unscaled gives the same pixels without resampling every frame (D-312).
 * Null when the tile isn't a whole number of device pixels; then the css tile is used as before.
 */
export function deviceTile(tile: HTMLCanvasElement, dpr: number): HTMLCanvasElement | null {
  const w = deviceTileSize(tile.width, dpr);
  const h = deviceTileSize(tile.height, dpr);
  if (w === null || h === null) return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  const pat = g?.createPattern(tile, 'repeat');
  if (!g || !pat) return null;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = pat;
  g.fillRect(0, 0, tile.width, tile.height);
  return c;
}
