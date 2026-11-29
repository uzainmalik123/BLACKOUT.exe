// TEST-ONLY. The scripted players the playthrough sims (SYS-16) and the Insanity night sims (D-283) share: a reactor
// that answers each event a moment after it happened, and the playbook's steps (detect, contain, eradicate, recover).
import { MINION_BY_ID } from '../../rules/minions';
import { MOVE_BY_ID } from '../../rules/moves';
import { TAP_BY_ID } from '../../rules/taps';
import type { Feature, MinionId, MoveId, Patch, PlayerAction, Stopper } from '../../rules/vocabulary';
import { eventsOfKind, type GameEvent } from '../log';
import { renderAccessLog } from '../replay';
import type { ScriptedPlayer } from '../sim';
import type { World } from '../state';

export type Act = (a: PlayerAction) => void;

/** A player that reacts to each new event once, in order, `reactAfterRealMs` after it happened (nobody reads a log instantly). */
export function reactor(onEvent: (e: GameEvent, w: World, act: Act) => void, reactAfterRealMs = 1000): ScriptedPlayer {
  let seen = 0;
  return (w, realElapsed) => {
    const out: PlayerAction[] = [];
    const act: Act = (a) => out.push(a);
    for (; seen < w.events.length && w.events[seen]!.t / 30 + reactAfterRealMs <= realElapsed; seen++) onEvent(w.events[seen]!, w, act);
    return out;
  };
}

/** A focused read of an address's lines in the access log, as the player's grep shows them (a relevant look, D-115). */
export function investigate(w: World, ip: string): PlayerAction {
  const shown = renderAccessLog(w).split('\n').filter((l) => l.startsWith(`${ip} `)).slice(-20);
  return { type: 'DEF-01', query: `grep ${ip} /var/log/nginx/access.log`, shown, shownTotal: shown.length };
}

/** Close a minion wave with its one correct action (PRD §4). */
export function closeMinion(minion: MinionId, act: Act): void {
  for (const s of MINION_BY_ID[minion].closedBy) {
    if (s.action === 'DEF-12') act({ type: 'DEF-12', rule: s.rule });
    if (s.action === 'DEF-07') act({ type: 'DEF-07' });
    if (s.action === 'DEF-10') act({ type: 'DEF-10', feature: s.feature, enabled: true });
  }
}

/** The containment the playbook applies when a move starts: close the route it uses, fast, then the real fix. */
export function contain(move: MoveId, ip: string, w: World, act: Act, options: { noLoginRateLimit?: boolean; skipPatch?: Patch; skipFeature?: Feature; keepFeatures?: boolean } = {}): void {
  const stoppers: Stopper[] = MOVE_BY_ID[move].stoppedBy;
  for (const s of stoppers) {
    if (s.action === 'DEF-10' && s.feature !== options.skipFeature && !(options.keepFeatures && s.feature !== 'feedback-captcha')) act({ type: 'DEF-10', feature: s.feature, enabled: s.feature === 'feedback-captcha' });
    if (s.action === 'DEF-12') act({ type: 'DEF-12', rule: s.rule });
    if (s.action === 'DEF-13' && s.patch !== options.skipPatch) act({ type: 'DEF-13', patch: s.patch });
    if (s.action === 'DEF-07' && !options.noLoginRateLimit) act({ type: 'DEF-07' });
    if (s.action === 'DEF-09') act({ type: 'DEF-09' });
    if (s.action === 'DEF-16' && s.account === 'admin') act({ type: 'DEF-16', email: 'admin@juice-sh.op' });
  }
  if (stoppers.every((s) => 'undo' in s)) act({ type: 'DEF-06', ip, op: 'add' }); // the strike moves: at least cut this variant
}

/** Recover from a defacement (DEF-17): restore the latest backup taken before the move started (its latest start: on Insanity he comes back, D-283). */
export function recover(move: MoveId, w: World, act: Act): void {
  if (w.defacements.some((d) => d.by === move)) {
    const started = eventsOfKind(w, 'move-started').findLast((e) => e.move === move)!;
    const backup = [...w.backups].reverse().find((b) => b.takenAt <= started.t)!;
    act({ type: 'DEF-17', backupId: backup.id });
  }
}

/** Eradicate what a landed move left behind (SIM-5): accounts, files, hijacks, the forged token, then recover. */
export function eradicate(move: MoveId, w: World, act: Act): void {
  for (const a of w.accounts) if (a.createdBy === move) act({ type: 'DEF-14', email: a.email });
  for (const f of w.files) if (f.plantedBy === move) act({ type: 'DEF-15', path: f.path });
  for (const a of w.accounts) if (a.hijackedBy === move && a.passwordResetAt === undefined) act({ type: 'DEF-16', email: a.email });
  if (MOVE_BY_ID[move].foothold === 'forged-token') act({ type: 'DEF-13', patch: 'token-verify' });
  recover(move, w, act);
}

/** Bring a feature back once its patch has landed (the recover step of containing well). */
const FEATURE_OF_PATCH = { search: 'search', registration: 'registration' } as const;
export function bringBack(e: GameEvent, act: Act): void {
  if (e.kind === 'patch-applied' && e.patch in FEATURE_OF_PATCH) act({ type: 'DEF-18', what: FEATURE_OF_PATCH[e.patch as keyof typeof FEATURE_OF_PATCH] });
}

/** D-44: a win needs every tap closed, so the winning players close each one as it opens. */
export function withTaps(player: ScriptedPlayer): ScriptedPlayer {
  return (w, realElapsed) => [...player(w, realElapsed), ...closingTaps(w)];
}

/**
 * D-42: the harvest sims measure the harvest, so their scripted players also close each leaky tap the moment it opens
 * (one WAF path block, as any player who reads the alert would).
 */
export function closingTaps(w: World): PlayerAction[] {
  return w.taps.open.filter((t) => !w.waf.some((r) => r.kind === 'block-path' && r.path === TAP_BY_ID[t.id].closedBy.rule.path))
    .map((t) => ({ type: 'DEF-12', rule: TAP_BY_ID[t.id].closedBy.rule }));
}

/**
 * SIM-5's playbook: snapshot at the first alert, read each new address, contain each move, close each wave and tap,
 * eradicate what lands, bring features back once patched, escalate a breach. `spareShoppers` (D-283, Insanity's long
 * night): contain with WAF rules, revokes and patches but never switch a shop feature off, leave the Gnawer (MIN-03)
 * to its short waves rather than rate-limit every shopper's /api calls for the rest of the night, and answer each alert
 * by flagging the address behind it (SYS-25: a read decides nothing, and on a long night the missed-decision dips add up).
 */
export function playbook(options: { spareShoppers?: boolean } = {}): ScriptedPlayer {
  const spare = options.spareShoppers === true;
  const keep = { keepFeatures: spare };
  let snapshotted = false;
  return withTaps(reactor((e, w, act) => {
    if (e.kind === 'alert-opened' && !snapshotted) {
      snapshotted = true;
      act({ type: 'DEF-05', name: 'initial' });
    }
    // what the change freeze refused before the first alert, applied once the incident is declared (D-230)
    if (e.kind === 'incident-declared') for (const live of w.replays.filter((x) => x.owner === 'death')) contain(live.move as MoveId, live.ip, w, act, keep);
    if (e.kind === 'alert-opened' && spare) { // decide: flag the address behind it (his live move's, else a wave's); a read alone decides nothing
      const ip = w.replays.filter((x) => x.owner === 'death').at(-1)?.ip ?? w.waves.at(-1)?.ips[0];
      if (ip !== undefined && !w.flags.some((f) => f.ip === ip)) act({ type: 'DEF-21', ip });
    }
    if (e.kind === 'move-started') act(investigate(w, e.ip)); // detect first: read what the new address did (D-260's bands judge noticing in seconds)
    if (e.kind === 'move-started') contain(e.move, e.ip, w, act, keep);
    if (e.kind === 'wave-started' && !(spare && e.minion === 'MIN-03')) closeMinion(e.minion, act);
    if (e.kind === 'move-landed') eradicate(e.move, w, act);
    bringBack(e, act);
    if (e.kind === 'souls-stolen' && w.comms.escalatedAt === undefined) {
      act({ type: 'DEF-19' });
      act({ type: 'DEF-20', to: 'legal' });
    }
  }));
}
