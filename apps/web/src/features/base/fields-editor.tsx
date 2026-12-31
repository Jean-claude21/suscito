import { Button, Field, IconButton } from '@kete/ui';
import type { Breaches, FieldKind } from '@kete/base';
import { useEffect, useState } from 'react';
import { useModels } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { ColumnsEditor } from './columns-editor.tsx';
import { type Draft, newColumn, newDraft, sectioned } from './drafts.ts';
import { GroupPick } from './group-pick.tsx';
import { FieldSettings } from './field-settings.tsx';
import { canBeUnique } from './kinds.ts';
import { Breach } from './rules-editor.tsx';

const KINDS: FieldKind[] = [
  'text',
  'number',
  'money',
  'date',
  'choice',
  'checkbox',
  'link',
  'who',
  'file',
  'lines',
  'serial',
];
const ONLY_IN_MODEL: FieldKind[] = ['lines', 'serial'];

/** What a model has and a form filled once does not: sections, blocks, what works by itself. */
export interface OfModel {
  /** Which one, once it is kept: others may lead to it. */
  id: string | undefined;
  /** What is known of the doubles, by field. */
  doubles: Record<string, Breaches>;
  onBlock(): void;
  onKeep(section: string): void;
}

export function FieldsEditor({
  drafts,
  ofModel,
  onChange,
  locked = [],
  without = [],
}: {
  drafts: Draft[];
  ofModel?: OfModel;
  onChange(next: Draft[]): void;
  locked?: string[];
  /** Kinds that mean nothing here. */
  without?: FieldKind[];
}) {
  const banned = ofModel ? without : [...without, ...ONLY_IN_MODEL];
  const [fresh, setFresh] = useState<string>();
  const add = (section?: string) => {
    const made = newDraft('text', section);
    // Right after those of its section, so that it shows where it was asked.
    const at = drafts.findLastIndex((d) => (d.section ?? '') === (section ?? ''));
    setFresh(made.id);
    onChange(at < 0 ? [made, ...drafts] : drafts.toSpliced(at + 1, 0, made));
  };
  const row = (d: Draft, among: Draft[]) => (
    <OneField
      key={d.id}
      draft={d}
      drafts={drafts}
      among={among}
      ofModel={ofModel}
      fixed={locked.includes(d.key)}
      without={banned}
      fresh={d.id === fresh}
      onChange={onChange}
    />
  );
  const groups = sectioned(drafts);
  if (!ofModel)
    return (
      <div className="fes">
        {drafts.map((d) => row(d, drafts))}
        <Button icon="plus" onClick={() => onChange([...drafts, newDraft()])}>
          {t('add_field')}
        </Button>
      </div>
    );
  const names = groups.map((g) => g.name).filter(Boolean);
  const newSection = () => {
    let name = t('new_section');
    for (let n = 2; names.includes(name); n++) name = `${t('new_section')} ${n}`;
    onChange([...drafts, newDraft('text', name)]);
  };
  return (
    <div className="fes">
      {groups.map(({ name, fields }, i) => (
        <section key={i} className="fsec" aria-label={name || t('fields')}>
          {name && (
            <header>
              <SectionName
                name={name}
                taken={names}
                onChange={(next) =>
                  onChange(
                    drafts.map((d) =>
                      d.section === name ? ({ ...d, section: next } as Draft) : d,
                    ),
                  )
                }
              />
              <Button kind="gh" icon="save" onClick={() => ofModel.onKeep(name)}>
                {t('keep_block')}
              </Button>
              <IconButton
                icon="trash"
                name={t('remove_section', { name })}
                onClick={() => onChange(drafts.filter((d) => d.section !== name))}
              />
            </header>
          )}
          {fields.map((d) => row(d, fields))}
          <Button kind="gh" icon="plus" onClick={() => add(name || undefined)}>
            {t('add_field')}
          </Button>
        </section>
      ))}
      <div className="row">
        <Button icon="box" onClick={ofModel.onBlock}>
          {t('add_block')}
        </Button>
        <Button kind="gh" icon="plus" onClick={newSection}>
          {t('add_section')}
        </Button>
      </div>
    </div>
  );
}

/** Kept while it is written: an empty name, or one already there, would join two sections. */
function SectionName({
  name,
  taken,
  onChange,
}: {
  name: string;
  taken: string[];
  onChange(next: string): void;
}) {
  const [text, setText] = useState(name);
  useEffect(() => setText(name), [name]);
  return (
    <input
      className="inp"
      aria-label={t('section_name')}
      maxLength={60}
      value={text}
      onChange={(e) => {
        const next = e.target.value;
        setText(next);
        if (next.trim() && next === next.trim() && !taken.includes(next)) onChange(next);
      }}
      onBlur={() => setText(name)}
    />
  );
}

function OneField({
  draft: d,
  drafts,
  among,
  ofModel,
  fixed,
  without,
  fresh,
  onChange,
}: {
  draft: Draft;
  drafts: Draft[];
  /** Those of its section. */
  among: Draft[];
  ofModel: OfModel | undefined;
  fixed: boolean;
  without: FieldKind[];
  fresh: boolean;
  onChange(next: Draft[]): void;
}) {
  const { data: models = [] } = useModels();
  const set = (patch: object) =>
    onChange(drafts.map((x) => (x.id === d.id ? ({ ...x, ...patch } as Draft) : x)));
  const swap = (other: Draft | undefined) =>
    other &&
    (() => onChange(drafts.map((x) => (x.id === d.id ? other : x.id === other.id ? d : x))));
  const here = among.indexOf(d);
  const derived = d.kind === 'serial' || ('calc' in d && !!d.calc);
  return (
    <fieldset className="fe">
      <legend className="sr">{d.label || t('new_field')}</legend>
      <Field label={t('field_label')}>
        <input
          className="inp"
          autoFocus={fresh}
          required={!!d.kept || fixed}
          maxLength={60}
          value={d.label}
          onChange={(e) => set({ label: e.target.value })}
        />
      </Field>
      <Field label={t('field_kind')}>
        <select
          className="inp"
          disabled={!!d.kept}
          value={d.kind}
          onChange={(e) => {
            const kind = e.target.value as FieldKind;
            const { id, key, label, help, required, section } = d;
            const next = {
              id,
              key,
              label,
              kind,
              ...(help ? { help } : {}),
              ...(required && kind !== 'serial' ? { required } : {}),
              ...(section ? { section } : {}),
              ...(kind === 'choice' ? { options: [] } : {}),
              ...(kind === 'link' ? { model: models[0]?.id ?? '' } : {}),
              ...(kind === 'lines' ? { columns: [newColumn(t('column_first'))] } : {}),
              ...(kind === 'serial' ? { yearly: true } : {}),
            } as Draft;
            onChange(drafts.map((x) => (x.id === d.id ? next : x)));
          }}
        >
          {KINDS.filter(
            (k) => k === d.kind || (!without.includes(k) && (k !== 'link' || models.length > 0)),
          ).map((k) => (
            <option key={k} value={k}>
              {t(`kind_${k}`)}
            </option>
          ))}
        </select>
      </Field>
      {!fixed ? (
        <IconButton
          icon="trash"
          name={t('remove_field', { name: d.label })}
          onClick={() => onChange(drafts.filter((x) => x.id !== d.id))}
        />
      ) : (
        <span />
      )}
      {d.kind === 'choice' && (
        <Field label={t('field_options')}>
          <textarea
            className="inp"
            rows={3}
            required
            value={d.options.join('\n')}
            onChange={(e) => set({ options: e.target.value.split('\n') })}
          />
        </Field>
      )}
      {d.kind === 'link' && (
        <Field label={t('field_model')}>
          <select
            className="inp"
            disabled={!!d.kept}
            value={d.model}
            onChange={(e) => set({ model: e.target.value })}
          >
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      {d.kind === 'serial' && <SerialSettings draft={d} set={set} />}
      {d.kind === 'lines' && ofModel && <GroupPick draft={d} drafts={drafts} set={set} />}
      {d.kind === 'lines' && !d.calc && (
        <ColumnsEditor
          columns={d.columns}
          beside={drafts}
          onChange={(columns) => set({ columns })}
        />
      )}
      {(!fixed || ofModel) && !derived && <Options {...{ d, fixed, ofModel, set }} />}
      {ofModel && 'unique' in d && d.unique && <Breach unique of={ofModel.doubles[d.key]} />}
      {ofModel && (
        <FieldSettings
          draft={d}
          drafts={drafts}
          here={ofModel.id}
          sections={[...new Set(drafts.flatMap((x) => x.section ?? []))]}
          onChange={set}
          onMove={{ up: swap(among[here - 1]), down: swap(among[here + 1]) }}
        />
      )}
    </fieldset>
  );
}

function SerialSettings({
  draft: d,
  set,
}: {
  draft: Extract<Draft, { kind: 'serial' }>;
  set(patch: object): void;
}) {
  const parts = [
    d.prefix?.trim(),
    d.yearly && new Date().getFullYear(),
    '1'.padStart(d.digits ?? 4, '0'),
  ];
  return (
    <div className="serial">
      <Field label={t('serial_prefix')}>
        <input
          className="inp"
          maxLength={12}
          placeholder={t('serial_prefix_ex')}
          value={d.prefix ?? ''}
          onChange={(e) => set({ prefix: e.target.value })}
        />
      </Field>
      <span className="opts">
        <label>
          <input
            type="checkbox"
            checked={d.yearly ?? false}
            onChange={(e) => set({ yearly: e.target.checked })}
          />
          {t('serial_yearly')}
        </label>
      </span>
      <p className="tx">{t('serial_like', { example: parts.filter(Boolean).join('-') })}</p>
    </div>
  );
}

function Options({
  d,
  fixed,
  ofModel,
  set,
}: {
  d: Draft;
  fixed: boolean;
  ofModel: OfModel | undefined;
  set(patch: object): void;
}) {
  const box = (label: string, checked: boolean, patch: (on: boolean) => object) => (
    <label>
      <input type="checkbox" checked={checked} onChange={(e) => set(patch(e.target.checked))} />
      {label}
    </label>
  );
  return (
    <span className="opts">
      {!fixed && box(t('required'), d.required ?? false, (on) => ({ required: on }))}
      {ofModel &&
        canBeUnique(d) &&
        box(t('field_unique'), ('unique' in d && d.unique) ?? false, (on) => ({
          unique: on || undefined,
        }))}
      {d.kind === 'text' &&
        !fixed &&
        box(t('field_long'), d.long ?? false, (on) => ({
          long: on,
          ...(on && { unique: undefined }),
        }))}
      {['choice', 'link', 'who', 'file'].includes(d.kind) &&
        !d.kept &&
        box(t('field_multiple'), ('multiple' in d && d.multiple) ?? false, (multiple) => ({
          multiple,
          ...(d.kind === 'link' && { unique: undefined }),
        }))}
      {d.kind === 'choice' &&
        !d.multiple &&
        box(t('field_step'), d.step ?? false, (step) => ({ step }))}
      {d.kind === 'file' &&
        box(t('field_pictures'), d.pictures ?? false, (pictures) => ({ pictures }))}
      {d.kind === 'date' && !d.kept && box(t('field_time'), d.time ?? false, (time) => ({ time }))}
    </span>
  );
}
