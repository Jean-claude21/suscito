import { Memory } from './features/memory/index.ts';
import { Allow } from './features/assistants/index.ts';
import { useEffect } from 'react';
import { Loading, Problem } from '@kete/ui';
import {
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Navigate,
  Outlet,
  redirect,
  useLocation,
} from '@tanstack/react-router';
import { call, type Me, useMe } from './shared/api.ts';
import { t } from './i18n/index.ts';
import { keptHere } from './shared/keep.ts';
import {
  Forgot,
  Reset,
  SignIn,
  SignUp,
  Account,
  Join,
  Start,
  Terms,
} from './features/accounts/index.ts';
import { PublicFrame, Landing, Legal } from './features/site/index.ts';
import { Administration } from './features/administration/index.ts';
import { SHOWN, type Shown } from './features/agents/index.ts';
import { Attribution } from './features/attributions/index.ts';
import { Organisation, type View } from './features/organisation/index.ts';
import { Project } from './features/projects/index.ts';
import { BaseDiagram, Record } from './features/base/index.ts';
import { CompanyModels, How, OneModel } from './features/company-models/index.ts';
import {
  GoBack,
  HistoryPage,
  type Kind,
  KINDS,
  type Period,
  PERIODS,
} from './features/history/index.ts';
import { Case, Cases } from './features/cases/index.ts';
import { Files } from './features/files/index.ts';
import { BoxPage, JoinAddress, LetterPage, MailStart } from './features/messages/index.ts';
import {
  BetPage,
  Bets,
  type BetSearch,
  Goal,
  Goals,
  Learnt,
  NewBetPage,
  NewGoal,
  type NewSearch,
  ReviewPage,
} from './features/goals/index.ts';
import { PublicForm } from './features/forms/index.ts';
import { Connections } from './features/machines/index.ts';
import {
  Alone,
  AppPage,
  AppStart,
  BoardAddress,
  ModelAddress,
  Shelf,
} from './features/apps/index.ts';
import { Company } from './features/menu/index.ts';
import { NewApp, Setup } from './features/setup/index.ts';
import { OneRequest } from './features/requests/index.ts';
import { AgentTalk, type Beside, NoTalk, PersonTalk, Talk } from './features/talks/index.ts';
import { Document } from './features/papers/index.ts';
import { Team, Teams } from './features/teams/index.ts';
import type { InBase } from './features/views/index.ts';
import { Today } from './features/today/index.ts';
import { Shell } from './shell.tsx';

const NotFound = () => (
  <PublicFrame>
    <h1>{t('page_missing')}</h1>
    <p>{t('page_missing_tip')}</p>
    <Link className="btn pri" to="/">
      {t('home')}
    </Link>
  </PublicFrame>
);

const root = createRootRoute({
  component: Outlet,
  notFoundComponent: NotFound,
  errorComponent: () => (
    <PublicFrame>
      <h1>{t('broken')}</h1>
      <p>{t('broken_tip')}</p>
      <button type="button" className="btn pri" onClick={() => location.reload()}>
        {t('reload')}
      </button>
    </PublicFrame>
  ),
});

const text = (value: unknown) => (typeof value === 'string' ? value : undefined);
const next = (search: { [key: string]: unknown }): { next?: string } => {
  const at = text(search.next);
  return at ? { next: at } : {};
};
/** An address already written on the first page. */
const entering = (search: { [key: string]: unknown }): { next?: string; email?: string } => {
  const email = text(search.email);
  return { ...next(search), ...(email && { email }) };
};
const token = (search: { [key: string]: unknown }): { token?: string } => {
  const given = text(search.token);
  return given ? { token: given } : {};
};

/** What is beside a conversation, and the message to go to in it. */
type InTalk = { beside?: Beside; message?: string; thread?: string };
const inTalk = (search: { [key: string]: unknown }): InTalk => {
  const [message, thread] = [text(search.message), text(search.thread)];
  const beside = (['talk', 'about', 'find', 'no'] as const).find((b) => b === search.beside);
  return {
    ...(beside ? { beside } : {}),
    ...(message ? { message } : {}),
    ...(thread ? { thread } : {}),
  };
};

/** Which records one looks at, in a table or on the page of an application. */
const inBase = (search: { [key: string]: unknown }): InBase => {
  const [view, record] = [text(search.view), text(search.record)];
  // A part named `true` or `2026` is read by the address as something else than a text.
  const { part, step, as } = search;
  const quick = text(search.quick);
  return {
    ...(view ? { view } : {}),
    ...(record ? { record } : {}),
    ...(part === undefined ? {} : { part: part === null ? null : String(part) }),
    ...(step === undefined ? {} : { step: step === null ? null : String(step) }),
    ...(quick ? { quick } : {}),
    ...(as === 'table' || as === 'list' ? { as } : {}),
  };
};

/** Reminders and hours follow the clock of the place one is in. */
function useClock(me: Me | null | undefined) {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const old = !!me && me.zone !== zone;
  useEffect(() => {
    if (old) void call('POST', '/v1/me/zone', { zone }).catch(() => {});
  }, [old, zone]);
}

/** Behind this, someone is signed in and accepted the present terms. */
function SignedIn() {
  const { data: me, error, refetch } = useMe();
  const here = useLocation({ select: (l) => l.href });
  useClock(me);
  if (me === null) return <Navigate to="/sign-in" search={{ next: here }} replace />;
  if (error) return <Problem error={error} retry={() => void refetch()} />;
  if (!me) return <Loading />;
  return me.terms ? <Outlet /> : <Terms />;
}
/** Where an installed Suscito opens: the company one was in. */
function Open() {
  const { data: me } = useMe();
  const last = keptHere('company');
  const at = me!.companies.find((c) => c.id === last) ?? me!.companies[0];
  return at ? (
    <Navigate to="/c/$company/today" params={{ company: at.id }} replace />
  ) : (
    <Navigate to="/start" replace />
  );
}
function InCompany() {
  const { company } = inside.useParams();
  const { data: me } = useMe();
  return me!.companies.some((c) => c.id === company) ? <Shell key={company} /> : <NotFound />;
}

const signed = createRoute({ getParentRoute: () => root, id: 'signed', component: SignedIn });
const inside = createRoute({
  getParentRoute: () => signed,
  path: 'c/$company',
  component: InCompany,
});
const talks = createRoute({ getParentRoute: () => inside, path: 'talks', component: Outlet });
const under = () => inside;

const tree = root.addChildren([
  createRoute({ getParentRoute: () => root, path: '/', component: Landing }),
  createRoute({
    getParentRoute: () => root,
    path: 'sign-in',
    component: SignIn,
    validateSearch: next,
  }),
  createRoute({
    getParentRoute: () => root,
    path: 'sign-up',
    component: SignUp,
    validateSearch: entering,
  }),
  createRoute({ getParentRoute: () => root, path: 'forgot', component: Forgot }),
  createRoute({
    getParentRoute: () => root,
    path: 'reset',
    component: Reset,
    validateSearch: token,
  }),
  createRoute({ getParentRoute: () => root, path: 'join', component: Join, validateSearch: token }),
  createRoute({ getParentRoute: () => root, path: 'legal/$page', component: Legal }),
  createRoute({ getParentRoute: () => root, path: 'form/$token', component: PublicForm }),
  signed.addChildren([
    createRoute({ getParentRoute: () => signed, path: 'start', component: Start }),
    createRoute({ getParentRoute: () => signed, path: 'open', component: Open }),
    createRoute({ getParentRoute: () => signed, path: 'allow', component: Allow }),
    inside.addChildren([
      createRoute({
        getParentRoute: under,
        path: '/',
        component: () => <Navigate from="/c/$company" to="/c/$company/today" replace />,
      }),
      createRoute({ getParentRoute: under, path: 'today', component: Today }),
      createRoute({ getParentRoute: under, path: 'requests/$request', component: OneRequest }),
      talks.addChildren([
        createRoute({ getParentRoute: () => talks, path: '/', component: NoTalk }),
        createRoute({
          getParentRoute: () => talks,
          path: '$talk',
          component: Talk,
          validateSearch: inTalk,
        }),
      ]),
      createRoute({ getParentRoute: under, path: 'cases', component: Cases }),
      createRoute({ getParentRoute: under, path: 'cases/$case', component: Case }),
      createRoute({
        getParentRoute: under,
        path: 'files',
        component: Files,
        validateSearch: (search): { group?: string } => {
          const group = text(search.group);
          return group ? { group } : {};
        },
      }),
      createRoute({
        getParentRoute: under,
        path: 'diagram',
        component: Organisation,
        validateSearch: (search): { view?: View } =>
          search.view === 'who' || search.view === 'how' || search.view === 'live'
            ? { view: search.view }
            : {},
      }),
      createRoute({
        getParentRoute: under,
        path: 'projects/$project',
        component: Project,
        validateSearch: (search): InTalk & { show?: 'talk' } => ({
          ...(search.show === 'talk' ? { show: 'talk' as const } : {}),
          ...inTalk(search),
        }),
      }),
      createRoute({
        getParentRoute: under,
        path: 'diagram/$attribution',
        component: Attribution,
        validateSearch: (
          search,
        ): { team?: string; role?: string; who?: string; wakes?: string } => ({
          ...(text(search.team) && { team: text(search.team)! }),
          ...(text(search.role) && { role: text(search.role)! }),
          ...(text(search.who) && { who: text(search.who)! }),
          ...(text(search.wakes) && { wakes: text(search.wakes)! }),
        }),
      }),
      createRoute({
        getParentRoute: under,
        path: 'agents/$agent',
        component: AgentTalk,
        validateSearch: (search): InTalk & { talk?: string; show?: Shown; skill?: string } => {
          const talk = text(search.talk);
          const skill = text(search.skill);
          const show = SHOWN.find((s) => s === search.show);
          return {
            ...(talk ? { talk } : {}),
            ...(show ? { show } : {}),
            ...(skill ? { skill } : {}),
            ...inTalk(search),
          };
        },
      }),
      createRoute({ getParentRoute: under, path: 'teams', component: Teams }),
      createRoute({
        getParentRoute: under,
        path: 'people/$person',
        component: PersonTalk,
        validateSearch: inTalk,
      }),
      createRoute({
        getParentRoute: under,
        path: 'teams/$team',
        component: Team,
        validateSearch: (search): InTalk & { show?: 'about' } => ({
          ...(search.show === 'about' ? { show: 'about' as const } : {}),
          ...inTalk(search),
        }),
      }),
      createRoute({ getParentRoute: under, path: 'objectives', component: Goals }),
      createRoute({
        getParentRoute: under,
        path: 'objectives/bets/new',
        component: NewBetPage,
        validateSearch: (search): BetSearch => ({
          ...(text(search.goal) && { goal: text(search.goal)! }),
          ...(text(search.after) && { after: text(search.after)! }),
          ...(text(search.sign) && { sign: text(search.sign)! }),
        }),
      }),
      createRoute({
        getParentRoute: under,
        path: 'objectives/bets/$bet',
        component: BetPage,
        validateSearch: (search): { show?: 'edit' } =>
          search.show === 'edit' ? { show: search.show } : {},
      }),
      createRoute({ getParentRoute: under, path: 'objectives/bets', component: Bets }),
      createRoute({ getParentRoute: under, path: 'objectives/review', component: ReviewPage }),
      createRoute({ getParentRoute: under, path: 'objectives/learnt', component: Learnt }),
      createRoute({
        getParentRoute: under,
        path: 'objectives/new',
        component: NewGoal,
        validateSearch: (search): NewSearch => ({
          ...(text(search.in) && { in: text(search.in)! }),
          ...(search.old === true && { old: true as const }),
        }),
      }),
      createRoute({
        getParentRoute: under,
        path: 'objectives/$goal',
        component: Goal,
        validateSearch: (search): { show?: 'edit' } =>
          search.show === 'edit' ? { show: search.show } : {},
      }),
      createRoute({ getParentRoute: under, path: 'base/diagram', component: BaseDiagram }),
      createRoute({
        getParentRoute: under,
        path: 'base',
        component: () => <Navigate from="/c/$company" to="/c/$company/apps" replace />,
      }),
      createRoute({
        getParentRoute: under,
        path: 'base/$model',
        component: ModelAddress,
        validateSearch: (search): InBase & { raw?: true } => ({
          ...inBase(search),
          ...(search.raw === true ? { raw: true as const } : {}),
        }),
      }),
      createRoute({
        getParentRoute: under,
        path: 'boards',
        component: () => <Navigate from="/c/$company" to="/c/$company/apps" replace />,
      }),
      createRoute({ getParentRoute: under, path: 'boards/$board', component: BoardAddress }),
      createRoute({
        getParentRoute: under,
        path: 'base/$model/$record',
        component: Record,
        validateSearch: (
          search,
        ): { beside?: 'talk' | 'history' | 'no'; message?: string; thread?: string } => ({
          ...(text(search.thread) && { thread: text(search.thread)! }),
          ...(['talk', 'history', 'no'].includes(String(search.beside))
            ? { beside: search.beside as 'talk' }
            : {}),
          ...(typeof search.message === 'string' ? { message: search.message } : {}),
        }),
      }),
      createRoute({
        getParentRoute: under,
        path: 'connections',
        component: Connections,
        // How a service answered, when it sends someone back here.
        validateSearch: (search): { linked?: string; problem?: string; add?: 'computer' } => ({
          ...(search.add === 'computer' && { add: 'computer' as const }),
          ...(typeof search.linked === 'string' && { linked: search.linked }),
          ...(typeof search.problem === 'string' && { problem: search.problem }),
        }),
      }),
      createRoute({
        getParentRoute: under,
        path: 'connections/mail/new',
        component: JoinAddress,
        validateSearch: (search): { box?: string } =>
          typeof search.box === 'string' ? { box: search.box } : {},
      }),
      createRoute({ getParentRoute: under, path: 'connections/mail/$box', component: BoxPage }),
      createRoute({ getParentRoute: under, path: 'mail', component: MailStart }),
      createRoute({ getParentRoute: under, path: 'mail/$letter', component: LetterPage }),
      createRoute({ getParentRoute: under, path: 'memory', component: Memory }),
      createRoute({ getParentRoute: under, path: 'apps', component: Shelf }),
      createRoute({ getParentRoute: under, path: 'apps/new', component: NewApp }),
      createRoute({ getParentRoute: under, path: 'apps/$app', component: AppStart }),
      createRoute({
        getParentRoute: under,
        path: 'apps/$app/$page',
        component: AppPage,
        validateSearch: inBase,
      }),
      createRoute({
        getParentRoute: under,
        path: 'base/$model/$record/paper',
        component: Document,
      }),
      createRoute({
        getParentRoute: under,
        path: 'setup/$app/$what',
        component: Setup,
        // Among its documents: those of this table.
        validateSearch: (search): { table?: string } => ({
          ...(typeof search.table === 'string' && { table: search.table }),
        }),
      }),
      createRoute({ getParentRoute: under, path: 'alone/$app', component: Alone }),
      createRoute({
        getParentRoute: under,
        path: 'history',
        component: HistoryPage,
        validateSearch: (search): { kind?: Kind } => {
          const kind = KINDS.find((k) => k === search.kind);
          return kind ? { kind } : {};
        },
      }),
      createRoute({
        getParentRoute: under,
        path: 'history/back',
        component: GoBack,
        validateSearch: (search): { agent?: string; period?: Period } => {
          const agent = text(search.agent);
          const period = PERIODS.find((p) => p === search.period);
          return { ...(agent && { agent }), ...(period && { period }) };
        },
      }),
      createRoute({ getParentRoute: under, path: 'how', component: How }),
      createRoute({ getParentRoute: under, path: 'models', component: CompanyModels }),
      createRoute({ getParentRoute: under, path: 'models/$model', component: OneModel }),
      createRoute({ getParentRoute: under, path: 'company', component: Company }),
      createRoute({
        getParentRoute: under,
        path: 'administration',
        component: Administration,
        // What had its page here before it had a place of its own.
        beforeLoad: ({ search, params }) => {
          if (search.show === 'apps') throw redirect({ to: '/c/$company/apps', params });
          if (search.show === 'journal') throw redirect({ to: '/c/$company/history', params });
        },
        validateSearch: (search): { show?: string } => {
          const show = text(search.show);
          return show ? { show } : {};
        },
      }),
      createRoute({ getParentRoute: under, path: 'account', component: Account }),
    ]),
  ]),
]);

export const router = createRouter({ routeTree: tree, scrollRestoration: false });
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
