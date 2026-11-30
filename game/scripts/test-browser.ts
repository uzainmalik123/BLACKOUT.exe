// The one way to start a browser for a check, a screenshot, a capture or a recording (D-307, KI-306). Never start
// chrome.exe, msedge.exe or Playwright's own launch by hand: on Windows `--mute-audio` does not reach the browser's
// speech, so a "muted" headless browser still says Kiro's and Death's lines out loud, and a browser whose script dies
// keeps playing with nobody to close it. A browser started here:
//   - is headless, with `--mute-audio` (music, effects) and `--disable-speech-api` (the page has no speech at all), and
//     a throwaway profile in the system's temp folder;
//   - is killed with its whole process tree, and its profile removed, when the script ends, throws, is interrupted
//     (Ctrl+C) or is killed outright: a detached watchdog checks every second that the launcher is still alive (on
//     Windows, Node's job object already ends the browser with its launcher; the watchdog then removes the profile);
//   - first ends any test browser whose launcher is gone (an orphan from an older run), and removes the profile folders
//     such runs left behind (a launcher killed outright can take its watchdog with it, KI-307). `--sweep` does only that.
//
// From a script:  const b = await launchTestBrowser(); ... drive b.wsEndpoint (CDP), or Playwright's
//                 chromium.connectOverCDP(b.wsEndpoint) ...; b.close();
// From a shell:   node scripts/test-browser.ts [--headed] [--port 9555] [--width 1920 --height 1080]
//                 prints {"pid","port","wsEndpoint","profile"} and keeps the browser until it is stopped or killed
//                 node scripts/test-browser.ts --sweep     ends orphaned test browsers and says which
// `BROWSER_PATH` picks the browser; otherwise Chrome, then Edge, then Chromium.

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** What keeps a test browser silent: no sound out (music, effects) and no speech in the page (KI-306). */
export const QUIET_ARGS = ['--mute-audio', '--disable-speech-api'] as const;

/** Every test browser's profile folder starts with this, then the launcher's PID: how an orphan is recognised. */
export const PROFILE_PREFIX = 'blackout-test-browser-';

export interface BrowserOptions {
  /** DevTools port; a free one by default. */
  port?: number;
  /** Show the window (still silent). Headless by default. */
  headed?: boolean;
  width?: number;
  height?: number;
  /** More switches; they cannot take the quiet ones away. */
  extra?: readonly string[];
  /** The browser's executable; `findBrowser()` by default. */
  exe?: string;
}

/** The command line of a test browser: the quiet switches always, whatever else is asked for. */
export function browserArgs(o: { port: number; profile: string; headed?: boolean; width?: number; height?: number; extra?: readonly string[] }): string[] {
  const extra = (o.extra ?? []).filter((a) => !/^--(no-)?mute-audio|^--(enable|disable)-speech/.test(a));
  return [
    ...(o.headed ? [] : ['--headless=new']),
    ...QUIET_ARGS,
    `--remote-debugging-port=${o.port}`,
    `--user-data-dir=${o.profile}`,
    `--window-size=${o.width ?? 1920},${o.height ?? 1080}`,
    '--no-first-run',
    '--no-default-browser-check',
    ...extra,
    'about:blank',
  ];
}

const CANDIDATES: Partial<Record<NodeJS.Platform, string[]>> = {
  win32: [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  ],
  darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Chromium.app/Contents/MacOS/Chromium'],
  linux: ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge'],
};

/** `BROWSER_PATH` if it exists, else the first Chrome, Edge or Chromium installed. */
export function findBrowser(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform, exists: (p: string) => boolean = existsSync): string | null {
  if (env.BROWSER_PATH && exists(env.BROWSER_PATH)) return env.BROWSER_PATH;
  return (CANDIDATES[platform] ?? []).find((p) => exists(p)) ?? null;
}

/** How to kill a process and everything it started. */
export function killTreeCommand(pid: number, platform: NodeJS.Platform = process.platform): [string, string[]] {
  return platform === 'win32' ? ['taskkill', ['/PID', String(pid), '/T', '/F']] : ['kill', ['-KILL', `-${pid}`]];
}

export interface ProcessRow {
  pid: number;
  args: string;
}

/**
 * The test browsers whose launcher is gone: the main process of each (not its renderers, GPU or utility children, which
 * carry `--type=`), so killing its tree ends all of it. Only browsers with a test profile qualify: a personal browser
 * never does.
 */
export function orphanedBrowsers(rows: readonly ProcessRow[], alive: (pid: number) => boolean): number[] {
  // anywhere in the line: a temp folder with a space in it comes quoted
  const marker = new RegExp(`${PROFILE_PREFIX}(\\d+)-`);
  return rows.filter((r) => !/--type=/.test(r.args)).flatMap((r) => {
    const m = marker.exec(r.args);
    return m && !alive(Number(m[1])) ? [r.pid] : [];
  });
}

/**
 * The profile folders to remove (KI-307): a test browser's profile whose launcher is gone and that no running process
 * still names. A launcher killed outright can take its watchdog with it; its browser ends with it, but the folder stays.
 * Only this launcher's own folders qualify (the prefix, the launcher's PID, mkdtemp's suffix): never anyone's profile.
 */
export function orphanedProfiles(names: readonly string[], rows: readonly ProcessRow[], alive: (pid: number) => boolean): string[] {
  const own = new RegExp(`^${PROFILE_PREFIX}(\\d+)-\\w+$`);
  return names.filter((n) => {
    const m = own.exec(n);
    return !!m && !alive(Number(m[1])) && !rows.some((r) => r.args.includes(n));
  });
}

// ------------------------------------------------------------------------------------------------ the processes

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

function killTree(pid: number): void {
  const [cmd, args] = killTreeCommand(pid);
  spawnSync(cmd, args, { stdio: 'ignore', windowsHide: true });
}

function pause(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** Remove a profile; the browser may hold its files for a moment after it dies. */
function removeProfile(profile: string): void {
  for (let i = 0; i < 20; i++) {
    try {
      rmSync(profile, { recursive: true, force: true });
      return;
    } catch {
      pause(150);
    }
  }
}

function processRows(): ProcessRow[] {
  const r =
    process.platform === 'win32'
      ? spawnSync('powershell', ['-NoProfile', '-Command', 'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId)`t$($_.CommandLine)" }'], { encoding: 'utf8', windowsHide: true })
      : spawnSync('ps', ['-eo', 'pid=,args='], { encoding: 'utf8' });
  return (r.stdout ?? '')
    .split(/\r?\n/)
    .map((l) => /^\s*(\d+)\s+(.*)$/.exec(l))
    .flatMap((m) => (m ? [{ pid: Number(m[1]), args: m[2] ?? '' }] : []));
}

/** End every test browser whose launcher is gone, then remove the profiles such runs left behind (KI-307). */
export function sweep(): { browsers: number[]; profiles: string[] } {
  const rows = processRows();
  const browsers = orphanedBrowsers(rows, isAlive);
  for (const pid of browsers) killTree(pid);
  let names: string[] = [];
  try {
    names = readdirSync(tmpdir()).filter((n) => n.startsWith(PROFILE_PREFIX));
  } catch {
    // no temp folder to read: nothing to remove
  }
  const profiles = orphanedProfiles(names, browsers.length ? processRows() : rows, isAlive);
  for (const name of profiles) removeProfile(join(tmpdir(), name));
  return { browsers, profiles };
}

/** End every test browser whose launcher is gone (and remove leftover profiles). Returns the browsers' PIDs. */
export function sweepOrphans(): number[] {
  return sweep().browsers;
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const a = s.address();
      s.close(() => (a && typeof a === 'object' ? resolve(a.port) : reject(new Error('no free port'))));
    });
  });
}

async function devtools(port: number, ms: number): Promise<string> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try {
      const v = (await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()) as { webSocketDebuggerUrl?: string };
      if (v.webSocketDebuggerUrl) return v.webSocketDebuggerUrl;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`the test browser's DevTools did not answer on port ${port} within ${ms} ms`);
}

const SELF = fileURLToPath(import.meta.url);

/** Every close still to run when this process ends, however it ends. */
const closers = new Set<() => void>();
let hooked = false;
function closeOnExit(close: () => void): () => void {
  closers.add(close);
  if (!hooked) {
    hooked = true;
    const all = () => {
      for (const c of [...closers]) c();
    };
    process.on('exit', all);
    for (const [sig, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129], ['SIGBREAK', 149]] as const) {
      process.on(sig, () => {
        all();
        process.exit(code);
      });
    }
  }
  return () => closers.delete(close);
}

export interface TestBrowser {
  pid: number;
  port: number;
  profile: string;
  /** The browser's DevTools WebSocket (CDP), for a raw client or `chromium.connectOverCDP`. */
  wsEndpoint: string;
  /** Kill the browser and everything it started, and remove its profile. Safe to call more than once. */
  close(): void;
}

/** Start a silent test browser that cannot outlive this process. */
export async function launchTestBrowser(o: BrowserOptions = {}): Promise<TestBrowser> {
  sweepOrphans();
  const exe = o.exe ?? findBrowser();
  if (!exe) throw new Error('no Chrome, Edge or Chromium found; set BROWSER_PATH');
  const port = o.port ?? (await freePort());
  const profile = mkdtempSync(join(tmpdir(), `${PROFILE_PREFIX}${process.pid}-`));
  const child = spawn(exe, browserArgs({ port, profile, headed: o.headed, width: o.width, height: o.height, extra: o.extra }), {
    stdio: 'ignore',
    // its own process group on Linux and macOS, so `kill -<pid>` reaches its children
    detached: process.platform !== 'win32',
    windowsHide: true,
  });
  child.unref();
  const pid = child.pid;
  if (!pid) {
    removeProfile(profile);
    throw new Error(`could not start ${exe}`);
  }
  // the watchdog outlives this process: if it dies without closing (killed, a timeout), the browser goes too
  spawn(process.execPath, [SELF, '--watch', String(process.pid), String(pid), profile], { stdio: 'ignore', detached: true, windowsHide: true }).unref();
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    forget();
    killTree(pid);
    removeProfile(profile);
  };
  const forget = closeOnExit(close);
  try {
    return { pid, port, profile, wsEndpoint: await devtools(port, 15000), close };
  } catch (e) {
    close();
    throw e;
  }
}

// ------------------------------------------------------------------------------------------------ the command line

/** The watchdog: while the launcher lives, wait; when it is gone, end the browser and its profile. */
function watch(launcher: number, browser: number, profile: string): void {
  const timer = setInterval(() => {
    if (!isAlive(browser)) {
      clearInterval(timer);
      removeProfile(profile);
    } else if (!isAlive(launcher)) {
      clearInterval(timer);
      killTree(browser);
      removeProfile(profile);
    }
  }, 1000);
}

function flag(args: string[], name: string): number | undefined {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? Number(args[i + 1]) : undefined;
}

async function main(args: string[]): Promise<void> {
  if (args[0] === '--watch') {
    watch(Number(args[1]), Number(args[2]), args[3] ?? '');
    return;
  }
  if (args.includes('--sweep')) {
    const { browsers, profiles } = sweep();
    console.log(browsers.length ? `ended orphaned test browsers: ${browsers.join(', ')}` : 'no orphaned test browsers');
    console.log(profiles.length ? `removed leftover profiles: ${profiles.join(', ')}` : 'no leftover profiles');
    return;
  }
  const b = await launchTestBrowser({ headed: args.includes('--headed'), port: flag(args, '--port'), width: flag(args, '--width'), height: flag(args, '--height') });
  console.log(JSON.stringify({ pid: b.pid, port: b.port, wsEndpoint: b.wsEndpoint, profile: b.profile }));
  // stay until stopped (Ctrl+C, a kill) or until the browser itself is gone
  const timer = setInterval(() => {
    if (!isAlive(b.pid)) {
      clearInterval(timer);
      b.close();
    }
  }, 1000);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
