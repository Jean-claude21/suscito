// What is to be known before the records.
import type { View } from '@kete/views';
import { Button, Icon } from '@kete/ui';
import { Link, useRouterState } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import type { KeptViewJ, ModelJ } from '../../shared/api.ts';
import { useLeft } from '../../shared/apps.ts';
import { t } from '../../i18n/index.ts';

/** What a figure counts, by its name; and back to where one read it. */
export function Cut({ name, back, onBack }: { name: ReactNode; back: string; onBack(): void }) {
  const left = useLeft();
  const here = useRouterState({ select: (s) => s.location.pathname });
  const from = left?.app.pages.find((p) => p.board && left.to.endsWith(`/${p.id}`));
  return (
    <p className="cut">
      <span>{name}</span>
      {left && from && left.to !== here ? (
        <Link className="btn" to={left.to as '/'} search={left.search as never}>
          <Icon name="left" size={14} />
          {t('back_to_named', { name: from.name })}
        </Link>
      ) : (
        <Button icon="left" onClick={onBack}>
          {back}
        </Button>
      )}
    </p>
  );
}

/** The filter, what changed, what is missing. */
export function Said({
  filtering,
  filter,
  part,
  unsaved,
  kept,
  draft,
  model,
  told,
}: {
  filtering: boolean;
  filter: ReactNode;
  part: ReactNode;
  unsaved: ReactNode;
  kept: KeptViewJ | undefined;
  draft: View | null;
  model: ModelJ;
  told: boolean;
}) {
  const lost = kept?.lost && !draft;
  if (!filtering && !part && !unsaved && !lost && !(told && model.description)) return null;
  return (
    <div className="vsaid">
      {filtering && filter}
      {part}
      {lost && (
        <p className="note" role="status">
          {t('view_lost')}
        </p>
      )}
      {unsaved}
      {told && model.description && <p className="tx">{model.description}</p>}
    </div>
  );
}
