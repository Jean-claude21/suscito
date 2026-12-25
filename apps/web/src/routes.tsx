import {
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Navigate,
  Outlet,
  useLocation,
} from '@tanstack/react-router';
import { useMe } from './api.ts';
import { t } from './i18n/index.ts';
import { Forgot, Reset, SignIn, SignUp } from './public/auth.tsx';
import { PublicFrame } from './public/frame.tsx';
import { Landing } from './public/landing.tsx';
import { Legal } from './public/legal.tsx';
import { Account } from './screens/account.tsx';
import { Administration } from './screens/administration.tsx';
import { Agent } from './screens/agent.tsx';
import { Attribution } from './screens/attribution.tsx';
import { Base, ModelPage, Record } from './screens/base.tsx';
import { BaseDiagram } from './screens/base-diagram.tsx';
import { Case, Cases } from './screens/cases.tsx';
import { Connections } from './screens/connections.tsx';
import { Diagram } from './screens/diagram.tsx';
import { OneRequest } from './screens/one-request.tsx';
import { Join, Start, Terms } from './screens/start.tsx';
import { NoTalk, Talk, Talks } from './screens/talks.tsx';
import { Today } from './screens/today.tsx';
import { Shell } from './shell.tsx';
import { Loading, Problem } from './ui/kit.tsx';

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
const token = (search: { [key: string]: unknown }): { token?: string } => {
  const given = text(search.token);
  return given ? { token: given } : {};
};

/** Behind this, someone is signed in and accepted the present terms. */
function SignedIn() {
  const { data: me, error, refetch } = useMe();
  const here = useLocation({ select: (l) => l.href });
  if (me === null) return <Navigate to="/sign-in" search={{ next: here }} replace />;
  if (error) return <Problem error={error} retry={() => void refetch()} />;
  if (!me) return <Loading />;
  return me.terms ? <Outlet /> : <Terms />;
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
const talks = createRoute({ getParentRoute: () => inside, path: 'talks', component: Talks });
const base = createRoute({ getParentRoute: () => inside, path: 'base', component: Base });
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
    validateSearch: next,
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
  signed.addChildren([
    createRoute({ getParentRoute: () => signed, path: 'start', component: Start }),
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
        createRoute({ getParentRoute: () => talks, path: '$talk', component: Talk }),
      ]),
      createRoute({ getParentRoute: under, path: 'cases', component: Cases }),
      createRoute({ getParentRoute: under, path: 'cases/$case', component: Case }),
      createRoute({ getParentRoute: under, path: 'diagram', component: Diagram }),
      createRoute({ getParentRoute: under, path: 'diagram/$attribution', component: Attribution }),
      createRoute({ getParentRoute: under, path: 'agents/$agent', component: Agent }),
      createRoute({ getParentRoute: under, path: 'base/diagram', component: BaseDiagram }),
      base.addChildren([
        createRoute({ getParentRoute: () => base, path: '$model', component: ModelPage }),
      ]),
      createRoute({ getParentRoute: under, path: 'base/$model/$record', component: Record }),
      createRoute({ getParentRoute: under, path: 'connections', component: Connections }),
      createRoute({ getParentRoute: under, path: 'administration', component: Administration }),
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
