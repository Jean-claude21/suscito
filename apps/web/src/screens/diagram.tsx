import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useCompany, useRecent } from '../api.ts';
import { Canvas, nodesOf } from '../diagram/canvas.tsx';
import { doubts, takers, trail } from '../diagram/layout.ts';
import { t } from '../i18n/index.ts';
import { Face, useTeam } from '../team.tsx';
import { Icon } from '../ui/icons.tsx';
import { Field, IconButton, Loading, Seg } from '../ui/kit.tsx';
import { Bus } from './today.tsx';

type View = 'all' | 'path' | 'live';

export function Diagram() {
  const { id: company, mayManage } = useCompany();
  const team = useTeam();
  const { data: recent } = useRecent();
  const [view, setView] = useState<View>('all');
  const [fit, setFit] = useState(false);
  const [start, setStart] = useState('message');
  if (!team.loaded) return <Loading />;
  const list = team.work!.attributions;
  const nodes = nodesOf(list.filter((a) => a.enabled));
  const path = trail(nodes, start);
  const starts = team.outsideFacts.filter((f) => takers(nodes, f).length);
  return (
    <>
      <header className="ph">
        <h1>{t('nav_diagram')}</h1>
        {list.length > 0 && (
          <Seg
            name={t('nav_diagram')}
            value={view}
            onChange={setView}
            options={[
              ['all', t('view_all')],
              ['path', t('view_path')],
              ['live', t('view_live')],
            ]}
          />
        )}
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
            <Link
              className="btn pri"
              to="/c/$company/diagram/$attribution"
              params={{ company, attribution: 'new' }}
            >
              <Icon name="plus" size={15} />
              <span>{t('attribution')}</span>
            </Link>
          )}
        </div>
      </header>
      {!list.length ? (
        <div className="empty big">
          <h2>{t('draws_itself')}</h2>
          <p>{t('draws_itself_tip')}</p>
        </div>
      ) : (
        <div className={`sg ${view === 'all' ? '' : 'has'}`}>
          <Canvas
            team={team}
            list={list}
            path={view === 'path' ? path : undefined}
            found={doubts(nodes, team.outsideFacts)}
            fit={fit}
          />
          {view === 'path' && (
            <aside className="sp">
              <h2>{t('path_title')}</h2>
              <Field label={t('when_this_happens')}>
                <select className="inp" value={start} onChange={(e) => setStart(e.target.value)}>
                  {(starts.length ? starts : ['message']).map((f) => (
                    <option key={f} value={f}>
                      {team.factName(f)}
                    </option>
                  ))}
                </select>
              </Field>
              <ol className="st">
                {path.map((s, i) => {
                  const a = list.find((x) => x.id === s.id)!.definition;
                  const w = team.who(a.holder.id);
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
          {view === 'live' && (
            <aside className="sp" aria-live="polite">
              <h2>{t('live_title')}</h2>
              <p className="tx">{t('live_tip')}</p>
              {recent?.length ? <Bus list={recent} /> : <p>{t('nothing_yet')}</p>}
            </aside>
          )}
        </div>
      )}
    </>
  );
}
