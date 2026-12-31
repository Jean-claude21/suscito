// A case and what is known in it: a fact wakes whoever waits for it, and takes back what rested on the old one.
import { isDeepStrictEqual } from 'node:util';
import type { Values } from '@kete/base';
import { type Actor, KeteError, type Scoped } from '@kete/core';
import { type FactRef, latest, standing, wakeKey, wakeUp } from './domain.ts';
import { createSteps, type Happened, type Held, type Taken } from './steps.ts';
import { note } from './tried.ts';
import type { Holders } from './holders.ts';
import type { Requests } from './requests.ts';
import { type Case, type Fact, type Run, TURNS, CASE, FACT, RUN, json, type Kit } from './model.ts';

export function createMatters(kit: Kit & Holders & Requests) {
  const { signal, presentPlan, definitionOf, agent, ask, trouble, withdraw } = kit;
  /** Holds the case until the transaction ends: what happens in one case happens in order. */
  async function lockCase(tx: Scoped, id: string): Promise<Held> {
    const { rows } = await tx.query<Held>(
      `select ${CASE}, plan, chain from cases where id = $1 for no key update`,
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
  const steps = createSteps(kit, {
    facts: (tx, id) => facts(tx, id),
    runs: (tx, id) => runs(tx, id),
    publish: (tx, input) => publish(tx, input),
  });
  const { meets, dueOf, rounds, doIt, stillHolds } = steps;
  async function openCase(
    tx: Scoped,
    /** `quiet`: nobody is woken by what happens there. */
    input: { title: string; by: Actor; quiet?: boolean },
  ): Promise<Case> {
    const { rows } = await tx.query<Case>(
      `insert into cases (space_id, title, plan, created_by)
       values (kete_space(), $1, $2, $3) returning ${CASE}`,
      [
        input.title.replace(/\s+/g, ' ').trim().slice(0, 200) || '…',
        json(input.quiet ? {} : await presentPlan(tx)),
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
  async function publish(tx: Scoped, input: Happened): Promise<Fact> {
    const held = await lockCase(tx, input.case);
    if (input.once) {
      const before = await tx.query<Fact>(`select ${FACT} from facts where once = $1`, [
        input.once,
      ]);
      if (before.rows[0]) return before.rows[0];
    }
    if (held.state === 'closed' && (!held.aside || held.aside.back))
      await tx.query(`update cases set state = 'open' where id = $1`, [held.id]);
    const last = latest(await facts(tx, held.id)).get(input.name);
    // Worked out again and found the same: what follows stands, nobody is woken for nothing.
    if (last && input.run && !input.anew && isDeepStrictEqual(last.values, input.values)) {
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
    if (held.kind === 'case' && (!held.aside || held.aside.back))
      await signal(tx, { kind: 'news', by: input.by });
    return rows[0]!;
  }
  async function wake(
    tx: Scoped,
    held: { id: string; plan: Record<string, number> },
    name: string,
  ) {
    const all = await facts(tx, held.id);
    const now = latest(all);
    for (const [id, version] of Object.entries(held.plan)) {
      const definition = await definitionOf(tx, id, version);
      const { wake } = definition;
      if (!wake.facts.includes(name)) continue;
      // A result that does not meet the conditions is, for this one, no result.
      const out = new Set<string>();
      for (const fact of new Set((wake.when ?? []).map((c) => c.fact)))
        if (now.has(fact) && !(await meets(tx, wake, fact, now.get(fact)!.values))) out.add(fact);
      const woken = wakeUp(
        wake,
        name,
        all.filter((f) => !out.has(f.name)),
      );
      if (woken) await start(tx, held.id, { id, version, definition }, woken);
    }
  }
  async function start(
    tx: Scoped,
    caseId: string,
    attribution: Taken,
    woken: FactRef[],
    again: { suffix?: string; note?: Run['note']; tired?: boolean } = {},
  ): Promise<void> {
    const { holder, does } = attribution.definition;
    const byAgent = holder.kind === 'agent' ? await agent(tx, holder.id) : null;
    const held = await lockCase(tx, caseId);
    const all = await facts(tx, caseId);
    // Taken up again by someone: it has waited already.
    const due = again.suffix ? null : await dueOf(tx, attribution.definition, woken, all);
    if (due === undefined) return;
    const waits = !!due && due.getTime() > Date.now() && held.kind !== 'trial';
    if (due) {
      const same = await tx.query(
        `select 1 from runs where case_id = $1 and attribution_id = $2 and waited_for = $3
           and state <> 'dropped' limit 1`,
        [caseId, attribution.id, due],
      );
      if (same.rowCount) return;
    }
    const { rows } = await tx.query<Run>(
      `insert into runs (space_id, case_id, attribution_id, attribution_version, agent_id, owner,
         state, woken, note, key, waited_for, not_before)
       values (kete_space(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       on conflict (case_id, key) do nothing returning ${RUN}`,
      [
        caseId,
        attribution.id,
        attribution.version,
        byAgent?.id ?? null,
        byAgent?.owner ?? does?.who ?? null,
        waits ? 'waiting' : byAgent ? 'ready' : 'asked',
        json(woken),
        again.note ? json(again.note) : null,
        wakeKey(attribution.id, woken, again.suffix),
        due,
        waits ? due : null,
      ],
    );
    const run = rows[0];
    if (!run) return;
    if (waits) return signal(tx, { kind: 'due', at: due });
    if (due && held.kind === 'trial')
      await note(
        tx,
        { case: caseId, id: run.id },
        { kind: 'later', body: { at: due, why: attribution.definition.name } },
      );
    await launch(tx, held, run, attribution, again);
  }
  /** Its moment has come, or there was nothing to wait for: it goes to whoever holds it. */
  async function launch(
    tx: Scoped,
    held: Held,
    run: Run,
    attribution: Taken,
    again: { suffix?: string; tired?: boolean } = {},
  ): Promise<void> {
    const { holder } = attribution.definition;
    const caseId = held.id;
    if (holder.kind === 'auto') return doIt(tx, held, run, attribution, { tired: again.tired });
    const byAgent = holder.kind === 'agent' ? await agent(tx, holder.id) : null;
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
    if (again.tired || (!again.suffix && rounds(held, attribution) >= TURNS))
      return trouble(tx, run, 'going_round');
    // Attributions that wake one another without anything new from outside: a person looks.
    const turns = await tx.query<{ n: number }>(
      `select count(*)::int as n from runs where attribution_id = $1 and case_id = $2 and created_at >
         coalesce((select max(at) from facts where case_id = $2 and run_id is null), '-infinity')`,
      [attribution.id, caseId],
    );
    if (!again.suffix && turns.rows[0]!.n > TURNS) return trouble(tx, run, 'going_round');
  }
  /** A person agreed, with what they corrected. */
  async function agreed(tx: Scoped, run: Run, corrected: Values): Promise<void> {
    const held = await lockCase(tx, run.case);
    const version = run.attributionVersion!;
    const definition = await definitionOf(tx, run.attribution!, version);
    await doIt(tx, held, run, { id: run.attribution!, version, definition }, { corrected });
    await moved(tx, run.case);
  }
  /** The moment of a step that waits, or a person who does not wait for it. */
  async function goAhead(tx: Scoped, id: string, { now = false } = {}): Promise<void> {
    const first = await runById(tx, id);
    const held = await lockCase(tx, first.case);
    const run = await runById(tx, id);
    if (run.state !== 'waiting' || (!now && run.notBefore!.getTime() > Date.now())) return;
    const version = run.attributionVersion!;
    const definition = await definitionOf(tx, run.attribution!, version);
    if (!(await stillHolds(tx, run, definition, now))) {
      await tx.query(
        `update runs set state = 'dropped', not_before = null, ended_at = now() where id = $1`,
        [id],
      );
      return moved(tx, held.id);
    }
    await tx.query('update runs set state = $2, not_before = null where id = $1', [
      id,
      definition.holder.kind === 'agent' ? 'ready' : 'asked',
    ]);
    await launch(tx, held, run, { id: run.attribution!, version, definition });
    await moved(tx, held.id);
  }
  /** Takes back what a newer fact made wrong: work to do, questions, actions not yet accepted. */
  async function sweep(tx: Scoped, caseId: string) {
    const all = await runs(tx, caseId);
    const state = standing(await facts(tx, caseId), all);
    const stale = all.filter((r) => r.attribution && state.get(r.id) === 'stale').map((r) => r.id);
    if (!stale.length) return;
    await tx.query(
      `update runs set state = 'dropped', ended_at = now(), token_hash = null
       where id = any($1::uuid[]) and state in ('ready', 'running', 'asked', 'waiting')`,
      [stale],
    );
    await withdraw(tx, 'run_id = any($1::uuid[])', [stale]);
  }
  async function restart(tx: Scoped, run: Run, suffix: string, note: NonNullable<Run['note']>) {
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
           where case_id = $1 and state in ('ready', 'running', 'waiting') and learns is null`,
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
    agreed,
    goAhead,
    skip,
    setCase,
    replan,
  };
}
export type Matters = ReturnType<typeof createMatters>;
