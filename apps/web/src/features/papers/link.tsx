import { Icon } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { usePapers } from './api.ts';

/** The way to the document of a record. Nothing where its table has none. */
export function PaperLink({ model, record }: { model: string; record: string }) {
  const { id: company } = useCompany();
  const { data } = usePapers();
  if (!data?.papers[model]) return null;
  return (
    <Link
      className="btn"
      to="/c/$company/base/$model/$record/paper"
      params={{ company, model, record }}
    >
      <Icon name="file" size={15} />
      <span>{t('document')}</span>
    </Link>
  );
}
