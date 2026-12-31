// Takes an application away, and says what stays because the company uses it.
import { KeteError, type Scoped } from '@kete/core';
import type { Engine } from '../../engine.ts';
import { alone, type Made, type MadeKind } from './install.ts';

export interface InstalledApp {
  id: string;
  name: string;
  about: string;
  by: string;
  at: Date;
  counts: Partial<Record<MadeKind, number>>;
}
export interface Removal {
  gone: { kind: MadeKind; name: string }[];
  /** `why`: what keeps it here. */
  stay: { kind: MadeKind; name: string; why: string }[];
}

export async function installed(tx: Scoped): Promise<InstalledApp[]> {
  const { rows } = await tx.query<Omit<InstalledApp, 'counts'> & { made: Made[] }>(
    `select id, name, about, made, installed_by as by, created_at as at from apps
     where gone_at is null order by created_at, id`,
  );
  return rows.map(({ made, ...app }) => {
    const counts: InstalledApp['counts'] = {};
    for (const { kind } of made) counts[kind] = (counts[kind] ?? 0) + 1;
    return { ...app, counts };
  });
}

/** Tries one step on its own: refused, nothing of it stays and the rest goes on. */
async function attempt(tx: Scoped, job: () => Promise<unknown>): Promise<string | null> {
  await tx.query('savepoint one_step');
  try {
    await job();
    await tx.query('release savepoint one_step');
    return null;
  } catch (error) {
    if (!(error instanceof KeteError)) throw error;
    await tx.query('rollback to savepoint one_step');
    return error.code;
  }
}

/** `dry`: says what would happen, and changes nothing. */
export async function removeApp(
  tx: Scoped,
  { base, work, views, files }: Engine,
  id: string,
  by: string,
  { dry }: { dry: boolean },
): Promise<Removal> {
  await alone(tx);
  const { rows } = await tx.query<{ made: Made[]; name: string }>(
    'select made, name from apps where id = $1 and gone_at is null',
    [id],
  );
  if (!rows[0]) throw new KeteError('app_unknown', 404);
  const { made, name: app } = rows[0];
  if (dry) await tx.query('savepoint all_steps');
  const all = { level: 'manage' } as const;
  const who = { id: by, manage: true };
  const result: Removal = { gone: [], stay: [] };
  /** Those still here: what someone removed since is no longer to be spoken of. */
  const each = async (
    kind: MadeKind,
    here: Map<string, string>,
    remove: (id: string) => Promise<unknown>,
  ) => {
    let left = made.filter((m) => m.kind === kind && here.has(m.id));
    for (let before = -1; left.length && before !== left.length;) {
      before = left.length;
      const stay: Made[] = [];
      for (const m of left) {
        const why = await attempt(tx, () => remove(m.id));
        if (!why) result.gone.push({ kind, name: here.get(m.id)! });
        else stay.push(m);
        if (why) reasons.set(m.id, why);
      }
      // One gone may free another.
      left = stay;
    }
    for (const m of left)
      result.stay.push({ kind, name: here.get(m.id)!, why: reasons.get(m.id)! });
  };
  const reasons = new Map<string, string>();
  const named = <T>(list: T[], of: (x: T) => [string, string]) => new Map(list.map(of));

  await each(
    'attribution',
    named(await work.attributions(tx), (a) => [a.id, a.definition.name]),
    (id) => work.removeAttribution(tx, id),
  );
  await each(
    'team',
    named(await work.teams(tx), (t) => [t.id, t.definition.name]),
    async (id) => {
      await work.removeTeam(tx, id);
      await files.clear(tx, { kind: 'team', id });
    },
  );
  await each(
    'agent',
    named(await work.agents(tx), (a) => [a.id, a.definition.name]),
    async (id) => {
      await work.removeAgent(tx, id);
      await files.clear(tx, { kind: 'agent', id });
    },
  );
  const everyones = new Set((await work.skills(tx)).flatMap((s) => (s.everyone ? [s.id] : [])));
  const holders = [...(await work.agents(tx)), ...(await work.teams(tx))];
  await each(
    'skill',
    named(await work.skills(tx), (s) => [s.id, s.name]),
    async (id) => {
      // Given to others since, it is no longer of this application alone.
      if (everyones.has(id) || holders.some((h) => h.definition.skills.includes(id)))
        throw new KeteError('skill_given', 409);
      await work.removeSkill(tx, id);
      await files.clear(tx, { kind: 'skill', id });
    },
  );
  const boards = await views.boards(tx);
  const shown = await views.list(tx, all);
  const still = await work.attributions(tx);
  const tables = named(await base.models(tx, all), (m) => [m.id, m.name]);
  const awaited = (id: string) =>
    still.some(({ definition: { wake, result, does } }) =>
      [
        wake.start?.on === 'record' ? wake.start.model : null,
        does?.kind === 'make' ? does.model : null,
        ...result.fields.map((f) => (f.kind === 'link' ? f.model : null)),
      ].includes(id),
    );
  const drop = (ids: string[]) =>
    base.write(tx, all, {
      actor: { kind: 'person', id: by },
      via: 'app',
      reason: app,
      ops: ids.map((model) => ({ kind: 'model.delete' as const, model })),
    });
  // Together first: those that lead to one another cannot go one by one.
  const own = made.flatMap((m) =>
    m.kind === 'model' && tables.has(m.id) && !awaited(m.id) ? [m.id] : [],
  );
  if (own.length > 1 && !(await attempt(tx, () => drop(own))))
    for (const id of own) {
      result.gone.push({ kind: 'model', name: tables.get(id)! });
      tables.delete(id);
    }
  await each('model', tables, async (id) => {
    if (awaited(id)) throw new KeteError('model_awaited', 409);
    await drop([id]);
  });
  // What shows a model that stays stays with it.
  const models = new Set((await base.models(tx, all)).map((m) => m.id));
  const modelOf = new Map(shown.map((v) => [v.id, v.view.model]));
  const useful = (view: string) => models.has(modelOf.get(view) ?? '');
  const keep = (kept: boolean) => {
    if (kept) throw new KeteError('shows_kept', 409);
  };
  await each(
    'board',
    named(boards, (b) => [b.id, b.name]),
    async (id) => {
      keep(boards.find((b) => b.id === id)!.tiles.some((t) => useful(t.view)));
      await views.removeBoard(tx, who, id);
    },
  );
  await each(
    'view',
    named(shown, (v) => [v.id, v.view.name]),
    async (id) => {
      keep(useful(id));
      await views.remove(tx, who, id);
    },
  );
  if (dry) await tx.query('rollback to savepoint all_steps');
  else await tx.query('delete from apps where id = $1 and gone_at is null', [id]);
  return result;
}
