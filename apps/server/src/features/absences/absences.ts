// Someone is away: what waits for them goes to whoever stands in, and comes back to them.
import { KeteError, type Scoped } from '@kete/core';
import { type Ask, momentOf, type Work } from '@kete/work';
import { z } from 'zod';

const DAY = 86_400_000;
const Day = z.iso.date();
const Input = z
  .object({
    standIn: z.uuid(),
    /** The first and the last day away, both of them included. */
    from: Day.nullable().default(null),
    until: Day.nullable().default(null),
  })
  .refine(({ from, until }) => !from || !until || until >= from);

export interface Absence {
  id: string;
  person: string;
  standIn: string;
  from: string | null;
  until: string | null;
  beganAt: Date | null;
  endedAt: Date | null;
}
const ABSENCE = `id, account_id as person, stand_in as "standIn", from_day::text as from,
  until_day::text as until, began_at as "beganAt", ended_at as "endedAt"`;

export interface Kit {
  /** Made after this: whoever answers for whom is asked by the work itself. */
  work(): Pick<Work, 'handOver' | 'handBack' | 'decidedFor' | 'requests'>;
  zoneOf(tx: Scoped, person: string): Promise<string>;
  /** Something is to be done then. */
  due(tx: Scoped, at: Date): Promise<unknown>;
  /** Every open screen shows it, and whoever stands in learns of it. */
  moved(tx: Scoped, began?: { absence: Absence; waiting: number }): Promise<void>;
}

/** Whom this person stands in for now. */
export async function stoodFor(tx: Scoped, person: string): Promise<string[]> {
  const { rows } = await tx.query<{ id: string }>(
    `select account_id::text as id from absences
     where stand_in::text = $1 and began_at is not null and ended_at is null`,
    [person],
  );
  return rows.map((r) => r.id);
}

export function createAbsences({ work, zoneOf, due, moved }: Kit) {
  const now = async (tx: Scoped, where: string, given: unknown[]) =>
    (await tx.query<Absence>(`select ${ABSENCE} from absences where ${where} for update`, given))
      .rows;
  const current = async (tx: Scoped, person: string) =>
    (await now(tx, 'account_id = $1 and ended_at is null', [person]))[0];

  /** One step only: a stand-in who is away too still receives it, nobody is left without. */
  async function answersFor(tx: Scoped, person: string): Promise<string> {
    const { rows } = await tx.query<{ to: string }>(
      `select stand_in as to from absences where space_id = kete_space() and account_id::text = $1
         and began_at is not null and ended_at is null`,
      [person],
    );
    return rows[0]?.to ?? person;
  }

  async function begin(tx: Scoped, absence: Absence) {
    await tx.query('update absences set began_at = now() where id = $1', [absence.id]);
    const waiting = await work().handOver(tx, absence.person, absence.standIn);
    await moved(tx, { absence, waiting });
  }
  async function finish(tx: Scoped, absence: Absence) {
    if (absence.beganAt) {
      await work().handBack(tx, absence.person);
      await tx.query('update absences set ended_at = now() where id = $1', [absence.id]);
    } else await tx.query('delete from absences where id = $1', [absence.id]);
    await moved(tx);
  }

  /** Someone is away, or will be. Said again, it is changed. */
  async function set(tx: Scoped, person: string, raw: unknown): Promise<void> {
    const read = Input.safeParse(raw);
    if (!read.success) throw new KeteError('bad_days');
    const { standIn, from, until } = read.data;
    const able = await tx.query(
      `select 1 from members where company_id = kete_space() and account_id = $1 and role <> 'reader'`,
      [standIn],
    );
    if (!able.rowCount || standIn === person) throw new KeteError('bad_replacement', 409);
    const zone = await zoneOf(tx, person);
    const midnight = (day: string, more = 0) =>
      new Date(momentOf(Date.parse(`${day}T00:00:00Z`) + more, zone));
    const ends = until ? midnight(until, DAY) : null;
    if (ends && ends.getTime() <= Date.now()) throw new KeteError('bad_days');
    const begins = from ? midnight(from) : new Date();
    const before = await current(tx, person);
    // Given to someone else meanwhile: it goes through the person it belongs to.
    if (before?.beganAt) await work().handBack(tx, person);
    const { rows } = await tx.query<Absence>(
      `insert into absences (space_id, account_id, stand_in, from_day, until_day, begins_at, ends_at)
       values (kete_space(), $1, $2, $3, $4, $5, $6)
       on conflict (space_id, account_id) where ended_at is null do update set
         stand_in = $2, from_day = $3, until_day = $4, begins_at = $5, ends_at = $6,
         began_at = case when $5 <= now() then absences.began_at end
       returning ${ABSENCE}`,
      [person, standIn, from, until, begins, ends],
    );
    const made = rows[0]!;
    if (begins.getTime() > Date.now()) {
      await due(tx, begins);
      return moved(tx);
    }
    if (ends) await due(tx, ends);
    if (!made.beganAt) return begin(tx, made);
    // Already away: only what changed is told, and what they read afterwards goes back to the start.
    const waiting = await work().handOver(tx, person, standIn);
    await moved(tx, before?.standIn === standIn ? undefined : { absence: made, waiting });
  }
  /** They are back, or will not leave. */
  async function end(tx: Scoped, person: string): Promise<void> {
    const absence = await current(tx, person);
    if (absence) await finish(tx, absence);
  }
  /** Someone can no longer decide, or goes: whoever they stood in for has their own back. */
  async function without(tx: Scoped, person: string, gone: boolean): Promise<void> {
    for (const a of await now(tx, 'stand_in = $1 and ended_at is null', [person]))
      await finish(tx, a);
    // What waited for who leaves stays with whoever has it.
    if (gone) await tx.query('delete from absences where account_id = $1', [person]);
  }

  /** Across companies: those that begin or end now, and when the next one does. */
  async function whenDue(tx: Scoped) {
    const { rows } = await tx.query<{ space: string; id: string }>(
      `select space_id as space, id from absences where ended_at is null
         and ((began_at is null and begins_at <= now()) or ends_at <= now()) limit 500`,
    );
    const next = await tx.query<{ at: Date | null }>(
      `select least(min(begins_at) filter (where began_at is null and begins_at > now()),
         min(ends_at) filter (where ends_at > now())) as at from absences where ended_at is null`,
    );
    return { due: rows, next: next.rows[0]!.at };
  }
  async function turn(tx: Scoped, id: string): Promise<void> {
    const { rows } = await tx.query<Absence & { over: boolean }>(
      `select ${ABSENCE}, coalesce(ends_at <= now(), false) as over from absences
       where id = $1 and ended_at is null and begins_at <= now() for update`,
      [id],
    );
    const absence = rows[0];
    if (!absence) return;
    if (absence.over) await finish(tx, absence);
    else if (!absence.beganAt) await begin(tx, absence);
  }

  /** What each member would say of themselves: who stands in for them, and until when. */
  async function all(tx: Scoped): Promise<Absence[]> {
    const { rows } = await tx.query<Absence>(
      `select ${ABSENCE} from absences where ended_at is null`,
    );
    return rows;
  }
  /** What someone finds when they come: their own absence, those they stand in for, what was decided. */
  async function of(tx: Scoped, person: string) {
    const open = await all(tx);
    const { rows } = await tx.query<Absence>(
      `select ${ABSENCE} from absences where account_id = $1 and ended_at is not null
         and read_at is null order by ended_at desc limit 1`,
      [person],
    );
    const own = open.find((a) => a.person === person) ?? null;
    const last = own ? null : (rows[0] ?? null);
    const told = async <T extends Absence | null>(a: T) =>
      a && {
        ...a,
        decided: a.beganAt ? await work().decidedFor(tx, person, a.beganAt) : ([] as Ask[]),
      };
    return {
      own: await told(own),
      instead: open.filter((a) => a.standIn === person && a.beganAt),
      back: await told(last),
    };
  }
  /** All that was told of before is read with it. */
  const read = (tx: Scoped, person: string) =>
    tx.query(
      `update absences set read_at = now()
       where account_id = $1 and ended_at is not null and read_at is null`,
      [person],
    );

  return { answersFor, set, end, without, whenDue, turn, all, of, read };
}
export type Absences = ReturnType<typeof createAbsences>;
