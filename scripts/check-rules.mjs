// Keeps the shape described in docs/ARCHITECTURE.md. Fails the CI when:
//  1. a module imports one it must not know (base never knows work, work never knows an application);
//  2. a Kete module names a trade: a use case is data, never code;
//     nor a provider of AI: the program that thinks is given by the application;
//  3. a migration creates a table without enabling and forcing row level security;
//  4. the screens import more than types from a module;
//  5. a module lacks its README.md or exposes more than index.ts.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** What each module may import from Kete. */
export const MAY_USE = {
  core: [],
  base: ['core'],
  work: ['core', 'base'],
  files: ['core'],
  agents: ['core'],
  testing: [],
};

/** Words of a trade, folded. Tests and comments may use them as examples. */
export const TRADE = [
  'devis',
  'quote',
  'invoice',
  'facture',
  'customer',
  'supplier',
  'workshop',
  'atelier',
  'furniture',
  'crm',
];

/** Providers, their programs and their models. */
export const PROVIDER = [
  'openai',
  'codex',
  'anthropic',
  'claude',
  'google',
  'gemini',
  'antigravity',
];

const CODE = /\.(ts|tsx|mjs)$/;
const walk = (dir) =>
  !existsSync(dir)
    ? []
    : readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        if (statSync(path).isDirectory())
          return ['node_modules', 'dist'].includes(name) ? [] : walk(path);
        return [path];
      });

/** Code without comments, so an example in an explanation does not count. */
const bare = (source) =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

export function checkRules(root) {
  const problems = [];
  for (const [name, allowed] of Object.entries(MAY_USE)) {
    const dir = join(root, 'packages', name);
    if (!existsSync(join(dir, 'package.json'))) continue;
    if (!existsSync(join(dir, 'README.md'))) problems.push(`packages/${name}: missing README.md`);
    const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    if (JSON.stringify(manifest.exports) !== JSON.stringify({ '.': './index.ts' }))
      problems.push(`packages/${name}: must export only index.ts`);
    for (const file of walk(dir)) {
      const path = relative(root, file).split(sep).join('/');
      const source = readFileSync(file, 'utf8');
      if (file.endsWith('.sql')) {
        const sql = source.replace(/--.*$/gm, '');
        for (const [, table] of sql.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?(\w+)/gi))
          for (const clause of ['enable', 'force'])
            if (
              !new RegExp(`alter\\s+table\\s+${table}\\s+${clause}\\s+row\\s+level`, 'i').test(sql)
            )
              problems.push(`${path}: table ${table} must ${clause} row level security`);
        continue;
      }
      if (!CODE.test(file)) continue;
      const test = file.endsWith('.test.ts');
      for (const [, used, deep] of source.matchAll(/from\s+['"]@kete\/([a-z-]+)(\/[^'"]*)?['"]/g)) {
        if (deep) problems.push(`${path}: imports the inside of @kete/${used}`);
        if (!allowed.includes(used) && !(test && used === 'testing'))
          problems.push(`${path}: ${name} must not know ${used}`);
      }
      if (/from\s+['"][./]+\/apps\//.test(source)) problems.push(`${path}: imports an application`);
      for (const word of PROVIDER)
        if (new RegExp(`(?<![a-z])${word}`, 'i').test(bare(source)))
          problems.push(`${path}: names a provider (« ${word} »)`);
      if (!test)
        for (const word of TRADE)
          if (new RegExp(`\\b${word}s?\\b`, 'i').test(bare(source)))
            problems.push(`${path}: names a trade (« ${word} »)`);
    }
  }
  // The screens know the modules by their types only: no engine ever reaches a browser.
  for (const file of walk(join(root, 'apps/web/src')).filter((f) => CODE.test(f)))
    if (/import\s+(?!type\b)[^;]*?['"]@(kete|suscito)\//.test(readFileSync(file, 'utf8')))
      problems.push(`${relative(root, file).split(sep).join('/')}: imports more than types`);
  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const problems = checkRules(resolve(fileURLToPath(import.meta.url), '../..'));
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
  console.log('The rules hold.');
}
