// What answers one message, read together beside the talk.
import { type Actor, KeteError, type Scoped } from '@kete/core';
import { type Case, type Message, MESSAGE } from './model.ts';

/** The message a thread hangs from. There is one level: what is in a thread has none of its own. */
export async function rootOf(
  tx: Scoped,
  talk: string,
  id: string,
): Promise<Pick<Message, 'id' | 'actor'>> {
  const { rows } = await tx.query<Pick<Message, 'id' | 'actor' | 'thread'>>(
    'select id, actor, thread from messages where id = $1 and case_id = $2',
    [id, talk],
  );
  if (!rows[0]) throw new KeteError('not_found', 404);
  if (rows[0].thread) throw new KeteError('thread_in_thread', 409);
  return rows[0];
}
/** The message and what answers it, in order. */
export async function threadOf(tx: Scoped, talk: string, id: string): Promise<Message[]> {
  await rootOf(tx, talk, id);
  const { rows } = await tx.query<Message>(
    `select ${MESSAGE} from messages where id = $1 or (thread = $1 and gone_at is null) order by position desc limit 500`,
    [id],
  );
  return rows.reverse();
}
/** These people are told of what comes in it from now on. */
export async function followThread(tx: Scoped, thread: string, who: string[]): Promise<void> {
  await tx.query(
    `insert into followed (thread, space_id, who) select $1, kete_space(), unnest($2::text[])
     on conflict do nothing`,
    [thread, who],
  );
}
/** Those of the people here who follow it. */
export async function followersOf(
  tx: Scoped,
  thread: string,
  { members }: Case,
): Promise<string[]> {
  const { rows } = await tx.query<{ who: string }>('select who from followed where thread = $1', [
    thread,
  ]);
  return rows.flatMap(({ who }) => (members.some((m) => m.id === who) ? [who] : []));
}
/** Someone read it to the end. Tells whether that was new. */
export async function threadSeen(
  tx: Scoped,
  thread: string,
  who: string,
  to?: number,
): Promise<boolean> {
  const { rowCount } = await tx.query(
    `update followed f set seen = m.last
     from (select max(position) as last from messages
       where thread = $1 and ($3::bigint is null or position <= $3)) m
     where f.thread = $1 and f.who = $2 and m.last > f.seen`,
    [thread, who, to ?? null],
  );
  return !!rowCount;
}
/** The agent that spoke last in it: what follows is for it. */
export async function lastAgentIn(
  tx: Scoped,
  thread: string,
  before: number,
): Promise<string | undefined> {
  const { rows } = await tx.query<{ actor: Actor }>(
    `select actor from messages where (id = $1 or thread = $1) and position < $2
       and actor ->> 'kind' = 'agent' order by position desc limit 1`,
    [thread, before],
  );
  return rows[0]?.actor.id;
}
