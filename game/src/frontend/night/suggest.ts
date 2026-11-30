// Suggested commands under the terminal's prompt (D-321, UI-11), as pure logic: 2-3 commands for what is happening
// now, from the drill's current step or the open alert's gate. A suggestion only reads, inspects or snapshots: it never
// blocks, patches, deletes or changes anything, and never names an address (the player's fix stays theirs to find).
// Easy and Medium only; none on Insanity.

import { TRAINING_STEPS } from '../../content/kiro-fallback';
import type { World } from '../../engine/state';
import type { Difficulty } from '../../rules/vocabulary';
import { DIAL } from '../shared/dial';
import { commandsIn } from './chips';
import { situationOf } from './situations';

export interface Suggestion {
  /** A few plain words on what it shows. */
  label: string;
  cmd: string;
}

const ACCESS = '/var/log/nginx/access.log';
const APP = '/var/log/juice-shop/app.log';

const WHO: Suggestion = { label: "who's knocking", cmd: `awk '{print $1}' ${ACCESS} | sort | uniq -c | sort -rn | head -n 5` };
const TAIL: Suggestion = { label: 'latest traffic', cmd: `tail -n 10 ${ACCESS}` };
const STATUS: Suggestion = { label: 'answers by status', cmd: `awk '{print $9}' ${ACCESS} | sort | uniq -c | sort -rn` };
const LOGINS: Suggestion = { label: 'latest logins', cmd: `grep "/rest/user/login" ${ACCESS} | tail -n 8` };
const FAILED: Suggestion = { label: 'failed logins', cmd: `grep "/rest/user/login" ${ACCESS} | grep -c '" 401 '` };
const SEARCHES: Suggestion = { label: 'latest searches', cmd: `grep "/rest/products/search" ${ACCESS} | tail -n 6` };
const ERRORS: Suggestion = { label: 'app errors', cmd: `grep -c 'Error' ${APP}` };
const snapshot = (name: string): Suggestion => ({ label: 'snapshot the logs', cmd: `tar czf /evidence/${name}.tgz /var/log` });

/** The commands a suggestion may start a pipeline with: reading and inspecting only. */
const READS: ReadonlySet<string> = new Set(['cat', 'head', 'tail', 'grep', 'awk', 'sort', 'uniq', 'wc', 'cut', 'ls', 'file', 'sha256sum', 'ss', 'whois']);
const IPV4 = /\b(?:\d{1,3}\.){3}\d{1,3}\b/;

/**
 * A command a suggestion may carry (D-321): every stage of its pipeline is a read, or the whole line is one snapshot
 * into /evidence; no redirection, no chaining, no address.
 */
export function isSafeSuggestion(cmd: string): boolean {
  if (/[;&<>`$(]/.test(cmd.replace(/'[^']*'|"[^"]*"/g, '')) || IPV4.test(cmd)) return false;
  if (/^tar czf \/evidence\/[A-Za-z0-9._-]+\.tgz( \/[\w./-]+)+$/.test(cmd.trim())) return true;
  return cmd
    .replace(/'[^']*'|"[^"]*"/g, '""')
    .split('|')
    .every((stage) => READS.has(stage.trim().split(/\s+/)[0] ?? ''));
}

/** The drill's suggestions per step: reading what the step is about; the evidence step's own snapshot. */
function drillSuggestions(step: string): Suggestion[] {
  switch (step) {
    case 'room':
      return [TAIL, WHO];
    case 'flag':
    case 'block':
      return [WHO, STATUS, TAIL];
    case 'rate-limit':
      return [LOGINS, FAILED];
    case 'search-off':
      return [SEARCHES, ERRORS];
    case 'patch':
      return [SEARCHES, ERRORS, TAIL];
    case 'evidence': {
      const text = TRAINING_STEPS.find((s) => s.id === 'evidence')?.lines.join(' ') ?? '';
      const tar = commandsIn(text).find((c) => c.startsWith('tar '));
      return [tar ? { label: 'snapshot the logs', cmd: tar } : snapshot('drill'), TAIL];
    }
    default:
      return [WHO, TAIL];
  }
}

/** The 2-3 suggestions for now (D-321), or none on a level without them. `drillStep` is the drill's current step id. */
export function suggestionsFor(world: World, level: Difficulty, drillStep?: string): Suggestion[] {
  if (!DIAL[level].suggestions) return [];
  let list: Suggestion[];
  if (drillStep) list = drillSuggestions(drillStep);
  else {
    const s = situationOf(world);
    if (s.key === 'quiet') list = [WHO, TAIL];
    else {
      const look = s.look.cmd && !s.look.cmd.includes('{target}') ? { label: s.look.label.toLowerCase().replace(/\?$/, ''), cmd: s.look.cmd } : null;
      list = [...(look ? [look] : []), TAIL, WHO, snapshot(`evidence-${world.evidence.length + 1}`)];
    }
  }
  const seen = new Set<string>();
  return list.filter((x) => isSafeSuggestion(x.cmd) && !seen.has(x.cmd) && seen.add(x.cmd)).slice(0, 3);
}
