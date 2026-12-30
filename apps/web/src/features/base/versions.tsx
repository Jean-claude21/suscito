// What a record was, one state after the other, and the way back to one of them.
import type { Field, Value, Version } from '@kete/base';
import { isFrozen } from '@kete/base/form';
import { Button, Dialog, Part, tell } from '@kete/ui';
import { useState } from 'react';
import {
  call,
  type ChangeJ,
  type EntryJ,
  type Json,
  type ModelJ,
  useDo,
  useRead,
} from '../../shared/api.ts';
import { fullDate, t, when } from '../../i18n/index.ts';
import { useMay } from '../../shared/rights.ts';
import { AUTO, Face, useTeam } from '../../shared/team.tsx';
import { live } from './live.ts';
import { Shown } from './values.tsx';

type VersionJ = Json<Version>;
const SHOWN = 4;
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** What someone writes: neither a number nor what is worked out goes back. */
const written = (model: ModelJ) =>
  live(model).filter((f) => f.kind !== 'serial' && !('calc' in f && f.calc));

export function Versions({ record, model }: { record: EntryJ; model: ModelJ }) {
  const { data } = useRead<VersionJ[]>(
    ['record', record.id, 'versions'],
    `/records/${record.id}/versions`,
  );
  const { who, nameOf } = useTeam();
  const [all, showAll] = useState(false);
  const [looked, look] = useState<number | null>(null);
  if (!data || data.length < 2) return null;
  const fields = written(model);
  const last = data.length - 1;
  /** What this one brought, field by field. */
  const about = (n: number) => {
    if (!n) return t('version_first');
    const moved = fields.filter((f) => !same(data[n - 1]!.values[f.key], data[n]!.values[f.key]));
    const names = moved.map((f) => f.label).join(', ');
    return data[n]!.via === 'back' ? t('version_back', { list: names }) : names;
  };
  const listed = data.map((v, n) => ({ v, n })).reverse();
  return (
    <Part level="h2" title={t('versions')} count={data.length}>
      <ul className="vrs">
        {listed.slice(0, all ? undefined : SHOWN).map(({ v, n }) => (
          <li key={v.id}>
            <Face who={v.via === 'step' ? AUTO : who(v.actor.id)} size={24} awake />
            <span>
              <b>{t(n === last ? 'version_now' : 'version_was', { n: n + 1 })}</b>
              <i>
                {[about(n), nameOf(v.actor)].filter(Boolean).join(' · ')}
                {' · '}
                <time dateTime={v.at} title={fullDate(v.at)}>
                  {when(v.at)}
                </time>
              </i>
            </span>
            {n !== last && (
              <Button kind="gh" onClick={() => look(n)}>
                {t('see_difference')}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {!all && data.length > SHOWN && (
        <Button kind="gh" onClick={() => showAll(true)}>
          {t('versions_more', { n: data.length - SHOWN })}
        </Button>
      )}
      {looked !== null && data[looked] && (
        <Difference
          {...{ record, model, fields }}
          version={data[looked]}
          n={looked + 1}
          onClose={() => look(null)}
        />
      )}
    </Part>
  );
}

/** One version beside today, and going back to it. */
function Difference({
  record,
  model,
  fields,
  version,
  n,
  onClose,
}: {
  record: EntryJ;
  model: ModelJ;
  fields: Field[];
  version: VersionJ;
  n: number;
  onClose(): void;
}) {
  const may = useMay().write(model.id);
  const { nameOf } = useTeam();
  const back = useDo<void, ChangeJ>(
    (path) =>
      call('POST', `${path}/records/${record.id}/restore`, {
        version: version.id,
        expect: record.version,
      }),
    { then: ['records', 'record', 'changes'] },
  );
  const moved = fields.filter((f) => !same(version.values[f.key], record.values[f.key]));
  const frozen = isFrozen(model.freeze, record.values);
  const then = t('version_of', { n, name: nameOf(version.actor) });
  return (
    <Dialog wide title={t('version_and_now', { n })} onClose={onClose}>
      {moved.length ? (
        <div className="dif" role="table" aria-label={t('version_and_now', { n })}>
          <div role="row">
            <span role="columnheader">{t('field')}</span>
            <span role="columnheader">{then}</span>
            <span role="columnheader">{t('day_today')}</span>
          </div>
          {moved.map((f) => (
            <div role="row" key={f.key}>
              <b role="rowheader">{f.label}</b>
              <div role="cell" data-of={then}>
                <Shown field={f} value={version.values[f.key] as Value | undefined} />
              </div>
              <div role="cell" data-of={t('day_today')}>
                <Shown field={f} value={record.values[f.key] as Value | undefined} />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p>{t('version_same')}</p>
      )}
      <p className="tx">
        {frozen
          ? t('version_frozen', { step: String(record.values[model.freeze!.field]) })
          : t('version_back_tip')}
      </p>
      <div className="row">
        {may && !frozen && moved.length > 0 && (
          <Button
            kind="pri"
            icon="undo"
            busy={back.isPending}
            onClick={() =>
              back.mutate(undefined, {
                onSuccess: () => (tell(t('version_restored', { n })), onClose()),
              })
            }
          >
            {t('version_restore')}
          </Button>
        )}
        <Button kind="gh" onClick={onClose}>
          {t('close')}
        </Button>
      </div>
    </Dialog>
  );
}
