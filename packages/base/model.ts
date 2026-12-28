// What the base keeps, and how it is held while it changes.
import { isDeepStrictEqual } from 'node:util';
import { type Actor, KeteError, type Scoped } from '@kete/core';
import { z } from 'zod';
import { type Access, hiddenKeys, ownOnly, reachSql, sees, without } from './access.ts';
import { type Freeze, seenFreeze } from './freeze.ts';
import { type Rule, seenRules } from './rules.ts';
import { told } from './shape.ts';
import { type Effect, type ModelState, Op, type RecordState } from './ops.ts';
import { Params } from './query.ts';

export interface Model extends Omit<ModelState, 'freeze'> {
  id: string;
  version: number;
  rules: Rule[];
  freeze?: Freeze | undefined;
}

export interface Entry extends RecordState {
  id: string;
  model: string;
  title: string;
  version: number;
  created: Date;
  updated: Date;
}

export type ChangeState = 'proposed' | 'applied' | 'refused' | 'undone';

export interface Change {
  id: string;
  at: Date;
  state: ChangeState;
  actor: Actor;
  via: string;
  reason: string;
  effects: Effect[];
  decidedBy: Actor | null;
  undoneBy: Actor | null;
}

export type ModelRow = Model & { deleted: boolean };

export type EntryRow = Entry & { deleted: boolean };

export type ChangeRow = Change & { ops: Op[]; position: string };

export const MODEL = `id, name, description, fields, rules, settled as freeze, version, deleted_at is not null as deleted`;

export const ENTRY = `id, model_id as model, title, values, sources, version, created_at as created,
  updated_at as updated, deleted_at is not null as deleted`;

export const CHANGE = `id, position, at, state, actor, via, reason, ops, effects,
  decided_by as "decidedBy", undone_by as "undoneBy"`;

export const publicPart = ({ ops: _, position: __, ...change }: ChangeRow): Change => change;

/** Among the records of these changes, those out of the reach of someone who sees only their own. */
export async function outOfReach(
  tx: Scoped,
  access: Access,
  changes: ChangeRow[],
): Promise<Set<string>> {
  const asked = changes.flatMap((c) =>
    c.effects.flatMap((e) => (e.on === 'record' && ownOnly(access, e.model) ? [e.id] : [])),
  );
  if (!asked.length) return new Set();
  const params = new Params();
  const { rows } = await tx.query<{ id: string }>(
    `select id from records where id = any(${params.add(asked)}::uuid[])
       and not ${reachSql(access, params)}`,
    params.list,
  );
  return new Set(rows.map((r) => r.id));
}

/** A change as this access may read it, or null when nothing in it is theirs to see. */
export function view(row: ChangeRow, access: Access, far = new Set<string>()): Change | null {
  const change = publicPart(row);
  const effects: Effect[] = [];
  for (const e of change.effects) {
    const model = e.on === 'model' ? e.id : e.model;
    if (!sees(access, model) || far.has(e.id)) continue;
    const hidden = hiddenKeys(access, model);
    if (e.on === 'model') {
      const cut = (s: ModelState | null): ModelState | null => {
        if (!s) return null;
        const { freeze: whole, ...rest } = s;
        const freeze = seenFreeze(access, model, whole);
        return {
          ...rest,
          fields: s.fields.filter((f) => !hidden.includes(f.key)).map((f) => told(f, hidden)),
          ...(s.rules && { rules: seenRules(access, model, s.rules) }),
          ...(freeze && { freeze }),
        };
      };
      effects.push({ ...e, before: cut(e.before), after: cut(e.after) });
    } else {
      const cut = (s: RecordState | null) =>
        s && { values: without(s.values, hidden), sources: without(s.sources, hidden) };
      const seen = { ...e, before: cut(e.before), after: cut(e.after) };
      // Only something hidden moved: say nothing, not even that something did.
      if (hidden.length && seen.before && isDeepStrictEqual(seen.before, seen.after)) continue;
      effects.push(seen);
    }
  }
  return effects.length || !change.effects.length ? { ...change, effects } : null;
}

export function parse<S extends z.ZodType>(schema: S, raw: unknown): z.output<S> {
  const read = schema.safeParse(raw);
  if (read.success) return read.data;
  throw new KeteError('bad_request', 400, {
    issues: read.error.issues.slice(0, 20).map((i) => ({ at: i.path.join('.'), what: i.message })),
  });
}

export const lockModel = async (tx: Scoped, access: Access, id: string, hold = true) => {
  const { rows } = await tx.query<ModelRow>(
    `select ${MODEL} from models where id = $1 ${hold ? 'for update' : ''}`,
    [id],
  );
  const model = rows[0];
  if (!model || model.deleted || !sees(access, id)) throw new KeteError('model_unknown', 404);
  return model;
};

export const lockEntry = async (tx: Scoped, access: Access, id: string) => {
  const params = new Params();
  const { rows } = await tx.query<EntryRow>(
    `select ${ENTRY} from records where id = ${params.add(id)}::uuid
       and ${reachSql(access, params)} for update`,
    params.list,
  );
  const entry = rows[0];
  if (!entry || entry.deleted) throw new KeteError('record_unknown', 404);
  return entry;
};

export const upToDate = (version: number, expected: number | undefined) => {
  if (expected !== undefined && expected !== version)
    throw new KeteError('changed_since', 409, { version });
};
