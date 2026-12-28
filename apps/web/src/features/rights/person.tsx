import { Button, Dialog, Loading } from '@kete/ui';
import { useNavigate } from '@tanstack/react-router';
import { useCompany, useRead } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import type { Level } from '../../shared/rights.ts';
import { useTeam } from '../../shared/team.tsx';
import { LevelSelect } from './level.tsx';
import { lookAs } from './look.ts';
import { type Kind, levelName, OTHERS, usePages, useSetRight } from './pages.ts';

export interface Given {
  level: Level;
  by: Kind | 'role' | 'open';
  team?: string;
  others?: boolean;
}
/** By which rule, in a few words. */
export function useBecause() {
  const { teams } = useTeam();
  return ({ by, team, others }: Given) =>
    by === 'team'
      ? t('because_team', {
          name: teams.find((g) => g.id === team)?.definition.name ?? t('team'),
        })
      : t(others ? `because_${by as 'everyone' | 'one'}_others` : `because_${by}`);
}

/** What someone sees, page by page, and why. An agent has rights as a person does. */
export function PersonRights({ id, onClose }: { id: string; onClose(): void }) {
  const { id: company, me } = useCompany();
  const { who } = useTeam();
  const { nameOf } = usePages();
  const because = useBecause();
  const set = useSetRight();
  const go = useNavigate();
  const { data } = useRead<(Given & { page: string })[]>(['rights', 'of', id], `/rights/of/${id}`);
  const one = who(id);
  if (!one) return null;
  const role = one.kind === 'person' ? one.member.role : undefined;
  /** Whoever only reads never goes further. */
  const most = (level: Level): Level => (role === 'reader' && level === 'write' ? 'read' : level);
  return (
    <Dialog title={t('what_sees', { name: one.name })} onClose={onClose}>
      {role === 'admin' ? (
        <p>{t('sees_all_tip', { name: one.name })}</p>
      ) : !data ? (
        <Loading />
      ) : (
        <div className="rights">
          {role === 'reader' && <p className="tx">{t('reader_tip', { name: one.name })}</p>}
          {data.map((given) => {
            const own = given.by === 'one' && !given.others;
            const name = nameOf(given.page);
            return (
              <div key={given.page} className="line">
                <span>
                  <b>{name}</b>
                  <i>{because(given)}</i>
                </span>
                <LevelSelect
                  page={given.page}
                  name={t('level_of', { who: one.name, name })}
                  value={own || (given.page === OTHERS && given.by === 'one') ? given.level : null}
                  usual={own ? t('no_rule') : levelName(most(given.level))}
                  onChange={(level) =>
                    set.mutate({ who: { kind: 'one', id }, page: given.page, level })
                  }
                />
              </div>
            );
          })}
          {role && id !== me.id && (
            <div className="row">
              <Button
                icon="eye"
                onClick={async () => {
                  // Away from what only one who manages reads, before looking as someone else.
                  await go({ to: '/c/$company/today', params: { company } });
                  lookAs(company, { company, id, name: one.name, role });
                }}
              >
                {t('see_as', { name: one.name })}
              </Button>
              <span className="tx">{t('see_as_tip')}</span>
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}
