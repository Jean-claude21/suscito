#!/usr/bin/env node
import { readAgents } from './agents.ts';
import { startMachine } from './machine.ts';

// suscito <address> <key> [programs], or the same in variables.
const [address, key, programs] = process.argv.slice(2);
const env = { ...process.env };
if (programs) env.SUSCITO_AGENTS = programs;
const server = address ?? env.SUSCITO_URL;
const token = key ?? env.SUSCITO_MACHINE_TOKEN;
const stop = (why: string): never => {
  console.error(why);
  process.exit(1);
};
if (!server || !token) stop('The address of Suscito and the key of this machine are needed.');

let agents: ReturnType<typeof readAgents> = [];
try {
  agents = readAgents(env);
  for (const agent of agents) await agent.prepare?.();
} catch (error) {
  stop((error as Error).message);
}

const machine = startMachine({
  server: server!.replace(/\/$/, ''),
  token: token!,
  agents,
  follow: env.SUSCITO_FOLLOW === '1',
  ...(env.SUSCITO_MODELS ? { models: env.SUSCITO_MODELS.split(',') } : {}),
  log: (message) => console.log(new Date().toISOString(), message),
});
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => void machine.stop().then(() => process.exit(0)));
const why = await machine.over;
await machine.stop();
if (why === 'unknown')
  stop('This machine is not known any more. Its key was changed or it was removed.');
