// Between two briefings: when something moved, the agent looks once, and speaks only if it matters.
import type { Actor, Scoped } from '@kete/core';
import type { Holders } from './holders.ts';
import type { Matters } from './matters.ts';
import type { Kit } from './model.ts';

/** Beyond, in a day, everything waits for the briefing. */
const ALERTS = 3;
const HOUR = 3_600_000;

export function createWatches({ signal, agent, moved }: Kit & Holders & Matters) {
  /**
   * Something moved in what the whole space sees. Those who asked for it have an agent look at the next
   * hour, once however much moves until then. In the name of no one: a briefing is seen by its person.
   */
  async function watchFor(tx: Scoped, by: Actor): Promise<void> {
    const at = new Date((Math.floor(Date.now() / HOUR) + 1) * HOUR);
    const { rowCount } = await tx.query(
      `update briefings set watch_at = $1
       where watch_at is null and at > $1 and (definition ->> 'between')::boolean
         and agent_id::text <> $2 and person <> $2`,
      [at, by.id],
    );
    if (rowCount) await signal(tx, { kind: 'due', at });
  }

  /** The hour came: the agent is called, unless it said enough today or the briefing is about to come. */
  async function ringWatch(tx: Scoped, id: string): Promise<void> {
    const { rows } = await tx.query<{ agent: string; person: string; talk: string; since: Date }>(
      `update briefings b set watch_at = null where id = $1 and watch_at <= now()
       returning agent_id as agent, person, case_id as talk, greatest(since, watched_at) as since`,
      [id],
    );
    const due = rows[0];
    if (!due) return;
    const { owner, gone } = await agent(tx, due.agent);
    if (gone) return;
    const { rows: told } = await tx.query<{ enough: boolean }>(
      `select exists (select 1 from runs where briefing_id = $1 and state in ('ready', 'running'))
         or (select count(distinct r.id) from runs r join messages m on m.run_id = r.id
             where r.briefing_id = $1 and r.watching and m.at > now() - interval '1 day') >= $2 as enough`,
      [id, ALERTS],
    );
    if (told[0]!.enough) return;
    await tx.query(
      `insert into runs (space_id, case_id, agent_id, owner, state, briefing_id, since, watching, asker, key)
       values (kete_space(), $1, $2, $3, 'ready', $4, $5, true, $6, 'watch|' || gen_random_uuid())`,
      [due.talk, due.agent, owner, id, due.since, due.person],
    );
    await moved(tx, due.talk);
  }
  return { watchFor, ringWatch };
}
export type Watches = ReturnType<typeof createWatches>;

/** Not useful twice in a row: it stops by itself, until the person asks for it again. */
export async function hush(tx: Scoped, talk: string): Promise<void> {
  await tx.query(
    `update briefings b set definition = definition || '{"between": false}', watch_at = null,
       hushed_at = now()
     where case_id = $1 and (definition ->> 'between')::boolean and (
       select count(*) = 2 and bool_and(useful is false) from (
         select (select bool_and(m.useful) from messages m where m.run_id = r.id and m.useful is not null)
           as useful
         from runs r where r.briefing_id = b.id and r.watching
           and exists (select 1 from messages m where m.run_id = r.id)
         order by r.position desc limit 2) two)`,
    [talk],
  );
}
