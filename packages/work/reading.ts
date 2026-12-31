// Reading what happened: it changes nothing.
import { isDeepStrictEqual } from 'node:util';
import { KeteError, type Scoped } from '@kete/core';
import { standing } from './domain.ts';
import { triedIn } from './tried.ts';
import { pairOf } from './talks.ts';
import type { Holders } from './holders.ts';
import type { Matters } from './matters.ts';
import type { Requests } from './requests.ts';
import {
  type Case,
  type Listed,
  type Fact,
  type Action,
  type Message,
  CASE,
  FACT,
  ACTION,
  MESSAGE,
  STANDS,
  type Kit,
} from './model.ts';

export function createReading({
  definitionOf,
  presentPlan,
  facts,
  runs,
  requests,
}: Kit & Holders & Matters & Requests) {
  async function cases(
    tx: Scoped,
    {
      state,
      kind,
      tries,
      agents: of,
      member,
      kept,
      pair,
      ids,
      before,
      limit = 50,
    }: {
      state?: string;
      kind?: string;
      /** The trials of this attribution. */
      tries?: string;
      /** Only what one of these talked about or worked on. */
      agents?: string[];
      /** Only talks this one is in. */
      member?: string;
      /** Only those a team, a project or the company keeps, whatever their age. */
      kept?: boolean;
      /** The talk of these two people. */
      pair?: [string, string];
      ids?: string[];
      before?: string;
      limit?: number;
    } = {},
  ): Promise<Listed[]> {
    const { rows } = await tx.query<Listed>(
      `select ${CASE},
         (select count(*)::int from requests q where q.case_id = cases.id and q.state = 'open') as waiting,
         (select count(*)::int from runs r where r.case_id = cases.id and r.state in ('ready', 'running') and r.learns is null
           and (r.back is null or r.not_before is null or r.not_before <= now())) as working,
         exists (select 1 from runs r where r.case_id = cases.id and r.state = 'running' and r.learns is null) as running,
         (select min(r.not_before) from runs r where r.case_id = cases.id and r.state = 'ready'
           and r.back is not null and r.not_before > now()) as back,
         (select count(*)::int from messages m join talk_members t on t.case_id = m.case_id
          where m.case_id = cases.id and t.id = kete_viewer() and m.thread is null and m.gone_at is null
            and m.position > t.seen)
         + (select count(*)::int from messages r join followed f on f.thread = r.thread
          where r.case_id = cases.id and f.who = kete_viewer() and r.position > f.seen
            and r.gone_at is null) as unread,
         (select jsonb_build_object('actor', m.actor, 'text',
             left(coalesce(nullif(m.text, ''), m.piece ->> 'title', ''), 200),
             'aside', m.aside is not null) from messages m
          where m.case_id = cases.id and m.thread is null and m.gone_at is null
          order by m.position desc limit 1) as last
       from cases where ($1::text is null or state = $1) and kind = coalesce($2, nullif(kind, 'trial'))
         and ($3::timestamptz is null or moved_at < $3)
         and ($5::uuid[] is null or agent_id = any($5)
           or exists (select 1 from runs r where r.case_id = cases.id and r.agent_id = any($5)))
         and ($6::text is null
           or exists (select 1 from talk_members t where t.case_id = cases.id and t.id = $6))
         and ($7::text is null or pair = $7) and ($8::uuid is null or tries = $8)
         and ($9::uuid[] is null or id = any($9))
         and (not $10 or num_nonnulls(team_id, project_id, channel) > 0)
         and ($9::uuid[] is not null or aside is null or aside ? 'back')
       order by moved_at desc, id limit $4`,
      [
        state ?? null,
        kind ?? null,
        before ?? null,
        Math.min(Math.max(limit, 1), 200),
        of ?? null,
        member ?? null,
        pair ? pairOf(...pair) : null,
        tries ?? null,
        ids ?? null,
        kept ?? false,
      ],
    );
    return rows;
  }
  const titles = async (tx: Scoped, ids: string[]) =>
    (await tx.query<Case>(`select ${CASE} from cases where id = any($1::uuid[])`, [ids])).rows;
  /** The messages that carry an address of the web, the newest first. */
  async function linked(
    tx: Scoped,
    {
      by,
      text,
      before,
      limit = 48,
    }: { by?: string[]; text?: string; before?: string; limit?: number } = {},
  ): Promise<(Message & { caseTitle: string; caseKind: Case['kind'] })[]> {
    const { rows } = await tx.query<Message & { caseTitle: string; caseKind: Case['kind'] }>(
      `select m.id, m.case_id as "case", m.actor, m.text, m.run_id as run,
         m.useful, m.position::float8 as position, m.at, c.title as "caseTitle", c.kind as "caseKind"
       from messages m join cases c on c.id = m.case_id
       where c.kind <> 'trial' and m.text ~* 'https?://' and ($1::text[] is null or m.actor ->> 'id' = any($1))
         and ($2::text is null or strpos(kete_fold(m.text), kete_fold($2)) > 0)
         and ($3::timestamptz is null or m.at < $3)
       order by m.at desc, m.id limit $4`,
      [by ?? null, text?.trim() || null, before ?? null, Math.min(Math.max(limit, 1), 100)],
    );
    return rows;
  }
  /** The last facts of every case, the newest first. */
  async function recent(tx: Scoped, limit = 20): Promise<(Fact & { caseTitle: string })[]> {
    const { rows } = await tx.query<Fact & { caseTitle: string }>(
      `select ${FACT}, (select title from cases c where c.id = facts.case_id) as "caseTitle"
       from facts where not exists (select 1 from cases t where t.id = facts.case_id
         and (t.kind = 'trial' or (t.aside is not null and not t.aside ? 'back')))
       order by at desc, id limit $1`,
      [Math.min(Math.max(limit, 1), 100)],
    );
    return rows;
  }
  /** What each agent has in hand now. One that is not here has nothing. */
  async function busy(tx: Scoped): Promise<{ agent: string; running: number; ready: number }[]> {
    const { rows } = await tx.query<{ agent: string; running: number; ready: number }>(
      `select agent_id as agent, count(*) filter (where state = 'running')::int as running,
         count(*) filter (where state = 'ready' and (not_before is null or not_before <= now()))::int as ready
       from runs where state in ('ready', 'running') and agent_id is not null group by agent_id`,
    );
    return rows;
  }
  /** Whether the whole space may see it; or it belongs to the talk one is in. */
  async function isOpen(tx: Scoped, what: 'cases' | 'requests', id: string, talk: string) {
    const { rowCount } = await tx.query(
      what === 'cases'
        ? 'select 1 from cases where id = $1 and (not private or id = $2)'
        : `select 1 from requests q left join cases c on c.id = q.case_id
           where q.id = $1 and (c.id is null or not c.private or c.id = $2)`,
      [id, talk],
    );
    return !!rowCount;
  }
  /**
   * Everything about one case, in the order it happened. What was said comes from the end, 500 messages of
   * it; or `from` one of them, a little before it. What is in a thread is read with it.
   */
  async function story(tx: Scoped, id: string, { from }: { from?: string | undefined } = {}) {
    const found = await tx.query<Case & { plan: Record<string, number> }>(
      `select ${CASE}, plan from cases where id = $1`,
      [id],
    );
    if (!found.rows[0]) throw new KeteError('case_unknown', 404);
    const { plan, ...held } = found.rows[0];
    const said = await tx.query<Message>(
      `select ${MESSAGE} from messages where case_id = $1 and thread is null and ${STANDS}
         and ($2::uuid is null or position >= (select min(b.position) from (
           select position from messages where case_id = $1 and thread is null
             and position <= (select coalesce(r.position, o.position) from messages o
               left join messages r on r.id = o.thread where o.id = $2)
           order by position desc limit 100) b))
       order by position desc limit $3`,
      [id, from ?? null, from ? 5000 : 500],
    );
    const messages = said.rows.reverse();
    const first = messages[0];
    const more = first
      ? await tx.query(
          `select 1 from messages where case_id = $1 and thread is null and position < $2 and ${STANDS}
           limit 1`,
          [id, first.position],
        )
      : null;
    const pins = await tx.query<Message>(
      `select ${MESSAGE} from messages where case_id = $1 and pinned is not null
       order by pinned ->> 'at' desc limit 20`,
      [id],
    );
    const acted = await tx.query<Action>(
      `select ${ACTION} from actions where case_id = $1 order by at`,
      [id],
    );
    // In a talk, one is not told that an agent looks back at what was corrected.
    const done = (await runs(tx, id)).filter((r) => !r.learns || held.kind !== 'talk');
    const all = { facts: await facts(tx, id), runs: done };
    const state = standing(all.facts, all.runs);
    const names = new Map<string, string>();
    for (const [a, v] of Object.entries(plan)) names.set(a, (await definitionOf(tx, a, v)).name);
    return {
      case: held,
      facts: all.facts,
      runs: all.runs.map((r) => ({
        ...r,
        name: r.attribution ? (names.get(r.attribution) ?? '') : '',
        standing: r.attribution ? state.get(r.id)! : 'fresh',
      })),
      messages,
      /** Something was said before what is given. */
      earlier: !!more?.rowCount,
      pins: pins.rows,
      actions: acted.rows,
      tried: held.kind === 'trial' ? await triedIn(tx, id) : [],
      requests: (await requests(tx, { case: id })).reverse(),
      ownPlan: held.kind === 'trial' || isDeepStrictEqual(plan, await presentPlan(tx)),
    };
  }

  return { cases, titles, linked, recent, busy, isOpen, story };
}
export type Reading = ReturnType<typeof createReading>;
