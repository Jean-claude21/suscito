// A model, written by hand: its fields, its rules, and when its records stop changing.
import type { BlockField, OpInput } from '@kete/base';
import { placeBlock } from '@kete/base/blocks';
import { Button, Dialog, Field, FormError, Sure, tell } from '@kete/ui';
import { useNavigate } from '@tanstack/react-router';
import { type FormEvent, useState } from 'react';
import { type ChangeJ, type ModelJ, useCompany, useWrite } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { live } from './live.ts';
import { BlockPicker, KeepBlock } from './blocks.tsx';
import { type Draft, fromDrafts, fromFreeze, keysOf, newDraft, toDrafts } from './drafts.ts';
import { FieldsEditor } from './fields-editor.tsx';
import { FreezeEditor } from './freeze-editor.tsx';
import { fromRules, pruned, type RuleDraft, RulesEditor, useBreaches } from './rules-editor.tsx';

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
  const [freeze, setFreeze] = useState(model?.freeze ?? null);
  const [beside, setBeside] = useState<'blocks' | 'delete' | { keep: string }>();
  const keys = keysOf(fields);
  const kept = { fields: fromDrafts(fields), rules: fromRules(rules, (id) => keys.get(id) ?? id) };
  const said = useBreaches(model?.id, kept.fields, kept.rules);
  const write = useWrite({ quiet: true, then: ['models', 'records', 'record', 'menu', 'app'] });
  const send = (op: OpInput, then: (change: ChangeJ) => void) =>
    write.mutate({ ops: [op] }, { onSuccess: (change) => (onClose(), then(change)) });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const settled = fromFreeze(freeze, fields);
    const shape = { name, description: about, ...kept };
    send(
      model
        ? {
            kind: 'model.update',
            model: model.id,
            expect: model.version,
            ...shape,
            freeze: settled ?? null,
          }
        : { kind: 'model.create', ...shape, ...(settled && { freeze: settled }) },
      (change) => {
        tell(t('saved'));
        // Saved as it was, nothing changed.
        const id = model?.id ?? change.effects[0]!.id;
        if (onDone) return onDone(id);
        void go({
          to: '/c/$company/base/$model',
          params: { company, model: id },
        });
      },
    );
  };
  const close = () => setBeside(undefined);
  const inSection = (section: string) => kept.fields.filter((f) => f.section === section);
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
          ofModel={{
            id: model?.id,
            doubles: said?.unique ?? {},
            onBlock: () => setBeside('blocks'),
            onKeep: (keep) => setBeside({ keep }),
          }}
          onChange={(next) => {
            setFields(next);
            // What named a field that left goes with it, under the eyes of who removes it.
            setRules((now) => pruned(now, next));
            if (freeze && !next.some((d) => d.id === freeze.field)) setFreeze(null);
          }}
          locked={['title']}
        />
        {model && <p className="tx">{t('fields_kept')}</p>}
        <RulesEditor drafts={fields} rules={rules} said={said?.rules} onChange={setRules} />
        <FreezeEditor drafts={fields} freeze={freeze} onChange={setFreeze} />
        <FormError error={write.error} />
        <div className="row">
          <Button type="submit" kind="pri" busy={write.isPending}>
            {t('save')}
          </Button>
          <Button kind="gh" onClick={onClose}>
            {t('cancel')}
          </Button>
          {model && (
            <Button kind="gh" className="end" onClick={() => setBeside('delete')}>
              {t('delete_model')}
            </Button>
          )}
        </div>
      </form>
      {beside === 'blocks' && (
        <BlockPicker
          onClose={close}
          onPick={(block, currency) => {
            // Until it is saved, a field is known by its draft: a block must not take the name of one.
            const known = [
              ...(model?.fields.filter((f) => f.archived) ?? []),
              ...fields.map((d) => ({ ...d, key: d.id })),
            ] as BlockField[];
            const put = placeBlock(known, block, { currency, newKey: () => crypto.randomUUID() });
            setFields([
              // The line that waited for a first field has no use any more.
              ...fields.filter((d) => d.kept || d.label.trim()),
              ...toDrafts(put.fields, false),
            ]);
            setRules([...rules, ...put.rules]);
            close();
          }}
        />
      )}
      {typeof beside === 'object' && (
        <KeepBlock
          name={beside.keep}
          fields={inSection(beside.keep)}
          rules={kept.rules.filter((r) =>
            [...r.when, ...r.hold].every((c) =>
              [c.field, c.than].every(
                (key) => !key || inSection(beside.keep).some((f) => f.key === key),
              ),
            ),
          )}
          onClose={close}
        />
      )}
      {beside === 'delete' && (
        <Sure
          title={t('delete_model')}
          text={t('delete_model_tip')}
          action={t('delete')}
          onClose={close}
          onYes={() =>
            send({ kind: 'model.delete', model: model!.id }, () =>
              onDone ? onDone('') : void go({ to: '/c/$company/apps', params: { company } }),
            )
          }
        />
      )}
    </Dialog>
  );
}
