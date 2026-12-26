import { join } from 'node:path';
import type { MigrationSource } from '@kete/core';

export { type Access, hiddenKeys, seenFields, sees } from './access.ts';
export {
  type Base,
  type BaseOptions,
  type Change,
  type ChangeState,
  createBase,
  type Entry,
  type Group,
  type Model,
  type Named,
  type SummaryResult,
  type WriteRequest,
} from './base.ts';
export { everyRecord, toCsv } from './export.ts';
export {
  applyValues,
  asJsonSchema,
  exactAmount,
  expected,
  Field,
  type FieldInput,
  type FieldKind,
  Fields,
  ModelFields,
  type StoredField,
  TITLE,
  type Value,
  type ValueProblem,
  type Values,
} from './fields.ts';
export {
  type Effect,
  type ModelState,
  type OpInput,
  type RecordState,
  Source,
  type Sources,
} from './ops.ts';
export { type DayRange, dayRange } from './days.ts';
export { Asker, Condition, Measure, Part, Query, Step, Summary } from './query.ts';

export const BASE_MIGRATIONS: MigrationSource = {
  scope: 'base',
  dir: join(import.meta.dirname, 'migrations'),
};
