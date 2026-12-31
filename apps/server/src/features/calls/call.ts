import type { Access } from '@kete/base';
import { type Database, inSpace, KeteError } from '@kete/core';
import { toolError } from '@kete/work';
import type { Engine } from '../../engine.ts';
import type { Hub } from '../../platform/hub.ts';
import type { Voice, VoiceLine } from '../../platform/voice.ts';
import { questionOf, summaryOf } from './summary.ts';
import type { Reader } from '../../platform/reader.ts';
import { type Opened, openOnScreen, SCREEN } from './screen.ts';

/** What the page of the person is told. The sound goes beside, as it is. */
export type Told =
  | { ready: true; run: string; seconds: number }
  | { words: { who: 'person' | 'agent'; text: string } }
  /** What was still to be heard is not said any more. */
  | { cut: true }
  | { turn: true }
  | { step: string }
  | { open: Opened }
  | { over: Over };
export type Over =
  | 'ended'
  | 'busy'
  | 'voice_full'
  | 'voice_lost'
  | 'voice_minutes'
  | 'call_long'
  | 'stopped'
  | 'case_unknown'
  | 'agent_unknown'
  | 'no_call_here'
  | 'internal';

export interface CallOptions {
  db: Database;
  engine: Engine;
  hub: Hub;
  voice: Voice;
  /** Sums up what was said, once it is over. */
  reader?: Reader;
  /** Seconds a company may use in a day. */
  daily: number;
  log(message: string, error?: unknown): void;
}
export interface Caller {
  space: string;
  talk: string;
  person: string;
  access: Access;
  reach: string | null;
  language: string;
}
export interface Page {
  tell(told: Told): void;
  sound(bytes: Uint8Array): void;
  close(): void;
}

const LONGEST = 30 * 60;
const WARNED = 60;
const HOLD = 2 * 60_000;
const LEAST = 10;

/** One call, from its first ring to its last word. What was said is kept as it is said. */
export async function holdCall(options: CallOptions, from: Caller, page: Page) {
  const { db, engine, hub, voice, daily, log } = options;
  const { work, tools } = engine;
  const { space, talk, person } = from;
  const mine = <T>(job: Parameters<typeof inSpace<T>>[2]) =>
    inSpace(db, space, job, { viewer: person, reach: from.reach });

  let line: VoiceLine | undefined;
  let run: string | undefined;
  let agent = '';
  let over = false;
  const timers: NodeJS.Timeout[] = [];
  /** Written one after the other, in the order they were said. */
  let writing: Promise<unknown> = Promise.resolve();
  const said = { person: '', agent: '' };
  const keep = (who: 'person' | 'agent') => {
    const text = said[who];
    said[who] = '';
    if (!text.trim() || !run) return;
    const id = run;
    const actor =
      who === 'person'
        ? ({ kind: 'person', id: person } as const)
        : ({ kind: 'agent', id: agent } as const);
    writing = writing
      .then(() => mine((tx) => work.heard(tx, id, actor, text)))
      .catch((error: unknown) => log('call words', error));
  };

  /** Once, whatever ends it. */
  async function end(why: Over) {
    if (over) return;
    over = true;
    timers.forEach(clearInterval);
    line?.close();
    keep('person');
    keep('agent');
    await writing;
    const id = run;
    const fine = why === 'ended' || why === 'call_long' || why === 'voice_minutes';
    if (id)
      await mine((tx) =>
        work.endCall(tx, id, { program: 'voice', ...(fine ? {} : { problem: why }) }),
      ).catch((error: unknown) => log('call end', error));
    page.tell({ over: why });
    page.close();
    // This server goes away: nobody would write the answer down.
    if (id && why !== 'stopped')
      await sumUp(id).catch((error: unknown) => log('call summary', error));
  }

  async function sumUp(id: string) {
    const { reader } = options;
    const question =
      reader &&
      questionOf((await mine((tx) => work.story(tx, talk))).messages.filter((m) => m.run === id));
    const summary = question && summaryOf(await reader.read(question));
    if (summary) await mine((tx) => work.sumUp(tx, id, summary));
  }

  async function use(name: string, given: Record<string, unknown>): Promise<string> {
    // What they asked is written before what it brings.
    keep('person');
    hub.tell(`company:${space}`, `step:${talk}:${name}`);
    page.tell({ step: name });
    await writing;
    try {
      if (name === SCREEN.name) {
        const { answer, open } = await openOnScreen(options, { ...from, run: run! }, given);
        if (open) page.tell({ open });
        return answer.text;
      }
      const first = await inSpace(db, space, async (tx) =>
        tools.call(tx, await work.current(tx, run!), name, given),
      );
      const { text, images } = first.after ? await first.after() : first;
      return images?.length ? `${text}\nIts pictures cannot be looked at during a call.` : text;
    } catch (error) {
      const told = toolError(error);
      if (!told) log(`call ${name}`, error);
      if (error instanceof KeteError && error.code === 'run_over') void end('stopped');
      return told?.text ?? 'It failed. Say so.';
    }
  }

  try {
    const left = daily - (await mine((tx) => work.voiceUsed(tx)));
    if (left < LEAST) {
      await end('voice_minutes');
      return { end };
    }
    const seconds = Math.min(left, LONGEST);
    const asked = await mine(async (tx) => {
      const begun = await work.startCall(tx, talk, person);
      const now = await work.current(tx, begun.id);
      const zone = await work.zoneOf(tx, person);
      const at = new Date().toLocaleString('sv', {
        timeZone: zone,
        dateStyle: 'short',
        timeStyle: 'short',
      });
      return {
        run: begun.id,
        agent: begun.agent!,
        told: await tools.brief(tx, now, `${at} in ${zone}`, from.language),
        tools: [...tools.list(now), SCREEN],
      };
    });
    run = asked.run;
    agent = asked.agent;
    line = await voice.open(asked, {
      sound: page.sound,
      words(who, text) {
        // One speaks after the other: what the first said is whole.
        keep(who === 'person' ? 'agent' : 'person');
        said[who] += text;
        page.tell({ words: { who, text: said[who].trimStart() } });
      },
      cut() {
        keep('agent');
        page.tell({ cut: true });
      },
      turn() {
        keep('person');
        keep('agent');
        page.tell({ turn: true });
      },
      tool: ({ name, given }) => use(name, given),
      over: (why) => void end(why === 'full' ? 'voice_full' : 'voice_lost'),
    });
    // They hung up before it was ready.
    if (over) {
      line.close();
      return { end };
    }
    page.tell({ ready: true, run, seconds });
    timers.push(
      setInterval(() => {
        mine((tx) => work.holdCall(tx, run!)).then(
          (still) => !still && void end('stopped'),
          (error: unknown) => log('call hold', error),
        );
      }, HOLD),
      setTimeout(() => void end(seconds < LONGEST ? 'voice_minutes' : 'call_long'), seconds * 1000),
    );
    if (seconds > WARNED * 2)
      timers.push(
        setTimeout(
          () => line?.say('(The application: the call ends in one minute. Say it, and conclude.)'),
          (seconds - WARNED) * 1000,
        ),
      );
  } catch (error) {
    const code = error instanceof KeteError ? error.code : '';
    const known = ['busy', 'case_unknown', 'agent_unknown', 'no_call_here'].includes(code);
    if (!known) log('call', error);
    await end(
      known
        ? (code as Over)
        : error instanceof Error && error.message === 'full'
          ? 'voice_full'
          : line || run
            ? 'voice_lost'
            : 'internal',
    );
  }
  return {
    end,
    hear: (bytes: Uint8Array) => line?.hear(bytes),
    quiet: () => line?.quiet(),
    /** Written during the call: kept, and told to the agent. */
    say(text: string) {
      if (over || !run) return;
      keep('agent');
      said.person = text;
      keep('person');
      line?.say(text);
    },
  };
}
