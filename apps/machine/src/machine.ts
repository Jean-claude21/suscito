import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type PassEnd, type Program, runPass } from '@kete/agents';

export interface MachineOptions {
  server: string;
  token: string;
  program: Program;
  models?: string[];
  /** Matters worked on at the same time. */
  hands?: number;
  log?(message: string): void;
}
interface Job {
  run: string;
  space: string;
  prompt: string;
  door: { url: string; token: string };
}

/** Listens for work, does it with the person's own agent, and says how it ended. Until stopped. */
export function startMachine(options: MachineOptions): { stop(): Promise<void> } {
  const { server, token, program, models, hands = 2, log = () => {} } = options;
  const stopping = new AbortController();
  const at = new Set<Promise<void>>();
  let more = false;

  const post = (path: string, body: unknown = {}, signal?: AbortSignal) =>
    fetch(`${server}/machine/${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: signal ?? AbortSignal.timeout(30_000),
    });

  async function hand() {
    while (!stopping.signal.aborted) {
      const answer = await post('claim');
      if (answer.status === 204) return;
      if (!answer.ok) throw new Error(`claim ${answer.status}`);
      const job = (await answer.json()) as Job;
      log(`begins ${job.run}`);
      const end = await pass(job);
      log(`ends ${job.run}: ${end.how}`);
      await report(job, end);
      // Nothing else would go through until the person or the clock acts.
      if (end.how === 'signed_out' || end.how === 'limit') return;
    }
  }
  async function pass(job: Job): Promise<PassEnd> {
    // A folder of its own, empty: nothing of a matter is left for the next one.
    const cwd = await mkdtemp(join(tmpdir(), 'suscito-'));
    try {
      return await runPass({
        program,
        cwd,
        door: job.door,
        prompt: job.prompt,
        signal: stopping.signal,
        onStep: (step) => step.kind === 'tool' && log(`${job.run.slice(0, 8)} ${step.name}`),
        ...(models ? { models } : {}),
      });
    } finally {
      await rm(cwd, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
    }
  }
  /** Tried a few times; if it never arrives, the server takes the work back by itself. */
  async function report({ run, space }: Job, end: PassEnd) {
    for (let i = 0; i < 5; i++) {
      const answer = await post(`runs/${run}/end`, { space, ...end }).catch(() => null);
      if (answer && answer.status < 500) return;
      await pause(1000 * 2 ** i);
    }
  }
  const pause = (ms: number) =>
    new Promise<void>((ok) => {
      const timer = setTimeout(ok, ms);
      stopping.signal.addEventListener('abort', () => (clearTimeout(timer), ok()), { once: true });
    });

  function work() {
    if (at.size >= hands) return void (more = true);
    const p: Promise<void> = hand()
      .catch((error: unknown) => log(`work: ${String(error)}`))
      .finally(() => {
        at.delete(p);
        if (more && !stopping.signal.aborted) {
          more = false;
          work();
        }
      });
    at.add(p);
  }

  async function listen() {
    for (let missed = 0; !stopping.signal.aborted; missed++) {
      try {
        const answer = await fetch(`${server}/machine/events`, {
          headers: { authorization: `Bearer ${token}` },
          signal: stopping.signal,
        });
        if (answer.status === 401) throw new Error('this machine is not known any more');
        if (!answer.ok || !answer.body) throw new Error(`events ${answer.status}`);
        missed = 0;
        let text = '';
        const reader = answer.body.pipeThrough(new TextDecoderStream()).getReader();
        for (;;) {
          // The server gives a sign of life every 25 seconds: without one, the line is dead.
          const silent = setTimeout(() => void reader.cancel(), 60_000);
          const { value, done } = await reader.read().finally(() => clearTimeout(silent));
          if (done) break;
          text += value;
          const lines = text.split('\n');
          text = lines.pop() ?? '';
          if (lines.includes('data: work')) work();
        }
      } catch (error) {
        if (!stopping.signal.aborted) log(`line: ${String(error)}`);
      }
      await pause(Math.min(1000 * 2 ** missed, 60_000));
    }
  }
  const listening = listen();

  return {
    async stop() {
      stopping.abort();
      await Promise.all([listening, ...at]);
    },
  };
}
