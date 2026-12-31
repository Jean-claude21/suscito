// How far an agent sees: its own access, within what is allowed to it, and never beyond whoever asks.
import { calledBy } from './read.ts';
import { type Access, covers, narrow, ownOnly, sees } from '@kete/base';
import { KeteError, type Scoped } from '@kete/core';
import type { Holders } from './holders.ts';
import type { Matters } from './matters.ts';
import { type Agent, type Case, json, type Kit, type Limit, type Run } from './model.ts';
import { lastPerson, markSeen, openTalk } from './talks.ts';
import type { Waking } from './waking.ts';

/** Something of the base that was read: all of a model, or one record. */
export interface Touched {
  model: string;
  record?: string | undefined;
}
interface Now {
  run: Run;
  case: Case;
  agent: Agent;
  access: Access;
  asker: string | null;
  present: Awaited<ReturnType<Waking['present']>>;
}
const OPEN: Limit = { access: { level: 'manage' }, cases: 'write' };

/** What an agent may see by itself. */
export async function ownAccess(
  { limits }: Pick<Kit, 'limits'>,
  tx: Scoped,
  { id, definition }: Agent,
): Promise<Access> {
  const limit = (await limits(tx, [id])).get(id) ?? OPEN;
  return narrow(definition.access, limit.access);
}

export function createReach({
  base,
  limits,
  within,
  people,
  lockCase,
  signal,
  present,
}: Kit & Holders & Matters & Waking) {
  /** Whom it works for in a talk: whoever asked, or the person it is alone with. */
  async function askerOf(tx: Scoped, run: Run, held: Case): Promise<string | null> {
    if (held.kind !== 'talk') return null;
    const persons = held.members.filter((m) => m.kind === 'person');
    return (
      run.asker ??
      (await lastPerson(tx, held.id, run.thread)) ??
      (persons.length === 1 ? persons[0]!.id : null)
    );
  }
  /** What this agent sees by itself, or for this person: what both may. */
  async function together(tx: Scoped, agent: Agent, asker: string | null) {
    const far = await limits(tx, [agent.id, ...(asker ? [asker] : [])]);
    const mine = narrow(agent.definition.access, (far.get(agent.id) ?? OPEN).access);
    const limit = asker ? (far.get(asker) ?? OPEN) : null;
    return {
      access: limit ? narrow(mine, limit.access) : mine,
      cases: limit?.cases ?? ('write' as const),
    };
  }
  const accessTogether = async (tx: Scoped, agent: Agent, asker: string | null) =>
    (await together(tx, agent, asker)).access;
  async function reachOfRun(tx: Scoped, run: Run, held: Case, agent: Agent) {
    const asker = await askerOf(tx, run, held);
    const far = await together(tx, agent, asker);
    /** What the application narrows here. */
    const bounds = await within(tx, held);
    const access = bounds?.access ? narrow(far.access, bounds.access) : far.access;
    return { asker, ...far, access, bounds };
  }

  /** The people who read this talk: those who are in it, or on a record, all who see the record. */
  async function readers(tx: Scoped, { members, record }: Case, but: string | null) {
    const ids = record
      ? ((await people?.(tx)) ?? []).map((p) => p.id)
      : members.flatMap((m) => (m.kind === 'person' ? [m.id] : []));
    const others = ids.filter((id) => id !== but);
    const far = await limits(tx, others);
    const all = others.map((id) => ({ id, access: far.get(id)?.access ?? OPEN.access }));
    if (!record) return all;
    const kept: typeof all = [];
    for (const one of all) if (await reads(tx, one.access, record)) kept.push(one);
    return kept;
  }
  /** Who may hear an agent while it writes there. */
  const hearers = async (tx: Scoped, talk: Case) =>
    (await readers(tx, talk, null)).map(({ id }) => id);
  const reads = (tx: Scoped, access: Access, record: string) =>
    base.get(tx, access, record).then(
      () => true,
      (error: unknown) => {
        if (error instanceof KeteError) return false;
        throw error;
      },
    );
  async function mayRead(tx: Scoped, access: Access, used: Access, { model, record }: Touched) {
    if (covers(access, used, model)) return true;
    // One of theirs, among those they do not all see.
    if (!record || !sees(access, model) || !ownOnly(access, model)) return false;
    const whole = { ...access, models: { ...access.models, [model]: { hidden: undefined } } };
    return covers(whole, used, model) && (await reads(tx, access, record));
  }

  /**
   * To call before an agent is given what it read. When someone who reads this talk may not see it,
   * the rest of its work goes to whoever asked, alone: words, tables, files and questions follow the
   * run. Those who stay only learn that. Tells whether it went aside.
   */
  async function reveal(tx: Scoped, now: Now, touched: Touched[]): Promise<boolean> {
    if (now.case.kind !== 'talk' || now.case.agent) return false;
    const other = touched.filter((t) => !t.record || t.record !== now.case.record);
    if (!other.length) return false;
    const there = await readers(tx, now.case, now.asker);
    const closed = new Set<string>();
    for (const t of other)
      for (const { access } of there)
        if (!(await mayRead(tx, access, now.access, t))) closed.add(t.model);
    if (!closed.size) return false;
    if (!now.asker) throw new KeteError('not_for_all_here', 403);
    await aside(tx, now, now.asker, [...closed]);
    return true;
  }
  async function aside(tx: Scoped, now: Now, asker: string, models: string[]) {
    const { run, agent, case: group } = now;
    const me = { kind: 'agent', id: agent.id } as const;
    const them = { kind: 'person', id: asker } as const;
    const { rows } = await tx.query<{ text: string }>(
      `select text from messages where case_id = $1 and actor ->> 'id' = $2 and text <> ''
         and (thread is not distinct from $3 or id = $3) order by position desc limit 1`,
      [group.id, asker, run.thread],
    );
    const text = rows[0]?.text ?? '';
    const talk = await openTalk(tx, { by: them, with: [me], title: calledBy(text) });
    // Their question comes with it: the answer is read by itself, whenever it is read again.
    if (text)
      await tx.query(
        `insert into messages (space_id, case_id, actor, text) values (kete_space(), $1, $2, $3)`,
        [talk, json(them), text],
      );
    await markSeen(tx, talk, asker);
    await tx.query(
      `insert into messages (space_id, case_id, actor, text, run_id, aside, thread)
       values (kete_space(), $1, $2, '', $3, $4, $5)`,
      [group.id, json(me), run.id, json({ talk, to: asker, models }), run.thread],
    );
    await tx.query(
      `update runs set case_id = $2, aside_of = $3, must = true, asker = $4, thread = null where id = $1`,
      [run.id, talk, group.id, asker],
    );
    Object.assign(run, { case: talk, asideOf: group.id, thread: null, must: true, asker });
    now.case = await lockCase(tx, talk);
    now.present = await present(tx, now.case.members);
    await tx.query('update cases set moved_at = now() where id = any($1::uuid[])', [
      [group.id, talk],
    ]);
    for (const id of [group.id, talk]) await signal(tx, { kind: 'case.moved', case: id });
  }
  return { reachOfRun, reveal, accessTogether, hearers };
}
export type Reach = ReturnType<typeof createReach>;
