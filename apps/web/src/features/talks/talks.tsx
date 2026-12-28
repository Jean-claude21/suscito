import { Button, Icon, Problem } from '@kete/ui';
import { Link, Outlet, useParams } from '@tanstack/react-router';
import { type CaseJ, useCompany, useMyTalks, useStory } from '../../shared/api.ts';
import { t, when } from '../../i18n/index.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { useTalkAs } from '../../shared/talks.tsx';
import { useAround } from './around.tsx';
import { NewTalk } from './new.tsx';
import { Room } from './room.tsx';
import { TalkRoom } from './talk.tsx';

/** One of them in the list: with whom, the last words, and whether they were read. */
function Line({ talk: c, on }: { talk: CaseJ; on: boolean }) {
  const { id: company, me } = useCompany();
  const { nameOf, who } = useTeam();
  const { name, face, kind } = useTalkAs()(c);
  const said = c.last && (c.last.text || t(c.last.aside ? 'answered_aside' : 'a_file'));
  const note =
    kind === 'agent'
      ? (who(c.agent)?.name ?? t('someone_gone'))
      : !said
        ? t('nothing_said_yet')
        : c.last!.actor.id === me.id
          ? t('you_said', { said })
          : kind === 'person'
            ? said
            : `${nameOf(c.last!.actor)} : ${said}`;
  return (
    <Link
      className={`ci1 ${on ? 'on' : ''} ${c.unread ? 'new' : ''}`}
      to="/c/$company/talks/$talk"
      params={{ company, talk: c.id }}
      aria-current={on ? 'page' : undefined}
    >
      {face(34)}
      <span>
        <b>{name}</b>
        <i>{note}</i>
      </span>
      <span className="ci-r">
        <time>{when(c.moved)}</time>
        {c.waiting > 0 ? (
          <em className="dotw" role="img" aria-label={t('waits_for_someone')} />
        ) : (
          c.unread > 0 && <em aria-label={t('n_unread', { n: c.unread })}>{c.unread}</em>
        )}
      </span>
    </Link>
  );
}

export function Talks() {
  const { id: company, mayWork } = useCompany();
  const { agents } = useTeam();
  const { talk } = useParams({ strict: false }) as { talk?: string };
  const talks = useMyTalks();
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
        {/* On a phone, the bar at the bottom has no room for them: they stand here. */}
        <nav className="faces" aria-label={t('agents')}>
          {agents.map((a) => (
            <Link key={a.id} to="/c/$company/agents/$agent" params={{ company, agent: a.id }}>
              <Face who={a} size={44} />
              <span>{a.name}</span>
            </Link>
          ))}
        </nav>
        <div className="cls">
          {talks.error && <Problem error={talks.error} retry={() => void talks.refetch()} />}
          {talks.data?.pages.flat().map((c) => (
            <Line key={c.id} talk={c} on={c.id === talk} />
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

export function Talk() {
  const { talk } = useParams({ strict: false }) as { talk: string };
  return talk === 'new' ? <NewTalk /> : <OneTalk key={talk} id={talk} />;
}

function OneTalk({ id }: { id: string }) {
  const { id: company } = useCompany();
  const { data: story } = useStory(id);
  const around = useAround(story?.case);
  const { who } = useTeam();
  const alone = who(story?.case.agent);
  if (!story) return <TalkRoom id={id} />;
  return (
    <Room
      around={around}
      agent={alone?.kind === 'agent' ? alone : undefined}
      talk={id}
      back={
        <Link
          className="ib back"
          to="/c/$company/talks"
          params={{ company }}
          aria-label={t('nav_talks')}
        >
          <Icon name="left" />
        </Link>
      }
    >
      <TalkRoom id={id} />
    </Room>
  );
}
