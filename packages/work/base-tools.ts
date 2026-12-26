// What one does in the base through tools: the same for an agent at work and for the assistant of a person.
import {
  type Access,
  type Asker,
  type Base,
  type Change,
  Condition,
  Measure,
  ModelFields,
  Part,
  Rule,
  Source,
} from '@kete/base';
import { randomUUID } from 'node:crypto';
import type { Actor, Scoped } from '@kete/core';
import { z } from 'zod';
import { read } from './read.ts';
import { describeModel } from './telling.ts';
import type { Tool, ToolAnswer } from './tools.ts';

const Search = z.object({ text: z.string().min(1).max(200) });
const List = z.object({
  model: z.uuid(),
  where: z.array(Condition).max(10).default([]),
  after: z.string().max(2000).optional(),
});
const Count = z.object({
  model: z.uuid(),
  where: z.array(Condition).max(10).default([]),
  measure: Measure.default({ of: 'count' }),
  parts: z.array(Part).max(2).default([]),
});
const Read = z.object({ record: z.uuid() });
const Save = z.object({
  model: z.uuid().optional(),
  record: z.uuid().optional(),
  values: z.record(z.string(), z.unknown()),
  sources: z.record(z.string(), Source).default({}),
  reason: z.string().max(400).default(''),
});
const Shape = z.object({
  model: z.uuid().optional(),
  name: z.string().min(1).max(60).optional(),
  description: z.string().max(400).optional(),
  add: z.array(z.record(z.string(), z.unknown())).max(40).default([]),
  rules: z
    .array(Rule.omit({ key: true }))
    .max(20)
    .default([]),
  reason: z.string().min(1).max(400),
});

export const schema = (of: z.ZodType) => {
  const made = z.toJSONSchema(of, { io: 'input' }) as Record<string, unknown>;
  delete made.$schema;
  return made;
};
export const say = (value: unknown): ToolAnswer => ({ text: JSON.stringify(value) });
const short = (e: { id: string; model: string; values: unknown; sources: unknown }) => ({
  id: e.id,
  model: e.model,
  values: e.values,
  sources: e.sources,
});

/** Who works, what they may do, and what becomes of a change a person must decide. */
export interface Hand {
  access: Access;
  actor: Actor;
  via: string;
  asker: Asker;
  proposed(tx: Scoped, change: Change): Promise<void>;
}

const READS: Tool[] = [
  {
    name: 'describe_models',
    description: 'Lists what the organisation keeps (its models) and their fields.',
    inputSchema: schema(z.object({})),
  },
  {
    name: 'search_records',
    description: 'Finds records of any model by a word they hold, such as a name or an address.',
    inputSchema: schema(Search),
  },
  {
    name: 'list_records',
    description:
      'Lists the records of a model, with conditions on its fields. A date takes a day, or `today`, `week`, `month`, `year` and what is around, such as `today+7`. `me` is you.',
    inputSchema: schema(List),
  },
  {
    name: 'summarize_records',
    description:
      'Counts, adds up or averages the records of a model, shared out by up to two fields (a date by day, week, month, quarter or year). Always use it for a total: never add up a list yourself.',
    inputSchema: schema(Count),
  },
  { name: 'read_record', description: 'Reads one record.', inputSchema: schema(Read) },
];
const WRITES: Tool[] = [
  {
    name: 'save_record',
    description:
      'Creates a record (give `model`) or completes one (give `record`). Search first, to never make a duplicate. For each value give its source: `read` with `from` and a short `excerpt`, or `deduced`. Leave out what is not known.',
    inputSchema: schema(Save),
  },
  {
    name: 'propose_model',
    description:
      'Proposes a new model (give `name`), or new fields and rules on one (give `model`), when something worth keeping has no place or something must stay true. A person decides. Each field: key (a-z, 0-9, _), label, kind (text, number, money, date, choice with options and step true when it says how far the record is, checkbox, link with model, file with pictures true or false, who for a person or an agent), unique true when two records never have the same. Each rule: `name`, a sentence for people; `hold`, the conditions that must be true, written as in `list_records`, `than` naming another field to compare with; `when`, the conditions for it to apply.',
    inputSchema: schema(Shape),
  },
];

export function createBaseTools(base: Base) {
  const list = (access: Access) => (access.level === 'read' ? READS : [...READS, ...WRITES]);

  /** Undefined when it is no tool of the base, or not for them. */
  async function call(
    tx: Scoped,
    hand: Hand,
    name: string,
    raw: Record<string, unknown>,
  ): Promise<ToolAnswer | undefined> {
    const { access, actor, via, asker } = hand;
    if (!list(access).some((t) => t.name === name)) return undefined;
    switch (name) {
      case 'describe_models':
        return say((await base.models(tx, access)).map(describeModel));
      case 'search_records':
        return say(await base.search(tx, access, read(Search, raw).text));
      case 'list_records': {
        const { model, where, after } = read(List, raw);
        const page = await base.list(tx, access, {
          model,
          where,
          asker,
          limit: 50,
          ...(after ? { after } : {}),
        });
        return say({ records: page.records.map(short), next: page.next });
      }
      case 'summarize_records':
        return say(await base.summary(tx, access, { ...read(Count, raw), asker }));
      case 'read_record':
        return say(short(await base.get(tx, access, read(Read, raw).record)));
      case 'save_record': {
        const { model, record, values, sources, reason } = read(Save, raw);
        if (!record === !model)
          return { text: 'Give either `model` or `record`, not both.', refused: true };
        // Unless told otherwise, a program worked it out: nobody is made to have said it.
        const from = Object.fromEntries(
          Object.keys(values).map((key) => [key, sources[key] ?? { how: 'deduced' as const }]),
        );
        const change = await base.write(tx, access, {
          actor,
          via,
          reason,
          ops: [
            record
              ? { kind: 'record.update', record, values, sources: from }
              : { kind: 'record.create', model: model!, values, sources: from },
          ],
        });
        if (change.state === 'proposed') {
          await hand.proposed(tx, change);
          return say({
            state: 'a person will decide, do not ask again',
            record: record ?? null,
          });
        }
        return say({ state: 'saved', record: record ?? change.effects[0]?.id });
      }
      default: {
        const input = read(Shape, raw);
        const old = input.model
          ? (await base.models(tx, access)).find((m) => m.id === input.model)
          : undefined;
        if (input.model ? !old : !input.name)
          return { text: 'Give the id of a model, or the name of a new one.', refused: true };
        const start = old?.fields ?? [{ kind: 'text', key: 'title', label: 'Name' }];
        const added = input.add.filter((f) => !start.some((s) => s.key === f.key));
        const fields = read(ModelFields, [...start, ...added]);
        if (!added.length && !input.rules.length)
          return { text: 'Give the fields or the rules to add.', refused: true };
        const rules = [
          ...(old?.rules ?? []),
          ...input.rules.map((r) => ({ ...r, key: randomUUID() })),
        ];
        const change = await base.write(tx, access, {
          actor,
          via,
          reason: input.reason,
          propose: true,
          ops: [
            old
              ? { kind: 'model.update', model: old.id, fields, rules }
              : {
                  kind: 'model.create',
                  name: input.name!,
                  description: input.description ?? '',
                  fields,
                  rules,
                },
          ],
        });
        await hand.proposed(tx, change);
        return { text: 'Proposed. A person will decide; go on without it.' };
      }
    }
  }
  return { list, call };
}
export type BaseTools = ReturnType<typeof createBaseTools>;
