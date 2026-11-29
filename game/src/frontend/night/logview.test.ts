// D-293 and D-294: which lines Easy sets aside as a shopper's, the "N new lines" count while the log holds still, and
// the top talkers as bars.
import { describe, expect, it } from 'vitest';
import { newLines, newLinesWords, shopperLine, talkerBars } from './logview';

const BROWSER = 'Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:120.0) Gecko/20100101 Firefox/120.0';
const line = (ip: string, o: Partial<{ method: string; target: string; status: number; userAgent: string }> = {}) => ({ ip, method: 'GET', target: '/', status: 200, userAgent: BROWSER, ...o });

describe("a shopper's line (D-293)", () => {
  it('an ordinary line from an address that is not unusual is a shopper line; an unusual address or a line with a sign is not', () => {
    const unusual = new Set(['203.0.113.11']);
    expect(shopperLine(line('192.0.2.4', { target: '/rest/basket/3' }), unusual)).toBe(true);
    expect(shopperLine(line('203.0.113.11', { target: '/rest/basket/3' }), unusual)).toBe(false);
    expect(shopperLine(line('192.0.2.4', { method: 'POST', target: '/rest/user/login', status: 401 }), unusual)).toBe(false);
    expect(shopperLine(line('192.0.2.4', { userAgent: 'curl/8.23.0' }), unusual)).toBe(false);
    expect(shopperLine(line('192.0.2.4', { target: '/rest/products/search?q=x', status: 500 }), unusual)).toBe(false);
  });
});

describe('the log holding still (D-293)', () => {
  it('counts the lines that arrived since it began to hold, with the same filters', () => {
    const src = [1, 2, 3, 4, 5, 6];
    expect(newLines(src, 2, () => true)).toBe(4);
    expect(newLines(src, 2, (n) => n % 2 === 0)).toBe(2);
    expect(newLines(src, 6, () => true)).toBe(0);
    expect(newLinesWords(1)).toBe('1 new line ↓');
    expect(newLinesWords(1412)).toBe('1,412 new lines ↓');
  });
});

describe('the top talkers as bars (D-294)', () => {
  it('each bar is a share of the busiest address, its errors a share of the bar', () => {
    const bars = talkerBars([
      { ip: '203.0.113.11', requests: 400, errors: 100 },
      { ip: '192.0.2.4', requests: 8, errors: 0 },
    ]);
    expect(bars.map((b) => [b.ip, b.share, b.errShare])).toEqual([
      ['203.0.113.11', 1, 0.25],
      ['192.0.2.4', 0.02, 0],
    ]);
    expect(talkerBars([])).toEqual([]);
  });
});
