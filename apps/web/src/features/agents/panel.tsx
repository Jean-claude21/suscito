import { Icon, type IconName, Part, Sure } from '@kete/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { call, useCompany, useDo } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { actionName, useTeam } from '../../shared/team.tsx';
import { BriefingPart } from '../briefings/index.ts';
import { MemoryPart } from '../memory/index.ts';
import { ReviewPart } from '../review/index.ts';
import { PROGRAMS } from '../machines/index.ts';
import {
  AgentSetting,
  type AgentWho,
  type Setting,
  SETTING_TITLE,
  useAgentSave,
} from './forms.tsx';
import { Documents, Held, Lately, Made, Now, Skills } from './parts.tsx';

/** Who an agent is, what it knows and what it does: beside the conversation, without leaving it. */
export function AgentAbout({
  agent,
  talk,
}: {
  agent: AgentWho;
  /** The conversation it stands beside. */
  talk?: string | undefined;
}) {
  const { id: company } = useCompany();
  const { work } = useTeam();
  const save = useAgentSave(agent);
  const { definition: d } = agent.agent;
  const teams = work!.teams.filter((x) => x.definition.members.some((m) => m.id === agent.id));
  return (
    <>
      {(d.role || teams.length > 0) && (
        <div className="who">
          {d.role && <p>{d.role}</p>}
          {teams.length > 0 && (
            <p className="tx">
              {t('in_teams', { n: teams.length })}{' '}
              {teams.map((x, i) => (
                <span key={x.id}>
                  {i > 0 && ', '}
                  <Link
                    className="lnk"
                    to="/c/$company/teams/$team"
                    params={{ company, team: x.id }}
                  >
                    {x.definition.name}
                  </Link>
                </span>
              ))}
            </p>
          )}
        </div>
      )}
      <Now agents={[agent.id]} talk={talk} />
      <BriefingPart agent={agent} />
      <Documents
        place={`agent:${agent.id}`}
        inherited={teams.map((x) => ({ id: x.id, name: x.definition.name }))}
        help={t('documents_tip', { name: agent.name })}
      />
      <Skills
        skills={d.skills}
        inherited={teams.map((x) => ({ id: x.id, ...x.definition }))}
        help={t('skills_tip')}
        onSave={(skills) => save({ skills })}
      />
      <MemoryPart agent={agent} />
      <Held holders={[agent.id]} />
      <ReviewPart agent={agent} />
      <Made agents={[agent.id]} />
      <Lately agents={[agent.id]} kind="talk" />
      <Settings agent={agent} />
    </>
  );
}

function Settings({ agent }: { agent: AgentWho }) {
  const { id: company, me, mayManage } = useCompany();
  const { work, who } = useTeam();
  const go = useNavigate();
  const [open, setOpen] = useState<Setting | null>(null);
  const [removing, remove] = useState(false);
  const gone = useDo<void>((path) => call('DELETE', `${path}/agents/${agent.id}`), {
    then: ['work'],
  });
  const { role, instructions, rights, access, thinks } = agent.agent.definition;
  const mine = agent.agent.owner === me.id;
  const place = me.machines.find((m) => m.id === thinks.place)?.name;
  const program = thinks.program && (PROGRAMS[thinks.program]?.name ?? thinks.program);
  const lines: [Setting, IconName, string][] = [
    ['identity', 'pen', role || agent.name],
    ['way', 'file', instructions.split('\n').find(Boolean) ?? t('nothing_said')],
    [
      'rights',
      'shield',
      [
        ...work!.actions.map((a) => [actionName(a.name), t(`right_${rights[a.name] ?? 'ask'}`)]),
        [t('nav_base'), t(`level_${access.level}`)],
      ]
        .map(([what, how]) => `${what} : ${how!.toLowerCase()}`)
        .join(' · '),
    ],
    [
      'thinks',
      'brain',
      thinks.place && !place
        ? t('machine_removed')
        : [place ?? t('any_machine'), program].filter(Boolean).join(' · '),
    ],
  ];
  return (
    <Part title={t('settings')}>
      <div className="lines">
        {lines.map(([which, icon, said]) =>
          which === 'thinks' && !mine ? (
            <div key={which} className="line">
              <Icon name={icon} />
              <span>
                <b>{t(SETTING_TITLE[which])}</b>
                <i>
                  {t('thinks_with', { name: who(agent.agent.owner)?.name ?? t('someone_gone') })}
                </i>
              </span>
            </div>
          ) : (
            <button key={which} type="button" className="line" onClick={() => setOpen(which)}>
              <Icon name={icon} />
              <span>
                <b>{t(SETTING_TITLE[which])}</b>
                <i>{said}</i>
              </span>
            </button>
          ),
        )}
        {mayManage && (
          <button type="button" className="line" onClick={() => remove(true)}>
            <Icon name="trash" />
            <span>
              <b>{t('delete')}</b>
            </span>
          </button>
        )}
      </div>
      {open && <AgentSetting agent={agent} which={open} onClose={() => setOpen(null)} />}
      {removing && (
        <Sure
          title={t('delete_agent', { name: agent.name })}
          text={t('delete_agent_tip')}
          action={t('delete')}
          onClose={() => remove(false)}
          onYes={() =>
            gone.mutate(undefined, {
              onSuccess: () => void go({ to: '/c/$company/today', params: { company } }),
            })
          }
        />
      )}
    </Part>
  );
}
