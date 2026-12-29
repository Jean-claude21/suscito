// A table someone brings in: what each line would do, then the same thing done.
import { KeteError, type Scoped } from '@kete/core';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { type Access, hiddenKeys, mayWrite, reachSql, requireWrite } from './access.ts';
import { folded, type Misread, type Names, readCell, writtenIn } from './cells.ts';
import { canBeUnique, type Field, isDerived, type StoredField, TITLE } from './fields.ts';
import { isFrozen } from './form.ts';
import { type Change, ENTRY, type EntryRow, parse } from './model.ts';
import type { OpInput } from './ops.ts';
import { Params } from './query.ts';
import { models as seenModels } from './reading.ts';
import { SHEET } from './sheet.ts';
import type { Preview, WriteRequest } from './trying.ts';
import { applyValues, type Value, type Values } from './values.ts';

const Column = z.object({
  /** The field it fills. */
  field: z.string().max(40),
  days: z.enum(['dmy', 'mdy']).optional(),
  decimal: z.enum([',', '.']).optional(),
});
export const Import = z.object({
  /** What each column fills; null: nothing. */
  columns: z.array(Column.nullable()).min(1).max(SHEET.columns),
  rows: z
    .array(z.array(z.string().max(SHEET.cell)).max(SHEET.columns))
    .min(1)
    .max(SHEET.rows),
  /** Where each row stands in its file. */
  lines: z.array(z.number().int()).max(SHEET.rows),
  /** How a record already there is recognised. Without it, every line is a new one. */
  by: z.string().max(40).optional(),
  /** Those already there are brought up to date; or left as they are. */
  over: z.boolean().default(true),
  lang: z.enum(['fr', 'en']).default('en'),
  days: z.enum(['dmy', 'mdy']).default('dmy'),
  /** What is missing is made: options of a choice, linked records. */
  adds: z.boolean().default(false),
});
export type Import = z.input<typeof Import>;

export interface Wrong {
  /** In the file, the first being 1. */
  line: number;
  why: Misread | 'required' | 'frozen' | 'refused' | 'twice';
  field?: string;
  what?: string;
  /** What the refusal says more, when the table refused. */
  details?: Record<string, unknown>;
  /** The whole line stays out; else only this cell. */
  out?: boolean;
}
export interface Brought {
  made: number;
  changed: number;
  same: number;
  /** Recognised, and left as they are because that was asked. */
  left: number;
  wrong: Wrong[];
  /** All of what is wrong, when only a part of it is told. */
  wrongs: number;
  /** What nobody made yet. `may`: whoever asks could make it. */
  missing: {
    field: string;
    label: string;
    names: string[];
    may: boolean;
    kind: 'choice' | 'link';
  }[];
  /** The lines that stay out, all of them. */
  skip: number[];
  /** How each column is read, and its first value once read. */
  columns: ({
    days?: string | undefined;
    decimal?: string | undefined;
    unsure?: boolean | undefined;
    sample?: Value;
  } | null)[];
}
interface Line {
  row: number;
  op: OpInput;
  kind: 'made' | 'changed';
}

const TOLD = 200;
/** What a column may fill. A number given by itself only tells which record it is. */
export const fillable = (f: Field) =>
  !['file', 'lines'].includes(f.kind) && (!isDerived(f) || f.kind === 'serial');
/** What tells one record from another. */
export const recognises = (f: Field) => canBeUnique(f) || f.kind === 'serial';

const textOf = (v: Value) => (typeof v === 'object' ? JSON.stringify(v) : String(v));
const formOf = (f: Field) =>
  f.kind === 'number' ? 'number' : f.kind === 'text' && f.format === 'phone' ? 'phone' : 'text';

export function createImporting({
  write,
  preview,
}: {
  write(tx: Scoped, access: Access, request: WriteRequest): Promise<Change>;
  preview(tx: Scoped, access: Access, request: WriteRequest): Promise<Preview>;
}) {
  /** The records that bear these names, whatever their accents. */
  async function titled(tx: Scoped, access: Access, model: string, names: string[]) {
    const params = new Params();
    const { rows } = await tx.query<{ n: string; id: string }>(
      `select w.n, r.id from unnest(${params.add(names)}::text[]) w(n)
         join records r on kete_fold(r.title) = kete_fold(w.n)
       where r.model_id = ${params.add(model)} and r.deleted_at is null
         and ${reachSql(access, params, 'r.')}`,
      params.list,
    );
    const found = new Map<string, string[]>();
    for (const { n, id } of rows) found.set(n, [...(found.get(n) ?? []), id]);
    return found;
  }
  /** The records there, by the value they are recognised by. */
  async function known(tx: Scoped, access: Access, model: string, by: Field, texts: string[]) {
    const params = new Params();
    const form = params.add(formOf(by));
    const same = (what: string) => `kete_fold(kete_same(${what}, ${form}::text))`;
    const { rows } = await tx.query<EntryRow & { n: string }>(
      `select w.n, r.* from unnest(${params.add(texts)}::text[]) w(n)
         join (select ${ENTRY}, made_by, model_id from records
               where model_id = ${params.add(model)} and deleted_at is null
                 and values ? ${params.add(by.key)}::text) r
         on ${same(`r.values ->> ${params.add(by.key)}::text`)} = ${same('w.n')}
       where ${reachSql(access, params, 'r.')}`,
      params.list,
    );
    const found = new Map<string, EntryRow[]>();
    for (const { n, ...r } of rows) found.set(n, [...(found.get(n) ?? []), r]);
    return found;
  }

  async function plan(
    tx: Scoped,
    access: Access,
    id: string,
    given: z.output<typeof Import>,
    who: Names['who'],
  ) {
    requireWrite(access, id);
    const seen = await seenModels(tx, access);
    const model = seen.find((m) => m.id === id);
    if (!model) throw new KeteError('model_unknown', 404);
    const live = model.fields.filter((f) => !f.archived);
    const fieldOf = (key: string) => {
      const f = live.find((f) => f.key === key);
      if (!f || !fillable(f)) throw new KeteError('unknown_field', 400, { key });
      return f;
    };
    const columns = given.columns.map((c) => c && { ...c, to: fieldOf(c.field) });
    const keys = columns.flatMap((c) => c?.field ?? []);
    if (new Set(keys).size !== keys.length) throw new KeteError('column_twice', 422);
    const by = given.by === undefined ? undefined : fieldOf(given.by);
    if (by && (!recognises(by) || !keys.includes(by.key)))
      throw new KeteError('unknown_field', 400, { key: by.key });

    const texts = columns.map((_, i) => given.rows.flatMap((r) => r[i]?.trim() || []));
    const ways = columns.map((c, i) =>
      c ? { ...writtenIn(c.to, texts[i]!, given.lang, given.days), ...pickWay(c) } : null,
    );
    const names: Names = { links: new Map(), who };
    const manages = access.level === 'manage' && !hiddenKeys(access, id).length;
    const missing: Brought['missing'] = [];
    const first: OpInput[] = [];
    let fields: StoredField[] = model.fields;
    /** Those linked to, made only with the line that needs them. */
    const born = new Map<string, OpInput>();
    for (const [i, c] of columns.entries()) {
      if (!c) continue;
      const f = c.to;
      if (f.kind === 'link') {
        const parts = texts[i]!.flatMap((t) => (f.multiple ? [t, ...t.split(/[,;\n]/)] : [t]));
        const asked = [...new Set(parts.map(folded).filter(Boolean))];
        const all = names.links.get(f.model) ?? new Map<string, string[]>();
        for (const [n, ids] of await titled(tx, access, f.model, asked)) all.set(n, ids);
        names.links.set(f.model, all);
        const alone = texts[i]!.flatMap((t) =>
          f.multiple && !all.has(folded(t)) ? t.split(/[,;\n]/) : [t],
        ).map((t) => t.trim());
        const lost = distinct(alone).filter((t) => !all.has(folded(t)));
        const other = seen.find((m) => m.id === f.model);
        // A record that asks for more than a name is not made in passing.
        const may =
          !!other &&
          mayWrite(access, f.model) &&
          other.fields.every((x) => x.archived || !x.required || x.key === TITLE);
        if (lost.length) missing.push(lack(f, 'link', lost, may));
        if (given.adds && may)
          for (const name of lost.filter((n) => n.length <= 500)) {
            const made = randomUUID();
            all.set(folded(name), [made]);
            born.set(made, {
              kind: 'record.create',
              id: made,
              model: f.model,
              values: { [TITLE]: name },
            });
          }
      }
      if (f.kind === 'choice') {
        const has = (t: string) => f.options.some((o) => folded(o) === folded(t));
        const alone = texts[i]!.flatMap((t) => (f.multiple && !has(t) ? t.split(/[,;\n]/) : [t]));
        const lost = distinct(alone.map((t) => t.trim())).filter((t) => !has(t) && t.length <= 60);
        const may = manages && f.options.length + lost.length <= 60;
        if (lost.length) missing.push(lack(f, 'choice', lost, may));
        if (given.adds && may && lost.length) {
          const wider = { ...f, options: [...f.options, ...lost] };
          fields = fields.map((x) => (x.key === f.key ? wider : x));
          c.to = wider;
        }
      }
    }
    if (fields !== model.fields)
      first.push({ kind: 'model.update', model: id, fields: fields.filter((f) => !f.archived) });

    const wrong: Wrong[] = [];
    const samples: (Value | undefined)[] = columns.map(() => undefined);
    const read = given.rows.map((row, r) => {
      const values: Values = {};
      let key: string | undefined;
      for (const [i, c] of columns.entries()) {
        // What an export had defused is what it was.
        const text = row[i]?.trim().replace(/^'(?=[=@+-])/, '');
        if (!c || !text) continue;
        if (c.to.kind === 'serial') {
          if (c.to === by) key = text;
          samples[i] ??= text;
          continue;
        }
        const cell = readCell(c.to, text, ways[i]!, names);
        if ('wrong' in cell) {
          const { wrong: why, what = text } = cell;
          wrong.push({ line: given.lines[r]!, why, field: c.to.label, what: what.slice(0, 80) });
          continue;
        }
        samples[i] ??= cell.value;
        values[c.field] = cell.value;
        if (c.to === by) key = textOf(cell.value);
      }
      return { r, values, key };
    });
    const there = by
      ? await known(tx, access, id, by, distinct(read.flatMap(({ key }) => key ?? [])))
      : new Map<string, EntryRow[]>();
    const now = fields.filter((f) => !f.archived);
    const counts = { made: 0, changed: 0, same: 0, left: 0 };
    const lines: Line[] = [];
    /** What this very file already said of a record. */
    const said = new Set<string>();
    for (const { r, values, key } of read) {
      const line = given.lines[r]!;
      const out = (why: Wrong['why'], more: Partial<Wrong> = {}) =>
        void wrong.push({ line, why, out: true, ...more });
      const same = key === undefined ? undefined : folded(key);
      if (same !== undefined && said.has(same)) {
        out('twice', { what: key! });
        continue;
      }
      const found = key === undefined ? [] : (there.get(key) ?? []);
      if (found.length > 1) {
        out('several', { field: by!.label, what: key! });
        continue;
      }
      const old = found[0];
      if (old && !given.over) counts.left++;
      if (same !== undefined) said.add(same);
      if (old && !given.over) continue;
      const patch = old
        ? Object.fromEntries(
            Object.entries(values).filter(([k, v]) => !isDeepStrictEqual(v, old.values[k])),
          )
        : values;
      if (old && !Object.keys(patch).length) {
        counts.same++;
        continue;
      }
      const open = model.freeze?.open ?? [];
      if (
        old &&
        isFrozen(model.freeze, old.values) &&
        Object.keys(patch).some((k) => !open.includes(k))
      ) {
        out('frozen', { what: old.title });
        continue;
      }
      const { problems } = applyValues(now, old?.values ?? {}, patch, !old);
      const short = problems.filter((p) => p.code === 'required' && !startsAlone(now, p.key));
      if (short[0]) {
        out('required', { field: now.find((f) => f.key === short[0]!.key)?.label ?? '' });
        continue;
      }
      const needed = Object.values(patch).flatMap((v) =>
        [v]
          .flat()
          .flatMap((x): string | never[] => (typeof x === 'string' && born.has(x) ? x : [])),
      );
      counts[old ? 'changed' : 'made']++;
      lines.push({
        row: r,
        kind: old ? 'changed' : 'made',
        op: old
          ? { kind: 'record.update', record: old.id, values: patch }
          : { kind: 'record.create', model: id, values: patch },
      });
      // Written before the lines that name them.
      for (const one of needed) {
        first.push(born.get(one)!);
        born.delete(one);
      }
    }
    wrong.sort((a, b) => a.line - b.line);
    const brought: Brought = {
      ...counts,
      wrong,
      wrongs: wrong.length,
      skip: wrong.flatMap((w) => (w.out ? w.line : [])),
      missing,
      columns: ways.map(
        (w, i) => w && { ...w, ...(samples[i] !== undefined && { sample: samples[i] }) },
      ),
    };
    return { brought, first, lines };
  }
  const short = (b: Brought): Brought => ({ ...b, wrong: b.wrong.slice(0, TOLD) });

  /** What would be done, and what cannot be read. Nothing is written. */
  async function look(tx: Scoped, access: Access, model: string, raw: Import, who: Names['who']) {
    return short((await plan(tx, access, model, parse(Import, raw), who)).brought);
  }

  /** Does it, a few lines at a time. A line the table refuses stays out, and says so. */
  async function bring(
    tx: Scoped,
    access: Access,
    model: string,
    raw: Import,
    who: Names['who'],
    request: Pick<WriteRequest, 'actor' | 'reason' | 'once'>,
  ): Promise<Brought & { change?: string }> {
    const input = parse(Import, raw);
    const { brought, first, lines } = await plan(tx, access, model, input, who);
    const asked = (ops: OpInput[]): WriteRequest => ({ ...request, via: 'import', ops });
    if (!first.length && !lines.length) return short(brought);
    const all = (some: Line[]) => [...first, ...some.map((l) => l.op)];
    try {
      await tx.query('savepoint brought');
      const change = await write(tx, access, asked(all(lines)));
      await tx.query('release savepoint brought');
      return { ...short(brought), change: change.id };
    } catch (error) {
      if (!(error instanceof KeteError)) throw error;
      await tx.query('rollback to savepoint brought');
      // Which one: each is tried alone, and the others go in.
      const kept: Line[] = [];
      for (const line of lines)
        try {
          await preview(tx, access, asked(all([line])));
          kept.push(line);
        } catch (refusal) {
          if (!(refusal instanceof KeteError)) throw refusal;
          brought[line.kind]--;
          brought.wrongs++;
          brought.skip.push(input.lines[line.row]!);
          brought.wrong.push({
            line: input.lines[line.row]!,
            why: 'refused',
            what: refusal.code,
            ...(refusal.details && { details: refusal.details }),
            out: true,
          });
        }
      if (!first.length && !kept.length) return short(brought);
      const change = await write(tx, access, asked(all(kept)));
      return { ...short(brought), change: change.id };
    }
  }
  return { look, bring };
}

const pickWay = ({ days, decimal }: z.output<typeof Column>) => ({
  ...(days && { days, unsure: undefined }),
  ...(decimal && { decimal }),
});
const lack = (f: Field, kind: 'choice' | 'link', names: string[], may: boolean) => ({
  field: f.key,
  label: f.label,
  names: names.slice(0, TOLD),
  may,
  kind,
});
/** Each once, whatever its accents. */
function distinct(all: string[]): string[] {
  const seen = new Map<string, string>();
  for (const one of all) if (one && !seen.has(folded(one))) seen.set(folded(one), one);
  return [...seen.values()];
}
/** What begins by itself is not missing. */
const startsAlone = (fields: Field[], key: string) => {
  const f = fields.find((x) => x.key === key);
  return !!f && 'start' in f && !!f.start;
};
