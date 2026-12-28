import { Button, Empty, Loading, PageHead, Problem } from '@kete/ui';
import type { Field as FieldT } from '@kete/base';
import { Navigate, Outlet, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { type ModelJ, useCompany, useModels } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { ModelForm } from './model-form.tsx';

export const live = (m: ModelJ) => m.fields.filter((f) => !f.archived) as FieldT[];

/** The models, and what is kept in each. */
export function Base() {
  const { id: company, mayManage } = useCompany();
  const models = useModels();
  const { model } = useParams({ strict: false }) as { model?: string };
  const [making, make] = useState(false);
  if (models.error) return <Problem error={models.error} retry={() => void models.refetch()} />;
  if (!models.data) return <Loading />;
  const first = models.data[0]?.id;
  if (!model && first)
    return <Navigate to="/c/$company/base/$model" params={{ company, model: first }} replace />;
  const now = models.data.find((m) => m.id === model);
  return (
    <>
      <PageHead title={now?.name ?? t('data_tables')} />
      {!models.data.length && (
        <div className="sc">
          <div className="col w">
            <Empty>
              <p>{t('no_model')}</p>
              {mayManage && (
                <Button kind="pri" onClick={() => make(true)}>
                  {t('new_model')}
                </Button>
              )}
            </Empty>
          </div>
        </div>
      )}
      {model && <Outlet />}
      {making && <ModelForm onClose={() => make(false)} />}
    </>
  );
}
