// D-291 and D-295: every gate the engine or the battlefield can name has its plain line, Insanity shows names only,
// and the first attack's card says what and where, never who, how to stop it, or what the attack is called.
import { describe, expect, it } from 'vitest';
import { FIRST_ALERT_WHAT, GATE_WORDS, TAP_GATES, gateWords } from '../../content/gates';
import { gateOf } from '../../engine/alerts';
import { Engine } from '../../engine/engine';
import { initialWorld, type World } from '../../engine/state';
import { committedLibrary } from '../../engine/test-fixtures/committed';
import { lab } from '../../engine/test-fixtures/lab';
import { WHOLE_RUN_TIMEOUT_MS } from '../../engine/test-fixtures/timeouts';
import { MINIONS } from '../../rules/minions';
import { MOVES } from '../../rules/moves';
import { GATES, gateAt } from './battle';
import { firstAlertCard, gateHover, gateTitle } from './firstAlert';

/** Every route the engine's detectors open an alert on (alerts.ts). */
const ROUTES = ['/', '/rest/user/login', '/rest/user/login (passwords)', '/rest/products/search', '/api/Users (sign-up)', '/api/Users', '/api/Products', '/file-upload', '/api/Feedbacks', '/rest/memories', '/support/logs'];

function withAlert(gate: string, id = 3): World {
  const w = initialWorld(1, 'easy');
  w.alerts.push({ id, about: 'ATK-01', openedAt: 0, route: '/', symptom: 'unusual activity', gate });
  return w;
}

describe('the gates in plain words (D-291)', () => {
  it('every gate an alert can name, every leak and every entrance on the battlefield has its line', () => {
    for (const r of ROUTES) expect(gateWords(gateOf(r)), r).toBeTruthy();
    for (const t of TAP_GATES) expect(gateWords(t), t).toBeTruthy();
    for (const g of GATES) expect(gateWords(g.gate), g.id).toBeTruthy();
  });

  it('hovering the battlefield finds each entrance, and nothing in an empty corner', () => {
    const found = new Set<string>();
    for (let x = 0; x < 1000; x += 4) for (let y = 0; y < 600; y += 4) {
      const g = gateAt(1000, 600, x, y);
      if (g) found.add(g.id);
    }
    expect([...found].sort()).toEqual(GATES.map((g) => g.id).sort());
    expect(gateAt(1000, 600, 2, 2)).toBeNull();
  });

  it('the lines say what the gate is, not how it is attacked', () => {
    expect(GATE_WORDS['front door']).toBe("the shop's pages anyone can visit");
    expect(GATE_WORDS.login).toBe('where staff and customers sign in');
    expect(GATE_WORDS.search).toBe('the product search box');
    for (const line of Object.values(GATE_WORDS)) expect(line).not.toMatch(/death|attack|inject|brute|hack/i);
  });

  it('hover lines on Easy and Medium, names only on Insanity', () => {
    expect(gateHover('login', 'easy')).toBe('The login gate: where staff and customers sign in');
    expect(gateHover('front door', 'medium')).toBe("The front door: the shop's pages anyone can visit");
    expect(gateHover('login', 'hard')).toBeUndefined();
    expect(gateTitle('search')).toBe('the search gate');
  });
});

describe('the first attack explained (D-295)', () => {
  it('Easy pauses, Medium shows the card without the pause, Insanity and the drill show nothing', () => {
    const w = withAlert('passwords');
    expect(firstAlertCard(w, 'easy')).toMatchObject({ alert: 3, pause: true, title: 'Your first alert: the passwords gate' });
    expect(firstAlertCard(w, 'medium')).toMatchObject({ alert: 3, pause: false });
    expect(firstAlertCard(w, 'hard')).toBeNull();
    w.training = { step: 0 } as unknown as World['training'];
    expect(firstAlertCard(w, 'easy')).toBeNull();
    expect(firstAlertCard(initialWorld(1, 'easy'), 'easy')).toBeNull();
  });

  it('is about the first alert only: later alerts never bring it back', () => {
    const w = withAlert('front door', 3);
    w.alerts.push({ id: 9, about: 'ATK-04', openedAt: 10, route: '/rest/user/login', symptom: 'x', gate: 'passwords' });
    expect(firstAlertCard(w, 'easy')!.alert).toBe(3);
  });

  it('says what and where, never an address, an action, a command, Death, a move or a technique', () => {
    const gates = [...Object.keys(FIRST_ALERT_WHAT), ...TAP_GATES];
    for (const g of gates) {
      for (const level of ['easy', 'medium'] as const) {
        const c = firstAlertCard(withAlert(g), level)!;
        const text = [c.title, c.what, c.gate, ...c.look, c.defence].join(' ');
        expect(c.gate, g).toBeTruthy();
        expect(text, g).not.toMatch(/\d+\.\d+\.\d+\.\d+|\bblock\b|iptables|\bflag\b|\bban\b|death|reaper|inject|brute|stuffing|ATK-|MIN-/i);
        for (const m of MOVES) expect(text.toLowerCase()).not.toContain(m.name.toLowerCase());
        for (const m of MINIONS) expect(text.toLowerCase()).not.toContain(m.name.toLowerCase());
      }
    }
  });

  it("on a seeded shift the first alert's card names a gate the table words", { timeout: WHOLE_RUN_TIMEOUT_MS }, () => {
    const engine = new Engine({ seed: 1, difficulty: 'easy', library: committedLibrary() });
    lab(engine.world);
    for (let i = 0; i < 600 && engine.world.alerts.length === 0; i++) engine.advance(100);
    const c = firstAlertCard(engine.world, 'easy')!;
    expect(c).not.toBeNull();
    expect(c.what).not.toBe('');
    expect(c.gate).toBeTruthy();
  });
});
