// The first days: what there is to do, what is done, and the example that leaves in one gesture.
import { type Change, isFrozen, type Model } from '@kete/base';
import { KeteError, type Scoped } from '@kete/core';
import type { Engine } from '../../engine.ts';

/** More than that is not a beginning any more. */
const FIRST = 5;
export interface Going {
  key: string;
  title: string;
  say: string;
  to: { do: string; app?: string; model?: string; agent?: string; skill?: string };
}
interface Start {
  model: string;
  name: string;
  first: Going[];
  seen: string[];
  sample: string[];
  closed: boolean;
}

export async function begin(
  tx: Scoped,
  s: Pick<Start, 'model' | 'name' | 'first' | 'sample'> & { by: string },
): Promise<void> {
  await tx.query(
    `insert into company_starts (space_id, model, name, first, sample, begun_by)
     values (kete_space(), $1, $2, $3, $4, $5)
     on conflict (space_id, model) do update set name = excluded.name, first = excluded.first,
       sample = company_starts.sample || excluded.sample, begun_by = excluded.begun_by,
       begun_at = now(), closed_at = null`,
    [s.model, s.name, JSON.stringify(s.first), JSON.stringify(s.sample), s.by],
  );
}

const all = async (tx: Scoped) =>
  (
    await tx.query<Start>(
      `select model, name, first, seen, sample, closed_at is not null as closed
       from company_starts order by begun_at desc`,
    )
  ).rows;

/** What only the records can tell: whether one wrote there oneself. */
async function written(tx: Scoped, models: string[], sample: string[]): Promise<Set<string>> {
  const { rows } = await tx.query<{ id: string }>(
    `select m.id from unnest($1::uuid[]) m(id) where exists (select 1 from records r
       where r.model_id = m.id and r.deleted_at is null and r.id <> all($2::uuid[]))`,
    [models, sample],
  );
  return new Set(rows.map((r) => r.id));
}

/** The last one begun, while it is of use. `can`: what is offered here. */
export async function startOf(tx: Scoped, can: { mail: boolean }) {
  const starts = await all(tx);
  const sample = starts.flatMap((s) => s.sample);
  const alive = await tx.query<{ n: number }>(
    'select count(*)::int as n from records where id = any($1::uuid[]) and deleted_at is null',
    [sample],
  );
  const now = starts.find((s) => !s.closed);
  const first = (now?.first ?? []).filter((f) => f.to.do !== 'mail' || can.mail).slice(0, FIRST);
  const models = first.flatMap((f) => (f.to.do === 'record' && f.to.model ? [f.to.model] : []));
  const own = await written(tx, models, sample);
  const { rows: boxes } = await tx.query(`select 1 from mail_boxes where state = 'on' limit 1`);
  return {
    /** Whether this company ever began from a model. */
    begun: starts.length > 0,
    name: now?.name ?? null,
    first: first.map((f) => ({
      ...f,
      // `machine`: only the account of whoever looks says it.
      done:
        f.to.do === 'record'
          ? own.has(f.to.model ?? '')
          : f.to.do === 'mail'
            ? boxes.length > 0
            : !!now?.seen.includes(f.key),
    })),
    sample: alive.rows[0]!.n,
  };
}
export type StartShown = Awaited<ReturnType<typeof startOf>>;

export const seen = (tx: Scoped, key: string) =>
  tx.query(
    `update company_starts set seen = seen || to_jsonb($1::text)
     where closed_at is null and not seen ? $1`,
    [key],
  );
export const close = (tx: Scoped) =>
  tx.query('update company_starts set closed_at = now() where closed_at is null');

/** The example, and all that came of it since: what leads to one of its records. */
export async function example(tx: Scoped, { base }: Pick<Engine, 'base'>) {
  const sample = (await all(tx)).flatMap((s) => s.sample);
  const ids = sample.length ? await base.hanging(tx, sample) : [];
  const { rows } = await tx.query<{ id: string; title: string; model: string }>(
    `select r.id, r.title, m.name as model from records r
     join models m on m.id = r.model_id where r.id = any($1::uuid[]) order by r.created_at, r.id`,
    [ids],
  );
  return rows.map((r) => ({ ...r, made_up: sample.includes(r.id) }));
}

/** All of it goes together, in one change that can be undone. */
export async function removeExample(
  tx: Scoped,
  { base }: Pick<Engine, 'base'>,
  by: string,
): Promise<Change> {
  const gone = await example(tx, { base });
  if (!gone.length) throw new KeteError('not_found', 404);
  const manage = { level: 'manage' } as const;
  const models = new Map((await base.models(tx, manage)).map((m) => [m.id, m]));
  const ops = [];
  for (const { id } of gone) {
    const entry = await base.get(tx, manage, id);
    const back = thaws(models.get(entry.model)!, entry.values);
    // One that no longer changes is opened again first: here nothing really happened.
    if (back) ops.push({ kind: 'record.update' as const, record: id, values: back });
    ops.push({ kind: 'record.delete' as const, record: id });
  }
  return base.write(tx, manage, {
    actor: { kind: 'person', id: by },
    via: 'import',
    ops,
  });
}
function thaws({ freeze, fields }: Model, values: Parameters<typeof isFrozen>[1]) {
  if (!freeze || !isFrozen(freeze, values)) return null;
  const step = fields.find((f) => f.key === freeze.field);
  const open = step?.kind === 'choice' && step.options.find((o) => !freeze.at.includes(o));
  return open ? { [freeze.field]: open } : null;
}
