// Commands shown to the player as chips (D-320, UI-11, UI-12), as pure logic: a text is cut into plain prose, plain
// code (a path or a route in backticks) and commands (what sits in backticks, or on a line of a ``` block, and starts
// with a command the workstation's shell knows). Chip.tsx draws a command as a chip with Copy and Put in terminal on
// Easy, Medium and in the drill, and as its text only on Insanity.

import { COMMAND_NAMES } from '../../shell/registry';

export type ChipPart = { kind: 'text'; text: string } | { kind: 'code'; text: string } | { kind: 'cmd'; text: string };

const KNOWN: ReadonlySet<string> = new Set(COMMAND_NAMES);

/** A command line the workstation runs: its first word is one of the shell's commands. */
export function isCommand(s: string): boolean {
  const first = s.trim().split(/\s+/)[0] ?? '';
  return KNOWN.has(first);
}

/** What a chip's placeholders are filled with; a placeholder with no value stays as it is. */
export interface Fill {
  ip?: string | null;
}

/** A command with its `<ip>` filled in, when there is one to fill it with. */
export function fillCommand(cmd: string, fill?: Fill): string {
  return fill?.ip ? cmd.replace(/<ip>/g, fill.ip) : cmd;
}

/**
 * A text cut into its parts (D-320): ``` blocks give one command per non-empty, non-comment line; `inline` spans are
 * commands when they start with a shell command, else plain code; everything else is prose. Placeholders are filled
 * from `fill` (the drill's suspect address).
 */
export function chipParts(text: string, fill?: Fill): ChipPart[] {
  const out: ChipPart[] = [];
  const prose = (t: string) => {
    if (!t) return;
    const last = out[out.length - 1];
    if (last?.kind === 'text') last.text += t;
    else out.push({ kind: 'text', text: t });
  };
  const span = (t: string) => {
    if (isCommand(t)) out.push({ kind: 'cmd', text: fillCommand(t.trim(), fill) });
    else out.push({ kind: 'code', text: t });
  };
  const blocks = text.split(/```[a-z]*\n?/);
  blocks.forEach((chunk, i) => {
    if (i % 2 === 1) {
      // inside a ``` block: each command line is a chip; a # comment or a stray line stays prose
      for (const line of chunk.split('\n')) {
        const l = line.trim();
        if (!l) continue;
        if (isCommand(l)) out.push({ kind: 'cmd', text: fillCommand(l, fill) });
        else prose(`${l}\n`);
      }
      return;
    }
    const bits = chunk.split('`');
    if (bits.length % 2 === 0) {
      // an unmatched backtick: no code in this chunk, the text as it was
      prose(chunk);
      return;
    }
    bits.forEach((b, j) => (j % 2 === 1 ? span(b) : prose(b)));
  });
  return out;
}

/** The commands a text holds, in order (what its chips would put in the terminal). */
export function commandsIn(text: string, fill?: Fill): string[] {
  return chipParts(text, fill).flatMap((p) => (p.kind === 'cmd' ? [p.text] : []));
}
