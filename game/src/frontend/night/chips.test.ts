// D-320: commands shown to the player become chips; prose and plain code (a path, a route) stay as they are.
import { describe, expect, it } from 'vitest';
import { TRAINING_STEPS } from '../../content/kiro-fallback';
import { marksFor } from './coachPlan';
import { chipParts, commandsIn, fillCommand, isCommand } from './chips';
import { cheatRows } from './Tools';

describe('chipParts (D-320)', () => {
  it('cuts a backticked command out of prose, and keeps the prose around it', () => {
    expect(chipParts('Open it and type `flag 10.0.0.1` in the terminal.')).toEqual([
      { kind: 'text', text: 'Open it and type ' },
      { kind: 'cmd', text: 'flag 10.0.0.1' },
      { kind: 'text', text: ' in the terminal.' },
    ]);
  });

  it('a path or a route in backticks is plain code, not a command', () => {
    expect(chipParts('look at `/rest/user/login` now')).toEqual([
      { kind: 'text', text: 'look at ' },
      { kind: 'code', text: '/rest/user/login' },
      { kind: 'text', text: ' now' },
    ]);
    expect(isCommand('/var/log')).toBe(false);
    expect(isCommand('tar czf /evidence/a.tgz /var/log')).toBe(true);
    expect(isCommand('rmdir x')).toBe(false); // not a command the workstation knows
  });

  it('a ``` block gives one chip per command line; its # comments stay prose', () => {
    const parts = chipParts("Try this:\n```bash\n# who is loudest\nawk '{print $1}' /var/log/nginx/access.log | sort\nwhois <ip>\n```\nThat's all.");
    expect(parts.filter((p) => p.kind === 'cmd').map((p) => p.text)).toEqual(["awk '{print $1}' /var/log/nginx/access.log | sort", 'whois <ip>']);
    expect(parts.some((p) => p.kind === 'text' && p.text.includes('# who is loudest'))).toBe(true);
  });

  it('text with no backticks, or an unmatched one, is one prose part', () => {
    expect(chipParts('All quiet.')).toEqual([{ kind: 'text', text: 'All quiet.' }]);
    expect(chipParts("it's a ` stray")).toEqual([{ kind: 'text', text: "it's a ` stray" }]);
  });

  it('fills <ip> with the suspect when there is one, and leaves it for the player when not', () => {
    expect(commandsIn('type `iptables -A INPUT -s <ip> -j DROP`', { ip: '198.51.100.7' })).toEqual(['iptables -A INPUT -s 198.51.100.7 -j DROP']);
    expect(commandsIn('type `flag <ip>`', { ip: null })).toEqual(['flag <ip>']);
    expect(fillCommand('whois <ip>')).toBe('whois <ip>');
  });

  it("every command the drill's texts name becomes a chip, the evidence step's snapshot among them (KI-321)", () => {
    const all = TRAINING_STEPS.flatMap((s) => marksFor(s).flatMap((m) => commandsIn(m.text)));
    expect(all).toEqual(expect.arrayContaining(['flag <ip>', 'iptables -A INPUT -s <ip> -j DROP']));
    expect(all.some((c) => c.startsWith('tar czf /evidence/drill.tgz /var/log'))).toBe(true);
    // no backticked span in a drill text is left as plain code when it is a command
    for (const s of TRAINING_STEPS) for (const l of s.lines) for (const p of chipParts(l)) if (p.kind === 'code') expect(isCommand(p.text)).toBe(false);
  });

  it("every cheat-sheet example is a command chip's text", () => {
    for (const r of cheatRows()) expect(isCommand(r.example), r.name).toBe(true);
  });
});
