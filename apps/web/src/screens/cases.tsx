import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { type FormEvent, useState } from 'react';
import {
  call,
  type CaseJ,
  type RunJ,
  type Story,
  useCases,
  useCompany,
  useDo,
  useStory,
} from '../api.ts';
import { nodesOf } from '../diagram/canvas.tsx';
import { trail } from '../diagram/layout.ts';
import { fullDate, has, t, when } from '../i18n/index.ts';
import { RequestCard } from '../request.tsx';
import { actionName, Face, useTeam } from '../team.tsx';
import { Icon } from '../ui/icons.tsx';
import { Button, Dialog, Empty, Field, FormError, Loading, PageHead, Problem } from '../ui/kit.tsx';
import { ValueList } from '../ui/values.tsx';

type State = 'wait' | 'now' | 'done' | 'shut';
const stateOf = (c: CaseJ): State =>
  c.state === 'closed' ? 'shut' : c.waiting ? 'wait' : c.working ? 'now' : 'done';

export function Cases() {
  const { mayWork } = useCompany();
  const cases = useCases('case');
  const [writing, write] = useState(false);
  const list = cases.data?.pages.flat() ?? [];
  const groups: [State[], string][] = [
    [['wait'], t('waiting_someone')],
    [['now'], t('moving')],
    [['done', 'shut'], t('at_rest')],
  ];
  return (
    <>
      <PageHead title={t('nav_cases')}>
        {mayWork && (
          <Button kind="pri" icon="plus" onClick={() => write(true)}>
            {t('case')}
          </Button>
        )}
      </PageHead>
      <div className="sc">
        <div className="col w">
          {cases.error && <Problem error={cases.error} retry={() => void cases.refetch()} />}
          {cases.isPending && <Loading />}
          {cases.data && !list.length && (
            <Empty>
              <p>{t('no_case')}</p>
              {mayWork && (
                <Button kind="pri" onClick={() => write(true)}>
                  {t('paste_message')}
                </Button>
              )}
            </Empty>
          )}
          {groups.map(([states, title]) => {
            const rows = list.filter((c) => states.includes(stateOf(c)));
            return (
              rows.length > 0 && (
                <section key={title}>
                  <h2>{title}</h2>
                  <div className="rl">
                    {rows.map((c) => (
                      <CaseRow key={c.id} item={c} />
                    ))}
                  </div>
                </section>
              )
            );
          })}
          {cases.hasNextPage && (
            <Button busy={cases.isFetchingNextPage} onClick={() => void cases.fetchNextPage()}>
              {t('older')}
            </Button>
          )}
        </div>
      </div>
      {writing && <NewMessage onClose={() => write(false)} />}
    </>
  );
}

function CaseRow({ item }: { item: CaseJ }) {
  const { id: company } = useCompany();
  const state = stateOf(item);
  return (
    <Link className="tl cr" to="/c/$company/cases/$case" params={{ company, case: item.id }}>
      <span className="xt">
        <Icon name="folder" size={14} />
      </span>
      <span>
        <b>{item.title}</b>
        <i>{t('moved_at', { at: when(item.moved) })}</i>
      </span>
      <em className={`s-${state}`}>
        {state === 'wait' ? t('n_waiting', { n: item.waiting }) : t(`state_${state}`)}
      </em>
    </Link>
  );
}

/** A message pasted by hand enters by the same way as one from outside. */
export function NewMessage({ onClose, into }: { onClose(): void; into?: string }) {
  const { id: company } = useCompany();
  const go = useNavigate();
  const add = useDo<Record<string, string>, { case: string }>(
    (path, m) => call('POST', `${path}/messages`, m),
    { then: ['cases', 'case', 'requests', 'recent'], quiet: true },
  );
  const send = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    add.mutate(into ? { ...form, case: into } : form, {
      onSuccess: (made) => {
        onClose();
        void go({ to: '/c/$company/cases/$case', params: { company, case: made.case } });
      },
    });
  };
  return (
    <Dialog title={t('new_message')} onClose={onClose}>
      <form className="ed" onSubmit={send}>
        <p className="tx">{t('new_message_tip')}</p>
        <Field label={t('message_from')}>
          <input
            className="inp"
            name="from"
            required
            maxLength={300}
            autoFocus
            placeholder="claire@exemple.org"
          />
        </Field>
        <Field label={t('field_subject')}>
          <input className="inp" name="subject" maxLength={500} />
        </Field>
        <Field label={t('message_text')}>
          <textarea className="inp" name="text" rows={7} required maxLength={20_000} />
        </Field>
        <FormError error={add.error} />
        <div className="row">
          <Button type="submit" kind="pri" busy={add.isPending}>
            {t('let_it_in')}
          </Button>
          <Button kind="gh" onClick={onClose}>
            {t('cancel')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function Case() {
  const { case: id } = useParams({ strict: false }) as { case: string };
  const { id: company, mayWork, mayManage } = useCompany();
  const team = useTeam();
  const { data: story, error, refetch } = useStory(id);
  const [writing, write] = useState(false);
  const set = useDo<{ state: string }>(
    (path, patch) => call('POST', `${path}/cases/${id}`, patch),
    { then: ['case', 'cases'] },
  );
  const replan = useDo<void>((path) => call('POST', `${path}/cases/${id}/replan`), {
    then: ['case'],
  });
  const back = (
    <Link
      className="ib"
      to="/c/$company/cases"
      params={{ company }}
      aria-label={t('all_cases')}
      title={t('all_cases')}
    >
      <Icon name="left" />
    </Link>
  );
  if (error)
    return (
      <>
        <PageHead title={t('case')} back={back} />
        <Problem error={error} retry={() => void refetch()} />
      </>
    );
  if (!story || !team.loaded) return <Loading />;
  const asks = story.requests.filter((r) => r.state === 'open');
  const closed = story.case.state === 'closed';
  return (
    <>
      <PageHead title={story.case.title} back={back}>
        {mayWork && (
          <>
            <Button icon="mail" onClick={() => write(true)}>
              {t('add_message')}
            </Button>
            <Button
              kind="gh"
              busy={set.isPending}
              onClick={() => set.mutate({ state: closed ? 'open' : 'closed' })}
            >
              {t(closed ? 'reopen' : 'close_case')}
            </Button>
          </>
        )}
      </PageHead>
      <div className="sc">
        <div className="cv2">
          <div>
            {asks.length > 0 && (
              <div className="dl">
                {asks.map((r) => (
                  <RequestCard key={r.id} ask={r} open inCase />
                ))}
              </div>
            )}
            <Steps story={story} />
          </div>
          <aside>
            <dl>
              <dt>{t('state')}</dt>
              <dd>
                {t(
                  closed
                    ? 'state_shut'
                    : asks.length
                      ? 'state_wait'
                      : story.runs.some((r) => ['ready', 'running'].includes(r.state))
                        ? 'state_now'
                        : 'state_done',
                )}
              </dd>
              <dt>{t('opened')}</dt>
              <dd>{fullDate(story.case.created)}</dd>
              {asks[0] && (
                <>
                  <dt>{t('in_hands_of')}</dt>
                  <dd>{team.who(asks[0].person)?.name ?? t('someone_gone')}</dd>
                </>
              )}
            </dl>
            {!story.ownPlan && mayManage && !closed && (
              <div className="note">
                <p>{t('old_plan')}</p>
                <Button busy={replan.isPending} onClick={() => replan.mutate()}>
                  {t('replan')}
                </Button>
              </div>
            )}
          </aside>
        </div>
      </div>
      {writing && <NewMessage into={id} onClose={() => write(false)} />}
    </>
  );
}

type Step = { at: string } & (
  { kind: 'fact'; fact: Story['facts'][number] } | { kind: 'run'; run: RunJ }
);

/** What entered, who was woken by it, what they did and gave. In order, nothing hidden. */
function Steps({ story }: { story: Story }) {
  const team = useTeam();
  const steps: Step[] = [
    // A fact given by a run is shown with it.
    ...story.facts.filter((f) => !f.run).map((fact): Step => ({ kind: 'fact', at: fact.at, fact })),
    ...story.runs.map((run): Step => ({ kind: 'run', at: run.created, run })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  const met = new Set(story.runs.map((r) => r.attribution));
  const list = team.work!.attributions.filter((a) => a.enabled);
  const next =
    story.case.state === 'open' && story.ownPlan
      ? trail(nodesOf(list), 'message').filter((s) => !met.has(s.id))
      : [];
  if (!steps.length) return <p className="tx">{t('nothing_yet')}</p>;
  return (
    <ol className="kl">
      {steps.map((s) =>
        s.kind === 'fact' ? (
          <FactStep key={s.fact.id} fact={s.fact} />
        ) : (
          <RunStep key={s.run.id} run={s.run} story={story} />
        ),
      )}
      {next.map(({ id }) => {
        const a = list.find((x) => x.id === id)!;
        return (
          <li key={id} className="k-next">
            <span className="kd" />
            <div>
              <div className="kh">
                <Face who={team.who(a.definition.holder.id)} size={24} />
                <span>
                  <b>{a.definition.name}</b>
                  <i>
                    {t('waits_fact', {
                      list: a.definition.wake.facts.map(team.factName).join(', '),
                    })}
                  </i>
                </span>
                <em className="s-next">{t('to_come')}</em>
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function FactStep({ fact }: { fact: Story['facts'][number] }) {
  const { factName, work } = useTeam();
  const action = work!.actions.find((a) => `${a.name}_done` === fact.name);
  const v = fact.values as Record<string, string>;
  return (
    <li className="k-in">
      <span className="kd">
        <Icon name={fact.name === 'message' ? 'mail' : 'check'} size={13} />
      </span>
      <div>
        <div className="kh">
          <span>
            <b>{factName(fact.name)}</b>
            {fact.name === 'message' && <i>{v.from}</i>}
          </span>
          <time dateTime={fact.at} title={fullDate(fact.at)}>
            {when(fact.at)}
          </time>
        </div>
        {fact.name === 'message' ? (
          <details open={(v.text?.length ?? 0) < 600}>
            <summary>{v.subject || t('see_message')}</summary>
            <p className="said">{v.text}</p>
          </details>
        ) : (
          action && <ValueList fields={action.fields} values={fact.values} own />
        )}
      </div>
    </li>
  );
}

function RunStep({ run, story }: { run: RunJ; story: Story }) {
  const { id: company, mayManage } = useCompany();
  const team = useTeam();
  const attribution = team.work!.attributions.find((a) => a.id === run.attribution);
  const given = story.facts.filter((f) => f.run === run.id);
  const acted = story.actions.filter((a) => a.run === run.id);
  const old = run.standing === 'stale' || run.state === 'dropped';
  const holder = team.who(run.agent ?? given[0]?.actor.id ?? attribution?.definition.holder.id);
  const state = old ? 'old' : run.state;
  const problem = run.problem && `problem_${run.problem}`;
  return (
    <li className={`k-${state}`}>
      <span className="kd">
        {state === 'done' ? (
          <Icon name="check" size={13} />
        ) : state === 'failed' ? (
          <Icon name="alert" size={13} />
        ) : null}
      </span>
      <div>
        <details open={!old && !['done', 'skipped'].includes(run.state)}>
          <summary className="kh">
            <Face who={holder} size={24} awake={state === 'done'} />
            <span>
              <b>{run.name || t('conversation')}</b>
              <i>
                {holder?.name ?? t('someone_gone')} ·{' '}
                {when(run.ended ?? run.started ?? run.created)}
              </i>
            </span>
            <em className={`s-${state}`}>
              {t(run.standing === 'held' && !old ? 'run_held' : `run_${state}`)}
            </em>
          </summary>
          <dl className="why">
            <dt>{t('woken_by')}</dt>
            <dd>
              {run.woken
                .map((f) =>
                  f.version > 1
                    ? t('fact_version', { name: team.factName(f.name), n: f.version })
                    : team.factName(f.name),
                )
                .join(', ')}
            </dd>
            {run.note?.answer && (
              <>
                <dt>{t('with_remark')}</dt>
                <dd className="said">{run.note.answer}</dd>
              </>
            )}
            {run.notBefore && run.state === 'ready' && (
              <>
                <dt>{t('starts_again')}</dt>
                <dd>{fullDate(run.notBefore)}</dd>
              </>
            )}
            {run.attributionVersion && (
              <>
                <dt>{t('rule')}</dt>
                <dd>
                  {t('version_n', { n: run.attributionVersion })}
                  {mayManage && attribution && (
                    <>
                      {' '}
                      <Link
                        className="lnk"
                        to="/c/$company/diagram/$attribution"
                        params={{ company, attribution: attribution.id }}
                      >
                        {t('change_rule')}
                      </Link>
                    </>
                  )}
                </dd>
              </>
            )}
          </dl>
        </details>
        {!old && problem && run.state !== 'done' && (
          <p className="warn">{t(has(problem) ? problem : 'problem_agent_error')}</p>
        )}
        {!old &&
          given.map((f) => (
            <div key={f.id} className="gives">
              <span className="ft">{team.factName(f.name)}</span>
              {attribution && (
                <ValueList fields={attribution.definition.result.fields} values={f.values} />
              )}
            </div>
          ))}
        {acted.map((a) => (
          <p key={a.id} className={`act a-${a.state}`}>
            <Icon
              name={
                a.state === 'done'
                  ? 'check'
                  : ['failed', 'unsure'].includes(a.state)
                    ? 'alert'
                    : a.state === 'refused' || a.state === 'withdrawn'
                      ? 'x'
                      : 'clock'
              }
              size={13}
            />
            {actionName(a.name)}
            {typeof a.input.to === 'string' && ` (${a.input.to})`} : {t(`action_state_${a.state}`)}
          </p>
        ))}
      </div>
    </li>
  );
}
