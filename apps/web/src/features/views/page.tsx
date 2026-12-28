import type { View } from '@kete/views';
import { Button, Icon, IconButton, Loading, Problem, tell } from '@kete/ui';
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import {
  ApiError,
  call,
  type KeptViewJ,
  type ModelJ,
  useCompany,
  useDo,
  useModels,
  useViews,
} from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { complete, Filter, live, ModelForm, RecordForm, RecordPanel } from '../base/index.ts';
import { Closed } from '../rights/index.ts';
import { useMay } from '../../shared/rights.ts';
import { PartName } from './part-name.tsx';
import { partOf, SHAPES } from './fits.ts';
import { Settings } from './settings.tsx';
import { Shape } from './shape.tsx';

/** What the address says of this page. */
export interface InBase {
  /** One of the views kept; without it, every record. */
  view?: string;
  /** The record open beside. */
  record?: string;
  /** Only this part of the chart. */
  part?: string | null;
}

const every = (model: string): View => ({
  name: '',
  model,
  shape: 'table',
  where: [],
  order: { by: 'created', down: true },
  fields: [],
  measure: { of: 'count' },
  parts: [],
  draw: 'bars',
});

/** Among many tabs, the one open is never out of the screen. */
const inSight = (e: HTMLElement | null) =>
  e?.scrollIntoView({ block: 'nearest', inline: 'nearest' });

export function ModelPage() {
  const { model: id } = useParams({ strict: false }) as { model: string };
  const { view } = useSearch({ strict: false }) as InBase;
  const models = useModels();
  const views = useViews();
  const model = models.data?.find((m) => m.id === id);
  if (views.error) return <Problem error={views.error} retry={() => void views.refetch()} />;
  if (!models.data || !views.data) return <Loading />;
  if (!model) return <Closed page={id} />;
  const all = views.data.filter((v) => v.view.model === id);
  const kept = all.find((v) => v.id === view);
  if (view && !kept) return <Problem error={new ApiError('view_unknown', 404)} />;
  // Another view begins with nothing half changed.
  return <Shown key={`${id}:${view ?? ''}`} model={model} views={all} kept={kept} />;
}

function Shown({
  model,
  views,
  kept,
}: {
  model: ModelJ;
  views: KeptViewJ[];
  kept: KeptViewJ | undefined;
}) {
  const { id: company, path, me, mayWork, mayManage } = useCompany();
  const may = useMay();
  const { record, part } = useSearch({ strict: false }) as InBase;
  const go = useNavigate();
  const [draft, setDraft] = useState<View | null>(null);
  const [own, setOwn] = useState(kept?.private ?? false);
  /** Settings of the view shown, or of one being made. */
  const [setting, settle] = useState<'this' | 'new' | null>(null);
  const [filtering, filter] = useState(false);
  const [text, setText] = useState('');
  const [adding, add] = useState(false);
  const [shaping, shape] = useState(false);
  const fields = live(model);
  const view = draft ?? kept?.view ?? every(model.id);
  const mine = !!kept && (kept.owner === me.id || mayManage);
  const search = (next: InBase, replace = false) =>
    void go({
      to: '/c/$company/base/$model',
      params: { company, model: model.id },
      search: next,
      replace,
    });
  const here: InBase = {
    ...(kept ? { view: kept.id } : {}),
    ...(part !== undefined ? { part } : {}),
  };
  const save = useDo<{ id?: string; expect?: number }, KeptViewJ>(
    (p, which) =>
      call('POST', `${p}/views`, {
        ...which,
        private: own,
        view: { ...view, where: view.where.filter(complete) },
      }),
    { then: ['views'], quiet: true },
  );
  const remove = useDo<string>((p, id) => call('DELETE', `${p}/views/${id}`), {
    then: ['views', 'boards'],
  });
  const keep = (asNew: boolean) =>
    save.mutate(kept && !asNew ? { id: kept.id, expect: kept.version } : {}, {
      onSuccess: (saved) => {
        tell(t('saved'));
        setDraft(null);
        settle(null);
        if (saved.id !== kept?.id) search({ view: saved.id });
      },
      // Said in the settings when they are open.
      onError: (error) => setting || tell(error),
    });
  const change = (next: View) => setDraft(next);

  const cut = view.parts[0];
  const cutField = fields.find((f) => f.key === cut?.by);
  const looked: View = {
    ...view,
    ...(part !== undefined && cutField ? { shape: 'table' as const } : {}),
    where: [
      ...view.where.filter(complete),
      ...(part !== undefined && cutField ? partOf(cutField, part, cut?.step) : []),
      ...(text.trim() ? [{ field: 'title', is: 'contains' as const, value: text.trim() }] : []),
    ],
  };
  const conditions = view.where.length;
  const startNew = () => {
    save.reset();
    setDraft({ ...view, name: '' });
    setOwn(false);
    settle('new');
  };
  const tab = (
    id: string | undefined,
    name: string,
    icon: (typeof SHAPES)[number][1],
    lock = false,
  ) => (
    <Link
      key={id ?? ''}
      ref={id === kept?.id ? inSight : undefined}
      className={id === kept?.id ? 'on' : ''}
      aria-current={id === kept?.id ? 'page' : undefined}
      to="/c/$company/base/$model"
      params={{ company, model: model.id }}
      search={id ? { view: id } : {}}
    >
      <Icon name={icon} size={14} />
      {name}
      {lock && <Icon name="lock" size={12} />}
    </Link>
  );
  return (
    <div className="room">
      <div className="cm">
        <nav className="vtabs tabs" aria-label={t('views')}>
          {tab(undefined, t('every_record'), 'table')}
          {views.map((v) =>
            tab(v.id, v.view.name, SHAPES.find(([s]) => s === v.view.shape)![1], v.private),
          )}
          {mayWork && (
            <button type="button" onClick={startNew}>
              <Icon name="plus" size={14} />
              {t('view')}
            </button>
          )}
        </nav>
        <div className="sc">
          <div className="base">
            <div className="vbar">
              <input
                className="inp"
                type="search"
                aria-label={t('search_in', { name: model.name })}
                placeholder={t('search_in', { name: model.name })}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              <Button
                icon="filter"
                aria-expanded={filtering}
                className={conditions ? 'has' : ''}
                onClick={() => filter(!filtering)}
              >
                {conditions ? t('filter_n', { n: conditions }) : t('filter')}
              </Button>
              {mayWork && (
                <IconButton
                  icon="sliders"
                  name={t('view_settings')}
                  onClick={() => (kept ? settle(setting ? null : 'this') : startNew())}
                />
              )}
              <a
                className="ib end"
                href={`${path}/export/${model.id}`}
                download
                aria-label={t('export')}
                title={t('export')}
              >
                <Icon name="download" />
              </a>
              {mayManage && (
                <Button icon="pen" onClick={() => shape(true)}>
                  {t('its_fields')}
                </Button>
              )}
              {may.write(model.id) && (
                <Button kind="pri" icon="plus" onClick={() => add(true)}>
                  {t('record')}
                </Button>
              )}
            </div>
            {filtering && (
              <Filter
                fields={fields}
                where={view.where}
                onChange={(where) => change({ ...view, where })}
              />
            )}
            {part !== undefined && cutField && (
              <p className="cut">
                <span>
                  <PartName field={cutField} part={part} step={cut?.step} />
                </span>
                <Button icon="left" onClick={() => search(kept ? { view: kept.id } : {})}>
                  {t('back_to_chart')}
                </Button>
              </p>
            )}
            {kept?.lost && !draft && (
              <p className="note" role="status">
                {t('view_lost')}
              </p>
            )}
            {draft && !setting && mayWork && (
              <div className="unsaved" role="status">
                <span>{t(kept ? 'view_changed' : 'view_unkept')}</span>
                {mine && (
                  <Button kind="pri" busy={save.isPending} onClick={() => keep(false)}>
                    {t('save')}
                  </Button>
                )}
                <Button onClick={startNew}>{t('keep_as_view')}</Button>
                <Button kind="gh" onClick={() => setDraft(null)}>
                  {t('undo')}
                </Button>
              </div>
            )}
            {!conditions && !kept && model.description && <p className="tx">{model.description}</p>}
            <Shape
              view={looked}
              model={model}
              opened={record}
              onOrder={(order) => change({ ...view, order })}
              onOpen={(id) => {
                settle(null);
                search({ ...here, record: id }, !!record);
              }}
              onPart={(key) =>
                key === undefined
                  ? change({ ...view, shape: 'table' })
                  : search({ ...here, part: key })
              }
            />
          </div>
        </div>
      </div>
      {setting ? (
        <Settings
          view={view}
          model={model}
          own={own}
          known={setting === 'this'}
          busy={save.isPending}
          error={save.error}
          onChange={change}
          onOwn={setOwn}
          onSave={() => keep(setting === 'new' || !mine)}
          onRemove={
            setting === 'this' && kept && mine
              ? () => remove.mutate(kept.id, { onSuccess: () => search({}) })
              : undefined
          }
          onClose={() => {
            settle(null);
            if (setting === 'new') setDraft(null);
          }}
        />
      ) : (
        record && (
          <RecordPanel key={record} id={record} model={model} onClose={() => search(here, true)} />
        )
      )}
      {adding && (
        <RecordForm
          model={model}
          onClose={() => add(false)}
          onDone={(id) => search({ ...here, record: id })}
        />
      )}
      {shaping && <ModelForm model={model} onClose={() => shape(false)} />}
    </div>
  );
}
