// One record: its values, where they come from, and what happened to it.
import { Button, Icon, IconButton, Loading, PageHead, Panel, Part, Problem, tell } from '@kete/ui';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import {
  type EntryJ,
  type ModelJ,
  useChanges,
  useCompany,
  useDo,
  useModels,
  useRecord,
  useWrite,
  call,
} from '../../shared/api.ts';
import { fullDate, t, when } from '../../i18n/index.ts';
import { Effects } from '../requests/index.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { Shown } from './values.tsx';
import { live } from './base.tsx';
import { RecordForm } from './forms.tsx';

/** Each value of a record, and where it comes from. */
export function RecordValues({
  record,
  model,
  brief,
}: {
  record: EntryJ;
  model: ModelJ;
  /** Only the sources that ask for something, or that quote. */
  brief?: boolean;
}) {
  const { mayWork } = useCompany();
  const confirm = useConfirm(record.id);
  return (
    <dl className="rec">
      {live(model).map((f) => {
        const source = record.sources[f.key];
        const value = record.values[f.key];
        return (
          <div key={f.key}>
            <dt>{f.label}</dt>
            <dd>
              <Shown field={f} value={value} />
              {source &&
                value !== undefined &&
                (!brief || source.how !== 'said' || source.excerpt) && (
                  <span className={`src h-${source.how}`} title={source.excerpt}>
                    {t(`source_${source.how}`)}
                    {source.excerpt && <q>{source.excerpt}</q>}
                    {mayWork && UNSURE.includes(source.how) && (
                      <button type="button" className="lnk" onClick={() => confirm.go([f.key])}>
                        {t('confirm')}
                        <span className="sr"> {f.label}</span>
                      </button>
                    )}
                  </span>
                )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

const UNSURE = ['read', 'deduced'];

function useConfirm(record: string) {
  const write = useWrite();
  return {
    busy: write.isPending,
    go: (keys: string[]) => write.mutate({ ops: [{ kind: 'record.confirm', record, keys }] }),
  };
}

/** What can be done with a record: confirm, correct, delete. */
function RecordActs({ record, model, onGone }: { record: EntryJ; model: ModelJ; onGone(): void }) {
  const { mayWork } = useCompany();
  const confirm = useConfirm(record.id);
  const write = useWrite();
  const undo = useUndo();
  const [editing, edit] = useState(false);
  const unsure = live(model).filter(
    (f) => record.values[f.key] !== undefined && UNSURE.includes(record.sources[f.key]?.how ?? ''),
  );
  if (!mayWork) return null;
  return (
    <>
      {unsure.length > 1 && (
        <Button busy={confirm.busy} onClick={() => confirm.go(unsure.map((f) => f.key))}>
          {t('confirm_all')}
        </Button>
      )}
      <Button kind="pri" icon="pen" onClick={() => edit(true)}>
        {t('correct')}
      </Button>
      <IconButton
        icon="trash"
        name={t('delete')}
        onClick={() =>
          write.mutate(
            { ops: [{ kind: 'record.delete', record: record.id }] },
            {
              onSuccess: (change) => {
                tell(t('record_deleted'), () => undo.mutate(change.id));
                onGone();
              },
            },
          )
        }
      />
      {editing && <RecordForm model={model} record={record} onClose={() => edit(false)} />}
    </>
  );
}

/** A record beside the page it was found in. */
export function RecordPanel({
  id,
  model,
  onClose,
}: {
  id: string;
  model: ModelJ;
  onClose(): void;
}) {
  const { id: company } = useCompany();
  const { data: record, error, refetch } = useRecord(id);
  return (
    <Panel title={record?.title ?? t('record')} onClose={onClose}>
      {error ? (
        <Problem error={error} retry={() => void refetch()} />
      ) : !record ? (
        <Loading />
      ) : (
        <>
          <div className="row">
            <RecordActs record={record} model={model} onGone={onClose} />
            <Link
              className="btn gh"
              to="/c/$company/base/$model/$record"
              params={{ company, model: model.id, record: id }}
            >
              {t('whole_record')}
            </Link>
          </div>
          <RecordValues record={record} model={model} brief />
          <Part title={t('history')}>
            <History record={id} />
          </Part>
        </>
      )}
    </Panel>
  );
}

/** One record: each value, where it comes from, and what it was before. */
export function Record() {
  const { model: modelId, record: id } = useParams({ strict: false }) as {
    model: string;
    record: string;
  };
  const { id: company } = useCompany();
  const { data: record, error, refetch } = useRecord(id);
  const model = useModels().data?.find((m) => m.id === modelId);
  const go = useNavigate();
  const back = (
    <Link
      className="ib"
      to="/c/$company/base/$model"
      params={{ company, model: modelId }}
      aria-label={model?.name ?? t('nav_base')}
    >
      <Icon name="left" />
    </Link>
  );
  if (error)
    return (
      <>
        <PageHead title={t('record')} back={back} />
        <Problem error={error} retry={() => void refetch()} />
      </>
    );
  if (!record || !model) return <Loading />;
  return (
    <>
      <PageHead title={record.title} back={back}>
        <RecordActs
          record={record}
          model={model}
          onGone={() =>
            void go({ to: '/c/$company/base/$model', params: { company, model: modelId } })
          }
        />
      </PageHead>
      <div className="sc">
        <div className="cv2">
          <RecordValues record={record} model={model} />
          <aside>
            <h2>{t('history')}</h2>
            <History record={id} />
          </aside>
        </div>
      </div>
    </>
  );
}

export function useUndo() {
  return useDo<string>((path, id) => call('POST', `${path}/changes/${id}/undo`), {
    then: ['models', 'records', 'record', 'changes'],
  });
}

/** How a change says which assistant of a person made it. */
const ASSISTANT = 'assistant:';

/** Who changed what, by which door, and how to take it back. */
export function History({ record }: { record?: string }) {
  const { mayWork, mayManage } = useCompany();
  const { who, nameOf } = useTeam();
  const list = useChanges(record);
  const undo = useUndo();
  const changes = list.data?.pages.flatMap((p) => p.changes) ?? [];
  if (list.isPending) return <Loading />;
  if (list.error) return <Problem error={list.error} retry={() => void list.refetch()} />;
  if (!changes.length) return <p className="tx">{t('nothing_yet')}</p>;
  return (
    <ul className="hist">
      {changes.map((c) => (
        <li key={c.id}>
          <Face who={who(c.actor.id)} size={22} awake />
          <details>
            <summary>
              <b>{nameOf(c.actor)}</b>
              <time dateTime={c.at} title={fullDate(c.at)}>
                {when(c.at)}
              </time>
              <span>
                {t(`change_${c.state}`)}
                {c.via.startsWith(ASSISTANT) &&
                  ` ${t('through', { name: c.via.slice(ASSISTANT.length) })}`}
                {!record &&
                  ` · ${c.effects
                    .map((e) =>
                      e.on === 'model'
                        ? (e.after ?? e.before)?.name
                        : String((e.after ?? e.before)?.values.title ?? ''),
                    )
                    .filter(Boolean)
                    .slice(0, 3)
                    .join(', ')}`}
              </span>
            </summary>
            <Effects effects={c.effects} reason={c.reason} />
            {c.state === 'applied' &&
              (c.effects.some((e) => e.on === 'model') ? mayManage : mayWork) && (
                <Button
                  icon="undo"
                  busy={undo.isPending}
                  onClick={() => undo.mutate(c.id, { onSuccess: () => tell(t('undone')) })}
                >
                  {t('undo')}
                </Button>
              )}
          </details>
        </li>
      ))}
      {list.hasNextPage && (
        <li>
          <Button
            kind="gh"
            busy={list.isFetchingNextPage}
            onClick={() => void list.fetchNextPage()}
          >
            {t('older')}
          </Button>
        </li>
      )}
    </ul>
  );
}
