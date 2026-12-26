#!/usr/bin/env node
import { readAgents } from './agents.ts';
import { installedIn, keepUp, onThisComputer, FINAL } from './keep.ts';
import { startMachine } from './machine.ts';

// suscito <address> <key> [programs], or the same in variables.
const [address, key, programs] = process.argv.slice(2);
const env = { ...process.env };
if (programs) env.SUSCITO_AGENTS = programs;
const server = address ?? env.SUSCITO_URL;
const token = key ?? env.SUSCITO_MACHINE_TOKEN;
const stop = (why: string, how = 1): never => {
  console.error(why);
  process.exit(how);
};
const log = (message: string) => console.log(new Date().toISOString(), message);
const GONE = 'This machine is not known any more. Its key was changed or it was removed.';
if (!server || !token) stop('The address of Suscito and the key of this machine are needed.');

// Started by hand on a computer: this one stays, and runs the program in the version of the server.
const folder = env.SUSCITO_FOLLOW === '1' ? undefined : installedIn(import.meta.dirname);
if (folder) {
  const over = new AbortController();
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => over.abort());
  const at = { server: server!.replace(/\/$/, ''), token: token!, programs: env.SUSCITO_AGENTS };
  const how = await keepUp({
    ...onThisComputer(folder, at, over.signal),
    pause: (ms) =>
      new Promise((ok) => {
        const timer = setTimeout(ok, ms);
        over.signal.addEventListener('abort', () => (clearTimeout(timer), ok()), { once: true });
      }),
    signal: over.signal,
    log,
  });
  if (how === 'final') process.exit(1);
  process.exit(0);
}

let agents: ReturnType<typeof readAgents> = [];
try {
  agents = readAgents(env);
  for (const agent of agents) await agent.prepare?.();
} catch (error) {
  stop((error as Error).message, FINAL);
}

const machine = startMachine({
  server: server!.replace(/\/$/, ''),
  token: token!,
  agents,
  follow: env.SUSCITO_FOLLOW === '1',
  ...(env.SUSCITO_MODELS ? { models: env.SUSCITO_MODELS.split(',') } : {}),
  log,
});
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => void machine.stop().then(() => process.exit(0)));
const why = await machine.over;
await machine.stop();
if (why === 'unknown') stop(GONE, FINAL);
