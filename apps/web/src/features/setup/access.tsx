// Who works in an application. Rights stand on its tables: here they are given all at once.
import { Icon, Loading } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { call, useCompany, useDo, useModels } from '../../shared/api.ts';
import type { Level } from '../../shared/rights.ts';
import { t } from '../../i18n/index.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { type Kind, levelName, OTHERS, PageRights, type Rule, useRules } from '../rights/index.ts';
import type { WholeApp } from './api.ts';
import { Head } from './setup.tsx';

const LEVELS: Level[] = ['write', 'read', 'mine', 'none'];
interface Who {
  kind: Kind;
  id: string;
}

/** The same level on each of these tables; `mixed` when it depends on which. */
export function levelOver(rules: Rule[], who: Who, models: string[]): Level | null | 'mixed' {
  const all = models.map(
    (page) =>
      rules.find((r) => r.kind === who.kind && r.id === who.id && r.page === page)?.level ?? null,
  );
  return new Set(all).size > 1 ? 'mixed' : (all[0] ?? null);
}

export function Access({ app }: { app: WholeApp }) {
  const { id: company } = useCompany();
  const { data: rules } = useRules();
  const { data: models = [] } = useModels();
  const { teams, all, who } = useTeam();
  const [detail, show] = useState<string>();
  const set = useDo<{ who: Who; level: Level | null }>(
    async (path, { who, level }) => {
      for (const page of app.models) await call('PUT', `${path}/rights`, { who, page, level });
    },
    { then: ['rights', 'menu'] },
  );
  if (!rules) return <Loading />;
  const usual = rules.find((r) => r.kind === 'everyone' && r.page === OTHERS)?.level ?? 'write';
  const apart = [
    ...new Set(rules.flatMap((r) => (r.kind === 'one' && app.models.includes(r.page) ? r.id : []))),
  ].flatMap((id) => who(id) ?? []);
  const left = all.filter(
    (w) => !apart.includes(w) && !(w.kind === 'person' && w.member.role === 'admin'),
  );
  const line = (one: Who, face: ReactNode, name: string, none: string) => {
    const now = levelOver(rules, one, app.models);
    return (
      <div key={one.id} className="line">
        {face}
        <b>{name}</b>
        <select
          className="inp"
          aria-label={t('level_of', { who: name, name: app.name })}
          value={now ?? ''}
          disabled={set.isPending}
          onChange={(e) =>
            set.mutate({ who: one, level: (e.target.value || null) as Level | null })
          }
        >
          {now === 'mixed' && <option value="mixed">{t('by_table_level')}</option>}
          <option value="">{none}</option>
          {LEVELS.map((level) => (
            <option key={level} value={level}>
              {levelName(level)}
            </option>
          ))}
        </select>
      </div>
    );
  };
  return (
    <>
      <Head app={app} title={t('app_access')}>
        <Link
          className="btn"
          to="/c/$company/administration"
          params={{ company }}
          search={{ show: 'members' }}
        >
          <Icon name="users" size={15} />
          <span>{t('invite_or_see_as')}</span>
        </Link>
      </Head>
      <div className="sc">
        <div className="col w">
          <p className="lead">{t('access_tip')}</p>
          {!app.models.length ? (
            <p className="tx">{t('app_no_table')}</p>
          ) : (
            <>
              <div className="rights">
                {line(
                  { kind: 'everyone', id: '' },
                  <Icon name="globe" size={20} />,
                  t('everyone'),
                  t('as_others', { level: levelName(usual) }),
                )}
                {teams.length > 0 && (
                  <section>
                    <h3>{t('by_team')}</h3>
                    {teams.map((g) =>
                      line(
                        { kind: 'team', id: g.id },
                        <Icon name="users" size={20} />,
                        g.definition.name,
                        t('like_everyone'),
                      ),
                    )}
                  </section>
                )}
                <section>
                  <h3>{t('apart')}</h3>
                  {apart.map((w) =>
                    line(
                      { kind: 'one', id: w.id },
                      <Face who={w} size={26} />,
                      w.name,
                      t('no_rule'),
                    ),
                  )}
                  {left.length > 0 && (
                    <select
                      className="inp"
                      aria-label={t('give_rule')}
                      value=""
                      disabled={set.isPending}
                      onChange={(e) =>
                        set.mutate({ who: { kind: 'one', id: e.target.value }, level: 'write' })
                      }
                    >
                      <option value="">{t('give_access')}</option>
                      {left.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                  )}
                </section>
              </div>
              <h2>{t('table_by_table')}</h2>
              <p className="tx">{t('table_by_table_tip')}</p>
              <div className="lines1">
                {app.models.map((id) => (
                  <button key={id} type="button" className="ln1" onClick={() => show(id)}>
                    <Icon name="table" />
                    <span>
                      <b>{models.find((m) => m.id === id)?.name}</b>
                      <i>
                        {t('seen_on', {
                          pages: app.pages
                            .filter((p) => p.model === id)
                            .map((p) => p.name)
                            .join(', '),
                        })}
                      </i>
                    </span>
                    <Icon name="right" size={14} />
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
      {detail && <PageRights page={detail} rules={rules} onClose={() => show(undefined)} />}
    </>
  );
}
