import { Button, Dialog, Icon, IconButton, Part } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { call, useCompany, useDo } from '../../shared/api.ts';
import { type ServiceJ, useServices } from './api.ts';
import { t } from '../../i18n/index.ts';
import { useTeam } from '../../shared/team.tsx';
import { ServiceLogo } from './services.tsx';

type Tool = ServiceJ['tools'][number];
type Right = Tool['right'];
type Mode = ServiceJ['modes'][string];
interface To {
  kind: 'agent' | 'team';
  id: string;
  name: string;
}

const CLOSER: Right[] = ['alone', 'ask', 'never'];
/** What an agent may do there, reading or writing; and how many tools go otherwise, settled one by one. */
function farOf(service: ServiceJ, agent: string, reads: boolean) {
  const mode = service.modes[agent];
  const usual: Right = reads ? 'alone' : 'ask';
  const chosen: Right | undefined = mode && (reads ? mode.reads : mode.writes);
  const tools = service.tools
    .filter((x) => x.reads === reads)
    .map((x) =>
      x.limit && chosen
        ? CLOSER[Math.max(CLOSER.indexOf(x.limit), CLOSER.indexOf(chosen))]!
        : (x.limit ?? chosen ?? usual),
    );
  const right = chosen ?? (new Set(tools).size === 1 ? tools[0]! : usual);
  return { any: tools.length > 0, right, apart: tools.filter((r) => r !== right).length };
}

/** The services an agent or a team was given: where each comes from, and how far it goes there. */
export function Tools({
  to,
  teams = [],
  page,
}: {
  to: To;
  /** The teams of an agent: what they have, it has. */
  teams?: { id: string; name: string }[];
  page?: boolean;
}) {
  const { mayWork, me } = useCompany();
  const { data: services } = useServices();
  const [adding, add] = useState(false);
  const held = (services ?? []).flatMap((s): { s: ServiceJ; own: boolean; from?: string }[] => {
    if (to.kind === 'team') return s.teams.includes(to.id) ? [{ s, own: true }] : [];
    if (s.agents === null) return [{ s, own: false, from: t('tool_every_agent') }];
    if (s.agents.includes(to.id)) return [{ s, own: true }];
    const team = teams.find((x) => s.teams.includes(x.id));
    return team ? [{ s, own: false, from: t('from_team', { name: team.name }) }] : [];
  });
  return (
    <Part
      title={t('its_tools')}
      count={held.length}
      level={page ? 'h2' : 'h3'}
      action={
        mayWork && <IconButton small icon="plus" name={t('give_tool')} onClick={() => add(true)} />
      }
    >
      {held.length ? (
        <ul className="tls">
          {held.map(({ s, own, from }) => (
            <li key={s.id}>
              <ServiceLogo host={s.host} />
              <span>
                <b>{s.name}</b>
                <i className={s.state === 'lost' ? 'warn' : ''}>
                  {s.state === 'lost'
                    ? t('service_lost')
                    : [from, !s.shared && t('tool_for_you')].filter(Boolean).join(' · ') ||
                      t('tool_given', { name: to.name })}
                </i>
              </span>
              {to.kind === 'agent' && (
                <Far service={s} agent={to} may={mayWork && s.owner === me.id} />
              )}
              {own && s.owner === me.id && mayWork && <TakeBack service={s} to={to} />}
            </li>
          ))}
        </ul>
      ) : (
        services && <p className="tx">{t(to.kind === 'team' ? 'no_team_tool' : 'no_agent_tool')}</p>
      )}
      {adding && <GiveTool to={to} services={services ?? []} onClose={() => add(false)} />}
    </Part>
  );
}

function Far({ service, agent, may }: { service: ServiceJ; agent: To; may: boolean }) {
  const change = useDo<Mode>(
    (path, mode) => call('PUT', `${path}/tools/${service.id}/modes/${agent.id}`, { mode }),
    { then: ['tools'] },
  );
  const [reads, writes] = [farOf(service, agent.id, true), farOf(service, agent.id, false)];
  const set = (next: Partial<Mode>) =>
    change.mutate({
      // Reading is never closed alone: one takes the service back.
      reads: reads.right === 'ask' ? 'ask' : 'alone',
      writes: writes.right,
      ...next,
    });
  const one = (
    what: 'reads' | 'writes',
    { any, right }: typeof reads,
    choices: Right[],
  ): ReactNode =>
    any && (
      <label>
        {t(`far_${what}`)}
        {may ? (
          <select
            className="inp"
            aria-label={t(`far_${what}_in`, { service: service.name })}
            value={right}
            disabled={change.isPending}
            onChange={(e) => set({ [what]: e.target.value as Right })}
          >
            {choices.map((r) => (
              <option key={r} value={r}>
                {t(`far_${r}`)}
              </option>
            ))}
          </select>
        ) : (
          <b>{t(`far_${right}`)}</b>
        )}
      </label>
    );
  const apart = reads.apart + writes.apart;
  return (
    <div className="far">
      {one('reads', reads, reads.right === 'never' ? CLOSER : ['alone', 'ask'])}
      {one('writes', writes, CLOSER)}
      {apart > 0 && <small className="tx">{t('tools_apart', { n: apart })}</small>}
    </div>
  );
}

function TakeBack({ service, to }: { service: ServiceJ; to: To }) {
  const take = useDo<void>(
    (path) => call('DELETE', `${path}/tools/${service.id}/on/${to.kind}:${to.id}`),
    { then: ['tools'] },
  );
  return (
    <IconButton
      small
      icon="x"
      name={t('take_tool_back', { name: service.name })}
      disabled={take.isPending}
      onClick={() => take.mutate()}
    />
  );
}

/** Those already connected, to give; and the way to connect another. */
function GiveTool({ to, services, onClose }: { to: To; services: ServiceJ[]; onClose(): void }) {
  const { id: company, me } = useCompany();
  const { who } = useTeam();
  const give = useDo<string>(
    (path, id) => call('PUT', `${path}/tools/${id}/on/${to.kind}:${to.id}`),
    { then: ['tools'] },
  );
  const has = (s: ServiceJ) =>
    s.agents === null || (to.kind === 'team' ? s.teams : s.agents).includes(to.id);
  return (
    <Dialog title={t('give_tool_to', { name: to.name })} onClose={onClose}>
      {services.length > 0 && (
        <ul className="tls">
          {services.map((s) => {
            const mine = s.owner === me.id;
            return (
              <li key={s.id}>
                <ServiceLogo host={s.host} />
                <span>
                  <b>{s.name}</b>
                  <i>
                    {s.agents === null
                      ? t('tool_every_agent')
                      : !mine
                        ? t('tool_theirs', { who: who(s.owner)?.name ?? t('someone_gone') })
                        : t(s.shared ? 'tool_for_all' : 'tool_for_you')}
                  </i>
                </span>
                {has(s) ? (
                  <span className="tls-ok">
                    <Icon name="check" size={14} /> {t('tool_has')}
                  </span>
                ) : (
                  mine && (
                    <Button
                      busy={give.isPending}
                      aria-label={t('give_named', { name: s.name })}
                      onClick={() => give.mutate(s.id)}
                    >
                      {t('give')}
                    </Button>
                  )
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="tx">{t('give_tool_tip')}</p>
      <div className="row">
        <Link className="btn" to="/c/$company/connections" params={{ company }}>
          <Icon name="plug" /> {t('connect_service')}
        </Link>
      </div>
    </Dialog>
  );
}
