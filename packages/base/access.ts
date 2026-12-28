import { KeteError } from '@kete/core';
import { type StoredField, TITLE } from './fields.ts';
import type { Params } from './query.ts';
import { told } from './shape.ts';

/** What one may do with a model. Nothing said: all that the level allows. */
export interface May {
  see?: boolean | undefined;
  write?: boolean | undefined;
  /** Only their own records: those made by them or for them, and those that name them. */
  own?: boolean | undefined;
  hidden?: string[] | undefined;
}
/**
 * What someone may do here, worked out by the application (the module knows neither accounts nor
 * roles). `propose` writes nothing: a person decides. A rule on a model narrows the general one.
 */
export interface Access {
  level: 'read' | 'propose' | 'write' | 'manage';
  /** Who `own` speaks of. */
  me?: string | undefined;
  models?: Record<string, May> | undefined;
  /** For the models that are not named above, those to come included. */
  rest?: Omit<May, 'hidden'> | undefined;
}
const LEVELS: Access['level'][] = ['read', 'propose', 'write', 'manage'];

const rule = (access: Access, model: string): May | undefined =>
  access.models?.[model] ?? access.rest;
export const sees = (access: Access, model: string) => rule(access, model)?.see !== false;
export const ownOnly = (access: Access, model: string) => !!rule(access, model)?.own;

export const hiddenKeys = (access: Access, model: string): string[] =>
  (access.models?.[model]?.hidden ?? []).filter((key) => key !== TITLE);

/** The live fields someone sees. A hidden field does not exist for them: not even its name leaks. */
export const seenFields = (access: Access, model: string, fields: StoredField[]) => {
  const hidden = hiddenKeys(access, model);
  return fields.filter((f) => !f.archived && !hidden.includes(f.key)).map((f) => told(f, hidden));
};

export function without<T>(map: Record<string, T>, keys: string[]): Record<string, T> {
  if (!keys.length) return map;
  return Object.fromEntries(Object.entries(map).filter(([key]) => !keys.includes(key)));
}

/** Whether this access writes in a model, at least in one's own records. */
export const mayWrite = (access: Access, model: string) =>
  sees(access, model) && access.level !== 'read' && rule(access, model)?.write !== false;
/** Refuses a write that this access does not allow. */
export function requireWrite(access: Access, model: string): void {
  if (!sees(access, model)) throw new KeteError('model_unknown', 404);
  if (!mayWrite(access, model)) throw new KeteError('not_allowed', 403);
}

/** What two accesses have in common: whoever asks through another never gets more than either. */
export function narrow(a: Access, b: Access): Access {
  const join = (x: May = {}, y: May = {}): May => {
    // Two people's own records have nothing sure in common.
    const apart = !!x.own && !!y.own && a.me !== b.me;
    const hidden = [...new Set([...(x.hidden ?? []), ...(y.hidden ?? [])])];
    return {
      ...((x.see === false || y.see === false || apart) && { see: false }),
      ...((x.write === false || y.write === false) && { write: false }),
      ...((x.own || y.own) && { own: true }),
      ...(hidden.length && { hidden }),
    };
  };
  const ids = new Set([...Object.keys(a.models ?? {}), ...Object.keys(b.models ?? {})]);
  return {
    level: LEVELS[Math.min(LEVELS.indexOf(a.level), LEVELS.indexOf(b.level))]!,
    me: a.me ?? b.me,
    models: Object.fromEntries([...ids].map((id) => [id, join(rule(a, id), rule(b, id))])),
    rest: join(a.rest, b.rest),
  };
}

/** Whether all that `used` shows of a model may also be seen by this one. */
export function covers(access: Access, used: Access, model: string): boolean {
  if (!sees(access, model)) return false;
  if (ownOnly(access, model) && !(ownOnly(used, model) && used.me === access.me)) return false;
  const out = hiddenKeys(used, model);
  return hiddenKeys(access, model).every((key) => out.includes(key));
}

/** How far an access goes among the records, as `kete_reaches` reads it. Null: everywhere. */
export function reachOf(access: Access): string | null {
  const say = (may: May | undefined) =>
    may?.see === false ? 'none' : may?.own ? 'own' : ('all' as const);
  const models = Object.entries(access.models ?? {}).map(([id, may]) => [id, say(may)] as const);
  const rest = say(access.rest);
  if (rest === 'all' && models.every(([, how]) => how === 'all')) return null;
  return JSON.stringify({ me: access.me ?? null, rest, models: Object.fromEntries(models) });
}
/** The records within reach, as SQL. `of`: the table, when several are read. */
export function reachSql(access: Access, params: Params, of = ''): string {
  const reach = reachOf(access);
  return reach === null
    ? 'true'
    : `kete_reaches(${params.add(reach)}::jsonb, ${of}model_id, ${of}values, ${of}made_by)`;
}
