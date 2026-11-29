// The gates in plain words (D-291, D-295): one line per gate, for players who have never seen a web shop from the
// inside. Keyed by the engine's gate names (`engine/alerts.ts` `gateOf`), which the battlefield's entrances also use.
// Shown on Easy and Medium wherever a gate is named; Insanity shows the names only. Never Death, a move or a technique.

import { TAPS } from '../rules/taps';

/** Each gate's one-line label: what it is in the shop, not how it is attacked. */
export const GATE_WORDS: Readonly<Record<string, string>> = {
  'front door': "the shop's pages anyone can visit",
  login: 'where staff and customers sign in',
  passwords: "where people's passwords are checked and reset",
  'sign-up': 'where new customers make an account',
  search: 'the product search box',
  'admin API': 'the back office only staff should reach',
  products: 'the product list staff edit',
  uploads: 'where files are sent to the shop',
  feedback: 'the customer feedback form',
  'open logs': "the shop's own visitor records, left open on the web",
  'photo wall': "the customers' photo wall",
  reviews: 'the product reviews customers leave',
};

/** A gate's label, or null for a name the table doesn't know (a test keeps that from happening). */
export function gateWords(gate: string): string | null {
  return GATE_WORDS[gate] ?? GATE_WORDS[gate.toLowerCase()] ?? null;
}

/** The leaky taps' gate names (the engine names a tap's alert by its tap, lower-cased). */
export const TAP_GATES: readonly string[] = TAPS.map((t) => t.name.toLowerCase());

/**
 * The first alert's card (D-295): what is happening at that gate, in plain words. What the visitor does, never who
 * it is, how to stop it, or what the attack is called.
 */
export const FIRST_ALERT_WHAT: Readonly<Record<string, string>> = {
  'front door': 'Someone is asking the shop for page after page, far faster than any shopper could.',
  login: 'Someone signed in without using a web browser: a program did it.',
  passwords: 'Someone is trying password after password, hoping one of them opens an account.',
  'sign-up': 'A new account appeared, and it has staff powers.',
  search: "Someone's searches are making the shop fail.",
  'admin API': 'Someone is pulling the staff-only list of accounts, fast.',
  products: 'Something is happening to the product list that shoppers never do.',
  uploads: 'A file nobody expected has appeared in the shop.',
  feedback: 'Someone is flooding the feedback form.',
};

/** A leak's alert, or any gate the table above doesn't word. */
export const FIRST_ALERT_OTHER = 'A program keeps coming back to the same page, collecting what it shows.';

/** Where to look, on every gate: the visitor that stands out. Never the address, the action or the command. */
export const FIRST_ALERT_LOOK = {
  visitors: 'Open the Logs window on the dock and look at its Visitors: the one that stands out from the shoppers is the one doing this, and its line says what it did.',
  traffic: 'The Traffic window shows the same thing as a picture: one address towering over the rest.',
} as const;
