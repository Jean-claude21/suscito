// Puts the program of a machine in one package that `npx` installs from this server's address.
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { rolldown } from 'rolldown';

const here = import.meta.dirname;
const out = join(here, 'dist');
await rm(out, { recursive: true, force: true });
await mkdir(join(out, 'package'), { recursive: true });
const bundle = await rolldown({ input: join(here, 'src/main.ts'), platform: 'node' });
await bundle.write({ file: join(out, 'package/suscito.mjs'), format: 'esm' });
const { version, dependencies } = JSON.parse(await readFile(join(here, 'package.json'), 'utf8'));
await writeFile(
  join(out, 'package/package.json'),
  JSON.stringify({
    name: 'suscito',
    version,
    // What the server is in: the program knows by it whether it is the right one.
    commit: process.env.SOURCE_COMMIT ?? 'dev',
    description: 'Lets the agents of Suscito think on this machine, with your own subscription.',
    type: 'module',
    bin: { suscito: 'suscito.mjs' },
    engines: { node: '>=22' },
    // Everything of ours is in the file. The programs of others are installed as they are.
    dependencies: Object.fromEntries(
      Object.entries(dependencies as Record<string, string>).filter(([, v]) => !v.includes(':')),
    ),
  }),
);
const [{ filename }] = JSON.parse(
  execFileSync('npm', ['pack', './package', '--json'], {
    cwd: out,
    encoding: 'utf8',
    shell: process.platform === 'win32',
  }),
);
await rename(join(out, filename), join(out, 'machine.tgz'));
