import type { Field as FieldT, OpInput, Values } from '@kete/base';
import { Link, Outlet, useNavigate, useParams } from '@tanstack/react-router';
import { type FormEvent, useState } from 'react';
import {
  ApiError,
  type ChangeJ,
  type EntryJ,
  type ModelJ,
  useChanges,
  useCompany,
  useDo,
  useModels,
  useRecord,
  useRecords,
  useWrite,
  call,
} from '../api.ts';
import { fullDate, t, when } from '../i18n/index.ts';
import { Effects } from '../request.tsx';
import { Face, useTeam } from '../team.tsx';
import { type Draft, FieldsEditor, fromDrafts, newDraft, toDrafts } from '../ui/fields-editor.tsx';
import { Icon } from '../ui/icons.tsx';
import {
  Button,
  Dialog,
  Empty,
  Field,
  FormError,
  IconButton,
  Loading,
  PageHead,
  Problem,
  Sure,
} from '../ui/kit.tsx';
import { tell } from '../ui/toast.tsx';
import { Input, Shown } from '../ui/values.tsx';

export const live = (m: ModelJ) => m.fields.filter((f) => !f.archived) as FieldT[];

/** The same base, by its records or by its drawing. */
export function BaseViews({ at }: { at: 'records' | 'diagram' }) {
  const { id: company } = useCompany();
  return (
    <nav className="seg" aria-label={t('base_views')}>
      <Link
        className={at === 'records' ? 'on' : ''}
        aria-current={at === 'records' ? 'page' : undefined}
        to="/c/$company/base"
        params={{ company }}
      >
        {t('base_records')}
      </Link>
      <Link
        className={at === 'diagram' ? 'on' : ''}
        aria-current={at === 'diagram' ? 'page' : undefined}
        to="/c/$company/base/diagram"
        params={{ company }}
      >
        {t('base_diagram')}
      </Link>
    </nav>
  );
}

/** The models, and what is kept in each. */
export function Base() {
  const { id: company, mayManage } = useCompany();
  const models = useModels();
  const { model } = useParams({ strict: false }) as { model?: string };
  const [making, make] = useState(false);
  if (models.error) return <Problem error={models.error} retry={() => void models.refetch()} />;
  if (!models.data) return <Loading />;
  const at = model ?? models.data[0]?.id;
  return (
    <>
      <header className="ph">
        <h1>{t('nav_base')}</h1>
        <BaseViews at="records" />
        <nav className="tabs" aria-label={t('models')}>
          {models.data.map((m) => (
            <Link
              key={m.id}
              className={m.id === at ? 'on' : ''}
              aria-current={m.id === at ? 'page' : undefined}
              to="/c/$company/base/$model"
              params={{ company, model: m.id }}
            >
              {m.name}
            </Link>
          ))}
        </nav>
        <div className="acts">
          {mayManage && (
            <Button icon="plus" onClick={() => make(true)}>
              {t('model')}
            </Button>
          )}
        </div>
      </header>
      {!models.data.length && (
        <div className="sc">
          <div className="col w">
            <Empty>
              <p>{t('no_model')}</p>
              {mayManage && (
                <Button kind="pri" onClick={() => make(true)}>
                  {t('new_model')}
                </Button>
              )}
            </Empty>
          </div>
        </div>
      )}
      {model ? <Outlet /> : at && <Records key={at} id={at} />}
      {making && <ModelForm onClose={() => make(false)} />}
    </>
  );
}

export function ModelPage() {
  const { model } = useParams({ strict: false }) as { model: string };
  return <Records key={model} id={model} />;
}

function Records({ id }: { id: string }) {
  const { id: company, path, mayWork, mayManage } = useCompany();
  const model = useModels().data?.find((m) => m.id === id);
  const go = useNavigate();
  const [text, setText] = useState('');
  const [order, setOrder] = useState<{ by: string; down: boolean }>({ by: 'created', down: true });
  const [adding, add] = useState(false);
  const [shaping, shape] = useState(false);
  const list = useRecords(
    {
      model: id,
      order,
      ...(text.trim()
        ? { where: [{ field: 'title', is: 'contains' as const, value: text.trim() }] }
        : {}),
    },
    !!model,
  );
  if (!model) return <Problem error={new ApiError('model_unknown', 404)} />;
  const fields = live(model);
  const shown = fields.filter((f) => !(f.kind === 'text' && f.long)).slice(0, 6);
  const rows = list.data?.pages.flatMap((p) => p.records) ?? [];
  return (
    <div className="sc">
      <div className="base">
        <div className="row sb">
          <input
            className="inp find1"
            type="search"
            aria-label={t('search_in', { name: model.name })}
            placeholder={t('search_in', { name: model.name })}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <span className="row">
            <a className="btn gh" href={`${path}/export/${id}`} download>
              {t('export')}
            </a>
            {mayManage && (
              <Button icon="pen" onClick={() => shape(true)}>
                {t('its_fields')}
              </Button>
            )}
            {mayWork && (
              <Button kind="pri" icon="plus" onClick={() => add(true)}>
                {t('record')}
              </Button>
            )}
          </span>
        </div>
        {model.description && <p className="tx">{model.description}</p>}
        {list.error && <Problem error={list.error} retry={() => void list.refetch()} />}
        {list.isPending && <Loading />}
        {list.data && !rows.length && <Empty>{t(text ? 'nothing_found' : 'no_record')}</Empty>}
        {rows.length > 0 && (
          <div className="tw" tabIndex={0} role="region" aria-label={model.name}>
            <table>
              <thead>
                <tr>
                  {shown.map((f) => {
                    const by = order.by === f.key;
                    const sorts = f.kind !== 'link' && !('multiple' in f && f.multiple);
                    return (
                      <th
                        key={f.key}
                        aria-sort={by ? (order.down ? 'descending' : 'ascending') : undefined}
                      >
                        {sorts ? (
                          <button
                            type="button"
                            onClick={() => setOrder({ by: f.key, down: by && !order.down })}
                          >
                            {f.label}
                            {by && <Icon name={order.down ? 'down' : 'up'} size={12} />}
                          </button>
                        ) : (
                          f.label
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    {shown.map((f) => (
                      <td key={f.key}>
                        {f.key === 'title' ? (
                          <Link
                            className="lnk"
                            to="/c/$company/base/$model/$record"
                            params={{ company, model: id, record: r.id }}
                          >
                            {r.title}
                          </Link>
                        ) : r.values[f.key] === undefined ? (
                          ''
                        ) : (
                          <Shown field={f} value={r.values[f.key]} />
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {list.hasNextPage && (
          <Button busy={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
            {t('more_rows')}
          </Button>
        )}
      </div>
      {adding && (
        <RecordForm
          model={model}
          onClose={() => add(false)}
          onDone={(record) =>
            void go({
              to: '/c/$company/base/$model/$record',
              params: { company, model: id, record },
            })
          }
        />
      )}
      {shaping && <ModelForm model={model} onClose={() => shape(false)} />}
    </div>
  );
}

/** Creates a record, or corrects one. Only what changed is written, and never over someone else. */
function RecordForm({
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
  const [removing, remove] = useState(false);
  const write = useWrite({ quiet: true });
  const send = (op: OpInput, then: (change: ChangeJ) => void) =>
    write.mutate({ ops: [op] }, { onSuccess: (change) => (onClose(), then(change)) });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const shape = {
      name,
      description: about,
      fields: fromDrafts(fields),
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
        <FieldsEditor drafts={fields} onChange={setFields} locked={['title']} />
        {model && <p className="tx">{t('fields_kept')}</p>}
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

/** One record: each value, where it comes from, and what it was before. */
export function Record() {
  const { model: modelId, record: id } = useParams({ strict: false }) as {
    model: string;
    record: string;
  };
  const { id: company, mayWork } = useCompany();
  const { data: record, error, refetch } = useRecord(id);
  const model = useModels().data?.find((m) => m.id === modelId);
  const go = useNavigate();
  const write = useWrite();
  const undo = useUndo();
  const [editing, edit] = useState(false);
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
  const fields = live(model);
  const unsure = fields.filter(
    (f) =>
      record.values[f.key] !== undefined &&
      ['read', 'deduced'].includes(record.sources[f.key]?.how ?? ''),
  );
  const confirm = (keys: string[]) =>
    write.mutate({ ops: [{ kind: 'record.confirm', record: id, keys }] });
  return (
    <>
      <PageHead title={record.title} back={back}>
        {mayWork && (
          <>
            {unsure.length > 1 && (
              <Button busy={write.isPending} onClick={() => confirm(unsure.map((f) => f.key))}>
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
                  { ops: [{ kind: 'record.delete', record: id }] },
                  {
                    onSuccess: (change) => {
                      tell(t('record_deleted'), () => undo.mutate(change.id));
                      void go({
                        to: '/c/$company/base/$model',
                        params: { company, model: modelId },
                      });
                    },
                  },
                )
              }
            />
          </>
        )}
      </PageHead>
      <div className="sc">
        <div className="cv2">
          <dl className="rec">
            {fields.map((f) => {
              const source = record.sources[f.key];
              const value = record.values[f.key];
              return (
                <div key={f.key}>
                  <dt>{f.label}</dt>
                  <dd>
                    <Shown field={f} value={value} />
                    {source && value !== undefined && (
                      <span className={`src h-${source.how}`} title={source.excerpt}>
                        {t(`source_${source.how}`)}
                        {source.excerpt && <q>{source.excerpt}</q>}
                        {mayWork && ['read', 'deduced'].includes(source.how) && (
                          <button type="button" className="lnk" onClick={() => confirm([f.key])}>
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
          <aside>
            <h2>{t('history')}</h2>
            <History record={id} />
          </aside>
        </div>
      </div>
      {editing && <RecordForm model={model} record={record} onClose={() => edit(false)} />}
    </>
  );
}

function useUndo() {
  return useDo<string>((path, id) => call('POST', `${path}/changes/${id}/undo`), {
    then: ['models', 'records', 'record', 'changes'],
  });
}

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
