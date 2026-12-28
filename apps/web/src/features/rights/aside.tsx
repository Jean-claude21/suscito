import { Icon } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import type { Story } from '../../shared/api.ts';
import { useCompany, useModels } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { useTeam } from '../../shared/team.tsx';

/** Left in a group when the answer went to one person alone. The others learn only that. */
export function Aside({ of }: { of: NonNullable<Story['messages'][number]['aside']> }) {
  const { id: company, me } = useCompany();
  const { data: models = [] } = useModels();
  const { who } = useTeam();
  const name = who(of.to)?.name ?? t('someone_gone');
  if (of.to !== me.id)
    return (
      <div className="aside1">
        <p>
          <Icon name="lock" size={14} /> {t('aside_to', { name })}
        </p>
      </div>
    );
  const pages = of.models.flatMap((id) => models.find((m) => m.id === id)?.name ?? []).join(', ');
  return (
    <div className="aside1">
      <p>
        <Icon name="lock" size={14} /> {t('aside_to_you', { pages })}
      </p>
      <Link className="btn" to="/c/$company/talks/$talk" params={{ company, talk: of.talk }}>
        {t('read_answer')}
      </Link>
    </div>
  );
}
