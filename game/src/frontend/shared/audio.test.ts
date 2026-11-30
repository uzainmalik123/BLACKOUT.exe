import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { activeSounds, installAudioLifecycle, isMasterMuted, onMasterMute, onUserGesture, registerSound, resetAudioForTests, setMasterMuted, stopAllAudio, type Sound } from './audio';

const sound = () => {
  const s = { stop: vi.fn(), setMuted: vi.fn() } satisfies Sound;
  return s;
};

/** A stand-in for `window`: records listeners and fires them. */
function fakeTarget() {
  const on = new Map<string, Set<() => void>>();
  return {
    addEventListener: (type: string, fn: () => void) => {
      if (!on.has(type)) on.set(type, new Set());
      on.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: () => void) => on.get(type)?.delete(fn),
    fire: (type: string) => on.get(type)?.forEach((fn) => fn()),
    count: (type: string) => on.get(type)?.size ?? 0,
  };
}

describe('shared audio: every sound stops when it should (D-220)', () => {
  beforeEach(() => resetAudioForTests());
  afterEach(() => resetAudioForTests());

  it('stopAllAudio stops every registered sound and cancels the speech the browser has queued', () => {
    const a = sound();
    const b = sound();
    registerSound(a);
    registerSound(b);
    const speech = { cancel: vi.fn() };
    stopAllAudio(speech);
    expect(a.stop).toHaveBeenCalledOnce();
    expect(b.stop).toHaveBeenCalledOnce();
    expect(speech.cancel).toHaveBeenCalledOnce();
  });

  it('a sound that throws while stopping does not keep the others playing', () => {
    const bad = { stop: () => { throw new Error('broken'); }, setMuted: vi.fn() };
    const good = sound();
    registerSound(bad);
    registerSound(good);
    expect(() => stopAllAudio({ cancel: vi.fn() })).not.toThrow();
    expect(good.stop).toHaveBeenCalledOnce();
  });

  it('closing, reloading or leaving the page stops all sound, and installing twice adds one handler, not two', () => {
    const win = fakeTarget();
    const speech = { cancel: vi.fn() };
    const s = sound();
    registerSound(s);
    const uninstall = installAudioLifecycle(win, speech);
    expect(installAudioLifecycle(win, speech)).toBe(uninstall);
    expect(win.count('pagehide')).toBe(1);
    expect(win.count('beforeunload')).toBe(1);
    win.fire('pagehide');
    expect(s.stop).toHaveBeenCalledOnce();
    expect(speech.cancel).toHaveBeenCalledOnce();
    win.fire('beforeunload');
    expect(speech.cancel).toHaveBeenCalledTimes(2);
    uninstall();
    expect(win.count('pagehide')).toBe(0);
  });

  it('the master mute silences every sound, cancels queued speech, keeps new sounds silent, and tells listeners', () => {
    const a = sound();
    registerSound(a);
    const heard: boolean[] = [];
    const stopListening = onMasterMute((m) => heard.push(m));
    const speech = { cancel: vi.fn() };
    setMasterMuted(true, speech);
    expect(isMasterMuted()).toBe(true);
    expect(a.setMuted).toHaveBeenLastCalledWith(true);
    expect(speech.cancel).toHaveBeenCalledOnce();
    const later = sound();
    registerSound(later);
    expect(later.setMuted).toHaveBeenCalledWith(true);
    setMasterMuted(false, speech);
    expect(a.setMuted).toHaveBeenLastCalledWith(false);
    expect(heard).toEqual([true, false]);
    stopListening();
    setMasterMuted(true, speech);
    expect(heard).toEqual([true, false]);
  });

  it('a sound removed from the registry is no longer stopped or counted', () => {
    const s = sound();
    const remove = registerSound(s);
    expect(activeSounds()).toBe(1);
    remove();
    expect(activeSounds()).toBe(0);
    stopAllAudio({ cancel: vi.fn() });
    expect(s.stop).not.toHaveBeenCalled();
  });
});

/** A stand-in for `document`: its visibility can be flipped and `visibilitychange` fired. */
function fakePage(state: 'visible' | 'hidden' = 'visible') {
  const t = fakeTarget();
  return Object.assign(t, {
    visibilityState: state as string,
    show(s: 'visible' | 'hidden') {
      this.visibilityState = s;
      t.fire('visibilitychange');
    },
  });
}

describe('shared audio: a page in the background is silent (D-307)', () => {
  beforeEach(() => resetAudioForTests());
  afterEach(() => resetAudioForTests());

  it('hiding the tab silences every sound and cancels queued speech; showing it brings them back; the master mute is untouched', () => {
    const win = fakeTarget();
    const page = fakePage();
    const speech = { cancel: vi.fn() };
    const a = sound();
    registerSound(a);
    const heard: boolean[] = [];
    onMasterMute((m) => heard.push(m));
    const off = installAudioLifecycle(win, speech, page);
    page.show('hidden');
    expect(a.setMuted).toHaveBeenLastCalledWith(true);
    expect(speech.cancel).toHaveBeenCalledOnce();
    expect(isMasterMuted()).toBe(false);
    expect(heard).toEqual([]);
    // a sound made while hidden (a line from a timer) starts silent
    const late = sound();
    registerSound(late);
    expect(late.setMuted).toHaveBeenLastCalledWith(true);
    page.show('visible');
    expect(a.setMuted).toHaveBeenLastCalledWith(false);
    expect(late.setMuted).toHaveBeenLastCalledWith(false);
    off();
    expect(page.count('visibilitychange')).toBe(0);
  });

  it('back in front, a player who muted stays muted; unmuting while hidden waits for the tab', () => {
    const page = fakePage();
    const a = sound();
    registerSound(a);
    const off = installAudioLifecycle(fakeTarget(), { cancel: vi.fn() }, page);
    setMasterMuted(true, { cancel: vi.fn() });
    page.show('hidden');
    page.show('visible');
    expect(a.setMuted).toHaveBeenLastCalledWith(true);
    page.show('hidden');
    setMasterMuted(false, { cancel: vi.fn() });
    expect(isMasterMuted()).toBe(false);
    expect(a.setMuted).toHaveBeenLastCalledWith(true);
    page.show('visible');
    expect(a.setMuted).toHaveBeenLastCalledWith(false);
    off();
  });

  it('a page opened in a background tab starts silent', () => {
    const a = sound();
    registerSound(a);
    const off = installAudioLifecycle(fakeTarget(), { cancel: vi.fn() }, fakePage('hidden'));
    expect(a.setMuted).toHaveBeenLastCalledWith(true);
    off();
  });
});

describe('shared audio: app sounds and the gesture unlock (D-300, D-301)', () => {
  beforeEach(() => resetAudioForTests());
  afterEach(() => resetAudioForTests());

  it('leaving a screen spares the music; the page going away stops it too', () => {
    const screen = sound();
    const music = { ...sound(), scope: 'app' as const };
    registerSound(screen);
    registerSound(music);
    stopAllAudio({ cancel: vi.fn() });
    expect(screen.stop).toHaveBeenCalledOnce();
    expect(music.stop).not.toHaveBeenCalled();
    const win = fakeTarget();
    const off = installAudioLifecycle(win, { cancel: vi.fn() });
    win.fire('pagehide');
    expect(music.stop).toHaveBeenCalledOnce();
    off();
  });

  it('onUserGesture runs on a key, a click and a touch, survives a throwing handler, and stops listening', () => {
    const win = fakeTarget();
    const fn = vi.fn();
    const off = onUserGesture(fn, win);
    win.fire('keydown');
    win.fire('pointerdown');
    win.fire('touchstart');
    expect(fn).toHaveBeenCalledTimes(3);
    const off2 = onUserGesture(() => {
      throw new Error('no');
    }, win);
    expect(() => win.fire('keydown')).not.toThrow();
    off();
    off2();
    expect(win.count('keydown')).toBe(0);
  });
});
