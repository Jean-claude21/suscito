import { KeteError } from '@kete/core';
import { type StoredField, TITLE } from './fields.ts';
import { told } from './shape.ts';

/**
 * What someone may do here, worked out by the application (the module knows neither accounts nor
 * roles). `propose` writes nothing: a person decides. A rule on a model narrows the general one.
 */
export interface Access {
  level: 'read' | 'propose' | 'write' | 'manage';
  models?:
    | Record<
        string,
        { see?: boolean | undefined; write?: boolean | undefined; hidden?: string[] | undefined }
      >
    | undefined;
}

export const sees = (access: Access, model: string) => access.models?.[model]?.see !== false;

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

/** Refuses a write that this access does not allow. */
export function requireWrite(access: Access, model: string): void {
  if (!sees(access, model)) throw new KeteError('model_unknown', 404);
  if (access.level === 'read' || access.models?.[model]?.write === false)
    throw new KeteError('not_allowed', 403);
}
