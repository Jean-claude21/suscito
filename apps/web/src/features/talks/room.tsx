import { Icon, IconButton, Loading, Panel, Problem } from '@kete/ui';
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { type ReactNode, useEffect } from 'react';
import { ApiError, useCases, useCompany, useStory } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { CallButton } from '../calls/index.ts';
import { Hire } from '../agents/index.ts';
import { type AgentWho, type Around, aroundAgent, aroundPerson, useAround } from './around.tsx';
import { Badge } from '../../shared/talks.tsx';
import { TalkMedia } from './media.tsx';
import { NewRoom } from './new.tsx';
import { TalkRoom } from './talk.tsx';

/** What is beside a conversation: what it holds, who it is with, or nothing. */
export type Beside = 'talk' | 'about' | 'no';
/** Kept while the page is open: whoever closed it for one does not want it for the next. */
let kept: Beside | undefined;

/**
 * A conversation, who it is with, and what there is to know of them. `open`: whether what is beside
 * shows by itself, where there is room for it.
 */
export function Room({
  around,
  open = false,
  head,
  talk,
  back,
  onNew,
  agent,
  children,
}: {
  /** Unknown when who it was with is gone. */
  around: Around | undefined;
  open?: boolean;
  /** In the place of its own head: the page has one already. */
  head?: ReactNode;
  talk?: string | undefined;
  back?: ReactNode;
  onNew?: (() => void) | undefined;
  /** The one it is with alone: one may call it. */
  agent?: AgentWho | undefined;
  children: ReactNode;
}) {
  const go = useNavigate();
  const { beside: asked } = useSearch({ strict: false }) as { beside?: Beside };
  const wide = matchMedia('(min-width: 1180px)').matches;
  const held = talk && talk !== 'new' ? talk : undefined;
  // What a conversation holds comes first; before it begins, there is only who it is with.
  const usual: Beside = held ? 'talk' : 'about';
  const wanted = asked ?? (open && wide ? (kept ?? usual) : 'no');
  const beside = !around ? 'no' : wanted === 'talk' ? usual : wanted;
  const show = (next: Beside, more: { message?: string } = {}) => {
    if (wide) kept = next;
    void go({
      to: '.',
      search: (now: object) => ({ ...now, beside: next, ...more }),
      // On a small screen it covers the page: going back closes it.
      replace: wide || beside !== 'no',
    });
  };
  return (
    <div className="room">
      <div className="cm">
        <header className="ch">
          {back}
          {around?.face ?? <Face who={undefined} size={34} />}
          <span>
            <h1>
              {around ? (
                <button type="button" onClick={() => show(beside === 'about' ? 'no' : 'about')}>
                  {around.name}
                </button>
              ) : (
                t('someone_gone')
              )}
            </h1>
            <i>{around?.note}</i>
          </span>
          {agent && <CallButton agent={agent.id} name={agent.name} talk={held} />}
          {onNew && <IconButton icon="pen" name={t('new_talk')} onClick={onNew} />}
          {head}
          {around && (
            <IconButton
              icon="panel"
              name={t(beside === 'no' ? 'show_beside' : 'hide_beside')}
              className={beside === 'no' ? '' : 'on'}
              aria-expanded={beside !== 'no'}
              onClick={() => show(beside === 'no' ? usual : 'no')}
            />
          )}
        </header>
        {children}
      </div>
      {around && beside !== 'no' && (
        <Panel
          title={t('beside')}
          {...(held && {
            tabs: [
              ['talk', t('conversation')],
              ['about', around.name],
            ],
          })}
          tab={beside}
          onTab={show}
          onClose={() => show('no')}
        >
          {beside === 'talk' && held ? (
            <TalkMedia id={held} onShow={(message) => show(wide ? 'talk' : 'no', { message })} />
          ) : (
            around.about
          )}
        </Panel>
      )}
    </div>
  );
}

/** An agent: the last conversation one had with it, or the first one to have. */
export function AgentTalk() {
  const { agent: id } = useParams({ strict: false }) as { agent: string };
  const { agents, loaded } = useTeam();
  if (!loaded) return <Loading />;
  if (id === 'new') return <Hire look={(agents.at(-1)?.look ?? -1) + 1} />;
  const agent = agents.find((a) => a.id === id);
  if (!agent) return <Problem error={new ApiError('agent_unknown', 404)} />;
  return <WithAgent key={id} agent={agent} />;
}

function WithAgent({ agent }: { agent: AgentWho }) {
  const { id: company, me, mayWork } = useCompany();
  const go = useNavigate();
  const { talk } = useSearch({ strict: false }) as { talk?: string };
  const talks = useCases('talk', [agent.id]);
  const settled = !!talks.data && !talks.isFetching;
  // Alone with it: a group it is in is another conversation.
  const last = talks.data?.pages
    .flat()
    .find((c) => c.agent === agent.id && c.members.some((m) => m.id === me.id))?.id;
  const open = (id: string, replace = false) =>
    void go({
      to: '/c/$company/agents/$agent',
      params: { company, agent: agent.id },
      search: (now: object) => ({ ...now, talk: id }),
      replace,
    });
  // Written in the address once: another conversation that moves never takes the place of this one.
  useEffect(() => {
    if (!talk && settled) open(last ?? 'new', true);
  }, [talk, settled, last]);
  return (
    <Room
      around={aroundAgent(agent, talk)}
      agent={agent}
      talk={talk}
      open
      onNew={mayWork && talk !== 'new' ? () => open('new') : undefined}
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
      {talks.error ? (
        <Problem error={talks.error} retry={() => void talks.refetch()} />
      ) : !talk ? (
        <Loading />
      ) : talk === 'new' ? (
        <NewRoom
          to={{ with: [{ kind: 'agent', id: agent.id }] }}
          name={agent.name}
          onOpen={(id) => open(id, true)}
          empty={
            <div className="hello">
              <Face who={agent} size={72} awake />
              <h2>{agent.name}</h2>
              {agent.agent.definition.role && <p className="tx">{agent.agent.definition.role}</p>}
            </div>
          }
        />
      ) : (
        <Known key={talk} id={talk} agent={agent} />
      )}
    </Room>
  );
}

/** A conversation named in the address is shown under the agent it is with, and no other. */
function Known({ id, agent }: { id: string; agent: AgentWho }) {
  const { data: story } = useStory(id);
  if (story && story.case.agent !== agent.id)
    return <Problem error={new ApiError('not_found', 404)} />;
  return <TalkRoom id={id} />;
}

/** Someone of the company: the one conversation the two of them have. */
export function PersonTalk() {
  const { person: id } = useParams({ strict: false }) as { person: string };
  const { people, loaded } = useTeam();
  const { me } = useCompany();
  if (!loaded) return <Loading />;
  const person = people.find((p) => p.id === id && p.id !== me.id);
  if (!person) return <Problem error={new ApiError('not_found', 404)} />;
  return <WithPerson key={id} person={person} />;
}

function WithPerson({ person }: { person: ReturnType<typeof useTeam>['people'][number] }) {
  const found = useCases('talk', [], { person: person.id });
  const talk = found.data?.pages[0]?.[0]?.id;
  return (
    <Room around={aroundPerson(person)} talk={talk} open>
      {found.error ? (
        <Problem error={found.error} retry={() => void found.refetch()} />
      ) : !found.data ? (
        <Loading />
      ) : talk ? (
        <TalkRoom key={talk} id={talk} />
      ) : (
        <NewRoom
          to={{ with: [{ kind: 'person', id: person.id }] }}
          name={person.name}
          onOpen={() => void found.refetch()}
          empty={
            <div className="hello">
              <Face who={person} size={72} />
              <h2>{person.name}</h2>
              <p className="tx">{t('between_you_tip', { name: person.name })}</p>
            </div>
          }
        />
      )}
    </Room>
  );
}

/** The conversation of a team, for the page of the team. */
export function TeamTalk({
  team,
  head,
}: {
  team: { id: string; name: string; purpose: string; talk: string | null };
  head: ReactNode;
}) {
  const { data: story } = useStory(team.talk);
  const around = useAround(story?.case);
  const before: Around = {
    face: <Badge size={34} />,
    name: team.name,
    note: t('team_may_read'),
    about: null,
  };
  return (
    <Room around={around ?? before} talk={team.talk ?? undefined} head={head}>
      {team.talk ? (
        <TalkRoom key={team.talk} id={team.talk} />
      ) : (
        <NewRoom
          to={{ team: team.id }}
          name={team.name}
          onOpen={() => {}}
          empty={
            <div className="hello">
              <Badge size={72} />
              <h2>{team.name}</h2>
              <p className="tx">{team.purpose || t('team_talk_tip')}</p>
            </div>
          }
        />
      )}
    </Room>
  );
}
