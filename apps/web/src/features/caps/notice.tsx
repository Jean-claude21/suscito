import { Icon, longDay } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { t } from '../../i18n/index.ts';
import { useCompany } from '../../shared/api.ts';
import { useTeam } from '../../shared/team.tsx';
import { useCaps } from './api.ts';

/** Agents that wait for the next month: whoever waits for them learns why. */
export function CapNotice() {
  const { id: company, mayManage } = useCompany();
  const { work, who } = useTeam();
  const capped = work?.capped ?? [];
  const { data } = useCaps(capped.length > 0);
  if (!capped.length || !data) return null;
  const all = capped.length === work!.agents.length;
  return (
    <section className="gu" role="status">
      <Icon name="alert" size={18} />
      <span>
        <b>{t('caps_reached')}</b>
        <p>
          {t(all ? 'caps_reached_all' : 'caps_reached_some', {
            list: capped.map((id) => who(id)?.name ?? '').join(', '),
            day: longDay(data.until),
          })}{' '}
          {data.held > 0 && t('caps_held', { n: data.held })}
        </p>
      </span>
      {mayManage && (
        <Link
          className="btn"
          to="/c/$company/administration"
          params={{ company }}
          search={{ show: 'agents' }}
        >
          {t('caps_see')}
        </Link>
      )}
    </section>
  );
}
