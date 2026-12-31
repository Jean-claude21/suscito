// What a record holds before anyone writes in it, and what it takes from the records it leads to.
import type { Actor, Scoped } from '@kete/core';
import type { Access } from './access.ts';
import type { Column, Field, StoredField } from './fields.ts';
import { readMany } from './reading.ts';
import { comesWhenShown, isShown } from './form.ts';
import type { Sources } from './ops.ts';
import { asField, readValue, type Value, type Values } from './values.ts';

export type Given = Record<string, unknown>;
/** What came by itself. Null: there was something, and there is nothing any more. */
export type Starts = Record<string, Value | null>;

interface Writing {
  access: Access;
  actor: Actor;
  /** The day it is, there. */
  day: string;
  fields: StoredField[];
  given: Given;
  /** Null when the record is being made. */
  current: { values: Values; sources: Sources } | null;
}

const idIn = (field: Field, raw: unknown) => {
  const id = readValue(field, raw);
  return typeof id === 'string' ? id : undefined;
};

/** What each field starts with. Someone's own word always comes first. */
export async function startsOf(
  tx: Scoped,
  { access, actor, day, fields, given, current }: Writing,
): Promise<Starts> {
  const starts: Starts = {};
  const live = fields.filter((f) => !f.archived);
  const found = new Map<string, Values | undefined>();
  for (const f of live) {
    const start = 'start' in f ? f.start : undefined;
    if (!start || f.key in given) continue;
    if ('by' in start) {
      const by = live.find((l) => l.key === start.by);
      if (!by) continue;
      const before = current?.values[by.key];
      const id =
        by.key in given
          ? idIn(by, given[by.key])
          : ((starts[by.key] ?? before) as string | undefined);
      // It follows a new choice, and nothing else: what the other record becomes is its own story.
      if (current && id === before) continue;
      if (current && current.values[f.key] !== undefined && current.sources[f.key]) continue;
      if (id && !found.has(id)) found.set(id, (await readMany(tx, access, [id])).get(id));
      const raw = id ? found.get(id)?.[start.read] : undefined;
      const value = raw === undefined ? undefined : readValue(f, raw);
      if (value !== undefined) starts[f.key] = value;
      else if (current?.values[f.key] !== undefined) starts[f.key] = null;
      continue;
    }
    // With a condition, it waits to be shown.
    if (current || comesWhenShown(f)) continue;
    const one = 'value' in start ? start.value : f.kind === 'date' ? day : actor.id;
    // The application itself is nobody.
    if ('now' in start && f.kind === 'who' && actor.kind === 'system') continue;
    const value = readValue(f, 'multiple' in f && f.multiple && !Array.isArray(one) ? [one] : one);
    if (value !== undefined) starts[f.key] = value;
  }
  return starts;
}

/** The day, or whoever does it, for the fields that take it the moment they show, and not before. */
export function onShown(
  fields: StoredField[],
  before: Values | null,
  after: Values,
  actor: Actor,
  day: string,
): Values {
  const next = { ...after };
  for (const f of fields) {
    if (f.archived || !comesWhenShown(f)) continue;
    if (next[f.key] !== undefined || !isShown(f, next) || (before && isShown(f, before))) continue;
    if (f.kind === 'who' && actor.kind === 'system') continue;
    const one = f.kind === 'date' ? day : actor.id;
    const value = readValue(f, 'multiple' in f && f.multiple ? [one] : one);
    if (value !== undefined) next[f.key] = value;
  }
  return next;
}

const empty = (raw: unknown) => raw === undefined || raw === null || raw === '';

/** Lines whose empty cells take what their own link leads to: the price of the article. */
export async function fillLines(
  tx: Scoped,
  access: Access,
  fields: Field[],
  given: Given,
): Promise<Given> {
  const next = { ...given };
  for (const f of fields) {
    const raw = given[f.key];
    if (f.kind !== 'lines' || !Array.isArray(raw)) continue;
    const pulled = f.columns.filter((c) => c.start);
    if (!pulled.length) continue;
    const lines = raw.map((l) => (l && typeof l === 'object' ? { ...(l as Given) } : l) as Given);
    const idOf = (line: Given, c: Column) => {
      const by = f.columns.find((b) => b.key === c.start!.by);
      return by && line ? idIn(asField(by), line[by.key]) : undefined;
    };
    const wanted = lines.flatMap((l) =>
      pulled.flatMap((c) =>
        l && typeof l === 'object' && empty(l[c.key]) ? (idOf(l, c) ?? []) : [],
      ),
    );
    if (!wanted.length) continue;
    const found = await readMany(tx, access, wanted);
    for (const line of lines)
      for (const c of pulled) {
        if (!line || typeof line !== 'object' || !empty(line[c.key])) continue;
        const read = found.get(idOf(line, c) ?? '')?.[c.start!.read];
        const value = read === undefined ? undefined : readValue(asField(c), read);
        const other =
          c.kind === 'money' &&
          typeof value === 'object' &&
          'currency' in value &&
          value.currency !== c.currency;
        if (value !== undefined && !other) line[c.key] = value;
      }
    next[f.key] = lines;
  }
  return next;
}
