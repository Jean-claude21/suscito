// What starts an attribution without a message: a record that changes, or the hour.
import { isDeepStrictEqual } from 'node:util';
import { type Change, TITLE, type Values } from '@kete/base';
import { type Actor, KeteError, type Scoped } from '@kete/core';
import { nextTime, type Time } from './clock.ts';
import { HOUR_CAME, RECORD_MOVED } from './domain.ts';
import type { Holders } from './holders.ts';
import type { Matters } from './matters.ts';
import { type Case, type HeldAttribution, type Kit, TURNS } from './model.ts';

/** Beyond, someone is tidying up or filling the base: nobody is called for each one. */
const MANY = 20;

type OfRecord = Extract<Change['effects'][number], { on: 'record' }>;

export function createStarts({
  base,
  attributions,
  openCase,
  lockCase,
  publish,
  start,
  moved,
  signal,
}: Kit & Holders & Matters) {
  /** The matter of this record or of this hour: the one still open, or a new one. */
  async function matter(tx: Scoped, about: string, title: string, by: Actor): Promise<string> {
    const { rows } = await tx.query<{ id: string }>(
      `select id from cases where about = $1 and state = 'open'`,
      [about],
    );
    if (rows[0]) return rows[0].id;
    const made: Case = await openCase(tx, { title, by });
    await tx.query('update cases set about = $2 where id = $1', [made.id, about]);
    return made.id;
  }

  async function begin(
    tx: Scoped,
    held: HeldAttribution,
    input: {
      about: string;
      title: string;
      fact: string;
      values: Values;
      by: Actor;
      once: string;
      outside?: boolean;
      tired?: boolean;
    },
  ): Promise<string> {
    const id = await matter(tx, input.about, input.title, input.by);
    const fact = await publish(tx, {
      case: id,
      name: input.fact,
      values: input.values,
      by: input.by,
      outside: !!input.outside,
      once: input.once,
    });
    await start(tx, id, held, [{ name: fact.name, version: fact.version }], {
      tired: !!input.tired,
    });
    await moved(tx, id);
    return id;
  }

  /** Agents that change what wakes them, one after the other: a person looks, once. */
  async function turnsOf(tx: Scoped, about: string): Promise<number> {
    const { rows } = await tx.query<{ n: number }>(
      `select count(*)::int as n from facts f join cases c on c.id = f.case_id
       where c.about = $1 and c.state = 'open' and f.name = $2 and f.actor ->> 'kind' = 'agent'
         and f.at > greatest(now() - interval '1 hour', coalesce((select max(p.at) from facts p
           where p.case_id = c.id and p.name = $2 and p.actor ->> 'kind' <> 'agent'), '-infinity'))`,
      [about, RECORD_MOVED],
    );
    return rows[0]!.n;
  }

  /** Told of every change of the base, inside its transaction. */
  async function recordsMoved(tx: Scoped, change: Change): Promise<void> {
    // A talk held on a record is called as the record is now.
    const touched = change.effects.flatMap((e) => (e.on === 'record' ? [e.id] : []));
    if (touched.length)
      await tx.query(
        `update cases c set title = left(r.title, 200) from records r
         where c.record_id = r.id and r.id = any($1::uuid[]) and c.title <> left(r.title, 200)`,
        [touched],
      );
    if (change.state !== 'applied' || change.via === 'import') return;
    const records = change.effects.filter((e): e is OfRecord => e.on === 'record' && !!e.after);
    if (!records.length || records.length > MANY) return;
    const watching = (await attributions(tx)).filter(
      (a) => a.enabled && a.definition.wake.start?.on === 'record',
    );
    if (!watching.length) return;
    const models = await base.models(tx, { level: 'manage' });
    for (const { id, model, before, after } of records)
      for (const held of watching) {
        const { wake, holder, name } = held.definition;
        if (wake.start?.on !== 'record' || wake.start.model !== model) continue;
        // What it writes itself is its own work, not news.
        if (holder.id === change.actor.id) continue;
        const { field, where, change: which } = wake.start;
        if (which === 'created' && before) continue;
        const keys = Object.keys({ ...before?.values, ...after!.values }).filter(
          (k) => !isDeepStrictEqual(before?.values[k], after!.values[k]),
        );
        if (field ? !keys.includes(field) : !keys.length) continue;
        const holds = await base
          .matches(tx, { level: 'manage' }, id, where)
          .catch((error: unknown) => {
            // The field it looks at is gone: it waits for nothing any more.
            if (error instanceof KeteError) return false;
            throw error;
          });
        if (!holds) continue;
        const about = `record:${held.id}:${id}`;
        const turns = change.actor.kind === 'agent' ? await turnsOf(tx, about) : 0;
        if (turns > TURNS) continue;
        const found = models.find((m) => m.id === model);
        const title = String(after!.values[TITLE] ?? name);
        await begin(tx, held, {
          about,
          title,
          fact: RECORD_MOVED,
          values: {
            record: id,
            title,
            model: found?.name ?? '',
            model_id: model,
            change: before ? 'changed' : 'created',
            fields: keys.map((k) => found?.fields.find((f) => f.key === k)?.label ?? k),
          },
          by: change.actor,
          once: `${change.id}:${held.id}:${id}`,
          // Written by someone who is nobody here: what it says is information.
          outside: Object.values(after!.sources).some((s) => s.how === 'sent'),
          tired: turns === TURNS,
        });
      }
  }

  /** The hour came. Several missed make one start: what matters is now. */
  async function ring(tx: Scoped, id: string): Promise<Date | null> {
    const { rows } = await tx.query<{ at: Date }>(
      'select at from alarms where attribution_id = $1 for update',
      [id],
    );
    const due = rows[0]?.at;
    if (!due || due.getTime() > Date.now()) return due ?? null;
    const held = (await attributions(tx)).find((a) => a.id === id && a.enabled);
    const time = held?.definition.wake.start;
    if (time?.on !== 'time') {
      await tx.query('delete from alarms where attribution_id = $1', [id]);
      return null;
    }
    const next = nextTime(time, new Date());
    await tx.query('update alarms set at = $2 where attribution_id = $1', [id, next]);
    await atHour(tx, held!, due.toISOString(), { kind: 'system', id: 'clock' });
    return next;
  }
  const atHour = (tx: Scoped, held: HeldAttribution, mark: string, by: Actor) =>
    begin(tx, held, {
      about: `time:${held.id}:${mark}`,
      title: held.definition.name,
      fact: HOUR_CAME,
      values: { at: mark },
      by,
      once: `time:${held.id}:${mark}`,
    });
  /** A person does not wait for the hour. */
  async function startNow(tx: Scoped, id: string, by: Actor): Promise<string> {
    const held = (await attributions(tx)).find((a) => a.id === id);
    if (held?.definition.wake.start?.on !== 'time') throw new KeteError('not_at_a_time', 409);
    return atHour(tx, held, new Date().toISOString(), by);
  }

  /** A person decides of a return: at once, or never. */
  async function goOn(tx: Scoped, caseId: string, run: string, what: 'now' | 'never') {
    await lockCase(tx, caseId);
    const { rows } = await tx.query<{ owner: string }>(
      what === 'now'
        ? `update runs set not_before = null where id = $1 and case_id = $2
             and state = 'ready' and back is not null returning owner`
        : `update runs set state = 'dropped', ended_at = now() where id = $1 and case_id = $2
             and state = 'ready' and back is not null returning owner`,
      [run, caseId],
    );
    if (!rows[0]) throw new KeteError('return_unknown', 404);
    if (what === 'now') await signal(tx, { kind: 'run.ready', owner: rows[0].owner });
    await moved(tx, caseId);
  }

  return { recordsMoved, ring, startNow, goOn };
}
export type Starts = ReturnType<typeof createStarts>;

/** Sets the clock of an attribution, or takes it away. Tells when it rings next. */
export async function setAlarm(tx: Scoped, id: string, time: Time | null): Promise<Date | null> {
  if (!time) {
    await tx.query('delete from alarms where attribution_id = $1', [id]);
    return null;
  }
  const at = nextTime(time, new Date());
  await tx.query(
    `insert into alarms (attribution_id, space_id, at) values ($1, kete_space(), $2)
     on conflict (attribution_id) do update set at = excluded.at`,
    [id, at],
  );
  return at;
}
