// A record, written by hand.
import type { Field, OpInput, Value, Values } from '@kete/base';
import { derived, isFrozen, isShown } from '@kete/base/form';
import { Button, Dialog, FormError, tell } from '@kete/ui';
import { type FormEvent, useState } from 'react';
import { ApiError, type EntryJ, type ModelJ, useCompany, useWrite } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { live } from './live.ts';
import { heldBy } from './cells.ts';
import { sectioned } from './drafts.ts';
import { Input } from './inputs.tsx';
import { useBrought } from './pulled.ts';
import { Shown } from './values.tsx';

/** What a new record holds before anyone writes in it. */
function begun(fields: Field[], me: string): Values {
  const values: Values = {};
  for (const f of fields) {
    const start = 'start' in f ? f.start : undefined;
    if (!start || 'by' in start) continue;
    const raw =
      'value' in start
        ? f.kind === 'money'
          ? { amount: String(start.value), currency: f.currency }
          : start.value
        : f.kind === 'date'
          ? new Date().toLocaleDateString('sv')
          : me;
    const value = heldBy(f, raw as Value);
    if (value !== undefined) values[f.key] = value;
  }
  return values;
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const isCalculated = (f: Field) => 'calc' in f && !!f.calc;

/** Creates a record, or corrects one. Only what changed is written, and never over someone else. */
export function RecordForm({
  model,
  record,
  given = {},
  onPage,
  onClose = () => {},
  onDone,
}: {
  model: ModelJ;
  record?: EntryJ;
  /** What is already known of a new one: the customer whose page it is made from. */
  given?: Values;
  /** By itself on a page, with nothing around: there is nowhere to go back to. */
  onPage?: boolean;
  onClose?(): void;
  onDone?(id: string): void;
}) {
  const { me } = useCompany();
  const fields = live(model);
  const frozen = !!record && isFrozen(model.freeze, record.values);
  const open = new Set(model.freeze && [model.freeze.field, ...model.freeze.open]);
  const [start] = useState<Values>(() => record?.values ?? begun(fields, me.id));
  // Null: emptied by hand. What came by itself is not written: the server gives it.
  const [own, setOwn] = useState<Record<string, Value | null>>(given);
  const before: Values = { ...start };
  for (const [key, value] of Object.entries(own))
    if (value === null) delete before[key];
    else before[key] = value;
  const brought = useBrought(fields, before);
  const values: Values = { ...before };
  for (const f of fields) {
    const by = 'start' in f && f.start && 'by' in f.start ? f.start.by : undefined;
    if (!by || f.key in own) continue;
    // Once made, it follows a new choice, and never takes the place of what someone wrote.
    if (record && (same(values[by], record.values[by]) || record.sources[f.key])) continue;
    if (brought[f.key] === undefined) delete values[f.key];
    else values[f.key] = brought[f.key]!;
  }
  const now = derived(fields, values);
  const write = useWrite({ quiet: true });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const patch = Object.fromEntries(
      Object.entries(own).filter(([key, v]) => !same(v ?? undefined, record?.values[key])),
    );
    // Emptied before it was ever kept: said only when something would come in its place.
    if (!record)
      for (const f of fields)
        if (patch[f.key] === null && !('start' in f && f.start)) delete patch[f.key];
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
          onDone?.(record?.id ?? change.effects[0]!.id);
        },
      },
    );
  };
  const refused =
    write.error instanceof ApiError
      ? (write.error.details.problems as { key: string }[] | undefined)
      : undefined;
  const asked = fields.filter(
    (f) =>
      isShown(f, now) &&
      !(f.kind === 'serial' && !record) &&
      (!frozen || open.has(f.key) || (isCalculated(f) && now[f.key] !== undefined)),
  );
  const form = (
    <form className="ed" onSubmit={submit}>
      {frozen && (
        <p className="note" role="status">
          {t('frozen_form', { step: String(record.values[model.freeze!.field]) })}
        </p>
      )}
      {sectioned(asked).map(({ name, fields: inside }) => (
        <section key={name} className="rsec" aria-label={name || undefined}>
          {name && <h3>{name}</h3>}
          {inside.map((f) =>
            isCalculated(f) || f.kind === 'serial' ? (
              <div key={f.key} className="fd worked">
                <span>{f.label}</span>
                <output aria-label={f.label}>
                  {now[f.key] === undefined ? (
                    <span className="tx">–</span>
                  ) : (
                    <Shown field={f} value={now[f.key]} />
                  )}
                </output>
              </div>
            ) : (
              <Input
                key={f.key}
                field={f}
                value={now[f.key]}
                onChange={(v) => setOwn({ ...own, [f.key]: v ?? null })}
              />
            ),
          )}
        </section>
      ))}
      <FormError error={write.error} />
      {refused && (
        <p className="bad">
          {refused.map((p) => fields.find((f) => f.key === p.key)?.label ?? p.key).join(', ')}
        </p>
      )}
      <div className="row">
        <Button type="submit" kind="pri" busy={write.isPending}>
          {t(onPage ? 'send' : 'save')}
        </Button>
        <Button kind="gh" onClick={onClose}>
          {t('cancel')}
        </Button>
      </div>
    </form>
  );
  if (onPage) return form;
  return (
    <Dialog
      title={record ? record.title : t('new_record', { model: model.name })}
      wide={asked.some((f) => f.kind === 'lines')}
      onClose={onClose}
    >
      {form}
    </Dialog>
  );
}
