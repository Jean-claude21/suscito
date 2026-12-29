// Goals, what is tried for them, what is decided together, what was learned: one head for the four.
import { PageHead, Seg } from '@kete/ui';
import { useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';

const TABS = {
  now: '/c/$company/objectives',
  bets: '/c/$company/objectives/bets',
  review: '/c/$company/objectives/review',
  learnt: '/c/$company/objectives/learnt',
} as const;

export function GoalsHead({ tab, children }: { tab: keyof typeof TABS; children?: ReactNode }) {
  const { id: company } = useCompany();
  const go = useNavigate();
  return (
    <PageHead title={t('nav_goals')}>
      <Seg
        name={t('nav_goals')}
        value={tab}
        onChange={(next) => void go({ to: TABS[next], params: { company } })}
        options={[
          ['now', t('goals_now')],
          ['bets', t('bets')],
          ['review', t('goal_review')],
          ['learnt', t('goals_learnt')],
        ]}
      />
      {children}
    </PageHead>
  );
}
