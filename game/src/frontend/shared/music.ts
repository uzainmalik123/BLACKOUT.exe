// The game's background music (UI-08, D-301, D-302): one player for the whole app, so a screen change crossfades
// instead of cutting. Each track is a licensed file in `public/audio/` (CREDITS.md), loaded the first time its scene
// needs it, looped, and played through Web Audio: track gain → the music bus (its own volume) → the master (the mute)
// → a limiter → the speakers. `App.tsx` names the scene for the title, menu and briefing; the night's director names
// its own and sets the tension. `mixFor` is the whole mix as a pure function (tested). The menu's Insanity warning
// (D-304) is a synthesized boom on the same context.

import { onUserGesture, registerSound } from './audio';

export type MusicScene = 'none' | 'menu' | 'cabin' | 'night' | 'insanity' | 'drill' | 'report';
export type TrackId = 'menu' | 'cabin' | 'bed' | 'tension' | 'insanity' | 'drill';

/** The files (served from `public/audio/`) and each one's level in the mix, set by ear against the night's rain. */
export const TRACKS: Record<TrackId, { file: string; level: number }> = {
  menu: { file: 'menu.ogg', level: 0.7 },
  cabin: { file: 'cabin.ogg', level: 0.45 },
  bed: { file: 'night-bed.ogg', level: 0.55 },
  tension: { file: 'tension.ogg', level: 0.4 },
  insanity: { file: 'insanity.ogg', level: 0.45 },
  drill: { file: 'drill.ogg', level: 0.35 },
};
export const TRACK_IDS = Object.keys(TRACKS) as TrackId[];

/** The music bus's default volume (the night's Music slider). */
export const MUSIC_DEFAULT = 0.7;
/** The crossfade's time constant, seconds (about three of them to arrive): a scene change takes about 2.5 s. */
export const FADE_S = 0.8;

/** The tension the open alerts make (D-301): none 0, one 0.45, two 0.75, three or more 1. */
export function tensionFor(openAlerts: number): number {
  if (openAlerts <= 0) return 0;
  if (openAlerts === 1) return 0.45;
  if (openAlerts === 2) return 0.75;
  return 1;
}

/**
 * Each track's gain (0..1, before the bus) for a scene. `tension` 0..1 brings the tension layer up in the night and
 * Insanity; `quiet` silences the cabin while the briefing video speaks (D-185: no music under the narration).
 */
export function mixFor(scene: MusicScene, tension = 0, quiet = false): Record<TrackId, number> {
  const t = Math.max(0, Math.min(1, tension));
  const m: Record<TrackId, number> = { menu: 0, cabin: 0, bed: 0, tension: 0, insanity: 0, drill: 0 };
  switch (scene) {
    case 'menu':
      m.menu = 1;
      break;
    case 'cabin':
      m.cabin = quiet ? 0 : 1;
      break;
    case 'night':
      m.bed = 1;
      m.tension = t;
      break;
    case 'insanity':
      m.insanity = 1;
      m.tension = 0.35 + 0.65 * t;
      break;
    case 'drill':
      m.drill = 1;
      break;
    case 'report':
      m.bed = 0.5;
      break;
    case 'none':
      break;
  }
  for (const id of TRACK_IDS) m[id] *= TRACKS[id].level;
  return m;
}

interface Track {
  el: HTMLAudioElement;
  gain: GainNode;
  /** Whether the mix wants it heard now. */
  wanted: boolean;
  /** When (context seconds) it was last asked to fade out: it is paused once the fade is long over. */
  fadedAt: number;
}

class Music {
  private ctx: AudioContext | null = null;
  private bus: GainNode | null = null;
  private master: GainNode | null = null;
  private tracks: Partial<Record<TrackId, Track>> = {};
  private scene: MusicScene = 'none';
  private tension = 0;
  private quiet = false;
  private volume = MUSIC_DEFAULT;
  private muted = false;
  private off: Array<() => void> = [];
  private idle: ReturnType<typeof setInterval> | undefined;

  private static supported(): boolean {
    return typeof window !== 'undefined' && typeof window.AudioContext === 'function' && typeof Audio === 'function';
  }

  /** Made the first time music is asked for: the context, the bus, the mute, the limiter. */
  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (!Music.supported()) return null;
    try {
      const ctx = new AudioContext();
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -6;
      limiter.ratio.value = 12;
      limiter.connect(ctx.destination);
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 1;
      master.connect(limiter);
      const bus = ctx.createGain();
      bus.gain.value = this.volume;
      bus.connect(master);
      this.ctx = ctx;
      this.master = master;
      this.bus = bus;
      this.off.push(
        registerSound({
          scope: 'app',
          stop: () => this.stop(),
          setMuted: (m) => {
            this.muted = m;
            if (this.ctx && this.master) this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.05);
          },
        }),
        // a context made before the player's first key or click starts suspended; a refused play() waits for one (D-300)
        onUserGesture(() => this.unlock()),
      );
      this.idle = setInterval(() => this.sleep(), 2000);
      return ctx;
    } catch {
      return null;
    }
  }

  private unlock(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    const want = mixFor(this.scene, this.tension, this.quiet);
    for (const id of TRACK_IDS) {
      const t = this.tracks[id];
      if (t && want[id] > 0 && t.el.paused) void t.el.play().catch(() => undefined);
    }
  }

  private track(id: TrackId): Track | null {
    const have = this.tracks[id];
    if (have) return have;
    const ctx = this.ctx;
    if (!ctx || !this.bus) return null;
    const el = new Audio();
    el.loop = true;
    el.preload = 'auto';
    el.src = `${import.meta.env.BASE_URL}audio/${TRACKS[id].file}`;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    ctx.createMediaElementSource(el).connect(gain).connect(this.bus);
    const t = { el, gain, wanted: false, fadedAt: ctx.currentTime };
    this.tracks[id] = t;
    return t;
  }

  /** Move every track toward the mix: the new ones start (loaded now, the first time), the old ones fade. */
  private apply(): void {
    const ctx = this.scene === 'none' && !this.ctx ? null : this.ensure();
    if (!ctx) return;
    const want = mixFor(this.scene, this.tension, this.quiet);
    for (const id of TRACK_IDS) {
      const g = want[id];
      const t = g > 0 ? this.track(id) : this.tracks[id];
      if (!t) continue;
      t.gain.gain.cancelScheduledValues(ctx.currentTime);
      t.gain.gain.setTargetAtTime(g, ctx.currentTime, FADE_S);
      if (g === 0 && t.wanted) t.fadedAt = ctx.currentTime;
      t.wanted = g > 0;
      if (g > 0) {
        if (t.el.paused) void t.el.play().catch(() => undefined); // refused before a gesture: unlock() retries
      }
    }
  }

  /** A track silent for a while stops decoding (it stays loaded and resumes where it was). */
  private sleep(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const want = mixFor(this.scene, this.tension, this.quiet);
    for (const id of TRACK_IDS) {
      const t = this.tracks[id];
      if (t && want[id] === 0 && !t.el.paused && ctx.currentTime - t.fadedAt > FADE_S * 6) t.el.pause();
    }
  }

  setScene(scene: MusicScene): void {
    if (scene === this.scene) return;
    this.scene = scene;
    if (scene !== 'night' && scene !== 'insanity') this.tension = 0;
    if (scene !== 'cabin') this.quiet = false;
    this.apply();
  }

  /** 0..1, from the open alerts (`tensionFor`). */
  setTension(t: number): void {
    const v = Math.max(0, Math.min(1, t));
    if (Math.abs(v - this.tension) < 0.01) return;
    this.tension = v;
    this.apply();
  }

  /** The briefing video is speaking: the cabin's music steps aside. */
  setQuiet(on: boolean): void {
    if (on === this.quiet) return;
    this.quiet = on;
    this.apply();
  }

  /** 0..1 the music bus. */
  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.ctx && this.bus) this.bus.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.1);
  }

  /** The Insanity warning (D-304): a low boom, felt more than heard, on the music's context so the mute holds. */
  boom(): void {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    const t = ctx.currentTime + 0.02;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(70, t);
    o.frequency.exponentialRampToValueAtTime(32, t + 1.6);
    const knock = ctx.createOscillator();
    knock.type = 'triangle';
    knock.frequency.setValueAtTime(160, t);
    knock.frequency.exponentialRampToValueAtTime(60, t + 0.25);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.45, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
    const kg = ctx.createGain();
    kg.gain.setValueAtTime(0.0001, t);
    kg.gain.exponentialRampToValueAtTime(0.25, t + 0.01);
    kg.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    o.connect(g).connect(this.master);
    knock.connect(kg).connect(this.master);
    o.start(t);
    knock.start(t);
    o.stop(t + 2.7);
    knock.stop(t + 0.5);
  }

  get running(): boolean {
    return this.ctx?.state === 'running';
  }

  /** The page is going away: everything stops and is let go; the next scene builds it again. */
  stop(): void {
    for (const id of TRACK_IDS) {
      const t = this.tracks[id];
      if (!t) continue;
      t.el.pause();
      t.el.removeAttribute('src');
    }
    this.tracks = {};
    for (const f of this.off) f();
    this.off = [];
    clearInterval(this.idle);
    const ctx = this.ctx;
    this.ctx = null;
    this.bus = null;
    this.master = null;
    this.scene = 'none';
    if (ctx) void ctx.close().catch(() => undefined);
  }
}

/** The one music player. */
export const music = new Music();
