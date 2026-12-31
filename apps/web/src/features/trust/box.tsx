// Whether an agent still asks for this work, and how its last ones went.
import { Button, FormError, tell } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { fullDate, t } from '../../i18n/index.ts';
import { useCompany } from '../../shared/api.ts';
import { useTeam } from '../../shared/team.tsx';
import { ENOUGH, useAskAgain, useTrust } from './api.ts';
import { Opened } from './asked.tsx';
import './trust.css';

export function TrustBox({ attribution }: { attribution: string }) {
  const { id: company, mayManage } = useCompany();
  const { who } = useTeam();
  const { data } = useTrust(attribution);
  const back = useAskAgain(attribution);
  // Nothing of it is asked for: there is nothing to stop asking.
  if (!data?.trust) return null;
  const { state, seen, corrected, opens, since, by } = data.trust;
  if (state === 'alone')
    return (
      <div className="tr-box" role="group" aria-label={t('trust_no_more_now')}>
        <h3>{t('trust_no_more_now')}</h3>
        <Opened opens={opens} />
        <p className="tx">
          {t('trust_since', { who: who(by?.id ?? '')?.name ?? '', at: fullDate(since!) })}{' '}
          {seen > 0 && t('trust_checked', { n: corrected, of: seen })}
        </p>
        <FormError error={back.error} />
        {mayManage && (
          <div>
            <Button
              busy={back.isPending}
              onClick={() => back.mutate(undefined, { onSuccess: () => tell(t('trust_taken')) })}
            >
              {t('trust_take')}
            </Button>
          </div>
        )}
      </div>
    );
  return (
    <div className="tr-box">
      <p>
        {t('trust_count', { n: Math.min(seen, ENOUGH), of: ENOUGH })}{' '}
        {seen > 0 && t('trust_corrected', { n: corrected })}
      </p>
      {data.waits ? (
        <Link
          className="lnk"
          to="/c/$company/requests/$request"
          params={{ company, request: data.waits }}
        >
          {t('trust_waits')}
        </Link>
      ) : (
        <p className="tx">{t('trust_how')}</p>
      )}
    </div>
  );
}
