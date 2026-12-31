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

it('lets a browser reach only what a module opens to it, as long as no engine follows', () => {
  const root = mkdtempSync(join(tmpdir(), 'rules-'));
  const write = (path, text) => {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  const exports = {
    '.': './index.ts',
    './form': './form.ts',
    './blocks': './blocks.ts',
    './sheet': './sheet.ts',
  };
  write('packages/base/package.json', JSON.stringify({ exports }));
  write('packages/base/README.md', '');
  write('packages/base/blocks.ts', "import type { Rule } from './rules.ts';");
  write('packages/base/sheet.ts', '');
  write('packages/base/form.ts', "import { worked } from '@kete/sums';");
  write('apps/web/src/form.tsx', "import { derived } from '@kete/base/form';");
  expect(checkRules(root)).toEqual([]);
  write('packages/base/form.ts', "import { createBase } from './base.ts';");
  write('apps/web/src/form.tsx', "import { createBase } from '@kete/base';");
  expect(checkRules(root)).toEqual([
    'packages/base/form.ts: goes to a browser, and brings ./base.ts',
    'apps/web/src/form.tsx: imports more than types',
  ]);
  rmSync(root, { recursive: true });
});

it('refuses a hook asked for in some cases only', () => {
  const root = mkdtempSync(join(tmpdir(), 'rules-'));
  mkdirSync(join(root, 'apps/web/src'), { recursive: true });
  const holds = (code) => {
    writeFileSync(join(root, 'apps/web/src/page.tsx'), code);
    return checkRules(root).length === 0;
  };
  expect(holds('const a = useAsking(id);\nconst b = wide && !a;')).toBe(true);
  expect(holds('const b = wide && !useAsking(id);')).toBe(false);
  expect(holds('const b = given ?? useAsking(id);')).toBe(false);
  expect(holds('const b = id ? useAsking(id) : null;')).toBe(false);
  rmSync(root, { recursive: true });
});
