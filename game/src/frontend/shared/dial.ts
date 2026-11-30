// The difficulty dial on screen (SYS-08, UI-11, D-234, D-241): what each level's screens help with. One table, read by
// the play screen (which buttons exist, what opens first, Kiro's "apply it") and by the menu's per-level lists (UI-02),
// so the menu can only promise what the screens do. The timings come from the engine's own config, never typed here.

import { CONFIG } from '../../engine/config';
import type { Difficulty } from '../../rules/vocabulary';

export interface Dial {
  /** Every investigation is a click: log filters by address, status and path, the uploads list, the firewall's buttons. */
  investigate: boolean;
  /** "block" and "flag" on every log line and top-talkers row. */
  rowActions: boolean;
  /** Tab completes in the terminal (the shell offers it on Easy only). */
  autocomplete: boolean;
  /** Kiro's "apply it" runs her drafted lines; elsewhere they are pasted into the terminal. */
  kiroApply: boolean;
  /** Hovering a log line explains it in plain words. */
  explainOnHover: boolean;
  /** Kiro speaks up: "always" explains and suggests, "stuck" hints when stuck, "asked" only when asked. */
  kiro: 'always' | 'stuck' | 'asked';
  /** The terminal window is open from the start (Medium: both; Hard: terminal first). */
  terminalAtStart: boolean;
  /** Alerts add the gate sentence and light that gate's console on the dock (D-235). */
  gateSentence: boolean;
  /** Each gate's one-line plain label on the battlefield and on hover wherever it is named (D-291). */
  gateWords: boolean;
  /** The Logs window's Visitors view (D-292): the default view, one click beside the raw log, or not there. */
  visitors: 'first' | 'beside' | 'off';
  /** Shoppers' ordinary lines hidden in the log until the player shows them (D-293). */
  hideShoppers: boolean;
  /** Suspicious lines marked in the log, with their reason (D-293, SYS-08, KI-211). */
  highlight: boolean;
  /** The top talkers drawn as bars (D-294); otherwise the table. */
  talkerBars: boolean;
  /** The first alert's card (D-295): with the night paused, without the pause, or none. */
  firstAlert: 'pause' | 'card' | 'off';
  /** D-320: a command shown to the player is a chip with Copy and Put in terminal; otherwise its text only. */
  commandButtons: boolean;
  /** D-321: 2-3 suggested reading commands under the terminal's prompt. */
  suggestions: boolean;
}

export const DIAL: Readonly<Record<Difficulty, Dial>> = {
  easy: { investigate: true, rowActions: true, autocomplete: true, kiroApply: true, explainOnHover: true, kiro: 'always', terminalAtStart: false, gateSentence: true, gateWords: true, visitors: 'first', hideShoppers: true, highlight: true, talkerBars: true, firstAlert: 'pause', commandButtons: true, suggestions: true },
  medium: { investigate: true, rowActions: true, autocomplete: false, kiroApply: false, explainOnHover: false, kiro: 'stuck', terminalAtStart: true, gateSentence: false, gateWords: true, visitors: 'first', hideShoppers: false, highlight: true, talkerBars: true, firstAlert: 'card', commandButtons: true, suggestions: true },
  hard: { investigate: false, rowActions: false, autocomplete: false, kiroApply: false, explainOnHover: false, kiro: 'asked', terminalAtStart: true, gateSentence: false, gateWords: false, visitors: 'off', hideShoppers: false, highlight: false, talkerBars: false, firstAlert: 'off', commandButtons: false, suggestions: false },
};

/** The line above the three lists (D-234): what no level changes. */
export const SAME_AT_EVERY_LEVEL = 'Identical at every level: the attacks, their consequences and the report’s verdict.';

const realS = (gameMs: number, d: Difficulty) => Math.round(gameMs / CONFIG[d].gameMsPerRealMs / 1000);
const range = (a: number, b: number) => (a === b ? `${a}` : `${a}–${b}`);

/** What a level switches on, in plain words, generated from DIAL and CONFIG[level] (UI-02, D-234). */
export function dialLines(d: Difficulty): string[] {
  const dial = DIAL[d];
  const c = CONFIG[d];
  const out: string[] = [];
  if (dial.investigate) out.push(dial.terminalAtStart ? 'Buttons for every investigation, and the terminal' : 'No typing needed: every investigation is a click');
  else out.push('Terminal first: buttons only on the consoles');
  if (dial.rowActions) out.push('“Block” and “flag” on every log line');
  if (dial.autocomplete) out.push('Tab completes your commands');
  if (dial.explainOnHover) out.push('Hover a log line for a plain-words explanation');
  if (dial.gateSentence) out.push('Alerts say which gate is under attack');
  // D-290..D-295: Easy and Medium are guided; Insanity is raw
  if (dial.visitors === 'first') out.push('The log read for you: visitors in plain words, every gate explained');
  else if (dial.visitors === 'beside') out.push('Visitors in plain words beside the raw log, every gate explained');
  else out.push('Raw logs only, no guidance');
  if (dial.highlight) out.push('Suspicious log lines marked, with the reason');
  if (dial.firstAlert !== 'off') out.push(dial.firstAlert === 'pause' ? 'The first attack explained, with the night paused' : 'The first attack explained');
  out.push(dial.kiro === 'always' ? (dial.kiroApply ? 'Kiro explains, suggests, and runs her drafts for you' : 'Kiro explains and suggests') : dial.kiro === 'stuck' ? 'Kiro hints when you’re stuck' : 'Kiro stays quiet unless asked');
  out.push(c.pausable ? 'You can pause' : 'No pausing');
  out.push(`The calm before the first sign of trouble: ${range(c.firstMoveDelayRealMs.min / 1000, c.firstMoveDelayRealMs.max / 1000)} s`);
  const rest = range(realS(c.breatherGameMs.min, d), realS(c.breatherGameMs.max, d));
  // D-259: on Medium and Hard a second move may start while one plays
  out.push(`Death rests ${rest} s between moves${c.movesAtOnce > 1 ? `, and runs up to ${c.movesAtOnce === 2 ? 'two' : c.movesAtOnce} at once` : ''}`);
  const minutes = realS(c.shiftGameMs, d) / 60;
  out.push(`The shift lasts about ${Number.isInteger(minutes) ? minutes : minutes.toFixed(1)} minutes`); // D-260: Hard's is 2.5
  return out;
}
