import { Field, Loading } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useCompany, useRecent } from '../../shared/api.ts';
import { Canvas, nodesOf } from './canvas.tsx';
import { useWakes } from './start.tsx';
import { doubts, takers, trail } from './layout.ts';
import { t } from '../../i18n/index.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { Bus } from '../today/index.ts';

/** How the work goes. Beside it, one event followed step by step, or what just happened. */
export function Attributions({
  fit,
  beside,
}: {
  fit: boolean;
  beside: 'path' | 'live' | undefined;
}) {
  const { id: company } = useCompany();
  const team = useTeam();
  const { data: recent } = useRecent();
  const [start, setStart] = useState('message');
  const wakesOf = useWakes(team.factName);
  if (!team.loaded) return <Loading />;
  const list = team.work!.attributions;
  const nodes = nodesOf(list.filter((a) => a.enabled));
  const own = nodes.filter((n) => n.id === start);
  const path = trail(nodes, start, own.length ? own : undefined);
  const starts = team.outsideFacts.filter((f) => takers(nodes, f).length);
  const begins = list.filter((a) => a.enabled && a.definition.wake.start);
  if (!list.length)
    return (
      <div className="empty big">
        <h2>{t('draws_itself')}</h2>
        <p>{t('draws_itself_tip')}</p>
      </div>
    );
  return (
    <div className={`sg ${beside ? 'has' : ''}`}>
      <Canvas
        team={team}
        list={list}
        path={beside === 'path' ? path : undefined}
        found={doubts(nodes, team.outsideFacts)}
        fit={fit}
      />
      {beside === 'path' && (
        <aside className="sp">
          <h2>{t('path_title')}</h2>
          <Field label={t('when_this_happens')}>
            <select className="inp" value={start} onChange={(e) => setStart(e.target.value)}>
              {(starts.length ? starts : ['message']).map((f) => (
                <option key={f} value={f}>
                  {team.factName(f)}
                </option>
              ))}
              {begins.map((a) => (
                <option key={a.id} value={a.id}>
                  {wakesOf({ ...a.definition.wake, facts: [] } as never)[0]}
                </option>
              ))}
            </select>
          </Field>
          <ol className="st">
            {path.map((s, i) => {
              const a = list.find((x) => x.id === s.id)!.definition;
              const w = team.holding(a.holder.id);
              return (
                <li key={s.id}>
                  <em>{i + 1}</em>
                  <div>
                    <Link
                      className="lnk"
                      to="/c/$company/diagram/$attribution"
                      params={{ company, attribution: s.id }}
                    >
                      <Face who={w} size={22} />
                      {a.name}
                    </Link>
                    <p>{t('gives', { what: team.factName(a.result.fact) })}</p>
                  </div>
                </li>
              );
            })}
          </ol>
          {!path.length && <p className="tx">{t('path_empty')}</p>}
        </aside>
      )}
      {beside === 'live' && (
        <aside className="sp" aria-live="polite">
          <h2>{t('live_title')}</h2>
          <p className="tx">{t('live_tip')}</p>
          {recent?.length ? <Bus list={recent} /> : <p>{t('nothing_yet')}</p>}
        </aside>
      )}
    </div>
  );
}
