import { Button, Loading, Problem, Sure, tell } from '@kete/ui';
import { useState } from 'react';
import { call, useCompany, useDo } from '../../shared/api.ts';
import { useTakeAway } from '../../shared/take-away.ts';
import { Editing } from '../../shared/editing.tsx';
import { t } from '../../i18n/index.ts';
import { useTeam } from '../../shared/team.tsx';
import { Documents } from '../files/index.ts';
import { give, type Holder, holdersOf, useMayShape, useSkill, type WholeSkill } from './api.ts';
import { type Draft, Holders, SkillFields } from './fields.tsx';
import { Past } from './past.tsx';
import { Went } from './went.tsx';

interface Opened {
  /** Where it was opened from. */
  to: Holder;
  /** Whether it may be taken back from there. */
  mayTake: boolean;
  onClose(): void;
}
/** One skill: read by all, corrected once for all who have it. */
export function SkillWindow({ id, ...rest }: Opened & { id: string }) {
  const { data, error, refetch } = useSkill(id);
  const team = useTeam();
  if (error) return <Problem error={error} retry={() => void refetch()} />;
  if (!data || !team.loaded) return <Loading />;
  return <One key={id} skill={data} {...rest} />;
}

function One({ skill, to, mayTake, onClose }: Opened & { skill: WholeSkill }) {
  const { path } = useCompany();
  const team = useTeam();
  const may = useMayShape()(skill, team);
  // As it was when it opened: only what is changed here is changed.
  const [was] = useState(() => holdersOf(skill, team));
  const [draft, setDraft] = useState<Draft>({
    name: skill.name,
    about: skill.about,
    text: skill.text,
  });
  /** What someone else writes meanwhile is not lost. */
  const [opened] = useState(skill.version);
  const [holders, setHolders] = useState(was);
  const [removing, remove] = useState(false);
  const save = useDo<void>(
    async () => {
      const { id, origin } = skill;
      await call('POST', `${path}/skills`, { id, origin, expect: opened, ...draft });
      for (const h of holders) if (!was.includes(h)) await give(path, skill.id, h, true);
      for (const h of was) if (!holders.includes(h)) await give(path, skill.id, h, false);
    },
    { then: ['skills', 'work'], quiet: true },
  );
  const take = useDo<void>(() => give(path, skill.id, to, false), { then: ['work'] });
  const gone = useTakeAway(
    (path) => call('DELETE', `${path}/skills/${skill.id}`),
    ['work', 'skills'],
    () => onClose(),
  );
  return (
    <>
      <Editing
        wide
        title={skill.name}
        may={may}
        onClose={onClose}
        onSave={() => save.mutateAsync()}
        after={
          <>
            {skill.origin && (
              <p className="tx">
                {t('comes_from')}{' '}
                <a className="lnk" href={skill.origin} target="_blank" rel="noreferrer">
                  {skill.origin.replace(/^https:\/\//, '')}
                </a>
              </p>
            )}
            {(may || skill.documents.length > 0) && (
              <Documents place={`skill:${skill.id}`} may={may} help={t('skill_documents_tip')} />
            )}
            <Past skill={skill} may={may} onBack={onClose} />
            {!may && mayTake && (
              <Button
                onClick={() =>
                  take.mutate(undefined, {
                    onSuccess: () => {
                      tell(t('taken_back'));
                      onClose();
                    },
                  })
                }
              >
                {t('take_back')}
              </Button>
            )}
          </>
        }
        end={
          <Button kind="gh" className="end" onClick={() => remove(true)}>
            {t('delete')}
          </Button>
        }
      >
        <Went skill={skill} />
        <SkillFields value={draft} onChange={setDraft} />
        <Holders value={holders} onChange={setHolders} />
      </Editing>
      {removing && (
        <Sure
          title={t('delete_skill', { name: skill.name })}
          text={t('delete_skill_tip', { n: holdersOf(skill, team).length })}
          action={t('delete')}
          onClose={() => remove(false)}
          onYes={gone}
        />
      )}
    </>
  );
}
