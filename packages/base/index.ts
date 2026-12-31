import { join } from 'node:path';
import type { MigrationSource } from '@kete/core';

export {
  type Access,
  covers,
  hiddenKeys,
  mayWrite,
  narrow,
  ownOnly,
  reachOf,
  seenFields,
  sees,
} from './access.ts';
export { type Base, type BaseOptions, createBase } from './base.ts';
export type { Preview, WriteRequest } from './trying.ts';
export type { Change, ChangeState, Entry, Model } from './model.ts';
export { type Group, type Named, readMany, type SummaryResult } from './reading.ts';
export { everyRecord, ledTo, toCsv } from './export.ts';
export { folded, type Lang, type Names } from './cells.ts';
export { type Brought, Import } from './importing.ts';
export { asJsonSchema } from './describe.ts';
export { type Block, type BlockField, placeBlock, READY_BLOCKS, restarted } from './blocks.ts';
export type { BlockInput } from './own-blocks.ts';
export { derived, isFrozen, isShown, serialOf } from './form.ts';
export type { TakenBack, Version } from './going-back.ts';
export { gatherOf, gathersFrom } from './gather.ts';
export { mayHold } from './shape.ts';
export { Freeze } from './freeze.ts';
export type { Linked } from './linked.ts';
export {
  applyValues,
  exactAmount,
  expected,
  type Line,
  readLines,
  readValue,
  type Value,
  type ValueProblem,
  type Values,
} from './values.ts';
export {
  type Calc,
  canBeUnique,
  Column,
  Field,
  type FieldInput,
  type FieldKind,
  Fields,
  isDerived,
  linksIn,
  type Gather,
  ModelFields,
  type Start,
  type StoredField,
  TITLE,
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
export { Asker, Condition, Counts, Measure, Part, Query, Step, Summary } from './query.ts';

export const BASE_MIGRATIONS: MigrationSource = {
  scope: 'base',
  dir: join(import.meta.dirname, 'migrations'),
};
