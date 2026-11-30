// Every sound the game makes goes through here (D-220), so none can outlive the page or play twice: the voices, the
// night's soundscape and the music (D-301) register themselves, as any future sound must; `stopAllAudio` silences all of
// them and cancels any speech still queued in the browser (speech lives in the browser, not the page, and some
// browsers keep talking after a tab is closed or reloaded); `installAudioLifecycle` calls it when the page is hidden
// for good or unloads (the music too; leaving a screen spares it), and silences everything while the tab is in the
// background (D-307); `onUserGesture` lets a suspended context resume on the player's next key or click (D-300); and the
// master mute silences everything at once and keeps new sounds silent.

export interface Sound {
  /** Stop for good: cut off speech, close audio graphs. */
  stop(): void;
  /** Follow the master mute. */
  setMuted(muted: boolean): void;
  /**
   * 'screen' (the default): it belongs to the screen that made it, and leaving that screen stops it. 'app': it outlives
   * screen changes (the music, which crossfades from screen to screen, D-301); only the page going away stops it.
   */
  scope?: 'screen' | 'app';
}

/** The part of `speechSynthesis` this needs. */
export interface SpeechLike {
  cancel(): void;
}

const sounds = new Set<Sound>();
const listeners = new Set<(muted: boolean) => void>();
/** The player's master mute. */
let muted = false;
/** The tab is in the background (D-307): every sound is silent until it is back, whatever the master mute says. */
let hidden = false;
const silent = (): boolean => muted || hidden;

function browserSpeech(): SpeechLike | null {
  return typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
}

function cancelSpeech(speech: SpeechLike | null): void {
  try {
    speech?.cancel();
  } catch {
    // nothing to cancel
  }
}

/** Tell every sound whether to be silent, when that changed; going silent also cancels speech already queued. */
function follow(wasSilent: boolean, speech: SpeechLike | null): void {
  const now = silent();
  if (now === wasSilent) return;
  for (const s of [...sounds]) s.setMuted(now);
  if (now) cancelSpeech(speech);
}

/** Add a sound; it is silent at once if the master mute is on or the tab is in the background. Returns the way to remove it. */
export function registerSound(s: Sound): () => void {
  sounds.add(s);
  s.setMuted(silent());
  return () => {
    sounds.delete(s);
  };
}

/** How many sounds are registered (for tests and checks). */
export const activeSounds = (): number => sounds.size;

/**
 * Silence the screen's sound now: every registered sound of the screen stops, and any speech the browser has queued is
 * cancelled. `everything` also stops the app's sounds (the music): the page is going away.
 */
export function stopAllAudio(speech: SpeechLike | null = browserSpeech(), everything = false): void {
  for (const s of [...sounds]) {
    if (s.scope === 'app' && !everything) continue;
    try {
      s.stop();
    } catch {
      // one broken sound must not keep the others playing
    }
  }
  cancelSpeech(speech);
}

/** The player's master mute (not whether the tab is in the background). */
export const isMasterMuted = (): boolean => muted;

/** The master mute: every sound follows it, and muting also cancels speech already queued. */
export function setMasterMuted(m: boolean, speech: SpeechLike | null = browserSpeech()): void {
  if (m === muted) return;
  const was = silent();
  muted = m;
  follow(was, speech);
  for (const fn of [...listeners]) fn(m);
}

/** The tab went to the background or came back (D-307). The master mute and its listeners are untouched. */
function setPageHidden(h: boolean, speech: SpeechLike | null): void {
  if (h === hidden) return;
  const was = silent();
  hidden = h;
  follow(was, speech);
}

/** Be told when the master mute changes. Returns the way to stop listening. */
export function onMasterMute(fn: (muted: boolean) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

interface Target {
  addEventListener(type: string, fn: () => void, capture?: boolean): void;
  removeEventListener(type: string, fn: () => void, capture?: boolean): void;
}

/** The part of `document` that says whether the tab is in front. */
interface Page extends Target {
  readonly visibilityState: string;
}

const installed = new WeakMap<object, () => void>();

/**
 * Stop all sound when the page goes away: `pagehide` (closing, reloading, navigating, or the page going into the
 * back-forward cache) and `beforeunload`. Silence it while the tab is in the background (`visibilitychange`, D-307),
 * including a page opened there. Safe to call more than once. Returns the way to uninstall.
 */
export function installAudioLifecycle(
  target: Target | null = typeof window !== 'undefined' ? window : null,
  speech?: SpeechLike | null,
  page: Page | null = typeof document !== 'undefined' ? document : null,
): () => void {
  if (!target) return () => undefined;
  const existing = installed.get(target);
  if (existing) return existing;
  const talk = () => (speech === undefined ? browserSpeech() : speech);
  const stop = () => stopAllAudio(talk(), true);
  const look = () => setPageHidden(page?.visibilityState === 'hidden', talk());
  target.addEventListener('pagehide', stop);
  target.addEventListener('beforeunload', stop);
  page?.addEventListener('visibilitychange', look);
  look();
  const uninstall = () => {
    target.removeEventListener('pagehide', stop);
    target.removeEventListener('beforeunload', stop);
    page?.removeEventListener('visibilitychange', look);
    installed.delete(target);
  };
  installed.set(target, uninstall);
  return uninstall;
}

const GESTURES = ['pointerdown', 'keydown', 'touchstart'] as const;

/**
 * Call `fn` on each of the player's key presses, clicks and touches (D-300): an audio context the browser left suspended
 * (Safari does when it was made outside a gesture) can be resumed there, and a refused `play()` retried. Capture phase,
 * so a handler that stops the event (the terminal's input does) does not hide it. Returns the way to stop listening.
 */
export function onUserGesture(fn: () => void, target: Target | null = typeof window !== 'undefined' ? window : null): () => void {
  if (!target) return () => undefined;
  const on = () => {
    try {
      fn();
    } catch {
      // a gesture handler must never break the page's own
    }
  };
  for (const g of GESTURES) target.addEventListener(g, on, true);
  return () => {
    for (const g of GESTURES) target.removeEventListener(g, on, true);
  };
}

/** For tests: forget every sound and listener, unmute, and bring the page to the front. */
export function resetAudioForTests(): void {
  sounds.clear();
  listeners.clear();
  muted = false;
  hidden = false;
}
