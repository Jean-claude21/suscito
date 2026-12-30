// Where a gathered field comes from: the tables it adds up, one touch away.
import type { Field } from '@kete/base';
import { Link } from '@tanstack/react-router';
import { Fragment } from 'react';
import { t } from '../../i18n/index.ts';
import { useCompany, useModels } from '../../shared/api.ts';

export function GatheredFrom({ field }: { field: Field }) {
  const { id: company } = useCompany();
  const { data: models = [] } = useModels();
  const calc = 'calc' in field ? field.calc : undefined;
  if (!calc || !('gather' in calc)) return null;
  // One that this person does not see is not named.
  const from = models.filter((m) => calc.gather.some((g) => g.model === m.id));
  if (!from.length) return null;
  const [before, after] = t('gathered_from', { list: '\n' }).split('\n');
  return (
    <span className="src gth-f">
      {before}
      {from.map((m, i) => (
        <Fragment key={m.id}>
          {i > 0 && ', '}
          <Link to="/c/$company/base/$model" params={{ company, model: m.id }}>
            {m.name}
          </Link>
        </Fragment>
      ))}
      {after}
    </span>
  );
}
