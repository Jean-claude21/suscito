// Going back on what an agent did: what will be undone, what stays and why, what left.
import { Button, clock, dayName, Icon, Loading, PageHead, Problem, Seg, tell } from '@kete/ui';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { type ReactNode, useMemo, useState } from 'react';
import { call, type ChangeJ, useCompany, useDo, useModels } from '../../shared/api.ts';
import { fullDate, t } from '../../i18n/index.ts';
import { useTeam } from '../../shared/team.tsx';
import { endsOf, type GoneBackJ, type Period, PERIODS, useBackShown } from './data.ts';
import { Was, WhatChanged, WhatLeft, whyKept } from './lines.tsx';

type Item = GoneBackJ['items'][number];
const PERIOD = {
  morning: 'period_morning',
  today: 'day_today',
  yesterday: 'period_yesterday',
  week: 'period_week',
} as const;

const Time = ({ at }: { at: string }) => (
  <time dateTime={at} title={fullDate(at)}>
    {dayName(at) === t('day_today') ? clock(at) : `${dayName(at)}, ${clock(at)}`}
  </time>
);

export function GoBack() {
  const { id: company, mayManage } = useCompany();
  const { agent, period = 'today' } = useSearch({ strict: false }) as {
    agent?: string;
    period?: Period;
  };
  const { agents, loaded } = useTeam();
  const go = useNavigate();
  const chosen = agents.find((a) => a.id === agent) ?? agents[0];
  const set = (search: { agent?: string; period?: Period }) =>
    void go({
      to: '/c/$company/history/back',
      params: { company },
      search: { ...(chosen && { agent: chosen.id }), period, ...search },
      replace: true,
    });
  return (
    <>
      <PageHead
        title={t('back_on_agent_title')}
        back={
          <Link
            className="ib"
            to="/c/$company/history"
            params={{ company }}
            aria-label={t('nav_history')}
          >
            <Icon name="left" />
          </Link>
        }
      />
      <div className="sc">
        <div className="col w udo">
          {!mayManage ? (
            <p className="empty">{t('error_not_allowed')}</p>
          ) : !loaded ? (
            <Loading />
          ) : !chosen ? (
            <p className="tx">{t('no_agent_yet')}</p>
          ) : (
            <>
              <div className="row">
                <select
                  className="inp"
                  aria-label={t('agent')}
                  value={chosen.id}
                  onChange={(e) => set({ agent: e.target.value })}
                >
                  {agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                <Seg
                  name={t('period')}
                  value={period}
                  onChange={(next) => set({ period: next })}
                  options={PERIODS.map((p) => [p, t(PERIOD[p])])}
                />
              </div>
              <Lists
                key={`${chosen.id}:${period}`}
                agent={chosen.id}
                name={chosen.name}
                period={period}
              />
            </>
          )}
        </div>
      </div>
    </>
  );
}

function Lists({ agent, name, period }: { agent: string; name: string; period: Period }) {
  const { id: company } = useCompany();
  const { nameOf } = useTeam();
  const { data: models } = useModels();
  const go = useNavigate();
  // The ends stay those of the moment it was opened: what is shown is what is done.
  const ends = useMemo(() => endsOf(period), [period]);
  const [off, setOff] = useState<string[]>([]);
  const [ask, setAsk] = useState(true);
  const asked = { agent, ...ends, off };
  const shown = useBackShown(asked);
  const undo = useDo<{ seen: string; ask: boolean }, GoneBackJ>(
    (path, more) => call('POST', `${path}/history/back`, { ...asked, ...more }),
    { then: ['history', 'records', 'record', 'changes', 'work'] },
  );
  if (shown.error) return <Problem error={shown.error} retry={() => void shown.refetch()} />;
  if (!shown.data) return <Loading />;
  const { items, off: left, sent, sign, asks, more } = shown.data;
  const at = (c: ChangeJ) => c.at;
  const kept = items.filter((i) => i.how === 'kept');
  const will: (Pick<Item, 'change'> & Partial<Item>)[] = [
    ...items.filter((i) => i.how !== 'kept'),
    ...left.map((change) => ({ change })),
  ].sort((a, b) => (at(a.change) < at(b.change) ? 1 : -1));
  const n = items.length - kept.length;
  const since = (i: Partial<Item>) => i.since && nameOf(i.since);
  const was = (change: ChangeJ, back?: Item['back']) => {
    const [only] = change.effects;
    if (change.effects.length !== 1 || only?.on !== 'record') return null;
    const model = models?.find((m) => m.id === only.model);
    return <Was back effect={only} model={model} only={back?.[only.id]} />;
  };
  const toggle = (id: string) =>
    setOff((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));
  const Row = ({ face, at, children }: { face: ReactNode; at: string; children: ReactNode }) => (
    <li>
      {face}
      <div className="what">{children}</div>
      <Time at={at} />
    </li>
  );
  return (
    <div className={shown.isPlaceholderData ? 'wait' : ''} aria-busy={shown.isPlaceholderData}>
      <section>
        <h2>
          {t('will_undo')} <span className="num">{n}</span>
        </h2>
        {more && <p className="tx">{t('back_more')}</p>}
        {will.length ? (
          <ul>
            {will.map(({ change, ...i }) => (
              <li key={change.id}>
                <input
                  type="checkbox"
                  id={`off-${change.id}`}
                  checked={!off.includes(change.id)}
                  onChange={() => toggle(change.id)}
                />
                <div className="what">
                  <label htmlFor={`off-${change.id}`} className="cap">
                    <WhatChanged change={change} then />
                  </label>
                  {was(change, i.back)}
                  {change.effects.some((e) => !e.before) && (
                    <span className="was">{t('back_removes', { n: change.effects.length })}</span>
                  )}
                  {i.how === 'part' && (
                    <span className="was">
                      {t('back_part', { name: since(i) ?? t('someone_gone') })}
                    </span>
                  )}
                </div>
                <Time at={change.at} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="tx">{t('nothing_to_undo')}</p>
        )}
      </section>
      {kept.length > 0 && (
        <section>
          <h2>
            {t('is_kept')} <span className="num">{kept.length}</span>
          </h2>
          <ul>
            {kept.map((i) => (
              <Row key={i.change.id} face={<Icon name="lock" />} at={i.change.at}>
                <span className="cap">
                  <WhatChanged change={i.change} then />
                </span>
                <span className="was">{whyKept(i.why, since(i))}</span>
              </Row>
            ))}
          </ul>
        </section>
      )}
      {sent.length > 0 && (
        <section>
          <h2>
            {t('cannot_undo')} <span className="num">{sent.length}</span>
          </h2>
          <ul>
            {sent.map(
              (l) =>
                l.kind === 'sent' && (
                  <Row key={l.mark.id} face={<Icon name="send" />} at={l.sent.at}>
                    <span className="cap">
                      <WhatLeft sent={l.sent} />
                    </span>
                    <span className="was">{t('left_outside')}</span>
                  </Row>
                ),
            )}
          </ul>
        </section>
      )}
      {n > 0 && (
        <footer>
          {asks ? (
            <p className="tx">{t('asks_already', { name })}</p>
          ) : (
            <label className="yes">
              <input type="checkbox" checked={ask} onChange={(e) => setAsk(e.target.checked)} />
              <span>{t('ask_from_now', { name })}</span>
            </label>
          )}
          <div className="row">
            <Button
              kind="pri"
              icon="undo"
              busy={undo.isPending}
              disabled={shown.isFetching}
              onClick={() =>
                undo.mutate(
                  { seen: sign, ask: ask && !asks },
                  {
                    onSuccess: () => {
                      tell(t('back_done', { n }));
                      void go({ to: '/c/$company/history', params: { company } });
                    },
                  },
                )
              }
            >
              {t('undo_n', { n })}
            </Button>
            <span className="tx">{t('back_keeps_all')}</span>
          </div>
        </footer>
      )}
    </div>
  );
}
