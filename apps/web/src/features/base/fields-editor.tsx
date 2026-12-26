import { Button, Field, IconButton } from '@kete/ui';
import type { Breaches, FieldInput, FieldKind } from '@kete/base';
import { useModels } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { canBeUnique } from './unique.ts';
import { Breach } from './rules-editor.tsx';

/** A field being written: its key is made from its name, once. `kept` ones keep their kind. */
export type Draft = FieldInput & { kept?: boolean; id: string };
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
];

export const toDrafts = (fields: FieldInput[], kept = true): Draft[] =>
  fields.map((f) => ({ ...f, kept, id: f.key }));
export const newDraft = (kind: FieldKind = 'text'): Draft =>
  ({ id: crypto.randomUUID(), key: '', label: '', kind }) as Draft;

/** Accents and signs leave the key; the label keeps them. */
export function slug(text: string, taken: string[], fallback = 'field'): string {
  const plain = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^[^a-z]+|_+$/g, '')
    .slice(0, 32);
  const start = plain || fallback;
  let key = start;
  for (let n = 2; taken.includes(key); n++) key = `${start}_${n}`;
  return key;
}

export function fromDrafts(drafts: Draft[]): FieldInput[] {
  const taken = drafts.filter((d) => d.kept).map((d) => d.key);
  // A line left empty is not a field.
  const named = drafts.filter((d) => d.kept || d.label.trim());
  return named.map(({ kept, id: _, ...f }) => {
    if (kept) return f as FieldInput;
    const key = slug(f.label, taken);
    taken.push(key);
    const field = { ...f, key } as FieldInput;
    if (field.kind === 'choice') field.options = field.options.map((o) => o.trim()).filter(Boolean);
    return field;
  });
}

/** The key each draft will have once saved. */
export const keysOf = (drafts: Draft[]): Map<string, string> => {
  const named = drafts.filter((d) => d.kept || d.label.trim());
  const fields = fromDrafts(drafts);
  return new Map(named.map((d, i) => [d.id, fields[i]!.key]));
};

export function FieldsEditor({
  drafts,
  doubles,
  onChange,
  locked = [],
  without = [],
}: {
  drafts: Draft[];
  /** Given when a field may be unique: what is known of its doubles, by field. */
  doubles?: Record<string, Breaches> | undefined;
  onChange(next: Draft[]): void;
  locked?: string[];
  /** Kinds that mean nothing here. */
  without?: FieldKind[];
}) {
  const { data: models = [] } = useModels();
  const set = (id: string, patch: Partial<Draft>) =>
    onChange(drafts.map((d) => (d.id === id ? ({ ...d, ...patch } as Draft) : d)));
  return (
    <div className="fes">
      {drafts.map((d) => {
        const fixed = locked.includes(d.key);
        return (
          <fieldset key={d.id} className="fe">
            <legend className="sr">{d.label || t('new_field')}</legend>
            <Field label={t('field_label')}>
              <input
                className="inp"
                required={!!d.kept || fixed}
                maxLength={60}
                value={d.label}
                onChange={(e) => set(d.id, { label: e.target.value })}
              />
            </Field>
            <Field label={t('field_kind')}>
              <select
                className="inp"
                disabled={!!d.kept}
                value={d.kind}
                onChange={(e) => {
                  const kind = e.target.value as FieldKind;
                  const { id, key, label, help, required } = d;
                  const next = {
                    id,
                    key,
                    label,
                    kind,
                    ...(help ? { help } : {}),
                    ...(required ? { required } : {}),
                  };
                  onChange(
                    drafts.map((x) =>
                      x.id !== d.id
                        ? x
                        : ({
                            ...next,
                            ...(kind === 'choice' ? { options: [] } : {}),
                            ...(kind === 'link' ? { model: models[0]?.id ?? '' } : {}),
                          } as Draft),
                    ),
                  );
                }}
              >
                {KINDS.filter(
                  (k) =>
                    k === d.kind || (!without.includes(k) && (k !== 'link' || models.length > 0)),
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
                  onChange={(e) => set(d.id, { options: e.target.value.split('\n') })}
                />
              </Field>
            )}
            {d.kind === 'link' && (
              <Field label={t('field_model')}>
                <select
                  className="inp"
                  disabled={!!d.kept}
                  value={d.model}
                  onChange={(e) => set(d.id, { model: e.target.value })}
                >
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {(!fixed || doubles) && (
              <span className="opts">
                {!fixed && (
                  <label>
                    <input
                      type="checkbox"
                      checked={d.required ?? false}
                      onChange={(e) => set(d.id, { required: e.target.checked })}
                    />
                    {t('required')}
                  </label>
                )}
                {doubles && canBeUnique(d) && (
                  <label>
                    <input
                      type="checkbox"
                      checked={('unique' in d && d.unique) ?? false}
                      onChange={(e) => set(d.id, { unique: e.target.checked || undefined })}
                    />
                    {t('field_unique')}
                  </label>
                )}
                {d.kind === 'text' && !fixed && (
                  <label>
                    <input
                      type="checkbox"
                      checked={d.long ?? false}
                      onChange={(e) =>
                        set(d.id, {
                          long: e.target.checked,
                          ...(e.target.checked && { unique: undefined }),
                        })
                      }
                    />
                    {t('field_long')}
                  </label>
                )}
                {['choice', 'link', 'who', 'file'].includes(d.kind) && !d.kept && (
                  <label>
                    <input
                      type="checkbox"
                      checked={('multiple' in d && d.multiple) ?? false}
                      onChange={(e) =>
                        set(d.id, {
                          multiple: e.target.checked,
                          ...(d.kind === 'link' && { unique: undefined }),
                        })
                      }
                    />
                    {t('field_multiple')}
                  </label>
                )}
                {d.kind === 'choice' && !d.multiple && (
                  <label>
                    <input
                      type="checkbox"
                      checked={d.step ?? false}
                      onChange={(e) => set(d.id, { step: e.target.checked })}
                    />
                    {t('field_step')}
                  </label>
                )}
                {d.kind === 'file' && (
                  <label>
                    <input
                      type="checkbox"
                      checked={d.pictures ?? false}
                      onChange={(e) => set(d.id, { pictures: e.target.checked })}
                    />
                    {t('field_pictures')}
                  </label>
                )}
                {d.kind === 'date' && !d.kept && (
                  <label>
                    <input
                      type="checkbox"
                      checked={d.time ?? false}
                      onChange={(e) => set(d.id, { time: e.target.checked })}
                    />
                    {t('field_time')}
                  </label>
                )}
              </span>
            )}
            {'unique' in d && d.unique && <Breach unique of={doubles?.[d.key]} />}
          </fieldset>
        );
      })}
      <Button icon="plus" onClick={() => onChange([...drafts, newDraft()])}>
        {t('add_field')}
      </Button>
    </div>
  );
}
