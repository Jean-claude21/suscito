import { Link, Outlet, useNavigate, useParams } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { call, type CaseJ, type Story, useCases, useCompany, useDo, useStory } from '../api.ts';
import { clock, fullDate, t, when } from '../i18n/index.ts';
import { RequestCard } from '../request.tsx';
import { Face, moodText, useTeam } from '../team.tsx';
import { Icon } from '../ui/icons.tsx';
import { Button, Empty, Loading, Problem } from '../ui/kit.tsx';
import { Composer } from './composer.tsx';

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
  const open = useDo<string, CaseJ>(
    (path, text) => call('POST', `${path}/talks`, { agent: agent!.id, text }),
    { then: ['cases'] },
  );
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
      <div className="ms">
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
      </div>
      <div className="cb">
        <Composer
          draft={`talk:new:${company}`}
          placeholder={t('write_to', { name: agent.name })}
          busy={open.isPending}
          onSend={(text) =>
            open
              .mutateAsync(text)
              .then((c) => go({ to: '/c/$company/talks/$talk', params: { company, talk: c.id } }))
          }
        />
      </div>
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
  const { id: company, mayWork, me } = useCompany();
  const { who, nameOf } = useTeam();
  const { data: story, error, refetch } = useStory(id);
  const say = useDo<string>((path, text) => call('POST', `${path}/cases/${id}/say`, { text }), {
    then: ['case', 'cases'],
  });
  const end = useRef<HTMLDivElement>(null);
  const count =
    (story?.messages.length ?? 0) + (story?.requests.length ?? 0) + (story?.runs.length ?? 0);
  useEffect(() => {
    // Recent browsers return a promise here: given back to React, it would be called as a cleanup.
    void end.current?.scrollIntoView({ block: 'end' });
  }, [count]);
  if (error) return <Problem error={error} retry={() => void refetch()} />;
  if (!story) return <Loading />;
  const agent = who(story.case.agent);
  const run = story.runs.at(-1);
  return (
    <div className="cm">
      <header className="ch">
        <Back />
        <Face who={agent} size={34} />
        <span>
          <h1>{agent?.name ?? t('someone_gone')}</h1>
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
      <div className="ms" tabIndex={0} role="log" aria-label={t('conversation')}>
        <div className="mi">
          {thread(story).map((item) =>
            item.kind === 'ask' ? (
              <div key={item.ask.id} className="dl">
                <RequestCard ask={item.ask} open={item.ask.state === 'open'} inCase />
              </div>
            ) : (
              <div key={item.said.id} className={`mg ${item.said.actor.id === me.id ? 'me' : ''}`}>
                {item.said.actor.id !== me.id && (
                  <Face who={who(item.said.actor.id)} size={28} awake />
                )}
                <div>
                  <span className="by">
                    <b className={item.said.actor.id === me.id ? 'sr' : ''}>
                      {nameOf(item.said.actor)}
                    </b>
                    <time dateTime={item.said.at} title={fullDate(item.said.at)}>
                      {clock(item.said.at)}
                    </time>
                  </span>
                  <p className="said">{item.said.text}</p>
                </div>
              </div>
            ),
          )}
          {run && ['ready', 'running'].includes(run.state) && (
            <p className="tx thinking" role="status">
              <Face who={agent} size={28} awake={run.state === 'running'} />
              {run.state === 'running'
                ? t('is_working', { name: agent?.name ?? '' })
                : run.notBefore
                  ? t('waits_until', { name: agent?.name ?? '', at: when(run.notBefore) })
                  : t('waits_machine', { name: agent?.name ?? '' })}
            </p>
          )}
          <div ref={end} />
        </div>
      </div>
      {mayWork && agent && (
        <div className="cb">
          <Composer
            draft={`talk:${id}`}
            placeholder={t('write_to', { name: agent.name })}
            busy={say.isPending}
            onSend={say.mutateAsync}
          />
        </div>
      )}
    </div>
  );
}

/** What was said and what was asked, in the order it happened. */
function thread(story: Story) {
  return [
    ...story.messages.map((said) => ({ kind: 'said' as const, at: said.at, said })),
    ...story.requests.map((ask) => ({ kind: 'ask' as const, at: ask.at, ask })),
  ].sort((a, b) => a.at.localeCompare(b.at));
}
