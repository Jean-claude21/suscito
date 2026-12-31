// Goals where they live: on the page of a team, of a project, of someone.
import { Icon, Part } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { useTeam } from '../../shared/team.tsx';
import { useGoals } from './data.ts';
import { GoalList } from './kit.tsx';
import { GoalLine } from './list.tsx';

type PlaceIs = { kind: 'team' | 'project'; id: string };
/** Those set there, as far as whoever looks sees them. Undefined until it is known. */
export function useGoalsIn({ kind, id }: PlaceIs) {
  const { data } = useGoals();
  return data?.goals.filter((g) => g.place.kind === kind && g.place.id === id);
}

export function SetGoal({ of, old, may }: { of: PlaceIs; old?: boolean; may: boolean }) {
  const { id: company } = useCompany();
  if (!may) return null;
  return (
    <Link
      className="btn"
      to="/c/$company/objectives/new"
      params={{ company }}
      search={{ in: `${of.kind}:${of.id}`, ...(old && { old: true as const }) }}
    >
      {t(old ? 'goal_follow' : 'set_objective')}
    </Link>
  );
}

/** All of them, with a way to add one. */
export function GoalsIn({ of, may, title }: { of: PlaceIs; may: boolean; title: string }) {
  const all = useGoalsIn(of);
  const { id: company } = useCompany();
  if (!all?.length) return null;
  return (
    <Part
      level="h2"
      title={title}
      action={
        may && (
          <Link
            className="ib sm"
            to="/c/$company/objectives/new"
            params={{ company }}
            search={{ in: `${of.kind}:${of.id}` }}
            aria-label={t('new_goal')}
            title={t('new_goal')}
          >
            <Icon name="plus" size={14} />
          </Link>
        )
      }
    >
      <div className="gl">
        <GoalList of={[...all].sort((a, b) => Number(a.paused) - Number(b.paused))} />
      </div>
    </Part>
  );
}

/** What someone answers for; for an agent, what its teams and its projects want. */
export function GoalsOf({ id, page }: { id: string; page?: boolean }) {
  const { who, placesOf, projectsOf } = useTeam();
  const { data } = useGoals();
  const agent = who(id)?.kind === 'agent';
  const places = new Set([
    ...placesOf(id).map((p) => p.team.id),
    ...projectsOf(id).map((p) => p.project.id),
  ]);
  const of = (data?.goals ?? []).filter(
    (g) =>
      !g.paused &&
      (agent ? g.place.kind === 'company' || places.has(g.place.id) : g.definition.owner === id),
  );
  if (!of.length) return null;
  return (
    <Part level={page ? 'h2' : 'h3'} title={t(agent ? 'goals_of_its_teams' : 'goals_answered_for')}>
      <div className="lines gl-me">
        {of.map((g) => (
          <GoalLine key={g.id} of={g} />
        ))}
      </div>
    </Part>
  );
}
