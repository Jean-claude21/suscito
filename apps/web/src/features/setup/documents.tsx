// What the records of this application become on paper.
import { Field } from '@kete/ui';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useModels } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { PaperSettings } from '../papers/index.ts';
import type { WholeApp } from './api.ts';
import { Head } from './setup.tsx';

export function Documents({ app }: { app: WholeApp }) {
  const { data: models = [] } = useModels();
  const { table } = useSearch({ strict: false }) as { table?: string };
  const go = useNavigate();
  const own = models.filter((m) => app.models.includes(m.id));
  const model = own.find((m) => m.id === table) ?? own[0];
  return (
    <>
      <Head app={app} title={t('documents')} />
      {model ? (
        <PaperSettings
          key={model.id}
          model={model}
          choice={
            <Field label={t('paper_table')}>
              <select
                className="inp"
                value={model.id}
                onChange={(e) =>
                  void go({ to: '.', search: { table: e.target.value }, replace: true })
                }
              >
                {own.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </Field>
          }
        />
      ) : (
        <div className="sc">
          <div className="col w">
            <p className="tx">{t('app_no_table')}</p>
          </div>
        </div>
      )}
    </>
  );
}
