import { Button, PageHead, tell } from '@kete/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import { call, client, useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { AwaySetting } from '../absences/index.ts';
import { drafts } from '../../shared/keep.ts';
import { forgetHere, Notices } from '../notices/index.ts';
import { LegalLinks } from '../site/index.ts';
import { LeaveForGood } from './leave.tsx';

/** Leaves nothing of the person in this browser. */
export function useSignOut() {
  const go = useNavigate();
  return async () => {
    // Without a network this device cannot be forgotten: leaving still can be.
    await forgetHere().catch(() => {});
    try {
      await call('POST', '/auth/sign-out');
    } catch (error) {
      return tell(error as Error);
    }
    drafts.forget();
    await go({ to: '/sign-in' });
    client.clear();
  };
}

export function Account() {
  const { id: company, name, me, role, mayWork, mayManage } = useCompany();
  const signOut = useSignOut();
  return (
    <>
      <PageHead title={t('your_account')}>
        <Button icon="out" onClick={() => void signOut()}>
          {t('sign_out')}
        </Button>
      </PageHead>
      <div className="sc">
        <div className="col">
          <dl className="vals">
            <div>
              <dt>{t('your_name')}</dt>
              <dd>{me.name}</dd>
            </div>
            <div>
              <dt>{t('email')}</dt>
              <dd>{me.email}</dd>
            </div>
            <div>
              <dt>{name}</dt>
              <dd>{t(`role_${role}`)}</dd>
            </div>
          </dl>
          {mayWork && (
            <>
              <h2>{t('away_title')}</h2>
              <p className="tx">{t('away_tip')}</p>
              <AwaySetting person={me.id} />
            </>
          )}
          {!mayManage && (
            <>
              <h2>{t('your_connections')}</h2>
              <p>{t('your_connections_tip')}</p>
              <Link className="btn" to="/c/$company/connections" params={{ company }}>
                {t('nav_connections')}
              </Link>
            </>
          )}
          <Notices />
          <h2>{t('your_data')}</h2>
          <p>{t('your_data_tip')}</p>
          <LegalLinks />
          <LeaveForGood />
        </div>
      </div>
    </>
  );
}
