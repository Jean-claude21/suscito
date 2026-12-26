import type { Field, Value } from '@kete/base';
import type { Column, Given, PieceOf } from '@kete/pieces';
import { worked } from '@kete/sums';
import { Button, IconButton, money, number } from '@kete/ui';
import { t } from './texts.ts';

const counts = (c: Column) => c.kind === 'number' || c.kind === 'money';
const amount = (v: unknown) =>
  typeof v === 'object' && v !== null && 'amount' in v ? String(v.amount) : '';

/** A cell, read. */
export function sayCell(c: Column, v: unknown): string {
  if (v === undefined || v === null) return '–';
  switch (c.kind) {
    case 'money':
      return money(amount(v), c.currency ?? 'EUR');
    case 'number':
      return `${number(v as number)}${c.unit ? ` ${c.unit}` : ''}`;
    case 'checkbox':
      return t(v ? 'yes' : 'no');
    case 'date':
      return new Date(`${v as string}T12:00`).toLocaleDateString(document.documentElement.lang, {
        dateStyle: 'medium',
      });
    default:
      return String(v);
  }
}

/** Lines, their calculated columns and totals. With `onChange`, what may be corrected is. */
export function Table({
  piece,
  version,
  onChange,
}: {
  piece: PieceOf<'table'>;
  version: Given['table'];
  onChange?: ((next: Given['table']) => void) | undefined;
}) {
  const { columns } = piece;
  const { lines, totals } = worked(
    columns,
    version.map((v) => v.values),
  );
  const sums = Object.keys(totals).length > 0;
  const set = (i: number, key: string, value: Value | undefined) =>
    onChange!(
      version.map((v, n) => {
        if (n !== i) return v;
        const values = { ...v.values };
        if (value === undefined) delete values[key];
        else values[key] = value;
        return { ...v, values };
      }),
    );
  const mayRemove = (i: number) => !!onChange && (piece.remove || version[i]!.row === null);
  const last = !!onChange && (piece.remove || piece.add);
  return (
    <>
      <div className="pi-tw" tabIndex={0} role="region" aria-label={piece.title ?? t('total')}>
        <table className="pi-t">
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col" className={counts(c) ? 'n' : ''}>
                  {c.label}
                </th>
              ))}
              {last && <th />}
            </tr>
          </thead>
          <tbody>
            {lines.map((line, i) => (
              <tr key={version[i]!.row ?? `new-${i}`}>
                {columns.map((c) => (
                  <td key={c.key} className={counts(c) ? 'n' : ''}>
                    <span className="pi-l" aria-hidden="true">
                      {c.label}
                    </span>
                    {onChange && !c.calc && (c.editable || version[i]!.row === null) ? (
                      <Cell
                        column={c}
                        name={t('line', { column: c.label, n: i + 1 })}
                        value={version[i]!.values[c.key] as Value | undefined}
                        onChange={(v) => set(i, c.key, v)}
                      />
                    ) : (
                      <span className={c.calc ? 'pi-c' : ''}>{sayCell(c, line[c.key])}</span>
                    )}
                  </td>
                ))}
                {last && (
                  <td className="pi-x">
                    {mayRemove(i) && (
                      <IconButton
                        small
                        icon="x"
                        name={t('remove_line', { n: i + 1 })}
                        onClick={() => onChange(version.filter((_, n) => n !== i))}
                      />
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
          {sums && lines.length > 0 && (
            <tfoot>
              <tr aria-label={t('totals')}>
                {columns.map((c, i) => (
                  <td
                    key={c.key}
                    className={`${counts(c) ? 'n' : ''} ${c.key in totals ? '' : i ? 'pi-e' : 'pi-f'}`}
                  >
                    {c.key in totals ? (
                      <>
                        <span className="pi-l">{`${t('total')} · ${c.label}`}</span>
                        <b>{sayCell(c, totals[c.key])}</b>
                      </>
                    ) : (
                      i === 0 && t('total')
                    )}
                  </td>
                ))}
                {last && <td className="pi-e" />}
              </tr>
            </tfoot>
          )}
        </table>
        {!lines.length && <p className="tx">{t('none')}</p>}
      </div>
      {onChange && piece.add && (
        <Button
          kind="gh"
          icon="plus"
          onClick={() => onChange([...version, { row: null, values: {} }])}
        >
          {t('add_line')}
        </Button>
      )}
    </>
  );
}

function Cell({
  column: c,
  name,
  value,
  onChange,
}: {
  column: Column;
  name: string;
  value: Value | undefined;
  onChange(value: Value | undefined): void;
}) {
  const common = { className: 'inp sm', 'aria-label': name };
  switch (c.kind) {
    case 'checkbox':
      return (
        <input
          type="checkbox"
          aria-label={name}
          checked={value === true}
          onChange={(e) => onChange(e.target.checked)}
        />
      );
    case 'choice':
      return (
        <select
          {...common}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value || undefined)}
        >
          <option value="">{t('choose')}</option>
          {c.options?.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      );
    case 'number':
    case 'money':
      return (
        <span className="unit">
          <input
            {...common}
            type="number"
            inputMode="decimal"
            step={c.kind === 'money' ? '0.01' : 'any'}
            value={c.kind === 'money' ? amount(value) : typeof value === 'number' ? value : ''}
            onChange={(e) => {
              if (e.target.value === '') return onChange(undefined);
              onChange(
                c.kind === 'money'
                  ? { amount: e.target.value, currency: c.currency ?? 'EUR' }
                  : e.target.valueAsNumber,
              );
            }}
          />
          {c.kind === 'money' ? (c.currency ?? 'EUR') : c.unit}
        </span>
      );
    default:
      return (
        <input
          {...common}
          type={c.kind === 'date' ? 'date' : 'text'}
          maxLength={c.kind === 'text' ? 500 : undefined}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value || undefined)}
        />
      );
  }
}

/** A chart needs a field to say its numbers by. */
export const measured = (c: PieceOf<'chart'>): Field | undefined =>
  c.currency
    ? { kind: 'money', key: 'value', label: '', required: false, currency: c.currency }
    : { kind: 'number', key: 'value', label: '', required: false, ...(c.unit && { unit: c.unit }) };
