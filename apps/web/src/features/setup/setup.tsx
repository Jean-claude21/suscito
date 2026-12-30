// What builds an application, apart from what one works with.
import { Empty, Icon, type IconName, Loading, PageHead, Problem } from '@kete/ui';
import { Link, useParams } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useCompany } from '../../shared/api.ts';
import { type Key, t } from '../../i18n/index.ts';
import { About } from './about.tsx';
import { Access } from './access.tsx';
import { useWholeApp, type WholeApp } from './api.ts';
import { Documents } from './documents.tsx';
import { Flows } from './flows.tsx';
import { NewPage } from './new-page.tsx';
import { Pages } from './pages.tsx';
import { Tables } from './tables.tsx';

export const SETUP = [
  ['pages', 'columns', 'app_pages'],
  ['tables', 'table', 'data_tables'],
  ['steps', 'arrow', 'app_steps'],
  ['access', 'users', 'app_access'],
  ['documents', 'file', 'documents'],
  ['about', 'sliders', 'settings'],
] as const satisfies (readonly [string, IconName, Key])[];
const SHOWN = {
  pages: Pages,
  page: NewPage,
  tables: Tables,
  steps: Flows,
  access: Access,
  documents: Documents,
  about: About,
};

export function Setup() {
  const { mayManage } = useCompany();
  const { app: id, what } = useParams({ strict: false }) as { app: string; what: string };
  // Asked by who may not, the server refuses: it is not even asked.
  return mayManage ? <One id={id} what={what} /> : <NotYours title={t('configure')} />;
}
export const NotYours = ({ title }: { title: string }) => (
  <>
    <PageHead title={title} />
    <div className="sc">
      <div className="col w">
        <Empty>{t('error_not_allowed')}</Empty>
      </div>
    </div>
  </>
);
function One({ id, what }: { id: string; what: string }) {
  const { data: app, error, refetch } = useWholeApp(id);
  if (error) return <Problem error={error} retry={() => void refetch()} />;
  if (!app) return <Loading />;
  const Inside = SHOWN[what as keyof typeof SHOWN] ?? Pages;
  return <Inside key={what} app={app} />;
}

/** The head of each part, and on a phone the way from one to the other. */
export function Head({
  app,
  title,
  back,
  children,
}: {
  app: WholeApp;
  title: string;
  back?: ReactNode;
  children?: ReactNode;
}) {
  const { id: company } = useCompany();
  return (
    <>
      <PageHead
        back={back}
        title={
          <>
            <span className="mob3">
              {app.name} <Icon name="right" size={12} />{' '}
            </span>
            {title}
          </>
        }
      >
        {children}
      </PageHead>
      <nav className="tabs ptabs" aria-label={t('configure')}>
        {SETUP.map(([key, , name]) => (
          <Link
            key={key}
            to="/c/$company/setup/$app/$what"
            params={{ company, app: app.id, what: key }}
            activeProps={{ className: 'on' }}
          >
            {t(name)}
          </Link>
        ))}
      </nav>
    </>
  );
}
