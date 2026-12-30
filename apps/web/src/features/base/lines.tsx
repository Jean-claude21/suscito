// Several lines in one field: read as a table, written cell by cell, and by groups on a phone.
import type { Column, Field, Line, Value } from '@kete/base';
import { asField } from './cells.ts';
import { Button, IconButton } from '@kete/ui';
import { worked } from '@kete/sums';
import { t } from '../../i18n/index.ts';
import { usePulled } from './pulled.ts';
import { Control } from './inputs.tsx';
import { Shown } from './values.tsx';

type OfLines = Extract<Field, { kind: 'lines' }>;
const counts = (c: Column) => c.kind === 'number' || c.kind === 'money';

const Cell = ({ column, value }: { column: Column; value: Value | undefined }) =>
  value === undefined ? (
    <span className="tx">–</span>
  ) : (
    <Shown field={asField(column)} value={value} />
  );

export function LinesTable({
  field,
  value = [],
  onChange,
}: {
  field: OfLines;
  value?: Line[];
  onChange?(next: Line[]): void;
}) {
  // Read, a column nobody filled says nothing.
  const columns = field.columns.filter(
    (c) => onChange || value.some((line) => line[c.key] !== undefined),
  );
  const pulled = usePulled(columns, onChange ? value : []);
  // What a link brings is shown at once; it is written only if someone changes it.
  const { lines, totals } = worked(
    columns,
    value.map((line, i) => ({ ...pulled[i], ...line })),
  );
  const set = (i: number, key: string, next: Value | undefined) =>
    onChange!(
      value.map((line, n) => {
        if (n !== i) return line;
        const rest = { ...line };
        delete rest[key];
        // What came from the former choice leaves with it.
        for (const c of columns) if (c.start?.by === key) delete rest[c.key];
        return next === undefined ? rest : { ...rest, [key]: next as Line[string] };
      }),
    );
  const sums = lines.length > 1 && Object.keys(totals).length > 0;
  return (
    <div className="lns">
      {lines.length > 0 && (
        <div className="lns-w" tabIndex={0} role="region" aria-label={field.label}>
          <table>
            <thead>
              <tr>
                {columns.map((c) => (
                  <th key={c.key} scope="col" className={counts(c) ? 'n' : ''}>
                    {c.label}
                  </th>
                ))}
                {onChange && <th />}
              </tr>
            </thead>
            <tbody>
              {lines.map((line, i) => (
                <tr key={i}>
                  {columns.map((c) => {
                    const calculated = 'calc' in c && !!c.calc;
                    return (
                      <td key={c.key} className={`${counts(c) ? 'n' : ''} k-${c.kind}`}>
                        <span className="lns-l" aria-hidden="true">
                          {c.label}
                        </span>
                        {onChange && !calculated ? (
                          <Control
                            field={asField(c)}
                            name={t('line_cell', { column: c.label, n: i + 1 })}
                            value={line[c.key] as Value | undefined}
                            onChange={(v) => set(i, c.key, v)}
                          />
                        ) : (
                          <Cell column={c} value={line[c.key] as Value | undefined} />
                        )}
                      </td>
                    );
                  })}
                  {onChange && (
                    <td className="lns-x">
                      <span className="lns-l" aria-hidden="true">
                        {t('line_n', { n: i + 1 })}
                      </span>
                      <IconButton
                        small
                        icon="x"
                        name={t('remove_line', { n: i + 1 })}
                        onClick={() => onChange(value.filter((_, n) => n !== i))}
                      />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
            {sums && (
              <tfoot>
                <tr>
                  {columns.map((c, i) => (
                    <td
                      key={c.key}
                      className={`${counts(c) ? 'n' : ''} ${c.key in totals || !i ? '' : 'lns-e'}`}
                    >
                      {c.key in totals ? (
                        <>
                          <span className="lns-l">{t('total_of', { column: c.label })}</span>
                          <b>
                            <Cell column={c} value={totals[c.key] as Value} />
                          </b>
                        </>
                      ) : (
                        !i && <span className="lns-t">{t('total')}</span>
                      )}
                    </td>
                  ))}
                  {onChange && <td className="lns-e" />}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
      {onChange && (
        <Button
          kind="gh"
          icon="plus"
          disabled={value.length >= 200}
          onClick={() => onChange([...value, {}])}
        >
          {t('add_line')}
        </Button>
      )}
    </div>
  );
}
