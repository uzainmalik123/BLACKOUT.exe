import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TRACKS, TRACK_IDS, mixFor, music, tensionFor, type MusicScene } from './music';

const PUBLIC = join(__dirname, '../../../public/audio');
const heard = (m: Record<string, number>) => Object.entries(m).filter(([, g]) => g > 0).map(([id]) => id).sort();

describe('the music (UI-08, D-301, D-302)', () => {
  it('each scene plays its own tracks and nothing else', () => {
    const cases: Array<[MusicScene, string[]]> = [
      ['none', []],
      ['menu', ['menu']],
      ['cabin', ['cabin']],
      ['night', ['bed']],
      ['insanity', ['insanity', 'tension']],
      ['drill', ['drill']],
      ['report', ['bed']],
    ];
    for (const [scene, ids] of cases) expect(heard(mixFor(scene)), scene).toEqual(ids);
  });

  it('the tension layer rises with the open alerts in the night and Insanity, never in the drill or the menu', () => {
    expect(tensionFor(0)).toBe(0);
    expect(tensionFor(1)).toBeGreaterThan(0);
    expect(tensionFor(2)).toBeGreaterThan(tensionFor(1));
    expect(tensionFor(3)).toBe(1);
    expect(tensionFor(7)).toBe(1);
    const night = [0, 1, 2, 3].map((n) => mixFor('night', tensionFor(n)).tension);
    expect(night[0]).toBe(0);
    for (let i = 1; i < night.length; i++) expect(night[i]!).toBeGreaterThan(night[i - 1]!);
    expect(mixFor('insanity', 1).tension).toBeGreaterThan(mixFor('insanity', 0).tension);
    expect(mixFor('insanity', 0).tension).toBeGreaterThan(0); // harsher: always partly in
    expect(mixFor('drill', 1).tension).toBe(0);
    expect(mixFor('menu', 1).tension).toBe(0);
  });

  it('the cabin falls silent while the briefing video speaks (D-185)', () => {
    expect(mixFor('cabin', 0, true).cabin).toBe(0);
    expect(mixFor('cabin', 0, false).cabin).toBeGreaterThan(0);
  });

  it('no track is louder than its level, and the drill is the calmest bed', () => {
    for (const id of TRACK_IDS) expect(mixFor('night', 1)[id]).toBeLessThanOrEqual(TRACKS[id].level);
    expect(TRACKS.drill.level).toBeLessThanOrEqual(Math.min(TRACKS.bed.level, TRACKS.insanity.level));
  });

  it('every file exists, is Ogg, is under about 2 MB, and is credited with its licence', () => {
    const credits = readFileSync(join(PUBLIC, 'CREDITS.md'), 'utf8');
    for (const id of TRACK_IDS) {
      const f = join(PUBLIC, TRACKS[id].file);
      expect(existsSync(f), f).toBe(true);
      expect(statSync(f).size).toBeLessThan(2.1 * 1024 * 1024);
      expect(readFileSync(f).subarray(0, 4).toString('latin1')).toBe('OggS');
      const row = credits.split('\n').find((l) => l.includes('`' + TRACKS[id].file + '`'));
      expect(row, TRACKS[id].file).toMatch(/https:\/\/\S+/);
      expect(row).toMatch(/CC0|CC BY/);
    }
  });

  it('asking for music where there is no Web Audio does nothing and throws nothing', () => {
    expect(() => {
      music.setScene('menu');
      music.setTension(1);
      music.setVolume(0.5);
      music.boom();
      music.stop();
    }).not.toThrow();
    expect(music.running).toBe(false);
  });
});
