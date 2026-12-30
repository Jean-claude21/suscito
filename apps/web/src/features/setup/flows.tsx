// The steps that begin or end in the tables of an application. The same ones as in the drawing.
import type { Attribution } from '@kete/work';
import { MADE } from '@kete/work/path';
import { Icon } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { type AttributionJ, useCompany, useModels } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { useConditions, useWakes } from '../attributions/index.ts';
import type { WholeApp } from './api.ts';
import { Head } from './setup.tsx';

/** The tables a step begins with or writes in. */
const tablesOf = ({ definition: { wake, does, result } }: AttributionJ) => [
  ...(wake.start?.on === 'record' ? [wake.start.model] : []),
  ...(does
    ? result.fields.flatMap((f) => (f.key === MADE && f.kind === 'link' ? f.model : []))
    : []),
];

/** Those of these tables, and what each leads to by its result. */
export function stepsOf(list: AttributionJ[], models: string[]): AttributionJ[] {
  const found = new Set(list.filter((a) => tablesOf(a).some((m) => models.includes(m))));
  for (let size = -1; size !== found.size;) {
    size = found.size;
    const given = [...found].map((a) => a.definition.result.fact);
    for (const a of list) if (a.definition.wake.facts.some((f) => given.includes(f))) found.add(a);
  }
  return list.filter((a) => found.has(a));
}

export function Flows({ app }: { app: WholeApp }) {
  const { id: company } = useCompany();
  const team = useTeam();
  const { data: models = [] } = useModels();
  const wakesOf = useWakes(team.factName);
  const conditions = useConditions();
  const steps = stepsOf(team.work?.attributions ?? [], app.models);
  const first = app.models.find((id) => models.some((m) => m.id === id));
  return (
    <>
      <Head app={app} title={t('app_steps')}>
        <Link
          className="btn gh"
          to="/c/$company/diagram"
          params={{ company }}
          search={{ view: 'how' }}
        >
          <Icon name="map" size={15} />
          <span>{t('whole_way')}</span>
        </Link>
        {first && (
          <Link
            className="btn pri"
            to="/c/$company/diagram/$attribution"
            params={{ company, attribution: 'new' }}
            search={{ model: first }}
          >
            <Icon name="plus" size={15} />
            <span>{t('add_next')}</span>
          </Link>
        )}
      </Head>
      <div className="sc">
        <div className="col w">
          <p className="lead">{t('app_steps_tip')}</p>
          <ul className="stps">
            {steps.map((a) => {
              const holder = team.holding(a.definition.holder.id);
              const more = conditions(a.definition as Attribution);
              return (
                <li key={a.id}>
                  <Link
                    to="/c/$company/diagram/$attribution"
                    params={{ company, attribution: a.id }}
                    className={a.enabled ? '' : 'off'}
                  >
                    <Face who={holder} size={30} />
                    <span>
                      <b>{a.definition.name}</b>
                      <i>{[...wakesOf(a.definition.wake), ...more].join(', ')}</i>
                    </span>
                    <span className="gvs">
                      <i>{holder?.name}</i>
                      <em>{t('gives', { what: team.factName(a.definition.result.fact) })}</em>
                    </span>
                    {!a.enabled && <span className="ft">{t('is_off')}</span>}
                    <Icon name="right" size={14} />
                  </Link>
                </li>
              );
            })}
          </ul>
          {team.loaded && !steps.length && <p className="tx">{t('app_no_step')}</p>}
        </div>
      </div>
    </>
  );
}
