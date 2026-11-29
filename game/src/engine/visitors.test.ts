// SYS-20, D-292, D-293: visitors in plain words, and one line's signs. Counted from what a log shows; `by` is never read,
// so the same lines with a different `by` give the same answer, and no word names Death, a minion, a move or a technique.
import { describe, expect, it } from 'vitest';
import { MINIONS } from '../rules/minions';
import { MOVES } from '../rules/moves';
import { CONFIG } from './config';
import { Engine } from './engine';
import { eventsOfKind } from './log';
import { initialWorld, type AccessLine, type World } from './state';
import { committedLibrary } from './test-fixtures/committed';
import { lab } from './test-fixtures/lab';
import { WHOLE_RUN_TIMEOUT_MS } from './test-fixtures/timeouts';
import { lineSigns, toolOf, visitors } from './visitors';

const REAL_S = 30_000; // game ms at 30× (SYS-01; Easy and Medium)
const BROWSER = 'Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:120.0) Gecko/20100101 Firefox/120.0';

function add(w: World, l: Partial<AccessLine> & { ip: string }): void {
  w.logs.access.push({ t: w.clock.gameMs, method: 'GET', target: '/', protocol: 'HTTP/1.1', status: 200, bytes: 100, referer: '', userAgent: BROWSER, by: 'CUST', ...l });
}

function world(): World {
  const w = initialWorld(1, 'medium');
  w.clock.gameMs = 5 * 60 * REAL_S;
  return w;
}

describe('toolOf and lineSigns (D-293)', () => {
  it('names the well-known tools and calls a browser a browser', () => {
    expect(toolOf('Fuzz Faster U Fool v2.1.0')).toBe('ffuf');
    expect(toolOf('Mozilla/5.0 (Hydra)')).toBe('Hydra');
    expect(toolOf('curl/8.23.0')).toBe('curl');
    expect(toolOf('python-requests/2.32.3')).toBe('Python');
    expect(toolOf('Mozilla/5.0 zgrab/0.x')).toBe('zgrab');
    expect(toolOf('sqlmap/1.8#stable (https://sqlmap.org)')).toBe('sqlmap');
    expect(toolOf('Lynx/2.9')).toBe('Lynx');
    expect(toolOf(BROWSER)).toBeNull();
  });

  it("an ordinary shopper's line has no sign; a failed sign-in, a probe, database words, a 500 and a tool each do", () => {
    const line = (o: Partial<AccessLine>) => ({ method: 'GET', target: '/', status: 200, userAgent: BROWSER, ...o });
    expect(lineSigns(line({ target: '/rest/products/search?q=apple' }))).toEqual([]);
    expect(lineSigns(line({ method: 'POST', target: '/rest/user/login', status: 401 }))).toEqual(['a failed sign-in on the login gate']);
    expect(lineSigns(line({ target: '/.env' }))).toEqual(['asks for a hidden file or an admin page']);
    expect(lineSigns(line({ target: "/rest/products/search?q=')) UNION SELECT" }))).toEqual(['database words typed into the search box']);
    expect(lineSigns(line({ target: '/rest/products/search?q=%27%27', status: 500 }))).toEqual(['database words typed into the search box', 'the shop broke answering it (error 500)']);
    expect(lineSigns(line({ userAgent: 'curl/8.23.0' }))).toEqual(['sent by a tool, not a web browser (curl)']);
  });
});

describe('visitors (D-292)', () => {
  it('folds shoppers into one count and lists only the visitors that stand out', () => {
    const w = world();
    for (const ip of ['192.0.2.4', '192.0.2.5', '192.0.2.6']) for (const p of ['/', '/rest/products/search?q=apple', '/rest/basket/3']) add(w, { ip, target: p });
    const v = visitors(w);
    expect(v.unusual).toEqual([]);
    expect(v.shoppers).toEqual({ count: 3, requests: 9, ips: ['192.0.2.4', '192.0.2.5', '192.0.2.6'] });
  });

  it('words what a visitor did: passwords tried, then in; pages that do not exist in so many seconds; probes; a broken search', () => {
    const w = world();
    const t0 = w.clock.gameMs - 20 * REAL_S;
    for (let i = 0; i < 17; i++) add(w, { ip: '203.0.113.44', method: 'POST', target: '/rest/user/login', status: 401, t: t0 + i * REAL_S, userAgent: 'Mozilla/5.0 (Hydra)' });
    add(w, { ip: '203.0.113.44', method: 'POST', target: '/rest/user/login', status: 200, t: t0 + 17 * REAL_S, userAgent: 'Mozilla/5.0 (Hydra)' });
    for (let i = 0; i < 412; i++) add(w, { ip: '203.0.113.11', target: `/x${i}`, status: 404, t: t0 + Math.round((i / 412) * 10 * REAL_S) });
    for (const p of ['/.env', '/wp-login.php', '/.git/config']) add(w, { ip: '203.0.113.142', target: p, userAgent: 'Mozilla/5.0 zgrab/0.x' });
    for (let i = 0; i < 6; i++) add(w, { ip: '203.0.113.85', target: `/rest/products/search?q=${i}`, status: i < 3 ? 500 : 200 });
    add(w, { ip: '192.0.2.4' });
    const v = visitors(w);
    const by = Object.fromEntries(v.unusual.map((u) => [u.ip, u]));
    expect(by['203.0.113.44']!.words).toBe('tried 17 passwords on the login gate, then got in; uses a tool, not a web browser (Hydra)');
    expect(by['203.0.113.11']!.words).toBe("asked for 412 pages that don't exist in 10 s");
    expect(by['203.0.113.142']!.words).toBe('looked for 3 hidden files and admin pages; uses a tool, not a web browser (zgrab)');
    expect(by['203.0.113.85']!.words).toBe('searched 6 times; 3 searches broke the shop (error 500)');
    expect(v.shoppers.count).toBe(1);
    expect(v.unusual[v.unusual.length - 1]!.score).toBeLessThanOrEqual(v.unusual[0]!.score);
  });

  it('never reads `by`: the same lines with another owner give the same visitors', () => {
    const a = world();
    const b = world();
    for (let i = 0; i < 40; i++) {
      add(a, { ip: '203.0.113.9', target: `/p${i}`, by: 'ATK-01' });
      add(b, { ip: '203.0.113.9', target: `/p${i}`, by: 'CUST' });
    }
    expect(visitors(a)).toEqual(visitors(b));
  });

  it('counts only the last real minute, on every level', () => {
    for (const d of ['easy', 'medium', 'hard'] as const) {
      const w = initialWorld(1, d);
      const minute = 60_000 * CONFIG[d].gameMsPerRealMs;
      w.clock.gameMs = 10 * minute;
      add(w, { ip: '203.0.113.9', userAgent: 'curl/8', t: w.clock.gameMs - minute - 1 });
      expect(visitors(w).unusual, d).toEqual([]);
      add(w, { ip: '203.0.113.9', userAgent: 'curl/8', t: w.clock.gameMs - minute });
      expect(visitors(w).unusual.map((u) => u.ip), d).toEqual(['203.0.113.9']);
    }
  });
});

describe('on a seeded run (the committed recordings)', { timeout: WHOLE_RUN_TIMEOUT_MS }, () => {
  it("the scan's address is the first unusual visitor, the shoppers fold, and no line names Death, a minion, a move or a technique", () => {
    const engine = new Engine({ seed: 1, difficulty: 'medium', library: committedLibrary() });
    lab(engine.world);
    for (let i = 0; i < 300; i++) engine.advance(100);
    const scan = eventsOfKind(engine.world, 'move-started').find((e) => e.move === 'ATK-01')!;
    const v = engine.visitors();
    expect(v.unusual[0]!.ip).toBe(scan.ip);
    expect(v.unusual[0]!.words).toMatch(/^asked for [\d,]+ (different pages|pages that don't exist) in \d+ s/);
    // and a whole run's worth of words; the shoppers fold into their count
    let shoppers = 0;
    for (let i = 0; i < 3000; i++) {
      engine.advance(100);
      if (i % 100) continue;
      shoppers = Math.max(shoppers, engine.visitors().shoppers.count);
      for (const u of engine.visitors().unusual) {
        expect(u.words).not.toMatch(/death|reaper|minion|ATK-|MIN-|TAP-|inject|brute|stuffing|exploit/i);
        for (const m of MOVES) expect(u.words.toLowerCase()).not.toContain(m.name.toLowerCase());
        for (const m of MINIONS) expect(u.words.toLowerCase()).not.toContain(m.name.toLowerCase());
      }
    }
    expect(shoppers).toBeGreaterThan(0);
  });
});

describe('shoppers stay shoppers (the committed customers)', { timeout: WHOLE_RUN_TIMEOUT_MS }, () => {
  it('over a seeded run on every level, no address that only ever sent customer lines is listed as unusual', () => {
    for (const difficulty of ['easy', 'medium', 'hard'] as const) {
      const engine = new Engine({ seed: 7, difficulty, library: committedLibrary() });
      lab(engine.world);
      const wrong = new Set<string>();
      for (let i = 0; i < 4000; i++) {
        engine.advance(100);
        if (i % 50) continue;
        // the test may read `by`; the selector may not
        const owners = new Map<string, Set<string>>();
        for (const l of engine.world.logs.access) {
          if (!owners.has(l.ip)) owners.set(l.ip, new Set());
          owners.get(l.ip)!.add(l.by);
        }
        for (const u of engine.visitors().unusual) if ([...owners.get(u.ip)!].every((b) => b === 'CUST')) wrong.add(`${u.ip}: ${u.words}`);
      }
      expect([...wrong], difficulty).toEqual([]);
    }
  });
});
