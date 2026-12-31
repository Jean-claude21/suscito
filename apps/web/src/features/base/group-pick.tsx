// Lines made of the lines of another table of the record: one for each value of a column.
import { Field } from '@kete/ui';
import { t } from '../../i18n/index.ts';
import { type ColumnDraft, type Draft, newColumn, type Of } from './drafts.ts';
import { Among } from './gather-pick.tsx';

type Lines = Of<'lines'>;
const counts = (c: { kind: string }) => c.kind === 'number' || c.kind === 'money';
const currencyOf = (x: object) => ('currency' in x ? (x.currency ?? 'EUR') : undefined);

/** What one adds up first: the amounts worked out on each line. A price for one is not to be added. */
const worthAdding = ({ columns }: Lines) => {
  const money = columns.filter((c) => c.kind === 'money');
  const worked = money.filter((c) => 'calc' in c && c.calc);
  return worked.length ? worked : money;
};

export function GroupPick({
  draft: d,
  drafts,
  set,
}: {
  draft: Lines;
  drafts: Draft[];
  set(patch: object): void;
}) {
  const sources = drafts.filter(
    (o): o is Lines => o.kind === 'lines' && o.id !== d.id && !o.calc && !!o.label.trim(),
  );
  // What someone wrote in it would be lost: only a new table is made of another.
  if (!d.calc && (d.kept || !sources.some((s) => s.columns.some((c) => c.kind !== 'money'))))
    return null;
  const from = sources.find((s) => s.id === d.calc?.group);
  const keys = from?.columns.filter((c) => c.kind !== 'money' && c.label.trim()) ?? [];
  const by = d.calc?.take.find((x) => x.as === d.calc!.by)?.from;
  const taken = (id: string) => d.calc?.take.find((x) => x.from === id && x.as !== d.calc!.by);

  /** The columns follow what is chosen; one that was there keeps its name. */
  const build = (
    source: Lines,
    one: ColumnDraft,
    sums: { from: ColumnDraft; whole?: string }[],
  ) => {
    const columns: ColumnDraft[] = [];
    const take = [{ from: one }, ...sums].map(({ from: read, ...rest }, i) => {
      const old = d.calc?.take.find((x) => x.from === read.id && (x.as === d.calc!.by) === !i);
      const column =
        d.columns.find((c) => c.id === old?.as) ??
        ({
          ...newColumn(read.label, read.kind),
          ...('unit' in read && read.unit && { unit: read.unit }),
          ...('currency' in read && read.currency && { currency: read.currency }),
          ...('options' in read && { options: read.options }),
          ...('model' in read && { model: read.model }),
        } as ColumnDraft);
      columns.push(column);
      return { as: column.id, from: read.id, ...rest };
    });
    set({
      columns,
      calc: { group: source.id, by: columns[0]!.id, take },
      start: undefined,
      required: undefined,
    });
  };
  const sums = (from?.columns ?? []).flatMap((c) => {
    const old = taken(c.id);
    return old ? [{ from: c, ...(old.whole && { whole: old.whole }) }] : [];
  });
  const one = from?.columns.find((c) => c.id === by);
  /** Called after what it reads: its own name changes while one writes it. */
  const readBy = (column: string) => {
    const read = d.calc?.take.find((x) => x.as === column)?.from;
    return from?.columns.find((c) => c.id === read)?.label ?? '';
  };
  return (
    <div className="calc" role="group" aria-label={t('regroup')}>
      <Among
        label={t('regroup')}
        help={t('regroup_tip')}
        all={sources}
        value={d.calc?.group}
        {...(!d.kept && { none: t('regroup_none') })}
        onChange={(id) => {
          const source = sources.find((s) => s.id === id);
          const first = source?.columns.find((c) => c.kind !== 'money' && c.label.trim());
          if (source && first)
            build(
              source,
              first,
              worthAdding(source).map((c) => ({ from: c })),
            );
          else set({ calc: undefined, columns: [newColumn(t('column_first'))] });
        }}
      />
      {from && one && (
        <>
          <Among
            label={t('regroup_by')}
            all={keys}
            value={by}
            onChange={(id) => {
              const next = keys.find((c) => c.id === id);
              if (next)
                build(
                  from,
                  next,
                  sums.filter((s) => s.from.id !== id),
                );
            }}
          />
          {from.columns
            .filter((c) => counts(c) && c.id !== by && c.label.trim())
            .map((c) => {
              const old = sums.find((s) => s.from.id === c.id);
              const wholes = drafts.filter(
                (o) => o.kind === c.kind && o.label.trim() && currencyOf(o) === currencyOf(c),
              );
              return (
                <div key={c.id} className="ed">
                  <label className="yes">
                    <input
                      type="checkbox"
                      checked={!!old}
                      onChange={() =>
                        build(
                          from,
                          one,
                          old ? sums.filter((s) => s !== old) : [...sums, { from: c }],
                        )
                      }
                    />
                    <span>{t('regroup_sum', { name: c.label })}</span>
                  </label>
                  {old && wholes.length > 0 && (
                    <Among
                      label={t('regroup_whole')}
                      all={wholes}
                      value={old.whole}
                      none={t('regroup_whole_none')}
                      onChange={(whole) =>
                        build(
                          from,
                          one,
                          sums.map((s) => (s === old ? { from: c, ...(whole && { whole }) } : s)),
                        )
                      }
                    />
                  )}
                </div>
              );
            })}
          {d.columns.map((c) => (
            <Field key={c.id} label={t('regroup_name', { name: readBy(c.id) })}>
              <input
                className="inp"
                required
                maxLength={60}
                value={c.label}
                onChange={(e) =>
                  set({
                    columns: d.columns.map((x) =>
                      x.id === c.id ? { ...x, label: e.target.value } : x,
                    ),
                  })
                }
              />
            </Field>
          ))}
        </>
      )}
    </div>
  );
}
