// A model of company, read whole before anything exists: the answers on one side, what they give on the other.
import {
  Button,
  FormError,
  Icon,
  type IconName,
  isIcon,
  Loading,
  longDay,
  Markdown,
  number,
  PageHead,
  Problem,
  Seg,
  tell,
} from '@kete/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { call, useCompany, useDo } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { NotYours } from '../setup/index.ts';
import type { LookJ, Said } from './data.ts';

type Kind = 'app' | 'agent' | 'team' | 'goal';
const TOUCHED = [
  'menu',
  'apps',
  'work',
  'models',
  'records',
  'views',
  'boards',
  'rights',
  'goals',
  'history',
  'start',
];

const dayIn = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

export function OneModel() {
  const { mayManage } = useCompany();
  const { model } = useParams({ strict: false }) as { model: string };
  return mayManage ? <Read key={model} of={model} /> : <NotYours title={t('company_models')} />;
}

function Read({ of }: { of: string }) {
  const { id, path, name: company } = useCompany();
  const go = useNavigate();
  const [said, say] = useState<Said>({ answers: {}, without: [], names: {} });
  const [sample, setSample] = useState(true);
  const look = useQuery({
    queryKey: [id, 'company-models', of, said],
    queryFn: () => call<LookJ>('POST', `${path}/company-models/${of}/look`, said),
    placeholderData: keepPreviousData,
    retry: false,
  });
  const install = useDo<void>(
    (path) => call('POST', `${path}/company-models/${of}`, { ...said, sample }),
    { then: TOUCHED, quiet: true },
  );
  const back = (
    <Link
      className="ib"
      to="/c/$company/models"
      params={{ company: id }}
      aria-label={t('company_models')}
    >
      <Icon name="left" />
    </Link>
  );
  if (!look.data)
    return look.error ? (
      <Problem error={look.error} retry={() => void look.refetch()} />
    ) : (
      <Loading />
    );
  const m = look.data;
  const alone = !m.teams.length;

  const toggle = (what: string, on: boolean) =>
    say((s) => ({
      ...s,
      without: on ? s.without.filter((x) => x !== what) : [...s.without, what],
    }));
  const line = (
    kind: Kind,
    x: { key: string; name: string; kept: boolean; on: boolean; full?: boolean },
    icon: IconName,
    more: ReactNode,
  ) => (
    <Line
      key={`${kind}:${x.key}`}
      // Told at once, without waiting for what it changes elsewhere.
      of={{ ...x, on: !x.full && !said.without.includes(`${kind}:${x.key}`) }}
      icon={icon}
      named={kind !== 'goal'}
      onName={(name) => say((s) => ({ ...s, names: { ...s.names, [`${kind}:${x.key}`]: name } }))}
      onToggle={(on) => toggle(`${kind}:${x.key}`, on)}
    >
      {more}
    </Line>
  );
  const kept = [
    ...m.apps.filter((a) => a.kept).map((a) => t('kept_app', { name: a.name })),
    ...m.agents.filter((a) => a.kept).map((a) => t('kept_agent', { name: a.name })),
    ...m.teams.filter((a) => a.kept).map((a) => t('kept_team', { name: a.name })),
    ...m.goals.filter((a) => a.kept).map((a) => t('kept_goal', { name: a.text })),
  ];
  const whose = (who: string | null) => who ?? t('you');
  return (
    <>
      <PageHead title={m.name} back={back}>
        <Button
          kind="pri"
          busy={install.isPending}
          disabled={!m.brings}
          onClick={() =>
            install.mutate(undefined, {
              onSuccess: () => {
                tell(
                  t(kept.length ? 'model_installed_kept' : 'model_installed', { name: company }),
                );
                void go({ to: '/c/$company/today', params: { company: id } });
              },
            })
          }
        >
          {t('install_model')}
        </Button>
      </PageHead>
      <div className="sc">
        <div className="mdw">
          <section className="mdq" aria-label={t('your_answers')}>
            <p className="tx">{t('your_answers_tip')}</p>
            {m.questions.map((q) => (
              <fieldset key={q.key}>
                <legend>{q.ask}</legend>
                <Seg
                  name={q.ask}
                  value={q.said}
                  onChange={(to) => say((s) => ({ ...s, answers: { ...s.answers, [q.key]: to } }))}
                  options={q.options.map((o) => [o.key, o.label])}
                />
              </fieldset>
            ))}
          </section>
          <div className="mdp" aria-live="polite" aria-busy={look.isPlaceholderData}>
            <FormError error={install.error ?? look.error} />
            {!m.brings && <p className="note">{t('all_here_already')}</p>}
            {kept.length > 0 && (
              <div className="todo1">
                <Icon name="lock" />
                <span>
                  <b>{t('what_is_here_stays')}</b>
                  <i>
                    {kept.join('. ')}. {t('nothing_erased')}
                  </i>
                </span>
              </div>
            )}
            <section>
              <h2>{t('way_of_a_request')}</h2>
              <ol className="way1">
                {m.path.map((p, i) => (
                  <li key={p.what}>
                    {i > 0 && <Icon name="arrow" size={18} />}
                    <span>
                      <b>{p.what}</b>
                      <i>{whose(p.who)}</i>
                    </span>
                  </li>
                ))}
              </ol>
            </section>
            <Box title={t('nav_apps')} n={m.apps.length}>
              {m.apps.map((a) =>
                line(
                  'app',
                  a,
                  isIcon(a.icon) ? a.icon : 'box',
                  <>
                    <i>{a.about}</i>
                    <i>{a.pages.join(', ')}</i>
                    {a.uses.length > 0 && (
                      <i>{t('leans_on_yours', { names: a.uses.join(', ') })}</i>
                    )}
                  </>,
                ),
              )}
            </Box>
            <Box
              title={t(alone ? 'your_help' : 'agents')}
              n={m.agents.length}
              tip={t(alone ? 'your_help_tip' : 'agents_prepare_tip')}
            >
              {m.agents.map((a) =>
                line(
                  'agent',
                  a,
                  'spark',
                  <>
                    <i>{a.role}</i>
                    <Limits level={a.level} send={a.send} />
                    <Knows of={a.skills} />
                  </>,
                ),
              )}
            </Box>
            {alone ? (
              <p className="tx">{t('no_team_alone')}</p>
            ) : (
              <Box title={t('nav_teams')} n={m.teams.length}>
                {m.teams.map((g) =>
                  line(
                    'team',
                    g,
                    'users',
                    <>
                      <i>{g.purpose}</i>
                      <i>
                        {g.roles
                          .map((r) => `${r.name}${t('colon')}${r.who ?? t('you_for_now')}`)
                          .join(', ')}
                      </i>
                    </>,
                  ),
                )}
              </Box>
            )}
            <Box title={t('nav_goals')} n={m.goals.length}>
              {m.goals.map((g) =>
                line(
                  'goal',
                  { ...g, name: g.text },
                  'flag',
                  <i>
                    {g.full
                      ? t('goals_full_here')
                      : `${number(g.target)} ${g.unit}, ${t('before_day', { day: longDay(dayIn(g.days)) })}`}
                  </i>,
                ),
              )}
            </Box>
            <div className="ex1">
              <label className="yes">
                <input
                  type="checkbox"
                  checked={sample}
                  onChange={(e) => setSample(e.target.checked)}
                />{' '}
                {t('fill_example')}
              </label>
              <p className="tx">{t('nothing_before_install')}</p>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

const Box = ({
  title,
  n,
  tip,
  children,
}: {
  title: string;
  n: number;
  tip?: string;
  children: ReactNode;
}) =>
  n > 0 && (
    <section>
      <h2>
        {title} <span className="num">{n}</span>
      </h2>
      {tip && <p className="tx">{tip}</p>}
      <ul className="mds">{children}</ul>
    </section>
  );

function Line({
  of: { name, kept, on, full },
  icon,
  named,
  onName,
  onToggle,
  children,
}: {
  of: { name: string; kept: boolean; on: boolean; full?: boolean };
  icon: IconName;
  named: boolean;
  onName(name: string): void;
  onToggle(on: boolean): void;
  children: ReactNode;
}) {
  return (
    <li className={on || kept ? '' : 'offr'}>
      <span className="mi">
        <Icon name={icon} size={18} />
      </span>
      <div className="pg-n">
        {kept || !named ? (
          <b>{name}</b>
        ) : (
          <input
            className="inp"
            aria-label={t('name_of', { name })}
            maxLength={60}
            defaultValue={name}
            onBlur={(e) => {
              const next = e.target.value.trim();
              if (!next) e.target.value = name;
              else if (next !== name) onName(next);
            }}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
        )}
        {kept ? <i>{t('kept_as_is')}</i> : children}
      </div>
      {kept ? (
        <span className="okl">
          <Icon name="check" size={14} /> {t('kept')}
        </span>
      ) : (
        <input
          type="checkbox"
          aria-label={t('install_this', { name })}
          checked={on}
          disabled={full}
          onChange={(e) => onToggle(e.target.checked)}
        />
      )}
    </li>
  );
}

/** What it would follow, read whole before it is there. */
const Knows = ({ of }: { of: LookJ['agents'][number]['skills'] }) =>
  of.map((s) => (
    <details key={s.name} className="knows">
      <summary>
        {t('knows_how', { name: s.name })}
        {s.kept && ` ${t('knows_kept')}`}
      </summary>
      {!s.kept && (
        <>
          <p className="tx">{s.about}</p>
          <Markdown text={s.text} />
        </>
      )}
    </details>
  ));

/** What the server keeps it to: its access to the records, and its right to write to people. */
const Limits = ({ level, send }: Pick<LookJ['agents'][number], 'level' | 'send'>) => (
  <ul className="lims">
    <li>
      <Icon name={level === 'read' ? 'eye' : 'check'} size={13} />
      {t(`limit_${level}`)}
    </li>
    <li>
      <Icon name={send === 'never' ? 'lock' : 'clock'} size={13} />
      {t(`limit_send_${send}`)}
    </li>
    <li>
      <Icon name="lock" size={13} />
      {t('limit_never_deletes')}
    </li>
  </ul>
);
