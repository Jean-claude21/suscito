import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type PassEnd, runPass } from '@kete/agents';
import type { Agent } from './agents.ts';

export interface MachineOptions {
  server: string;
  token: string;
  /** The programs that think here, in the order they are tried. */
  agents: Agent[];
  models?: string[];
  /** Stops by itself, once idle, when the server changes version: whoever keeps it up starts the new one. */
  follow?: boolean;
  /** Matters worked on at the same time. */
  hands?: number;
  log?(message: string): void;
}
interface Job {
  run: string;
  /** The only program that may do it, when its agent is tied to one. */
  program?: string;
  space: string;
  prompt: string;
  door: { url: string; token: string };
}

/** Without a time given, how long before a program that reached its limit is tried again. */
const REST = 30 * 60_000;

/** Listens for work, does it with the person's own agent, and says how it ended. Until stopped. */
export function startMachine(options: MachineOptions): {
  stop(): Promise<void>;
  /** Over by itself: the server knows it no more, or has a newer version. */
  over: Promise<'unknown' | 'version'>;
} {
  const { server, token, agents, models, hands = 2, log = () => {} } = options;
  const stopping = new AbortController();
  const at = new Set<Promise<void>>();
  let more = false;
  /** Those that cannot work now, and until when. Signed out: until this program starts again. */
  const out = new Map<string, number>();
  const able = () => agents.filter((a) => (out.get(a.id) ?? 0) <= Date.now());

  const post = (path: string, body: unknown = {}, signal?: AbortSignal) =>
    fetch(`${server}/machine/${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: signal ?? AbortSignal.timeout(30_000),
    });

  let version = '';
  let leaves = false;
  let end: (why: 'unknown' | 'version') => void = () => {};
  const over = new Promise<'unknown' | 'version'>((ok) => (end = ok));

  async function hand() {
    while (!stopping.signal.aborted && !leaves) {
      const programs = able().map((a) => a.id);
      const answer = await post('claim', { programs, busy: at.size > 1 });
      if (answer.status === 204) return;
      if (!answer.ok) throw new Error(`claim ${answer.status}`);
      const job = (await answer.json()) as Job;
      log(`begins ${job.run}`);
      const end = await pass(job);
      log(`ends ${job.run}: ${end.how}`);
      await report(job, end);
    }
  }
  /** The first program able to, then the next when it is out of breath. */
  async function pass(job: Job): Promise<PassEnd> {
    let end: PassEnd | undefined;
    const mine = agents.filter((a) => !job.program || a.id === job.program);
    for (const agent of mine) {
      if (!able().includes(agent)) continue;
      let begun = false;
      end = await passWith(agent, job, () => (begun = true));
      if (end.how !== 'limit' && end.how !== 'signed_out') return end;
      const until = end.how === 'limit' ? (end.until?.getTime() ?? Date.now() + REST) : Infinity;
      out.set(agent.id, until);
      // Back by itself: it asks for what waited.
      if (until < Infinity) void pause(until - Date.now() + 500).then(() => work());
      log(`${agent.id}: ${end.how}`);
      // What it began stays its own: another one would do part of it twice.
      if (begun) break;
    }
    const back = Math.min(...mine.map((a) => out.get(a.id) ?? 0));
    if (end?.how === 'error') return end;
    // Another can go on at once with the rest; this one waits for the first that comes back.
    return back === Infinity
      ? { how: 'signed_out', said: '' }
      : { how: 'limit', said: end?.said ?? '', until: new Date(Math.max(back, Date.now())) };
  }
  async function passWith({ id, program }: Agent, job: Job, onBegun: () => void) {
    // A folder of its own, empty: nothing of a matter is left for the next one.
    const cwd = await mkdtemp(join(tmpdir(), 'suscito-'));
    try {
      return await runPass({
        program,
        cwd,
        door: job.door,
        prompt: job.prompt,
        signal: stopping.signal,
        onStep(step) {
          if (step.kind !== 'tool') return;
          if (step.ours) onBegun();
          log(`${job.run.slice(0, 8)} ${id} ${step.ours ? '' : 'by itself: '}${step.name}`);
        },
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
      const timer = setTimeout(ok, Math.min(ms, 2 ** 31 - 1));
      stopping.signal.addEventListener('abort', () => (clearTimeout(timer), ok()), { once: true });
    });

  /** The person signs in from their own browser: only a link and a code leave this machine. */
  async function signIn(id: string) {
    const agent = agents.find((a) => a.id === id);
    const say = (said: object) =>
      post('sign-in', { program: id, ...said }).catch((e: unknown) => log(`sign-in: ${String(e)}`));
    if (!agent?.signIn) return void (await say({ state: 'failed' }));
    const done = await agent.signIn(
      (asked) => void say({ state: 'code', ...asked }),
      stopping.signal,
    );
    log(`${id}: ${done ? 'signed in' : 'not signed in'}`);
    if (done) out.delete(id);
    await say({ state: done ? 'done' : 'failed' });
    // The line opens again to say that this program is ready.
    line?.abort();
  }

  function work() {
    if (stopping.signal.aborted) return;
    if (at.size >= hands) return void (more = true);
    const p: Promise<void> = hand()
      .catch((error: unknown) => log(`work: ${String(error)}`))
      .finally(() => {
        at.delete(p);
        if (more && !stopping.signal.aborted) {
          more = false;
          work();
        }
        if (leaves && !at.size) end('version');
      });
    at.add(p);
  }

  let line: AbortController | undefined;
  // A machine that slept finds a hole in time, and a line that looks open and is not.
  let beat = Date.now();
  const heart = setInterval(() => {
    if (Date.now() - beat > 10_000) line?.abort();
    beat = Date.now();
  }, 1000);

  async function listen() {
    for (const { id, signedIn } of agents)
      if (signedIn && !(await signedIn())) out.set(id, Infinity);
    for (let missed = 0; !stopping.signal.aborted; missed++) {
      line = new AbortController();
      try {
        const lost = agents.filter((a) => out.get(a.id) === Infinity);
        const said = new URLSearchParams({
          agents: String(agents.map((a) => a.id)),
          out: String(lost.map((a) => a.id)),
        });
        const answer = await fetch(`${server}/machine/events?${said}`, {
          headers: { authorization: `Bearer ${token}` },
          signal: AbortSignal.any([stopping.signal, line.signal]),
        });
        if (answer.status === 401) return end('unknown');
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
          for (const said of lines) {
            if (said === 'data: work') work();
            if (said.startsWith('data: sign-in:')) void signIn(said.slice(14));
            if (!said.startsWith('data: version:')) continue;
            if (version && version !== said && options.follow) {
              leaves = true;
              if (!at.size) end('version');
            }
            version = said;
          }
        }
      } catch (error) {
        if (line.signal.aborted) missed = -1;
        else if (!stopping.signal.aborted) log(`line: ${String(error)}`);
      }
      await pause(missed < 0 ? 0 : Math.min(1000 * 2 ** missed, 60_000));
    }
  }
  const listening = listen();

  return {
    over,
    async stop() {
      clearInterval(heart);
      stopping.abort();
      await Promise.all([listening, ...at]);
    },
  };
}
