import { Button, Icon } from '@kete/ui';
import { useNavigate } from '@tanstack/react-router';
import { client, useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { seeAs } from '../../shared/see-as.ts';

/** Always before one's eyes while one looks through someone else's. */
export function SeenAsBar() {
  const { id: company, seeing } = useCompany();
  const go = useNavigate();
  if (!seeing) return null;
  return (
    <div className="seen-as" role="status">
      <Icon name="eye" />
      <span>
        <b>{t('seen_as', { name: seeing.name })}</b> <i>{t('seen_as_tip')}</i>
      </span>
      <Button
        onClick={() => {
          seeAs(null);
          void client.resetQueries({ predicate: (q) => q.queryKey[0] === company });
          void go({ to: '/c/$company/administration', params: { company } });
        }}
      >
        {t('back_to_me')}
      </Button>
    </div>
  );
}
