import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { checkRules, LONGEST, ownClasses } from './check-rules.mjs';

it('finds the classes a style sheet defines, not those it only adapts or mentions', () => {
  const css = `/* .no { } */ .one, .two { a: b } .one .three { a: b } .x:not(.four, .five) { a: b }
    @media (max-width: 1px) { .six { a: b } .seven, .eight { a: b } } .nine { a: b }`;
  expect(ownClasses(css)).toEqual(['one', 'two', 'nine']);
});

it('refuses a file too long to be read at once, tests and texts aside', () => {
  const root = mkdtempSync(join(tmpdir(), 'rules-'));
  const write = (dir, name, lines) => {
    mkdirSync(join(root, dir), { recursive: true });
    writeFileSync(join(root, dir, name), 'x\n'.repeat(lines));
  };
  write('apps/web/src', 'fits.ts', LONGEST);
  write('apps/web/src', 'long.css', LONGEST + 1);
  write('apps/web/src', 'long.test.ts', LONGEST + 1);
  write('apps/web/src/i18n', 'fr.ts', LONGEST + 1);
  expect(checkRules(root)).toEqual([
    `apps/web/src/long.css: ${LONGEST + 1} lines, more than ${LONGEST}: split it by what it holds`,
  ]);
  rmSync(root, { recursive: true });
});
