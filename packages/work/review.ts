// How the work of agents went: each pass leaves a line, and lines are read over a period.
import type { Scoped } from '@kete/core';
import { z } from 'zod';
import type { Run } from './model.ts';
import { read } from './read.ts';

/** What a pass consumed, as the program that thought counts it. Never worked out here. */
export const Used = z.object({
  total: z.number().int().nonnegative(),
  input: z.number().int().nonnegative().optional(),
  output: z.number().int().nonnegative().optional(),
  /** The part of the input that was read again. */
  cached: z.number().int().nonnegative().optional(),
});
export type Used = z.infer<typeof Used>;

export interface PassKept {
  how: 'done' | 'limit' | 'failed';
  problem?: string | undefined;
  program?: string | undefined;
  used?: Used | undefined;
}

/** Keeps a pass that ends. Told twice, it is one. */
export async function keepPass(tx: Scoped, run: Run, pass: PassKept): Promise<void> {
  if (!run.agent || !run.started) return;
  await tx.query(
    `insert into passes (space_id, run_id, agent_id, attribution_id, program, how, problem,
       started_at, used)
     select kete_space(), id, agent_id, attribution_id, $2, $3, $4, started_at, $5
     from runs where id = $1
     on conflict do nothing`,
    [
      run.id,
      pass.program?.slice(0, 60) ?? null,
      pass.how,
      pass.how === 'failed' ? (pass.problem ?? null) : null,
      pass.used ? JSON.stringify(pass.used) : null,
    ],
  );
}

const Period = z.object({
  agent: z.uuid().optional(),
  days: z.coerce.number().int().min(1).max(365).default(30),
  zone: z
    .string()
    .max(60)
    .refine((zone) => {
      try {
        return !!new Intl.DateTimeFormat('en', { timeZone: zone });
      } catch {
        return false;
      }
    })
    .default('UTC'),
});
export type Period = z.input<typeof Period>;

export interface Figures {
  passes: number;
  failed: number;
  /** Seconds, half of the passes being shorter. Null without one that ended well. */
  median: number | null;
  tokens: number;
  /** The passes whose program said what it consumed. */
  counted: number;
}
export interface Review extends Figures {
  agent: string;
  /** What became of what it proposed to people. */
  accepted: number;
  refused: number;
  days: { day: string; done: number; failed: number }[];
  /** What it was doing. Null: talking. */
  parts: (Figures & { attribution: string | null })[];
  /** The last ones that failed. The case is there only for who may see it. */
  failures: { at: Date; problem: string | null; case: string | null; title: string | null }[];
}

const FIGURES = `count(*) filter (where how <> 'limit')::int as passes,
  count(*) filter (where how = 'failed')::int as failed,
  round(percentile_cont(0.5) within group (order by extract(epoch from ended_at - started_at))
    filter (where how = 'done'))::int as median,
  coalesce(sum((used ->> 'total')::bigint), 0)::float8 as tokens,
  count(used)::int as counted`;

/**
 * How each agent did over the last days, as they are where the reader is. Agents that did nothing are
 * absent. What was asked in a talk the reader is not in is not counted among what people decided.
 * Asked for one, it comes with its days, its attributions and its failures.
 */
export async function review(tx: Scoped, asked: Period): Promise<Review[]> {
  const { agent, days, zone } = read(Period, asked);
  // From the first instant of the first day, there.
  const since = `(date_trunc('day', now() at time zone $1) - make_interval(days => $2 - 1)) at time zone $1`;
  const given = [zone, days, agent ?? null];
  const mine = `from passes where ended_at >= ${since} and ($3::uuid is null or agent_id = $3)`;
  const all = await tx.query<Figures & { agent: string }>(
    `select agent_id as agent, ${FIGURES} ${mine} group by agent_id`,
    given,
  );
  const said = await tx.query<{ agent: string; accepted: number; refused: number }>(
    `select r.agent_id as agent,
       count(*) filter (where q.answer ->> 'do' = 'accept')::int as accepted,
       count(*) filter (where q.answer ->> 'do' = 'refuse')::int as refused
     from requests q join runs r on r.id = q.run_id
     where q.state = 'answered' and q.kind in ('action', 'result', 'change')
       and q.answered_at >= ${since} and ($3::uuid is null or r.agent_id = $3)
     group by r.agent_id`,
    given,
  );
  const decided = new Map(said.rows.map((r) => [r.agent, r]));
  const reviews = all.rows.map((r) => ({
    ...r,
    accepted: decided.get(r.agent)?.accepted ?? 0,
    refused: decided.get(r.agent)?.refused ?? 0,
    days: [] as Review['days'],
    parts: [] as Review['parts'],
    failures: [] as Review['failures'],
  }));
  const one = agent && reviews[0];
  if (!one) return reviews;
  one.days = (
    await tx.query<Review['days'][number]>(
      `select to_char(d, 'YYYY-MM-DD') as day, coalesce(done, 0) as done, coalesce(failed, 0) as failed
       from generate_series(date_trunc('day', now() at time zone $1) - make_interval(days => $2 - 1),
         date_trunc('day', now() at time zone $1), interval '1 day') d
       left join (select date_trunc('day', ended_at at time zone $1) as day,
           count(*) filter (where how = 'done')::int as done,
           count(*) filter (where how = 'failed')::int as failed
         ${mine} group by 1) p on p.day = d order by d`,
      given,
    )
  ).rows;
  one.parts = (
    await tx.query<Review['parts'][number]>(
      `select attribution_id as attribution, ${FIGURES} ${mine}
       group by attribution_id order by passes desc, attribution_id`,
      given,
    )
  ).rows;
  one.failures = (
    await tx.query<Review['failures'][number]>(
      `select p.ended_at as at, p.problem, c.id as case, c.title
       from (select * ${mine} and how = 'failed') p
       left join runs r on r.id = p.run_id left join cases c on c.id = r.case_id
       order by p.ended_at desc limit 5`,
      given,
    )
  ).rows;
  return reviews;
}
