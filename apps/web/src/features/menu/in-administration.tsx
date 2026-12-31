import { useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { ADMIN_PAGES } from '../administration/index.ts';
import { Line, Set } from './line.tsx';
import { useHere } from './places.ts';

export function InAdministration() {
  const { id: company } = useCompany();
  const { page, search } = useHere();
  return (
    <div className="in2">
      <Set>
        {ADMIN_PAGES.map(([show, icon, name]) => {
          const joined = show === 'connections';
          return (
            <Line
              key={show}
              row={{
                name: t(name),
                face: { icon },
                to: `/c/${company}/${joined ? show : 'administration'}`,
                ...(!joined && { search: { show } }),
              }}
              on={
                joined
                  ? page === show
                  : page === 'base'
                    ? show === 'tables'
                    : page !== 'connections' && (search.show ?? 'members') === show
              }
            />
          );
        })}
      </Set>
    </div>
  );
}
