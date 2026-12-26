import { Icon, IconButton, Loading, Panel, Problem } from '@kete/ui';
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { type ReactNode, useEffect } from 'react';
import { ApiError, useCases, useCompany, useStory } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, moodText, useTeam, type Who } from '../../shared/team.tsx';
import { AgentAbout, Hire } from '../agents/index.ts';
import { TalkMedia } from './media.tsx';
import { NewRoom, TalkRoom } from './talk.tsx';

type AgentWho = Who & { kind: 'agent' };

/** What is beside a conversation: what it holds, who it is with, or nothing. */
export type Beside = 'talk' | 'agent' | 'no';
/** Kept while the page is open: whoever closed it for one agent does not want it for the next. */
let kept: Beside | undefined;

/**
 * A conversation, who it is with, and what there is to know of them. `open`: whether what is beside
 * shows by itself, where there is room for it.
 */
export function Room({
  agent,
  open = false,
  talk,
  back,
  onNew,
  children,
}: {
  agent: AgentWho | undefined;
  open?: boolean;
  talk?: string | undefined;
  back?: ReactNode;
  onNew?: (() => void) | undefined;
  children: ReactNode;
}) {
  const go = useNavigate();
  const { beside: asked } = useSearch({ strict: false }) as { beside?: Beside };
  const wide = matchMedia('(min-width: 1180px)').matches;
  const held = talk && talk !== 'new' ? talk : undefined;
  // What a conversation holds comes first; before it begins, there is only who it is with.
  const usual: Beside = held ? 'talk' : 'agent';
  const wanted = asked ?? (open && wide ? (kept ?? usual) : 'no');
  const beside = !agent ? 'no' : wanted === 'talk' ? usual : wanted;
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
          <Face who={agent} size={34} />
          <span>
            <h1>
              {agent ? (
                <button type="button" onClick={() => show(beside === 'agent' ? 'no' : 'agent')}>
                  {agent.name}
                </button>
              ) : (
                t('someone_gone')
              )}
            </h1>
            <i>{agent ? moodText(agent) : ''}</i>
          </span>
          {onNew && <IconButton icon="pen" name={t('new_talk')} onClick={onNew} />}
          {agent && (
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
      {agent && beside !== 'no' && (
        <Panel
          title={t('beside')}
          {...(held && {
            tabs: [
              ['talk', t('conversation')],
              ['agent', agent.name],
            ],
          })}
          tab={beside}
          onTab={show}
          onClose={() => show('no')}
        >
          {beside === 'talk' && held ? (
            <TalkMedia id={held} onShow={(message) => show(wide ? 'talk' : 'no', { message })} />
          ) : (
            <AgentAbout key={agent.id} agent={agent} talk={talk} />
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
  const last = talks.data?.pages[0]?.find((c) => c.by.id === me.id)?.id;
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
          agent={agent}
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
