// Pre-rendered rows (D-311): the geometry for stamping a row of characters once onto a strip and copying the strip
// to wherever the row lands on screen, instead of stamping every character every frame. Pure, so it is tested.

/** Sub-pixel part of a row's centre in device pixels: the strip is stamped at this phase. */
export function rowPhase(row: number, ch: number, dpr: number): number {
  const c = (row + 0.5) * ch * dpr;
  return c - Math.floor(c);
}

/**
 * Device-pixel top at which to copy the strip of source row `src` (stamped `half` device px below its top, plus its
 * phase) so its characters centre on screen row `row`. When `row === src` the copy lands exactly where stamping each
 * character would; otherwise it is the nearest whole pixel (half a device pixel at most, no resampling).
 */
export function stripTop(row: number, src: number, ch: number, dpr: number, half: number): number {
  return Math.round((row + 0.5) * ch * dpr - rowPhase(src, ch, dpr)) - half;
}

export type RowMode = 'skip' | 'strip' | 'live';

/** Lowest and highest reveal threshold among each row's drawn cells (Infinity / -Infinity for an empty row). */
export function rowThresholds(thr: Float32Array, color: Int16Array, cols: number, rows: number): { min: Float32Array<ArrayBuffer>; max: Float32Array<ArrayBuffer> } {
  const min = new Float32Array(rows).fill(Infinity);
  const max = new Float32Array(rows).fill(-Infinity);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const k = r * cols + c;
      if (color[k]! < 0) continue;
      const t = thr[k]!;
      if (t < min[r]!) min[r] = t;
      if (t > max[r]!) max[r] = t;
    }
  }
  return { min, max };
}

/** How to draw a row at a reveal gate: nothing shows, all of it shows (the strip), or some of it (cell by cell). */
export function rowMode(gate: number, min: number, max: number): RowMode {
  if (!(min <= max) || min > gate) return 'skip';
  return max <= gate ? 'strip' : 'live';
}
