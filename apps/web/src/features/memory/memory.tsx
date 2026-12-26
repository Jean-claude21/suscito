import { Loading, PageHead, Problem } from '@kete/ui';
import { t } from '../../i18n/index.ts';
import { useLessons } from '../../shared/api.ts';
import { useTeam } from '../../shared/team.tsx';
import { Kept } from './part.tsx';

/** All that the agents of the company keep in mind. */
export function Memory() {
  const { data, error, refetch } = useLessons();
  const { work } = useTeam();
  return (
    <>
      <PageHead title={t('memory')} />
      <div className="sc">
        <div className="col lsn-all">
          <p className="lead">{t('memory_tip')}</p>
          {error ? (
            <Problem error={error} retry={() => void refetch()} />
          ) : !data || !work ? (
            <Loading />
          ) : (
            <>
              <Kept
                title={t('every_agent')}
                lessons={data.filter((l) => !l.agent)}
                agent={null}
                help={t('memory_all_none')}
              />
              {work.agents
                .map((a) => ({
                  agent: { id: a.id, name: a.definition.name },
                  own: data.filter((l) => l.agent === a.id),
                }))
                .filter(({ own }) => own.length)
                .map(({ agent, own }) => (
                  <Kept
                    key={agent.id}
                    title={t('only_agent', { name: agent.name })}
                    lessons={own}
                    agent={agent}
                  />
                ))}
            </>
          )}
        </div>
      </div>
    </>
  );
}
