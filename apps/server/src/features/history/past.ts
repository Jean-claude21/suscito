// What happened in the company, in one line of time: records, what left, decisions, settings.
import type { Access, Base, Change } from '@kete/base';
import type { Actor, Scoped } from '@kete/core';
import type { Ask } from '@kete/work';
import type { Setting } from './journal.ts';

export const KINDS = ['all', 'people', 'agents', 'records', 'sent', 'settings'] as const;
export type Kind = (typeof KINDS)[number];
/** Where a page stops: the moment, and what happened then. */
export interface Mark {
  at: string;
  id: string;
}

export interface Sent {
  id: string;
  at: Date;
  agent: string | null;
  name: string;
  to: string | null;
  about: string | null;
  /** The service it went through, when it is not an e-mail. */
  unsure: boolean;
  case: string;
  caseTitle: string;
  agreed: Actor | null;
  standsFor: string | null;
}
export type Decision = Pick<
  Ask,
  'id' | 'kind' | 'case' | 'caseTitle' | 'agent' | 'attribution' | 'answeredBy' | 'standsFor'
> & { did: string; title: string };
export type Past =
  | { kind: 'change'; mark: Mark; change: Change; standsFor: string | null }
  | { kind: 'sent'; mark: Mark; sent: Sent }
  | { kind: 'decision'; mark: Mark; decision: Decision }
  | { kind: 'setting'; mark: Mark; setting: Setting };

const stamp = (of: string) => `to_char(${of} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
/** Newest first, below the mark. */
const page = (at: string, id = 'id') =>
  `($1::timestamptz is null or (${at}, ${id}) < ($1::timestamptz, $2::uuid))`;
const order = (at: string, id = 'id') => `order by ${at} desc, ${id} desc limit $3`;
const under = (before: Mark | undefined, limit: number) => [
  before?.at ?? null,
  before?.id ?? null,
  limit,
];

/** What left the company, of matters this person may open. `agent`, `since`, `until`: only those. */
export async function sentOnes(
  tx: Scoped,
  before: Mark | undefined,
  limit: number,
  { agent, since, until }: { agent?: string; since?: Date; until?: Date } = {},
): Promise<Past[]> {
  const { rows } = await tx.query<Sent & { mark: string }>(
    `select a.id, a.ended_at as at, r.agent_id as agent, a.name,
       coalesce(a.input ->> 'to', a.input ->> 'service') as "to",
       coalesce(a.input ->> 'subject', a.input ->> 'title', a.input ->> 'tool') as about,
       a.state = 'unsure' as unsure, c.id as case, c.title as "caseTitle",
       q.answered_by as agreed, q.stands_for as "standsFor", ${stamp('a.ended_at')} as mark
     from actions a join cases c on c.id = a.case_id join runs r on r.id = a.run_id
       left join requests q on q.action_id = a.id and q.state = 'answered' and q.kind = 'action'
     where a.state in ('done', 'unsure') and coalesce(a.way, '') <> 'draft' and c.kind <> 'trial'
       and a.ended_at is not null and ${page('a.ended_at', 'a.id')}
       and ($4::text is null or r.agent_id::text = $4)
       and ($5::timestamptz is null or a.ended_at >= $5) and ($6::timestamptz is null or a.ended_at < $6)
     ${order('a.ended_at', 'a.id')}`,
    [...under(before, limit), agent ?? null, since ?? null, until ?? null],
  );
  return rows.map(({ mark, ...sent }) => ({ kind: 'sent', mark: { at: mark, id: sent.id }, sent }));
}

/** Decisions that show nowhere else: an accepted change or a message that left already says by whom. */
async function decisions(
  tx: Scoped,
  before: Mark | undefined,
  limit: number,
  { me, manages }: { me: string; manages: boolean },
): Promise<Past[]> {
  const run = `coalesce(q.run_id, (select a.run_id from actions a where a.id = q.action_id))`;
  const { rows } = await tx.query<Decision & { mark: string }>(
    `select q.id, q.kind, q.case_id as case, c.title as "caseTitle", q.answered_by as "answeredBy",
       q.stands_for as "standsFor", coalesce(q.answer ->> 'do', '') as did,
       coalesce(nullif(q.body ->> 'subject', ''), q.body #>> '{values,subject}', q.body ->> 'title', '') as title,
       r.agent_id as agent, v.definition ->> 'name' as attribution, ${stamp('q.answered_at')} as mark
     from requests q left join cases c on c.id = q.case_id left join runs r on r.id = ${run}
       left join attribution_versions v
         on v.attribution_id = r.attribution_id and v.version = r.attribution_version
     where q.state = 'answered' and coalesce(c.kind, '') <> 'trial'
       and not (q.kind in ('action', 'change') and q.answer ->> 'do' = 'accept')
       -- That someone lacks an access is between them and who manages.
       and (q.kind <> 'access' or $4 or q.body ->> 'who' = $5)
       and ${page('q.answered_at', 'q.id')} ${order('q.answered_at', 'q.id')}`,
    [...under(before, limit), manages, me],
  );
  return rows.map(({ mark, ...decision }) => ({
    kind: 'decision',
    mark: { at: mark, id: decision.id },
    decision,
  }));
}

async function settings(tx: Scoped, before: Mark | undefined, limit: number): Promise<Past[]> {
  const { rows } = await tx.query<Setting & { mark: string }>(
    `select id, at, actor, what, did, on_id as "on", name, detail, ${stamp('at')} as mark
     from journal where ${page('at')} ${order('at')}`,
    under(before, limit),
  );
  return rows.map(({ mark, ...setting }) => ({
    kind: 'setting',
    mark: { at: mark, id: setting.id },
    setting,
  }));
}

/** Two marks in the order of time: the same moment is told apart by the id. */
const later = (a: Mark, b: Mark) => (a.at === b.at ? a.id > b.id : a.at > b.at);

/**
 * One page of all that this person may see. Each source gives as much as a page: below the point where
 * one of them stopped, something could be missing, so the page ends there.
 */
export async function past(
  tx: Scoped,
  base: Base,
  who: { me: string; access: Access; manages: boolean },
  { kind, before, limit = 40 }: { kind: Kind; before?: Mark | undefined; limit?: number },
): Promise<{ lines: Past[]; next: Mark | null }> {
  const { access, manages } = who;
  const all: Past[] = [];
  let edge: Mark | null = null;
  const take = (lines: Past[], last: Mark | null) => {
    all.push(...lines);
    if (last && (!edge || later(last, edge))) edge = last;
  };
  const full = (lines: Past[]) => take(lines, lines.length === limit ? lines.at(-1)!.mark : null);
  if (kind !== 'sent' && kind !== 'settings') {
    const by = kind === 'people' ? 'person' : kind === 'agents' ? 'agent' : undefined;
    const { changes, last } = await base.past(tx, access, { before, limit, kind: by });
    const stood = await tx.query<{ change: string; who: string }>(
      `select change_id as change, stands_for as who from requests
       where change_id = any($1::uuid[]) and stands_for is not null and state = 'answered'`,
      [changes.map((c) => c.id)],
    );
    const stands = new Map(stood.rows.map((r) => [r.change, r.who]));
    take(
      changes.map(({ mark, ...change }) => ({
        kind: 'change',
        mark,
        change,
        standsFor: stands.get(change.id) ?? null,
      })),
      last,
    );
  }
  if (['all', 'agents', 'sent'].includes(kind)) full(await sentOnes(tx, before, limit));
  if (['all', 'people'].includes(kind)) full(await decisions(tx, before, limit, who));
  if (manages && ['all', 'people', 'settings'].includes(kind))
    full(await settings(tx, before, limit));
  const end: Mark | null = edge;
  return {
    lines: all
      .filter((l) => !end || !later(end, l.mark))
      .sort((a, b) => (later(a.mark, b.mark) ? -1 : 1)),
    next: end,
  };
}
