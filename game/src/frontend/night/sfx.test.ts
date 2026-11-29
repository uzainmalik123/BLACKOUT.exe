import { describe, expect, it } from 'vitest';
import type { GameEvent, GameEventBody } from '../../engine/log';
import { BUS_DEFAULTS, DEFAULT_VOLUME, KNOCK_HZ, TRIM } from './sound';
import { HORROR, sfxFor, type SfxContext } from './sfx';
import { kiroReplied, uiSoundFor, windowSound } from './uiSounds';

const ev = (b: GameEventBody): GameEvent => ({ t: 0, id: 1, ...b }) as GameEvent;
const real: SfxContext = { drill: false, insanity: false, alertsBefore: 3 };
const drill: SfxContext = { ...real, drill: true };

describe('the night is loud enough to hear (D-300)', () => {
  it('each path out is far above the old near-silent mix', () => {
    // the old mix: 0.35 (volume) × 0.35 / 0.75 / 0.6 (buses), no trim
    const old = { rain: 0.35 * 0.35, heart: 0.35 * 0.75, effects: 0.35 * 0.6 };
    for (const b of ['rain', 'heart', 'effects'] as const) {
      const now = DEFAULT_VOLUME * BUS_DEFAULTS[b] * TRIM[b];
      expect(now / old[b], b).toBeGreaterThan(4); // at least +12 dB
    }
  });
  it('the heartbeat has a knock small speakers can play', () => {
    expect(KNOCK_HZ).toBeGreaterThan(150);
  });
});

describe('a sound for each thing the player does (D-303)', () => {
  it('maps the actions to their sounds', () => {
    expect(sfxFor(ev({ kind: 'action', action: { type: 'DEF-21', ip: '1.2.3.4' }, ok: true }), real)).toEqual(['flag']);
    expect(sfxFor(ev({ kind: 'flag-confirmed', ip: '1.2.3.4', about: 'death' as never }), real)).toEqual(['flag-confirmed']);
    expect(sfxFor(ev({ kind: 'action', action: { type: 'DEF-06', ip: '1.2.3.4', op: 'add' }, ok: true }), real)).toEqual(['block']);
    expect(sfxFor(ev({ kind: 'action', action: { type: 'DEF-06', ip: '1.2.3.4', op: 'delete' }, ok: true }), real)).toEqual([]);
    expect(sfxFor(ev({ kind: 'action', action: { type: 'DEF-12', rule: { kind: 'sqli' } }, ok: true }), real)).toEqual(['waf']);
    expect(sfxFor(ev({ kind: 'rule-evaded', move: 'ATK-03' as never, rule: { kind: 'sqli' } }), real)).toEqual(['evaded']);
    expect(sfxFor(ev({ kind: 'action', action: { type: 'DEF-10', feature: 'search' as never, enabled: false }, ok: true }), real)).toEqual(['switch-off']);
    expect(sfxFor(ev({ kind: 'action', action: { type: 'DEF-10', feature: 'search' as never, enabled: true }, ok: true }), real)).toEqual([]);
    expect(sfxFor(ev({ kind: 'action', action: { type: 'DEF-13', patch: 'search' }, ok: true }), real)).toEqual(['tick']);
    expect(sfxFor(ev({ kind: 'patch-applied', patch: 'search' }), real)).toEqual(['bell']);
    expect(sfxFor(ev({ kind: 'action', action: { type: 'DEF-05', name: 'logs' }, ok: true }), real)).toEqual(['shutter']);
    expect(sfxFor(ev({ kind: 'souls-stolen', by: 'death' as never, count: 3, stolen: 3, total: 300 }), real)).toEqual(['souls']);
    expect(sfxFor(ev({ kind: 'ending', ending: 'clean-handover', souls: 0, heartbeat: 90 }), real)).toEqual(['handover']);
    expect(sfxFor(ev({ kind: 'ending', ending: 'flatline', souls: 0, heartbeat: 0 }), real)).toEqual([]);
  });

  it('a refused change buzzes; looking makes no sound of its own', () => {
    expect(sfxFor(ev({ kind: 'action', action: { type: 'DEF-06', ip: 'x', op: 'add' }, ok: false }), real)).toEqual(['error']);
    expect(sfxFor(ev({ kind: 'action', action: { type: 'DEF-01', query: 'grep x', shown: [] } as never, ok: false }), real)).toEqual([]);
  });

  it('the first alert of a real shift keeps her alarm; later ones, and the drill\'s, chime', () => {
    const open = ev({ kind: 'alert-opened', alert: 1, about: 'death' as never, route: '/', symptom: 's' });
    expect(sfxFor(open, { ...real, alertsBefore: 0 })).toEqual([]);
    expect(sfxFor(open, { ...real, alertsBefore: 1 })).toEqual(['alert']);
    expect(sfxFor(open, { ...drill, alertsBefore: 0 })).toEqual(['alert']);
  });

  it('Insanity opens with the warning\'s boom; other levels do not', () => {
    expect(sfxFor(ev({ kind: 'shift-begun' }), { ...real, insanity: true })).toEqual(['boom']);
    expect(sfxFor(ev({ kind: 'shift-begun' }), real)).toEqual([]);
  });

  it('the drill gets calm sounds only', () => {
    const all: GameEventBody[] = [
      { kind: 'souls-stolen', by: 'death' as never, count: 3, stolen: 3, total: 300 },
      { kind: 'shift-begun' },
      { kind: 'action', action: { type: 'DEF-21', ip: '1.2.3.4' }, ok: true },
      { kind: 'patch-applied', patch: 'search' },
    ];
    const heard = all.flatMap((b) => sfxFor(ev(b), { ...drill, insanity: true }));
    expect(heard.filter((k) => HORROR.has(k))).toEqual([]);
    expect(heard).toEqual(['flag', 'bell']);
  });
});

describe('the screen\'s own sounds (D-303)', () => {
  const el = (matches: string[]) => ({ closest: (sel: string) => (matches.includes(sel) ? {} : null) });
  it('a dock click, the terminal\'s keys and Enter', () => {
    expect(uiSoundFor({ type: 'click', target: el(['.pl-dock-item']) })).toBe('dock');
    expect(uiSoundFor({ type: 'click', target: el([]) })).toBeNull();
    const term = el(['[data-coach="terminal-input"]']);
    expect(uiSoundFor({ type: 'keydown', key: 'a', target: term })).toBe('key');
    expect(uiSoundFor({ type: 'keydown', key: 'Backspace', target: term })).toBe('key');
    expect(uiSoundFor({ type: 'keydown', key: 'Enter', target: term })).toBe('enter');
    expect(uiSoundFor({ type: 'keydown', key: 'Enter', repeat: true, target: term })).toBeNull();
    expect(uiSoundFor({ type: 'keydown', key: 'Shift', target: term })).toBeNull();
    expect(uiSoundFor({ type: 'keydown', key: 'a', target: el([]) })).toBeNull();
    expect(uiSoundFor({ type: 'keydown', key: 'a', target: null })).toBeNull();
  });
  it('windows opening and closing', () => {
    expect(windowSound(1, 2)).toBe('open');
    expect(windowSound(2, 1)).toBe('close');
    expect(windowSound(2, 2)).toBeNull();
  });
  it('Kiro\'s reply blips once, only after the player spoke', () => {
    const lines = [
      { id: 1, who: 'kiro' as const },
      { id: 2, who: 'you' as const },
      { id: 3, who: 'kiro' as const },
    ];
    expect(kiroReplied(lines.slice(0, 2), 0)).toBe(false);
    expect(kiroReplied(lines, 2)).toBe(true);
    expect(kiroReplied(lines, 3)).toBe(false);
  });
});
