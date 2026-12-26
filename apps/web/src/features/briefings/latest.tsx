import { Markdown } from '@kete/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import type { ComponentProps } from 'react';
import { type BriefingJ, call, useBriefings, useCompany, useDo } from '../../shared/api.ts';
import { fullDate, t, when } from '../../i18n/index.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { PieceShown } from '../requests/index.ts';
import { Judge } from './judge.tsx';
import { AskBriefing, state } from './set.tsx';

/** What the agents brought last, whole; a line when they had nothing to say. */
export function LatestBriefings({ invite }: { invite: boolean }) {
  const { mayWork } = useCompany();
  const { agents } = useTeam();
  const { data } = useBriefings();
  if (!data || !agents.length) return null;
  if (!data.length) return mayWork && invite ? <AskBriefing /> : null;
  return data.map((b) => <Latest key={b.id} briefing={b} />);
}

function Latest({ briefing: b }: { briefing: BriefingJ }) {
  const { id: company } = useCompany();
  const { who } = useTeam();
  const go = useNavigate();
  const agent = who(b.agent);
  const talk = {
    to: '/c/$company/agents/$agent',
    params: { company, agent: b.agent },
    search: { talk: b.talk },
  } as const;
  const say = useDo<string>((path, text) => call('POST', `${path}/cases/${b.talk}/say`, { text }), {
    then: ['case', 'cases'],
  });
  // What follows is said in the conversation: one goes there with it.
  const ask = {
    done: () => false,
    send: async (text: string) => {
      await say.mutateAsync(text);
      await go(talk);
    },
  };
  const alert = b.last.filter((m) => m.alert);
  // Of a time when it had nothing to say, a line is enough.
  const told = b.spoke ? b.last.filter((m) => !m.alert) : [];
  const at = (told.at(-1) ?? alert.at(-1))?.at;
  return (
    <section className="brf" aria-label={t('briefing_of', { name: agent?.name ?? '' })}>
      <header>
        <Face who={agent} size={26} awake={b.looking === 'running'} />
        <h2>{t(alert.length && !told.length ? 'briefing_alert' : 'briefing')}</h2>
        {at ? (
          <time dateTime={at} title={fullDate(at)}>
            {when(at)}
          </time>
        ) : (
          <span className="tx">{state(b)}</span>
        )}
        <Link className="lnk" {...talk}>
          {t('open')}
        </Link>
      </header>
      {alert.length > 0 && told.length > 0 && <h3>{t('briefing_alert')}</h3>}
      <Told talk={b.talk} said={alert} ask={ask} />
      {alert.length > 0 && told.length > 0 && <hr />}
      <Told talk={b.talk} said={told} ask={ask} />
    </section>
  );
}

function Told({
  talk,
  said,
  ask,
}: {
  talk: string;
  said: BriefingJ['last'];
  ask: ComponentProps<typeof PieceShown>['ask'];
}) {
  const end = said.at(-1);
  if (!end) return null;
  return (
    <>
      {said.map((m) => (
        <div key={m.id}>
          {m.piece && <PieceShown piece={m.piece} ask={ask} />}
          {m.text && <Markdown text={m.text} />}
        </div>
      ))}
      <Judge talk={talk} message={end.id} useful={end.useful} />
    </>
  );
}
