import { Button, Dialog, Icon, Seg, when } from '@kete/ui';
import { call, useDo } from '../../shared/api.ts';
import { type ServiceJ, useServiceUses } from './api.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { t } from '../../i18n/index.ts';

type Tool = ServiceJ['tools'][number];
type Changed = Partial<Pick<ServiceJ, 'shared' | 'agents'>> & {
  rights?: Record<string, Tool['right']>;
};

/** Who may use a service, and how far. Each choice counts at once. */
export function Settings({
  service,
  fresh,
  onRemove,
  onClose,
}: {
  service: ServiceJ;
  /** Just connected: said first. */
  fresh: boolean;
  onRemove(): void;
  onClose(): void;
}) {
  const { agents, teams, who } = useTeam();
  const { data: uses = [] } = useServiceUses(service.id);
  const change = useDo<Changed>(
    (path, given) => call('PATCH', `${path}/tools/${service.id}`, given),
    { then: ['tools'] },
  );
  const renew = useDo<void, { go?: string }>(
    (path) => call('POST', `${path}/tools/${service.id}/renew`),
    { then: ['tools'] },
  );
  const give = useDo<string>(
    (path, team) =>
      call(
        service.teams.includes(team) ? 'DELETE' : 'PUT',
        `${path}/tools/${service.id}/on/team:${team}`,
      ),
    { then: ['tools'] },
  );
  const chosen = service.agents;
  const pick = (id: string) =>
    change.mutate({
      agents: chosen!.includes(id) ? chosen!.filter((a) => a !== id) : [...chosen!, id],
    });
  const groups = [
    ['reads', service.tools.filter((x) => x.reads)],
    ['writes', service.tools.filter((x) => !x.reads)],
  ] as const;
  return (
    <Dialog title={service.name} onClose={onClose} wide>
      {fresh && (
        <p className="ok" role="status">
          {t('service_ready', { name: service.name })}
        </p>
      )}
      <div className="svf">
        <span>{t('service_for')}</span>
        <Seg
          name={t('service_for')}
          value={service.shared ? 'all' : 'me'}
          onChange={(v) => change.mutate({ shared: v === 'all' })}
          options={[
            ['me', t('for_me')],
            ['all', t('for_all')],
          ]}
        />
      </div>
      <p className="tx">{t(service.shared ? 'for_all_tip' : 'for_me_tip')}</p>
      <div className="svf">
        <span>{t('service_agents')}</span>
        <Seg
          name={t('service_agents')}
          value={chosen ? 'some' : 'all'}
          onChange={(v) => change.mutate({ agents: v === 'all' ? null : [] })}
          options={[
            ['all', t('all_agents')],
            ['some', t('some_agents')],
          ]}
        />
      </div>
      {chosen && (
        <div className="sva" role="group" aria-label={t('some_agents')}>
          {agents.map((a) => (
            <button
              key={a.id}
              type="button"
              className="svc"
              aria-pressed={chosen.includes(a.id)}
              onClick={() => pick(a.id)}
            >
              <Face who={a} size={20} />
              {a.name}
            </button>
          ))}
          {teams.map((x) => (
            <button
              key={x.id}
              type="button"
              className="svc"
              aria-pressed={service.teams.includes(x.id)}
              onClick={() => give.mutate(x.id)}
            >
              <Icon name="users" />
              {t('team_named', { name: x.definition.name })}
            </button>
          ))}
        </div>
      )}
      {groups.map(
        ([kind, tools]) =>
          !!tools.length && (
            <section key={kind}>
              <h3>{t(`tool_${kind}`)}</h3>
              <p className="tx">{t(`tool_${kind}_tip`)}</p>
              <ul className="svt">
                {tools.map((x) => (
                  <li key={x.name}>
                    <span title={x.description}>{x.title}</span>
                    <Seg
                      small
                      name={x.title}
                      value={x.right}
                      onChange={(right) => change.mutate({ rights: { [x.name]: right } })}
                      options={[
                        ['alone', t('right_alone')],
                        ['ask', t('right_ask')],
                        ['never', t('right_never')],
                      ]}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ),
      )}
      {!service.tools.length && <p>{t('no_tool')}</p>}
      {!!uses.length && (
        <section>
          <h3>{t('last_uses')}</h3>
          <ul className="svt">
            {uses.map((u) => (
              <li key={u.id}>
                <span>
                  {who(u.agent)?.name ?? t('someone_gone')} ·{' '}
                  {service.tools.find((x) => x.name === u.tool)?.title ?? u.tool}
                </span>
                <span className={u.outcome === 'done' ? 'tx' : 'warn'}>
                  {t(`use_${u.outcome}`)}, {when(u.at)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="row">
        <Button
          busy={renew.isPending}
          onClick={() =>
            renew.mutate(undefined, {
              onSuccess: ({ go }) => void (go && location.assign(go)),
            })
          }
        >
          {t('read_tools_again')}
        </Button>
        <Button kind="gh" onClick={onRemove}>
          {t('remove_service')}
        </Button>
      </div>
    </Dialog>
  );
}
