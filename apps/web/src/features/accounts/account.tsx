import { Button, Field, PageHead, tell } from '@kete/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import { call, client, useCompany, useDo, useMembers } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { drafts } from '../../shared/keep.ts';
import { forgetHere, Notices } from '../notices/index.ts';
import { LegalLinks } from '../site/index.ts';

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
  const { data: members } = useMembers();
  const signOut = useSignOut();
  const self = members?.find((m) => m.id === me.id);
  const away = useDo<string | null>(
    (path, replacedBy) => call('POST', `${path}/members/${me.id}`, { replacedBy }),
    { then: ['members'] },
  );
  const able = members?.filter((m) => m.id !== me.id && m.role !== 'reader') ?? [];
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
              <Field label={t('away_label')} help={t('away_tip')}>
                <select
                  className="inp"
                  value={self?.replacedBy ?? ''}
                  disabled={!able.length || away.isPending}
                  onChange={(e) =>
                    away.mutate(e.target.value || null, { onSuccess: () => tell(t('saved')) })
                  }
                >
                  <option value="">{t(able.length ? 'away_nobody' : 'away_alone')}</option>
                  {able.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </Field>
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
        </div>
      </div>
    </>
  );
}
