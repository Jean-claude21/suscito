import { Button, Empty, Icon, IconButton, Loading, Problem } from '@kete/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState } from 'react';
import { type ModelJ, useCompany, useModels } from '../../shared/api.ts';
import { layoutModels, MODEL } from './models.ts';
import { t } from '../../i18n/index.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { BaseViews, live } from './base.tsx';
import { ModelForm } from './model-form.tsx';

type FieldJ = ReturnType<typeof live>[number];
/** Where a field leads: by itself, or by the columns of its lines. */
const leads = (f: FieldJ): string[] =>
  f.kind === 'link'
    ? [f.model]
    : f.kind === 'lines'
      ? f.columns.flatMap((c) => (c.kind === 'link' ? [c.model] : []))
      : [];
const cites = (m: ModelJ) => live(m).flatMap((f) => leads(f).map((to) => ({ f, to })));
const many = (f: FieldJ) => f.kind === 'lines' || ('multiple' in f && !!f.multiple);

/** The models of the base, their fields and what links them. Computed, so always up to date. */
export function BaseDiagram() {
  const { mayManage } = useCompany();
  const models = useModels();
  const [chosen, choose] = useState<string>();
  const [form, open] = useState<'new' | ModelJ>();
  const [fit, setFit] = useState(false);
  if (models.error) return <Problem error={models.error} retry={() => void models.refetch()} />;
  if (!models.data) return <Loading />;
  const list = models.data;
  const at = list.find((m) => m.id === chosen);
  return (
    <>
      <header className="ph">
        <h1>{t('nav_base')}</h1>
        <BaseViews at="diagram" />
        <div className="acts">
          {list.length > 0 && (
            <IconButton
              icon="fit"
              name={t('see_all_at_once')}
              aria-pressed={fit}
              className={fit ? 'on' : ''}
              onClick={() => setFit(!fit)}
            />
          )}
          {mayManage && (
            <Button icon="plus" onClick={() => open('new')}>
              {t('model')}
            </Button>
          )}
        </div>
      </header>
      {list.length ? (
        <div className={`sg ${at ? 'has' : ''}`}>
          <Drawing list={list} at={at?.id} choose={choose} fit={fit} />
          {at && (
            <About
              model={at}
              list={list}
              choose={choose}
              {...(mayManage && { change: () => open(at) })}
            />
          )}
        </div>
      ) : (
        <div className="sc">
          <div className="col w">
            <Empty>
              <p>{t('no_model')}</p>
              {mayManage && (
                <Button kind="pri" onClick={() => open('new')}>
                  {t('new_model')}
                </Button>
              )}
            </Empty>
          </div>
        </div>
      )}
      {form && (
        <ModelForm
          {...(form !== 'new' && { model: form })}
          onClose={() => open(undefined)}
          onDone={(id) => choose(id)}
        />
      )}
    </>
  );
}

function Drawing({
  list,
  at,
  choose,
  fit,
}: {
  list: ModelJ[];
  at: string | undefined;
  choose(id: string | undefined): void;
  fit: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 1000, height: 700 });
  useLayoutEffect(() => {
    const watch = new ResizeObserver(([e]) => {
      const { width, height } = e!.contentRect;
      setSize({ width, height });
    });
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  const g = layoutModels(
    list.map((m) => ({
      id: m.id,
      fields: live(m).map((f) => ({ key: f.key, ...(leads(f)[0] && { to: leads(f)[0]! }) })),
    })),
    size.width,
  );
  const zoom = fit ? Math.max(0.3, Math.min(1, size.width / g.width, size.height / g.height)) : 1;
  const near = new Set(
    at && g.wires.flatMap((w) => (w.from === at || w.to === at ? [w.from, w.to] : [])),
  );
  const name = (id: string) => list.find((m) => m.id === id)?.name;
  return (
    <div className="sv" ref={box} tabIndex={0} role="region" aria-label={t('base_diagram_label')}>
      <div
        className={`models ${at ? 'dim' : ''}`}
        style={{ width: g.width, height: g.height, zoom }}
        onClick={(e) => e.target === e.currentTarget && choose(undefined)}
      >
        <svg className="ws" width={g.width} height={g.height} aria-hidden="true">
          <defs>
            <marker
              id="cite"
              viewBox="0 0 8 8"
              refX="6.5"
              refY="4"
              markerWidth="7"
              markerHeight="7"
              orient="auto"
              markerUnits="userSpaceOnUse"
            >
              <path d="M1 1l5.5 3L1 7z" fill="context-stroke" />
            </marker>
          </defs>
          {g.wires.map((w) => (
            <path
              key={`${w.from}.${w.field}`}
              className={`w ${w.from === at || w.to === at ? 'lit' : ''}`}
              d={w.d}
              markerEnd="url(#cite)"
            />
          ))}
        </svg>
        {g.aside !== undefined && (
          <p className="tx aside" style={{ top: g.aside + 4, left: MODEL.pad }}>
            {t('models_apart')}
          </p>
        )}
        {list.map((m) => {
          const b = g.boxes.get(m.id)!;
          const off = at && at !== m.id && !near.has(m.id);
          return (
            <section
              key={m.id}
              className={`mo ${at === m.id ? 'on' : ''} ${off ? 'off' : ''}`}
              style={{ left: b.x, top: b.y, width: MODEL.width, height: b.height }}
              aria-label={m.name}
            >
              <button
                type="button"
                style={{ height: MODEL.head }}
                aria-pressed={at === m.id}
                onClick={() => choose(at === m.id ? undefined : m.id)}
              >
                {m.name}
              </button>
              <ul>
                {b.fields.map((key) => {
                  const f = live(m).find((x) => x.key === key)!;
                  const [first] = leads(f);
                  const to = first && (name(first) ?? t('model_model_gone'));
                  return (
                    <li key={key} style={{ height: MODEL.row }} className={to ? 'cites' : ''}>
                      <span title={f.label}>{f.label}</span>
                      <i title={to}>
                        {to && <Icon name="arrow" size={12} />}
                        {to ?? t(`kind_${f.kind}`)}
                      </i>
                    </li>
                  );
                })}
              </ul>
              {b.hidden > 0 && (
                <p style={{ height: MODEL.more }}>{t('more_fields', { n: b.hidden })}</p>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** What the lines say, in words. */
function About({
  model,
  list,
  choose,
  change,
}: {
  model: ModelJ;
  list: ModelJ[];
  choose(id: string | undefined): void;
  change?: () => void;
}) {
  const { id: company } = useCompany();
  const team = useTeam();
  const go = useNavigate();
  const out = cites(model);
  const into = list.flatMap((m) =>
    cites(m).flatMap(({ f, to }) => (to === model.id ? [{ m, f }] : [])),
  );
  const used = (team.work?.attributions ?? []).filter((a) =>
    a.definition.result.fields.some((f) => f.kind === 'link' && f.model === model.id),
  );
  const pick = (m: ModelJ | undefined) =>
    m ? (
      <button type="button" className="lnk" onClick={() => choose(m.id)}>
        {m.name}
      </button>
    ) : (
      t('model_model_gone')
    );
  return (
    <aside className="sp" aria-label={model.name}>
      <header className="row sb">
        <h2>{model.name}</h2>
        <IconButton icon="x" name={t('close')} onClick={() => choose(undefined)} />
      </header>
      {model.description && <p className="tx">{model.description}</p>}
      <div className="row">
        <Button
          kind="pri"
          onClick={() =>
            void go({ to: '/c/$company/base/$model', params: { company, model: model.id } })
          }
        >
          {t('see_records')}
        </Button>
        {change && (
          <Button icon="pen" onClick={change}>
            {t('its_fields')}
          </Button>
        )}
      </div>
      <section>
        <h3>{t('cites')}</h3>
        {out.length ? (
          <ul className="ml">
            {out.map(({ f, to }, i) => (
              <li key={i}>
                {pick(list.find((m) => m.id === to))}
                <i>{t(many(f) ? 'by_field_many' : 'by_field_one', { field: f.label })}</i>
              </li>
            ))}
          </ul>
        ) : (
          <p className="tx">{t('cites_none')}</p>
        )}
      </section>
      <section>
        <h3>{t('cited_by')}</h3>
        {into.length ? (
          <ul className="ml">
            {into.map(({ m, f }, i) => (
              <li key={i}>
                {pick(m)}
                <i>{t(many(f) ? 'by_field_many' : 'by_field_one', { field: f.label })}</i>
              </li>
            ))}
          </ul>
        ) : (
          <p className="tx">{t('cited_by_none')}</p>
        )}
      </section>
      {used.length > 0 && (
        <section>
          <h3>{t('used_by')}</h3>
          <ul className="ml">
            {used.map((a) => (
              <li key={a.id}>
                <Link
                  className="lnk row"
                  to="/c/$company/diagram/$attribution"
                  params={{ company, attribution: a.id }}
                >
                  <Face who={team.who(a.definition.holder.id)} size={20} />
                  {a.definition.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </aside>
  );
}
