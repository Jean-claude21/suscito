import { Icon, Loading, PageHead, Problem } from '@kete/ui';
import { Link, useParams } from '@tanstack/react-router';
import { useCompany, useRequest } from '../../shared/api.ts';
import { useLeft } from '../../shared/apps.ts';
import { BackToApp } from '../../shared/back.tsx';
import { t } from '../../i18n/index.ts';
import { RequestCard } from './request.tsx';

/** Where the link of an e-mail arrives: the decision, alone. */
export function OneRequest() {
  const { id: company } = useCompany();
  const { request } = useParams({ strict: false }) as { request: string };
  const { data, error, refetch } = useRequest(request);
  const left = useLeft();
  return (
    <>
      <PageHead
        title={t('to_decide')}
        back={
          left ? (
            <BackToApp left={left} />
          ) : (
            <Link
              className="ib"
              to="/c/$company/today"
              params={{ company }}
              aria-label={t('nav_today')}
            >
              <Icon name="left" />
            </Link>
          )
        }
      />
      <div className="sc">
        <div className="col">
          {error ? (
            <Problem error={error} retry={() => void refetch()} />
          ) : data ? (
            <div className="dl">
              <RequestCard ask={data} open />
            </div>
          ) : (
            <Loading />
          )}
        </div>
      </div>
    </>
  );
}
