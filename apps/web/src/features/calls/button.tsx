import { takeFloor } from '@kete/chat';
import { Icon, IconButton, lasted } from '@kete/ui';
import { useNavigate } from '@tanstack/react-router';
import { call as ask, type CaseJ, type RunJ, useCompany } from '../../shared/api.ts';
import { clock, has, t } from '../../i18n/index.ts';
import { start, useCall } from './line.ts';

/** Calls the agent of a conversation, or opens one by calling. */
export function CallButton({
  agent,
  name,
  talk,
}: {
  agent: string;
  name: string;
  talk: string | undefined;
}) {
  const { id: company, path, mayWork, me } = useCompany();
  const go = useNavigate();
  const on = useCall();
  // The bar of the call has all it takes.
  if (!me.voice || !mayWork || on?.agent === agent) return null;
  const begin = () => {
    takeFloor(() => {});
    return start({ company, path, agent }, async () => {
      if (talk) return talk;
      const { id } = await ask<CaseJ>('POST', `${path}/talks`, {
        with: [{ kind: 'agent', id: agent }],
        call: true,
      });
      await go({
        to: '/c/$company/agents/$agent',
        params: { company, agent },
        search: (now: object) => ({ ...now, talk: id }),
        replace: true,
      });
      return id;
    });
  };
  return (
    <IconButton
      icon="phone"
      name={t('call_agent', { name })}
      disabled={!!on}
      onClick={() => void begin()}
    />
  );
}

/** A call, at the moment it ended: how long it lasted, and what cut it. */
export function Called({ run }: { run: RunJ }) {
  const lasts =
    run.ended && run.started ? (Date.parse(run.ended) - Date.parse(run.started)) / 1000 : 0;
  const key = `problem_${run.problem}`;
  const why = run.problem && has(key) ? t(key) : '';
  // Cut at once, there was no call to speak of: only why.
  const text = !run.ended
    ? t('call_on')
    : why && lasts < 1
      ? why
      : [t('call_over', { time: lasted(lasts) }), why].filter(Boolean).join(' · ');
  const { summary } = run;
  return (
    <div className="cld">
      <p>
        <Icon name="phone" size={14} />
        <span>{text}</span>
        <time>{clock(run.ended ?? run.created)}</time>
      </p>
      {summary && (
        <section aria-label={t('call_summary')}>
          {summary.said.map((line) => (
            <p key={line}>{line}</p>
          ))}
          {summary.next.length > 0 && (
            <>
              <h3>{t('call_next')}</h3>
              <ul>
                {summary.next.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </div>
  );
}
