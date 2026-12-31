// Checks a description, then what a person made of it.
import { applyValues, expected, type Field, readValue, type Values } from '@kete/base';
import { KeteError } from '@kete/core';
import { type Line, worked } from '@kete/sums';
import { z } from 'zod';
import { type Column, fieldOf, Mark, Piece, type PieceKind, type PieceOf } from './pieces.ts';

type Problem = { at: string; what: string };
const refuse = (code: 'bad_piece' | 'bad_values', problems: Problem[]): never => {
  throw new KeteError(code, 422, { problems: problems.slice(0, 10) });
};
const parsed = <S extends z.ZodType>(
  of: S,
  raw: unknown,
  code: 'bad_piece' | 'bad_values',
): z.output<S> => {
  const done = of.safeParse(raw);
  return done.success
    ? done.data
    : refuse(
        code,
        done.error.issues.map((i) => ({ at: i.path.join('.'), what: i.message })),
      );
};

/** A description as given by an agent, made whole, or refused with everything that is wrong in it. */
export function readPiece(raw: unknown, kinds: PieceKind[]): Piece {
  let given = raw;
  // Some agents write it as a text.
  if (typeof raw === 'string')
    try {
      given = JSON.parse(raw);
    } catch {
      refuse('bad_piece', [{ at: '', what: 'not JSON' }]);
    }
  const kind = (given as { kind?: unknown } | null)?.kind;
  if (!kinds.includes(kind as PieceKind))
    refuse('bad_piece', [{ at: 'kind', what: `one of: ${kinds.join(', ')}` }]);
  const piece = parsed(Piece, given, 'bad_piece');
  switch (piece.kind) {
    case 'form': {
      // What is missing is for the person to fill: only what is wrong counts here.
      const { values, problems } = applyValues(piece.fields, {}, piece.values);
      if (problems.length)
        refuse(
          'bad_piece',
          problems.map((p) => ({ at: `values.${p.key}`, what: p.expected ?? p.code })),
        );
      return { ...piece, values };
    }
    case 'choices': {
      const wrong = piece.picked.filter((p) => !piece.options.some((o) => o.label === p));
      if (wrong.length || (!piece.multiple && piece.picked.length > 1))
        refuse('bad_piece', [{ at: 'picked', what: 'labels of the options' }]);
      return piece;
    }
    case 'table': {
      const problems: Problem[] = [];
      const rows = piece.rows.map((row, i) =>
        cells(piece.columns, row, (key, what) => problems.push({ at: `rows.${i}.${key}`, what })),
      );
      if (problems.length) refuse('bad_piece', problems);
      return { ...piece, rows: worked(piece.columns, rows).lines };
    }
    default:
      return piece;
  }
}

/** One line read by its columns. What is calculated is left aside: it is worked out here. */
function cells(columns: Column[], row: Line, wrong: (key: string, what: string) => void): Line {
  const line: Line = {};
  for (const [key, raw] of Object.entries(row)) {
    const column = columns.find((c) => c.key === key);
    if (!column) {
      wrong(key, 'no such column');
      continue;
    }
    if (column.calc || raw === null || raw === '' || raw === undefined) continue;
    const field = fieldOf(column);
    const value = readValue(field, raw);
    const other =
      field.kind === 'money' && (value as { currency?: string })?.currency !== field.currency;
    if (value === undefined || other) wrong(key, expected(field));
    else line[key] = value;
  }
  return line;
}

const Rows = z
  .array(
    z.object({
      row: z.number().int().min(0).nullable(),
      values: z.record(z.string(), z.unknown()),
    }),
  )
  .max(400);
/** What a person gives back, by kind. */
export interface Given {
  form: Values;
  choices: string[];
  /** Each line that stays with its place in the description; null for one they added. */
  table: { row: number | null; values: Line }[];
  steps: string[];
  slots: string;
  text: string;
  picture: Mark[];
  chart: never;
  points: never;
}
type Settled = {
  /** Their version, whole: with what is calculated. */
  value: unknown;
  /** What they changed, in a few words each. Empty: they took it as it was. */
  changed: string[];
};

/** Checks what a person gives back by the same description. It says what is wrong rather than guess. */
export function settle(piece: Piece, raw: unknown): Settled {
  switch (piece.kind) {
    case 'form': {
      const given = parsed(z.record(z.string(), z.unknown()), raw, 'bad_values');
      // A field left out was emptied.
      const { values, problems } = applyValues(piece.fields, {}, given, true);
      if (problems.length) throw new KeteError('bad_values', 422, { problems });
      const before = piece.values as Values;
      const label = (f: Field) => f.label;
      return {
        value: values,
        changed: piece.fields
          .filter((f) => !same(before[f.key], values[f.key]) && before[f.key] !== undefined)
          .map(label),
      };
    }
    case 'choices': {
      const given = parsed(z.array(z.string()).max(20), raw, 'bad_values');
      const value = piece.options.map((o) => o.label).filter((l) => given.includes(l));
      if (!value.length || value.length !== given.length || (!piece.multiple && value.length > 1))
        refuse('bad_values', [{ at: 'choices', what: 'labels of the options' }]);
      return { value, changed: [] };
    }
    case 'table':
      return settleTable(piece, parsed(Rows, raw, 'bad_values'));
    case 'steps': {
      const given = parsed(
        z.array(z.string().trim().min(1).max(200)).min(1).max(60),
        raw,
        'bad_values',
      );
      const before = piece.steps.map((s) => s.label);
      const added = given.filter((l) => !before.includes(l)).map((l) => `added: ${l}`);
      const gone = before.filter((l) => !given.includes(l)).map((l) => `removed: ${l}`);
      const kept = given.filter((l) => before.includes(l));
      const moved = !same(
        kept,
        before.filter((l) => given.includes(l)),
      );
      return { value: given, changed: [...added, ...gone, ...(moved ? ['order changed'] : [])] };
    }
    case 'slots': {
      const slot = piece.slots.find((s) => s.from === raw);
      if (!slot) refuse('bad_values', [{ at: 'slots', what: 'one of those proposed' }]);
      return { value: slot, changed: [] };
    }
    case 'text': {
      const value = parsed(z.string().trim().min(1).max(20_000), raw, 'bad_values');
      return { value, changed: value === piece.text ? [] : ['text corrected'] };
    }
    case 'picture': {
      const value = parsed(z.array(Mark).max(60), raw, 'bad_values');
      return { value, changed: same(value, piece.marks) ? [] : ['marks'] };
    }
    case 'chart':
    case 'points':
      return refuse('bad_values', [{ at: '', what: `${piece.kind} are only looked at` }]);
  }
}

function settleTable(piece: PieceOf<'table'>, given: Given['table']): Settled {
  const { columns } = piece;
  const problems: Problem[] = [];
  const changed: string[] = [];
  const seen = new Set<number>();
  const lines = given.map(({ row, values }, i) => {
    const wrong = (key: string, what: string) => problems.push({ at: `${i}.${key}`, what });
    const line = cells(columns, values, wrong);
    if (row === null) {
      if (!piece.add) wrong('row', 'no line may be added');
      changed.push(`line ${i + 1} added`);
      return line;
    }
    const before = piece.rows[row];
    if (!before || seen.has(row)) {
      wrong('row', 'no such line');
      return line;
    }
    seen.add(row);
    for (const c of columns) {
      if (c.calc || same(before[c.key], line[c.key])) continue;
      if (!c.editable) wrong(c.key, 'not to be changed');
      changed.push(`line ${row + 1}, ${c.label}: ${plain(before[c.key])} → ${plain(line[c.key])}`);
    }
    return line;
  });
  piece.rows.forEach((_, i) => {
    if (seen.has(i)) return;
    if (!piece.remove) problems.push({ at: `${i}`, what: 'no line may be removed' });
    changed.push(`line ${i + 1} removed`);
  });
  if (problems.length) refuse('bad_values', problems);
  const { lines: rows, totals } = worked(columns, lines);
  return {
    value: Object.keys(totals).length ? { rows, totals } : { rows },
    changed: changed.slice(0, 40),
  };
}
const plain = (v: unknown): string =>
  v === undefined
    ? 'empty'
    : typeof v === 'object' && v !== null && 'amount' in v
      ? String(v.amount)
      : String(v);

/** Equal whatever the order of the keys: the database keeps its own. */
function same(a: unknown, b: unknown): boolean {
  const flat = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(flat)
      : v && typeof v === 'object'
        ? Object.entries(v)
            .sort(([x], [y]) => (x < y ? -1 : 1))
            .map(([k, w]) => [k, flat(w)])
        : v;
  return JSON.stringify(flat(a)) === JSON.stringify(flat(b));
}

/** The files a piece shows: whoever keeps them says whether they may be. */
export function filesOf(piece: Piece): { id: string; pictures: boolean }[] {
  if (piece.kind === 'picture') return [{ id: piece.file, pictures: true }];
  if (piece.kind === 'choices')
    return piece.options.flatMap((o) => (o.picture ? [{ id: o.picture, pictures: true }] : []));
  if (piece.kind !== 'form') return [];
  return piece.fields.flatMap((f) =>
    f.kind === 'file' && piece.values[f.key] !== undefined
      ? ([piece.values[f.key]].flat() as string[]).map((id) => ({ id, pictures: f.pictures }))
      : [],
  );
}
