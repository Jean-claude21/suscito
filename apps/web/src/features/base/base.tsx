import { Button, Empty, Loading, Problem } from '@kete/ui';
import type { Field as FieldT } from '@kete/base';
import { Link, Navigate, Outlet, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { type ModelJ, useCompany, useModels } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { ModelForm } from './model-form.tsx';

export const live = (m: ModelJ) => m.fields.filter((f) => !f.archived) as FieldT[];

/** The same base, by its records or by its drawing. */
export function BaseViews({ at }: { at: 'records' | 'diagram' }) {
  const { id: company } = useCompany();
  return (
    <nav className="seg" aria-label={t('base_views')}>
      <Link
        className={at === 'records' ? 'on' : ''}
        aria-current={at === 'records' ? 'page' : undefined}
        to="/c/$company/base"
        params={{ company }}
      >
        {t('base_records')}
      </Link>
      <Link
        className={at === 'diagram' ? 'on' : ''}
        aria-current={at === 'diagram' ? 'page' : undefined}
        to="/c/$company/base/diagram"
        params={{ company }}
      >
        {t('base_diagram')}
      </Link>
    </nav>
  );
}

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
  return (
    <>
      <header className="ph">
        <h1>{t('nav_base')}</h1>
        <BaseViews at="records" />
        <nav className="tabs" aria-label={t('models')}>
          {models.data.map((m) => (
            <Link
              key={m.id}
              className={m.id === model ? 'on' : ''}
              aria-current={m.id === model ? 'page' : undefined}
              to="/c/$company/base/$model"
              params={{ company, model: m.id }}
            >
              {m.name}
            </Link>
          ))}
        </nav>
        <div className="acts">
          {mayManage && (
            <Button icon="plus" onClick={() => make(true)}>
              {t('model')}
            </Button>
          )}
        </div>
      </header>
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
