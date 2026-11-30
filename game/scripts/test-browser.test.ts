// The test browser's launcher (D-307, KI-306): the parts that decide, without starting a browser. Starting, killing and
// the watchdog were checked on Windows by hand (D-307's check).
import { describe, expect, it } from 'vitest';
import { PROFILE_PREFIX, QUIET_ARGS, browserArgs, findBrowser, killTreeCommand, orphanedBrowsers, orphanedProfiles } from './test-browser.ts';

describe('a test browser is always silent (D-307)', () => {
  it('starts headless, muted, without speech, on its own profile and port', () => {
    const a = browserArgs({ port: 9555, profile: '/tmp/p' });
    expect(a).toEqual(expect.arrayContaining(['--headless=new', '--mute-audio', '--disable-speech-api', '--remote-debugging-port=9555', '--user-data-dir=/tmp/p']));
    expect(a.at(-1)).toBe('about:blank');
  });

  it('a shown window is still silent, and no extra switch can bring the sound or the speech back', () => {
    const a = browserArgs({ port: 1, profile: 'p', headed: true, extra: ['--no-mute-audio', '--enable-speech-dispatcher', '--lang=en-GB'] });
    expect(a).not.toContain('--headless=new');
    for (const q of QUIET_ARGS) expect(a.filter((x) => x === q)).toHaveLength(1);
    expect(a).not.toContain('--no-mute-audio');
    expect(a).not.toContain('--enable-speech-dispatcher');
    expect(a).toContain('--lang=en-GB');
  });
});

describe('the browser it starts, and how it is ended (D-307)', () => {
  it('BROWSER_PATH first, then Chrome before Edge; none installed is null', () => {
    const has = (...paths: string[]) => (p: string) => paths.includes(p);
    expect(findBrowser({ BROWSER_PATH: '/x/brave' }, 'linux', has('/x/brave', '/usr/bin/chromium'))).toBe('/x/brave');
    expect(findBrowser({ BROWSER_PATH: '/gone' }, 'linux', has('/usr/bin/chromium'))).toBe('/usr/bin/chromium');
    const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
    const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
    expect(findBrowser({}, 'win32', has(edge, chrome))).toBe(chrome);
    expect(findBrowser({}, 'win32', has(edge))).toBe(edge);
    expect(findBrowser({}, 'darwin', has())).toBeNull();
  });

  it('kills the whole tree: taskkill /T on Windows, the process group elsewhere', () => {
    expect(killTreeCommand(42, 'win32')).toEqual(['taskkill', ['/PID', '42', '/T', '/F']]);
    expect(killTreeCommand(42, 'linux')).toEqual(['kill', ['-KILL', '-42']]);
  });
});

describe('an orphan is a test browser whose launcher is gone, and nothing else (D-307)', () => {
  const tmp = 'C:\\Users\\A B\\AppData\\Local\\Temp';
  const rows = [
    { pid: 10, args: '"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"' }, // a personal browser
    { pid: 11, args: `chrome.exe --headless=new --mute-audio "--user-data-dir=${tmp}\\${PROFILE_PREFIX}500-abc" about:blank` }, // launcher 500 gone
    { pid: 12, args: `chrome.exe --type=renderer "--user-data-dir=${tmp}\\${PROFILE_PREFIX}500-abc"` }, // its child: the tree kill takes it
    { pid: 13, args: `msedge.exe --headless=new --user-data-dir=/tmp/${PROFILE_PREFIX}600-xyz about:blank` }, // launcher 600 alive
    { pid: 14, args: 'msedge.exe --headless --mute-audio --user-data-dir=C:\\Temp\\playwright_chromiumdev_profile-1' }, // not ours
  ];

  it('only the main process of a test browser with a dead launcher', () => {
    expect(orphanedBrowsers(rows, (pid) => pid === 600)).toEqual([11]);
  });

  it('with every launcher alive, nothing', () => {
    expect(orphanedBrowsers(rows, () => true)).toEqual([]);
  });
});

describe('a leftover profile is removed only when nothing can still be using it (KI-307)', () => {
  const dead = `${PROFILE_PREFIX}6812-d0ELGU`;
  const live = `${PROFILE_PREFIX}34736-TMEuh6`;
  const held = `${PROFILE_PREFIX}700-abc123`;
  const names = [dead, live, held, 'playwright_chromiumdev_profile-1', `${PROFILE_PREFIX}notapid-x`, 'tmp-profile'];
  const rows = [{ pid: 20, args: `msedge.exe --headless=new "--user-data-dir=C:\\Users\\A B\\Temp\\${held}" about:blank` }];

  it('only our own folders whose launcher is gone and that no process names', () => {
    expect(orphanedProfiles(names, rows, (pid) => pid === 34736)).toEqual([dead]);
  });

  it('a profile a running browser still names stays, even with its launcher gone', () => {
    expect(orphanedProfiles([held], rows, () => false)).toEqual([]);
  });

  it('never anything else in the temp folder', () => {
    expect(orphanedProfiles(['playwright_chromiumdev_profile-1', 'tmp-profile', 'Default'], [], () => false)).toEqual([]);
  });
});
