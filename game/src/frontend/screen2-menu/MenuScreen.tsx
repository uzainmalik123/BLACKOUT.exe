// Screen 2: the title and menu (UI-02, D-181). The haunted forest and its logo are a canvas of characters
// (menuScene.ts); this component owns the input and the real, readable menu over it. Keys: Up/Down move,
// Left/Right change the difficulty, Enter confirms, Escape goes back; the pointer selects by hover and
// confirms by click. No key hints are written on screen. The screen is silent.

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Difficulty } from '../../rules/vocabulary';
import { needsDesktop } from '../screen1-title/curtain';
import { SAME_AT_EVERY_LEVEL, dialLines } from '../shared/dial';
import { music } from '../shared/music';
import {
  DIFFICULTIES,
  DIFFICULTY_LABEL,
  activate,
  answerWarning,
  initialMenu,
  insanityWarning,
  pick,
  select,
  step,
  whisperFor,
  type MenuChoice,
  type MenuItem,
  type MenuKey,
  type MenuState,
  type MenuStep,
} from './menu';
import { MenuScene } from './menuScene';
import './MenuScreen.css';

export interface MenuScreenProps {
  title: string;
  /** The difficulty the menu opens on (the last one picked, when the player comes back). */
  initialDifficulty?: Difficulty;
  onStart: (choice: MenuChoice) => void;
  /** Exit or Escape: back to the title screen. */
  onBack: () => void;
}

const KEYS: Record<string, MenuKey> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Enter: 'enter',
  Escape: 'escape',
};

const LABEL: Record<MenuItem, string> = { start: 'Start Game', difficulty: 'Difficulty', exit: 'Exit' };

function tooSmall(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  const coarseOnly = window.matchMedia('(pointer: coarse)').matches && !window.matchMedia('(any-pointer: fine)').matches;
  return needsDesktop(window.innerWidth, coarseOnly);
}

export function MenuScreen({ title, initialDifficulty = 'medium', onStart, onBack }: MenuScreenProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fxRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<MenuScene | null>(null);
  const callbacks = useRef({ onStart, onBack });
  const [menu, setMenu] = useState<MenuState>(() => initialMenu(initialDifficulty));
  const [leaving, setLeaving] = useState<'start' | 'back' | null>(null);
  const live = useRef({ menu, leaving: false, choice: null as MenuChoice | null, opening: initialDifficulty });

  useEffect(() => {
    callbacks.current = { onStart, onBack };
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const fx = fxRef.current;
    if (!canvas || !fx) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const scene = new MenuScene(canvas, fx, {
      title,
      difficulty: live.current.opening,
      reducedMotion,
      onLunged: () => {
        const choice = live.current.choice;
        if (choice) callbacks.current.onStart(choice);
      },
      onLeft: () => callbacks.current.onBack(),
    });
    sceneRef.current = scene;
    let pending = 0;
    const onResize = () => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(() => {
        // a phone-sized window goes back to the title, which shows the desktop gate (UI-01)
        if (tooSmall()) callbacks.current.onBack();
        else scene.resize();
      });
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(pending);
      scene.destroy();
      sceneRef.current = null;
    };
  }, [title]);

  const apply = useCallback((r: MenuStep | null) => {
    if (!r || live.current.leaving) return;
    const scene = sceneRef.current;
    // the Insanity warning opening (D-296): a low boom, once per opening (D-304)
    if (r.state.warning && !live.current.menu.warning) music.boom();
    live.current.menu = r.state;
    setMenu(r.state);
    // she moves on her own: changing the selection or the difficulty never reaches her (only Start Game does)
    switch (r.action.kind) {
      case 'start':
        live.current.leaving = true;
        live.current.choice = r.action.choice;
        setLeaving('start');
        scene?.start();
        break;
      case 'back':
        live.current.leaving = true;
        setLeaving('back');
        scene?.leave();
        break;
      case 'none':
        break;
    }
  }, []);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const key = KEYS[e.key];
      if (!key) return;
      // Enter is ours: stopping it here also stops a focused button turning it into a second click
      e.preventDefault();
      if (e.repeat && (key === 'enter' || key === 'escape')) return;
      apply(step(live.current.menu, key));
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [apply]);

  const hover = (item: MenuItem) => apply(select(live.current.menu, item));
  const click = (item: MenuItem) => apply(activate({ ...live.current.menu, item }));
  // the same paths as the title screen's choice: engraved capitals, a diamond and a thread of light on the chosen one
  const rowClass = (item: MenuItem) => `ms-item ${item}${menu.item === item ? ' sel' : ''}`;
  const inside = (item: MenuItem) => (
    <span className="ms-label">
      <span className="ms-sigil" aria-hidden="true">
        ◆
      </span>
      {LABEL[item]}
    </span>
  );
  const whisper = whisperFor(menu);

  return (
    <div className={`ms-root${leaving ? ` leaving ${leaving}` : ''}`}>
      <canvas ref={canvasRef} className="ms-canvas" aria-hidden="true" />
      <canvas ref={fxRef} className="ms-canvas ms-fx" aria-hidden="true" />
      {/* the film grain is painted on the fx canvas (grain.ts, D-315) */}
      <div className="ms-vignette" aria-hidden="true" />
      <div className="ms-scanlines" aria-hidden="true" />

      <h1 className="ms-sr">{title}</h1>

      <nav className="ms-menu" aria-label="Main menu" inert={leaving !== null || !!menu.warning}>
        {/* the three rows, each the same height (equal distances), the gold rail strung through their diamonds */}
        <div className="ms-rows">
          <span className="ms-rail" aria-hidden="true" />
          <button type="button" className={rowClass('start')} style={{ '--i': 0 } as CSSProperties} aria-current={menu.item === 'start'} onMouseEnter={() => hover('start')} onFocus={() => hover('start')} onClick={() => click('start')}>
            {inside('start')}
          </button>

          <div className={`${rowClass('difficulty')} ms-row`} style={{ '--i': 1 } as CSSProperties} role="group" aria-label="Difficulty" onMouseEnter={() => hover('difficulty')}>
            {inside('difficulty')}
            <span className="ms-levels">
              {DIFFICULTIES.map((d) => (
                <button key={d} type="button" className={`ms-level${menu.difficulty === d ? ' on' : ''}`} aria-pressed={menu.difficulty === d} onFocus={() => hover('difficulty')} onClick={() => apply(pick(live.current.menu, d))}>
                  {DIFFICULTY_LABEL[d]}
                </button>
              ))}
            </span>
          </div>

          <button type="button" className={rowClass('exit')} style={{ '--i': 2 } as CSSProperties} aria-current={menu.item === 'exit'} onMouseEnter={() => hover('exit')} onFocus={() => hover('exit')} onClick={() => click('exit')}>
            {inside('exit')}
          </button>
        </div>

        {/* the line stays; only its words change */}
        <p className="ms-whisper" style={{ '--i': 3 } as CSSProperties} aria-live="polite">
          <span key={whisper} className="ms-whisper-text">
            {whisper}
          </span>
        </p>

        {/* what the chosen level switches on (UI-02, D-234), generated from the engine's config and the dial, never typed */}
        <div className="ms-dials" style={{ '--i': 4 } as CSSProperties} aria-label={`What ${DIFFICULTY_LABEL[menu.difficulty]} switches on`}>
          <p className="ms-same">{SAME_AT_EVERY_LEVEL}</p>
          <ul key={menu.difficulty} className="ms-dial">
            {dialLines(menu.difficulty).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      </nav>

      {/* D-296: picking Insanity asks first; Enter confirms, Escape goes back to the level it was */}
      {menu.warning && (
        <div className="ms-warn" role="alertdialog" aria-modal="true" aria-labelledby="ms-warn-title" aria-describedby="ms-warn-text">
          <div className="ms-warn-box">
            <h2 id="ms-warn-title" className="ms-warn-title">
              {DIFFICULTY_LABEL.hard}
            </h2>
            <p id="ms-warn-text" className="ms-warn-text">
              {insanityWarning()}
            </p>
            <div className="ms-warn-actions">
              <button type="button" className="ms-level on" autoFocus onClick={() => apply(answerWarning(live.current.menu, true))}>
                I can handle it
              </button>
              <button type="button" className="ms-level" onClick={() => apply(answerWarning(live.current.menu, false))}>
                Back
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
