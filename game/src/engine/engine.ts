// The engine the game runs: one World, the recordings it may play, and the sql.js copy the shell's `sqlite3`
// reads. The UI and the shell talk to this class; everything underneath is pure functions over the World.
import type { Recording } from '../recordings/format';
import type { Difficulty, PlayerAction } from '../rules/vocabulary';
import { applyAction, type ActionResult } from './actions';
import { advance } from './advance';
import { pause, resume } from './clock';
import { errorRate, topTalkers, type ErrorRatePoint, type Talker } from './detection';
import { visitors, type Visitors } from './visitors';
import { libraryFrom, type RecordingLibrary } from './library';
import { emit, type KiroCall } from './log';
import { notificationClock, type NotificationClock } from './notification';
import { renderAccessLog, renderAppLog } from './replay';
import { beginShift } from './shift';
import { openBaseline, syncDb, type GameDb } from './sqldb';
import { initialWorld, type Evidence, type VFile, type World } from './state';
import { initialTraining, setTrainingTyping, trainingView, type TrainingView } from './training';

export { statusClass, type StatusClass } from './detection'; // SYS-20 c: colour a log line by its status
export { lineSigns, toolOf, type Visitor, type Visitors } from './visitors'; // D-292, D-293

/**
 * Every recording committed in src/recordings/ (REC-02), bundled by Vite (KI-17). Test-only variants such as
 * ATK-08.a, and the retired ATK-08.b/.c, stay in the library; the Director plays only ATK-08's halves (D-31, D-42: `pinnedVariants` in config.ts).
 */
const COMMITTED = import.meta.glob<Recording>(['../recordings/*.json', '../recordings/traffic/*.json'], { eager: true, import: 'default' }); // traffic/: the customers (D-62)
export const COMMITTED_LIBRARY: RecordingLibrary = libraryFrom(Object.keys(COMMITTED).sort().map((path) => COMMITTED[path]!));

interface CommonOptions {
  library?: RecordingLibrary;
  baseline?: Uint8Array; // juiceshop.sqlite; needed for db()
}

/** The night shift (the real game): a seed and a level, both required. */
export interface NightShiftOptions extends CommonOptions {
  scenario?: 'night-shift';
  seed: number;
  difficulty: Difficulty;
}

/** SYS-24 (D-236): the training shift, a scripted drill; seed 1 and Easy unless given. */
export interface TrainingOptions extends CommonOptions {
  scenario: 'training';
  seed?: number;
  difficulty?: Difficulty;
}

export type EngineOptions = NightShiftOptions | TrainingOptions;

export class Engine {
  readonly world: World;
  private readonly library: RecordingLibrary;
  private readonly baseline: Uint8Array | undefined;
  private gameDb: Promise<GameDb> | undefined;
  private readonly listeners = new Set<(world: World) => void>();

  constructor(opts: EngineOptions) {
    this.world = initialWorld(opts.seed ?? 1, opts.difficulty ?? 'easy');
    if (opts.scenario === 'training') this.world.training = initialTraining();
    this.library = opts.library ?? COMMITTED_LIBRARY;
    this.baseline = opts.baseline;
  }

  advance(realMs: number): void {
    advance(this.world, this.library, realMs);
    this.notify();
  }

  /**
   * SYS-22 (D-230): the desk is in view: the shift begins. Death's first move waits its seeded delay from this call, the
   * minions and the taps wait for that move, and every change action is refused until the incident is declared
   * (the first alert, an escalation or a confirmed flag). Idempotent; nothing of his happens before it.
   */
  beginShift(): void {
    beginShift(this.world);
    this.notify();
  }

  /**
   * SYS-24 (D-236): the training shift's current step for the overlay (UI-12): the TRAINING_STEPS entry, `teach` until
   * its action is done (or it timed out, `by`), then `done`; `complete` once the drill is over. Undefined in the real game.
   */
  training(): TrainingView | undefined {
    return trainingView(this.world);
  }

  /**
   * D-322: the player is at the terminal (its prompt focused or holding text), or no longer. A drill step the terminal
   * can do never times out meanwhile, nor for a short grace after. A no-op in the real game.
   */
  trainingTyping(on: boolean): void {
    setTrainingTyping(this.world, on);
  }

  act(action: PlayerAction): ActionResult {
    const result = applyAction(this.world, action);
    advance(this.world, this.library, 0); // let a cut or an ending show on the same call
    this.notify();
    return result;
  }

  /** SYS-10, KIRO-10 (D-191, KI-190): the Kiro client logs every call the server accepted, with the credits it reported. */
  noteKiro(call: KiroCall, credits?: number): void {
    emit(this.world, { kind: 'kiro', call, ...(credits !== undefined && { credits }) });
    this.notify();
  }

  pause(): boolean {
    return pause(this.world);
  }

  resume(): void {
    resume(this.world);
  }

  /** The sql.js database, brought up to date with the world on every call. */
  async db(): Promise<GameDb> {
    if (!this.baseline) throw new Error('Engine.db() needs the baseline juiceshop.sqlite bytes (EngineOptions.baseline)');
    this.gameDb ??= openBaseline(this.baseline);
    const g = await this.gameDb;
    syncDb(g, this.world);
    return g;
  }

  accessLog(): string {
    return renderAccessLog(this.world);
  }

  appLog(): string {
    return renderAppLog(this.world);
  }

  /** SYS-20 a: the busiest addresses in the last real minute (at most `n`), with request and error counts. */
  topTalkers(n = 10): Talker[] {
    return topTalkers(this.world, { n });
  }

  /** SYS-20 b: requests, 4xx and 5xx per real minute since the start, the last point the current minute. */
  errorRate(): ErrorRatePoint[] {
    return errorRate(this.world);
  }

  /** SYS-20, D-292: the last real minute's visitors in plain words; the unusual ones listed, the shoppers folded. */
  visitors(n = 12): Visitors {
    return visitors(this.world, { n });
  }

  /** SYS-14: the breach-notification clock for the comms console (idle until a breach is confirmed). */
  notificationClock(): NotificationClock {
    return notificationClock(this.world);
  }

  files(): VFile[] {
    return this.world.files.map((f) => ({ ...f }));
  }

  evidence(): Evidence[] {
    return this.world.evidence.map((e) => ({ ...e }));
  }

  subscribe(fn: (world: World) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(): void {
    for (const fn of this.listeners) fn(this.world);
  }
}
