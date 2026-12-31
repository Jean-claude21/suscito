import { bare, Button, Icon, IconButton, Markdown, Part, Seg, Sure } from '@kete/ui';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { call, useCompany, useDo } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { actionName, Face, moodText, useTeam } from '../../shared/team.tsx';
import { Documents } from '../files/index.ts';
import { PROGRAMS } from '../machines/index.ts';
import { MemoryPart } from '../memory/index.ts';
import { ReviewOf } from '../review/index.ts';
import { Skills } from '../skills/index.ts';
import { Tools } from '../tools/index.ts';
import { AgentSetting, type AgentWho, type Setting } from './forms.tsx';
import { Held, Lately, Made, Now } from './parts.tsx';
import { BetsOf, GoalsOf } from '../goals/index.ts';
import { Places } from './places.tsx';
import { WayForm } from './way.tsx';

/** What a page of an agent shows, when it is not the conversation. */
export const SHOWN = ['sheet', 'activity', 'way'] as const;
export type Shown = (typeof SHOWN)[number];

/** An agent talks, is, and does: three faces of one page. */
export function useAgentTabs(agent: AgentWho): ReactNode {
  const { show } = useSearch({ strict: false }) as { show?: Shown };
  const go = useNavigate();
  return (
    <Seg
      small
      name={agent.name}
      value={show === 'way' ? 'sheet' : (show ?? 'talk')}
      onChange={(next) =>
        void go({
          to: '.',
          // The conversation one was in is found again when one comes back to it.
          search: ({ talk }: { talk?: string }) => ({
            ...(talk && { talk }),
            ...(next !== 'talk' && { show: next }),
          }),
        })
      }
      options={[
        ['talk', t('conversation')],
        ['sheet', t('sheet')],
        ['activity', t('activity')],
      ]}
    />
  );
}

export function AgentPage({ agent, show }: { agent: AgentWho; show: Shown }) {
  const { mayManage } = useCompany();
  const tabs = useAgentTabs(agent);
  const go = useNavigate();
  const turn = (next: Shown) =>
    void go({ to: '.', search: (now: object) => ({ ...now, show: next }) });
  return (
    <>
      <header className="ch tabbed">
        <Face who={agent} size={34} />
        <span>
          <h1>{agent.name}</h1>
          <i>{moodText(agent)}</i>
        </span>
        {tabs}
        {mayManage && show === 'sheet' && <Remove agent={agent} />}
      </header>
      <div className="sc">
        {show === 'activity' ? (
          <Activity agent={agent} />
        ) : show === 'way' && mayManage ? (
          <WayForm agent={agent} onClose={() => turn('sheet')} />
        ) : (
          <Sheet agent={agent} onWrite={() => turn('way')} />
        )}
      </div>
    </>
  );
}

/** Who it is, what it answers for, how it works, with what, and how far it goes. */
function Sheet({ agent, onWrite }: { agent: AgentWho; onWrite(): void }) {
  const { id: company, me, mayManage } = useCompany();
  const { work, who, placesOf } = useTeam();
  const [open, setOpen] = useState<Setting | null>(null);
  const { definition: d, owner } = agent.agent;
  const teams = placesOf(agent.id).map(({ team }) => team);
  const change = (which: Setting, name: string) => (
    <IconButton small icon="pen" name={name} onClick={() => setOpen(which)} />
  );
  const place = me.machines.find((m) => m.id === d.thinks.place)?.name;
  const program = d.thinks.program && (PROGRAMS[d.thinks.program]?.name ?? d.thinks.program);
  const mine = owner === me.id;
  return (
    <div className="agp">
      <header className="agp-top">
        <Face who={agent} size={56} />
        <div>
          <h2>{agent.name}</h2>
          <p>{d.role || t('no_role_yet')}</p>
        </div>
        {mayManage && change('identity', t('name_and_role'))}
      </header>
      <div className="agp-main">
        <Held
          page
          of={work!.attributions.filter((a) => a.definition.holder.id === agent.id)}
          action={
            mayManage && (
              <Link
                className="ib sm"
                to="/c/$company/diagram/$attribution"
                params={{ company, attribution: 'new' }}
                search={{ who: agent.id }}
                aria-label={t('give_attribution')}
                title={t('give_attribution')}
              >
                <Icon name="plus" size={14} />
              </Link>
            )
          }
        />
        <Part
          title={t('how_it_works')}
          level="h2"
          action={
            mayManage &&
            bare(d.instructions) && (
              <Button icon="pen" onClick={onWrite}>
                {t('change')}
              </Button>
            )
          }
        >
          {d.instructions.trim() ? (
            <div className="agp-way">
              <Markdown text={d.instructions} hand />
            </div>
          ) : (
            <div className="agp-none">
              <p>{t('way_none', { name: agent.name })}</p>
              {mayManage && (
                <Button icon="pen" onClick={onWrite}>
                  {t('way_write')}
                </Button>
              )}
            </div>
          )}
        </Part>
        <Tools
          page
          to={{ kind: 'agent', id: agent.id, name: agent.name }}
          teams={teams.map((x) => ({ id: x.id, name: x.definition.name }))}
        />
      </div>
      <div className="agp-side">
        <Places id={agent.id} page />
        <GoalsOf id={agent.id} page />
        <BetsOf id={agent.id} page />
        <Skills
          page
          to={`agent:${agent.id}`}
          held={d.skills}
          inherited={teams.map((x) => x.definition)}
          help={t('skills_tip')}
        />
        <Documents
          page
          place={`agent:${agent.id}`}
          inherited={teams.map((x) => ({ id: x.id, name: x.definition.name }))}
          help={t('documents_tip', { name: agent.name })}
        />
        <MemoryPart page agent={agent} />
        <Part
          title={t('its_rights')}
          level="h2"
          action={mayManage && change('rights', t('change_rights'))}
        >
          <dl className="lims">
            {[
              ...work!.actions
                .filter((a) => !a.inner)
                .map((a) => [actionName(a.name), t(`right_${d.rights[a.name] ?? 'ask'}`)]),
              [t('the_base'), t(`level_${d.access.level}`)],
            ].map(([what, how]) => (
              <div key={what}>
                <dt>{what}</dt>
                <dd>{how}</dd>
              </div>
            ))}
          </dl>
        </Part>
        <Part
          title={t('where_it_thinks')}
          level="h2"
          action={mayManage && mine && change('thinks', t('change_place'))}
        >
          <p>
            {!mine
              ? t('thinks_with', { name: who(owner)?.name ?? t('someone_gone') })
              : d.thinks.place && !place
                ? t('machine_removed')
                : [place ?? t('any_machine'), program].filter(Boolean).join(' · ')}
          </p>
        </Part>
      </div>
      {open && <AgentSetting agent={agent} which={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** What it is doing, how it did, and what came of it. */
function Activity({ agent }: { agent: AgentWho }) {
  return (
    <div className="agp-act">
      <Now page agents={[agent.id]} quiet={t('agent_quiet')} />
      <Part title={t('review')} level="h2">
        <ReviewOf agent={agent.id} />
      </Part>
      <Lately page agents={[agent.id]} />
      <Made page agents={[agent.id]} />
    </div>
  );
}

function Remove({ agent }: { agent: AgentWho }) {
  const { id: company } = useCompany();
  const go = useNavigate();
  const [sure, ask] = useState(false);
  const gone = useDo<void>((path) => call('DELETE', `${path}/agents/${agent.id}`), {
    then: ['work'],
  });
  return (
    <>
      <IconButton icon="trash" name={t('delete')} onClick={() => ask(true)} />
      {sure && (
        <Sure
          title={t('delete_agent', { name: agent.name })}
          text={t('delete_agent_tip')}
          action={t('delete')}
          onClose={() => ask(false)}
          onYes={() =>
            gone.mutate(undefined, {
              onSuccess: () => void go({ to: '/c/$company/today', params: { company } }),
            })
          }
        />
      )}
    </>
  );
}
