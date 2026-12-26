import { type Database, inSystem, KeteError } from '@kete/core';
import webpush from 'web-push';
import { z } from 'zod';
import type { PushKeys } from './keys.ts';

/** As a browser gives it. */
export const Subscription = z.object({
  endpoint: z.url({ protocol: /^https?$/ }).max(2000),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});
export type Subscription = z.output<typeof Subscription>;
export interface Device {
  id: string;
  name: string;
  /** Tells a browser which one it is itself. */
  endpoint: string;
  at: Date;
  reached: Date | null;
}
export interface Notice {
  title: string;
  text: string;
  /** Where a press leads, in the application. */
  path: string;
  /** Two of the same subject: the later one takes the place of the former. */
  subject: string;
}
const DEVICE = 'id, name, endpoint, at, reached_at as reached';
/** A person has a few devices. Beyond, the oldest are forgotten. */
const MOST = 10;
/** A day later, it is no news. */
const KEPT = 86_400;

export interface PushOptions {
  db: Database;
  keys: PushKeys;
  /** Where whoever carries the notices may write to us: an address or a page. */
  contact: string;
  reach: (url: string, init: RequestInit) => Promise<Response>;
  /** Whether an address may be reached at all. Throws when not. */
  check(url: URL): void;
  log(message: string, error?: unknown): void;
}

export function createPush({ db, keys, contact, reach, check, log }: PushOptions) {
  async function devices(person: string): Promise<Device[]> {
    const { rows } = await inSystem(db, (tx) =>
      tx.query<Device>(`select ${DEVICE} from push_devices where person = $1 order by at, id`, [
        person,
      ]),
    );
    return rows;
  }
  /** This device tells this person from now on, and nobody else who used it before. */
  async function add(person: string, given: unknown, name = ''): Promise<Device> {
    const read = Subscription.safeParse(given);
    if (!read.success) throw new KeteError('bad_device');
    const { endpoint, keys: sealing } = read.data;
    check(new URL(endpoint));
    return inSystem(db, async (tx) => {
      const { rows } = await tx.query<Device>(
        `insert into push_devices (person, endpoint, keys, name) values ($1, $2, $3, $4)
         on conflict (endpoint) do update set person = excluded.person, keys = excluded.keys,
           name = excluded.name
         returning ${DEVICE}`,
        [person, endpoint, JSON.stringify(sealing), name.trim().slice(0, 80)],
      );
      await tx.query(
        `delete from push_devices where person = $1 and id not in (
           select id from push_devices where person = $1 order by at desc, id limit $2)`,
        [person, MOST],
      );
      return rows[0]!;
    });
  }
  /** By its id or by its address. */
  async function remove(person: string, which: string): Promise<void> {
    await inSystem(db, (tx) =>
      tx.query('delete from push_devices where person = $1 and (id::text = $2 or endpoint = $2)', [
        person,
        which,
      ]),
    );
  }

  /** To every device of the person, or to one. Tells how many took it. Never fails. */
  async function send(person: string, notice: Notice, only?: string): Promise<number> {
    const { rows } = await inSystem(db, (tx) =>
      tx.query<{ id: string; endpoint: string; keys: Subscription['keys'] }>(
        `select id, endpoint, keys from push_devices
         where person = $1 and ($2::text is null or id::text = $2)`,
        [person, only ?? null],
      ),
    );
    const went = await Promise.all(
      rows.map(async (device) => {
        try {
          const request = webpush.generateRequestDetails(device, JSON.stringify(notice), {
            vapidDetails: { subject: contact, publicKey: keys.open, privateKey: keys.secret },
            TTL: KEPT,
            urgency: 'high',
            topic: topicOf(notice.subject),
          });
          const answer = await reach(request.endpoint, {
            method: 'POST',
            headers: Object.fromEntries(
              Object.entries(request.headers).filter(([name]) => name !== 'Content-Length'),
            ),
            body: request.body as Buffer<ArrayBuffer>,
            signal: AbortSignal.timeout(15_000),
          });
          await answer.body?.cancel();
          const gone = [404, 410].includes(answer.status);
          if (gone || answer.ok)
            await inSystem(db, (tx) =>
              tx.query(
                gone
                  ? 'delete from push_devices where id = $1'
                  : 'update push_devices set reached_at = now() where id = $1',
                [device.id],
              ),
            );
          else log(`notice ${answer.status}`);
          return answer.ok;
        } catch (error) {
          log('notice', error);
          return false;
        }
      }),
    );
    return went.filter(Boolean).length;
  }
  return { key: keys.open, devices, add, remove, send };
}
export type Push = ReturnType<typeof createPush>;

/** What carries the notices keeps one by topic: 32 letters at most. */
const topicOf = (subject: string) => subject.replace(/[^A-Za-z0-9_-]/g, '').slice(-32) || 'notice';
