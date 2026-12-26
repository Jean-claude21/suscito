import { Button, IconButton, Loading, Problem, tell } from '@kete/ui';
import { useRef, useState } from 'react';
import { t } from '../../i18n/index.ts';
import { call, useCompany } from '../../shared/api.ts';
import { type AppFile, type InstalledApp, type Kind, useApps } from './api.ts';
import { Exporting } from './export.tsx';
import { Installing } from './install.tsx';
import { Removing } from './remove.tsx';

const COUNTED: Kind[] = ['agent', 'model', 'board'];

/** What works together and travels as one: installed, ready to install, or taken elsewhere. */
export function Apps() {
  const { path } = useCompany();
  const { data, error, refetch } = useApps();
  const [file, setFile] = useState<AppFile | null>(null);
  const [removing, remove] = useState<InstalledApp | null>(null);
  const [exporting, take] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  if (error) return <Problem error={error} retry={() => void refetch()} />;
  if (!data) return <Loading />;
  const choose = async (chosen: File | undefined) => {
    if (!chosen) return;
    try {
      if (chosen.size > 2 ** 20) return tell(t('error_too_large'));
      setFile(JSON.parse(await chosen.text()) as AppFile);
    } catch {
      tell(t('error_app_broken'));
    }
  };
  return (
    <>
      <p className="lead">{t('apps_tip')}</p>
      <div className="row app-do">
        <Button icon="up" onClick={() => input.current?.click()}>
          {t('app_from_file')}
        </Button>
        <Button icon="download" onClick={() => take(true)}>
          {t('app_export')}
        </Button>
        <input
          ref={input}
          type="file"
          accept=".json,application/json"
          hidden
          aria-label={t('app_from_file')}
          onChange={(e) => {
            void choose(e.target.files?.[0]);
            // The same file may be chosen again.
            e.target.value = '';
          }}
        />
      </div>
      {data.installed.length > 0 && (
        <section>
          <h2>{t('apps_installed')}</h2>
          <div className="rl">
            {data.installed.map((app) => (
              <div key={app.id} className="tl">
                <span>
                  <b>{app.name}</b>
                  <i>
                    {COUNTED.filter((kind) => app.counts[kind])
                      .map((kind) => t(`n_app_${kind}` as 'n_app_agent', { n: app.counts[kind]! }))
                      .join(', ')}
                  </i>
                </span>
                <IconButton
                  icon="trash"
                  name={t('app_remove', { name: app.name })}
                  onClick={() => remove(app)}
                />
              </div>
            ))}
          </div>
        </section>
      )}
      <section>
        <h2>{t('apps_ready')}</h2>
        <div className="rl">
          {data.ready.map((app) => (
            <div key={app.key} className="tl">
              <span>
                <b>{app.name}</b>
                <i>{app.about}</i>
              </span>
              <Button
                aria-label={t('app_see_named', { name: app.name })}
                onClick={() =>
                  void call<AppFile>('GET', `${path}/apps/ready/${app.key}`).then(setFile, tell)
                }
              >
                {t('app_see')}
              </Button>
            </div>
          ))}
        </div>
      </section>
      {file && <Installing file={file} onClose={() => setFile(null)} />}
      {exporting && <Exporting onClose={() => take(false)} />}
      {removing && <Removing app={removing} onClose={() => remove(null)} />}
    </>
  );
}
