// A command shown to the player (D-320): a chip with Copy (the clipboard) and Put in terminal (opens and focuses the
// terminal and fills its prompt; the player presses Enter). On Insanity, or outside the play screen, the command's
// text only. `CommandText` draws a text with its backticked commands as chips (chips.ts cuts it).

import { createContext, useContext, useState } from 'react';
import { chipParts, type Fill } from './chips';

export interface Commands {
  /** Copy and Put in terminal are shown (Easy, Medium, the drill). */
  buttons: boolean;
  /** Puts a command in the terminal's prompt, opening and focusing the terminal. Nothing runs. */
  put: (cmd: string) => void;
}

/** The play screen provides it; without it a chip is its text only. */
export const CommandsContext = createContext<Commands | null>(null);

export function Chip({ cmd }: { cmd: string }) {
  const c = useContext(CommandsContext);
  const [said, setSaid] = useState<string | null>(null);
  if (!c?.buttons)
    return (
      <code className="pl-chip is-plain" translate="no">
        {cmd}
      </code>
    );
  const copy = () => {
    const done = () => setSaid('copied');
    const refused = () => setSaid('select and copy'); // KI-322: the clipboard needs a secure page
    try {
      if (!navigator.clipboard?.writeText) return refused();
      navigator.clipboard.writeText(cmd).then(done, refused);
    } catch {
      refused();
    }
    window.setTimeout(() => setSaid(null), 1600);
  };
  return (
    <span className="pl-chip" onClick={(e) => e.stopPropagation()}>
      <code translate="no">{cmd}</code>
      <span className="pl-chip-acts">
        <button type="button" onClick={copy} title="Copy this command">
          {said ?? 'Copy'}
        </button>
        <button type="button" className="is-put" onClick={() => c.put(cmd)} title="Put this command in the terminal's prompt; you press Enter">
          Put in terminal
        </button>
      </span>
    </span>
  );
}

/** A text whose backticked commands are chips; other backticked code stays code, the rest prose. */
export function CommandText({ text, fill }: { text: string; fill?: Fill }) {
  return (
    <>
      {chipParts(text, fill).map((p, i) => (p.kind === 'cmd' ? <Chip key={i} cmd={p.text} /> : p.kind === 'code' ? <code key={i}>{p.text}</code> : <span key={i}>{p.text}</span>))}
    </>
  );
}
