import type { Scoped } from '@kete/core';
import type { Access } from './access.ts';
import type { Base } from './base.ts';
import { headOf, type Lang, writeCell } from './cells.ts';
import type { StoredField } from './fields.ts';
import type { Entry } from './model.ts';
import type { Query } from './query.ts';
import type { Line } from './values.ts';

/** Every record this question finds, a page at a time. */
export async function* everyRecord(
  base: Base,
  tx: Scoped,
  access: Access,
  asked: Omit<Query, 'after' | 'limit'>,
) {
  let after: string | undefined;
  do {
    const page = await base.list(tx, access, { ...asked, limit: 200, ...(after ? { after } : {}) });
    yield page.records;
    after = page.next ?? undefined;
  } while (after);
}

/** The things these records lead to, whose names their cells will say. */
export function ledTo(fields: StoredField[], records: Entry[], kind: 'link' | 'who' | 'file') {
  const all = new Set<string>();
  const take = (value: unknown) => {
    for (const id of [value ?? []].flat()) all.add(String(id));
  };
  for (const f of fields)
    for (const { values } of records)
      if (f.kind === kind) take(values[f.key]);
      else if (f.kind === 'lines' && kind === 'link')
        for (const line of (values[f.key] ?? []) as Line[])
          for (const c of f.columns) if (c.kind === 'link') take(line[c.key]);
  return [...all];
}

/** A cell a spreadsheet shows and never runs: text that starts like a formula is defused. */
function quoted(text: string, apart: string): string {
  const safe =
    /^[=@\t\r]/.test(text) || /^[+-](?![\d\s(.,)]+( [A-Z]{3})?$)/.test(text) ? `'${text}` : text;
  return safe.includes(apart) || /["\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** Records as a spreadsheet of this language opens them, what they lead to written by its name. */
export function toCsv(
  fields: StoredField[],
  records: Entry[],
  titles: Map<string, string>,
  lang: Lang = 'en',
): string {
  // Where a comma cuts decimals, it cannot cut columns.
  const apart = lang === 'fr' ? ';' : ',';
  const rows = [
    fields.map(headOf),
    ...records.map((r) => fields.map((f) => writeCell(f, r.values[f.key], lang, titles))),
  ];
  // The mark at the start makes spreadsheets read accents.
  return `\uFEFF${rows.map((r) => r.map((x) => quoted(x, apart)).join(apart)).join('\r\n')}\r\n`;
}
