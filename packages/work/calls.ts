// A pass an agent spends speaking with a person: begun by them, heard, ended, and counted.
import { calledBy } from './read.ts';
import { type Actor, KeteError, type Scoped } from '@kete/core';
import type { Holders } from './holders.ts';
import type { Matters } from './matters.ts';
import {
  json,
  type Kit,
  MESSAGE,
  type Message,
  type Run,
  RUN,
  type Summary,
  LEASE_MINUTES,
} from './model.ts';
import { keepPass } from './review.ts';
import { markSeen } from './talks.ts';

/** Beyond, what is said goes on in another message. */
const BREATH = 2000;

export function createCalls({ agent, lockCase, moved, signal }: Kit & Holders & Matters) {
  /** The person calls the agent they are alone with. One thing at a time: it is not already at work here. */
  async function startCall(tx: Scoped, talk: string, person: string): Promise<Run> {
    const held = await lockCase(tx, talk);
    if (held.kind !== 'talk' || !held.members.some((m) => m.id === person))
      throw new KeteError('case_unknown', 404);
    if (!held.agent) throw new KeteError('no_call_here', 409);
    const called = await agent(tx, held.agent);
    if (called.gone) throw new KeteError('agent_unknown', 404);
    const full = await tx.query<{ capped: boolean }>(
      'select kete_capped(kete_space(), $1) as capped',
      [called.id],
    );
    if (full.rows[0]!.capped) throw new KeteError('capped', 409);
    const now = await tx.query<Run>(
      `select ${RUN} from runs where case_id = $1 and state = 'running'`,
      [talk],
    );
    // Their page was lost and they call again.
    if (now.rows[0]?.call) await endCall(tx, now.rows[0].id, { problem: 'lost' });
    else if (now.rows[0]) throw new KeteError('busy', 409);
    const { rows } = await tx.query<Run>(
      `insert into runs (space_id, case_id, agent_id, owner, state, call, attempts, started_at,
         lease_until, asker, key)
       values (kete_space(), $1, $2, $3, 'running', true, 1, now(), now() + make_interval(mins => $4),
         $5, 'call|' || gen_random_uuid()) returning ${RUN}`,
      [talk, called.id, called.owner, LEASE_MINUTES, person],
    );
    await tx.query(
      'insert into voice_uses (space_id, person, run_id) values (kete_space(), $1, $2)',
      [person, rows[0]!.id],
    );
    await moved(tx, talk);
    return rows[0]!;
  }
  /** What was said aloud, by one or the other: kept as any word of the talk. It calls no one. */
  async function heard(
    tx: Scoped,
    id: string,
    actor: Actor,
    text: string,
  ): Promise<Message | null> {
    const words = text.replace(/\s+/g, ' ').trim().slice(0, 40_000);
    if (!words) return null;
    const { rows } = await tx.query<Message>(
      `select ${MESSAGE} from messages where case_id = (select case_id from runs where id = $1 and call
         and state = 'running') order by position desc limit 1`,
      [id],
    );
    const last = rows[0];
    // A breath between two sentences does not make two messages.
    const goesOn =
      last?.run === id && last.actor.id === actor.id && !last.piece && last.text.length < BREATH;
    const said = goesOn
      ? await tx.query<Message>(
          `update messages set text = text || ' ' || $2 where id = $1 returning ${MESSAGE}`,
          [last.id, words],
        )
      : await tx.query<Message>(
          `insert into messages (space_id, case_id, actor, text, run_id)
           select kete_space(), case_id, $2, $3, id from runs
           where id = $1 and call and state = 'running' returning ${MESSAGE}`,
          [id, json(actor), words],
        );
    const kept = said.rows[0];
    if (!kept) throw new KeteError('run_over', 410);
    // It began without a word: their first ones name it.
    if (actor.kind === 'person')
      await tx.query(`update cases set title = $2 where id = $1 and title = ''`, [
        kept.case,
        calledBy(words),
      ]);
    await markSeen(tx, kept.case, actor.id);
    await signal(tx, { kind: 'case.moved', case: kept.case });
    return kept;
  }
  /** It is over, whatever the reason. Never begun again by itself: what was said is said. */
  async function endCall(
    tx: Scoped,
    id: string,
    { problem, program }: { problem?: string; program?: string } = {},
  ): Promise<void> {
    const { rows } = await tx.query<Run>(
      `update runs set state = 'done', ended_at = now(), lease_until = null, problem = $2
       where id = $1 and call and state = 'running' returning ${RUN}`,
      [id, problem ?? null],
    );
    if (!rows[0]) return;
    await tx.query(
      `update voice_uses u set seconds = ceil(extract(epoch from r.ended_at - r.started_at))
       from runs r where r.id = $1 and u.run_id = r.id`,
      [id],
    );
    await keepPass(tx, rows[0], { how: problem ? 'failed' : 'done', problem, program });
    await moved(tx, rows[0].case);
  }
  /** Still on: a machine would say so by working. */
  const holdCall = async (tx: Scoped, id: string): Promise<boolean> =>
    !!(
      await tx.query(
        `update runs set lease_until = now() + make_interval(mins => $2)
         where id = $1 and call and state = 'running'`,
        [id, LEASE_MINUTES],
      )
    ).rowCount;
  /** Seconds of voice the space used in the last day. */
  const voiceUsed = async (tx: Scoped): Promise<number> =>
    (
      await tx.query<{ n: number }>(
        `select coalesce(sum(seconds), 0)::int as n from voice_uses
         where at > now() - interval '1 day'`,
      )
    ).rows[0]!.n;
  const dictated = (tx: Scoped, person: string, seconds: number) =>
    tx.query('insert into voice_uses (space_id, person, seconds) values (kete_space(), $1, $2)', [
      person,
      Math.ceil(seconds),
    ]);
  /** What it came to, once it is over: said below it. */
  async function sumUp(tx: Scoped, id: string, summary: Summary): Promise<void> {
    const { rows } = await tx.query<{ case: string }>(
      `update runs set summary = $2 where id = $1 and call and state = 'done' returning case_id as "case"`,
      [id, json(summary)],
    );
    if (rows[0]) await signal(tx, { kind: 'case.moved', case: rows[0].case });
  }
  return { sumUp, startCall, heard, endCall, holdCall, voiceUsed, dictated };
}
export type Calls = ReturnType<typeof createCalls>;
