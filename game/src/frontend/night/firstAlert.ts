// The first attack explained (D-295) and the gates' hover lines (D-291), as pure logic. The card is built from the
// shift's first alert (its gate, from the engine's `alert.gate`), never from who is behind it: it says what is
// happening, what that gate is, and where to look; never the address, the action, the command, Death or a move.

import { FIRST_ALERT_LOOK, FIRST_ALERT_OTHER, FIRST_ALERT_WHAT, gateWords } from '../../content/gates';
import type { Alert, World } from '../../engine/state';
import type { Difficulty } from '../../rules/vocabulary';
import { DIAL } from '../shared/dial';
import { TOOL_BY_ID } from './windows';
import { gateConsole } from './words';

/** A gate as the screens write it: "the front door", "the login gate". */
export function gateTitle(gate: string): string {
  return /door$/.test(gate) ? `the ${gate}` : `the ${gate} gate`;
}

/** The hover line for a gate's name on this level (D-291), or undefined on Insanity or for an unknown name. */
export function gateHover(gate: string, level: Difficulty): string | undefined {
  if (!DIAL[level].gateWords) return undefined;
  const words = gateWords(gate);
  return words ? `${gateTitle(gate)[0]!.toUpperCase()}${gateTitle(gate).slice(1)}: ${words}` : undefined;
}

export interface FirstAlertCard {
  alert: number;
  /** The night pauses while it shows (Easy). */
  pause: boolean;
  /** "Your first alert: the login gate". */
  title: string;
  /** What is happening, in plain words. */
  what: string;
  /** What that gate is. */
  gate: string | null;
  /** Where to look: the visitors, the traffic. */
  look: string[];
  /** Which console holds that gate's defences (its dock entry is lit on Easy). */
  defence: string;
}

/** The shift's first alert, if any (closed or not: the card is about the first one only). */
export function firstAlert(world: World): Alert | undefined {
  return world.alerts[0];
}

/**
 * The card for the shift's first alert on this level (D-295), or null: none on Insanity, none in the drill (the
 * coach teaches there, D-274), none before the first alert.
 */
export function firstAlertCard(world: World, level: Difficulty): FirstAlertCard | null {
  const mode = DIAL[level].firstAlert;
  if (mode === 'off' || world.training) return null;
  const a = firstAlert(world);
  if (!a) return null;
  const words = gateWords(a.gate);
  const console = TOOL_BY_ID[gateConsole(a.gate)].label;
  return {
    alert: a.id,
    pause: mode === 'pause',
    title: `Your first alert: ${gateTitle(a.gate)}`,
    what: FIRST_ALERT_WHAT[a.gate] ?? FIRST_ALERT_OTHER,
    gate: words ? `${gateTitle(a.gate)[0]!.toUpperCase()}${gateTitle(a.gate).slice(1)} is ${words}.` : null,
    look: [FIRST_ALERT_LOOK.visitors, FIRST_ALERT_LOOK.traffic],
    defence: `This gate's defences are in the ${console} console on the dock${DIAL[level].gateSentence ? ' (it is lit)' : ''}. What to do there is your call.`,
  };
}
