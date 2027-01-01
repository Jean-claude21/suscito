// The records of a model, through the views one keeps of them.
import type { View } from '@kete/views';
import { Button, Icon, Loading, Menu, PageHead, Problem, Seg, tell } from '@kete/ui';
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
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
import { useInOut } from '../in-out/index.ts';
import { Closed } from '../rights/index.ts';
import { pagePointed, viewPointed } from '../../shared/pointing.ts';
import { useMay } from '../../shared/rights.ts';
import { PartName } from './part-name.tsx';
import { everyRecord, inSight, partOf, shapeIcon } from './fits.ts';
import { ListAndRecord } from './lines.tsx';
import { MyLook, seenWith, turned, useLook } from './my-look.tsx';
import { KeepQuick, type On, QuickBar, type QuickJ, useKeep, useQuick } from './quick.tsx';
import { Cut, Said } from './said.tsx';
import { Settings } from './settings.tsx';
import { Shape, shownFields } from './shape.tsx';

/** What the address says of this page. */
export interface InBase {
  /** One of the views kept; without it, what the page opens on. */
  view?: string;
  /** The record open beside. */
  record?: string;
  /** Only this part of the chart. */
  part?: string | null;
  /** Looked at otherwise than it was made. */
  as?: 'table' | 'list';
  /** Only those at this step; null, at none. */
  step?: string | null;
  /** Only what this filter kept at hand shows. */
  quick?: string;
}

/** A model by itself, whatever the applications: every record, and every view of it. */
export function ModelPage() {
  const { model: id } = useParams({ strict: false }) as { model: string };
  const { data: models } = useModels();
  const { data: views, error, refetch } = useViews();
  const model = models?.find((m) => m.id === id);
  if (error) return <Problem error={error} retry={() => void refetch()} />;
  if (!models || !views) return <Loading />;
  if (!model) return <Closed page={id} />;
  return (
    <ModelView
      model={model}
      start={everyRecord(id)}
      views={views.filter((v) => v.view.model === id).map((v) => v.id)}
      head={(acts) => <PageHead title={model.name}>{acts}</PageHead>}
    />
  );
}

interface Seen {
  model: ModelJ;
  /** Those of this place, in their order. */
  views: string[];
  /** Shown while no view is asked for; or the first view, when there is nothing else. */
  start?: View | undefined;
  /** Where a view made here is kept at hand. */
  on?: On;
  /** Filters this place keeps for everyone. */
  quick?: QuickJ[] | undefined;
  head(acts: ReactNode): ReactNode;
}
/** The view the address asks for, whole. */
export function ModelView(props: Seen) {
  const { view } = useSearch({ strict: false }) as InBase;
  const views = useViews();
  if (views.error) return <Problem error={views.error} retry={() => void views.refetch()} />;
  if (!views.data) return <Loading />;
  const all = views.data.filter((v) => v.view.model === props.model.id);
  const its = props.views.flatMap((id) => all.find((v) => v.id === id) ?? []);
  const kept = view ? all.find((v) => v.id === view) : props.start ? undefined : its[0];
  if (view && !kept) return <Problem error={new ApiError('view_unknown', 404)} />;
  // One reached by a link stands among the others while it is open.
  const shown = kept && !its.includes(kept) ? [...its, kept] : its;
  // Another view begins with nothing half changed.
  return <Shown key={`${props.model.id}:${view ?? ''}`} {...props} tabs={shown} kept={kept} />;
}

function Shown({
  model,
  tabs,
  kept,
  start,
  on,
  quick: atHand = [],
  head,
}: Omit<Seen, 'views'> & { tabs: KeptViewJ[]; kept: KeptViewJ | undefined }) {
  const { me, mayWork, mayManage } = useCompany();
  const may = useMay();
  const { view: asked, record, part, as, step, quick } = useSearch({ strict: false }) as InBase;
  const go = useNavigate();
  const [draft, setDraft] = useState<View | null>(null);
  const [own, setOwn] = useState(kept?.private ?? false);
  /** Settings of the view shown, or of one being made. */
  const [setting, settle] = useState<'this' | 'new' | null>(null);
  const [filtering, filter] = useState(false);
  const [text, setText] = useState('');
  const [adding, add] = useState(false);
  const [shaping, shape] = useState(false);
  const [looking, look] = useState(false);
  const [keeping, keepIt] = useState(false);
  const fields = live(model);
  const view = draft ?? kept?.view ?? start ?? everyRecord(model.id);
  const my = useLook(kept ? `view:${kept.id}` : on ? `page:${on.page}` : `model:${model.id}`);
  const mine = !!kept && (kept.owner === me.id || mayManage);
  const search = (next: InBase, replace = false) =>
    void go({ to: '.', search: next as never, replace });
  const here: InBase = {
    ...(asked ? { view: asked } : {}),
    ...(part !== undefined ? { part } : {}),
    ...(as ? { as } : {}),
    ...(step !== undefined ? { step } : {}),
    ...(quick ? { quick } : {}),
  };
  const save = useDo<{ id?: string; expect?: number }, KeptViewJ>(
    (p, which) =>
      call('POST', `${p}/views`, {
        ...which,
        private: own,
        ...(on && !which.id && { on }),
        view: { ...view, where: view.where.filter(complete) },
      }),
    { then: ['views', 'menu'], quiet: true },
  );
  const remove = useDo<string>((p, id) => call('DELETE', `${p}/views/${id}`), {
    then: ['views', 'boards', 'menu'],
    soon: true,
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
  const inPart = part !== undefined && !!cutField;
  const base: View = {
    ...view,
    shape: as ?? (inPart ? 'table' : view.shape),
    where: [
      ...view.where.filter(complete),
      ...(inPart ? partOf(cutField, part, cut?.step) : []),
      ...(text.trim() ? [{ field: 'title', is: 'contains' as const, value: text.trim() }] : []),
    ],
  };
  // While its settings are open, it is seen as it will be for everyone.
  const sifted = useQuick(base, model, fields, atHand, { step, quick } as InBase);
  const liked = setting ? base : seenWith(base, my.look, fields);
  const looked: View = { ...liked, where: [...base.where, ...sifted.where] };
  const inOut = useInOut({
    model,
    name: view.name || model.name,
    where: looked.where,
    order: looked.order,
    // As a table shows them, whatever the shape: a name and what counts.
    fields: [
      ...fields.filter((f) => f.key === 'title'),
      ...shownFields({ ...looked, shape: 'table' }, fields).filter((f) => f.key !== 'title'),
    ],
  });
  const conditions = view.where.length;
  const already = JSON.stringify((kept?.view ?? start)?.where ?? []);
  const added = view.where.filter((c) => complete(c) && !already.includes(JSON.stringify(c)));
  const keepAll = useKeep(on ?? { app: '', page: '' });
  const drop = (gone: QuickJ) => {
    const left = atHand.filter((q) => q.id !== gone.id);
    keepAll.mutate(left, {
      onSuccess: () => {
        search(rest(here, 'quick'), true);
        tell(t('quick_dropped', { name: gone.name }), () => keepAll.mutate(atHand));
      },
      onError: (error) => tell(error),
    });
  };
  const startNew = () => {
    save.reset();
    setDraft({ ...seenWith(view, my.look, fields), name: '' });
    setOwn(false);
    settle('new');
  };
  const tab = (id: string | undefined, name: string, shape: View['shape'], lock = false) => (
    <Link
      key={id ?? ''}
      ref={id === kept?.id ? inSight : undefined}
      className={id === kept?.id ? 'on' : ''}
      aria-current={id === kept?.id ? 'page' : undefined}
      to="."
      search={(id && (start || id !== tabs[0]?.id) ? { view: id } : {}) as never}
    >
      <Icon name={shapeIcon(shape)} size={14} />
      {name}
      {lock && <Icon name="lock" size={12} />}
    </Link>
  );
  const open = (id: string) => {
    settle(null);
    search({ ...here, record: id }, !!record);
  };
  const beside = looked.shape === 'list';
  const counted = view.shape === 'chart' || view.shape === 'number';
  const said = (
    <Said
      {...{ draft, kept, model, filtering }}
      told={!conditions && !kept}
      filter={
        <Filter
          fields={fields}
          where={view.where}
          onChange={(where) => change({ ...view, where })}
        />
      }
      unsaved={
        draft &&
        !setting &&
        mayWork && (
          <div className="unsaved" role="status">
            <span>{t(kept ? 'view_changed' : 'view_unkept')}</span>
            {mine && (
              <Button kind="pri" busy={save.isPending} onClick={() => keep(false)}>
                {t('save')}
              </Button>
            )}
            <Button onClick={startNew}>{t('keep_as_view')}</Button>
            {on && mayManage && added.length > 0 && (
              <Button onClick={() => keepIt(true)}>{t('keep_as_quick')}</Button>
            )}
            <Button kind="gh" onClick={() => setDraft(null)}>
              {t('undo')}
            </Button>
          </div>
        )
      }
      part={
        (inPart || (as && counted)) && (
          <Cut
            name={
              inPart ? <PartName field={cutField} part={part} step={cut?.step} /> : kept?.view.name
            }
            back={counted ? t(`back_to_${view.shape as 'chart' | 'number'}`) : t('back')}
            onBack={() => search(asked ? { view: asked } : {})}
          />
        )
      }
    />
  );
  const props = { view: looked, model, opened: record, onOpen: open };
  const place = kept?.view.name || model.name;
  const called = sifted.said ? `${place}, ${sifted.said}` : place;
  const tabbed = tabs.length + (start ? 1 : 0) > 1;
  const arranges = ['list', 'table', 'columns', 'gallery'].includes(looked.shape);
  return (
    <>
      {head(
        may.write(model.id) && (
          <Button kind="pri" icon="plus" onClick={() => add(true)}>
            {t('record')}
          </Button>
        ),
      )}
      <div className="room">
        <div className="cm" {...pagePointed(viewPointed(looked, called))}>
          <div className="vbar">
            <input
              className="inp"
              type="search"
              aria-label={t('search_in', { name: model.name })}
              placeholder={t('search')}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            {tabbed && (
              <nav className="vtabs tabs" aria-label={t('views')}>
                {start && tab(undefined, t('every_record'), start.shape)}
                {tabs.map((v) => tab(v.id, v.view.name, v.view.shape, v.private))}
              </nav>
            )}
            {(as || (start && !kept && start.shape === 'list')) && (
              <Seg
                small
                name={t('way_to_look')}
                value={beside ? 'list' : 'table'}
                onChange={(next) =>
                  search(next === view.shape ? rest(here, 'as') : { ...here, as: next }, true)
                }
                options={[
                  ['list', t('shape_list')],
                  ['table', t('shape_table')],
                ]}
              />
            )}
            <Button
              icon="filter"
              aria-expanded={filtering}
              aria-label={conditions ? t('filter_n', { n: conditions }) : t('filter')}
              className={conditions ? 'has' : ''}
              onClick={() => filter(!filtering)}
            >
              <span className="flt">
                {conditions ? t('filter_n', { n: conditions }) : t('filter')}
              </span>
            </Button>
            <Menu
              name={t('more_on', { name: model.name })}
              choices={[
                ...(mayWork
                  ? [
                      { icon: 'plus' as const, text: t('new_view'), onClick: startNew },
                      ...(kept
                        ? [
                            {
                              icon: 'sliders' as const,
                              text: t('view_settings'),
                              onClick: () => settle('this'),
                            },
                          ]
                        : []),
                    ]
                  : []),
                ...(mayManage
                  ? [{ icon: 'pen' as const, text: t('its_fields'), onClick: () => shape(true) }]
                  : []),
                ...(arranges
                  ? [{ icon: 'columns' as const, text: t('my_look'), onClick: () => look(true) }]
                  : []),
                ...(sifted.own && mayManage
                  ? [
                      {
                        icon: 'x' as const,
                        text: t('drop_quick', { name: sifted.own.name }),
                        onClick: () => drop(sifted.own!),
                      },
                    ]
                  : []),
                ...inOut.gestures,
              ]}
            />
          </div>
          {(sifted.waiting || sifted.steps.length + sifted.all.length > 0) && (
            <div className="vbar under1">
              <QuickBar
                quicks={sifted}
                onAsk={(next) =>
                  search({ ...rest(rest(rest(here, 'step'), 'quick'), 'record'), ...next }, true)
                }
              />
            </div>
          )}
          {my.waiting ? (
            <Loading />
          ) : beside ? (
            <ListAndRecord {...props} onClose={() => search(here, true)}>
              {said}
            </ListAndRecord>
          ) : (
            <div className="sc">
              <div className="base">
                {said}
                <Shape
                  {...props}
                  onOrder={(order) => my.set(turned(my.look, order))}
                  onPart={(key) =>
                    search({ ...here, ...(key === undefined ? { as: 'list' } : { part: key }) })
                  }
                />
              </div>
            </div>
          )}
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
                ? () =>
                    void remove.mutateAsync(kept.id).then(
                      () => search({}),
                      () => {},
                    )
                : undefined
            }
            onClose={() => {
              settle(null);
              if (setting === 'new') setDraft(null);
            }}
          />
        ) : (
          record &&
          !beside && (
            <RecordPanel
              key={record}
              id={record}
              model={model}
              onClose={() => search(here, true)}
            />
          )
        )}
      </div>
      {inOut.window}
      {adding && (
        <RecordForm
          model={model}
          onClose={() => add(false)}
          onDone={(id) => search({ ...here, record: id })}
        />
      )}
      {looking && (
        <MyLook
          view={base}
          look={my.look}
          fields={fields}
          onChange={my.set}
          onClose={() => look(false)}
        />
      )}
      {keeping && on && (
        <KeepQuick
          on={on}
          kept={atHand}
          where={added}
          onClose={() => keepIt(false)}
          onDone={(id) => {
            keepIt(false);
            setDraft(null);
            search({ ...rest(here, 'record'), quick: id }, true);
          }}
        />
      )}
      {shaping && (
        <ModelForm model={model} onClose={() => shape(false)} onDone={() => shape(false)} />
      )}
    </>
  );
}

function rest(all: InBase, less: keyof InBase): InBase {
  const next = { ...all };
  delete next[less];
  return next;
}
