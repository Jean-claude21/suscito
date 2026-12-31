import type { Field, Value } from '@kete/base';
import { saySpan } from '@kete/displays';
import { t } from '../../i18n/index.ts';
import { useTeam } from '../../shared/team.tsx';
import { RecordName } from '../base/index.ts';

/** The part of a chart one came from: what is shown is only that. */
export function PartName({
  field,
  part,
  step,
}: {
  field: Field;
  part: Value | null;
  step?: 'day' | 'week' | 'month' | 'quarter' | 'year' | undefined;
}) {
  const { who } = useTeam();
  if (part === null) return <>{`${field.label} : ${t('not_filled')}`}</>;
  const key = String(part);
  return (
    <>
      {`${field.label} : `}
      {field.kind === 'link' ? (
        <RecordName id={key} />
      ) : field.kind === 'who' ? (
        (who(key)?.name ?? t('someone_gone'))
      ) : field.kind === 'date' ? (
        saySpan(key, step ?? 'day')
      ) : field.kind === 'checkbox' ? (
        t(key === 'true' ? 'yes' : 'no')
      ) : (
        key
      )}
    </>
  );
}
