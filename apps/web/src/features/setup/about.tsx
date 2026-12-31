import { Button, CopyLine, Dialog, Field, Icon, type IconName, tell } from '@kete/ui';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useCompany, useModels } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { useTeam } from '../../shared/team.tsx';
import { aloneAt } from '../../shared/alone.ts';
import { useChange, useGone, type WholeApp } from './api.ts';
import { Exporting } from './export.tsx';
import { KeptInput } from './kept-input.tsx';
import { RemovingAll } from './remove-all.tsx';
import { Head } from './setup.tsx';

const LOOKS: IconName[] = [
  'box',
  'chart',
  'columns',
  'table',
  'calendar',
  'users',
  'file',
  'mail',
  'image',
  'flag',
  'folder',
  'phone',
  'globe',
  'star',
  'check',
  'horn',
];

export function About({ app }: { app: WholeApp }) {
  const { id: company } = useCompany();
  const { agents } = useTeam();
  const change = useChange(app.id);
  const [doing, act] = useState<'file' | 'remove' | 'all' | null>(null);
  const close = () => act(null);
  return (
    <>
      <Head app={app} title={t('settings')} />
      <div className="sc">
        <div className="col w">
          <div className="ed">
            <Field label={t('called')}>
              <KeptInput
                required
                maxLength={60}
                value={app.name}
                onKeep={(name) => change.mutate({ do: 'app.set', name })}
              />
            </Field>
            <Field label={t('app_about')} help={t('app_about_tip')}>
              <KeptInput
                maxLength={200}
                value={app.about}
                onKeep={(about) => change.mutate({ do: 'app.set', about })}
              />
            </Field>
            <fieldset>
              <legend>{t('icon')}</legend>
              <div className="looks">
                {LOOKS.map((icon, i) => (
                  <button
                    key={icon}
                    type="button"
                    className={icon === app.icon ? 'on' : ''}
                    aria-pressed={icon === app.icon}
                    aria-label={t('icon_n', { n: i + 1 })}
                    onClick={() => change.mutate({ do: 'app.set', icon })}
                  >
                    <Icon name={icon} size={20} />
                  </button>
                ))}
              </div>
            </fieldset>
            <Field label={t('app_holder')} help={t('app_holder_tip')}>
              <select
                className="inp"
                value={app.holder ?? ''}
                onChange={(e) => change.mutate({ do: 'app.set', holder: e.target.value || null })}
              >
                <option value="">{t('nobody')}</option>
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <h2>{t('app_link')}</h2>
          <p className="tx">{t('app_link_tip')}</p>
          <CopyLine name={t('app_link')} value={location.origin + aloneAt(company, app.id)} />
          <h2>{t('app_take')}</h2>
          <p className="tx">{t('app_take_tip')}</p>
          <Button icon="download" onClick={() => act('file')}>
            {t('app_save')}
          </Button>
          <h2>{t('app_away')}</h2>
          <p className="tx">{t('app_away_tip')}</p>
          <Button icon="trash" onClick={() => act('remove')}>
            {t('app_away_do')}
          </Button>
        </div>
      </div>
      {doing === 'file' && <Exporting app={app} onClose={close} />}
      {doing === 'remove' && <TakingAway app={app} onAll={() => act('all')} onClose={close} />}
      {doing === 'all' && <RemovingAll app={app} onClose={close} />}
    </>
  );
}

/** What goes and what stays, said before; and one gesture brings it back. */
function TakingAway({ app, onAll, onClose }: { app: WholeApp; onAll(): void; onClose(): void }) {
  const { id: company } = useCompany();
  const { data: models = [] } = useModels();
  const gone = useGone(app.id);
  const go = useNavigate();
  // One leaves first: what is taken away is no longer there to be read.
  const away = async () => {
    onClose();
    await go({ to: '/c/$company/apps', params: { company } });
    await gone.mutateAsync(true);
    tell(t('app_is_away', { name: app.name }), () => gone.mutate(false));
  };
  return (
    <Dialog title={t('app_remove', { name: app.name })} onClose={onClose}>
      <div className="goes1">
        <section>
          <h3>{t('app_goes')}</h3>
          <ul>
            {app.pages.map((p) => (
              <li key={p.id}>{t('page_named', { name: p.name })}</li>
            ))}
          </ul>
        </section>
        <section>
          <h3>{t('app_stays')}</h3>
          <ul>
            {app.models.map((id) => (
              <li key={id}>
                {t('table_with', {
                  name: models.find((m) => m.id === id)?.name ?? '',
                  n: app.records[id] ?? 0,
                })}
              </li>
            ))}
            <li>{t('app_stays_rest')}</li>
          </ul>
        </section>
      </div>
      <div className="row">
        <Button kind="pri" onClick={() => void away().catch(() => {})}>
          {t('app_away_do')}
        </Button>
        <Button onClick={onClose}>{t('cancel')}</Button>
        {app.made.length > 0 && (
          <Button kind="gh" className="end" onClick={onAll}>
            {t('app_away_all')}
          </Button>
        )}
      </div>
    </Dialog>
  );
}
