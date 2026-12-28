// What is put on a message: signs, a pin, and the opinions of a vote.
import { type Actor, KeteError, type Scoped } from '@kete/core';
import { z } from 'zod';
import { json, type Kit, type Message, MESSAGE } from './model.ts';
import type { Matters } from './matters.ts';
import { read } from './read.ts';
import type { Waking } from './waking.ts';

export const SIGNS = ['👍', '✅', '👀', '❤️', '🎉', '🙏'] as const;
export interface Mark {
  kind: 'agent' | 'person';
  id: string;
  /** An opinion in a vote: `value` is the key of what was chosen. Otherwise a sign. */
  voted: boolean;
  value: string;
}
export interface Vote {
  options: { id: string; label: string }[];
  /** Nothing changes any more. */
  decided: { option: string; by: Actor; at: string } | null;
}
const Label = z.string().trim().min(1).max(80);
/** The question is the message itself. */
export const VoteInput = z.object({
  question: z.string().trim().min(1).max(300),
  options: z
    .array(Label)
    .min(2)
    .max(6)
    .refine((all) => new Set(all.map((o) => o.toLowerCase())).size === all.length),
});
export type VoteInput = z.infer<typeof VoteInput>;
export const newVote = ({ options }: VoteInput): Vote => ({
  options: options.map((label, i) => ({ id: String(i + 1), label })),
  decided: null,
});

/** Which message, and who does it. */
interface At {
  case: string;
  message: string;
  by: Actor;
}

export function createMarks({ signal, lockCase, moved, wake }: Kit & Matters & Waking) {
  /** Held until the transaction ends: two gestures at once on one message come one after the other. */
  async function held(tx: Scoped, { case: talk, message }: At): Promise<Message> {
    await tx.query('select 1 from messages where id = $1 for update', [message]);
    const { rows } = await tx.query<Message>(
      `select ${MESSAGE} from messages where id = $1 and case_id = $2
         and exists (select 1 from cases c where c.id = case_id and c.kind = 'talk')`,
      [message, talk],
    );
    if (!rows[0]) throw new KeteError('not_found', 404);
    return rows[0];
  }
  const shown = (tx: Scoped, at: At) => signal(tx, { kind: 'case.moved', case: at.case });
  async function put(tx: Scoped, { message, by }: At, value: string, voted: boolean) {
    await tx.query(
      `insert into marks (message_id, space_id, kind, id, value, voted)
       values ($1, kete_space(), $2, $3, $4, $5) on conflict do nothing`,
      [message, by.kind, by.id, value, voted],
    );
  }

  async function react(tx: Scoped, at: At, sign: string, on: boolean): Promise<void> {
    const value = read(z.enum(SIGNS), sign);
    await held(tx, at);
    if (on) await put(tx, at, value, false);
    else
      await tx.query(
        'delete from marks where message_id = $1 and id = $2 and value = $3 and not voted',
        [at.message, at.by.id, value],
      );
    await shown(tx, at);
  }
  async function pin(tx: Scoped, at: At, on: boolean): Promise<void> {
    await held(tx, at);
    await tx.query('update messages set pinned = $2 where id = $1', [
      at.message,
      on ? json({ by: at.by, at: new Date().toISOString() }) : null,
    ]);
    await shown(tx, at);
  }
  async function openVote(tx: Scoped, at: At, option: string | null): Promise<Message> {
    const said = await held(tx, at);
    if (!said.vote) throw new KeteError('not_found', 404);
    if (said.vote.decided) throw new KeteError('vote_over', 409);
    if (option !== null && !said.vote.options.some((o) => o.id === option))
      throw new KeteError('bad_request');
    return said;
  }
  /** One opinion each, that may change until it is decided. `null`: none after all. */
  async function cast(tx: Scoped, at: At, option: string | null): Promise<void> {
    await openVote(tx, at, option);
    await tx.query('delete from marks where message_id = $1 and id = $2 and voted', [
      at.message,
      at.by.id,
    ]);
    if (option !== null) await put(tx, at, option, true);
    await shown(tx, at);
  }
  /** People decide; the agent that asked goes on with the answer. */
  async function decide(tx: Scoped, at: At, option: string, manages: boolean): Promise<void> {
    const talk = await lockCase(tx, at.case);
    const { vote, actor, thread } = await openVote(tx, at, option);
    if (at.by.kind !== 'person' || (actor.kind === 'person' && actor.id !== at.by.id && !manages))
      throw new KeteError('not_allowed', 403);
    const decided = { option, by: at.by, at: new Date().toISOString() };
    await tx.query('update messages set vote = $2 where id = $1', [
      at.message,
      json({ options: vote!.options, decided } satisfies Vote),
    ]);
    if (actor.kind === 'agent')
      await wake(tx, talk, { id: `${at.message}|decided`, actor: at.by, thread }, actor.id, {
        must: true,
        because: { kind: 'vote' },
      });
    await moved(tx, talk.id);
  }
  return { react, pin, cast, decide };
}
