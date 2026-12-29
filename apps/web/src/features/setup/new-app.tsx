// A new application: a sentence, one that is ready, or a file. It is read before it exists.
import { Button, FormError, Icon, isIcon, PageHead, tell } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { type FormEvent, useState } from 'react';
import { call, useCompany, useDo } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { type AppFile, useReadyApps } from './api.ts';
import { Reviewing } from './review.tsx';
import { NotYours } from './setup.tsx';

export function NewApp() {
  const { id: company, path, mayManage, me } = useCompany();
  const [file, setFile] = useState<AppFile | null>(null);
  // Kept while one reads the proposal: coming back, one says it otherwise.
  const [said, setSaid] = useState('');
  const { data } = useReadyApps();
  const draft = useDo<void, AppFile>(
    (path) => call('POST', `${path}/drafts`, { what: 'app', said }),
    {
      quiet: true,
    },
  );
  if (!mayManage) return <NotYours title={t('new_app')} />;
  if (file) return <Reviewing file={file} onBack={() => setFile(null)} />;
  const propose = (e: FormEvent) => {
    e.preventDefault();
    if (said.trim().length > 2) draft.mutate(undefined, { onSuccess: setFile });
  };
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
      <PageHead
        title={t('new_app')}
        back={
          <Link
            className="ib"
            to="/c/$company/apps"
            params={{ company }}
            aria-label={t('nav_apps')}
          >
            <Icon name="left" />
          </Link>
        }
      />
      <div className="sc">
        <div className="col w new1">
          {me.sorts ? (
            <form className="ed" onSubmit={propose}>
              <h2 id="say-app">{t('what_to_follow')}</h2>
              <textarea
                className="inp"
                rows={3}
                maxLength={2000}
                aria-labelledby="say-app"
                placeholder={t('what_to_follow_ex')}
                value={said}
                disabled={draft.isPending}
                onChange={(e) => setSaid(e.target.value)}
              />
              <FormError error={draft.error} />
              <Button
                type="submit"
                kind="pri"
                busy={draft.isPending}
                disabled={said.trim().length < 3}
              >
                {t(draft.isPending ? 'app_drafting' : 'propose_app')}
              </Button>
            </form>
          ) : (
            <p className="note">{t('app_draft_off')}</p>
          )}
          <h2>{t('from_ready')}</h2>
          <div className="lines1">
            {data?.ready.map((app) => (
              <button
                key={app.key}
                type="button"
                className="ln1"
                onClick={() =>
                  void call<AppFile>('GET', `${path}/apps/ready/${app.key}`).then(setFile, tell)
                }
              >
                <Icon name={isIcon(app.icon) ? app.icon : 'box'} />
                <span>
                  <b>{app.name}</b>
                  <i>{app.about}</i>
                </span>
                <Icon name="right" size={14} />
              </button>
            ))}
          </div>
          <h2>{t('from_file')}</h2>
          <p className="tx">{t('from_file_tip')}</p>
          <label className="btn pick1">
            <Icon name="up" size={15} />
            <span>{t('app_from_file')}</span>
            <input
              type="file"
              className="sr"
              accept=".json,application/json"
              onChange={(e) => {
                void choose(e.target.files?.[0]);
                // The same file may be chosen again.
                e.target.value = '';
              }}
            />
          </label>
        </div>
      </div>
    </>
  );
}
