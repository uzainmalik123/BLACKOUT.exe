import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../engine/config';
import { DIFFICULTY_LABEL, DIFFICULTY_LINE, MENU_ITEMS, activate, answerWarning, initialMenu, insanityWarning, pick, select, step, whisperFor, type MenuState } from './menu';

describe('screen 2 menu (UI-02, D-181, D-188)', () => {
  it('has three items in order, with no scenario row, and starts on Start Game at Medium', () => {
    expect(MENU_ITEMS).toEqual(['start', 'difficulty', 'exit']);
    expect(initialMenu()).toEqual({ item: 'start', difficulty: 'medium' });
  });

  it('Up and Down move through the items and wrap round', () => {
    let s: MenuState = initialMenu();
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      s = step(s, 'down').state;
      seen.push(s.item);
    }
    expect(seen).toEqual(['difficulty', 'exit', 'start']);
    expect(step(initialMenu(), 'up').state.item).toBe('exit');
    expect(step(initialMenu(), 'down').changed).toBe('item');
  });

  it('Left and Right change the difficulty from anywhere, select its row, and stop at either end', () => {
    const warned = step(initialMenu(), 'right'); // Insanity asks first (D-296)
    expect(warned.state).toEqual({ item: 'difficulty', difficulty: 'medium', warning: true });
    const r = step(warned.state, 'enter');
    expect(r.state).toEqual({ item: 'difficulty', difficulty: 'hard' });
    expect(r.changed).toBe('difficulty');
    const end = step(r.state, 'right');
    expect(end.state.difficulty).toBe('hard');
    expect(end.changed).toBeNull();
    expect(step(step(r.state, 'left').state, 'left').state.difficulty).toBe('easy');
    expect(step({ item: 'start', difficulty: 'easy' }, 'left')).toMatchObject({ state: { item: 'difficulty', difficulty: 'easy' }, changed: 'item' });
  });

  it('Enter starts with the chosen scenario and difficulty, cycles the difficulty row, and Exit goes back', () => {
    expect(step({ item: 'start', difficulty: 'hard' }, 'enter').action).toEqual({ kind: 'start', choice: { scenario: 'juice-shop', difficulty: 'hard' } });
    expect(step({ item: 'difficulty', difficulty: 'hard' }, 'enter').state.difficulty).toBe('easy');
    expect(step({ item: 'difficulty', difficulty: 'medium' }, 'enter').state).toEqual({ item: 'difficulty', difficulty: 'medium', warning: true });
    expect(activate({ item: 'exit', difficulty: 'easy' }).action).toEqual({ kind: 'back' });
  });

  it('Escape goes back from any item', () => {
    for (const item of MENU_ITEMS) expect(step({ item, difficulty: 'medium' }, 'escape').action).toEqual({ kind: 'back' });
  });

  it('the pointer selects by hover and picks a level by click; repeating either changes nothing', () => {
    expect(select(initialMenu(), 'exit')?.state.item).toBe('exit');
    expect(select(initialMenu(), 'start')).toBeNull();
    expect(pick(initialMenu(), 'easy')?.state).toEqual({ item: 'difficulty', difficulty: 'easy' });
    expect(pick({ item: 'difficulty', difficulty: 'easy' }, 'easy')).toBeNull();
  });

  it('the whisper under the menu gives each difficulty its one line', () => {
    for (const d of ['easy', 'medium', 'hard'] as const) expect(whisperFor({ item: 'difficulty', difficulty: d })).toBe(DIFFICULTY_LINE[d]);
    for (const item of MENU_ITEMS) expect(whisperFor({ item, difficulty: 'medium' }).length).toBeGreaterThan(10);
  });
});

describe('Insanity (D-296)', () => {
  it('Hard is shown as Insanity; Easy and Medium say they are guided', () => {
    expect(DIFFICULTY_LABEL).toEqual({ easy: 'Easy', medium: 'Medium', hard: 'Insanity' });
    expect(DIFFICULTY_LINE.easy).toMatch(/guides/);
    expect(DIFFICULTY_LINE.medium).toMatch(/guidance/);
    expect(DIFFICULTY_LINE.hard).toMatch(/experts/);
  });

  it('picking it by key, click or Enter opens the warning; confirm takes it, back keeps the level', () => {
    const byClick = pick({ item: 'start', difficulty: 'easy' }, 'hard')!;
    expect(byClick.state).toEqual({ item: 'difficulty', difficulty: 'easy', warning: true });
    expect(answerWarning(byClick.state, true).state).toEqual({ item: 'difficulty', difficulty: 'hard' });
    expect(answerWarning(byClick.state, false).state).toEqual({ item: 'difficulty', difficulty: 'easy' });
    expect(step(byClick.state, 'escape')).toMatchObject({ state: { item: 'difficulty', difficulty: 'easy' }, action: { kind: 'none' } });
    // while it is open nothing else moves, and Escape does not leave the menu
    for (const k of ['up', 'down', 'left', 'right'] as const) expect(step(byClick.state, k).state).toBe(byClick.state);
    expect(select(byClick.state, 'exit')).toBeNull();
    expect(pick(byClick.state, 'medium')).toBeNull();
    expect(activate({ ...byClick.state, item: 'start' }).action).toEqual({ kind: 'none' });
    // already on Insanity: no warning again
    expect(pick({ item: 'start', difficulty: 'hard' }, 'hard')!.state).toEqual({ item: 'difficulty', difficulty: 'hard' });
  });

  it("the warning reads the night's length from the config", () => {
    const m = CONFIG.hard.shiftGameMs / CONFIG.hard.gameMsPerRealMs / 60_000;
    expect(insanityWarning()).toBe(`This mode is for cybersecurity experts. Raw logs, the terminal, no guidance, a ${Number.isInteger(m) ? m : m.toFixed(1)}-minute night. Do you really think you can handle it?`);
  });
});
