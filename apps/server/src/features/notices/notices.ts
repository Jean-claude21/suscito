import { type Database, inSystem, KeteError } from '@kete/core';
import type { Push } from '@kete/push';
import type { Reach, Seal } from '@kete/tools';
import { Hours, isWithin, nextTime, read } from '@kete/work';
import { z } from 'zod';
import type { Hub } from '../../platform/hub.ts';
import type { Mailer } from '../../platform/mail.ts';
import { roomBody, type RoomKind, roomKind } from './rooms.ts';

const Way = z.enum(['device', 'mail', 'room']);
type Way = z.infer<typeof Way>;
/** For each kind of news, the ways it may take. */
export const Wishes = z.object({
  decision: z.array(Way),
  briefing: z.array(Way),
  message: z.array(Way),
});
export type Wishes = z.infer<typeof Wishes>;
/** A room is read by others: a talk goes there only if one asks for it. */
const USUAL: Wishes = {
  decision: ['device', 'mail', 'room'],
  briefing: ['device', 'mail', 'room'],
  message: ['device'],
};
const Settings = z.object({ wishes: Wishes, hours: Hours.nullable() });

export interface News {
  about: keyof Wishes;
  title: string;
  text: string;
  /** Inside the company. */
  path: string;
  /** The same news is never written twice. */
  key: string;
}
interface Row {
  wishes: Wishes | null;
  hours: Hours | null;
  room: string | null;
  kind: RoomKind | null;
  name: string;
  failed: Date | null;
}
interface Person extends Row {
  email: string;
  locale: string;
  zone: string;
}
interface Told extends News {
  space: string;
}

const WORDS = {
  fr: {
    many: (n: number) => `${n} nouvelles vous attendent`,
    read: 'Pour lire et répondre :',
    open: 'Ouvrir',
    first: ['C’est prêt', 'Suscito vous préviendra ici.'],
  },
  en: {
    many: (n: number) => `${n} things await you`,
    read: 'To read and answer:',
    open: 'Open',
    first: ['All set', 'Suscito will tell you here.'],
  },
} as const;
const wordsOf = (locale: string) => WORDS[locale === 'fr' ? 'fr' : 'en'];

export interface NoticesOptions {
  db: Database;
  hub: Hub;
  push: Push;
  mailer: Mailer;
  seal: Seal;
  reach: Reach;
  publicUrl: string;
  /** Whether it still awaits someone: what was settled meanwhile is no news. */
  awaits(space: string, path: string): Promise<boolean>;
  /** Something is held until then. */
  plan(at: Date): void;
  log(message: string, error?: unknown): void;
}

/** Tells people who are away what awaits them: where they chose, and when. */
export function createNotices(options: NoticesOptions) {
  const { db, hub, push, mailer, seal, reach, publicUrl, awaits, plan, log } = options;

  async function personOf(id: string): Promise<Person | undefined> {
    const { rows } = await inSystem(db, (tx) =>
      tx.query<Person>(
        `select a.email, a.locale, a.zone, w.wishes, w.hours, w.room, w.room_kind as kind,
           coalesce(w.room_name, '') as name, w.room_failed_at as failed
         from accounts a left join notice_wishes w on w.person = a.id where a.id::text = $1`,
        [id],
      ),
    );
    return rows[0];
  }
  const opening = ({ hours, zone }: Person) => {
    const now = new Date();
    if (!hours || isWithin(hours, zone, now)) return null;
    return nextTime({ on: 'time', every: 'week', hour: hours.from, days: hours.days, zone }, now);
  };

  /** Tells whether the room took it. */
  async function toRoom(
    id: string,
    { room, kind, locale, failed }: Person,
    news: Omit<News, 'about' | 'key'>,
  ) {
    if (!room || !kind) return false;
    let took = false;
    try {
      const answer = await reach(seal.open(room, `room:${id}`), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(
          roomBody(kind, {
            title: news.title,
            text: news.text,
            url: publicUrl + news.path,
            open: wordsOf(locale).open,
          }),
        ),
        signal: AbortSignal.timeout(15_000),
      });
      await answer.body?.cancel();
      took = answer.ok;
      if (!took) log(`room ${answer.status}`);
    } catch (error) {
      // Its address opens it: never in the logs.
      log(`room ${error instanceof KeteError ? error.code : 'unreached'}`);
    }
    if (took === !!failed)
      await inSystem(db, (tx) =>
        tx.query(
          'update notice_wishes set room_failed_at = case when $2 then null else now() end where person = $1',
          [id, took],
        ),
      );
    return took;
  }

  /** One notice for all of it, by each way chosen; an e-mail only when nothing else could tell. */
  async function deliver(id: string, person: Person, all: Told[]) {
    const words = wordsOf(person.locale);
    const wishes = person.wishes ?? USUAL;
    const by = (way: Way) => all.filter((n) => wishes[n.about].includes(way));
    const one = (list: Told[]) => {
      const [first] = list as [Told];
      if (list.length === 1)
        return { ...first, path: `/c/${first.space}/${first.path}`, subject: first.path };
      const same = list.every((n) => n.space === first.space);
      return {
        title: words.many(list.length),
        text: list
          .slice(0, 5)
          .map((n) => n.title)
          .join(' · '),
        path: same ? `/c/${first.space}/today` : '/',
        subject: 'held',
      };
    };
    const [device, room] = [by('device'), by('room')];
    const [seen, read] = await Promise.all([
      device.length
        ? push.send(
            id,
            (({ title, text, path, subject }) => ({ title, text, path, subject }))(one(device)),
          )
        : 0,
      room.length ? toRoom(id, person, one(room)) : false,
    ]);
    const told = new Set([...(seen ? device : []), ...(read ? room : [])]);
    const left = by('mail').filter((n) => n.about !== 'message' && !told.has(n));
    if (!left.length) return;
    await mailer.send({
      to: person.email,
      key:
        left.length === 1
          ? left[0]!.key
          : `held:${id}:${left.map((n) => n.key).join()}`.slice(0, 200),
      subject: one(left).title,
      text: [
        words.read,
        ...left.map(
          (n) => (left.length > 1 ? `${n.title}\n` : '') + `${publicUrl}/c/${n.space}/${n.path}`,
        ),
      ].join('\n\n'),
    });
  }

  /** For someone who does not have the application open. Out of their hours, it waits. */
  async function tell(space: string, id: string, news: News) {
    if (hub.present(`person:${id}`)) return;
    const person = await personOf(id);
    if (!person || !(person.wishes ?? USUAL)[news.about].length) return;
    const at = opening(person);
    if (!at) return deliver(id, person, [{ ...news, space }]);
    await inSystem(db, (tx) =>
      tx.query(
        `insert into notices_held (person, space_id, subject, notice, due_at) values ($1, $2, $3, $4, $5)
         on conflict (person, space_id, subject) do update set notice = excluded.notice, at = excluded.at`,
        [id, space, news.path, JSON.stringify(news), at],
      ),
    );
    plan(at);
  }

  /** What was held and whose hour came. Gives when to come back. */
  async function release(): Promise<Date | null> {
    const { rows: due } = await inSystem(db, (tx) =>
      tx.query<{ person: string }>(
        'select distinct person from notices_held where due_at <= now()',
      ),
    );
    for (const { person: id } of due) {
      try {
        const person = (await personOf(id))!;
        const later = opening(person);
        if (later) {
          await inSystem(db, (tx) =>
            tx.query('update notices_held set due_at = $2 where person = $1', [id, later]),
          );
          continue;
        }
        // Taken away first: said once, whatever happens next.
        const { rows } = await inSystem(db, (tx) =>
          tx.query<{ space: string; notice: News; at: Date }>(
            `with gone as (delete from notices_held where person = $1 returning *)
             select space_id as space, notice, at from gone order by at`,
            [id],
          ),
        );
        if (hub.present(`person:${id}`)) continue;
        const still: Told[] = [];
        for (const { space, notice } of rows)
          if (await awaits(space, notice.path)) still.push({ ...notice, space });
        if (still.length) await deliver(id, person, still);
      } catch (error) {
        log('held notices', error);
      }
    }
    const { rows } = await inSystem(db, (tx) =>
      tx.query<{ next: Date | null }>('select min(due_at) as next from notices_held'),
    );
    return rows[0]!.next;
  }

  return {
    tell,
    release,
    async settings(id: string) {
      const { wishes, hours, kind, name, failed } = (await personOf(id))!;
      return {
        wishes: wishes ?? USUAL,
        hours,
        room: kind && { kind, name, failed: !!failed },
      };
    },
    async set(id: string, given: unknown) {
      const { wishes, hours } = read(Settings, given);
      await inSystem(db, async (tx) => {
        await tx.query(
          `insert into notice_wishes (person, wishes, hours) values ($1, $2, $3)
           on conflict (person) do update set wishes = excluded.wishes, hours = excluded.hours`,
          [id, JSON.stringify(wishes), hours && JSON.stringify(hours)],
        );
        // Judged again by the new hours.
        await tx.query('update notices_held set due_at = now() where person = $1', [id]);
      });
      plan(new Date());
    },
    /** Kept once it took a first word: one knows at once that it works. */
    async openRoom(id: string, given: unknown) {
      const { url, name } = read(
        z.object({
          url: z.url({ protocol: /^https?$/ }).max(2000),
          name: z.string().trim().max(60).default(''),
        }),
        given,
      );
      const kind = roomKind(new URL(url));
      const person = (await personOf(id))!;
      const room = seal.close(url, `room:${id}`);
      const [title, text] = wordsOf(person.locale).first;
      if (
        !(await toRoom(
          id,
          { ...person, room, kind, failed: new Date() },
          { title, text, path: '/' },
        ))
      )
        throw new KeteError('room_refused', 422);
      await inSystem(db, (tx) =>
        tx.query(
          `insert into notice_wishes (person, room, room_kind, room_name) values ($1, $2, $3, $4)
           on conflict (person) do update set room = excluded.room, room_kind = excluded.room_kind,
             room_name = excluded.room_name, room_failed_at = null`,
          [id, room, kind, name],
        ),
      );
    },
    closeRoom: (id: string) =>
      inSystem(db, async (tx) => {
        await tx.query(
          `update notice_wishes set room = null, room_kind = null, room_name = '', room_failed_at = null
           where person = $1`,
          [id],
        );
      }),
  };
}
export type Notices = ReturnType<typeof createNotices>;
