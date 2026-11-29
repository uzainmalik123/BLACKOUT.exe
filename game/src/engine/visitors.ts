// Visitors (SYS-20, D-292): the recent access lines grouped by address into visitors, each with a plain-words line of
// what it did, for players who can't read a raw log yet. Read-only, like detection.ts: every number is counted from
// the lines, and only from what a log shows (method, path, status, user agent, time). The line's `by` is never read,
// so an attacker who behaves like a shopper is counted as one, exactly as a real log would show him; and no word here
// names Death, a minion, a move or a technique. `lineSigns` is one line's signs, for the log's highlight (D-293).
import { realMinuteGameMs } from './detection';
import { CONFIG } from './config';
import type { AccessLine, World } from './state';

type Line = Pick<AccessLine, 'method' | 'target' | 'status' | 'userAgent'>;

/** Paths no shopper asks for: WordPress, PHP, dotfiles, backups, admin panels (the probe detector's, and a few more). */
const PROBE = /\/wp-|\.php(\b|$)|\/\.env|\/\.git|\/\.aws|\/\.ds_store|phpmyadmin|\/pma\/|\.bak(\b|$)|\.sql(\b|$)|\.zip(\b|$)|\/\.htaccess|\/server-status|\/actuator|\/cgi-bin|\/owa\//i;
/** A page's own files: a shopper's browser fetches a dozen with every page. */
const ASSET = /\.(js|css|png|jpe?g|gif|svg|ico|woff2?|ttf|map)$/i;
/** What an injection looks like in a search: quotes and database words (a shopper types neither, D-65). */
const DB_WORDS = /'|%27|\bunion\b|\bselect\b|--|\bsleep\(/i;
/** Well-known tools, by their user agents, and the short name a player can look up. */
const TOOLS: ReadonlyArray<[RegExp, string]> = [
  [/fuzz faster u fool|ffuf/i, 'ffuf'],
  [/hydra/i, 'Hydra'],
  [/sqlmap/i, 'sqlmap'],
  [/zgrab/i, 'zgrab'],
  [/scrapy/i, 'Scrapy'],
  [/python-requests|python-urllib|aiohttp/i, 'Python'],
  [/^curl\//i, 'curl'],
  [/^wget/i, 'Wget'],
  [/go-http-client/i, 'Go'],
  [/nikto/i, 'Nikto'],
  [/gobuster/i, 'gobuster'],
  [/nmap/i, 'Nmap'],
];

/** The tool a user agent names, or null for a web browser. Anything that doesn't start like a browser is a tool. */
export function toolOf(userAgent: string): string | null {
  for (const [re, name] of TOOLS) if (re.test(userAgent)) return name;
  if (!userAgent || userAgent === '-') return 'no browser named';
  if (!/^Mozilla\/5\.0 \(/.test(userAgent)) return userAgent.split(/[/ ]/)[0] || 'unknown';
  return null;
}

const pathOf = (target: string) => target.split('?')[0]!;
const isLogin = (l: Line) => l.method === 'POST' && pathOf(l.target) === '/rest/user/login';
const isSearch = (l: Line) => pathOf(l.target) === '/rest/products/search';

/**
 * One line's signs (D-293): why it would catch an analyst's eye, in plain words; empty for an ordinary line. Used for
 * the suspicious-line highlight on Easy and Medium and for the shopper-line filter on Easy.
 */
export function lineSigns(l: Line): string[] {
  const out: string[] = [];
  const tool = toolOf(l.userAgent);
  if (tool) out.push(`sent by a tool, not a web browser (${tool})`);
  if (isLogin(l) && l.status === 401) out.push('a failed sign-in on the login gate');
  if (PROBE.test(pathOf(l.target))) out.push('asks for a hidden file or an admin page');
  if (isSearch(l) && DB_WORDS.test(decodeURIComponentSafe(l.target))) out.push('database words typed into the search box');
  if (l.status >= 500) out.push(`the shop broke answering it (error ${l.status})`);
  return out;
}

function decodeURIComponentSafe(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export interface Visitor {
  ip: string;
  requests: number;
  errors: number; // 4xx and 5xx
  /** Real seconds from its first line to its last in the window (at least 1). */
  seconds: number;
  /** What it did, in plain words, strongest first; empty for a shopper. */
  did: string[];
  /** `did` as one line ("asked for 4,756 different pages in 13 s; uses a tool…"). */
  words: string;
  /** How much stands out: the sum of its signs' weights (0 for a shopper). */
  score: number;
}

export interface Visitors {
  /** The visitors with at least one sign, the most unusual first. */
  unusual: Visitor[];
  /** Everyone else, folded: "N shoppers browsing normally". */
  shoppers: { count: number; requests: number; ips: string[] };
}

interface Tally {
  ip: string;
  first: number;
  last: number;
  requests: number;
  errors: number;
  paths: Set<string>;
  notFound: number;
  failedLogins: number;
  logins: number;
  probes: number;
  searches: number;
  searchErrors: number;
  dbWords: number;
  signups: number;
  resets: number;
  uploads: number;
  feedback: number;
  productChanges: number;
  userList: number;
  productList: number;
  serverErrors: number;
  tool: string | null;
}

const n = (x: number) => x.toLocaleString('en-US');
const s = (x: number, one: string, many = `${one}s`) => `${n(x)} ${x === 1 ? one : many}`;

/** What one address did, as weighted phrases (only the signs that cross their line). */
function phrases(t: Tally, secs: number): Array<{ w: number; text: string }> {
  const out: Array<{ w: number; text: string }> = [];
  const inS = `in ${secs} s`;
  if (t.notFound >= 10) out.push({ w: 6, text: `asked for ${s(t.notFound, 'page')} that don't exist ${inS}` });
  else if (t.paths.size >= 40 && t.paths.size >= secs) out.push({ w: 6, text: `asked for ${n(t.paths.size)} different pages ${inS}` });
  if (t.failedLogins >= 3 || (t.failedLogins >= 1 && t.tool)) out.push({ w: 6, text: `tried ${s(t.failedLogins, 'password')} on the login gate${t.logins ? ', then got in' : ''}` });
  else if (t.logins && t.tool) out.push({ w: 4, text: 'signed in on the login gate without a web browser' });
  if (t.searchErrors >= 2 || t.dbWords >= 1) {
    const broke = t.searchErrors ? `; ${s(t.searchErrors, 'search', 'searches')} broke the shop (error 500)` : '';
    out.push({ w: 6, text: `searched ${s(t.searches, 'time')}${t.dbWords ? ', typing database words into the search box' : ''}${broke}` });
  }
  if (t.probes >= 2) out.push({ w: 5, text: `looked for ${n(t.probes)} hidden files and admin pages` });
  if (t.userList >= 1) out.push({ w: 5, text: `read the staff-only list of accounts ${s(t.userList, 'time')}` });
  if (t.productChanges >= 1) out.push({ w: 5, text: `changed the shop's products ${s(t.productChanges, 'time')}` });
  if (t.signups >= 2 || (t.signups >= 1 && t.tool)) out.push({ w: 4, text: `made ${s(t.signups, 'new account')} on the sign-up gate` });
  if (t.resets >= 3) out.push({ w: 4, text: `tried ${s(t.resets, 'answer')} on the password reset` });
  if (t.uploads >= 2 || (t.uploads >= 1 && t.tool)) out.push({ w: 4, text: `sent ${s(t.uploads, 'file')} to the shop` });
  if (t.feedback >= 4) out.push({ w: 3, text: `posted ${s(t.feedback, 'feedback message')} ${inS}` });
  if (t.productList >= 10) out.push({ w: 3, text: `pulled the whole product list ${s(t.productList, 'time')} ${inS}` });
  if (t.serverErrors >= 5 && !t.searchErrors) out.push({ w: 1, text: `broke the shop ${s(t.serverErrors, 'time')} (server errors)` });
  if (t.requests >= 60 && !out.some((p) => p.w >= 6)) out.push({ w: 3, text: `sent ${s(t.requests, 'request')} ${inS}` });
  if (t.tool) out.push({ w: 2, text: `uses a tool, not a web browser (${t.tool})` });
  return out.sort((a, b) => b.w - a.w);
}

/**
 * SYS-20, D-292: the visitors of the last real minute (`windowGameMs` to override), grouped by address. A visitor with
 * any sign is unusual and listed, the most unusual first (then the busiest, then by address); the rest are shoppers,
 * folded into one count. At most `n` unusual visitors (default 12).
 */
export function visitors(world: World, opts: { n?: number; windowGameMs?: number } = {}): Visitors {
  const since = world.clock.gameMs - (opts.windowGameMs ?? realMinuteGameMs(world));
  const ratio = CONFIG[world.difficulty].gameMsPerRealMs;
  const by = new Map<string, Tally>();
  const log = world.logs.access;
  for (let i = log.length - 1; i >= 0; i--) {
    const l = log[i]!;
    if (l.t < since) continue; // sources interleave: scan every line, as the top talkers do
    let t = by.get(l.ip);
    if (!t) {
      t = { ip: l.ip, first: l.t, last: l.t, requests: 0, errors: 0, paths: new Set(), notFound: 0, failedLogins: 0, logins: 0, probes: 0, searches: 0, searchErrors: 0, dbWords: 0, signups: 0, resets: 0, uploads: 0, feedback: 0, productChanges: 0, userList: 0, productList: 0, serverErrors: 0, tool: null };
      by.set(l.ip, t);
    }
    const path = pathOf(l.target);
    t.first = Math.min(t.first, l.t);
    t.last = Math.max(t.last, l.t);
    t.requests += 1;
    if (l.status >= 400) t.errors += 1;
    if (l.status === 404) t.notFound += 1;
    if (l.status >= 500) t.serverErrors += 1;
    if (!ASSET.test(path)) t.paths.add(path); // a page's scripts, styles and pictures are one visit, not many pages
    t.tool ??= toolOf(l.userAgent);
    if (isLogin(l)) {
      if (l.status === 401) t.failedLogins += 1;
      else if (l.status < 300) t.logins += 1;
    }
    if (PROBE.test(path)) t.probes += 1;
    if (isSearch(l)) {
      t.searches += 1;
      if (l.status >= 500) t.searchErrors += 1;
      if (DB_WORDS.test(decodeURIComponentSafe(l.target))) t.dbWords += 1;
    }
    if (l.method === 'POST' && path === '/api/Users') t.signups += 1;
    if (l.method === 'GET' && path === '/api/Users' && l.status < 300) t.userList += 1;
    if (path.startsWith('/rest/user/reset-password')) t.resets += 1;
    if (l.method === 'POST' && path === '/file-upload') t.uploads += 1;
    if (l.method === 'POST' && path.startsWith('/api/Feedbacks')) t.feedback += 1;
    if ((l.method === 'PUT' || l.method === 'DELETE' || l.method === 'PATCH') && path.startsWith('/api/Products')) t.productChanges += 1;
    if (l.method === 'GET' && path === '/api/Products') t.productList += 1;
  }
  const unusual: Visitor[] = [];
  const shoppers = { count: 0, requests: 0, ips: [] as string[] };
  for (const t of by.values()) {
    const seconds = Math.max(1, Math.round((t.last - t.first) / ratio / 1000));
    const did = phrases(t, seconds);
    if (did.length === 0) {
      shoppers.count += 1;
      shoppers.requests += t.requests;
      shoppers.ips.push(t.ip);
      continue;
    }
    const text = did.slice(0, 2).map((p) => p.text);
    unusual.push({ ip: t.ip, requests: t.requests, errors: t.errors, seconds, did: did.map((p) => p.text), words: text.join('; '), score: did.reduce((a, p) => a + p.w, 0) });
  }
  unusual.sort((a, b) => b.score - a.score || b.requests - a.requests || (a.ip < b.ip ? -1 : a.ip > b.ip ? 1 : 0));
  shoppers.ips.sort();
  return { unusual: unusual.slice(0, opts.n ?? 12), shoppers };
}
