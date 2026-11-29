// The play screen's own sounds (UI-08, D-303): a dock click, the terminal's keys and Enter, a window opening or
// closing, Kiro's reply. The clicks and keys are heard from the document in the capture phase, so the screen's
// components need no sound code of their own (the terminal's input stops its key events from bubbling). The rules
// are pure and tested; `installUiSounds` only wires them to the page.

import type { SfxId } from './sfx';

interface Closest {
  closest(selector: string): unknown;
}

export interface UiEvent {
  type: string;
  key?: string;
  repeat?: boolean;
  target: unknown;
}

const within = (t: unknown, sel: string): boolean => !!t && typeof (t as Closest).closest === 'function' && !!(t as Closest).closest(sel);

/** The sound a click or key on the page makes, if any. */
export function uiSoundFor(e: UiEvent): SfxId | null {
  if (e.type === 'click') return within(e.target, '.pl-dock-item') ? 'dock' : null;
  if (e.type === 'keydown' && within(e.target, '[data-coach="terminal-input"]')) {
    if (e.key === 'Enter') return e.repeat ? null : 'enter';
    if (e.key === 'Backspace' || e.key === 'Delete' || (e.key?.length ?? 0) === 1) return 'key';
  }
  return null;
}

/** A window opened or closed: how many were open before and now. */
export function windowSound(before: number, now: number): SfxId | null {
  if (now > before) return 'open';
  if (now < before) return 'close';
  return null;
}

/** Kiro answered the player: a new line of hers right after one of the player's. `seen` is the last id already heard. */
export function kiroReplied(lines: ReadonlyArray<{ id: number; who: 'kiro' | 'you' }>, seen: number): boolean {
  for (let i = 1; i < lines.length; i++) {
    const l = lines[i]!;
    if (l.id > seen && l.who === 'kiro' && lines[i - 1]!.who === 'you') return true;
  }
  return false;
}

/** Listen on the page; returns the way to stop. */
export function installUiSounds(play: (k: SfxId) => void, doc: Document | null = typeof document !== 'undefined' ? document : null): () => void {
  if (!doc) return () => undefined;
  const on = (e: Event) => {
    const k = uiSoundFor({ type: e.type, key: (e as KeyboardEvent).key, repeat: (e as KeyboardEvent).repeat, target: e.target });
    if (k) play(k);
  };
  doc.addEventListener('click', on, true);
  doc.addEventListener('keydown', on, true);
  return () => {
    doc.removeEventListener('click', on, true);
    doc.removeEventListener('keydown', on, true);
  };
}
