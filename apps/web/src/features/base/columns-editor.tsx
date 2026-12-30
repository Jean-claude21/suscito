import { Button, Field, IconButton } from '@kete/ui';
import { t } from '../../i18n/index.ts';
import { useModels } from '../../shared/api.ts';
import { type ColumnDraft, type Draft, newColumn } from './drafts.ts';
import { CalcPick, CurrencyPick, PullPick } from './pickers.tsx';

const KINDS: ColumnDraft['kind'][] = [
  'text',
  'number',
  'money',
  'date',
  'choice',
  'checkbox',
  'link',
];

/** What each line holds. */
export function ColumnsEditor({
  columns,
  beside,
  onChange,
}: {
  columns: ColumnDraft[];
  /** What stands beside the lines. */
  beside: Draft[];
  onChange(next: ColumnDraft[]): void;
}) {
  const { data: models = [] } = useModels();
  const set = (id: string, patch: object) =>
    onChange(columns.map((c) => (c.id === id ? ({ ...c, ...patch } as ColumnDraft) : c)));
  const named = columns.filter((c) => c.label.trim());
  return (
    <div className="cols" role="group" aria-label={t('columns')}>
      <h4>{t('columns')}</h4>
      {columns.map((c, i) => {
        const links = named.flatMap((l) =>
          l.kind === 'link' && l.id !== c.id ? [{ id: l.id, label: l.label, model: l.model }] : [],
        );
        const counts = c.kind === 'number' || c.kind === 'money';
        const among = named.filter(
          (o) => (o.kind === 'number' || o.kind === 'money') && columns.indexOf(o) < i,
        );
        return (
          <div key={c.id} className="col1" role="group" aria-label={c.label || t('new_column')}>
            <input
              className="inp"
              required
              maxLength={60}
              aria-label={t('column_name')}
              placeholder={t('column_name')}
              value={c.label}
              onChange={(e) => set(c.id, { label: e.target.value })}
            />
            <select
              className="inp"
              aria-label={t('field_kind')}
              disabled={!!c.kept}
              value={c.kind}
              onChange={(e) => {
                const kind = e.target.value as ColumnDraft['kind'];
                const { id, key, label } = c;
                onChange(
                  columns.map((x) =>
                    x.id === id
                      ? ({
                          id,
                          key,
                          label,
                          kind,
                          ...(kind === 'choice' && { options: [] }),
                          ...(kind === 'link' && { model: models[0]?.id ?? '' }),
                        } as ColumnDraft)
                      : x,
                  ),
                );
              }}
            >
              {KINDS.filter((k) => k !== 'link' || models.length > 0).map((k) => (
                <option key={k} value={k}>
                  {t(`kind_${k}`)}
                </option>
              ))}
            </select>
            <IconButton
              icon="trash"
              name={t('remove_column', { name: c.label })}
              disabled={columns.length === 1}
              onClick={() => onChange(columns.filter((x) => x.id !== c.id))}
            />
            {c.kind === 'choice' && (
              <Field label={t('field_options')}>
                <textarea
                  className="inp"
                  rows={3}
                  required
                  value={c.options.join('\n')}
                  onChange={(e) => set(c.id, { options: e.target.value.split('\n') })}
                />
              </Field>
            )}
            {c.kind === 'link' && (
              <Field label={t('field_model')}>
                <select
                  className="inp"
                  disabled={!!c.kept}
                  value={c.model}
                  onChange={(e) => set(c.id, { model: e.target.value })}
                >
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <details className="more">
              <summary>
                {t('more_settings')}
                <Told column={c} />
              </summary>
              <div>
                <span className="opts">
                  {!('calc' in c && c.calc) && (
                    <label>
                      <input
                        type="checkbox"
                        checked={c.required ?? false}
                        onChange={(e) => set(c.id, { required: e.target.checked })}
                      />
                      {t('required')}
                    </label>
                  )}
                  {counts && (
                    <label>
                      <input
                        type="checkbox"
                        checked={c.total ?? false}
                        onChange={(e) => set(c.id, { total: e.target.checked || undefined })}
                      />
                      {t('column_total')}
                    </label>
                  )}
                  {links.length > 0 && !('calc' in c && c.calc) && (
                    <label>
                      <input
                        type="checkbox"
                        checked={!!c.start}
                        onChange={(e) =>
                          set(c.id, {
                            start: e.target.checked ? { by: links[0]!.id, read: '' } : undefined,
                          })
                        }
                      />
                      {t('column_pulled')}
                    </label>
                  )}
                </span>
                {c.start && !('calc' in c && c.calc) && (
                  <PullPick
                    start={c.start}
                    links={links}
                    kind={c.kind}
                    target={c.kind === 'link' ? c.model : undefined}
                    onChange={(start) => set(c.id, { start })}
                  />
                )}
                {c.kind === 'money' && (
                  <CurrencyPick
                    value={c.currency}
                    onChange={(currency) => set(c.id, { currency })}
                  />
                )}
                {c.kind === 'number' && (
                  <Field label={t('field_unit')}>
                    <input
                      className="inp"
                      maxLength={12}
                      value={c.unit ?? ''}
                      onChange={(e) => set(c.id, { unit: e.target.value || undefined })}
                    />
                  </Field>
                )}
                {(c.kind === 'number' || c.kind === 'money') && (
                  <CalcPick
                    calc={c.calc}
                    among={among}
                    counting={c}
                    wholes={beside.filter(
                      (o) =>
                        o.label.trim() &&
                        o.kind === c.kind &&
                        (o.kind !== 'money' ||
                          c.kind !== 'money' ||
                          (o.currency ?? 'EUR') === (c.currency ?? 'EUR')),
                    )}
                    onChange={(calc) =>
                      set(c.id, { calc, ...(calc && { start: undefined, required: false }) })
                    }
                  />
                )}
              </div>
            </details>
          </div>
        );
      })}
      <Button
        kind="gh"
        icon="plus"
        disabled={columns.length >= 20}
        onClick={() => onChange([...columns, newColumn()])}
      >
        {t('add_column')}
      </Button>
    </div>
  );
}

/** What is set, without opening it. */
const Told = ({ column: c }: { column: ColumnDraft }) => {
  const said = [
    c.required && t('required'),
    'calc' in c && c.calc && t('is_calculated'),
    c.start && t('is_pulled'),
    'total' in c && c.total && t('column_total'),
    c.kind === 'money' && (c.currency ?? 'EUR'),
  ].filter(Boolean);
  return said.length ? <i>{said.join(' · ')}</i> : null;
};
