import { readAgents } from './agents.ts';
import { startMachine } from './machine.ts';

const { SUSCITO_URL, SUSCITO_MACHINE_TOKEN, SUSCITO_MODELS } = process.env;
const stop = (why: string): never => {
  console.error(why);
  process.exit(1);
};
if (!SUSCITO_URL || !SUSCITO_MACHINE_TOKEN)
  stop('SUSCITO_URL and SUSCITO_MACHINE_TOKEN are needed.');

let agents: ReturnType<typeof readAgents> = [];
try {
  agents = readAgents(process.env);
  for (const agent of agents) await agent.prepare?.();
} catch (error) {
  stop((error as Error).message);
}

const machine = startMachine({
  server: SUSCITO_URL!.replace(/\/$/, ''),
  token: SUSCITO_MACHINE_TOKEN!,
  agents,
  ...(SUSCITO_MODELS ? { models: SUSCITO_MODELS.split(',') } : {}),
  log: (message) => console.log(new Date().toISOString(), message),
});
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => void machine.stop().then(() => process.exit(0)));
