import { Icon } from '@kete/ui';
import { Navigate, useParams } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useCompany } from '../../shared/api.ts';
import { aloneAt, setAlone } from '../../shared/alone.ts';
import { t } from '../../i18n/index.ts';

/** The same application in a tab of its own: its name, its pages, nothing around. */
export function InTab({ app }: { app: { id: string; name: string } }) {
  const { id: company } = useCompany();
  return (
    <a
      className="ib sm"
      href={aloneAt(company, app.id)}
      target="_blank"
      rel="noopener"
      aria-label={t('open_in_tab_named', { name: app.name })}
      title={t('open_in_tab')}
    >
      <Icon name="newtab" size={15} />
    </a>
  );
}

/** From here on, this tab holds one application. */
export function Alone() {
  const { id: company } = useCompany();
  const { app } = useParams({ strict: false }) as { app: string };
  const [is, set] = useState(false);
  useEffect(() => {
    setAlone({ company, app });
    set(true);
  }, [company, app]);
  return is ? <Navigate to="/c/$company/apps/$app" params={{ company, app }} replace /> : null;
}
