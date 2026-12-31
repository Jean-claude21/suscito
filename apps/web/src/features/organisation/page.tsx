import { Icon, IconButton, Loading, Seg } from '@kete/ui';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import { useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { useTeam } from '../../shared/team.tsx';
import { Attributions } from '../attributions/index.ts';
import { Who } from './who.tsx';

export type View = 'who' | 'how' | 'live';

/** How the company is made, and how its work goes. Drawn from what was said of it, never by hand. */
export function Organisation() {
  const { id: company, mayManage } = useCompany();
  const team = useTeam();
  const go = useNavigate();
  const asked = useSearch({ strict: false }) as { view?: View };
  const [gifts, showGifts] = useState(true);
  const [fit, setFit] = useState(false);
  const [following, follow] = useState(false);
  if (!team.loaded) return <Loading />;
  const jobs = team.work!.attributions.length;
  // Before there are teams, there is already work to see.
  const view = asked.view ?? (team.teams.length || !jobs ? 'who' : 'how');
  return (
    <>
      <header className="ph">
        <h1>{t('nav_organisation')}</h1>
        <Seg
          name={t('way_to_look')}
          value={view}
          onChange={(next) => void go({ to: '.', search: { view: next } as never })}
          options={[
            ['who', t('view_who')],
            ['how', t('view_how')],
            ['live', t('view_live')],
          ]}
        />
        <div className="acts">
          {view === 'who' && team.teams.length > 1 && (
            <IconButton
              icon="swap"
              name={t(gifts ? 'hide_gifts' : 'show_gifts')}
              aria-pressed={gifts}
              className={`only-drawn ${gifts ? 'on' : ''}`}
              onClick={() => showGifts(!gifts)}
            />
          )}
          {view === 'how' && jobs > 0 && (
            <IconButton
              icon="route"
              name={t('follow_event')}
              aria-pressed={following}
              className={following ? 'on' : ''}
              onClick={() => follow(!following)}
            />
          )}
          {view !== 'who' && jobs > 0 && (
            <IconButton
              icon="fit"
              name={t('see_all_at_once')}
              aria-pressed={fit}
              className={fit ? 'on' : ''}
              onClick={() => setFit(!fit)}
            />
          )}
          {view !== 'who' && mayManage && (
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
      {view === 'who' ? (
        <Who gifts={gifts} />
      ) : (
        <Attributions
          fit={fit}
          beside={view === 'live' ? 'live' : following ? 'path' : undefined}
        />
      )}
    </>
  );
}
