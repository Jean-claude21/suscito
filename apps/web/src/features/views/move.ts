import type { Field, Value } from '@kete/base';
import { tell } from '@kete/ui';
import { useRef, useState } from 'react';
import { t } from '../../i18n/index.ts';
import { client, type EntryJ, type ModelJ, useCompany, useWrite } from '../../shared/api.ts';
import { useMay } from '../../shared/rights.ts';
import { useUndo } from '../base/index.ts';

interface Moving {
  row: EntryJ;
  value: Value | null;
}
/**
 * Writes one field of a record by moving it. It is shown in its place at once, and goes back if the
 * write is refused; whoever moved it can take it back.
 */
export function useMove(field: Field, model: ModelJ) {
  const { id: company } = useCompany();
  const mayMove = useMay().write(model.id);
  const [moving, setMoving] = useState<Record<string, Moving>>({});
  const write = useWrite();
  const undo = useUndo();
  const find = (id: string) => {
    for (const [, data] of client.getQueriesData<{ pages?: { records: EntryJ[] }[] }>({
      queryKey: [company, 'records'],
    }))
      for (const page of data?.pages ?? []) {
        const row = page.records.find((r) => r.id === id);
        if (row) return row;
      }
    return undefined;
  };
  // Moved again before it is written: the second waits for the first, and starts from what it left.
  const turns = useRef(new Map<string, Promise<boolean>>());
  async function move(id: string, value: Value | null) {
    const before = turns.current.get(id);
    // Taken in hand while it was being written, and let go after: what was seen then is old.
    const row = (before && moving[id]?.row) || find(id);
    if (!row || (!before && (row.values[field.key] ?? null) === value)) return;
    setMoving((all) => ({ ...all, [id]: { row, value } }));
    const turn = written(id, value, row, before);
    turns.current.set(id, turn);
    await turn;
    if (turns.current.get(id) !== turn) return;
    turns.current.delete(id);
    setMoving((all) => Object.fromEntries(Object.entries(all).filter(([one]) => one !== id)));
  }
  /** Whether it is where one wished. Refused, what was asked after it is not written either. */
  async function written(
    id: string,
    value: Value | null,
    seen: EntryJ,
    before: Promise<boolean> | undefined,
  ) {
    if (before && !(await before)) return false;
    const row = (before && find(id)) || seen;
    if (before) setMoving((all) => (all[id] ? { ...all, [id]: { ...all[id], row } } : all));
    if ((row.values[field.key] ?? null) === value) return true;
    try {
      const change = await write.mutateAsync({
        ops: [
          {
            kind: 'record.update',
            record: id,
            values: { [field.key]: value },
            expect: row.version,
          },
        ],
      });
      tell(t('moved'), () => undo.mutate(change.id));
      return true;
    } catch {
      // Said already. It goes back where it was.
      return false;
    }
  }
  /** The records of a place, with those that come and without those that leave. */
  const placed = (rows: EntryJ[], here: (value: Value | null) => boolean): EntryJ[] => [
    ...Object.values(moving)
      .filter((m) => here(m.value) && !rows.some((r) => r.id === m.row.id))
      .map(after),
    ...rows.flatMap((r) => {
      const m = moving[r.id];
      return !m ? [r] : here(m.value) ? [after(m)] : [];
    }),
  ];
  const after = ({ row, value }: Moving): EntryJ => {
    const values = { ...row.values };
    if (value === null) delete values[field.key];
    else values[field.key] = value;
    return { ...row, values };
  };
  return { move: mayMove ? move : undefined, placed, moving: Object.values(moving) };
}
