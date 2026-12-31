// The tables of an application: what they hold, and what leads where.
import { Button, Dialog, Field, FormError, Icon, tell } from '@kete/ui';
import { type FormEvent, useState } from 'react';
import { type ModelJ, useModels } from '../../shared/api.ts';
import { useOpenApps } from '../../shared/apps.ts';
import { t } from '../../i18n/index.ts';
import { live, ModelForm, ModelMap } from '../base/index.ts';
import { useChange, type WholeApp } from './api.ts';
import { Head } from './setup.tsx';

/** Where the links of a table lead. */
const leadsTo = (m: ModelJ) =>
  live(m).flatMap((f) =>
    f.kind === 'link'
      ? f.model
      : f.kind === 'lines'
        ? f.columns.flatMap((c) => (c.kind === 'link' ? c.model : []))
        : [],
  );

export function Tables({ app }: { app: WholeApp }) {
  const { data: models = [] } = useModels();
  const apps = useOpenApps() ?? [];
  const [form, open] = useState<ModelJ | 'new'>();
  const own = models.filter((m) => app.models.includes(m.id));
  // Those of other applications they lead to are drawn too: an arrow never ends nowhere.
  const near = new Set(own.flatMap(leadsTo));
  const drawn = [...own, ...models.filter((m) => near.has(m.id) && !own.includes(m))];
  const others = (m: ModelJ) =>
    apps.filter((a) => a.id !== app.id && a.models.includes(m.id)).map((a) => a.name);
  const choose = (id: string | undefined) => open(models.find((m) => m.id === id));
  return (
    <>
      <Head app={app} title={t('data_tables')}>
        <Button kind="pri" icon="plus" onClick={() => open('new')}>
          {t('add_table')}
        </Button>
      </Head>
      <div className="sc">
        <div className="col w">
          <p className="lead">{t('tables_tip')}</p>
          {drawn.length > 1 && (
            <div className="tmap">
              <ModelMap list={drawn} at={undefined} choose={choose} fit={false} />
            </div>
          )}
          <div className="lines1">
            {own.map((m) => {
              const shared = others(m);
              return (
                <button key={m.id} type="button" className="ln1" onClick={() => open(m)}>
                  <Icon name="table" />
                  <span>
                    <b>{m.name}</b>
                    <i>
                      {[
                        t('n_records', { n: app.records[m.id] ?? 0 }),
                        t('n_fields', { n: live(m).length }),
                        ...(shared.length ? [t('shared_with', { names: shared.join(', ') })] : []),
                      ].join(' · ')}
                    </i>
                  </span>
                  <Icon name="right" size={14} />
                </button>
              );
            })}
          </div>
          {!own.length && <p className="tx">{t('app_no_table')}</p>}
        </div>
      </div>
      {form === 'new' ? (
        <AddTable app={app.id} onClose={() => open(undefined)} />
      ) : (
        form && (
          <ModelForm model={form} onClose={() => open(undefined)} onDone={() => open(undefined)} />
        )
      )}
    </>
  );
}

function AddTable({ app, onClose }: { app: string; onClose(): void }) {
  const [name, setName] = useState('');
  const [steps, setSteps] = useState(true);
  const change = useChange(app, true);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    change.mutate(
      { do: 'table.add', name: name.trim(), steps },
      { onSuccess: () => (tell(t('table_added', { name: name.trim() })), onClose()) },
    );
  };
  return (
    <Dialog title={t('add_table')} onClose={onClose}>
      <form className="ed" onSubmit={submit}>
        <Field label={t('model_name')} help={t('add_table_tip')}>
          <input
            className="inp"
            required
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <label className="yes">
          <input type="checkbox" checked={steps} onChange={(e) => setSteps(e.target.checked)} />
          <span>{t('with_steps')}</span>
        </label>
        <FormError error={change.error} />
        <div className="row">
          <Button type="submit" kind="pri" busy={change.isPending}>
            {t('add_table')}
          </Button>
          <Button kind="gh" onClick={onClose}>
            {t('cancel')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
