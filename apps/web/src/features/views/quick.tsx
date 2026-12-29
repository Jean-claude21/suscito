// What one looks for every day, at one gesture, each with how many records it shows.
import type { Condition, Field } from '@kete/base';
import type { Quick, View } from '@kete/views';
import { quickOf, stepOf, type Usual } from '@kete/views/fits';
import { Button, Dialog, Field as Labelled, FormError } from '@kete/ui';
import { type FormEvent, type ReactNode, useState } from 'react';
import { call, type Json, type ModelJ, useCounts, useDo, useSummary } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { inSight, partOf } from './fits.ts';

export type QuickJ = Json<Quick>;
/** Where filters are kept for everyone: a page of an application. */
export interface On {
  app: string;
  page: string;
}
interface Asked {
  step?: string | null;
  quick?: string;
}

const said = ({ what, field, alone }: Usual) =>
  alone ? t(`quick_${what}`) : t(`quick_${what}_of`, { field: field.label });

/** Already told by the shape itself: a filter would say it twice. */
const drawnBy = (view: View, key: string) =>
  (view.shape === 'columns' && view.by === key) ||
  (view.shape === 'chart' && view.parts.some((p) => p.by === key));

/** What the address asks among these filters, and the filters themselves. */
export function useQuick(
  view: View,
  model: ModelJ,
  fields: Field[],
  kept: QuickJ[],
  { step, quick }: Asked,
) {
  const all = [
    ...quickOf(fields).map((q) => ({ id: q.id, name: said(q), where: q.where })),
    ...kept,
  ] as { id: string; name: string; where: Condition[] }[];
  const on = all.find((q) => q.id === quick);
  const found = stepOf(fields);
  const field = found?.kind === 'choice' && !drawnBy(view, found.key) ? found : undefined;
  // An address may name a step that is no more.
  const at = field && (step === null || field.options.includes(step ?? '')) ? step : undefined;
  const inStep = field && at !== undefined ? partOf(field, at) : [];
  const steps = useSummary(
    {
      model: model.id,
      where: [...view.where, ...(on?.where ?? [])],
      parts: field ? [{ by: field.key }] : [],
    },
    !!field,
  );
  const counts = useCounts(
    { model: model.id, where: [...view.where, ...inStep], of: all.map((q) => q.where) },
    all.length > 0,
  );
  const n = new Map(steps.data?.groups.map((g) => [g.keys[0] ?? null, g.count]));
  const through = [...(field?.options ?? []), null].filter((s) => n.get(s) || s === at);
  return {
    where: [...inStep, ...(on?.where ?? [])],
    /** The same, in words. */
    said: [at === undefined ? '' : (at ?? t('not_filled')), on?.name].filter(Boolean).join(', '),
    /** Kept on this page by whoever manages it. */
    own: kept.find((q) => q.id === on?.id),
    waiting: (!!field && steps.isPending) || (all.length > 0 && counts.isPending),
    total: steps.data?.total.count ?? 0,
    // One step alone says nothing that the list does not.
    steps:
      through.length > 1 || at !== undefined
        ? through.map((s) => ({ step: s, on: s === at, n: n.get(s) ?? 0 }))
        : [],
    all: all
      .map((q, i) => ({ ...q, on: q === on, n: counts.data?.[i] ?? 0 }))
      .filter((q) => q.n || q.on),
    at,
  };
}
export type Quicks = ReturnType<typeof useQuick>;

export function QuickBar({ quicks, onAsk }: { quicks: Quicks; onAsk(next: Asked): void }) {
  const { steps, all, total, at } = quicks;
  const chip = (key: string, name: ReactNode, n: number, on: boolean, ask: Asked) => (
    <button
      key={key}
      ref={on ? inSight : undefined}
      type="button"
      className={on ? 'on' : ''}
      aria-pressed={on}
      onClick={() => onAsk(ask)}
    >
      {name} <span className="num">{n}</span>
    </button>
  );
  const quick = all.find((q) => q.on)?.id;
  const now = { ...(at !== undefined && { step: at }), ...(quick && { quick }) };
  if (!steps.length && !all.length) return null;
  return (
    <div className="sift" role="group" aria-label={t('quick_filters')}>
      {steps.length > 0 && chip('all', t('all'), total, at === undefined, quick ? { quick } : {})}
      {steps.map((s) =>
        chip(`:${s.step ?? ''}`, s.step ?? t('not_filled'), s.n, s.on, { ...now, step: s.step }),
      )}
      {steps.length > 0 && all.length > 0 && <i aria-hidden="true" />}
      {all.map((q) =>
        chip(
          q.id,
          q.name,
          q.n,
          q.on,
          q.on ? (at === undefined ? {} : { step: at }) : { ...now, quick: q.id },
        ),
      )}
    </div>
  );
}

/** All those a page keeps, said again. */
export const useKeep = ({ app, page }: On) =>
  useDo<QuickJ[]>(
    (path, quick) =>
      call('POST', `${path}/apps/${app}/change`, {
        do: 'page.set',
        page,
        quick,
      }),
    { then: ['menu', 'app'], quiet: true },
  );

/** A filter gets a name, and stands on the page for everyone. */
export function KeepQuick({
  on,
  kept,
  where,
  onDone,
  onClose,
}: {
  on: On;
  kept: QuickJ[];
  where: Condition[];
  onDone(id: string): void;
  onClose(): void;
}) {
  const [name, setName] = useState('');
  const keep = useKeep(on);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const id = crypto.randomUUID();
    keep.mutate([...kept, { id, name, where } as QuickJ], { onSuccess: () => onDone(id) });
  };
  return (
    <Dialog title={t('keep_as_quick')} onClose={onClose}>
      <form className="ed" onSubmit={submit}>
        <Labelled label={t('called')}>
          <input
            className="inp"
            required
            maxLength={40}
            placeholder={t('quick_name_ex')}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Labelled>
        <p className="tx">{t('quick_tip')}</p>
        <FormError error={keep.error} />
        <div className="row">
          <Button type="submit" kind="pri" busy={keep.isPending}>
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
