import { Button, Field, IconButton, Part, Seg, Sure } from '@kete/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { call, type TalkJ, useCompany, useDo } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, moodText, useTeam } from '../../shared/team.tsx';
import { Editing } from '../agents/index.ts';
import { Choose } from './choose.tsx';

/** Who is in a group or in the talk of a team, and what its agents are told of. */
export function InTalk({ talk }: { talk: TalkJ }) {
  const { id: company, me, mayWork } = useCompany();
  const { who, all, placeText } = useTeam();
  const go = useNavigate();
  const [changing, change] = useState(false);
  const [leaving, leave] = useState(false);
  const then = { then: ['case', 'cases'] };
  const follow = useDo<{ agent: string; follows: 'all' | 'named' }>(
    (path, input) => call('POST', `${path}/cases/${talk.id}/follows`, input),
    then,
  );
  const gone = useDo<void>((path) => call('POST', `${path}/cases/${talk.id}/leave`), {
    then: ['cases'],
  });
  const members = talk.members.flatMap((m) => {
    const known = who(m.id);
    return known ? [{ ...m, who: known }] : [];
  });
  return (
    <>
      <Part
        title={t('members')}
        count={members.length}
        action={
          talk.group &&
          mayWork && (
            <IconButton small icon="pen" name={t('change_group')} onClick={() => change(true)} />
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
              {m.kind === 'agent' && mayWork && (
                <Seg
                  small
                  name={t('told_of', { name: m.who.name })}
                  value={m.follows}
                  onChange={(follows) => follow.mutate({ agent: m.id, follows })}
                  options={[
                    ['all', t('follows_all')],
                    ['named', t('follows_named')],
                  ]}
                />
              )}
            </div>
          ))}
        </div>
      </Part>
      {members.some((m) => m.kind === 'agent') && <p className="tx">{t('follows_tip')}</p>}
      {talk.team ? (
        <Link
          className="btn"
          to="/c/$company/teams/$team"
          params={{ company, team: talk.team }}
          search={{ show: 'about' }}
        >
          {t('open_team')}
        </Link>
      ) : (
        talk.group && <Button onClick={() => leave(true)}>{t('leave_group')}</Button>
      )}
      {changing && (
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
          title={t('leave_group_sure')}
          text={t('leave_group_tip')}
          action={t('leave_group')}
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
