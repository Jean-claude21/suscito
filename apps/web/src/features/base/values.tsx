import { Button, type FileCard, FileRow, Icon, IconButton, tell } from '@kete/ui';
import type { Field, Value, Values } from '@kete/base';
import { Link } from '@tanstack/react-router';
import { useId, useRef, useState } from 'react';
import { cardOf, useCompany, useFile, useRecord, useRecords, useSend } from '../../shared/api.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { fullDate, has, money, number, t } from '../../i18n/index.ts';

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

/** Someone a record names, as they are now. */
function Someone({ id }: { id: string }) {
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
  const { data, isError } = useRecord(id);
  return <>{isError ? t('record_gone') : (data?.title ?? '…')}</>;
}
function OneFile({ id, act }: { id: string; act?: (file: FileCard) => React.ReactNode }) {
  const { path } = useCompany();
  const { data, isError } = useFile(id);
  if (isError) return <span className="tx">{t('file_gone')}</span>;
  if (!data) return <span>…</span>;
  return <FileRow files={[cardOf(path, data)]} {...(act && { act })} />;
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
      case 'file':
        return (
          <FileInput
            id={id}
            multiple={field.multiple}
            pictures={field.pictures}
            value={[value ?? []].flat() as string[]}
            onChange={(next) =>
              onChange(!next.length ? undefined : field.multiple ? next : next[0])
            }
          />
        );
      case 'who':
        return (
          <WhoInput
            id={id}
            multiple={field.multiple}
            required={field.required}
            value={[value ?? []].flat() as string[]}
            onChange={(next) =>
              onChange(!next.length ? undefined : field.multiple ? next : next[0])
            }
          />
        );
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

/** Files sent now, kept with the record once it is saved. */
function FileInput({
  id,
  multiple,
  pictures,
  value,
  onChange,
}: {
  id: string;
  multiple: boolean;
  pictures: boolean;
  value: string[];
  onChange(next: string[]): void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const send = useSend();
  const take = async (files: File[]) => {
    setBusy(true);
    try {
      const sent = [];
      for (const f of multiple ? files : files.slice(0, 1)) sent.push((await send(f)).id);
      onChange(multiple ? [...value, ...sent] : sent);
    } catch (error) {
      tell(error as Error);
    }
    setBusy(false);
  };
  return (
    <span className="links">
      {value.map((one) => (
        <OneFile
          key={one}
          id={one}
          act={(f) => (
            <IconButton
              small
              icon="x"
              name={t('remove_name', { name: f.name })}
              onClick={() => onChange(value.filter((x) => x !== one))}
            />
          )}
        />
      ))}
      {(multiple || !value.length) && (
        <Button
          icon={pictures ? 'image' : 'clip'}
          busy={busy}
          onClick={() => picker.current!.click()}
        >
          {t(busy ? 'loading' : pictures ? 'choose_picture' : 'choose_file')}
        </Button>
      )}
      <input
        ref={picker}
        id={id}
        type="file"
        hidden
        multiple={multiple}
        accept={pictures ? 'image/*' : undefined}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length) void take(files);
        }}
      />
    </span>
  );
}

/** A person or an agent of the company. */
function WhoInput({
  id,
  multiple,
  required,
  value,
  onChange,
}: {
  id: string;
  multiple: boolean;
  required: boolean;
  value: string[];
  onChange(next: string[]): void;
}) {
  const { people, agents } = useTeam();
  const list = (title: string, all: { id: string; name: string }[]) => {
    const left = multiple ? all.filter((w) => !value.includes(w.id)) : all;
    return (
      left.length > 0 && (
        <optgroup label={title}>
          {left.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </optgroup>
      )
    );
  };
  const known = [...people, ...agents].some((w) => w.id === value[0]);
  return (
    <span className="links">
      {multiple &&
        value.map((one) => (
          <span key={one} className="rf">
            <Someone id={one} />
            <IconButton
              small
              icon="x"
              name={t('remove')}
              onClick={() => onChange(value.filter((x) => x !== one))}
            />
          </span>
        ))}
      <select
        id={id}
        className="inp"
        required={required && !(multiple && value.length > 0)}
        value={multiple ? '' : (value[0] ?? '')}
        onChange={(e) => {
          const next = e.target.value;
          onChange(multiple ? [...value, ...(next ? [next] : [])] : next ? [next] : []);
        }}
      >
        <option value="">{t(multiple ? 'add_someone' : 'nobody')}</option>
        {!multiple && value[0] && !known && <option value={value[0]}>{t('someone_gone')}</option>}
        {list(t('people'), people)}
        {list(t('agents'), agents)}
      </select>
    </span>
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
