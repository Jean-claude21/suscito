import { codex } from './codex.ts';
import { startMachine } from './machine.ts';

const { SUSCITO_URL, SUSCITO_MACHINE_TOKEN, CODEX_PATH, SUSCITO_MODELS } = process.env;
if (!SUSCITO_URL || !SUSCITO_MACHINE_TOKEN) {
  console.error('SUSCITO_URL and SUSCITO_MACHINE_TOKEN are needed.');
  process.exit(1);
}

const machine = startMachine({
  server: SUSCITO_URL.replace(/\/$/, ''),
  token: SUSCITO_MACHINE_TOKEN,
  program: codex(CODEX_PATH),
  ...(SUSCITO_MODELS ? { models: SUSCITO_MODELS.split(',') } : {}),
  log: (message) => console.log(new Date().toISOString(), message),
});
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => void machine.stop().then(() => process.exit(0)));
