// A new goal: a sentence, then all of it to read again.
import { Button, FormError, Loading, PageHead } from '@kete/ui';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { type FormEvent, useState } from 'react';
import { call, useCompany, useDo } from '../../shared/api.ts';
import { type Key, t } from '../../i18n/index.ts';
import { useTeam } from '../../shared/team.tsx';
import { type Begun, GoalForm } from './form.tsx';
import { useGoals } from './data.ts';
import { Back } from './kit.tsx';
import { useMyPlaces } from './list.tsx';

export interface NewSearch {
  /** `team:<id>` or `project:<id>`. */
  in?: string;
  /** From the sentence it has now. */
  old?: true;
}
const LIKE: [Key, Key][] = [
  ['goal_like_1', 'goal_like_1_said'],
  ['goal_like_2', 'goal_like_2_said'],
  ['goal_like_3', 'goal_like_3_said'],
];

/** Once all is known: what a team wrote is taken as it was found, and kept while it is replaced. */
export function NewGoal() {
  const { loaded } = useTeam();
  const { data } = useGoals();
  return loaded && data ? <Fresh /> : <Loading />;
}

function Fresh() {
  const { id: company, me } = useCompany();
  const { in: place, old } = useSearch({ strict: false }) as NewSearch;
  const { teams, work } = useTeam();
  const places = useMyPlaces();
  const go = useNavigate();
  const [kind, id] = place?.split(':') ?? [];
  const [written] = useState(
    () =>
      old &&
      (kind === 'team' ? teams : work!.projects).find((o) => o.id === id)?.definition.objective,
  );
  const [said, setSaid] = useState('');
  const [begun, begin] = useState<Begun | null>(null);
  const draft = useDo<void, Begun>(
    (path) => call('POST', `${path}/drafts`, { what: 'goal', said }),
    { quiet: true },
  );
  if (!places.length)
    return (
      <>
        <PageHead title={t('new_goal')} back={<Back />} />
        <div className="empty">
          <p>{t('no_goals_yours')}</p>
        </div>
      </>
    );
  const back = () => void go({ to: '/c/$company/objectives', params: { company } });
  if (written)
    return (
      <GoalForm
        place={place}
        follows={kind === 'team'}
        begun={{
          text: written.text,
          unit: written.unit,
          target: written.target ?? null,
          by: written.by ?? null,
          from: written.now,
        }}
        onBack={back}
      />
    );
  if (begun || !me.sorts)
    return <GoalForm place={place} begun={begun ?? {}} onBack={begun ? () => begin(null) : back} />;
  const propose = (e: FormEvent) => {
    e.preventDefault();
    if (said.trim().length > 2) draft.mutate(undefined, { onSuccess: begin });
  };
  return (
    <>
      <PageHead title={t('new_goal')} back={<Back />} />
      <div className="sc">
        <form className="gl-ask" onSubmit={propose}>
          <h2 id="say-goal">{t('goal_say')}</h2>
          <p className="tx">{t('goal_say_tip')}</p>
          <textarea
            className="inp"
            rows={3}
            maxLength={2000}
            aria-labelledby="say-goal"
            value={said}
            disabled={draft.isPending}
            onChange={(e) => setSaid(e.target.value)}
          />
          <FormError error={draft.error} />
          <Button type="submit" kind="pri" busy={draft.isPending} disabled={said.trim().length < 3}>
            {t(draft.isPending ? 'goal_drafting' : 'goal_propose')}
          </Button>
          <p className="tx gl-ex">
            {t('goal_like')}
            {LIKE.map(([name, sentence]) => (
              <button key={name} type="button" className="lnk" onClick={() => setSaid(t(sentence))}>
                {t(name)}
              </button>
            ))}
          </p>
          <Button kind="gh" onClick={() => begin({})}>
            {t('goal_alone')}
          </Button>
        </form>
      </div>
    </>
  );
}
