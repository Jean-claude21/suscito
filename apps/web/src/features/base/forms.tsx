// A record or a model, written by hand.
import { Button, Dialog, Field, FormError, Sure, tell } from '@kete/ui';
import type { OpInput, Values } from '@kete/base';
import { useNavigate } from '@tanstack/react-router';
import { type FormEvent, useState } from 'react';
import {
  ApiError,
  type ChangeJ,
  type EntryJ,
  type ModelJ,
  useCompany,
  useWrite,
} from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import {
  type Draft,
  FieldsEditor,
  fromDrafts,
  keysOf,
  newDraft,
  toDrafts,
} from './fields-editor.tsx';
import { Input } from './inputs.tsx';
import { fromRules, pruned, type RuleDraft, RulesEditor, useBreaches } from './rules-editor.tsx';
import { live } from './base.tsx';
import { Record } from './record.tsx';

/** Creates a record, or corrects one. Only what changed is written, and never over someone else. */
export function RecordForm({
  model,
  record,
  onClose,
  onDone,
}: {
  model: ModelJ;
  record?: EntryJ;
  onClose(): void;
  onDone?(id: string): void;
}) {
  const fields = live(model);
  const [values, setValues] = useState<Values>(record?.values ?? {});
  const write = useWrite({ quiet: true });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const patch: Record<string, unknown> = {};
    for (const f of fields)
      if (JSON.stringify(values[f.key]) !== JSON.stringify(record?.values[f.key]))
        patch[f.key] = values[f.key] ?? null;
    if (record && !Object.keys(patch).length) return onClose();
    const sources = Object.fromEntries(
      Object.keys(patch)
        .filter((k) => patch[k] !== null)
        .map((k) => [k, { how: 'said' as const }]),
    );
    const op: OpInput = record
      ? { kind: 'record.update', record: record.id, values: patch, sources, expect: record.version }
      : { kind: 'record.create', model: model.id, values: patch, sources };
    write.mutate(
      { ops: [op] },
      {
        onSuccess: (change) => {
          onClose();
          tell(t('saved'));
          onDone?.(change.effects[0]!.id);
        },
      },
    );
  };
  const refused =
    write.error instanceof ApiError
      ? (write.error.details.problems as { key: string }[] | undefined)
      : undefined;
  return (
    <Dialog
      title={record ? record.title : t('new_record', { model: model.name })}
      onClose={onClose}
    >
      <form className="ed" onSubmit={submit}>
        {fields.map((f) => (
          <Input
            key={f.key}
            field={f}
            value={values[f.key]}
            onChange={(v) => {
              const next = { ...values };
              if (v === undefined) delete next[f.key];
              else next[f.key] = v;
              setValues(next);
            }}
          />
        ))}
        <FormError error={write.error} />
        {refused && (
          <p className="bad">
            {refused.map((p) => fields.find((f) => f.key === p.key)?.label ?? p.key).join(', ')}
          </p>
        )}
        <div className="row">
          <Button type="submit" kind="pri" busy={write.isPending}>
            {t('save')}
          </Button>
          <Button kind="gh" onClick={onClose}>
            {t('cancel')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function ModelForm({
  model,
  onClose,
  onDone,
}: {
  model?: ModelJ;
  onClose(): void;
  /** Where to go once saved. By default, to its records. */
  onDone?(id: string): void;
}) {
  const { id: company } = useCompany();
  const go = useNavigate();
  const [name, setName] = useState(model?.name ?? '');
  const [about, setAbout] = useState(model?.description ?? '');
  const [fields, setFields] = useState<Draft[]>(() =>
    model
      ? toDrafts(live(model))
      : [
          {
            id: 'title',
            key: 'title',
            label: t('default_title'),
            kind: 'text',
            required: true,
            kept: true,
          },
          newDraft(),
        ],
  );
  const [rules, setRules] = useState<RuleDraft[]>(model?.rules ?? []);
  const keys = keysOf(fields);
  const kept = { fields: fromDrafts(fields), rules: fromRules(rules, (id) => keys.get(id) ?? id) };
  const said = useBreaches(model?.id, kept.fields, kept.rules);
  const [removing, remove] = useState(false);
  const write = useWrite({ quiet: true });
  const send = (op: OpInput, then: (change: ChangeJ) => void) =>
    write.mutate({ ops: [op] }, { onSuccess: (change) => (onClose(), then(change)) });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const shape = {
      name,
      description: about,
      ...kept,
    };
    send(
      model
        ? { kind: 'model.update', model: model.id, expect: model.version, ...shape }
        : { kind: 'model.create', ...shape },
      (change) => {
        tell(t('saved'));
        if (onDone) return onDone(change.effects[0]!.id);
        void go({
          to: '/c/$company/base/$model',
          params: { company, model: change.effects[0]!.id },
        });
      },
    );
  };
  return (
    <Dialog title={model ? t('fields_of', { name: model.name }) : t('new_model')} onClose={onClose}>
      <form className="ed" onSubmit={submit}>
        <Field label={t('model_name')} help={t('model_name_tip')}>
          <input
            className="inp"
            required
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label={t('model_about')}>
          <input
            className="inp"
            maxLength={400}
            value={about}
            onChange={(e) => setAbout(e.target.value)}
          />
        </Field>
        <FieldsEditor
          drafts={fields}
          doubles={said?.unique ?? {}}
          onChange={(next) => {
            setFields(next);
            // What named a field that left goes with it, under the eyes of who removes it.
            setRules((now) => pruned(now, next));
          }}
          locked={['title']}
        />
        {model && <p className="tx">{t('fields_kept')}</p>}
        <RulesEditor drafts={fields} rules={rules} said={said?.rules} onChange={setRules} />
        <FormError error={write.error} />
        <div className="row">
          <Button type="submit" kind="pri" busy={write.isPending}>
            {t('save')}
          </Button>
          <Button kind="gh" onClick={onClose}>
            {t('cancel')}
          </Button>
          {model && (
            <Button kind="gh" className="end" onClick={() => remove(true)}>
              {t('delete_model')}
            </Button>
          )}
        </div>
      </form>
      {removing && (
        <Sure
          title={t('delete_model')}
          text={t('delete_model_tip')}
          action={t('delete')}
          onClose={() => remove(false)}
          onYes={() =>
            send({ kind: 'model.delete', model: model!.id }, () =>
              onDone ? onDone('') : void go({ to: '/c/$company/base', params: { company } }),
            )
          }
        />
      )}
    </Dialog>
  );
}
