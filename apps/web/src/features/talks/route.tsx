import { Button, Icon } from '@kete/ui';
import type { ReactNode } from 'react';
import { call, type Story, type TalkJ, useCompany, useDo } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, type Team, useTeam, type Who } from '../../shared/team.tsx';

type Message = Story['messages'][number];
type Because = NonNullable<Story['runs'][number]['because']>;

/** What an agent was given, as one says it: its role « Quotes », in Sales. */
function givenText(because: Because): string {
  switch (because.kind) {
    case 'role':
    case 'project':
      return t(`why_${because.kind}`, { name: because.name, of: because.of ?? '' });
    case 'job':
    case 'attribution':
    case 'skill':
      return t(`why_${because.kind}`, { name: because.name });
    case 'lesson':
      return t('why_lesson');
    case 'before':
      return t('just_answered');
    default:
      return '';
  }
}

/** Why this agent answered, below what it said. */
export function Why({ because }: { because: Because }) {
  const { kind } = because;
  const [icon, text] =
    kind === 'group'
      ? (['users', t('why_group')] as const)
      : kind === 'before'
        ? (['spark', t('why_before')] as const)
        : kind === 'chosen'
          ? (['users', t('why_chosen')] as const)
          : kind === 'thread'
            ? (['reply', t('why_thread')] as const)
            : kind === 'vote'
              ? (['vote', t('why_vote')] as const)
              : (['spark', t('answered_by', { what: givenText(because) })] as const);
  return (
    <p className="why1">
      <Icon name={icon} size={13} /> {text}
    </p>
  );
}

/** The agent that answers when nobody is named, as the server finds it: chosen, leading, or first in. */
export function leadOf(talk: TalkJ, { who, teams }: Pick<Team, 'who' | 'teams'>) {
  if (talk.lead === 'none') return undefined;
  const agents = talk.members.flatMap(({ id }) => {
    const w = who(id);
    return w?.kind === 'agent' ? [w] : [];
  });
  const leads = teams.find((g) => g.id === talk.team)?.definition.lead;
  return agents.find((a) => a.id === talk.lead) ?? agents.find((a) => a.id === leads) ?? agents[0];
}

/** What became of a message that named no one, below it. Nothing once an agent took it. */
export function Sorted({ talk, said, last }: { talk: TalkJ; said: Message; last: boolean }) {
  const { me, mayWork } = useCompany();
  const team = useTeam();
  const choose = useDo<{ agent: string }>(
    (path, given) => call('POST', `${path}/cases/${talk.id}/messages/${said.id}/choose`, given),
    { then: ['case', 'cases'] },
  );
  const { state, who } = said.route!;
  const lead = leadOf(talk, team);
  if (state === 'reading')
    return (
      <p className="why1 end" role="status">
        <Icon name="spark" size={13} /> {t('sorting')}
      </p>
    );
  if (state === 'quiet')
    return last && said.actor.id === me.id ? (
      <p className="why1 end">
        {t('nobody_woken')}
        {lead && mayWork && (
          <button
            type="button"
            className="ask1"
            disabled={choose.isPending}
            onClick={() => choose.mutate({ agent: lead.id })}
          >
            {t('ask_anyway', { name: lead.name })}
          </button>
        )}
      </p>
    ) : null;
  const away = state === 'elsewhere';
  return (
    <section className="who1" aria-label={t(away ? 'known_elsewhere' : 'several_can')}>
      <h3>{t(away ? 'known_elsewhere' : 'several_can')}</h3>
      <p className="tx">{t(away ? 'known_elsewhere_tip' : 'several_can_tip')}</p>
      {who.map(({ id, because }) => {
        const agent = team.who(id);
        const place = away && team.placesOf(id)[0]?.team.definition.name;
        return (
          agent && (
            <button
              key={id}
              type="button"
              disabled={!mayWork || choose.isPending}
              onClick={() => choose.mutate({ agent: id })}
            >
              <Face who={agent} size={26} />
              <span>
                <b>{agent.name}</b>
                <i>{[givenText(because), place].filter(Boolean).join(', ')}</i>
              </span>
            </button>
          )
        );
      })}
      {away && lead && mayWork && (
        <Button
          kind="gh"
          disabled={choose.isPending}
          onClick={() => choose.mutate({ agent: lead.id })}
        >
          {t('let_answer', { name: lead.name })}
        </Button>
      )}
    </section>
  );
}
/** Whether something is to be seen below this message. */
export const isSorted = ({ route }: Message) => !!route && route.state !== 'called';

const flat = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** Said before it leaves: who will answer. The longest name first, as when it is received. */
export function Hint({ talk, text, others }: { talk: TalkJ; text: string; others: Who[] }) {
  const { me } = useCompany();
  const team = useTeam();
  const agents = others.filter((w) => w.kind === 'agent');
  if (!agents.length) return null;
  let left = flat(text);
  const named = [...others]
    .sort((a, b) => b.name.length - a.name.length)
    .filter(({ name }) => {
      const before = left;
      left = left.replaceAll(`@${flat(name)}`, ' ');
      return left !== before;
    });
  const called = named.filter((w) => w.kind === 'agent');
  const names = (all: Who[]) => all.map((w) => w.name).join(', ');
  const lead = leadOf(talk, team);
  const say = (icon: ReactNode, words: string) => (
    <span className="hint" aria-live="polite">
      {icon} <span>{words}</span>
    </span>
  );
  const users = <Icon name="users" size={14} />;
  const spark = <Icon name="spark" size={14} />;
  if (/(^|[^\p{L}\p{N}])@(equipe|team)(?![\p{L}\p{N}])/u.test(left))
    return say(spark, t('all_answer', { names: names(agents) }));
  if (called.length)
    return say(
      <Face who={called[0]} size={16} />,
      t('named_answers', { names: names(called), n: called.length }),
    );
  if (named.length) return say(users, t('only_told', { names: names(named) }));
  if (!lead) return say(users, t('only_when_named'));
  return me.sorts
    ? say(spark, t('knows_answers'))
    : say(<Face who={lead} size={16} />, t('lead_answers', { name: lead.name }));
}
