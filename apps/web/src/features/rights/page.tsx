import { Dialog, Icon } from '@kete/ui';
import { t } from '../../i18n/index.ts';
import type { Level } from '../../shared/rights.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { LevelSelect } from './level.tsx';
import { type Kind, levelName, OTHERS, type Rule, usePages, useSetRight } from './pages.ts';

/** Who sees this page: everyone, then each team, then those who are apart. Kept as it is chosen. */
export function PageRights({
  page,
  rules,
  onClose,
}: {
  page: string;
  rules: Rule[];
  onClose(): void;
}) {
  const { nameOf } = usePages();
  const { teams, all, who } = useTeam();
  const set = useSetRight();
  const name = nameOf(page);
  const its = (kind: Kind, id = '', at = page) =>
    rules.find((r) => r.kind === kind && r.id === id && r.page === at)?.level ?? null;
  const change = (kind: Kind, id: string, level: Level | null) =>
    set.mutate({ who: { kind, id }, page, level });
  const others = its('everyone', '', OTHERS) ?? 'write';
  const apart = rules.filter((r) => r.kind === 'one' && r.page === page && who(r.id));
  const left = all.filter(
    (w) => !apart.some((r) => r.id === w.id) && !(w.kind === 'person' && w.member.role === 'admin'),
  );
  return (
    <Dialog title={t('who_sees', { name })} onClose={onClose}>
      <div className="rights">
        <div className="line">
          <Icon name="globe" size={20} />
          <b>{t('everyone')}</b>
          <LevelSelect
            page={page}
            name={t('level_of', { who: t('everyone'), name })}
            value={its('everyone') ?? (page === OTHERS ? 'write' : null)}
            usual={page === OTHERS ? undefined : t('as_others', { level: levelName(others) })}
            onChange={(level) => change('everyone', '', level)}
          />
        </div>
        {page !== OTHERS && teams.length > 0 && (
          <section>
            <h3>{t('by_team')}</h3>
            {teams.map((g) => (
              <div key={g.id} className="line">
                <Icon name="users" size={20} />
                <b>{g.definition.name}</b>
                <LevelSelect
                  page={page}
                  name={t('level_of', { who: g.definition.name, name })}
                  value={its('team', g.id)}
                  usual={t('like_everyone')}
                  onChange={(level) => change('team', g.id, level)}
                />
              </div>
            ))}
          </section>
        )}
        <section>
          <h3>{t('apart')}</h3>
          {apart.map((r) => {
            const w = who(r.id)!;
            return (
              <div key={r.id} className="line">
                <Face who={w} size={26} />
                <b>{w.name}</b>
                <LevelSelect
                  page={page}
                  name={t('level_of', { who: w.name, name })}
                  value={r.level}
                  usual={t('no_rule')}
                  onChange={(level) => change('one', r.id, level)}
                />
              </div>
            );
          })}
          <select
            className="inp"
            aria-label={t('give_rule')}
            value=""
            onChange={(e) => change('one', e.target.value, 'read')}
          >
            <option value="">{t('give_rule')}</option>
            {left.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </section>
        <p className="tx">{t('who_sees_tip')}</p>
      </div>
    </Dialog>
  );
}
