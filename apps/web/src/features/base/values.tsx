import { createContext, useContext } from 'react';
import { bare, Markdown, type FileCard, FileRow } from '@kete/ui';
import type { Field, Line, Value, Values } from '@kete/base';
import { serialOf } from '@kete/base/form';
import { Link } from '@tanstack/react-router';
import { cardOf, useCompany, useFile, useModels, useRecord } from '../../shared/api.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { fullDate, has, money, number, t } from '../../i18n/index.ts';
import { LinesTable } from './lines.tsx';

/** The fields of our own actions are named in the reader's language; the others by whoever made them. */
export const fieldLabel = (f: Field, own = false) => {
  const key = `field_${f.key}`;
  return own && has(key) ? t(key) : f.label;
};

/** Records that a trial made, and that are nowhere else: their names. */
export const TriedRecords = createContext<ReadonlyMap<string, string>>(new Map());

/** What tells a record from another: its number when its model gives one, then its name. */
export const told = (r: { title: string; number?: string | undefined }) =>
  [r.number, r.title].filter(Boolean).join(' · ');
export function useTold() {
  const { data: models = [] } = useModels();
  return (r: { title: string; model: string; values: Values }) => {
    const key = serialOf(models.find((m) => m.id === r.model)?.fields ?? []);
    return told({ title: r.title, number: key && (r.values[key] as string | undefined) });
  };
}

export function RecordLink({
  id,
  model,
  brief,
}: {
  id: string;
  /** The table it is in, when that is known: closed to the reader, the record is not asked for. */
  model?: string | undefined;
  brief?: boolean | undefined;
}) {
  const { id: company } = useCompany();
  const tried = useContext(TriedRecords).get(id);
  const { data: models } = useModels();
  const shut = !!model && !!models && !models.some((m) => m.id === model);
  const known = !model || !!models;
  const { data, isError } = useRecord(tried === undefined && known && !shut ? id : undefined);
  const said = useTold();
  if (tried !== undefined) return <span>{tried}</span>;
  // In a list, what is closed to the reader is not said again on every line.
  if (shut || isError) return brief ? null : <span className="tx">{t('record_kept')}</span>;
  if (!data) return <span>…</span>;
  return (
    <Link
      className="lnk"
      to="/c/$company/base/$model/$record"
      params={{ company, model: data.model, record: id }}
    >
      {said(data)}
    </Link>
  );
}

/** Someone a record names, as they are now. */
export function Someone({ id }: { id: string }) {
  const { who, loaded } = useTeam();
  const found = who(id);
  if (!loaded) return <span>…</span>;
  return (
    <span className="smo">
      <Face who={found} size={18} awake />
      {found?.name ?? t('someone_gone')}
    </span>
  );
}

/** The name of what an id leads to, for where only words fit. */
export function RecordName({ id }: { id: string }) {
  const tried = useContext(TriedRecords).get(id);
  const { data, isError } = useRecord(tried === undefined ? id : undefined);
  const said = useTold();
  return <>{tried !== undefined ? tried : isError ? t('record_kept') : data ? said(data) : '…'}</>;
}

export function OneFile({ id, act }: { id: string; act?: (file: FileCard) => React.ReactNode }) {
  const { path } = useCompany();
  const { data, isError } = useFile(id);
  if (isError) return <span className="tx">{t('file_gone')}</span>;
  if (!data) return <span>…</span>;
  return <FileRow files={[cardOf(path, data)]} {...(act && { act })} />;
}

/** A value, read. */
export function Shown({
  field,
  value,
  brief,
  plain,
}: {
  field: Field;
  value: Value | undefined;
  /** Where there is only room for a word. */
  brief?: boolean;
  /** It leaves, or came, as it is: its signs are part of it. */
  plain?: boolean | undefined;
}) {
  if (value === undefined) return <span className="tx">{t('not_filled')}</span>;
  switch (field.kind) {
    case 'number':
      return <>{`${number(value as number)}${field.unit ? ` ${field.unit}` : ''}`}</>;
    case 'money': {
      const { amount, currency } = value as { amount: string; currency: string };
      return <>{money(amount, currency)}</>;
    }
    case 'date':
      return (
        <span className="day1">
          {field.time
            ? fullDate(value as string)
            : new Date(`${value as string}T12:00`).toLocaleDateString(
                document.documentElement.lang,
                { dateStyle: 'medium' },
              )}
        </span>
      );
    case 'checkbox':
      return <>{value ? t('yes') : t('no')}</>;
    case 'choice':
      return <>{Array.isArray(value) ? value.join(', ') : (value as string)}</>;
    case 'file':
      return (
        <span className="links">
          {([value].flat() as string[]).map((id) => (
            <OneFile key={id} id={id} />
          ))}
        </span>
      );
    case 'who':
      return (
        <span className="links">
          {([value].flat() as string[]).map((id) => (
            <Someone key={id} id={id} />
          ))}
        </span>
      );
    case 'link':
      return (
        <span className="links">
          {[value].flat().map((id) => (
            <RecordLink key={id as string} id={id as string} model={field.model} brief={brief} />
          ))}
        </span>
      );
    case 'lines': {
      const lines = value as Line[];
      if (brief) return <>{t('n_lines', { n: lines.length })}</>;
      return <LinesTable field={field} value={lines} />;
    }
    case 'serial':
      return <span className="num1">{value as string}</span>;
    case 'text':
      if (field.long && !plain)
        return brief ? <>{bare(value as string)}</> : <Markdown text={value as string} hand />;
      // Only an address the field itself checked becomes a link, and it opens apart.
      return field.format === 'url' ? (
        <a className="lnk" href={value as string} target="_blank" rel="noopener noreferrer">
          {value as string}
        </a>
      ) : (
        <span className="asis">{value as string}</span>
      );
  }
}

export const ValueList = ({
  fields,
  values,
  own,
}: {
  fields: Field[];
  values: Values;
  own?: boolean;
}) => (
  <dl className="vals">
    {fields
      .filter((f) => values[f.key] !== undefined)
      .map((f) => (
        <div key={f.key}>
          <dt>{fieldLabel(f, own)}</dt>
          <dd>
            <Shown field={f} value={values[f.key]} plain={own} />
          </dd>
        </div>
      ))}
  </dl>
);
