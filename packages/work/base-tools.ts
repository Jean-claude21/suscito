// What one does in the base through tools: the same for an agent at work and for the assistant of a person.
import {
  type Access,
  type Asker,
  type Base,
  type Block,
  type BlockField,
  type Change,
  Condition,
  Freeze,
  Measure,
  ModelFields,
  Part,
  placeBlock,
  restarted,
  READY_BLOCKS,
  Rule,
  Source,
} from '@kete/base';
import { randomUUID } from 'node:crypto';
import type { Actor, Scoped } from '@kete/core';
import { z } from 'zod';
import { read } from './read.ts';
import type { Touched } from './reach.ts';
import { describeModel } from './telling.ts';
import type { Tool, ToolAnswer } from './tools.ts';

const Search = z.object({ text: z.string().min(1).max(200) });
const List = z.object({
  model: z.uuid(),
  where: z.array(Condition).max(40).default([]),
  after: z.string().max(2000).optional(),
});
const Count = z.object({
  model: z.uuid(),
  where: z.array(Condition).max(40).default([]),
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
  blocks: z
    .array(z.string().max(60))
    .max(12)
    .default([])
    .describe('Ready sections, by the id `list_blocks` gives.'),
  language: z
    .enum(['fr', 'en'])
    .default('fr')
    .describe(
      'Of the name of a record and of the labels of the ready sections: the language of the people.',
    ),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .optional()
    .describe('Of the amounts of the ready sections, such as EUR or XOF.'),
  add: z.array(z.record(z.string(), z.unknown())).max(40).default([]),
  settled: Freeze.optional().describe(
    'From which steps a record no longer changes: `field`, a choice; `at`, the steps; `open`, the keys still written then.',
  ),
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
  /** Whom it is written for: what is made is theirs. */
  owner?: string | undefined;
  /** Hears of what was read, before it is given. */
  read?(tx: Scoped, touched: Touched[]): Promise<void>;
  proposed(tx: Scoped, change: Change): Promise<void>;
  /** Hears of what was written at once. */
  written?(tx: Scoped, change: Change): Promise<void>;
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
    name: 'list_blocks',
    description:
      'Lists the ready sections one places in a model: contact details, address, follow-up, period, decision, number, lines with a total, payment, and those of the organisation. Look before `propose_model`.',
    inputSchema: schema(z.object({})),
  },
  {
    name: 'save_record',
    description:
      'Creates a record (give `model`) or completes one (give `record`). Search first, to never make a duplicate. For each value give its source: `read` with `from` and a short `excerpt`, or `deduced`. Leave out what is not known, and what the model works out or fills by itself: the answer tells it. Lines are written whole: give them all, not only the new one.',
    inputSchema: schema(Save),
  },
  {
    name: 'propose_model',
    description:
      'Proposes a new model (give `name`), or new fields and rules on one (give `model`), when something worth keeping has no place or something must stay true. A person decides. Each field: key (a-z, 0-9, _), label, kind (text, number, money with currency, date, choice with options and step true when it says how far the record is, checkbox, link with model, file with pictures true or false, who for a person or an agent, lines with columns, serial with prefix, yearly and digits), section, the title it is shown under, unique true when two records never have the same. A number or an amount may have `calc`: {sum: a key of kind lines, of: a column} or {do: multiply, add or subtract, of: keys and numbers}; columns of lines have it too, with `total` true to add them up. `start` is what it holds at first: {value}, {now: true} for today or whoever writes, or {by: a key of kind link, read: a key of the record it leads to}. `show`, up to three conditions with is equal, not, any, empty or filled, says when it is asked. A field in `add` with the key of one in a ready section changes that one: give only what differs. Each rule: `name`, a sentence for people; `hold`, the conditions that must be true, written as in `list_records`, `than` naming another field to compare with; `when`, the conditions for it to apply.',
    inputSchema: schema(Shape),
  },
];

/** The files joined to a record: kept by the application. */
export type Joined = (
  tx: Scoped,
  record: string,
) => Promise<{ id: string; name: string; type: string }[]>;

export function createBaseTools(base: Base, joined?: Joined) {
  const list = (access: Access) => (access.level === 'read' ? READS : [...READS, ...WRITES]);

  /** Undefined when it is no tool of the base, or not for them. */
  async function call(
    tx: Scoped,
    hand: Hand,
    name: string,
    raw: Record<string, unknown>,
  ): Promise<ToolAnswer | undefined> {
    const { access, actor, via, asker, owner } = hand;
    if (!list(access).some((t) => t.name === name)) return undefined;
    switch (name) {
      case 'describe_models':
        return say((await base.models(tx, access)).map(describeModel));
      case 'search_records': {
        const found = await base.search(tx, access, read(Search, raw).text);
        await hand.read?.(
          tx,
          found.map(({ id, model }) => ({ model, record: id })),
        );
        return say(found);
      }
      case 'list_records': {
        const { model, where, after } = read(List, raw);
        const page = await base.list(tx, access, {
          model,
          where,
          asker,
          limit: 50,
          ...(after ? { after } : {}),
        });
        await hand.read?.(tx, [{ model }]);
        return say({ records: page.records.map(short), next: page.next });
      }
      case 'summarize_records': {
        const asked = read(Count, raw);
        const made = await base.summary(tx, access, { ...asked, asker });
        await hand.read?.(tx, [{ model: asked.model }]);
        return say(made);
      }
      case 'read_record': {
        const entry = await base.get(tx, access, read(Read, raw).record);
        const files = (await joined?.(tx, entry.id)) ?? [];
        await hand.read?.(tx, [{ model: entry.model, record: entry.id }]);
        return say({ ...short(entry), ...(files.length ? { files } : {}) });
      }
      case 'list_blocks':
        return say(
          [...READY_BLOCKS('en'), ...(await base.blocks(tx))].map(
            ({ id, name, about, fields }) => ({
              id,
              name,
              about,
              fields,
            }),
          ),
        );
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
          ...(owner && { owner }),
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
        await hand.written?.(tx, change);
        const [done] = change.effects;
        const now = done?.on === 'record' ? (done.after?.values ?? {}) : {};
        // The answer tells what else it holds.
        if (record && done?.on === 'record') await hand.read?.(tx, [{ model: done.model, record }]);
        // What came or was worked out by itself: it may be said without reading again.
        const own = Object.entries(now).filter(([key]) => !(key in values));
        return say({
          state: 'saved',
          record: record ?? done?.id,
          ...(own.length ? { also_holds: Object.fromEntries(own) } : {}),
        });
      }
      default: {
        const input = read(Shape, raw);
        const old = input.model
          ? (await base.models(tx, access)).find((m) => m.id === input.model)
          : undefined;
        if (input.model ? !old : !input.name)
          return { text: 'Give the id of a model, or the name of a new one.', refused: true };
        const start = old?.fields ?? [
          {
            kind: 'text' as const,
            key: 'title',
            label: input.language === 'fr' ? 'Nom' : 'Name',
            required: true,
          },
        ];
        const known = [...READY_BLOCKS(input.language), ...(await base.blocks(tx))];
        const chosen = input.blocks.map((id) => known.find((b) => b.id === id));
        if (chosen.includes(undefined))
          return { text: 'There is no such ready section: see `list_blocks`.', refused: true };
        const placed: BlockField[] = [];
        const rules = [
          ...(old?.rules ?? []),
          ...input.rules.map((r) => ({ ...r, key: randomUUID() })),
        ];
        // Taken into account when a key is chosen, so that it still says the same field.
        const own = input.add.filter(
          (f) => !start.some((s) => s.key === f.key) && !isIn(chosen, f.key),
        ) as unknown as BlockField[];
        for (const block of chosen) {
          const put = placeBlock([...start, ...own, ...placed], block!, {
            ...(input.currency && { currency: input.currency }),
            newKey: randomUUID,
          });
          placed.push(...put.fields);
          rules.push(...put.rules);
        }
        const changed = (f: { key: string; kind: string }) => {
          const other = input.add.find((a) => a.key === f.key);
          const next = { ...f, ...other };
          // What they say of its beginning is theirs: only what they left out follows.
          return other && !('start' in other) ? restarted(next) : next;
        };
        const fields = read(ModelFields, [
          // Its name may be called otherwise; what is there already does not change.
          ...(old ? start : start.map(changed)),
          ...own,
          ...placed.map(changed),
        ]);
        if (fields.length === old?.fields.length && !input.rules.length && !input.settled)
          return { text: 'Give the fields or the rules to add.', refused: true };
        const freeze = input.settled;
        const change = await base.write(tx, access, {
          actor,
          via,
          reason: input.reason,
          propose: true,
          ops: [
            old
              ? { kind: 'model.update', model: old.id, fields, rules, ...(freeze && { freeze }) }
              : {
                  kind: 'model.create',
                  name: input.name!,
                  description: input.description ?? '',
                  fields,
                  rules,
                  ...(freeze && { freeze }),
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
const isIn = (blocks: (Block | undefined)[], key: unknown) =>
  blocks.some((b) => b?.fields.some((f) => f.key === key));
export type BaseTools = ReturnType<typeof createBaseTools>;
