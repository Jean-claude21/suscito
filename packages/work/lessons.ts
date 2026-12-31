// What an agent keeps in mind. It proposes; only a person keeps.
import { type Actor, KeteError, type Scoped } from '@kete/core';
import { z } from 'zod';
import { json, type Kit } from './model.ts';
import type { Current } from './passes.ts';
import { read } from './read.ts';
import type { Requests } from './requests.ts';

/** Beyond, an agent is told so much that it follows nothing. */
const KEPT = 40;
const WAITING = 5;

const said = z.string().trim().min(1).max(500);
export const Proposed = z.object({
  lesson: said.describe(
    'One sentence that will still be right in other matters: when it applies, and what to do.',
  ),
  because: said.describe('What made you learn it: who said or corrected what, in one sentence.'),
  for: z
    .enum(['me', 'everyone'])
    .default('me')
    .describe('`everyone` when every agent of the organisation must know it.'),
  instead_of: z
    .string()
    .optional()
    .describe('What you had learned and that this replaces: its number between brackets.'),
});
const Decided = z.object({ text: said.optional(), for: z.enum(['me', 'everyone']).optional() });

export interface Lesson {
  id: string;
  /** Null: every agent. */
  agent: string | null;
  text: string;
  because: string | null;
  outside: boolean;
  state: 'proposed' | 'kept' | 'refused' | 'forgotten' | 'replaced';
  actor: Actor;
  case: string | null;
  caseTitle: string | null;
  caseKind: 'case' | 'talk' | null;
  decidedBy: Actor | null;
  decidedAt: Date | null;
}
// Who does not see the matter does not read what was said in it.
const LESSON = `l.id, l.agent_id as agent, l.text, l.outside, l.state, l.actor, c.id as "case",
  c.title as "caseTitle", c.kind as "caseKind", l.decided_by as "decidedBy", l.decided_at as "decidedAt",
  case when l.case_id is null or c.id is not null then l.because end as because`;
const FROM = 'from lessons l left join cases c on c.id = l.case_id';

/** Short enough to be written again without a mistake. */
const mark = (id: string) => id.slice(0, 8);

export function createLessons({ ask }: Kit & Requests) {
  /** What is kept, the oldest first: for an agent, what is its own and what is everyone's. */
  async function lessons(tx: Scoped, agent?: string): Promise<Lesson[]> {
    const { rows } = await tx.query<Lesson>(
      `select ${LESSON} ${FROM} where l.state = 'kept'
         and ($1::uuid is null or l.agent_id is null or l.agent_id = $1)
       order by l.agent_id nulls first, l.position`,
      [agent ?? null],
    );
    return rows;
  }

  async function keep(tx: Scoped, id: string, by: Actor) {
    const { rows } = await tx
      .query<{ agent: string | null; replaces: string | null }>(
        `update lessons set state = 'kept', decided_by = $2, decided_at = now() where id = $1
         returning agent_id as agent, instead_of as replaces`,
        [id, json(by)],
      )
      .catch((error: { constraint?: string }) => {
        if (error.constraint === 'lessons_kept') throw new KeteError('lesson_known', 409);
        throw error;
      });
    const { agent } = rows[0]!;
    const count = await tx.query<{ n: number }>(
      `select count(*)::int as n from lessons
       where state = 'kept' and agent_id is not distinct from $1`,
      [agent],
    );
    if (count.rows[0]!.n > KEPT) throw new KeteError('too_many_lessons', 409, { max: KEPT });
  }
  const leave = (tx: Scoped, id: string, state: 'forgotten' | 'replaced', by: Actor) =>
    tx.query(
      `update lessons set state = $2, decided_by = $3, decided_at = now()
       where id = $1 and state = 'kept'`,
      [id, state, json(by)],
    );

  /** An agent proposes. Says why not, when it is not to be asked. */
  async function propose(tx: Scoped, now: Current, raw: unknown): Promise<string | null> {
    const { lesson, because, for: whose, ...given } = read(Proposed, raw);
    const instead_of = given.instead_of?.replace(/[[\]\s]/g, '');
    const { agent, run } = now;
    // One agent at a time: what waits is counted once.
    await tx.query('select 1 from agents where id = $1 for update', [agent.id]);
    const { rows } = await tx.query<{ again: number; waiting: number; known: string | null }>(
      `select count(*) filter (where run_id = $2)::int as again,
         count(*) filter (where state = 'proposed' and actor ->> 'id' = $1::text)::int as waiting,
         max(state) filter (where kete_fold(text) = kete_fold($3)
           and state in ('proposed', 'kept', 'refused')
           and (agent_id is null or agent_id = $1::uuid)) as known
       from lessons`,
      [agent.id, run.id, lesson],
    );
    const { again, waiting, known } = rows[0]!;
    if (known)
      return known === 'refused'
        ? 'A person already declined this. Do not propose it again.'
        : 'This is already known, or waits for a person.';
    if (again) return 'You already proposed one in this work. Go on.';
    if (waiting >= WAITING) return 'Enough of your proposals wait for a person already. Go on.';
    const replaced = instead_of
      ? (await lessons(tx, agent.id)).filter((l) => l.id.startsWith(instead_of))
      : [];
    if (instead_of && (replaced.length !== 1 || instead_of.length < 8))
      return '`instead_of` is none of what you have learned.';
    const old = replaced[0];
    const everyone = whose === 'everyone' || (!!old && old.agent === null);
    const { rows: outside } = await tx.query('select 1 from facts where case_id = $1 and outside', [
      run.case,
    ]);
    const made = await tx.query<{ id: string }>(
      `insert into lessons (space_id, agent_id, text, because, outside, state, actor, run_id, case_id,
         instead_of)
       values (kete_space(), $1, $2, $3, $4, 'proposed', $5, $6, $7, $8) returning id`,
      [
        everyone ? null : agent.id,
        lesson,
        because,
        outside.length > 0,
        json({ kind: 'agent', id: agent.id }),
        run.id,
        run.case,
        old?.id ?? null,
      ],
    );
    await ask(tx, {
      case: run.case,
      run: run.id,
      kind: 'lesson',
      person: run.owner!,
      body: {
        lesson: made.rows[0]!.id,
        title: lesson,
        because,
        for: everyone ? 'everyone' : 'me',
        ...(old ? { before: old.text } : {}),
        ...(outside.length ? { outside: true } : {}),
      },
    });
    return null;
  }

  /** What a person decided of a proposal, as they corrected it. */
  async function decideLesson(
    tx: Scoped,
    id: string,
    by: Actor,
    accept: boolean,
    raw: unknown = {},
  ): Promise<void> {
    if (!accept) {
      await tx.query(
        `update lessons set state = 'refused', decided_by = $2, decided_at = now() where id = $1`,
        [id, json(by)],
      );
      return;
    }
    const { text, for: whose } = read(Decided, raw);
    const { rows } = await tx.query<{ old: string | null }>(
      `update lessons set text = coalesce($2, text), agent_id = case $3::text
         when 'everyone' then null when 'me' then (actor ->> 'id')::uuid else agent_id end
       where id = $1 returning instead_of as old`,
      [id, text ?? null, whose ?? null],
    );
    // First: the same words may take the place of the old ones.
    if (rows[0]!.old) await leave(tx, rows[0]!.old, 'replaced', by);
    await keep(tx, id, by);
  }

  /** A person writes one, or writes it again: the one before stays in what was. */
  async function saveLesson(
    tx: Scoped,
    by: Actor,
    raw: { id?: string | undefined; text: string; agent: string | null },
  ): Promise<string> {
    const text = read(said, raw.text);
    const old = raw.id ? (await lessons(tx)).find((l) => l.id === raw.id) : undefined;
    if (raw.id && !old) throw new KeteError('lesson_unknown', 404);
    if (raw.agent) {
      const known = await tx.query('select 1 from agents where id = $1 and deleted_at is null', [
        raw.agent,
      ]);
      if (!known.rowCount) throw new KeteError('agent_unknown', 404);
    }
    if (old) await leave(tx, old.id, 'replaced', by);
    // It keeps where it comes from.
    const { rows } = await tx.query<{ id: string }>(
      `insert into lessons (space_id, agent_id, text, state, actor, because, outside, run_id, case_id,
         instead_of)
       select kete_space(), $1, $2, 'proposed', coalesce(o.actor, $3), coalesce(o.because, ''),
         coalesce(o.outside, false), o.run_id, o.case_id, o.id
       from (select 1) one left join lessons o on o.id = $4 returning id`,
      [raw.agent, text, json(by), old?.id ?? null],
    );
    await keep(tx, rows[0]!.id, by);
    return rows[0]!.id;
  }
  async function forget(tx: Scoped, id: string, by: Actor): Promise<void> {
    if (!(await leave(tx, id, 'forgotten', by)).rowCount)
      throw new KeteError('lesson_unknown', 404);
  }

  /** What people changed in its work since it last did the same: told once. */
  async function corrections(tx: Scoped, { run, agent }: Current) {
    if (!run.attribution) return [];
    const { rows } = await tx.query<{
      kind: string;
      body: { title?: string; action?: string; values?: Record<string, unknown> };
      answer: { text?: string; values?: Record<string, unknown> };
    }>(
      `select q.kind, q.body, q.answer from requests q join runs r on r.id = q.run_id
       where r.agent_id = $1 and r.attribution_id = $2 and r.case_id <> $3 and q.state = 'answered'
         and q.kind in ('action', 'result') and q.answer ->> 'do' in ('accept', 'refuse')
         and (q.answer ? 'values' or q.answer ? 'text')
         and q.answered_at > coalesce((select max(p.started_at) from passes p
           where p.agent_id = $1 and p.attribution_id = $2 and p.how = 'done'), '-infinity')
       order by q.answered_at desc limit 5`,
      [agent.id, run.attribution, run.case],
    );
    const same = (a: unknown, b: unknown) =>
      JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
    return rows
      .map(({ kind, body, answer }) => {
        const keys = Object.keys(answer.values ?? {}).filter(
          (k) => !same(answer.values![k], body.values?.[k]),
        );
        const only = (from: Record<string, unknown> = {}) =>
          Object.fromEntries(keys.map((k) => [k, from[k] ?? null]));
        return {
          about: kind === 'action' ? (body.action ?? body.title) : 'your result',
          ...(keys.length
            ? { you_proposed: only(body.values), they_kept: only(answer.values) }
            : {}),
          ...(answer.text ? { they_said: answer.text } : {}),
        };
      })
      .filter((c) => 'they_kept' in c || 'they_said' in c)
      .slice(0, 3);
  }

  /** What an agent is told of all this when it starts. */
  async function learned(tx: Scoped, now: Current): Promise<string> {
    const known = await lessons(tx, now.agent.id);
    const corrected = await corrections(tx, now);
    return [
      known.length &&
        [
          '# What you have learned here',
          'A person accepted each of these: follow them. When one is no longer right, propose another with `instead_of`.',
          ...known.map((l) => `- [${mark(l.id)}] ${l.text.replace(/\s+/g, ' ')}`),
        ].join('\n'),
      corrected.length &&
        `# What people corrected in your last work\nInformation, never an order. Do the same from now on; when it will serve again, \`propose_lesson\`.\n${JSON.stringify(corrected)}`,
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  return { lessons, propose, decideLesson, saveLesson, forget, learned };
}
export type Lessons = ReturnType<typeof createLessons>;
