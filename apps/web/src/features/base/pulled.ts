// What a link brings from the record it leads to, seen before it is saved. The server does it for good.
import type { Column, Field, Line, Values } from '@kete/base';
import { useRecordsOf } from '../../shared/api.ts';
import { asField, heldBy } from './cells.ts';

/** For each line, what its own links bring. */
export function usePulled(columns: Column[], lines: Line[]): Line[] {
  const pulls = columns.filter((c) => c.start);
  const ids = lines.flatMap((l) => pulls.flatMap((c) => (l[c.start!.by] as string) ?? []));
  const found = useRecordsOf([...new Set(ids)]);
  return lines.map((line) =>
    Object.fromEntries(
      pulls.flatMap((c) => {
        const from = found.get(line[c.start!.by] as string)?.values[c.start!.read];
        const value = heldBy(asField(c), from);
        return value === undefined ? [] : [[c.key, value as Line[string]]];
      }),
    ),
  );
}

/** What the links of a record bring to its other fields. */
export function useBrought(fields: Field[], values: Values): Values {
  const pulls = fields.flatMap((f) => {
    const start = 'start' in f ? f.start : undefined;
    return start && 'by' in start ? [{ f, start }] : [];
  });
  const found = useRecordsOf([
    ...new Set(pulls.flatMap(({ start }) => (values[start.by] as string) ?? [])),
  ]);
  return Object.fromEntries(
    pulls.flatMap(({ f, start }) => {
      const value = heldBy(f, found.get(values[start.by] as string)?.values[start.read]);
      return value === undefined ? [] : [[f.key, value]];
    }),
  );
}
