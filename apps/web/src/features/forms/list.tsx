import { when } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { useOpenForms } from './api.ts';

/** The forms open to the world, among the other ways in. */
export function OpenForms() {
  const { id: company } = useCompany();
  const { data } = useOpenForms();
  if (!data) return null;
  return (
    <div className="way">
      <h3>{t('forms_open')}</h3>
      {!data.length && <p className="tx">{t('forms_none')}</p>}
      {data.length > 0 && (
        <ul className="fo-open">
          {data.map((f) => (
            <li key={f.page}>
              <Link to="/c/$company/apps/$app/$page" params={{ company, app: f.app, page: f.page }}>
                {f.name}
              </Link>
              <span className="tx">
                {f.from}.{' '}
                {f.received
                  ? t('form_received', { n: f.received, when: when(f.last!) })
                  : t('form_none_yet')}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
