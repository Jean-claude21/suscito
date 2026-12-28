import { inSpace, KeteError } from '@kete/core';
import type { StoredFile } from '@kete/files';
import { read } from '@kete/work';
import { upgradeWebSocket } from '@hono/node-server';
import type { MiddlewareHandler } from 'hono';
import { z } from 'zod';
import {
  access,
  type App,
  type Asked,
  type Env,
  id,
  inCompany,
  may,
  type Services,
} from '../../platform/http.ts';
import type { Reader } from '../../platform/reader.ts';
import { type Voice, wav } from '../../platform/voice.ts';
import { aloud } from './aloud.ts';
import { type CallOptions, holdCall, type Told } from './call.ts';

/** The calls that go on here, to end them well when this server stops. */
export function createCalling() {
  const on = new Set<(why: 'stopped') => Promise<void>>();
  return {
    on,
    stop: () => Promise.all([...on].map((end) => end('stopped'))),
  };
}
export type Calling = ReturnType<typeof createCalling>;

const Asks = z.union([
  z.object({ say: z.string().trim().min(1).max(4000) }),
  z.object({ quiet: z.literal(true) }),
  z.object({ end: z.literal(true) }),
]);
const RATE = 16_000 * 2;
/** Dictated at once, in seconds. */
const DICTATED = 180;
/** What reads aloud says 24 000 times a second how it sounds. */
const READ = 24_000 * 2;
/** Under it, nothing was said. */
const HEARD = 0.4;

export function callRoutes(
  co: App,
  services: Services & { voice?: Voice; reader?: Reader; voiceSeconds: number; calling: Calling },
) {
  const { db, engine, voice, voiceSeconds: daily, calling, log } = services;
  if (!voice) return;
  const options: CallOptions = { ...services, voice, daily };
  const origin = new URL(services.publicUrl).origin;
  // A browser opens this line from any site, with our cookie: only our own pages may.
  const ours: MiddlewareHandler<Env> = async (c, next) => {
    if (c.req.header('origin') !== origin) throw new KeteError('forbidden', 403);
    if (c.req.header('upgrade')?.toLowerCase() !== 'websocket') throw new KeteError('bad_request');
    await next();
  };
  const language = (c: Asked) => (c.get('account').locale === 'en' ? 'English' : 'French');

  co.get('/cases/:id/call', may('work'), ours, (c, next) => {
    const from = {
      space: c.get('company'),
      talk: id(c),
      person: c.get('account').id,
      access: access(c),
      reach: c.get('reach'),
      language: language(c),
    };
    let call: Awaited<ReturnType<typeof holdCall>> | undefined;
    let begun: Promise<void> | undefined;
    let left = false;
    const end = async (why: 'ended' | 'stopped') => {
      left = true;
      await begun;
      await call?.end(why);
    };
    const stop = (why: 'stopped') => end(why);
    return upgradeWebSocket(() => ({
      onOpen(_, line) {
        calling.on.add(stop);
        const tell = (told: Told) => line.readyState === 1 && line.send(JSON.stringify(told));
        begun = holdCall(options, from, {
          tell,
          sound: (bytes) =>
            line.readyState === 1 && line.send(new Uint8Array(bytes) as Uint8Array<ArrayBuffer>),
          close: () => line.close(1000),
        }).then((held) => {
          call = held;
          if (left) return held.end('ended');
        });
      },
      onMessage({ data }) {
        if (!call) return;
        if (data instanceof ArrayBuffer) return call.hear?.(new Uint8Array(data));
        const asked = Asks.safeParse(parsed(data));
        if (!asked.success) return;
        if ('say' in asked.data) call.say?.(asked.data.say);
        else if ('quiet' in asked.data) call.quiet?.();
        else void end('ended');
      },
      onClose() {
        calling.on.delete(stop);
        void end('ended');
      },
    }))(c as never, next);
  });

  // What is dictated comes while it is said; its words come back once it is over, with its sound when
  // it is to be kept: it leaves with a message then, or is dropped after a day.
  co.get('/dictate', may('work'), ours, (c, next) => {
    const space = c.get('company');
    const person = c.get('account').id;
    const called = c.get('account').locale === 'en' ? 'Voice message' : 'Message vocal';
    const pieces: Uint8Array[] = [];
    let size = 0;
    let done = false;
    return upgradeWebSocket(() => ({
      onMessage({ data }, line) {
        if (done) return;
        if (data instanceof ArrayBuffer && size < DICTATED * RATE) {
          pieces.push(new Uint8Array(data));
          size += data.byteLength;
          return;
        }
        if (data instanceof ArrayBuffer) return;
        done = true;
        const kept = !!(parsed(data) as { keep?: unknown } | null)?.keep;
        const answer = (told: { text: string; file?: StoredFile } | { over: string }) => {
          line.send(JSON.stringify(told));
          line.close(1000);
        };
        const seconds = size / RATE;
        void (async () => {
          if (seconds < HEARD) return answer({ text: '' });
          const used = await inSpace(db, space, (tx) => engine.work.voiceUsed(tx));
          if (used + seconds > daily) return answer({ over: 'voice_minutes' });
          const sound = Buffer.concat(pieces);
          const text = await voice.write(sound).catch((error: unknown) => {
            if (!kept) throw error;
            // What they said is not lost with its words.
            log('dictate', error);
            return null;
          });
          const file = await inSpace(
            db,
            space,
            async (tx) => {
              await engine.work.dictated(tx, person, seconds);
              if (!kept || text === '') return undefined;
              const actor = { kind: 'person', id: person } as const;
              return engine.files.add(tx, { name: `${called}.wav`, bytes: wav(sound), actor });
            },
            { viewer: person, reach: null },
          );
          answer({ text: text ?? '', ...(file && { file }) });
        })().catch((error: unknown) => {
          log('dictate', error);
          answer({ over: 'voice_lost' });
        });
      },
    }))(c as never, next);
  });

  /** A message read aloud, sent as it is said. Its sound is kept nowhere. */
  co.post('/cases/:id/messages/:message/sound', may('work'), async (c) => {
    const [space, person] = [c.get('company'), c.get('account').id];
    const message = read(z.uuid(), c.req.param('message'));
    const said = await inCompany(db)(c, async (tx) => {
      if ((await engine.work.voiceUsed(tx)) >= daily) throw new KeteError('voice_minutes', 409);
      return (await engine.work.threadOf(tx, id(c), message)).find((m) => m.id === message);
    });
    if (!said) throw new KeteError('not_found', 404);
    const words = aloud(
      said.text,
      language(c) === 'English' ? 'The rest is on the screen.' : 'La suite se lit à l’écran.',
    );
    if (!words) throw new KeteError('nothing_aloud', 409);
    const gone = new AbortController();
    const sound = voice.speak(words, gone.signal)[Symbol.asyncIterator]();
    // The first words say whether it speaks at all: until then, an error can still be told.
    const first = await sound.next().catch((error: Error) => {
      log('aloud', error);
      throw new KeteError(error.message === 'full' ? 'voice_full' : 'voice_silent', 503);
    });
    let size = 0;
    let counted = false;
    const count = () => {
      if (counted) return;
      counted = true;
      void inSpace(db, space, (tx) => engine.work.dictated(tx, person, size / READ)).catch(
        (error: unknown) => log('aloud', error),
      );
    };
    let next = Promise.resolve(first);
    const body = new ReadableStream<Uint8Array>({
      async pull(line) {
        try {
          const { done, value } = await next;
          if (done) {
            line.close();
            return count();
          }
          size += value.length;
          line.enqueue(new Uint8Array(value));
          next = sound.next();
          // Looked at in its turn.
          next.catch(() => {});
        } catch (error) {
          count();
          line.error(error);
        }
      },
      cancel() {
        gone.abort();
        count();
      },
    });
    return c.body(body, 200, { 'content-type': 'audio/pcm', 'cache-control': 'no-store' });
  });
}

const parsed = (data: unknown) => {
  try {
    return JSON.parse(String(data)) as unknown;
  } catch {
    return null;
  }
};
