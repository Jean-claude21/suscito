import { bare, Icon, IconButton, Part } from '@kete/ui';
import { useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import { useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { AddSkill } from './add.tsx';
import { type Holder, type SkillJ, useSkills } from './api.ts';
import { SkillWindow } from './skill.tsx';

/** What an agent or a team knows how to do. One opens to be read, and corrected by who may. */
export function Skills({
  to,
  held,
  inherited = [],
  help,
  may,
  page,
}: {
  /** The agent or the team it is about. */
  to: Holder;
  held: string[];
  /** Its teams: what they know, it knows. */
  inherited?: { name: string; skills: string[] }[];
  help: string;
  /** Give and take back. Who manages may, when nothing is said. */
  may?: boolean;
  page?: boolean;
}) {
  const { mayManage } = useCompany();
  const allowed = may ?? mayManage;
  const { data: skills } = useSkills();
  const [adding, add] = useState(false);
  /** One may be led straight to it. */
  const { skill: led } = useSearch({ strict: false }) as { skill?: string };
  const [open, setOpen] = useState<string | null>(page && led && held.includes(led) ? led : null);
  const seen = new Set<string>();
  const some = (ids: string[], from?: string): [SkillJ, string | undefined][] =>
    ids.flatMap((id) => {
      const skill = skills?.find((s) => s.id === id);
      if (!skill || seen.has(id)) return [];
      seen.add(id);
      return [[skill, from]];
    });
  const all = [
    ...some(held),
    ...inherited.flatMap((x) => some(x.skills, t('from_team', { name: x.name }))),
    ...some(
      (skills ?? []).filter((s) => s.everyone).map((s) => s.id),
      t('whole_company'),
    ),
  ];
  return (
    <Part
      title={t('skills')}
      count={all.length}
      level={page ? 'h2' : 'h3'}
      action={
        allowed && <IconButton small icon="plus" name={t('add_skill')} onClick={() => add(true)} />
      }
    >
      {all.length ? (
        <div className="lines">
          {all.map(([s, from]) => (
            <button key={s.id} type="button" className="line" onClick={() => setOpen(s.id)}>
              <Icon name="spark" />
              <span>
                <b>{s.name}</b>
                <i>{from ?? (s.about || bare(s.start))}</i>
              </span>
            </button>
          ))}
        </div>
      ) : (
        skills && <p className="tx">{help}</p>
      )}
      {adding && (
        <AddSkill
          to={to}
          held={held}
          onOpen={(id) => {
            add(false);
            setOpen(id);
          }}
          onClose={() => add(false)}
        />
      )}
      {open && (
        <SkillWindow
          id={open}
          to={to}
          mayTake={allowed && held.includes(open)}
          onClose={() => setOpen(null)}
        />
      )}
    </Part>
  );
}
