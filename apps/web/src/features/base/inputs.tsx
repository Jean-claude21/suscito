// A value being written, by the kind of its field.
import { Button, Icon, IconButton, tell } from '@kete/ui';
import { Writing } from '@kete/writing';
import type { Field, Line, Value } from '@kete/base';
import { serialOf } from '@kete/base/form';
import { useId, useRef, useState } from 'react';
import { useModels, useRecords, useSend } from '../../shared/api.ts';
import { useTeam } from '../../shared/team.tsx';
import { t } from '../../i18n/index.ts';
import { LinesTable } from './lines.tsx';
import { fieldLabel, OneFile, Someone, RecordLink, useTold } from './values.tsx';

interface Written {
  field: Field;
  value: Value | undefined;
  /** `undefined` clears it. */
  onChange(value: Value | undefined): void;
}

/** What one writes a value with, by itself. `name` says it aloud where no label stands. */
export function Control({
  field,
  value,
  onChange,
  id: given,
  name,
}: Written & { id?: string; name?: string }) {
  const own = useId();
  const id = given ?? own;
  const text = typeof value === 'string' ? value : '';
  const common = { id, className: 'inp', required: field.required, 'aria-label': name };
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
            aria-label={name}
            checked={value === true}
            onChange={(e) => onChange(e.target.checked)}
          />
        </span>
      );
    case 'choice': {
      if (!field.multiple)
        return (
          <select {...common} value={text} onChange={(e) => onChange(e.target.value || undefined)}>
            <option value="">{t('choose')}</option>
            {field.options.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        );
      const list = Array.isArray(value) ? (value as string[]) : [];
      return (
        <span
          className="opts"
          role="group"
          {...(name ? { 'aria-label': name } : { 'aria-labelledby': `${id}-l` })}
        >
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
          onChange={(next) => onChange(!next.length ? undefined : field.multiple ? next : next[0])}
        />
      );
    case 'who':
      return (
        <WhoInput
          id={id}
          multiple={field.multiple}
          required={field.required}
          value={[value ?? []].flat() as string[]}
          onChange={(next) => onChange(!next.length ? undefined : field.multiple ? next : next[0])}
        />
      );
    case 'link':
      return (
        <LinkInput
          id={id}
          name={name}
          model={field.model}
          multiple={field.multiple}
          value={value as string | string[] | undefined}
          onChange={onChange}
        />
      );
    case 'lines':
      return (
        <LinesTable
          field={field}
          value={(value as Line[] | undefined) ?? []}
          onChange={(next) => onChange(next.length ? next : undefined)}
        />
      );
    case 'serial':
      // Nobody writes it.
      return <output id={id}>{text || t('serial_later')}</output>;
  }
}

/** A value, written, under its name. `plain`: a long text leaves as it is, without a form. */
export function Input({
  own,
  plain = own,
  ...written
}: Written & { own?: boolean; plain?: boolean }) {
  const { field } = written;
  const id = useId();
  const title = fieldLabel(field, own);
  const label = (
    <>
      {title}
      {!field.required && field.kind !== 'checkbox' && <i> {t('optional')}</i>}
    </>
  );
  if (field.kind === 'text' && field.long && !plain)
    return (
      <Writing
        label={label}
        name={title}
        help={field.help}
        required={field.required}
        value={typeof written.value === 'string' ? written.value : ''}
        onChange={(text) => written.onChange(text || undefined)}
      />
    );
  return (
    <div className="fd">
      <span id={`${id}-l`}>
        <label htmlFor={id}>{label}</label>
      </span>
      <Control {...written} id={id} />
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

/** Finds a record of a model by its name, or by its number when it has one. */
function LinkInput({
  id,
  name,
  model,
  multiple,
  value,
  onChange,
}: {
  id: string;
  name: string | undefined;
  model: string;
  multiple: boolean;
  value: string | string[] | undefined;
  onChange(value: Value | undefined): void;
}) {
  const [text, setText] = useState('');
  const chosen = value ? [value].flat() : [];
  const said = useTold();
  const { data: models = [] } = useModels();
  const serial = serialOf(models.find((m) => m.id === model)?.fields ?? []);
  const asked = text.trim().length > 0;
  const by = (field: string) => ({
    model,
    where: [{ field, is: 'contains' as const, value: text }],
    limit: 8,
  });
  const { data } = useRecords(by('title'), asked);
  const { data: numbered } = useRecords(by(serial ?? 'title'), asked && !!serial);
  const all = [data, numbered].flatMap((d) => d?.pages.flatMap((p) => p.records) ?? []);
  const found = asked
    ? [...new Map(all.map((r) => [r.id, r])).values()].filter((r) => !chosen.includes(r.id))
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
          aria-label={name}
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
              {said(r)}
            </button>
          ))}
        </span>
      )}
      {asked && data && (!serial || numbered) && !found.length && (
        <small className="tx">{t('nothing_found')}</small>
      )}
    </span>
  );
}
