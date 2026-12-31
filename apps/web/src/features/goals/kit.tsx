import { Icon, longDay } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { figure, type GoalJ, kindOf, leadsTo, runs, stateOf, target } from './data.ts';

export function StateTag({ of }: { of: GoalJ }) {
  const { word, icon, tone } = stateOf(of);
  return (
    <span className={`gl-s ${tone && `gl-${tone}`}`}>
      <Icon name={icon} size={14} />
      {word}
    </span>
  );
}

/** How much of the way is done, and where one should be today. */
export function Reach({ of }: { of: GoalJ }) {
  const { definition: d, now, standing } = of;
  const done = Math.round(standing.done * 100);
  return (
    <div className="gl-r">
      <div
        className="gl-t"
        role="progressbar"
        aria-label={d.text}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={done}
      >
        {done > 0 && <i style={{ width: `${done}%` }} />}
        {runs(of) && <em style={{ left: `${standing.due * 100}%` }} />}
      </div>
      <span className="tx">
        <b className="num">{figure(now, d.unit)}</b> {target(d)}
        {runs(of) &&
          standing.expected !== null &&
          `, ${t('goal_expected', { n: figure(standing.expected, d.unit) })}`}
      </span>
    </div>
  );
}

export function GoalLink({
  id,
  className = 'lnk',
  children,
}: {
  id: string;
  className?: string;
  children: ReactNode;
}) {
  const { id: company } = useCompany();
  return (
    <Link className={className} to="/c/$company/objectives/$goal" params={{ company, goal: id }}>
      {children}
    </Link>
  );
}

/** Goals, each on its line. */
export function GoalList({ of }: { of: GoalJ[] }) {
  const { who } = useTeam();
  return (
    <ul className="gl-l">
      {of.map((g) => {
        const owner = who(g.definition.owner);
        const holds = owner ? t('goal_held_by', { name: owner.name }) : t('goal_nobody');
        return (
          <li key={g.id}>
            <GoalLink id={g.id} className="gl-row">
              <span className="gl-n">
                <b>{g.definition.text}</b>
                <i>
                  {kindOf(g.definition)}, {t('aim_by', { day: longDay(g.definition.by) })}
                </i>
              </span>
              <Reach of={g} />
              <span className="gl-e">
                <StateTag of={g} />
                <i>{leadsTo(g)}</i>
              </span>
              <span className="gl-w" title={holds}>
                <Face who={owner} size={26} />
                <span className="sr">{holds}</span>
              </span>
            </GoalLink>
          </li>
        );
      })}
    </ul>
  );
}

/** To the goal, or to all of them. */
export const Back = ({ to }: { to?: string }) => {
  const { id: company } = useCompany();
  const name = t(to ? 'back_to_goal' : 'back_to_goals');
  return (
    <Link
      className="ib"
      to={to ? '/c/$company/objectives/$goal' : '/c/$company/objectives'}
      params={{ company, ...(to && { goal: to }) } as { company: string; goal: string }}
      aria-label={name}
      title={name}
    >
      <Icon name="left" />
    </Link>
  );
};
