/// <reference types="node" />
// D-283 (KI-280): Insanity's night lasts its 15 minutes. Whole runs on the committed recordings, seeds 1-5, four
// players: idle, block-only (SIM-2's: every address of his and of the waves blocked as it shows), SIM-5's playbook,
// and the playbook that spares the shoppers (no feature switched off, the Gnawer left to its waves, each alert decided).
// `INSANITY_TABLE=<file> npx vitest run src/engine/insanity.test.ts` writes the measured table to <file>.
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SOUL_DOORS } from '../rules/moves';
import type { MoveId, PlayerAction } from '../rules/vocabulary';
import { evaluate } from './assess';
import { CONFIG } from './config';
import { eventsOfKind, type GameEvent } from './log';
import { runSim, type ScriptedPlayer, type SimResult } from './sim';
import { committedLibrary } from './test-fixtures/committed';
import { playbook, reactor } from './test-fixtures/players';
import { WHOLE_RUN_TIMEOUT_MS } from './test-fixtures/timeouts';

const REAL_MIN = 60_000;
const real = committedLibrary();
const SEEDS = [1, 2, 3, 4, 5];
const SHIFT_VERDICTS: ReadonlySet<string> = new Set(['clean-handover', 'rough-handover', 'walked-away']);

/** SIM-2's player: every address of his and of the waves, blocked 4 s after it shows, kept on the list until the block takes. */
function blockOnly(): ScriptedPlayer {
  const wanted = new Set<string>();
  const react = reactor((e) => {
    for (const ip of e.kind === 'move-started' ? [e.ip] : e.kind === 'wave-started' ? e.ips : []) wanted.add(ip);
  }, 4000);
  return (w, ms) => {
    react(w, ms);
    return [...wanted].filter((ip) => !w.firewall.blocked.includes(ip)).map((ip) => ({ type: 'DEF-06', ip, op: 'add' }) as PlayerAction);
  };
}
const PLAYERS = { idle: (): ScriptedPlayer => () => [], 'block-only': blockOnly, playbook: () => playbook(), 'playbook, sparing shoppers': () => playbook({ spareShoppers: true }) } as const;
type PlayerName = keyof typeof PLAYERS;
const NAMES = Object.keys(PLAYERS) as PlayerName[];

const runs = new Map<string, SimResult>();
function night(seed: number, player: PlayerName): SimResult {
  const key = `${player} ${seed}`;
  if (!runs.has(key)) runs.set(key, runSim({ seed, difficulty: 'hard', library: real, maxRealMs: 16 * REAL_MIN, player: PLAYERS[player]() }));
  return runs.get(key)!;
}
const endedAtMin = (r: SimResult) => (eventsOfKind(r.world, 'ending')[0]?.t ?? r.world.clock.gameMs) / 30 / REAL_MIN;
const count = (r: SimResult, kind: GameEvent['kind']) => r.events.filter((e) => e.kind === kind).length;

describe('Insanity: the 15-minute night (D-283, KI-280)', { timeout: 5 * WHOLE_RUN_TIMEOUT_MS }, () => {
  it('the measured table: the idle player loses early, the playbook that spares the shoppers holds the whole night', () => {
    const rows: string[] = [];
    for (const player of NAMES) {
      for (const seed of SEEDS) {
        const r = night(seed, player);
        const w = r.world;
        rows.push(`| ${[player, seed, endedAtMin(r).toFixed(1), w.ending ?? '-', `${w.souls.stolen.length}/${w.souls.total}`, Math.round(w.heartbeat),
          count(r, 'move-started'), count(r, 'retreated'), count(r, 'death-back'), count(r, 'wave-started'), count(r, 'wave-turned-away'), count(r, 'tap-opened'), count(r, 'tap-probed')].join(' | ')} |`);
      }
    }
    const head = '| player | seed | ended (real min) | ending | souls lost | heartbeat | his moves | retreats | back | waves | turned away | taps | probed |';
    if (process.env['INSANITY_TABLE']) writeFileSync(process.env['INSANITY_TABLE'], [head, '|---|---|---|---|---|---|---|---|---|---|---|---|---|', ...rows].join('\n') + '\n');
    for (const seed of SEEDS) {
      const idle = night(seed, 'idle');
      expect(['flatline', 'souls-lost'], `idle ${seed}`).toContain(idle.world.ending);
      expect(endedAtMin(idle), `idle ${seed}`).toBeLessThan(8);
    }
    const spared = SEEDS.map((seed) => night(seed, 'playbook, sparing shoppers'));
    expect(spared.filter((r) => endedAtMin(r) >= 14.5).length).toBeGreaterThanOrEqual(4); // "mostly": a seed may flatline in its last minute
    for (const r of spared) {
      expect(count(r, 'retreated'), `seed ${r.world.seed}`).toBeGreaterThanOrEqual(2); // pushed out, back, pushed out again
      expect(count(r, 'death-back'), `seed ${r.world.seed}`).toBeGreaterThanOrEqual(2);
      if (endedAtMin(r) >= 15) expect(SHIFT_VERDICTS, `seed ${r.world.seed}`).toContain(r.world.ending); // the verdict is the 15-minute mark's
    }
  });

  it('nothing but a flatline, every soul or the shift ends an Insanity night: never banished, never "the return"', () => {
    for (const player of NAMES) {
      for (const seed of SEEDS) {
        const r = night(seed, player);
        expect(count(r, 'banished'), `${player} ${seed}`).toBe(0);
        expect(count(r, 'return'), `${player} ${seed}`).toBe(0);
        expect(['flatline', 'souls-lost', ...SHIFT_VERDICTS], `${player} ${seed}`).toContain(r.world.ending);
        if (SHIFT_VERDICTS.has(r.world.ending!)) expect(eventsOfKind(r.world, 'ending')[0]!.t).toBe(CONFIG.hard.shiftGameMs);
      }
    }
  });

  it("D-41's fairness holds all night: never two soul doors or the same move at once, one wave at a time, and each comeback waits its pause and comes from a fresh address", () => {
    const { min, max } = CONFIG.hard.returns!.pauseGameMs;
    for (const player of NAMES) {
      for (const seed of SEEDS) {
        const r = night(seed, player);
        let waves = 0;
        const running: MoveId[] = [];
        for (const e of r.events) {
          if (e.kind === 'wave-started') expect(++waves, `${player} ${seed}`).toBe(1);
          if (e.kind === 'wave-ended') waves--;
          if (e.kind === 'move-started') {
            expect(running, `${player} ${seed}`).not.toContain(e.move);
            running.push(e.move);
            expect(running.filter((m) => SOUL_DOORS.includes(m)).length, `${player} ${seed}`).toBeLessThanOrEqual(1);
          }
          if (e.kind === 'move-landed' || e.kind === 'move-cut') running.splice(running.indexOf(e.move), 1);
          if (e.kind === 'retreated') expect(running, `${player} ${seed}: nothing of his runs when he leaves`).toEqual([]);
        }
        for (const back of eventsOfKind(r.world, 'death-back')) {
          const away = eventsOfKind(r.world, 'retreated').findLast((e) => e.id < back.id)!;
          expect(back.t - away.t, `${player} ${seed}`).toBeGreaterThanOrEqual(min);
          expect(back.t - away.t, `${player} ${seed}`).toBeLessThanOrEqual(max + CONFIG.hard.directorPeriodGameMs);
          const before = new Set(eventsOfKind(r.world, 'move-started').filter((e) => e.id < back.id).map((e) => e.ip));
          const next = eventsOfKind(r.world, 'move-started').find((e) => e.id > back.id);
          if (next) expect(before.has(next.ip), `${player} ${seed}: back from a fresh address`).toBe(false);
        }
      }
    }
  });

  it('back after a retreat he starts from the scan again, its quiet variant first, and the pests keep arriving after minute 10', () => {
    for (const seed of SEEDS) {
      const r = night(seed, 'playbook, sparing shoppers');
      for (const back of eventsOfKind(r.world, 'death-back')) {
        const next = eventsOfKind(r.world, 'move-started').find((e) => e.id > back.id);
        if (!next) continue;
        expect(next.stage, `seed ${seed}`).toBe(1);
        expect(next.variant, `seed ${seed}`).toBe('b'); // ATK-01.b, the quiet scan
      }
      const late = r.events.filter((e) => e.t > 10 * REAL_MIN * 30);
      expect(late.some((e) => e.kind === 'wave-started' || e.kind === 'wave-turned-away'), `seed ${seed}`).toBe(true);
    }
  });

  it("the judge grades the whole night: each return noticed and held or not, souls kept and uptime; other levels' reports unchanged", () => {
    const r = night(1, 'playbook, sparing shoppers');
    const { facts } = evaluate(r.world);
    const labels = facts.map((f) => f.label);
    expect(labels).toContain('Souls kept');
    expect(labels).toContain('Uptime');
    expect(facts.find((f) => f.label === 'Returns held at the door')?.value).toMatch(/^\d+ of \d+$/);
    expect(labels.filter((l) => l.startsWith('Return ')).length).toBe(count(r, 'death-back'));
    const medium = runSim({ seed: 1, difficulty: 'medium', library: real, player: playbook() });
    expect(evaluate(medium.world).facts.map((f) => f.label)).not.toContain('Uptime');
    expect(evaluate(medium.world).facts.map((f) => f.label).filter((l) => l.startsWith('Return'))).toEqual([]);
  });
});
