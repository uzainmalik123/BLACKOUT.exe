// Which sound each engine event makes (UI-08, D-303), pure so it can be tested. The director plays them on the
// soundscape's effects bus, so a button, a key and a typed command that do the same thing sound the same. The screen's
// own sounds (the dock, the windows, the terminal's keys, Kiro's reply) are played where they happen.

import type { GameEvent } from '../../engine/log';

export type SfxId =
  | 'dock'
  | 'open'
  | 'close'
  | 'key'
  | 'enter'
  | 'error'
  | 'alert'
  | 'flag'
  | 'flag-confirmed'
  | 'block'
  | 'waf'
  | 'evaded'
  | 'switch-off'
  | 'tick'
  | 'bell'
  | 'shutter'
  | 'souls'
  | 'kiro'
  | 'handover'
  | 'boom';

/** The horror among them: never in the drill (D-275, D-303). */
export const HORROR: ReadonlySet<SfxId> = new Set(['souls', 'boom']);

/** Looking, not changing: these make no sound of their own (the terminal's keys and Enter already did). */
const LOOKS: ReadonlySet<string> = new Set(['DEF-01', 'DEF-02', 'DEF-03', 'DEF-04']);

export interface SfxContext {
  /** The drill: calm sounds only. */
  drill: boolean;
  /** Insanity (`'hard'`): its night opens with the warning's boom (D-304). */
  insanity: boolean;
  /** How many alerts had opened before this event. */
  alertsBefore: number;
}

/** The sounds an engine event makes. */
export function sfxFor(e: GameEvent, c: SfxContext): SfxId[] {
  const out = ((): SfxId[] => {
    switch (e.kind) {
      case 'shift-begun':
        return c.insanity ? ['boom'] : [];
      case 'alert-opened':
        // the first alert of a real shift keeps her alarm (the director's); every later one, and every one in the drill, chimes
        return c.alertsBefore === 0 && !c.drill ? [] : ['alert'];
      case 'action': {
        const a = e.action;
        if (LOOKS.has(a.type)) return [];
        if (!e.ok) return ['error'];
        switch (a.type) {
          case 'DEF-21':
            return ['flag'];
          case 'DEF-06':
            return a.op === 'add' ? ['block'] : [];
          case 'DEF-08':
            return ['block'];
          case 'DEF-12':
            return ['waf'];
          case 'DEF-10':
            return a.enabled ? [] : ['switch-off'];
          case 'DEF-11':
            return ['switch-off'];
          case 'DEF-05':
            return ['shutter'];
          case 'DEF-13':
            return ['tick']; // the deploy starts; the director ticks each second until the bell
          default:
            return [];
        }
      }
      case 'flag-confirmed':
        return ['flag-confirmed'];
      case 'rule-evaded':
        return ['evaded'];
      case 'patch-applied':
        return ['bell'];
      case 'souls-stolen':
        return ['souls'];
      case 'ending':
        return e.ending === 'clean-handover' ? ['handover'] : [];
      default:
        return [];
    }
  })();
  return c.drill ? out.filter((s) => !HORROR.has(s)) : out;
}
