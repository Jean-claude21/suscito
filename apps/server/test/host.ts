import { startMachine } from '@suscito/machine';
import type { Agent } from '@suscito/machine/agents';
import type { Sandbox } from '../src/features/machines/index.ts';
import { standIn } from './world.ts';

/** A host of sandboxes in this very process: asleep, its program is stopped and its line is dead. */
export function fakeHost(url: string, name = 'one', slow = 300) {
  const told: string[] = [];
  const up = new Map<string, { token?: string; machine?: ReturnType<typeof startMachine> }>();
  const state = { signedIn: false, broken: false };
  const agent: Agent = {
    ...standIn({}, name),
    signedIn: async () => state.signedIn,
    async signIn(ask) {
      ask({ url: 'https://sign-in.example/device', code: 'ABCD-EFGH' });
      await new Promise((ok) => setTimeout(ok, slow));
      return (state.signedIn = true);
    },
  };
  const start = (id: string) => {
    const at = up.get(id)!;
    if (at.token) at.machine = startMachine({ server: url, token: at.token, agents: [agent] });
  };
  const host: Sandbox = {
    async create() {
      told.push('create');
      if (state.broken) throw new Error('no room');
      const id = `h${up.size}`;
      up.set(id, {});
      return id;
    },
    async run(id, command) {
      told.push('run');
      const key = /echo (\S+) \| base64 -d > key/.exec(command)?.[1];
      if (key) up.get(id)!.token = Buffer.from(key, 'base64').toString();
      start(id);
    },
    async sleep(id) {
      told.push('sleep');
      await up.get(id)!.machine?.stop();
    },
    async wake(id) {
      told.push('wake');
      start(id);
    },
    async remove(id) {
      told.push('remove');
      await up.get(id)!.machine?.stop();
      up.delete(id);
    },
  };
  return { host, told, up, state };
}

export { startMachine };
