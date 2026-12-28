// Who sees what: page by page, or someone by someone; and what would really happen.
import { Icon, Loading } from '@kete/ui';
import { useState } from 'react';
import { t } from '../../i18n/index.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { Check } from './check.tsx';
import { PageRights } from './page.tsx';
import { PersonRights } from './person.tsx';
import { CASES, levelName, OTHERS, type Rule, usePages, useRules } from './pages.ts';

export function Rights() {
  const { data: rules } = useRules();
  const { pages, nameOf, loaded } = usePages();
  const team = useTeam();
  const [page, setPage] = useState<string | null>(null);
  const [someone, setSomeone] = useState<string | null>(null);
  if (!rules || !loaded || !team.loaded) return <Loading />;
  const set = (id: string) => rules.filter((r) => r.kind === 'one' && r.id === id);
  return (
    <>
      <p className="lead">{t('rights_tip')}</p>
      <h2>{t('by_page')}</h2>
      <div className="rl">
        {[...pages.map((p) => p.id), OTHERS].map((id) => (
          <button key={id} type="button" className="tl" onClick={() => setPage(id)}>
            <Icon name={id === CASES ? 'folder' : id === OTHERS ? 'more' : 'table'} />
            <span>
              <b>{nameOf(id)}</b>
              <i>{said(id, rules, (t) => team.teams.find((g) => g.id === t)?.definition.name)}</i>
            </span>
            <Icon name="right" size={14} />
          </button>
        ))}
      </div>
      <Check />
      <h2>{t('by_person')}</h2>
      <div className="rl">
        {team.all.map((w) => (
          <button key={w.id} type="button" className="tl" onClick={() => setSomeone(w.id)}>
            <Face who={w} size={30} />
            <span>
              <b>{w.name}</b>
              <i>
                {w.kind === 'person' && w.member.role === 'admin'
                  ? t('sees_all')
                  : set(w.id).length
                    ? t('own_rules', { n: set(w.id).length })
                    : team.placeText(w.id) || t('as_everyone')}
              </i>
            </span>
            <Icon name="right" size={14} />
          </button>
        ))}
      </div>
      {page && <PageRights page={page} rules={rules} onClose={() => setPage(null)} />}
      {someone && <PersonRights id={someone} onClose={() => setSomeone(null)} />}
    </>
  );
}

/** Who sees a page, in one line. */
function said(page: string, rules: Rule[], team: (id: string) => string | undefined): string {
  const its = rules.filter((r) => r.page === page);
  const all = its.find((r) => r.kind === 'everyone');
  const ones = its.filter((r) => r.kind === 'one').length;
  const usual = rules.some((r) => r.kind === 'everyone' && r.page === OTHERS) && page !== OTHERS;
  return [
    all || !usual
      ? t('everyone_has', { level: levelName(all?.level ?? 'write').toLowerCase() })
      : t('as_other_pages'),
    ...its.flatMap((r) => {
      const name = r.kind === 'team' && team(r.id);
      return name ? [t('team_has', { name, level: levelName(r.level).toLowerCase() })] : [];
    }),
    ...(ones ? [t('n_apart', { n: ones })] : []),
  ].join(' · ');
}
