// The log and the traffic for newcomers (D-292..D-294), as pure logic: which lines are a shopper's ordinary lines
// (hidden on Easy until shown), how many new lines arrived while the log held still, and the top talkers as bars.
// Everything is read from the engine's selectors; nothing here knows who an address belongs to.

import type { Talker } from '../../engine/detection';
import { lineSigns } from '../../engine/visitors';
import type { AccessLine } from '../../engine/state';

/**
 * A shopper's ordinary line (D-293): from an address that isn't an unusual visitor right now, and with no sign of its
 * own. Such lines are hidden on Easy until the player shows them; a line with a sign is always shown.
 */
export function shopperLine(l: Pick<AccessLine, 'ip' | 'method' | 'target' | 'status' | 'userAgent'>, unusual: ReadonlySet<string>): boolean {
  return !unusual.has(l.ip) && lineSigns(l).length === 0;
}

/** How many lines from index `from` on pass `keep` (the "N new lines" pill while the log holds still). */
export function newLines<T>(src: readonly T[], from: number, keep: (l: T) => boolean): number {
  let n = 0;
  for (let i = Math.max(0, from); i < src.length; i++) if (keep(src[i]!)) n++;
  return n;
}

/** The pill's words. */
export function newLinesWords(n: number): string {
  return `${n.toLocaleString('en-US')} new line${n === 1 ? '' : 's'} ↓`;
}

export interface TalkerBar extends Talker {
  /** The bar's length, 0..1 of the busiest address. */
  share: number;
  /** Of that bar, the part that are errors, 0..1 of the bar. */
  errShare: number;
}

/** The top talkers as bars (D-294): each as a share of the busiest, so one address towering over the rest shows. */
export function talkerBars(talkers: readonly Talker[]): TalkerBar[] {
  const peak = Math.max(1, ...talkers.map((t) => t.requests));
  return talkers.map((t) => ({ ...t, share: t.requests / peak, errShare: t.requests ? t.errors / t.requests : 0 }));
}
