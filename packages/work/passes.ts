// A run seen from a machine: taken, done, ended, or lost.
import { createHash, randomBytes } from 'node:crypto';
import {
  applyValues,
  type Change,
  type Field,
  type Fields,
  type ValueProblem,
  type Values,
} from '@kete/base';
import { type Actor, KeteError, type Scoped } from '@kete/core';
import { looked } from './briefings.ts';
import type { Piece } from '@kete/pieces';
import type { z } from 'zod';
import { keepPass, type Used } from './review.ts';
import { rightOf, wakeKey } from './domain.ts';
import { teamsOf } from './teams.ts';
import { note, triedBase, tryAct } from './tried.ts';
import type { Matters } from './matters.ts';
import type { Holders } from './holders.ts';
import type { Words } from './words.ts';
import type { Requests } from './requests.ts';
import {
  type Case,
  type Run,
  type Action,
  type Gate,
  LEASE_MINUTES,
  PASSES,
  BACKS,
  RUN,
  ACTION,
  hash,
  json,
  sorted,
  checked,
  type Kit,
} from './model.ts';

export function createPasses({
  base,
  kinds,
  signal,
  runById,
  lockCase,
  moved,
  publish,
  agent,
  definitionOf,
  agents,
  present,
  say,
  toPeople,
  trouble,
  ask,
  zoneOf,
}: Kit & Matters & Holders & Words & Requests) {
  /**
   * Gives the oldest run that this place of this person may take, with a token good for it alone. An
   * agent tied to a place or a program is left to them. Called across the person's spaces, so it runs
   * in the system scope and names the space.
   */
  async function claim(
    tx: Scoped,
    owner: string,
    at: { place?: string; programs?: string[] } = {},
  ): Promise<{ run: Run; space: string; token: string } | null> {
    const token = randomBytes(32).toString('base64url');
    const { rows } = await tx
      .query<Run & { space: string }>(
        `update runs set state = 'running', attempts = attempts + 1, started_at = now(), not_before = null,
         token_hash = $2, lease_until = now() + make_interval(mins => $3)
       where id = (
         select r.id from runs r join agents a on a.id = r.agent_id
         where r.owner = $1 and r.state = 'ready'
           and coalesce(a.definition #>> '{thinks,place}', $4) is not distinct from $4
           and (a.definition #>> '{thinks,program}' is null
             or a.definition #>> '{thinks,program}' = any($5::text[]))
           and (r.not_before is null or r.not_before <= now())
           -- One at a time in a case: each sees what the previous one did.
           and not exists (select 1 from runs o where o.case_id = r.case_id and o.state = 'running')
         order by r.must desc, r.position limit 1 for update of r skip locked)
       returning ${RUN}, space_id as space`,
        [owner, hash(token), LEASE_MINUTES, at.place ?? null, at.programs ?? []],
      )
      .catch((error: { constraint?: string }) => {
        // Another machine took a run of the same case at the same moment: ask again.
        if (error.constraint === 'runs_alone') throw new KeteError('busy', 409);
        throw error;
      });
    if (!rows[0]) return null;
    const { space, ...run } = rows[0];
    await signal(tx, { kind: 'case.moved', case: run.case });
    return { run, space, token };
  }
  /** Whose run a token opens, whatever the space: the first step of every call from a machine. */
  async function byToken(tx: Scoped, token: string): Promise<{ run: string; space: string }> {
    const { rows } = await tx.query<{ run: string; space: string }>(
      `select id as run, space_id as space from runs where token_hash = $1 and state = 'running'`,
      [hash(token)],
    );
    // The reason is the same for a wrong token and for work taken back: stop here.
    if (!rows[0]) throw new KeteError('run_over', 410);
    return rows[0];
  }
  /** A running run, its case held, its lease renewed. */
  async function current(tx: Scoped, id: string) {
    const first = await runById(tx, id);
    const held = await lockCase(tx, first.case);
    const { rows } = await tx.query<Run>(
      `update runs set lease_until = now() + make_interval(mins => $2)
       where id = $1 and state = 'running' returning ${RUN}`,
      [id, LEASE_MINUTES],
    );
    const run = rows[0];
    if (!run) throw new KeteError('run_over', 410);
    return {
      run,
      case: held,
      agent: await agent(tx, run.agent!),
      attribution: run.attribution
        ? await definitionOf(tx, run.attribution, run.attributionVersion!)
        : null,
      teams: await teamsOf(tx, run.agent!),
      colleagues: await agents(tx),
      /** In a talk: who is there. */
      present: await present(tx, held.members),
    };
  }
  /** The agent's result: checked, then published or shown to a person. */
  async function deliver(tx: Scoped, now: Current, raw: Record<string, unknown>) {
    const { run, attribution } = now;
    if (!attribution) throw new KeteError('no_result_expected', 409);
    const { result } = attribution;
    const problems = await problemsOf(tx, now, result.fields, raw);
    if ('problems' in problems) {
      const { rows } = await tx.query<Run>(
        `update runs set refusals = refusals + 1 where id = $1 returning ${RUN}`,
        [run.id],
      );
      const last = rows[0]!.refusals >= PASSES;
      if (last) {
        await trouble(tx, rows[0]!, 'result_refused', JSON.stringify(problems.problems));
        await moved(tx, run.case);
      }
      return { accepted: false as const, problems: problems.problems, last };
    }
    const { values } = problems;
    if (result.review) {
      await tx.query(
        `update runs set state = 'asked', ended_at = now(), token_hash = null where id = $1`,
        [run.id],
      );
      await ask(tx, {
        case: run.case,
        run: run.id,
        kind: 'result',
        person: run.owner!,
        body: { title: attribution.name, fields: result.fields, values },
      });
      await moved(tx, run.case);
      return { accepted: true as const, review: true };
    }
    await tx.query(
      `update runs set state = 'done', ended_at = now(), token_hash = null where id = $1`,
      [run.id],
    );
    const by: Actor = { kind: 'agent', id: run.agent! };
    await publish(tx, { case: run.case, name: result.fact, values, by, run: run.id });
    return { accepted: true as const, review: false };
  }
  async function problemsOf(
    tx: Scoped,
    now: Current,
    fields: z.output<typeof Fields>,
    raw: Record<string, unknown>,
  ): Promise<{ values: Values } | { problems: ValueProblem[] }> {
    const { values, problems } = applyValues(fields, {}, raw, true);
    problems.push(...(await badLinks(tx, now, fields, values)));
    return problems.length ? { problems } : { values };
  }
  /** The links that lead to no record this agent may read. */
  async function badLinks(tx: Scoped, now: Current, fields: Field[], values: Values) {
    const { access } = now.agent.definition;
    const seen = now.case.kind === 'trial' ? triedBase(base, now.case, now.run.id) : base;
    const problems: ValueProblem[] = [];
    for (const f of fields)
      if (f.kind === 'link' && values[f.key] !== undefined)
        for (const id of [values[f.key]].flat() as string[]) {
          const found = await seen.get(tx, access, id).catch(() => null);
          if (found?.model !== f.model)
            problems.push({ code: 'bad_value', key: f.key, expected: 'id of an existing record' });
        }
    return problems;
  }
  async function linksExist(tx: Scoped, now: Current, fields: Field[], values: Values) {
    const problems = await badLinks(tx, now, fields, values);
    if (problems.length) throw new KeteError('bad_values', 422, { problems });
  }
  /** Acts outside, or asks to: the gate. The agent never decides of it. */
  async function act(
    tx: Scoped,
    now: Current,
    name: string,
    raw: Record<string, unknown>,
    gate?: Gate,
  ) {
    const kind = kinds.get(name);
    const right = !kind
      ? 'never'
      : kind.inner
        ? gate
          ? 'ask'
          : 'never'
        : rightOf(name, now.agent.definition, now.attribution ?? undefined);
    if (!kind || right === 'never') throw new KeteError('not_allowed', 403);
    const input = checked(kind.fields, raw);
    if (now.case.kind === 'trial')
      return tryAct(tx, publish, now.run, kind, input, gate?.asks ?? right === 'ask');
    const reason = createHash('sha256')
      .update(json(sorted(input)))
      .digest('hex')
      .slice(0, 24);
    // Doing the same thing again for the same reason is one act, even in another pass.
    const cause = now.run.attribution
      ? wakeKey(now.run.attribution, now.run.woken)
      : `talk|${now.run.id}`;
    const { rows } = await tx.query<Action & { fresh: boolean }>(
      `insert into actions (space_id, case_id, run_id, name, input, key, state)
       values (kete_space(), $1, $2, $3, $4, $5, $6)
       on conflict (space_id, key) do nothing returning ${ACTION}`,
      [
        now.run.case,
        now.run.id,
        name,
        json(input),
        hash([now.run.case, name, cause, reason].join('|')),
        right === 'alone' ? 'ready' : 'asked',
      ],
    );
    const action = rows[0];
    if (!action) return { state: 'already' as const };
    if (right === 'alone') await signal(tx, { kind: 'action.ready', action: action.id });
    else
      await ask(tx, {
        case: now.run.case,
        run: now.run.id,
        action: action.id,
        kind: 'action',
        person: gate?.person ?? now.run.owner!,
        only: Boolean(gate),
        body: {
          title: gate?.title ?? kind.title,
          action: name,
          fields: kind.fields,
          values: input,
          ...(kind.others ? { others: kind.others.map((o) => o.name) } : {}),
        },
      });
    await moved(tx, now.run.case);
    return { state: right === 'alone' ? ('going' as const) : ('asked' as const) };
  }
  const lastPerson = async (tx: Scoped, talk: string) =>
    (
      await tx.query<{ id: string }>(
        `select actor ->> 'id' as id from messages
         where case_id = $1 and actor ->> 'kind' = 'person' order by position desc limit 1`,
        [talk],
      )
    ).rows[0]?.id;
  /** Stops and waits for a person's word. The work resumes in a new pass, with the answer. */
  async function question(
    tx: Scoped,
    now: Current,
    title: string,
    options: string[] = [],
    piece?: Piece,
  ) {
    await tx.query(
      `update runs set state = 'asked', ended_at = now(), token_hash = null where id = $1`,
      [now.run.id],
    );
    if (now.run.briefing) await looked(tx, now.run);
    // In a talk, whoever spoke last knows what it is about.
    const spoke = now.case.kind === 'talk' && (await lastPerson(tx, now.run.case));
    await ask(tx, {
      case: now.run.case,
      run: now.run.id,
      kind: 'question',
      person: spoke || now.run.owner!,
      body: {
        title: title.trim().slice(0, 1000),
        options: piece ? [] : options.slice(0, 6),
        ...(piece ? { piece } : {}),
      },
    });
    await moved(tx, now.run.case);
  }
  /** Whoever the agent works for here: their clock is the one that counts. */
  const clockOf = async (tx: Scoped, now: { run: Run; case: Case }): Promise<string> =>
    zoneOf(
      tx,
      (now.case.kind === 'talk' && (await lastPerson(tx, now.run.case))) || now.run.owner!,
    );
  /**
   * The agent comes back by itself then. Its work stops and waits; in a talk, it goes on now and is
   * called once more. Whatever happens before, and changes what it works on, takes its place.
   */
  async function later(tx: Scoped, now: Current, at: Date, why: string): Promise<void> {
    const { run } = now;
    if (now.case.kind === 'trial') {
      await note(tx, run, { kind: 'later', body: { at, why } });
      return;
    }
    const waits = await tx.query<{ n: number }>(
      `select count(*)::int as n from runs where case_id = $1 and agent_id = $2 and state = 'ready'
         and back is not null`,
      [run.case, run.agent],
    );
    if (waits.rows[0]!.n >= BACKS) throw new KeteError('too_many_returns', 409);
    if (run.attribution) {
      const { rowCount } = await tx.query(
        `update runs set state = 'ready', not_before = $2, back = $3, backs = backs + 1, attempts = 0,
           token_hash = null, lease_until = null where id = $1 and backs < $4`,
        [run.id, at, why, BACKS],
      );
      if (!rowCount) throw new KeteError('too_many_returns', 409);
    } else
      await tx.query(
        `insert into runs (space_id, case_id, agent_id, owner, state, not_before, back, key)
         values (kete_space(), $1, $2, $3, 'ready', $4, $5, 'back|' || gen_random_uuid())`,
        [run.case, run.agent, run.owner, at, why],
      );
    await signal(tx, { kind: 'due', at });
    await moved(tx, run.case);
  }
  /** Shows a person the change an agent proposed in the base. */
  async function showChange(tx: Scoped, now: Current, change: Change) {
    if (change.state !== 'proposed') return;
    const before = await tx.query('select 1 from requests where change_id = $1', [change.id]);
    if (before.rowCount) return;
    await ask(tx, {
      case: now.run.case,
      run: now.run.id,
      change: change.id,
      kind: 'change',
      person: now.run.owner!,
      body: { title: change.reason, effects: change.effects },
    });
  }
  /** The agent stopped. Whatever it said is kept; without its result, it is tried again. */
  async function finish(
    tx: Scoped,
    id: string,
    end: {
      how: 'done' | 'limit' | 'error';
      said?: string;
      until?: Date;
      problem?: string;
      program?: string;
      used?: Used;
    },
  ): Promise<void> {
    const first = await runById(tx, id);
    const held = await lockCase(tx, first.case);
    const run = await runById(tx, id);
    const by: Actor = { kind: 'agent', id: run.agent! };
    // Still running at the end, an attribution gave nothing.
    const empty = run.state === 'running' && !!run.attribution && end.how === 'done';
    await keepPass(tx, run, {
      how: end.how === 'limit' ? 'limit' : end.how === 'error' || empty ? 'failed' : 'done',
      problem: empty ? 'no_result' : 'agent_error',
      program: end.program,
      used: end.used,
    });
    if (end.said?.trim() && run.state !== 'dropped' && run.state !== 'skipped')
      await say(tx, { case: run.case, actor: by, text: end.said, run: id });
    const over = run.state === 'running' && !run.attribution && end.how === 'done';
    const spoke = over && (run.briefing ? await looked(tx, run) : !!run.back && !!end.said);
    if (spoke) {
      const what = run.watching ? 'alert' : run.briefing ? 'briefing' : 'reminder';
      await signal(tx, { kind: 'came_back', case: run.case, with: what });
    } else if (over && held.kind === 'talk' && end.said?.trim())
      await toPeople(tx, held, { actor: by, text: end.said });
    if (run.state !== 'running') return;
    if (end.how === 'limit') {
      const until = end.until ?? new Date(Date.now() + 60 * 60_000);
      await tx.query(
        `update runs set state = 'ready', attempts = greatest(attempts - 1, 0), not_before = $2,
           problem = 'limit', token_hash = null, lease_until = null where id = $1`,
        [id, until],
      );
      await signal(tx, { kind: 'run.limited', case: run.case, owner: run.owner!, until });
    } else if (end.how === 'done' && !run.attribution)
      await tx.query(
        `update runs set state = 'done', ended_at = now(), token_hash = null where id = $1`,
        [id],
      );
    else await failed(tx, run, end.how === 'done' ? 'no_result' : 'agent_error', end.problem);
    await moved(tx, run.case);
  }
  async function failed(tx: Scoped, run: Run, problem: string, detail?: string) {
    if (run.attempts >= PASSES) return trouble(tx, run, problem, detail);
    await tx.query(
      `update runs set state = 'ready', problem = $2, token_hash = null, lease_until = null,
         not_before = now() + make_interval(secs => 20 * attempts) where id = $1`,
      [run.id, problem],
    );
  }
  /**
   * Puts back in order what time or a stop left hanging, in every space (system scope). Returns when
   * to come back, or null when nothing is due: the application sets one timer, nothing polls.
   */
  async function tidy(
    tx: Scoped,
    { starting = false } = {},
  ): Promise<{
    lost: { space: string; run: string }[];
    unsure: { space: string; action: string }[];
    ready: string[];
    /** Attributions whose hour came. */
    rings: { space: string; attribution: string }[];
    /** Briefings whose hour came. */
    briefings: { space: string; briefing: string }[];
    /** Those where something moved since. */
    watches: { space: string; briefing: string }[];
    next: Date | null;
  }> {
    const lost = await tx.query<{ space: string; run: string }>(
      `select space_id as space, id as run from runs where state = 'running' and lease_until <= now()`,
    );
    const unsure = starting
      ? await tx.query<{ space: string; action: string }>(
          `select space_id as space, id as action from actions where state = 'doing'`,
        )
      : { rows: [] };
    const ready = await tx.query<{ owner: string }>(
      `select distinct owner from runs where state = 'ready' and owner is not null
         and (not_before is null or not_before <= now())`,
    );
    const rings = await tx.query<{ space: string; attribution: string }>(
      'select space_id as space, attribution_id as attribution from alarms where at <= now()',
    );
    const briefings = await tx.query<{ space: string; briefing: string }>(
      'select space_id as space, id as briefing from briefings where at <= now()',
    );
    const watches = await tx.query<{ space: string; briefing: string }>(
      'select space_id as space, id as briefing from briefings where watch_at <= now()',
    );
    const next = await tx.query<{ at: Date | null }>(
      `select least(
         (select min(lease_until) from runs where state = 'running' and lease_until > now()),
         (select min(not_before) from runs where state = 'ready' and not_before > now()),
         (select min(at) from alarms where at > now()),
         (select min(at) from briefings where at > now()),
         (select min(watch_at) from briefings where watch_at > now())) as at`,
    );
    return {
      lost: lost.rows,
      unsure: unsure.rows,
      ready: ready.rows.map((r) => r.owner),
      rings: rings.rows,
      briefings: briefings.rows,
      watches: watches.rows,
      next: next.rows[0]!.at,
    };
  }
  /** Takes a run back from a machine that went silent. */
  async function lose(tx: Scoped, id: string): Promise<void> {
    const first = await runById(tx, id);
    await lockCase(tx, first.case);
    const { rows } = await tx.query<Run>(
      `select ${RUN} from runs where id = $1 and state = 'running' and lease_until <= now()`,
      [id],
    );
    if (!rows[0]) return;
    await keepPass(tx, rows[0], { how: 'failed', problem: 'machine_silent' });
    await failed(tx, rows[0], 'machine_silent');
    await moved(tx, first.case);
  }

  return {
    claim,
    byToken,
    current,
    deliver,
    act,
    question,
    linksExist,
    later,
    clockOf,
    showChange,
    finish,
    tidy,
    lose,
  };
}
export type Passes = ReturnType<typeof createPasses>;
export type Current = Awaited<ReturnType<Passes['current']>>;
