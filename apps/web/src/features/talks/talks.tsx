import { Button, Empty, Icon, Loading, Problem } from '@kete/ui';
import { Link, Outlet, useNavigate, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { useCases, useCompany, useStory } from '../../shared/api.ts';
import { t, when } from '../../i18n/index.ts';
import { NewRoom, TalkRoom } from './talk.tsx';
import { Face, moodText, useTeam } from '../../shared/team.tsx';

export function Talks() {
  const { id: company, mayWork } = useCompany();
  const { who } = useTeam();
  const { talk } = useParams({ strict: false }) as { talk?: string };
  const talks = useCases('talk');
  return (
    <div className={`ct ${talk ? '' : 'onlist'}`}>
      <div className="cl">
        <div className="clh">
          <h1>{t('nav_talks')}</h1>
          {mayWork && (
            <Link
              className="ib"
              to="/c/$company/talks/$talk"
              params={{ company, talk: 'new' }}
              aria-label={t('new_talk')}
              title={t('new_talk')}
            >
              <Icon name="plus" />
            </Link>
          )}
        </div>
        <div className="cls">
          {talks.error && <Problem error={talks.error} retry={() => void talks.refetch()} />}
          {talks.data?.pages.flat().map((c) => (
            <Link
              key={c.id}
              className={`ci1 ${c.id === talk ? 'on' : ''}`}
              to="/c/$company/talks/$talk"
              params={{ company, talk: c.id }}
              aria-current={c.id === talk ? 'page' : undefined}
            >
              <Face who={who(c.agent)} size={34} />
              <span>
                <b>{c.title}</b>
                <i>
                  {who(c.agent)?.name ?? t('someone_gone')} · {when(c.moved)}
                </i>
              </span>
              {c.waiting > 0 && (
                <em className="dotw" role="img" aria-label={t('waits_for_someone')} />
              )}
            </Link>
          ))}
          {talks.data && !talks.data.pages[0]!.length && <p className="tx pad">{t('no_talk')}</p>}
          {talks.hasNextPage && (
            <Button
              kind="gh"
              busy={talks.isFetchingNextPage}
              onClick={() => void talks.fetchNextPage()}
            >
              {t('older')}
            </Button>
          )}
        </div>
      </div>
      <Outlet />
    </div>
  );
}

export function NoTalk() {
  const { mayWork } = useCompany();
  return mayWork ? <NewTalk /> : <div className="cm" />;
}

function NewTalk() {
  const { id: company, mayManage } = useCompany();
  const { agents, loaded } = useTeam();
  const [chosen, choose] = useState<string>();
  const go = useNavigate();
  const agent = agents.find((a) => a.id === chosen) ?? agents[0];
  if (!loaded) return <Loading />;
  if (!agent)
    return (
      <div className="cm">
        <Empty>
          <p>{t('no_agent_yet')}</p>
          {mayManage && (
            <Link
              className="btn pri"
              to="/c/$company/agents/$agent"
              params={{ company, agent: 'new' }}
            >
              {t('new_agent')}
            </Link>
          )}
        </Empty>
      </div>
    );
  return (
    <div className="cm">
      <Back />
      <NewRoom
        key={agent.id}
        agent={agent}
        onOpen={(id) => void go({ to: '/c/$company/talks/$talk', params: { company, talk: id } })}
        empty={
          <div className="hello">
            <h2>{t('talk_to_whom')}</h2>
            <div className="wh" role="group" aria-label={t('talk_to_whom')}>
              {agents.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className={a === agent ? 'on' : ''}
                  aria-pressed={a === agent}
                  onClick={() => choose(a.id)}
                >
                  <Face who={a} size={30} awake={a === agent} />
                  <span>{a.name}</span>
                </button>
              ))}
            </div>
            {agent.agent.definition.role && <p className="tx">{agent.agent.definition.role}</p>}
          </div>
        }
      />
    </div>
  );
}
const Back = () => {
  const { id: company } = useCompany();
  return (
    <Link
      className="ib back"
      to="/c/$company/talks"
      params={{ company }}
      aria-label={t('nav_talks')}
    >
      <Icon name="left" />
    </Link>
  );
};

export function Talk() {
  const { talk } = useParams({ strict: false }) as { talk: string };
  return talk === 'new' ? <NewTalk /> : <OneTalk key={talk} id={talk} />;
}

function OneTalk({ id }: { id: string }) {
  const { id: company } = useCompany();
  const { who } = useTeam();
  const { data: story } = useStory(id);
  const agent = who(story?.case.agent);
  return (
    <div className="cm">
      <header className="ch">
        <Back />
        <Face who={agent} size={34} />
        <span>
          <h1>{agent?.name ?? (story ? t('someone_gone') : '')}</h1>
          <i>{agent ? moodText(agent) : ''}</i>
        </span>
        {agent?.kind === 'agent' && (
          <Link
            className="btn gh"
            to="/c/$company/agents/$agent"
            params={{ company, agent: agent.id }}
          >
            {t('its_settings')}
          </Link>
        )}
      </header>
      <TalkRoom id={id} />
    </div>
  );
}
