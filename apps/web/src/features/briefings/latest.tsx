import { Markdown } from '@kete/ui';
import { Link, useNavigate } from '@tanstack/react-router';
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
  const end = b.last.at(-1);
  const fresh = b.spoke && end;
  return (
    <section className="brf" aria-label={t('briefing_of', { name: agent?.name ?? '' })}>
      <header>
        <Face who={agent} size={26} awake={b.looking === 'running'} />
        <h2>{t('briefing')}</h2>
        {fresh ? (
          <time dateTime={end.at} title={fullDate(end.at)}>
            {when(end.at)}
          </time>
        ) : (
          <span className="tx">{state(b)}</span>
        )}
        <Link className="lnk" {...talk}>
          {t('open')}
        </Link>
      </header>
      {fresh && (
        <>
          {b.last.map((m) => (
            <div key={m.id}>
              {m.piece && (
                <PieceShown
                  piece={m.piece}
                  // What follows is said in the conversation: one goes there with it.
                  ask={{
                    done: () => false,
                    send: async (text) => {
                      await say.mutateAsync(text);
                      await go(talk);
                    },
                  }}
                />
              )}
              {m.text && <Markdown text={m.text} />}
            </div>
          ))}
          <Judge talk={b.talk} message={end.id} useful={end.useful} />
        </>
      )}
    </section>
  );
}
