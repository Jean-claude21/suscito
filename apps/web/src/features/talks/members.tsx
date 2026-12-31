import { Button, Field, IconButton, Part, Sure } from '@kete/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { call, type TalkJ, useCompany, useDo } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, moodText, type Team, useTeam, type Who } from '../../shared/team.tsx';
import { Editing } from '../../shared/editing.tsx';
import { type SkillJ, useSkills } from '../skills/index.ts';
import { ChannelForm } from './channel-form.tsx';
import { Choose } from './choose.tsx';
import { leadOf } from './route.tsx';

/** Who is in a group or in the talk of a team, and which agent answers when nobody is named. */
export function InTalk({ talk }: { talk: TalkJ }) {
  const { id: company, me, mayWork, mayManage } = useCompany();
  const team = useTeam();
  const { data: skills } = useSkills();
  const { who, all, placeText } = team;
  const go = useNavigate();
  const [changing, change] = useState(false);
  const [leaving, leave] = useState(false);
  const [ending, end] = useState(false);
  const mine = talk.members.find((m) => m.id === me.id);
  const news = talk.channel === 'news';
  /** In announcements, it belongs to whoever publishes. */
  const mayChange = talk.group || (!!talk.channel && (!news || !!mine?.posts || mayManage));
  const then = { then: ['case', 'cases'] };
  const lead = useDo<{ lead: string }>(
    (path, input) => call('POST', `${path}/cases/${talk.id}/lead`, input),
    then,
  );
  const archive = useDo<void>(
    (path) => call('POST', `${path}/cases/${talk.id}`, { state: 'closed' }),
    then,
  );
  const gone = useDo<void>((path) => call('POST', `${path}/cases/${talk.id}/leave`), {
    then: ['cases'],
  });
  const members = talk.members.flatMap((m) => {
    const known = who(m.id);
    // All the company reads announcements: what one wants to know is who writes them.
    return known && (!news || m.posts) ? [{ ...m, who: known }] : [];
  });
  const agents = members.flatMap((m) => (m.who.kind === 'agent' ? [m.who] : []));
  return (
    <>
      <Part
        title={t(news ? 'who_publishes' : 'members')}
        count={members.length}
        action={
          mayChange &&
          mayWork && (
            <IconButton
              small
              icon="pen"
              name={t(talk.group ? 'change_group' : 'change_channel')}
              onClick={() => change(true)}
            />
          )
        }
      >
        <div className="lines">
          {members.map((m) => (
            <div key={m.id} className="line lnm">
              <Face who={m.who} size={28} />
              <span>
                <b>
                  {m.who.kind === 'agent' ? (
                    <Link
                      to="/c/$company/agents/$agent"
                      params={{ company, agent: m.id }}
                      search={{ beside: 'about' }}
                    >
                      {m.who.name}
                    </Link>
                  ) : m.id === me.id ? (
                    m.who.name
                  ) : (
                    <Link to="/c/$company/people/$person" params={{ company, person: m.id }}>
                      {m.who.name}
                    </Link>
                  )}
                </b>
                <i>{placeText(m.id) || moodText(m.who)}</i>
              </span>
            </div>
          ))}
        </div>
      </Part>
      {agents.length > 0 && (
        <>
          <Field
            label={t('group_agent')}
            help={t(
              talk.lead === 'none'
                ? 'only_when_named'
                : me.sorts
                  ? 'group_agent_tip'
                  : 'group_agent_only',
            )}
          >
            <select
              className="inp"
              disabled={!mayWork || lead.isPending}
              value={talk.lead === 'none' ? 'none' : leadOf(talk, team)?.id}
              onChange={(e) => lead.mutate({ lead: e.target.value })}
            >
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
              <option value="none">{t('nobody_unless_named')}</option>
            </select>
          </Field>
          <Part title={t('can_answer')}>
            <div className="lines">
              {agents.map((a) => (
                <div key={a.id} className="line">
                  <Face who={a} size={28} />
                  <span>
                    <b>{a.name}</b>
                    <i className="all">
                      {givenTo(a, team, skills ?? []).join(', ') || t('given_nothing')}
                    </i>
                  </span>
                </div>
              ))}
            </div>
          </Part>
        </>
      )}
      {talk.team ? (
        <Link
          className="btn"
          to="/c/$company/teams/$team"
          params={{ company, team: talk.team }}
          search={{ show: 'about' }}
        >
          {t('open_team')}
        </Link>
      ) : talk.project ? (
        <Link
          className="btn"
          to="/c/$company/projects/$project"
          params={{ company, project: talk.project }}
        >
          {t('open_project')}
        </Link>
      ) : (
        (talk.group || talk.channel) && (
          <div className="row">
            {!!mine && !mine.home && (
              <Button onClick={() => leave(true)}>
                {t(talk.group ? 'leave_group' : 'leave_channel')}
              </Button>
            )}
            {talk.channel && mayChange && mayWork && talk.state === 'open' && (
              <Button onClick={() => end(true)}>{t('archive')}</Button>
            )}
          </div>
        )
      )}
      {ending && (
        <Sure
          title={t('archive_sure', { name: talk.title })}
          text={t('archive_tip')}
          action={t('archive')}
          onClose={() => end(false)}
          onYes={() => archive.mutate(undefined, { onSuccess: () => end(false) })}
        />
      )}
      {changing && !talk.group && <ChannelForm talk={talk} onClose={() => change(false)} />}
      {changing && talk.group && (
        <GroupForm
          talk={talk}
          chosen={all
            .filter((w) => w.id !== me.id && talk.members.some((m) => m.id === w.id))
            .map((w) => w.id)}
          onClose={() => change(false)}
        />
      )}
      {leaving && (
        <Sure
          title={t(talk.group ? 'leave_group_sure' : 'leave_channel_sure')}
          text={t('leave_group_tip')}
          action={t(talk.group ? 'leave_group' : 'leave_channel')}
          onClose={() => leave(false)}
          onYes={() =>
            // Gone from the page first: what one left is not there to be read again.
            void go({ to: '/c/$company/talks', params: { company } }).then(() => gone.mutate())
          }
        />
      )}
    </>
  );
}

/** What an agent was given that lets it answer: its roles, what it holds, what it knows how to do. */
function givenTo(
  { id, agent }: Who & { kind: 'agent' },
  { placesOf, work }: Team,
  known: SkillJ[],
): string[] {
  const { role, skills } = agent.definition;
  const all = [
    ...placesOf(id).flatMap((p) => p.roles),
    ...work!.attributions
      .filter((a) => a.enabled && a.definition.holder.id === id)
      .map((a) => a.definition.name),
    ...skills.flatMap((id) => known.find((s) => s.id === id)?.name ?? []),
  ];
  return [...new Set(all.length ? all : [role].filter(Boolean))].slice(0, 6);
}

function GroupForm({ talk, chosen, onClose }: { talk: TalkJ; chosen: string[]; onClose(): void }) {
  const { who } = useTeam();
  const [title, setTitle] = useState(talk.title);
  const [members, setMembers] = useState(chosen);
  const save = useDo<void>(
    async (path) => {
      const at = `${path}/cases/${talk.id}`;
      await call('POST', `${at}/members`, {
        members: members.map((id) => ({ kind: who(id)!.kind, id })),
      });
      if (title.trim() && title !== talk.title) await call('POST', at, { title });
    },
    { then: ['case', 'cases'], quiet: true },
  );
  return (
    <Editing may title={t('change_group')} onClose={onClose} onSave={() => save.mutateAsync()}>
      <Field label={t('group_name')}>
        <input
          className="inp"
          maxLength={80}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </Field>
      <Choose value={members} onChange={setMembers} />
      <p className="tx">{t('newcomers_tip')}</p>
    </Editing>
  );
}
