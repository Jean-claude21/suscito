import { Icon } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { useCompany } from '../../shared/api.ts';
import type { Shown } from '../../shared/pointing.ts';
import { t } from '../../i18n/index.ts';

/** What was shown with a message: its name, and the way there. */
export function PointedAt({ what }: { what: Shown }) {
  const { id: company } = useCompany();
  const [only, more] = what.holds;
  const inside = (
    <>
      <Icon name="point" size={14} />
      <span className="sr">{t('looking_at')}</span>
      {what.label}
    </>
  );
  if (!only || more) return <span className="pta">{inside}</span>;
  return only.record ? (
    <Link
      className="pta"
      to="/c/$company/base/$model/$record"
      params={{ company, model: only.model, record: only.record }}
    >
      {inside}
    </Link>
  ) : (
    <Link className="pta" to="/c/$company/base/$model" params={{ company, model: only.model }}>
      {inside}
    </Link>
  );
}
