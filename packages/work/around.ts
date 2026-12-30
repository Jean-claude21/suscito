// What goes on about a record: what is asked, what is in hand, and what is to come.
import type { Scoped } from '@kete/core';
import type { RunState } from './model.ts';

export interface Next {
  case: string;
  run: string;
  attribution: string;
  name: string;
  state: Extract<RunState, 'waiting' | 'ready' | 'running' | 'asked' | 'failed'>;
  /** The moment it waits for. */
  at: Date | null;
  agent: string | null;
  /** What is put to a person about it. */
  request: string | null;
  person: string | null;
}

/** The steps still open of every matter that began with this record, or that made it. */
export async function around(tx: Scoped, record: string): Promise<Next[]> {
  const { rows } = await tx.query<Next>(
    `select r.case_id as "case", r.id as run, r.attribution_id as attribution,
       v.definition ->> 'name' as name, r.state, r.not_before as at, r.agent_id as agent,
       q.id as request, q.person
     from runs r
     join cases c on c.id = r.case_id and c.kind = 'case' and c.state = 'open' and not c.private
     join attribution_versions v
       on v.attribution_id = r.attribution_id and v.version = r.attribution_version
     left join lateral (select q.id, q.person from requests q
       where q.run_id = r.id and q.state = 'open' order by q.position desc limit 1) q on true
     where exists (select 1 from facts f where f.case_id = c.id and f.values ->> 'record' = $1)
       and (r.state in ('waiting', 'ready', 'running') or q.id is not null)
     order by r.state = 'waiting', r.not_before nulls first, r.position limit 30`,
    [record],
  );
  return rows;
}
