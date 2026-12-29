import { Icon, IconButton, tell } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { useCompany, useModels } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { useChange, type WholeApp } from './api.ts';
import { Drawing } from './drawings.tsx';
import { KeptInput } from './kept-input.tsx';
import { Head } from './setup.tsx';

/** The menu of an application, in its order: what each page is for, and what it shows. */
export function Pages({ app }: { app: WholeApp }) {
  const { id: company } = useCompany();
  const { data: models = [] } = useModels();
  const change = useChange(app.id);
  const { pages } = app;
  const last = pages.filter((p) => !p.out).length < 2;
  const move = (at: number, by: number) => {
    const next = pages.map((p) => p.id);
    next.splice(at + by, 0, ...next.splice(at, 1));
    change.mutate({ do: 'page.order', pages: next });
  };
  const remove = (page: string) =>
    change.mutate(
      { do: 'page.remove', page },
      {
        onSuccess: () => tell(t('page_removed'), () => change.mutate({ do: 'page.back', page })),
      },
    );
  return (
    <>
      <Head app={app} title={t('app_pages')}>
        <Link
          className="btn pri"
          to="/c/$company/setup/$app/$what"
          params={{ company, app: app.id, what: 'page' }}
        >
          <Icon name="plus" size={15} />
          <span>{t('add_page')}</span>
        </Link>
      </Head>
      <div className="sc">
        <div className="col w">
          <p className="lead">{t('pages_tip', { name: app.name })}</p>
          <ul className="pgs1">
            {pages.map((p, at) => {
              const table = models.find((m) => m.id === p.model)?.name;
              return (
                <li key={p.id} className={p.out ? 'offr' : ''}>
                  <Drawing aim={p.aim} />
                  <span className="pg-n">
                    <KeptInput
                      aria-label={t('name_of_page', { name: p.name })}
                      required
                      maxLength={60}
                      value={p.name}
                      onKeep={(name) => change.mutate({ do: 'page.set', page: p.id, name })}
                    />
                    <i className={p.lost ? 'gone1' : ''}>
                      {p.lost
                        ? t('page_lost')
                        : [
                            t(table ? `aim_${p.aim}` : `aim_${p.aim}_tip`),
                            ...(table ? [t('of_table', { name: table })] : []),
                            ...(p.out ? [t('out_of_menu')] : []),
                          ].join(' · ')}
                    </i>
                  </span>
                  <span className="pg-a">
                    <IconButton
                      small
                      icon="up"
                      name={t('up_named', { name: p.name })}
                      disabled={at === 0 || change.isPending}
                      onClick={() => move(at, -1)}
                    />
                    <IconButton
                      small
                      icon="down"
                      name={t('down_named', { name: p.name })}
                      disabled={at === pages.length - 1 || change.isPending}
                      onClick={() => move(at, 1)}
                    />
                    <IconButton
                      small
                      icon="eye"
                      name={t(p.out ? 'put_in_menu' : 'put_out_of_menu', { name: p.name })}
                      aria-pressed={p.out}
                      disabled={(!p.out && last) || change.isPending}
                      onClick={() => change.mutate({ do: 'page.set', page: p.id, out: !p.out })}
                    />
                    <IconButton
                      small
                      icon="trash"
                      name={t('remove_page', { name: p.name })}
                      disabled={(!p.out && last) || change.isPending}
                      onClick={() => remove(p.id)}
                    />
                    {!p.lost && (
                      <Link
                        className="btn"
                        to="/c/$company/apps/$app/$page"
                        params={{ company, app: app.id, page: p.id }}
                        aria-label={t('open_named', { name: p.name })}
                      >
                        {t('open')}
                      </Link>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
          {!pages.length && <p className="tx">{t('app_no_page')}</p>}
        </div>
      </div>
    </>
  );
}
