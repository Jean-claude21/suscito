import { Button, Dialog, FormError, Loading, tell } from '@kete/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { t } from '../../i18n/index.ts';
import { call, useCompany, useDo } from '../../shared/api.ts';
import type { AppFile, Look, Reused } from './api.ts';

/** What would be made, all of it, before anything is. */
export function Installing({ file, onClose }: { file: AppFile; onClose(): void }) {
  const { id, path } = useCompany();
  const [reused, reuse] = useState<Reused>({});
  const look = useQuery({
    queryKey: [id, 'apps', 'look', file, reused],
    queryFn: () => call<Look>('POST', `${path}/apps/look`, { file, reused }),
    placeholderData: keepPreviousData,
    retry: false,
  });
  const install = useDo<void>((path) => call('POST', `${path}/apps`, { file, reused }), {
    then: ['apps', 'work', 'models', 'views', 'boards'],
    quiet: true,
  });
  const seen = look.data;
  const alone = seen?.models.some((m) => m.fits.length > 0);
  return (
    <Dialog title={seen?.name ?? t('app')} onClose={onClose}>
      {!seen && (look.error ? <FormError error={look.error} /> : <Loading />)}
      {seen && (
        <>
          {seen.about && <p className="tx">{seen.about}</p>}
          <Contents look={seen}>
            {alone &&
              seen.models
                .filter((m) => m.fits.length > 0)
                .map((m) => (
                  <label key={m.id} className="reu">
                    <span>
                      {t('app_reuse', { name: file.models.find((x) => x.id === m.id)!.name })}
                    </span>
                    <select
                      className="inp"
                      value={reused[m.id] ?? ''}
                      onChange={({ target: { value } }) => {
                        const { [m.id]: was, ...rest } = reused;
                        if (value !== was) reuse(value ? { ...rest, [m.id]: value } : rest);
                      }}
                    >
                      <option value="">{t('app_new_model')}</option>
                      {m.fits.map((f) => (
                        <option key={f.id} value={f.id}>
                          {t('app_use_model', { name: f.name })}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
          </Contents>
          <p className="tx">{t('app_asks_first')}</p>
          <FormError error={install.error ?? look.error} />
          <div className="row">
            <Button
              kind="pri"
              busy={install.isPending}
              disabled={look.isError || look.isPlaceholderData}
              onClick={() =>
                install.mutate(undefined, {
                  onSuccess: () => {
                    tell(t('app_installed', { name: seen.name }));
                    onClose();
                  },
                })
              }
            >
              {t('app_install')}
            </Button>
            <Button onClick={onClose}>{t('cancel')}</Button>
          </div>
        </>
      )}
    </Dialog>
  );
}

/** What an application holds, in words. */
export function Contents({ look, children }: { look: Look; children?: React.ReactNode }) {
  const shown = [...look.boards, ...look.views.map((v) => v.name)];
  return (
    <dl className="roles app-in">
      {look.agents.length > 0 && (
        <div>
          <dt>{t('app_kind_agent')}</dt>
          <dd>
            {look.agents.map((a) => (
              <p key={a.name}>
                <b>{a.name}</b> {a.role} <i>· {t(`app_level_${a.level}`)}</i>
              </p>
            ))}
          </dd>
        </div>
      )}
      {look.attributions.length > 0 && (
        <div>
          <dt>{t('app_kind_attribution')}</dt>
          <dd>
            {look.attributions.map((a) => (
              <p key={a.name}>
                <b>{a.name}</b> {a.holder ?? t('you')} {a.paused && <i>· {t('app_paused')}</i>}
              </p>
            ))}
          </dd>
        </div>
      )}
      {look.models.length > 0 && (
        <div>
          <dt>{t('app_kind_model')}</dt>
          <dd>
            {look.models.map((m) => (
              <p key={m.id}>
                <b>{m.name}</b> {m.reused ? <i>{t('app_here')}</i> : m.fields.join(', ')}
              </p>
            ))}
            {children}
          </dd>
        </div>
      )}
      {shown.length > 0 && (
        <div>
          <dt>{t('app_kind_view')}</dt>
          <dd>{shown.join(', ')}</dd>
        </div>
      )}
      {look.skills.length > 0 && (
        <div>
          <dt>{t('skills')}</dt>
          <dd>{look.skills.join(', ')}</dd>
        </div>
      )}
      {look.teams.length > 0 && (
        <div>
          <dt>{t('app_kind_team')}</dt>
          <dd>{look.teams.join(', ')}</dd>
        </div>
      )}
    </dl>
  );
}
