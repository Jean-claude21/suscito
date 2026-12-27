import type { Scoped } from '@kete/core';
import type { Access } from './access.ts';
import type { Base } from './base.ts';
import type { Entry, Model } from './model.ts';
import type { Field } from './fields.ts';
import { asField, type Line, type Value } from './values.ts';

/** Every record of a model this access sees, a page at a time. */
export async function* everyRecord(base: Base, tx: Scoped, access: Access, model: string) {
  let after: string | undefined;
  do {
    const page = await base.list(tx, access, { model, limit: 200, ...(after ? { after } : {}) });
    yield page.records;
    after = page.next ?? undefined;
  } while (after);
}

function cell(field: Field, value: Value | undefined, titles: Map<string, string>): string {
  if (value === undefined) return '';
  if (field.kind === 'link')
    return [value]
      .flat()
      .map((id) => titles.get(String(id)) ?? id)
      .join(', ');
  // A line is a line, its cells apart.
  if (field.kind === 'lines')
    return (value as Line[])
      .map((l) => field.columns.map((c) => cell(asField(c), l[c.key], titles)).join(' | '))
      .join('\n');
  if (Array.isArray(value)) return value.join(', ');
  if (typeof value === 'object') return `${value.amount} ${value.currency}`;
  return String(value);
}

/** A cell a spreadsheet shows and never runs: text that starts like a formula is defused. */
function quoted(text: string): string {
  const safe =
    /^[=@\t\r]/.test(text) || /^[+-](?![\d\s().]+( [A-Z]{3})?$)/.test(text) ? `'${text}` : text;
  return /[",;\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** Records as CSV, links written with their names. */
export function toCsv(model: Model, records: Entry[], titles: Map<string, string>): string {
  const rows = [
    model.fields.map((f) => quoted(f.label)),
    ...records.map((r) => model.fields.map((f) => quoted(cell(f, r.values[f.key], titles)))),
  ];
  // The mark at the start makes spreadsheets read accents.
  return `\uFEFF${rows.map((r) => r.join(',')).join('\r\n')}\r\n`;
}
