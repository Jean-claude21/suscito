// A step nobody holds: what it would write in the base, read from what woke it.
import { randomUUID } from 'node:crypto';
import {
  type Access,
  applyValues,
  type Base,
  type Entry,
  type Field,
  type Fields,
  isDerived,
  mayHold,
  type Model,
  type OpInput,
  type Source,
  TITLE,
  type Value,
  type Values,
} from '@kete/base';
import { KeteError, type Scoped } from '@kete/core';
import type { z } from 'zod';
import { type Attribution, type Does, type FactRef, type From, MADE } from './domain.ts';
import type { ActionKind, Fact, HeldAttribution, Kit, Run } from './model.ts';

const ALL: Access = { level: 'manage' };
type Asked = z.output<typeof Fields>;
type Line = Record<string, unknown>;

const text = (key: string, long = false): Field =>
  ({ kind: 'text', key, label: key, long, format: 'plain', required: false }) as Field;
/** What a message from outside holds. */
export const MESSAGE_FIELDS: Field[] = [text('from'), text('subject'), text('text', true)];

/** What a result holds, by its name. Undefined when nothing gives it. */
export function fieldsOfFact(
  name: string,
  held: Pick<HeldAttribution, 'definition'>[],
  kinds: Map<string, ActionKind>,
): Field[] | undefined {
  if (name === 'message') return MESSAGE_FIELDS;
  const own = held.find((a) => a.definition.result.fact === name)?.definition.result.fields;
  if (own) return own;
  const kind = [...kinds.values()].find((k) => name.startsWith(`${k.name}_`));
  return kind?.fields;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const wrong = (field: string) => new KeteError('step_wrong', 422, { field });

/** One value as this field takes it, whatever the shape it was read in. */
function fit(to: Field, value: Value | undefined): unknown {
  if (value === undefined) return undefined;
  if (to.kind === 'lines') {
    if (!Array.isArray(value)) return undefined;
    // The columns both have. What is worked out is worked out there.
    const kept = to.columns.filter((c) => !('calc' in c && c.calc)).map((c) => c.key);
    return (value as Line[]).map((l) =>
      Object.fromEntries(Object.entries(l).filter(([k]) => kept.includes(k))),
    );
  }
  if ('multiple' in to && to.multiple) return Array.isArray(value) ? value : [value];
  if (Array.isArray(value)) {
    if (to.kind === 'text') return (value as string[]).join(', ').slice(0, to.long ? 20_000 : 500);
    return value.length === 1 ? value[0] : undefined;
  }
  if (typeof value === 'string') {
    if (to.kind === 'date') return to.time ? value : value.slice(0, 10);
    if (to.kind === 'text' && !to.long) return value.replace(/\s*\n\s*/g, ' ').slice(0, 500);
  }
  return value;
}

/** What a step would write: ready to be shown, corrected, then written. */
export interface Draft {
  ops: OpInput[];
  /** The records it makes or changes. */
  ids: string[];
  /** Something in it was written by someone outside. */
  outside: boolean;
}

export function createDoing({ base, kinds, zoneOf }: Kit) {
  const alive = async (tx: Scoped) =>
    new Map((await base.models(tx, ALL)).map((m) => [m.id, m] as const));
  const live = (m: Model | undefined) => (m?.fields ?? []).filter((f) => !f.archived) as Field[];

  /** The model of the record a step starts from. Undefined when there is none, or several. */
  function modelBefore(
    { wake }: Attribution,
    held: HeldAttribution[],
    passed: string[] = [],
  ): string | undefined {
    const from = new Set<string | undefined>();
    if (wake.start) from.add(wake.start.on === 'record' ? wake.start.model : undefined);
    for (const name of wake.facts) {
      if (passed.includes(name)) continue;
      const before = held.find((a) => a.definition.result.fact === name)?.definition;
      const link = before?.does && before.result.fields.find((f) => f.key === MADE);
      if (link) from.add(link.kind === 'link' && !link.multiple ? link.model : undefined);
      // Someone did it about a record: it is still about this one.
      else from.add(before && modelBefore(before, held, [...passed, name]));
    }
    return from.size === 1 ? [...from][0] : undefined;
  }

  /** Refuses what could never work, and says what the step will give. */
  async function check(
    tx: Scoped,
    definition: Attribution,
    held: HeldAttribution[],
  ): Promise<Asked> {
    const { does, wake } = definition;
    const models = await alive(tx);
    const source = modelBefore(definition, held);
    const from = live(models.get(source ?? ''));
    const { after, when } = wake;
    for (const { fact, ...c } of when) {
      const fields = wake.facts.includes(fact) ? fieldsOfFact(fact, held, kinds) : undefined;
      if (!fields) throw new KeteError('fact_unknown', 404);
      // Asked once now: what cannot be read is refused here.
      await base.holdsOn(tx, fields, {}, [c]);
    }
    if (after?.from !== undefined && from.find((f) => f.key === after.from)?.kind !== 'date')
      throw wrong(after.from);
    if (!does) return definition.result.fields;

    const linked = (key: string): Model => {
      const link = from.find((f) => f.key === key);
      const model = link?.kind === 'link' && !link.multiple ? models.get(link.model) : undefined;
      if (!model) throw source ? wrong(link?.label ?? key) : new KeteError('step_no_record', 422);
      return model;
    };
    const on = (by: string | undefined) => {
      if (!source) throw new KeteError('step_no_record', 422);
      return by === undefined ? from : live(linked(by));
    };
    const target =
      does.kind === 'make'
        ? models.get(does.model)
        : does.by === undefined
          ? models.get(source ?? '')
          : linked(does.by);
    if (!target)
      throw new KeteError(does.kind === 'make' ? 'model_unknown' : 'step_no_record', 422);
    const each = does.kind === 'make' ? does.each : undefined;
    const lines = each && on(each.by).find((f) => f.key === each.lines);
    if (each) {
      if (lines?.kind !== 'lines') throw wrong(each.lines);
      await base.holdsOn(tx, lines.columns as unknown as Field[], {}, each.where);
    }
    for (const [key, value] of Object.entries(does.values)) {
      const to = live(target).find((f) => f.key === key);
      if (!to || isDerived(to)) throw wrong(to?.label ?? key);
      if ('value' in value) {
        if (
          applyValues([{ ...to, show: undefined } as Field], {}, { [key]: value.value }).problems
            .length
        )
          throw wrong(to.label);
        continue;
      }
      if ('day' in value) {
        if (to.kind !== 'date') throw wrong(to.label);
        continue;
      }
      if ('self' in value) {
        if (!source) throw new KeteError('step_no_record', 422);
        if (to.kind !== 'link' || to.model !== source) throw wrong(to.label);
        continue;
      }
      const read =
        'said' in value
          ? wake.facts.includes(value.fact)
            ? fieldsOfFact(value.fact, held, kinds)?.find((f) => f.key === value.said)
            : undefined
          : 'column' in value
            ? lines?.kind === 'lines'
              ? (lines.columns.find((c) => c.key === value.column) as Field | undefined)
              : undefined
            : on(value.by).find((f) => f.key === value.read);
      if (!read || !mayHold(to, read)) throw wrong(to.label);
    }
    if (does.kind === 'make' && !does.agree) {
      const missing = live(target).find(
        (f) =>
          f.required &&
          !isDerived(f) &&
          !f.show &&
          !('start' in f && f.start) &&
          !does.values[f.key],
      );
      if (missing) throw new KeteError('step_incomplete', 422, { field: missing.label });
    }
    return [
      {
        kind: 'link',
        key: MADE,
        label: target.name,
        model: target.id,
        multiple: !!each,
        required: true,
      },
    ] as Asked;
  }

  /** The record it starts from: the one that woke it, or the one that led to what woke it. */
  function sourceOf(woken: FactRef[], facts: Fact[], runs: Run[]): string | null {
    const passed = new Set<string>();
    const from = (list: FactRef[]): string | null => {
      const found = facts.filter((f) =>
        list.some((w) => w.name === f.name && w.version === f.version),
      );
      for (const f of found.reverse()) {
        if (passed.has(f.id)) continue;
        passed.add(f.id);
        const one = f.values[MADE];
        if (typeof one === 'string' && UUID.test(one)) return one;
        const before = f.run && from(runs.find((r) => r.id === f.run)?.woken ?? []);
        if (before) return before;
      }
      return null;
    };
    return from(woken);
  }

  /** What it would write now. Null when there is nothing to do. */
  async function draft(
    tx: Scoped,
    seen: Base,
    does: Does,
    { source, facts }: { source: string | null; facts: Fact[] },
    corrected: Record<string, unknown> = {},
  ): Promise<Draft | null> {
    const models = new Map((await seen.models(tx, ALL)).map((m) => [m.id, m] as const));
    const entries = new Map<string, Entry | null>();
    const entry = async (id: unknown) => {
      if (typeof id !== 'string') return null;
      if (!entries.has(id)) entries.set(id, await seen.get(tx, ALL, id));
      return entries.get(id)!;
    };
    const at = async (by?: string) => {
      const own = await entry(source);
      if (!own) throw new KeteError('record_unknown', 404);
      return by === undefined ? own : entry(own.values[by]);
    };
    const today = new Date().toLocaleDateString('en-CA', { timeZone: await zoneOf(tx, does.who) });
    let outside = false;

    async function valueOf(to: Field, from: From, line?: Line) {
      if ('value' in from) return { value: from.value as unknown };
      if ('self' in from) return { value: fit(to, source ?? undefined) };
      if ('day' in from) {
        const day = new Date(Date.parse(`${today}T00:00:00Z`) + from.day * 86_400_000);
        return { value: day.toISOString().slice(0, 10) };
      }
      if ('column' in from) return { value: fit(to, line?.[from.column] as Value | undefined) };
      if ('said' in from) {
        const fact = facts.findLast((f) => f.name === from.fact);
        // Written by someone who is nobody here: it stays so, wherever it goes.
        const sent = fact?.outside ? ({ how: 'sent' } as const) : undefined;
        return { value: fit(to, fact?.values[from.said]), sent };
      }
      const read = await at(from.by);
      const mark = read?.sources[from.read];
      return {
        value: fit(to, read?.values[from.read]),
        sent: mark?.how === 'sent' ? mark : undefined,
      };
    }
    async function filled(fields: Field[], line?: Line) {
      const values: Record<string, unknown> = {};
      const sources: Record<string, Source> = {};
      for (const to of fields) {
        const from = does.values[to.key];
        if (to.key in corrected) values[to.key] = corrected[to.key];
        else if (from) {
          const { value, sent } = await valueOf(to, from, line);
          // Nothing there: nothing is made of it, and what changes is emptied.
          if (value === undefined && does.kind === 'make') continue;
          values[to.key] = value ?? null;
          if (sent) {
            sources[to.key] = sent;
            outside = true;
          }
        }
      }
      return { values, sources };
    }

    if (does.kind === 'change') {
      const target = await at(does.by);
      if (!target) return null;
      const fields = live(models.get(target.model));
      const op = { kind: 'record.update' as const, record: target.id, ...(await filled(fields)) };
      return { ops: [op], ids: [target.id], outside };
    }
    const fields = live(models.get(does.model));
    const lines: (Line | undefined)[] = [];
    if (does.each) {
      const from = await at(does.each.by);
      const held = live(models.get(from?.model ?? '')).find((f) => f.key === does.each!.lines);
      const all = from?.values[does.each.lines];
      if (held?.kind === 'lines' && Array.isArray(all))
        for (const line of all as Values[])
          if (await base.holdsOn(tx, held.columns as unknown as Field[], line, does.each.where))
            lines.push(line);
    } else lines.push(undefined);
    const ops: OpInput[] = [];
    for (const line of lines)
      ops.push({
        kind: 'record.create',
        id: randomUUID(),
        model: does.model,
        ...(await filled(fields, line)),
      });
    if (!ops.length) return null;
    return { ops, ids: ops.map((op) => (op as { id: string }).id), outside };
  }

  /** What a person may correct before it is written: what is filled, and what must be. */
  async function asks(tx: Scoped, does: Does, { ops }: Draft) {
    const first = ops[0] as { values: Record<string, unknown>; record?: string; model?: string };
    const model = first.model ?? (await base.get(tx, ALL, first.record!)).model;
    const fields = live((await alive(tx)).get(model)).filter(
      (f) =>
        !isDerived(f) &&
        !['lines', 'file'].includes(f.kind) &&
        (does.values[f.key] || (does.kind === 'make' && f.required && !f.show)),
    );
    const one = ops.length === 1;
    return {
      fields: one ? fields.map((f) => ({ ...f, show: undefined, start: undefined })) : [],
      values: one
        ? Object.fromEntries(
            fields.flatMap((f) =>
              first.values[f.key] == null ? [] : [[f.key, first.values[f.key]]],
            ),
          )
        : {},
      step: {
        does: does.kind,
        model,
        ...(first.record && { record: first.record }),
        titles: ops.map((op) => String((op as typeof first).values[TITLE] ?? '')),
      },
    };
  }

  return { check, sourceOf, draft, asks };
}
export type Doing = ReturnType<typeof createDoing>;

/** The steps that led to what is being written in this transaction. */
const chains = new WeakMap<Scoped, string[]>();
export const chainOf = (tx: Scoped): string[] => chains.get(tx) ?? [];
export async function within<T>(tx: Scoped, chain: string[], job: () => Promise<T>): Promise<T> {
  const before = chains.get(tx);
  chains.set(tx, chain);
  try {
    return await job();
  } finally {
    if (before) chains.set(tx, before);
    else chains.delete(tx);
  }
}
