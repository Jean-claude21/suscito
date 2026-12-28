// A case and what is known in it: a fact wakes whoever waits for it, and takes back what rested on the old one.
import { isDeepStrictEqual } from 'node:util';
import type { Values } from '@kete/base';
import { type Actor, KeteError, type Scoped } from '@kete/core';
import { Attribution, type FactRef, latest, standing, wakeKey, wakeUp } from './domain.ts';
import type { Holders } from './holders.ts';
import type { Requests } from './requests.ts';
import { type Case, type Fact, type Run, TURNS, CASE, FACT, RUN, json, type Kit } from './model.ts';

export function createMatters({
  signal,
  presentPlan,
  definitionOf,
  agent,
  ask,
  trouble,
  withdraw,
}: Kit & Holders & Requests) {
  /** Holds the case until the transaction ends: what happens in one case happens in order. */
  async function lockCase(
    tx: Scoped,
    id: string,
  ): Promise<Case & { plan: Record<string, number> }> {
    const { rows } = await tx.query<Case & { plan: Record<string, number> }>(
      `select ${CASE}, plan from cases where id = $1 for update`,
      [id],
    );
    if (!rows[0]) throw new KeteError('case_unknown', 404);
    return rows[0];
  }
  async function moved(tx: Scoped, id: string) {
    await tx.query('update cases set moved_at = now() where id = $1', [id]);
    await signal(tx, { kind: 'case.moved', case: id });
    // The one place machines are called: whatever became ready in this case, whoever it waits for.
    const { rows } = await tx.query<{ owner: string }>(
      `select distinct owner from runs r where case_id = $1 and state = 'ready' and owner is not null
         and (not_before is null or not_before <= now())
         and not exists (select 1 from runs o where o.case_id = $1 and o.state = 'running')`,
      [id],
    );
    for (const { owner } of rows) await signal(tx, { kind: 'run.ready', owner });
  }
  async function openCase(tx: Scoped, input: { title: string; by: Actor }): Promise<Case> {
    const { rows } = await tx.query<Case>(
      `insert into cases (space_id, title, plan, created_by)
       values (kete_space(), $1, $2, $3) returning ${CASE}`,
      [
        input.title.replace(/\s+/g, ' ').trim().slice(0, 200) || '…',
        json(await presentPlan(tx)),
        json(input.by),
      ],
    );
    await signal(tx, { kind: 'case.moved', case: rows[0]!.id });
    return rows[0]!;
  }
  const facts = async (tx: Scoped, id: string) =>
    (
      await tx.query<Fact>(`select ${FACT} from facts where case_id = $1 order by at, version`, [
        id,
      ])
    ).rows;
  const runs = async (tx: Scoped, id: string) =>
    (await tx.query<Run>(`select ${RUN} from runs where case_id = $1 order by position`, [id]))
      .rows;
  const runById = async (tx: Scoped, id: string) => {
    const { rows } = await tx.query<Run>(`select ${RUN} from runs where id = $1`, [id]);
    if (!rows[0]) throw new KeteError('run_unknown', 404);
    return rows[0];
  };
  /** Something happened. It is kept as a new version, and wakes whoever waits for it. */
  async function publish(
    tx: Scoped,
    input: {
      case: string;
      name: string;
      values: Values;
      by: Actor;
      outside?: boolean;
      run?: string;
      once?: string;
    },
  ): Promise<Fact> {
    const held = await lockCase(tx, input.case);
    if (input.once) {
      const before = await tx.query<Fact>(`select ${FACT} from facts where once = $1`, [
        input.once,
      ]);
      if (before.rows[0]) return before.rows[0];
    }
    if (held.state === 'closed')
      await tx.query(`update cases set state = 'open' where id = $1`, [held.id]);
    const last = latest(await facts(tx, held.id)).get(input.name);
    // Worked out again and found the same: what follows stands, nobody is woken for nothing.
    if (last && input.run && isDeepStrictEqual(last.values, input.values)) {
      await tx.query('update facts set run_id = $2 where id = $1', [last.id, input.run]);
      await sweep(tx, held.id);
      await moved(tx, held.id);
      return { ...last, run: input.run };
    }
    const { rows } = await tx.query<Fact>(
      `insert into facts (space_id, case_id, name, version, values, outside, actor, run_id, once)
       values (kete_space(), $1, $2, $3, $4, $5, $6, $7, $8) returning ${FACT}`,
      [
        held.id,
        input.name,
        (last?.version ?? 0) + 1,
        json(input.values),
        input.outside ?? false,
        json(input.by),
        input.run ?? null,
        input.once ?? null,
      ],
    );
    await sweep(tx, held.id);
    await wake(tx, held, input.name);
    await moved(tx, held.id);
    if (held.kind === 'case') await signal(tx, { kind: 'news', by: input.by });
    return rows[0]!;
  }
  async function wake(
    tx: Scoped,
    held: { id: string; plan: Record<string, number> },
    name: string,
  ) {
    const all = await facts(tx, held.id);
    for (const [id, version] of Object.entries(held.plan)) {
      const definition = await definitionOf(tx, id, version);
      const woken = wakeUp(definition.wake, name, all);
      if (woken) await start(tx, held.id, { id, version, definition }, woken);
    }
  }
  async function start(
    tx: Scoped,
    caseId: string,
    attribution: { id: string; version: number; definition: Attribution },
    woken: FactRef[],
    again: { suffix?: string; note?: Run['note']; tired?: boolean } = {},
  ): Promise<void> {
    const { holder } = attribution.definition;
    const byAgent = holder.kind === 'agent' ? await agent(tx, holder.id) : null;
    const { rows } = await tx.query<Run>(
      `insert into runs (space_id, case_id, attribution_id, attribution_version, agent_id, owner,
         state, woken, note, key)
       values (kete_space(), $1, $2, $3, $4, $5, $6, $7, $8, $9)
       on conflict (case_id, key) do nothing returning ${RUN}`,
      [
        caseId,
        attribution.id,
        attribution.version,
        byAgent?.id ?? null,
        byAgent?.owner ?? null,
        byAgent ? 'ready' : 'asked',
        json(woken),
        again.note ? json(again.note) : null,
        wakeKey(attribution.id, woken, again.suffix),
      ],
    );
    const run = rows[0];
    if (!run) return;
    if (!byAgent) {
      await ask(tx, {
        case: caseId,
        run: run.id,
        kind: 'result',
        person: holder.id,
        body: {
          title: attribution.definition.name,
          purpose: attribution.definition.purpose,
          fields: attribution.definition.result.fields,
          values: {},
        },
      });
      return;
    }
    if (byAgent.gone) return trouble(tx, run, 'agent_gone');
    if (again.tired) return trouble(tx, run, 'going_round');
    // Attributions that wake one another without anything new from outside: a person looks.
    const turns = await tx.query<{ n: number }>(
      `select count(*)::int as n from runs where attribution_id = $1 and case_id = $2 and created_at >
         coalesce((select max(at) from facts where case_id = $2 and run_id is null), '-infinity')`,
      [attribution.id, caseId],
    );
    if (!again.suffix && turns.rows[0]!.n > TURNS) return trouble(tx, run, 'going_round');
  }
  /** Takes back what a newer fact made wrong: work to do, questions, actions not yet accepted. */
  async function sweep(tx: Scoped, caseId: string) {
    const all = await runs(tx, caseId);
    const state = standing(await facts(tx, caseId), all);
    const stale = all.filter((r) => r.attribution && state.get(r.id) === 'stale').map((r) => r.id);
    if (!stale.length) return;
    await tx.query(
      `update runs set state = 'dropped', ended_at = now(), token_hash = null
       where id = any($1::uuid[]) and state in ('ready', 'running', 'asked')`,
      [stale],
    );
    await withdraw(tx, 'run_id = any($1::uuid[])', [stale]);
  }
  async function restart(
    tx: Scoped,
    run: Run,
    suffix: string,
    note: { question: string; answer: string },
  ) {
    const kept = note.question || note.answer ? note : null;
    if (run.attribution) {
      const definition = await definitionOf(tx, run.attribution, run.attributionVersion!);
      const attribution = { id: run.attribution, version: run.attributionVersion!, definition };
      return start(tx, run.case, attribution, run.woken, { suffix, note: kept });
    }
    await tx.query(
      `insert into runs (space_id, case_id, agent_id, owner, state, note, key, asker, thread)
       values (kete_space(), $1, $2, $3, 'ready', $4, $5, $6, $7) on conflict (case_id, key) do nothing`,
      [
        run.case,
        run.agent,
        run.owner,
        kept ? json(kept) : null,
        `talk|${suffix}`,
        run.asker,
        run.thread,
      ],
    );
  }
  /** Goes on without it. What it had found before, if anything, stands. */
  async function skip(tx: Scoped, run: Run) {
    await tx.query(`update runs set state = 'skipped' where id = $1`, [run.id]);
    if (!run.attribution) return;
    const { result } = await definitionOf(tx, run.attribution, run.attributionVersion!);
    const last = latest(await facts(tx, run.case)).get(result.fact);
    if (last) await tx.query('update facts set run_id = $2 where id = $1', [last.id, run.id]);
  }
  async function setCase(
    tx: Scoped,
    id: string,
    patch: { title?: string; state?: 'open' | 'closed' },
  ): Promise<void> {
    await lockCase(tx, id);
    if (patch.title?.trim())
      await tx.query('update cases set title = $2 where id = $1', [
        id,
        patch.title.trim().slice(0, 200),
      ]);
    if (patch.state) {
      await tx.query('update cases set state = $2 where id = $1', [id, patch.state]);
      if (patch.state === 'closed') {
        await tx.query(
          `update runs set state = 'dropped', ended_at = now(), token_hash = null
           where case_id = $1 and state in ('ready', 'running')`,
          [id],
        );
        await withdraw(tx, 'case_id = $1', [id]);
      }
    }
    await moved(tx, id);
  }
  /** Takes the present attributions, and wakes those that what is already known concerns. */
  async function replan(tx: Scoped, id: string): Promise<void> {
    const held = await lockCase(tx, id);
    if (held.kind !== 'case') throw new KeteError('not_a_case', 409);
    held.plan = await presentPlan(tx);
    await tx.query('update cases set plan = $2 where id = $1', [id, json(held.plan)]);
    for (const name of latest(await facts(tx, id)).keys()) await wake(tx, held, name);
    await moved(tx, id);
  }

  return {
    lockCase,
    moved,
    openCase,
    facts,
    runs,
    runById,
    publish,
    start,
    restart,
    skip,
    setCase,
    replan,
  };
}
export type Matters = ReturnType<typeof createMatters>;
