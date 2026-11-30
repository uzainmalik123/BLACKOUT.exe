/// <reference types="node" />
// D-306, KI-305: Windows ignores letter case, so there `import { Coach } from './Coach'` opened `coach.ts` instead of
// `Coach.tsx` and the build broke. CI runs on Linux and can't see that, so this test fails on any folder of the game's
// code holding two names an import could mix up: a code file or a folder whose name, with its extension dropped, matches
// another's apart from letter case. Files imported with their extension (`./report.css` beside `Report.tsx`) can't be
// mixed up and are left out.
import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/** The extensions an import may leave off: .ts .tsx .mts .cts .js .jsx .mjs .cjs .json. */
const CODE = /\.(?:[cm]?[jt]sx?|json)$/;

interface Entry { name: string; dir: boolean }

/** The groups of names in one folder that an import could mix up on Windows. */
export function caseClashes(entries: Entry[]): string[][] {
  const byKey = new Map<string, { name: string; stem: string }[]>();
  for (const { name, dir } of entries) {
    if (!dir && !CODE.test(name)) continue;
    const stem = dir ? name : name.replace(CODE, '');
    const key = stem.toLowerCase();
    byKey.set(key, [...(byKey.get(key) ?? []), { name, stem }]);
  }
  return [...byKey.values()].filter((group) => new Set(group.map((e) => e.stem)).size > 1).map((group) => group.map((e) => e.name));
}

const GAME = fileURLToPath(new URL('..', import.meta.url));
/** The game's code: the page, the Kiro server, the scripts. */
const ROOTS = ['src', 'server', 'scripts'];

function clashesUnder(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const here = caseClashes(entries.map((e) => ({ name: e.name, dir: e.isDirectory() })));
  return [
    ...here.map((group) => `${relative(GAME, dir)}: ${group.join(', ')}`),
    ...entries.filter((e) => e.isDirectory()).flatMap((e) => clashesUnder(join(dir, e.name))),
  ];
}

const file = (name: string): Entry => ({ name, dir: false });
const folder = (name: string): Entry => ({ name, dir: true });

describe('no two names in one folder differ only in letter case (D-306)', () => {
  it('finds the pair that broke the Windows build (KI-305)', () => {
    expect(caseClashes([file('Coach.tsx'), file('coach.ts'), file('Play.tsx')])).toEqual([['Coach.tsx', 'coach.ts']]);
  });

  it('finds a file against a folder, and two files with the same extension', () => {
    expect(caseClashes([file('Coach.tsx'), folder('coach')])).toEqual([['Coach.tsx', 'coach']]);
    expect(caseClashes([file('menu.ts'), file('Menu.ts')])).toEqual([['menu.ts', 'Menu.ts']]);
    expect(caseClashes([file('data.json'), file('Data.js')])).toEqual([['data.json', 'Data.js']]);
  });

  it('leaves stylesheets, tests and same-case pairs alone', () => {
    const fine = ['Report.tsx', 'report.css', 'Dock.tsx', 'dock.css', 'dock.test.ts', 'coachPlan.ts', 'Coach.tsx', 'menu.ts', 'menu.test.ts', 'MenuScreen.tsx', 'MenuScreen.css'];
    expect(caseClashes(fine.map(file))).toEqual([]);
  });

  it("holds in every folder of the game's code", () => {
    expect(ROOTS.flatMap((root) => clashesUnder(join(GAME, root)))).toEqual([]);
  });
});
