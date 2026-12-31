// Keeps the shape described in docs/ARCHITECTURE.md. Fails the CI when:
//  1. a module imports one it must not know (base never knows work, work never knows an application);
//  2. a Kete module names a trade: a use case is data, never code;
//     nor a provider of AI: the program that thinks is given by the application;
//  3. a migration creates a table without enabling and forcing row level security;
//  4. the screens import more than types from a module, `ui`, `writing`, `chat`, `displays`, `intelligent-ui`, `sums`
//     and what a module opens to a browser excepted; or what it opens so reaches an engine;
//  5. a feature of an application is reached by another only through its index.ts;
//  6. a module lacks its README.md or exposes more than index.ts and what it opens to a browser;
//  7. an application gives its own meaning to a class name a module already uses;
//  8. a file grew too long to be read at once: it holds several things, each worth its own file;
//  9. a screen asks for a hook only in some cases: it breaks the day the case changes.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** What each module may import from Kete. */
export const MAY_USE = {
  core: [],
  base: ['core', 'sums'],
  sums: [],
  pieces: ['core', 'base', 'sums'],
  work: ['core', 'base', 'pieces'],
  views: ['core', 'base'],
  goals: ['core', 'base'],
  files: ['core'],
  copies: [],
  paper: [],
  tools: ['core'],
  push: ['core'],
  agents: ['core'],
  testing: [],
  ui: [],
  writing: ['ui'],
  chat: ['ui', 'writing'],
  displays: ['ui'],
  'intelligent-ui': ['ui', 'displays', 'sums', 'writing'],
};
/** What it may know by its types alone. */
export const MAY_READ = {
  ui: ['base', 'files'],
  displays: ['base', 'views'],
  'intelligent-ui': ['base', 'pieces'],
};

/** What a module opens to a browser too: worked out the same on both sides, with no engine behind. */
export const IN_BROWSER = { base: ['form', 'blocks', 'sheet'], views: ['fits'], work: ['path'] };
const REACHED = [
  'sums',
  ...Object.entries(IN_BROWSER).flatMap(([m, all]) => all.map((f) => `${m}/${f}`)),
];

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

/** Tests tell a story and texts are a list: only what is read to be changed counts. */
export const LONGEST = 500;

/** After « and », « or » or a question, a hook is not always called. */
const HOOK_SOMETIMES = /(&&|\|\||\?\??)\s*[!(]*use[A-Z]\w*\(/;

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

/** The classes a style sheet defines by themselves, what adapts them to a screen aside. */
export function ownClasses(css) {
  const flat = css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/@(media|supports|container)[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
  return [...flat.replace(/\([^()]*\)/g, '').matchAll(/([^{}]+)\{/g)].flatMap(([, selectors]) =>
    selectors.split(',').flatMap((s) => /^\.([\w-]+)$/.exec(s.trim())?.[1] ?? []),
  );
}

export function checkRules(root) {
  const problems = [];
  for (const [name, allowed] of Object.entries(MAY_USE)) {
    const dir = join(root, 'packages', name);
    if (!existsSync(join(dir, 'package.json'))) continue;
    if (!existsSync(join(dir, 'README.md'))) problems.push(`packages/${name}: missing README.md`);
    const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    const opened = IN_BROWSER[name] ?? [];
    const exported = Object.fromEntries([
      ['.', './index.ts'],
      ...opened.map((f) => [`./${f}`, `./${f}.ts`]),
    ]);
    if (JSON.stringify(manifest.exports) !== JSON.stringify(exported))
      problems.push(`packages/${name}: must export only index.ts`);
    for (const f of opened)
      for (const [, from] of readFileSync(join(dir, `${f}.ts`), 'utf8').matchAll(
        /import\s+(?!type\b)[^;]*?['"]([^'"]+)['"]/g,
      ))
        if (from !== '@kete/sums' && !opened.some((o) => from === `./${o}.ts`))
          problems.push(`packages/${name}/${f}.ts: goes to a browser, and brings ${from}`);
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
        if (deep && !REACHED.includes(used + deep))
          problems.push(`${path}: imports the inside of @kete/${used}`);
        const typed = !new RegExp(`import\\s+(?!type\\b)[^;]*?['"]@kete/${used}['"]`).test(source);
        if (
          !allowed.includes(used) &&
          !(test && used === 'testing') &&
          !(typed && MAY_READ[name]?.includes(used))
        )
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
    if (
      new RegExp(
        `import\\s+(?!type\\b)[^;]*?['"]@(kete/(?!(ui|chat|displays|writing|intelligent-ui|${REACHED.join('|')})['"])|suscito/)`,
      ).test(readFileSync(file, 'utf8'))
    )
      problems.push(`${relative(root, file).split(sep).join('/')}: imports more than types`);
  for (const app of ['web', 'server'])
    for (const file of walk(join(root, `apps/${app}/src`)).filter((f) => CODE.test(f))) {
      const path = relative(root, file).split(sep).join('/');
      for (const [, at] of readFileSync(file, 'utf8').matchAll(/from\s+['"](\.[^'"]*)['"]/g)) {
        const target = relative(root, resolve(file, '..', at))
          .split(sep)
          .join('/');
        const [, to, inside] = /\/features\/([a-z-]+)\/(.+)$/.exec(target) ?? [];
        if (to && inside !== 'index.ts' && !path.includes(`/features/${to}/`))
          problems.push(`${path}: enters the feature ${to} by ${inside}, not by its index.ts`);
      }
    }
  for (const file of [...walk(join(root, 'packages')), ...walk(join(root, 'apps/web/src'))])
    if (/\.tsx?$/.test(file) && HOOK_SOMETIMES.test(bare(readFileSync(file, 'utf8'))))
      problems.push(
        `${relative(root, file).split(sep).join('/')}: asks for a hook in some cases only`,
      );
  const styles = (dir) => walk(join(root, dir)).filter((f) => f.endsWith('.css'));
  const taken = new Map(
    styles('packages').flatMap((f) =>
      ownClasses(readFileSync(f, 'utf8')).map((name) => [name, relative(root, f)]),
    ),
  );
  for (const file of styles('apps/web/src'))
    for (const name of new Set(ownClasses(readFileSync(file, 'utf8'))))
      if (taken.has(name))
        problems.push(
          `${relative(root, file)}: .${name} is already a class of ${taken.get(name)}`
            .split(sep)
            .join('/'),
        );
  for (const file of [...walk(join(root, 'packages')), ...walk(join(root, 'apps'))]) {
    const path = relative(root, file).split(sep).join('/');
    if (!/\.(ts|tsx|mjs|css)$/.test(path) || /\.test\.|\/(test|e2e|i18n|trial)\//.test(path))
      continue;
    const long = readFileSync(file, 'utf8').trimEnd().split('\n').length;
    if (long > LONGEST)
      problems.push(`${path}: ${long} lines, more than ${LONGEST}: split it by what it holds`);
  }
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
