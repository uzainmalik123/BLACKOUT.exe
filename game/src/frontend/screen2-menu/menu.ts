// Screen 2's menu (UI-02, D-181, D-188) as pure state, free of the DOM so it can be tested: which item is selected,
// which difficulty is chosen, and what a key does. The screen and the scene only render what this decides.

import { CONFIG } from '../../engine/config';
import type { Difficulty } from '../../rules/vocabulary';

/** Start Game, the difficulty pick, Exit (D-188: the one scenario needs no row). */
export const MENU_ITEMS = ['start', 'difficulty', 'exit'] as const;
export type MenuItem = (typeof MENU_ITEMS)[number];

export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'medium', 'hard'];

/** The one scenario there is (SCENES §2); Start Game hands it on with the difficulty. */
export const SCENARIO = { id: 'juice-shop', name: 'Juice Shop Breach' } as const;
export type ScenarioId = (typeof SCENARIO)['id'];

/** D-282, D-296: Hard is shown as Insanity wherever the player sees the level; its id stays `'hard'`. */
export const DIFFICULTY_LABEL: Record<Difficulty, string> = { easy: 'Easy', medium: 'Medium', hard: 'Insanity' };

/** One line each (SCENES §2; D-296: Easy and Medium are guided, Insanity is for experts). */
export const DIFFICULTY_LINE: Record<Difficulty, string> = {
  easy: 'New to security? Kiro guides you, and the night pauses to explain.',
  medium: "Some guidance, no pauses. Kiro hints when you're stuck.",
  hard: 'For cybersecurity experts: everything at its worst, for a long night. Raw logs, no guidance.',
};

/** The warning picking Insanity opens (D-296); the night's length read from the config, never typed. */
export function insanityWarning(): string {
  const minutes = CONFIG.hard.shiftGameMs / CONFIG.hard.gameMsPerRealMs / 60_000;
  const m = Number.isInteger(minutes) ? `${minutes}` : minutes.toFixed(1);
  return `This mode is for cybersecurity experts. Raw logs, the terminal, no guidance, a ${m}-minute night. Do you really think you can handle it?`;
}

/** The whisper under the menu for the selected item; the difficulty row shows its level's line. */
export function whisperFor(state: MenuState): string {
  switch (state.item) {
    case 'start':
      return 'The night shift begins the moment you do.';
    case 'difficulty':
      return DIFFICULTY_LINE[state.difficulty];
    case 'exit':
      return 'Leave her in the dark.';
  }
}

export interface MenuState {
  item: MenuItem;
  difficulty: Difficulty;
  /** The Insanity warning is open (D-296): the level stays what it was until the player confirms. */
  warning?: true;
}

export interface MenuChoice {
  scenario: ScenarioId;
  difficulty: Difficulty;
}

export type MenuKey = 'up' | 'down' | 'left' | 'right' | 'enter' | 'escape';

export type MenuAction =
  | { kind: 'none' }
  /** Start Game: hand the choice on. */
  | { kind: 'start'; choice: MenuChoice }
  /** Exit or Escape: back to the title screen (a browser tab cannot close itself). */
  | { kind: 'back' };

export interface MenuStep {
  state: MenuState;
  action: MenuAction;
  /** What changed, for the scene to react to (she answers every move). */
  changed: 'item' | 'difficulty' | 'warning' | null;
}

export const initialMenu = (difficulty: Difficulty = 'medium'): MenuState => ({ item: 'start', difficulty });

const NONE: MenuAction = { kind: 'none' };

function moveItem(item: MenuItem, by: number): MenuItem {
  const i = MENU_ITEMS.indexOf(item);
  const n = MENU_ITEMS.length;
  return MENU_ITEMS[(((i + by) % n) + n) % n]!;
}

/** Left and Right step through the levels and stop at either end; Enter on the row cycles round. */
function shiftDifficulty(d: Difficulty, by: number, wrap: boolean): Difficulty {
  const i = DIFFICULTIES.indexOf(d);
  const n = DIFFICULTIES.length;
  const j = wrap ? (((i + by) % n) + n) % n : Math.min(n - 1, Math.max(0, i + by));
  return DIFFICULTIES[j]!;
}

/** Moving to a level: Insanity, from another level, opens its warning first (D-296). */
function toLevel(state: MenuState, difficulty: Difficulty, item: MenuItem): MenuStep {
  if (difficulty === 'hard' && state.difficulty !== 'hard') return { state: { item, difficulty: state.difficulty, warning: true }, action: NONE, changed: 'warning' };
  return { state: { item, difficulty }, action: NONE, changed: difficulty !== state.difficulty ? 'difficulty' : item !== state.item ? 'item' : null };
}

/** The warning's answer: confirm takes Insanity, back keeps the level it was. */
export function answerWarning(state: MenuState, confirm: boolean): MenuStep {
  if (!state.warning) return { state, action: NONE, changed: null };
  return { state: { item: state.item, difficulty: confirm ? 'hard' : state.difficulty }, action: NONE, changed: confirm ? 'difficulty' : 'warning' };
}

/** The selected item does its thing (Enter, or a click on it). */
export function activate(state: MenuState): MenuStep {
  if (state.warning) return answerWarning(state, true);
  switch (state.item) {
    case 'start':
      return { state, action: { kind: 'start', choice: { scenario: SCENARIO.id, difficulty: state.difficulty } }, changed: null };
    case 'difficulty':
      return toLevel(state, shiftDifficulty(state.difficulty, 1, true), state.item);
    case 'exit':
      return { state, action: { kind: 'back' }, changed: null };
  }
}

/** What one key does. Up and Down wrap round the items; Left and Right change the difficulty from anywhere. */
export function step(state: MenuState, key: MenuKey): MenuStep {
  // while the Insanity warning is open, only its two answers count (D-296)
  if (state.warning) return key === 'enter' ? answerWarning(state, true) : key === 'escape' ? answerWarning(state, false) : { state, action: NONE, changed: null };
  switch (key) {
    case 'up':
    case 'down':
      return { state: { ...state, item: moveItem(state.item, key === 'up' ? -1 : 1) }, action: NONE, changed: 'item' };
    case 'left':
    case 'right': {
      const difficulty = shiftDifficulty(state.difficulty, key === 'left' ? -1 : 1, false);
      const item: MenuItem = 'difficulty';
      if (difficulty === state.difficulty && item === state.item) return { state, action: NONE, changed: null };
      return toLevel(state, difficulty, item);
    }
    case 'enter':
      return activate(state);
    case 'escape':
      return { state, action: { kind: 'back' }, changed: null };
  }
}

/** The pointer: hovering an item selects it; returns null when nothing changes. */
export function select(state: MenuState, item: MenuItem): MenuStep | null {
  if (state.warning) return null;
  return item === state.item ? null : { state: { ...state, item }, action: NONE, changed: 'item' };
}

/** A click on one level of the difficulty row. */
export function pick(state: MenuState, difficulty: Difficulty): MenuStep | null {
  if (state.warning) return null;
  if (difficulty === state.difficulty && state.item === 'difficulty') return null;
  return toLevel(state, difficulty, 'difficulty');
}
