// What one said is theirs: corrected, or taken back. And an agent at work is made to stop.
import { type Actor, KeteError, type Scoped } from '@kete/core';
import type { Matters } from './matters.ts';
import { json, type Kit, type Message, MESSAGE, type Run, RUN } from './model.ts';
import { namedIn } from './talks.ts';
import { followThread } from './threads.ts';
import { callsAll, type Waking } from './waking.ts';
import type { Words } from './words.ts';

interface At {
  case: string;
  message: string;
  by: Actor;
}

export function createMending({
  signal,
  lockCase,
  moved,
  wake,
  present,
  gather,
}: Kit & Matters & Waking & Words) {
  /** Their own message, held until the transaction ends. */
  async function own(tx: Scoped, { case: talk, message, by }: At): Promise<Message> {
    const { rows } = await tx.query<Message>(
      `select ${MESSAGE} from messages where id = $1 and case_id = $2 and gone_at is null
         and exists (select 1 from cases c where c.id = case_id and c.kind = 'talk')`,
      [message, talk],
    );
    if (!rows[0]) throw new KeteError('not_found', 404);
    if (by.kind !== 'person' || rows[0].actor.kind !== by.kind || rows[0].actor.id !== by.id)
      throw new KeteError('not_allowed', 403);
    return rows[0];
  }
  /**
   * Says it better. Whoever is named now and was not before is called; nobody is called twice for the
   * same words. `bare`: something else than words is in it.
   */
  async function edit(tx: Scoped, at: At, given: string, bare = false): Promise<void> {
    const talk = await lockCase(tx, at.case);
    const said = await own(tx, at);
    if (said.vote) throw new KeteError('bad_request');
    if (talk.channel && talk.state === 'closed') throw new KeteError('talk_closed', 409);
    const text = given.trim().slice(0, 40_000);
    if (!text && !bare && !said.piece && !said.records.length && !said.pointed)
      throw new KeteError('empty_message');
    if (text === said.text) return;
    await tx.query('update messages set text = $2, edited_at = now() where id = $1', [
      said.id,
      text,
    ]);
    // Alone with an agent, it is for it already.
    if (!talk.agent) {
      if (talk.record) talk.members = await gather(tx, talk, { actor: at.by, text });
      const here = await present(tx, talk.members);
      const named = (words: string) =>
        callsAll(words) ? here.filter(isAgent) : namedIn(words, here);
      const before = new Set(named(said.text).map((w) => w.id));
      const come = named(text).filter((w) => !before.has(w.id) && w.id !== at.by.id);
      if (talk.channel !== 'news')
        for (const { id } of come.filter(isAgent)) await wake(tx, talk, said, id, { must: true });
      const people = come.filter((w) => w.kind === 'person').map((w) => w.id);
      if (people.length) {
        if (said.thread) await followThread(tx, said.thread, people);
        const { thread } = said;
        await signal(tx, { kind: 'said', case: talk.id, thread, by: at.by, text, to: people });
      }
    }
    await moved(tx, talk.id);
  }
  /** Takes it back: nothing it held is kept, and what it was waking does not wake. */
  async function remove(tx: Scoped, at: At): Promise<void> {
    await lockCase(tx, at.case);
    const said = await own(tx, at);
    await tx.query('delete from marks where message_id = $1', [said.id]);
    await tx.query(
      `update messages set text = '', piece = null, vote = null, pinned = null, records = '{}', spoken = null,
         pointed = null, route = null, gone_at = now() where id = $1`,
      [said.id],
    );
    // Something said since by a person still waits for that agent.
    await tx.query(
      `update runs set state = 'dropped', ended_at = now() where case_id = $1 and state = 'ready'
         and starts_with(key, $2) and not exists (select 1 from messages m where m.case_id = $1
           and m.gone_at is null and m.position > $3 and m.thread is not distinct from $4
           and m.actor ->> 'kind' = 'person')`,
      [at.case, `talk|${said.id}|`, said.position, said.thread],
    );
    await moved(tx, at.case);
  }
  /** Stops an agent in a talk, at work or about to be. What is over is over: nothing happens then. */
  async function stop(tx: Scoped, at: { case: string; run: string; by: Actor }): Promise<void> {
    const talk = await lockCase(tx, at.case);
    const { rows } = await tx.query<Run>(
      `update runs set state = 'dropped', ended_at = now(), token_hash = null, lease_until = null,
         stopped = $3
       where id = $1 and case_id = $2 and state in ('ready', 'running') and not call
         and attribution_id is null returning ${RUN}`,
      [at.run, talk.id, json({ by: at.by, at: new Date().toISOString() })],
    );
    if (!rows[0]) return;
    await signal(tx, { kind: 'run.stopped', run: at.run, owner: rows[0].owner! });
    await moved(tx, talk.id);
  }
  return { edit, remove, stop };
}
const isAgent = (w: { kind: string }) => w.kind === 'agent';
