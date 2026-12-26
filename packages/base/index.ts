import { join } from 'node:path';
import type { MigrationSource } from '@kete/core';

export { type Access, hiddenKeys, seenFields, sees } from './access.ts';
export { type Base, type BaseOptions, createBase } from './base.ts';
export type { Preview, WriteRequest } from './trying.ts';
export type { Change, ChangeState, Entry, Model } from './model.ts';
export type { Group, Named, SummaryResult } from './reading.ts';
export { everyRecord, toCsv } from './export.ts';
export {
  applyValues,
  asJsonSchema,
  canBeUnique,
  exactAmount,
  expected,
  readValue,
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
  type Op,
  type OpInput,
  type RecordState,
  Source,
  type Sources,
} from './ops.ts';
export { type Breaches, Rule, Rules } from './rules.ts';
export { type DayRange, dayRange } from './days.ts';
export { Asker, Condition, Measure, Part, Query, Step, Summary } from './query.ts';

export const BASE_MIGRATIONS: MigrationSource = {
  scope: 'base',
  dir: join(import.meta.dirname, 'migrations'),
};
