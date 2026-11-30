// D-321: 2-3 suggested commands under the prompt on Easy and Medium, reading, inspecting or snapshotting only.
import { describe, expect, it } from 'vitest';
import { TRAINING_STEPS } from '../../content/kiro-fallback';
import { Engine } from '../../engine/engine';
import type { Alert, World } from '../../engine/state';
import { makeFixture } from '../../shell/test-fixtures/fixture';
import { isSafeSuggestion, suggestionsFor } from './suggest';

const GATES = ['front door', 'login', 'passwords', 'search', 'sign-up', 'admin API', 'products', 'uploads', 'feedback', 'a leaky tap'];

function withAlert(world: World, gate: string): World {
  const a = { id: 900, about: 'ATK-01', openedAt: world.clock.gameMs, route: '/', symptom: 'unusual activity', gate } as Alert;
  world.alerts.push(a);
  return world;
}

/** Every command a fixing step would use: none of these may ever be suggested. */
const FIXES = /^(iptables|rm|systemctl|flag|sqlite3|cp|mkdir|curl|nmap|ping)\b|\|\s*(iptables|rm|systemctl|flag|sqlite3)\b/;

describe('suggestionsFor (D-321)', () => {
  it('gives 2-3 suggestions on Easy and Medium for the quiet, every gate and every drill step; none on Insanity', () => {
    for (const level of ['easy', 'medium'] as const) {
      const quiet = new Engine({ seed: 1, difficulty: level }).world;
      expect(suggestionsFor(quiet, level).length).toBeGreaterThanOrEqual(2);
      for (const g of GATES) {
        const n = suggestionsFor(withAlert(new Engine({ seed: 1, difficulty: level }).world, g), level).length;
        expect(n, `${level} ${g}`).toBeGreaterThanOrEqual(2);
        expect(n, `${level} ${g}`).toBeLessThanOrEqual(3);
      }
      for (const s of TRAINING_STEPS) {
        const n = suggestionsFor(quiet, level, s.id).length;
        expect(n, s.id).toBeGreaterThanOrEqual(2);
        expect(n, s.id).toBeLessThanOrEqual(3);
      }
    }
    const hard = new Engine({ seed: 1, difficulty: 'hard' }).world;
    expect(suggestionsFor(hard, 'hard')).toEqual([]);
    expect(suggestionsFor(withAlert(hard, 'search'), 'hard')).toEqual([]);
    expect(suggestionsFor(hard, 'hard', 'evidence')).toEqual([]);
  });

  it('never suggests a fixing command or an address, for any gate or drill step', () => {
    const all: string[] = [];
    for (const g of GATES) all.push(...suggestionsFor(withAlert(new Engine({ seed: 1, difficulty: 'easy' }).world, g), 'easy').map((s) => s.cmd));
    for (const s of TRAINING_STEPS) all.push(...suggestionsFor(new Engine({ seed: 1, difficulty: 'easy' }).world, 'easy', s.id).map((x) => x.cmd));
    for (const cmd of all) {
      expect(cmd).not.toMatch(FIXES);
      expect(cmd).not.toMatch(/\b(?:\d{1,3}\.){3}\d{1,3}\b/);
      expect(isSafeSuggestion(cmd), cmd).toBe(true);
    }
  });

  it("the drill's evidence step suggests its own snapshot (KI-320)", () => {
    const cmds = suggestionsFor(new Engine({ scenario: 'training' }).world, 'easy', 'evidence').map((s) => s.cmd);
    expect(cmds[0]).toMatch(/^tar czf \/evidence\/drill\.tgz \/var\/log/);
  });

  it('the safety check refuses what fixes or changes the shop', () => {
    for (const bad of [
      'iptables -A INPUT -s 10.0.0.1 -j DROP',
      'rm /srv/juice-shop/uploads/x.php',
      'systemctl stop nginx',
      'flag 10.0.0.1',
      'grep x /var/log/nginx/access.log | iptables -A INPUT',
      'cat /var/log/nginx/access.log > /tmp/x',
      'tail /var/log/nginx/access.log; rm x',
      "sqlite3 db \"UPDATE Users SET role='customer'\"",
      'whois 203.0.113.9',
    ])
      expect(isSafeSuggestion(bad), bad).toBe(false);
    expect(isSafeSuggestion("awk '{print $1}' /var/log/nginx/access.log | sort | uniq -c")).toBe(true);
    expect(isSafeSuggestion('tar czf /evidence/drill.tgz /var/log /srv/juice-shop/uploads')).toBe(true);
  });

  it('every suggestion runs in the shell and takes no action but a read or a snapshot', async () => {
    const f = makeFixture({ difficulty: 'easy', advanceMs: 30_000 });
    const cmds = new Set<string>();
    for (const g of GATES) for (const s of suggestionsFor(withAlert(makeFixture({ difficulty: 'easy' }).world, g), 'easy')) cmds.add(s.cmd);
    for (const s of TRAINING_STEPS) for (const x of suggestionsFor(f.world, 'easy', s.id)) cmds.add(x.cmd);
    for (const cmd of cmds) {
      const r = await f.shell.run(cmd);
      if (!cmd.startsWith('tar ')) expect(r.exitCode, `${cmd}\n${r.output}`).toBeLessThanOrEqual(1); // grep -c finding nothing exits 1
    }
    const types = new Set(f.actions().map((e) => e.action.type));
    for (const t of types) expect(['DEF-01', 'DEF-02', 'DEF-03', 'DEF-04', 'DEF-05']).toContain(t);
    expect(f.internalErrors).toEqual([]);
  });
});
