// What waits for a person in an application: worked out from what is asked of them, never written.
import { Icon } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { type AskJ, useCompany, useRequests } from '../../shared/api.ts';
import type { OpenApp } from '../../shared/apps.ts';
import { t } from '../../i18n/index.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { requestTitle } from '../requests/index.ts';

type Work = { id: string; definition: { name: string } }[];

/** Asked by the work of the application, about its records, or by the agent who keeps it. */
export function concerns(ask: AskJ, app: OpenApp, work: Work): boolean {
  const { effects = [] } = ask.body as { effects?: { on: string; model?: string }[] };
  return (
    work.some((a) => app.attributions.includes(a.id) && a.definition.name === ask.attribution) ||
    effects.some((e) => e.on === 'record' && !!e.model && app.models.includes(e.model)) ||
    (!!app.holder && ask.agent === app.holder)
  );
}

export function useWaits() {
  const { me } = useCompany();
  const { data: requests = [] } = useRequests();
  const { work } = useTeam();
  const mine = requests.filter((r) => r.person === me.id && r.state === 'open');
  return (app: OpenApp) => mine.filter((r) => concerns(r, app, work?.attributions ?? []));
}

const from = (ask: AskJ, name: string | undefined) =>
  [name, ask.attribution ?? ask.caseTitle].filter(Boolean).join(' · ');

/** The first thing that waits, and how many others. */
export function FirstWait({ asks }: { asks: AskJ[] }) {
  const { id: company } = useCompany();
  const { who } = useTeam();
  const [first] = asks;
  if (!first) return <span className="sha-w none">{t('nothing_waits_here')}</span>;
  const by = who(first.agent ?? first.person);
  return (
    <Link
      className="sha-w"
      to="/c/$company/requests/$request"
      params={{ company, request: first.id }}
    >
      <Face who={by} size={26} />
      <span>
        <b>{requestTitle(first)}</b>
        <i>
          {asks.length > 1 ? t('and_others_to_do', { n: asks.length - 1 }) : from(first, by?.name)}
        </i>
      </span>
    </Link>
  );
}

/** All of it, at the top of the first page. */
export function Waiting({ app }: { app: OpenApp }) {
  const { id: company } = useCompany();
  const { who } = useTeam();
  const asks = useWaits()(app);
  if (!asks.length)
    return (
      <p className="calm1">
        <Icon name="check" size={15} />
        {t('nothing_waits_here')}
      </p>
    );
  return (
    <section className="wait1">
      <h2>{t('waits_for_you')}</h2>
      <ul>
        {asks.map((ask) => {
          const by = who(ask.agent ?? ask.person);
          return (
            <li key={ask.id}>
              <Face who={by} size={30} />
              <span>
                <b>{requestTitle(ask)}</b>
                <i>{from(ask, by?.name)}</i>
              </span>
              <Link
                className="btn"
                to="/c/$company/requests/$request"
                params={{ company, request: ask.id }}
              >
                {t('open')}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
