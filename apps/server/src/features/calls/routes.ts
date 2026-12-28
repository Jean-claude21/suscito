import { inSpace, KeteError } from '@kete/core';
import { upgradeWebSocket } from '@hono/node-server';
import type { MiddlewareHandler } from 'hono';
import { z } from 'zod';
import {
  access,
  type App,
  type Asked,
  type Env,
  id,
  may,
  type Services,
} from '../../platform/http.ts';
import type { Voice } from '../../platform/voice.ts';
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
/** Under it, nothing was said. */
const HEARD = 0.4;

export function callRoutes(
  co: App,
  services: Services & { voice?: Voice; voiceSeconds: number; calling: Calling },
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

  // What is dictated comes while it is said; its words come back once it is over.
  co.get('/dictate', may('work'), ours, (c, next) => {
    const space = c.get('company');
    const person = c.get('account').id;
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
        const answer = (told: { text: string } | { over: string }) => {
          line.send(JSON.stringify(told));
          line.close(1000);
        };
        const seconds = size / RATE;
        void (async () => {
          if (seconds < HEARD) return answer({ text: '' });
          const used = await inSpace(db, space, (tx) => engine.work.voiceUsed(tx));
          if (used + seconds > daily) return answer({ over: 'voice_minutes' });
          const text = await voice.write(Buffer.concat(pieces));
          await inSpace(db, space, (tx) => engine.work.dictated(tx, person, seconds));
          answer({ text });
        })().catch((error: unknown) => {
          log('dictate', error);
          answer({ over: 'voice_lost' });
        });
      },
    }))(c as never, next);
  });
}

const parsed = (data: unknown) => {
  try {
    return JSON.parse(String(data)) as unknown;
  } catch {
    return null;
  }
};
