// What a number takes from elsewhere: the records that lead here, or an amount beside its lines.
import type { Condition, Field as ModelField, FieldInput } from '@kete/base';
import { Button, Field, IconButton } from '@kete/ui';
import { t } from '../../i18n/index.ts';
import { useModels } from '../../shared/api.ts';
import { Filter } from './filter.tsx';
import { live } from './live.ts';

type Calc = NonNullable<Extract<FieldInput, { kind: 'number' }>['calc']>;
export type Gathering = Extract<Calc, { gather: unknown }>;
type Term = Gathering['gather'][number];
/** What is counted, and in which currency. */
export interface Counting {
  kind: 'number' | 'money';
  currency?: string | undefined;
}
interface Source {
  id: string;
  name: string;
  model: string;
  by: string;
  lines?: string;
  fields: ModelField[];
  of: { key: string; label: string }[];
}
const idOf = (x: { model: string; by: string; lines?: string | undefined }) =>
  `${x.model} ${x.lines ?? ''} ${x.by}`;

/** Every way records of another table lead here, by a field or by a column of their lines. */
export function useSources(here: string | undefined, { kind, currency = 'EUR' }: Counting) {
  const { data: models = [] } = useModels();
  if (!here) return [];
  const fits = (x: { kind: string; currency?: string | undefined }) =>
    x.kind === kind && (kind === 'number' || x.currency === currency);
  return models
    .flatMap((m): Source[] => {
      const fields = live(m);
      return fields.flatMap((f): Source[] => {
        if (f.kind === 'link')
          return f.model !== here || f.multiple
            ? []
            : [
                {
                  id: idOf({ model: m.id, by: f.key }),
                  name: `${m.name} · ${f.label}`,
                  model: m.id,
                  by: f.key,
                  fields,
                  of: fields.filter(fits),
                },
              ];
        if (f.kind !== 'lines') return [];
        return f.columns.flatMap((c) =>
          c.kind === 'link' && c.model === here
            ? {
                id: idOf({ model: m.id, by: c.key, lines: f.key }),
                name: `${m.name} · ${f.label} · ${c.label}`,
                model: m.id,
                by: c.key,
                lines: f.key,
                fields,
                of: f.columns.filter(fits),
              }
            : [],
        );
      });
    })
    .filter((s) => kind === 'number' || s.of.length > 0);
}
export const beginGather = ({ model, by, lines, of }: Source): Term => ({
  way: 'add',
  model,
  by,
  ...(lines && { lines }),
  ...(of[0] && { of: of[0].key }),
  where: [],
});

/** What is added up, and what is taken away, each on its own conditions. */
export function GatherPick({
  gather,
  sources,
  counting,
  onChange,
}: {
  gather: Term[];
  sources: Source[];
  counting: Counting;
  onChange(next: Term[]): void;
}) {
  return (
    <div className="gths">
      {gather.map((term, i) => {
        const from = sources.find((s) => s.id === idOf(term));
        const set = (patch: Partial<Term>) => onChange(gather.with(i, { ...term, ...patch }));
        return (
          <div key={i} className="gth" role="group" aria-label={t('gather_n', { n: i + 1 })}>
            <div className="opnds">
              <span>
                <select
                  className="inp"
                  aria-label={t('gather_way')}
                  value={term.way ?? 'add'}
                  onChange={(e) => set({ way: e.target.value as 'add' | 'less' })}
                >
                  <option value="add">{t('gather_add')}</option>
                  <option value="less">{t('gather_less')}</option>
                </select>
                {gather.length > 1 && (
                  <IconButton
                    small
                    icon="x"
                    name={t('gather_remove', { n: i + 1 })}
                    onClick={() => onChange(gather.filter((_, n) => n !== i))}
                  />
                )}
              </span>
            </div>
            <Field label={t('gather_from')}>
              <select
                className="inp"
                value={idOf(term)}
                onChange={(e) => {
                  const to = sources.find((s) => s.id === e.target.value)!;
                  onChange(gather.with(i, { ...beginGather(to), way: term.way }));
                }}
              >
                {!from && <option value={idOf(term)}>{t('gather_gone')}</option>}
                {sources.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
            {from && (
              <>
                <Field label={t('gather_of')}>
                  <select
                    className="inp"
                    value={term.of ?? ''}
                    onChange={(e) => set({ of: e.target.value || undefined })}
                  >
                    {counting.kind === 'number' && <option value="">{t('gather_count')}</option>}
                    {from.of.map((f) => (
                      <option key={f.key} value={f.key}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="fd">
                  <span>{t('gather_where')}</span>
                  <Filter
                    fields={from.fields}
                    where={(term.where ?? []) as Condition[]}
                    most={5}
                    impersonal
                    lasting
                    name={t('gather_where')}
                    onChange={(where) => set({ where })}
                  />
                </div>
              </>
            )}
          </div>
        );
      })}
      {gather.length < 6 && sources.length > 0 && (
        <Button
          kind="gh"
          icon="plus"
          onClick={() =>
            onChange([
              ...gather,
              beginGather(
                sources.find((s) => !gather.some((g) => idOf(g) === s.id)) ?? sources[0]!,
              ),
            ])
          }
        >
          {t('gather_more')}
        </Button>
      )}
      <p className="tx">{t('gather_tip')}</p>
    </div>
  );
}

/** One among a few, by its name. */
export const Among = ({
  label,
  help,
  all,
  value,
  none,
  onChange,
}: {
  label: string;
  help?: string;
  all: { id: string; label: string }[];
  value: string | undefined;
  /** What choosing none of them means. Without it, one is chosen. */
  none?: string;
  onChange(next: string): void;
}) => (
  <Field label={label} {...(help && { help })}>
    <select
      className="inp"
      required={none === undefined}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
    >
      {(none !== undefined || !all.some((a) => a.id === value)) && (
        <option value="">{none ?? t('choose')}</option>
      )}
      {all.map((a) => (
        <option key={a.id} value={a.id}>
          {a.label}
        </option>
      ))}
    </select>
  </Field>
);
