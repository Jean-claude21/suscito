import {
  Button,
  Dialog,
  Empty,
  Field,
  FormError,
  Icon,
  Loading,
  PageHead,
  Problem,
} from '@kete/ui';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { type FormEvent, useState } from 'react';
import { call, type CaseJ, useCases, useCompany, useDo, useStory } from '../../shared/api.ts';
import { useMay } from '../../shared/rights.ts';
import { Closed } from '../rights/index.ts';
import { comesBack } from './return.tsx';
import { ToRule, TrialNote, Within } from './tried.tsx';
import { Steps } from './steps.tsx';
import { fullDate, t, when } from '../../i18n/index.ts';
import { RequestCard } from '../requests/index.ts';
import { useTeam } from '../../shared/team.tsx';

type State = 'wait' | 'now' | 'done' | 'shut';
const stateOf = (c: CaseJ): State =>
  c.state === 'closed' ? 'shut' : c.waiting ? 'wait' : c.working ? 'now' : 'done';

export function Cases() {
  const { seesCases, onCases: mayWork } = useMay();
  const cases = useCases('case');
  const [writing, write] = useState(false);
  const list = cases.data?.pages.flat() ?? [];
  const groups: [State[], string][] = [
    [['wait'], t('waiting_someone')],
    [['now'], t('moving')],
    [['done', 'shut'], t('at_rest')],
  ];
  if (!seesCases) return <Closed page="cases" />;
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
        {state === 'wait'
          ? t('n_waiting', { n: item.waiting })
          : state === 'done' && item.back
            ? t('comes_back', { at: when(item.back) })
            : t(`state_${state}`)}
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
  const { id: company, mayManage } = useCompany();
  const { onCases: mayWork } = useMay();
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
  const trial = story.case.kind === 'trial';
  const working = story.runs.some(
    (r) => ['ready', 'running'].includes(r.state) && !r.learns && !comesBack(r),
  );
  return (
    <Within story={story}>
      <PageHead title={story.case.title} back={trial ? <ToRule of={story.case.tries!} /> : back}>
        {mayWork && !trial && (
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
            {trial && <TrialNote story={story} working={working && !closed} />}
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
                      : working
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
    </Within>
  );
}
