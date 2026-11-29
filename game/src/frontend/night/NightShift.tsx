// The night shift (UI-04..UI-10, D-223, D-224): screens 4 and 5 as one place. Death's eyes in the dark; the office
// at night, first person; Kiro's welcome and the handshake; the walk to the desk; sitting down; the alarm; then the
// play screen (Play.tsx: one problem at a time, one terminal, Kiro, three buttons), with every tool one click on its
// dock as a floating window (UI-11, D-234); the ending; Kiro's judgement. The frame loop, the voices, the sound and the
// prologue's keys live in the director (director.ts); this component shows what it says and passes on what the player does.

import { useCallback, useEffect, useRef, useState } from 'react';
import { DRILL_COMPLETE } from '../../content/kiro-fallback';
import type { Difficulty } from '../../rules/vocabulary';
import { BriefingFiles } from '../screen3-briefing/DocPanel';
import { isMasterMuted, onMasterMute, setMasterMuted } from '../shared/audio';
import { deltaWords, metersOf, type Meters, type Toast } from './Desk';
import { Night, SEATED } from './director';
import type { Phase } from './flow';
import type { MonitorName, Rect } from './haunt';
import { ENDINGS, type Scene } from './judge';
import type { KiroLine } from './KiroPanel';
import { Play, type Volumes } from './Play';
import { ReportWall } from './Report';
import { headlineOf } from './reportView';
import type { Run } from './run';
import { BUS_DEFAULTS } from './sound';
import { MUSIC_DEFAULT, music } from '../shared/music';
import { installUiSounds, kiroReplied, windowSound } from './uiSounds';
import { markSeen, seen } from '../shared/seen';
import { NO_WINDOWS, closeTool, openTool, startingTools, topTool, type Wins } from './windows';
import './night.css';
import './play.css';
import './dock.css';

export interface NightShiftProps {
  difficulty: Difficulty;
  /** A retry starts at the desk: the prologue is played once a session. */
  skipPrologue?: boolean;
  onMenu: () => void;
  onAgain: (d: Difficulty) => void;
  /**
   * The shift is already chosen (UI-12, D-273): the real one, handed over by the drill's card. Otherwise the desk asks
   * "Training first?" before the run is made.
   */
  start?: 'shift';
  /** The drill's card: play the real night shift at the level picked in the menu, straight at the desk. */
  onShift?: () => void;
}

const rectOf = (el: HTMLElement | null, base: DOMRect): Rect | null => {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height };
};

export function NightShift({ difficulty, skipPrologue = false, onMenu, onAgain, start, onShift }: NightShiftProps) {
  const office = useRef<HTMLCanvasElement>(null);
  const haunt = useRef<HTMLCanvasElement>(null);
  const night = useRef<Night | null>(null);

  const [phase, setPhase] = useState<Phase>(skipPrologue ? 'shift' : 'dark');
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [sub, setSub] = useState<{ who: 'Kiro' | 'Death' | ''; text: string } | null>(null);
  const [cue, setCue] = useState<string | null>(null);
  const [wins, setWins] = useState<Wins>(NO_WINDOWS);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [kiroLines, setKiroLines] = useState<KiroLine[]>([]);
  const [files, setFiles] = useState(false);
  const [volumes, setVolumes] = useState<Volumes>({ ...BUS_DEFAULTS, voices: 0.8, music: MUSIC_DEFAULT });
  const [muted, setMuted] = useState(isMasterMuted);
  const [paused, setPaused] = useState(false);
  // UI-12 (D-273): at the desk, before the run is made, the choice of the drill or the shift
  const [chosen, setChosen] = useState<'training' | 'shift' | null>(start ?? null);
  const [menu, setMenu] = useState(false);
  const [ending, setEnding] = useState<Scene | null>(null);
  const [card, setCard] = useState(false);
  const [report, setReport] = useState(false);
  // the report is the night's last screen (D-256): the ending's card shows the outcome, then the report opens
  useEffect(() => {
    if (!card || report) return;
    const t = window.setTimeout(() => setReport(true), 6000);
    return () => window.clearTimeout(t);
  }, [card, report]);
  // on the report the storm settles to a low rain and the heartbeat stops (D-263)
  useEffect(() => {
    if (report) night.current?.settle();
  }, [report]);
  const [eyesInAccounts, setEyesInAccounts] = useState(false);
  const [shakeDesk, setShakeDesk] = useState(false);
  const [glitch, setGlitch] = useState(false);
  const lineId = useRef(1);
  const toastId = useRef(1);

  const addKiro = useCallback((l: Omit<KiroLine, 'id'>) => {
    const id = lineId.current++;
    setKiroLines((ls) => [...ls.slice(-40), { ...l, id }]);
  }, []);
  /** At the desk Kiro's spoken lines go into her panel, not over the screen (D-254); a line already there is not repeated. */
  const kiroSays = useCallback((text: string, urgent?: boolean) => {
    const id = lineId.current++;
    setKiroLines((ls) => (ls.length && ls[ls.length - 1]!.text === text ? ls : [...ls.slice(-40), { who: 'kiro', text, urgent, id }]));
  }, []);

  // the director: made once per mount, given the canvases and the screen's setters
  useEffect(() => {
    const host = {
      office: office.current!,
      haunt: haunt.current!,
      monitors: (): Record<MonitorName, Rect> | null => {
        const base = office.current?.getBoundingClientRect();
        if (!base) return null;
        // the play screen: the battlefield is the screen he haunts; its thirds stand in for the side monitors (D-226)
        const field = rectOf(office.current?.parentElement?.querySelector<HTMLElement>('.pl-field') ?? null, base);
        if (!field) return null;
        const third = field.w / 3;
        return { left: { ...field, w: third }, centre: field, right: { ...field, x: field.x + 2 * third, w: third } };
      },
      exclude: (): Rect[] => {
        const base = office.current?.getBoundingClientRect();
        if (!base) return [];
        const out: Rect[] = [];
        for (const el of office.current?.parentElement?.querySelectorAll<HTMLElement>('.pl-top, .pl-kiro, .pl-actions, .pl-dock, .pl-now, .pl-toasts, .ns-win, .pl-alert, .pl-evidence, .pl-result') ?? []) {
          const r = rectOf(el, base);
          if (r && r.w > 0 && r.h > 0) out.push(r);
        }
        return out;
      },
    };
    const n = new Night(difficulty, skipPrologue, host, {
      phase: setPhase,
      prompt: (text) => setCue(text),
      sub: (line) => {
        setSub(line);
        if (line?.who === 'Kiro' && SEATED.has(night.current?.phaseNow ?? 'dark')) kiroSays(line.text);
      },
      run: (r) => {
        setRun(r);
        // the level's first windows (the dial, D-241: Easy the log and the alerts, Medium also the terminal, Hard the terminal)
        const view = { w: window.innerWidth, h: window.innerHeight };
        setWins((s) => (s.open.length ? s : startingTools(r.difficulty).reduce((acc, id) => openTool(acc, id, view), s)));
      },
      error: setError,
      tick: () => setTick((x) => x + 1), // the danger level tinted the desk's monitors, which the dock replaced (D-240)
      eyesInAccounts: setEyesInAccounts,
      shake: setShakeDesk,
      glitch: setGlitch,
      ending: (scene) => {
        setEnding(scene);
        setWins(NO_WINDOWS);
      },
      card: () => setCard(true),
      kiro: addKiro,
    });
    night.current = n;
    n.start();
    if (start) n.choose(start);
    return () => {
      n.dispose();
      night.current = null;
    };
    // one director per mount: a retry remounts with a new key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => onMasterMute(setMuted), []);
  useEffect(() => {
    const n = night.current;
    if (!n) return;
    n.setBus('rain', volumes.rain);
    n.setBus('heart', volumes.heart);
    n.setBus('effects', volumes.effects);
    n.setVoices(volumes.voices);
    music.setVolume(volumes.music);
  }, [volumes]);
  // the screen's own sounds (D-303): the dock, the terminal's keys, a window opening or closing, Kiro's reply
  useEffect(() => installUiSounds((k) => night.current?.uiSound(k)), []);
  const openWins = useRef(0);
  useEffect(() => {
    const k = windowSound(openWins.current, wins.open.length);
    openWins.current = wins.open.length;
    if (k) night.current?.uiSound(k);
  }, [wins.open.length]);
  const heardKiro = useRef(0);
  useEffect(() => {
    if (kiroReplied(kiroLines, heardKiro.current)) night.current?.uiSound('kiro');
    heardKiro.current = kiroLines[kiroLines.length - 1]?.id ?? heardKiro.current;
  }, [kiroLines]);
  useEffect(() => night.current?.setMenu(menu), [menu]);
  // Escape steps back: out of the files, the window on top, else the menu
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const top = topTool(wins);
      if (files) setFiles(false);
      else if (top) setWins((s) => closeTool(s, top));
      else if (!ending) setMenu((m) => !m);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [wins, files, ending]);

  const onResult = useCallback(
    (ok: boolean, text: string, before: Meters) => {
      if (!run) return;
      const delta = deltaWords(before, metersOf(run));
      const id = toastId.current++;
      setToasts((ts) => [...ts.slice(-2), { id, ok, text, delta }]);
      window.setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), 6000);
      night.current?.cue(ok ? (delta.includes('−') ? 'warn' : 'recovery') : 'warn');
    },
    [run],
  );

  const toggleMute = (m: boolean) => {
    setMasterMuted(m);
    setMuted(m);
  };
  const pause = () => setPaused(night.current?.togglePause() ?? false);
  const hold = useCallback((on: boolean) => night.current?.hold(on), []);
  // a player who has seen the prologue may skip it (D-252)
  const [skippable] = useState(() => !skipPrologue && seen('prologue'));

  if (report && run) return <ReportWall run={run} onAgain={onAgain} onMenu={onMenu} say={(text) => night.current?.say('Kiro', text, { urgent: true })} />;

  const seated = SEATED.has(phase);
  const choose = (m: 'training' | 'shift') => {
    setChosen(m);
    night.current?.choose(m);
  };
  const drillDone = !!run?.engine.training()?.complete;
  const end = run?.engine.world.ending ? ENDINGS[run.engine.world.ending] : null;

  return (
    <main className={`ns-root phase-${phase}${ending ? ' is-ending' : ''}${shakeDesk ? ' is-shake' : ''}${glitch ? ' is-glitch' : ''}`}>
      <canvas ref={office} className="ns-office" aria-hidden />
      {seated && run && phase !== 'login' && (
        <Play
          run={run}
          tick={tick}
          on={!ending && !drillDone}
          kiroLines={kiroLines}
          addKiro={addKiro}
          say={(text) => night.current?.say('Kiro', text)}
          taunt={sub?.who === 'Death' ? sub.text : null}
          alarm={phase === 'alarm'}
          sfx={(k) => night.current?.sfx(k)}
          ui={(k) => night.current?.uiSound(k)}
          onResult={onResult}
          toasts={toasts}
          wins={drillDone ? NO_WINDOWS : wins} // the drill complete card stands alone (D-273)
          setWins={setWins}
          eyes={eyesInAccounts}
          onFiles={() => setFiles(true)}
          paused={paused}
          onPause={pause}
          onHold={hold}
          volumes={volumes}
          setVolumes={setVolumes}
          muted={muted}
          setMuted={toggleMute}
        />
      )}
      <canvas ref={haunt} className="ns-haunt" aria-hidden />

      {phase === 'login' && (
        <div className="ns-login" role="status">
          <p className="ns-login-brand">BLACKOUT.exe</p>
          <p>SECURITY OPERATIONS</p>
          <p className="ns-login-user">operator: night shift</p>
          <p className="ns-login-dots">{run ? 'status: monitoring' : 'logging in…'}</p>
        </div>
      )}
      {/* at the desk the warning and the lines are shown in the play screen's own places, never over its text (D-254) */}
      {phase === 'alarm' && !seated && <div className="ns-warning">WARNING — SUSPICIOUS ACTIVITY DETECTED</div>}

      {cue && !menu && (
        <div className="ns-prompt">
          {cue.split(/(\[[A-Z]\])/).map((part, i) => (/^\[[A-Z]\]$/.test(part) ? <kbd key={i}>{part[1]}</kbd> : <span key={i}>{part}</span>))}
        </div>
      )}

      {sub && !seated && (
        <p className={`ns-sub who-${sub.who.toLowerCase() || 'none'}`} aria-live="polite">
          {sub.who && <b>{sub.who}</b>}
          {sub.text}
        </p>
      )}

      {!seated && phase !== 'dark' && phase !== 'eyes' && !menu && <p className="ns-controls">Mouse to look · A / D turn · E interact · Esc menu</p>}
      {skippable && !seated && !menu && (
        <button type="button" className="ns-skip" onClick={() => night.current?.skip()}>
          Skip intro ▸
        </button>
      )}

      {menu && (
        <div className="ns-menu" role="dialog" aria-label="Menu">
          <h2>{seated && difficulty !== 'easy' ? "The night doesn't wait" : 'Paused'}</h2>
          <button type="button" onClick={() => setMenu(false)}>
            Resume
          </button>
          {!seated && (
            <button
              type="button"
              onClick={() => {
                night.current?.skip();
                setMenu(false);
              }}
            >
              Skip to the desk
            </button>
          )}
          <button type="button" onClick={() => toggleMute(!muted)}>
            {muted ? 'Unmute' : 'Mute'}
          </button>
          <button type="button" onClick={onMenu}>
            Main menu
          </button>
        </div>
      )}

      {seated && !chosen && !error && (
        <div className="ns-menu ns-choose" role="dialog" aria-label="Training first?">
          <h2>Training first?</h2>
          <p>
            A five-minute drill on this desk: your own security team plays a loud, slow intruder, and Kiro points at each
            request worth reading and each tool that stops it. You do every step. Or go straight to the night shift.
          </p>
          <button type="button" autoFocus={!seen('drill')} onClick={() => choose('training')}>
            Yes, the drill first
          </button>
          <button type="button" autoFocus={seen('drill')} onClick={() => choose('shift')}>
            No, start the night shift
          </button>
        </div>
      )}

      {drillDone && (
        <div className="ns-card-end is-won is-drill" role="dialog" aria-label={DRILL_COMPLETE.title}>
          <h1>{DRILL_COMPLETE.title.toUpperCase()}</h1>
          <ul>
            {DRILL_COMPLETE.learned.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
          <p>{DRILL_COMPLETE.next}</p>
          <nav>
            <button type="button" autoFocus onClick={() => (markSeen('drill'), onShift?.())}>
              Play the night shift ▸
            </button>
            <button type="button" onClick={onMenu}>
              Main menu
            </button>
          </nav>
        </div>
      )}

      {card && end && (
        <div className={`ns-card-end ${end.won ? 'is-won' : 'is-lost'}`} role="dialog" aria-label={end.title}>
          {/* each loss its own name, never one "you lost" for all (D-263) */}
          <h1>{run?.engine.world.ending === 'banished' ? 'DEATH BANISHED' : end.scene === 'taken' ? headlineOf(run?.engine.world.ending).title.toUpperCase() : end.title.toUpperCase()}</h1>
          <p>{end.line}</p>
          <nav>
            {/* retry, another level and the menu are on the report, the night's last screen (D-256) */}
            <button type="button" autoFocus onClick={() => setReport(true)}>
              Post-incident report ▸
            </button>
          </nav>
        </div>
      )}

      {error && (
        <div className="ns-menu" role="alert">
          <h2>The workstation would not start</h2>
          <p>{error}</p>
          <button type="button" onClick={onMenu}>
            Main menu
          </button>
        </div>
      )}

      {files && <BriefingFiles onClose={() => setFiles(false)} />}
    </main>
  );
}
