// One record: its values, where they come from, and what happened to it.
import { Button, Icon, IconButton, Loading, PageHead, Panel, Part, Problem, tell } from '@kete/ui';
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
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
import { useAppHere, useLeft } from '../../shared/apps.ts';
import { pagePointed, pointed } from '../../shared/pointing.ts';
import { AskHere, useAsking } from '../asking/index.ts';
import { BackToApp } from '../../shared/back.tsx';
import { fullDate, t, when } from '../../i18n/index.ts';
import { Effects } from '../requests/index.ts';
import { RecordTalk } from '../talks/index.ts';
import { isFrozen, isShown } from '@kete/base/form';
import { AUTO, Face, useTeam } from '../../shared/team.tsx';
import { Shown } from './values.tsx';
import { PaperLink } from '../papers/index.ts';
import { useMay } from '../../shared/rights.ts';
import { Closed } from '../rights/index.ts';
import { live } from './live.ts';
import { Joined, LinkedRecords } from './around-record.tsx';
import { sectioned } from './drafts.ts';
import { GatheredFrom } from './gathered-from.tsx';
import { NextSteps } from './next-steps.tsx';
import { RecordForm } from './record-form.tsx';
import { Versions } from './versions.tsx';

/** Each value of a record, and where it comes from. */
export function RecordValues({
  record,
  model,
  brief,
  numbered,
}: {
  record: EntryJ;
  model: ModelJ;
  /** Its number is said above already. */
  numbered?: boolean;
  /** Only the sources that ask for something, or that quote. */
  brief?: boolean;
}) {
  const mayWork = useMay().write(model.id);
  const confirm = useConfirm(record.id);
  const line = (f: ReturnType<typeof live>[number]) => {
    const source = record.sources[f.key];
    const value = record.values[f.key];
    return (
      <div
        key={f.key}
        className={f.kind === 'lines' ? 'whole' : ''}
        {...pointed({
          label: `${f.label}, ${record.title}`.slice(0, 120),
          holds: [{ model: model.id, record: record.id, field: f.key }],
        })}
      >
        <dt>{f.label}</dt>
        <dd>
          <Shown field={f} value={value} />
          {!brief && <GatheredFrom field={f} />}
          {source && value !== undefined && (!brief || source.how !== 'said' || source.excerpt) && (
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
  };
  // What the answers make useless is not asked, so it is not missing either.
  const shown = live(model).filter(
    (f) => isShown(f, record.values) && !(numbered && f.kind === 'serial'),
  );
  return (
    <div className="recs" {...pointed(recordPointed(record))}>
      {sectioned(shown).map(({ name, fields }) => (
        <section key={name} aria-label={name || undefined}>
          {name && <h2>{name}</h2>}
          <dl className="rec">{fields.map(line)}</dl>
        </section>
      ))}
    </div>
  );
}

/** Said before its values: why nothing changes any more, and what still does. */
function Frozen({ record, model }: { record: EntryJ; model: ModelJ }) {
  const { freeze } = model;
  if (!freeze || !isFrozen(freeze, record.values)) return null;
  const label = (key: string) => live(model).find((f) => f.key === key)?.label;
  const open = freeze.open.flatMap((key) => label(key) ?? []);
  return (
    <p className="note frz" role="status">
      <Icon name="lock" size={15} />
      <span>
        {t('frozen', { step: String(record.values[freeze.field]) })}{' '}
        {open.length > 0 && `${t('frozen_open', { list: open.join(', ') })} `}
        {t('frozen_reopen', { field: label(freeze.field) ?? '' })}
      </span>
    </p>
  );
}

const recordPointed = ({ title, model, id }: EntryJ) => ({
  label: title.slice(0, 120) || '…',
  holds: [{ model, record: id }],
});
const UNSURE = ['read', 'deduced', 'sent'];

function useConfirm(record: string) {
  const write = useWrite();
  return {
    busy: write.isPending,
    go: (keys: string[]) => write.mutate({ ops: [{ kind: 'record.confirm', record, keys }] }),
  };
}

/** What can be done with a record: confirm, correct, delete. */
function RecordActs({ record, model, onGone }: { record: EntryJ; model: ModelJ; onGone(): void }) {
  const mayWork = useMay().write(model.id);
  const confirm = useConfirm(record.id);
  const write = useWrite();
  const undo = useUndo();
  const [editing, edit] = useState(false);
  const unsure = live(model).filter(
    (f) => record.values[f.key] !== undefined && UNSURE.includes(record.sources[f.key]?.how ?? ''),
  );
  const paper = <PaperLink model={model.id} record={record.id} />;
  if (!mayWork) return paper;
  return (
    <>
      {paper}
      {unsure.length > 1 && (
        <Button busy={confirm.busy} onClick={() => confirm.go(unsure.map((f) => f.key))}>
          {t('confirm_all')}
        </Button>
      )}
      <Button kind="pri" icon="pen" onClick={() => edit(true)}>
        {t('correct')}
      </Button>
      {!isFrozen(model.freeze, record.values) && (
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
      )}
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
          <Frozen record={record} model={model} />
          <RecordValues record={record} model={model} brief />
          <Part title={t('history')}>
            <History record={id} />
          </Part>
        </>
      )}
    </Panel>
  );
}

/** A record beside the list it was chosen in: all of it, without leaving the list. */
export function RecordSheet({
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
  if (error) return <Problem error={error} retry={() => void refetch()} />;
  if (!record) return <Loading />;
  return (
    <article className="sheet1" aria-label={record.title}>
      <header>
        <button type="button" className="ib back1" aria-label={t('back')} onClick={onClose}>
          <Icon name="left" />
        </button>
        <div>
          <Marks record={record} model={model} />
          <h2>{record.title}</h2>
        </div>
        <div className="acts">
          <Link
            className="ib"
            to="/c/$company/base/$model/$record"
            params={{ company, model: model.id, record: id }}
            aria-label={t('whole_record')}
            title={t('whole_record')}
          >
            <Icon name="chat" />
          </Link>
          <RecordActs record={record} model={model} onGone={onClose} />
        </div>
      </header>
      <Frozen record={record} model={model} />
      <NextSteps record={id} />
      <RecordValues record={record} model={model} brief numbered />
      <Joined record={record} model={model} />
      <LinkedRecords record={record} />
      <Versions record={record} model={model} />
      <Part title={t('history')}>
        <History record={id} />
      </Part>
    </article>
  );
}

/** Its number and its step: what one says it by, before all the rest. */
function Marks({ record, model }: { record: EntryJ; model: ModelJ }) {
  const fields = live(model).filter(
    (f) =>
      record.values[f.key] !== undefined &&
      (f.kind === 'serial' || (f.kind === 'choice' && f.step)),
  );
  if (!fields.length) return null;
  return (
    <p className="marks">
      {fields.map((f) => (
        <span key={f.key} title={f.label} className={f.kind === 'serial' ? 'num1' : 'mark'}>
          {String(record.values[f.key])}
        </span>
      ))}
    </p>
  );
}

type Beside = 'talk' | 'history' | 'no';

/** One record: each value, where it comes from, and what it was before. */
export function Record() {
  const { model: modelId, record: id } = useParams({ strict: false }) as {
    model: string;
    record: string;
  };
  const { id: company } = useCompany();
  const { data: record, error, refetch } = useRecord(id);
  const models = useModels().data;
  const model = models?.find((m) => m.id === modelId);
  const go = useNavigate();
  const { beside: asked } = useSearch({ strict: false }) as { beside?: Beside };
  const wide = matchMedia('(min-width: 1180px)').matches;
  // The agent beside takes the place of what is said of it, until one asks for it.
  const { app } = useAppHere();
  const asking = useAsking(app?.id);
  const beside = asked ?? (wide && !asking ? 'talk' : 'no');
  const show = (next: Beside) =>
    void go({
      to: '.',
      search: (now: object) => ({ ...now, beside: next }),
      // On a small screen it covers the page: going back closes it.
      replace: wide || beside !== 'no',
    });
  const left = useLeft();
  const back =
    left && !left.app.models.includes(modelId) ? (
      <BackToApp left={left} />
    ) : (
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
        {models && !model ? (
          <Closed page={modelId} />
        ) : (
          <Problem error={error} retry={() => void refetch()} />
        )}
      </>
    );
  if (!record || !model) return <Loading />;
  return (
    <>
      <PageHead title={record.title} back={back}>
        <AskHere />
        <RecordActs
          record={record}
          model={model}
          onGone={() =>
            void go({ to: '/c/$company/base/$model', params: { company, model: modelId } })
          }
        />
        <IconButton
          icon={wide ? 'panel' : 'chat'}
          name={t(beside === 'no' ? 'show_talk' : 'hide_beside')}
          className={beside === 'no' ? '' : 'on'}
          aria-expanded={beside !== 'no'}
          onClick={() => show(beside === 'no' ? 'talk' : 'no')}
        />
      </PageHead>
      <div className="onrec">
        <div className="sc" {...pagePointed(recordPointed(record))}>
          <div className="col w">
            <Marks record={record} model={model} />
            <Frozen record={record} model={model} />
            <NextSteps record={id} />
            <RecordValues record={record} model={model} numbered />
            <Joined record={record} model={model} />
            <LinkedRecords record={record} />
            <Versions record={record} model={model} />
          </div>
        </div>
        {beside !== 'no' && (
          <Panel
            title={t('around_record')}
            tabs={[
              ['talk', t('conversation')],
              ['history', t('history')],
            ]}
            tab={beside}
            onTab={show}
            onClose={() => show('no')}
          >
            {beside === 'talk' ? (
              <RecordTalk key={id} record={id} title={record.title} />
            ) : (
              <History record={id} />
            )}
          </Panel>
        )}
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
  const { mayManage } = useCompany();
  const may = useMay();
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
          <Face who={c.via === 'step' ? AUTO : who(c.actor.id)} size={22} awake />
          <details>
            <summary>
              <b>{nameOf(c.actor)}</b>
              <time dateTime={c.at} title={fullDate(c.at)}>
                {when(c.at)}
              </time>
              <span>
                {t(`change_${c.state}`)}
                {c.via === 'form' && ` ${t('by_form')}`}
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
              c.effects.every((e) => (e.on === 'model' ? mayManage : may.write(e.model))) && (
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
