import type { Field, Value, Values } from '@kete/base';
import { Link } from '@tanstack/react-router';
import { useId, useState } from 'react';
import { useCompany, useRecord, useRecords } from '../api.ts';
import { fullDate, has, money, number, t } from '../i18n/index.ts';
import { Icon } from './icons.tsx';
import { IconButton } from './kit.tsx';

/** The fields of our own actions are named in the reader's language; the others by whoever made them. */
export const fieldLabel = (f: Field, own = false) => {
  const key = `field_${f.key}`;
  return own && has(key) ? t(key) : f.label;
};

export function RecordLink({ id }: { id: string }) {
  const { id: company } = useCompany();
  const { data, isError } = useRecord(id);
  if (isError) return <span className="tx">{t('record_gone')}</span>;
  if (!data) return <span>…</span>;
  return (
    <Link
      className="lnk"
      to="/c/$company/base/$model/$record"
      params={{ company, model: data.model, record: id }}
    >
      {data.title}
    </Link>
  );
}

/** A value, read. */
export function Shown({ field, value }: { field: Field; value: Value | undefined }) {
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
        <>
          {field.time
            ? fullDate(value as string)
            : new Date(`${value as string}T12:00`).toLocaleDateString(
                document.documentElement.lang,
                { dateStyle: 'medium' },
              )}
        </>
      );
    case 'checkbox':
      return <>{value ? t('yes') : t('no')}</>;
    case 'choice':
      return <>{Array.isArray(value) ? value.join(', ') : (value as string)}</>;
    case 'link':
      return (
        <span className="links">
          {[value].flat().map((id) => (
            <RecordLink key={id as string} id={id as string} />
          ))}
        </span>
      );
    case 'text':
      // Only an address the field itself checked becomes a link, and it opens apart.
      return field.format === 'url' ? (
        <a className="lnk" href={value as string} target="_blank" rel="noopener noreferrer">
          {value as string}
        </a>
      ) : (
        <span className="said">{value as string}</span>
      );
  }
}

/** A value, written. `undefined` clears it. */
export function Input({
  field,
  value,
  onChange,
  own,
}: {
  field: Field;
  value: Value | undefined;
  onChange(value: Value | undefined): void;
  own?: boolean;
}) {
  const id = useId();
  const title = fieldLabel(field, own);
  const text = typeof value === 'string' ? value : '';
  const common = { id, className: 'inp', required: field.required };
  const control = () => {
    switch (field.kind) {
      case 'text':
        return field.long ? (
          <textarea
            {...common}
            rows={Math.min(14, Math.max(3, text.split('\n').length + 1))}
            value={text}
            onChange={(e) => onChange(e.target.value || undefined)}
          />
        ) : (
          <input
            {...common}
            type={{ plain: 'text', email: 'email', phone: 'tel', url: 'url' }[field.format]}
            maxLength={500}
            value={text}
            onChange={(e) => onChange(e.target.value || undefined)}
          />
        );
      case 'number':
        return (
          <span className="unit">
            <input
              {...common}
              type="number"
              step="any"
              min={field.min}
              max={field.max}
              value={typeof value === 'number' ? value : ''}
              onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.valueAsNumber)}
            />
            {field.unit}
          </span>
        );
      case 'money': {
        const amount = value && typeof value === 'object' && 'amount' in value ? value : null;
        const currency = amount?.currency ?? field.currency;
        return (
          <span className="unit">
            <input
              {...common}
              type="number"
              step="0.01"
              value={amount?.amount ?? ''}
              onChange={(e) =>
                onChange(e.target.value === '' ? undefined : { amount: e.target.value, currency })
              }
            />
            {currency}
          </span>
        );
      }
      case 'date':
        return (
          <input
            {...common}
            type={field.time ? 'datetime-local' : 'date'}
            value={text}
            onChange={(e) => onChange(e.target.value || undefined)}
          />
        );
      case 'checkbox':
        return (
          <span className="yes">
            <input
              id={id}
              type="checkbox"
              checked={value === true}
              onChange={(e) => onChange(e.target.checked)}
            />
          </span>
        );
      case 'choice': {
        if (!field.multiple)
          return (
            <select
              {...common}
              value={text}
              onChange={(e) => onChange(e.target.value || undefined)}
            >
              <option value="">{t('choose')}</option>
              {field.options.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          );
        const list = Array.isArray(value) ? value : [];
        return (
          <span className="opts" role="group" aria-labelledby={`${id}-l`}>
            {field.options.map((o) => (
              <label key={o}>
                <input
                  type="checkbox"
                  checked={list.includes(o)}
                  onChange={(e) => {
                    const next = e.target.checked ? [...list, o] : list.filter((x) => x !== o);
                    onChange(next.length ? next : undefined);
                  }}
                />
                {o}
              </label>
            ))}
          </span>
        );
      }
      case 'link':
        return (
          <LinkInput
            id={id}
            model={field.model}
            multiple={field.multiple}
            value={value as string | string[] | undefined}
            onChange={onChange}
          />
        );
    }
  };
  return (
    <div className="fd">
      <span id={`${id}-l`}>
        <label htmlFor={id}>
          {title}
          {!field.required && <i className="opt"> {t('optional')}</i>}
        </label>
      </span>
      {control()}
      {field.help && <small className="tx">{field.help}</small>}
    </div>
  );
}

/** Finds a record of a model by its name. */
function LinkInput({
  id,
  model,
  multiple,
  value,
  onChange,
}: {
  id: string;
  model: string;
  multiple: boolean;
  value: string | string[] | undefined;
  onChange(value: Value | undefined): void;
}) {
  const [text, setText] = useState('');
  const chosen = value ? [value].flat() : [];
  const { data } = useRecords(
    { model, where: [{ field: 'title', is: 'contains', value: text }], limit: 8 },
    text.trim().length > 0,
  );
  const found = text.trim()
    ? (data?.pages.flatMap((p) => p.records) ?? []).filter((r) => !chosen.includes(r.id))
    : [];
  const set = (next: string[]) => onChange(!next.length ? undefined : multiple ? next : next[0]);
  return (
    <span className="find">
      {chosen.map((one) => (
        <span key={one} className="rf">
          <RecordLink id={one} />
          <IconButton
            small
            icon="x"
            name={t('remove')}
            onClick={() => set(chosen.filter((x) => x !== one))}
          />
        </span>
      ))}
      {(multiple || !chosen.length) && (
        <input
          id={id}
          className="inp"
          type="search"
          autoComplete="off"
          value={text}
          placeholder={t('search_record')}
          onChange={(e) => setText(e.target.value)}
        />
      )}
      {found.length > 0 && (
        <span className="found">
          {found.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                set(multiple ? [...chosen, r.id] : [r.id]);
                setText('');
              }}
            >
              <Icon name="plus" size={13} />
              {r.title}
            </button>
          ))}
        </span>
      )}
      {!!text.trim() && data && !found.length && <small className="tx">{t('nothing_found')}</small>}
    </span>
  );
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
            <Shown field={f} value={values[f.key]} />
          </dd>
        </div>
      ))}
  </dl>
);
