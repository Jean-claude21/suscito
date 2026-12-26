import { Field } from '@kete/ui';
import type { TeamDefinition } from '@kete/work';
import { useState } from 'react';
import { call, type TeamJ, useDo } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, useTeam, type Who } from '../../shared/team.tsx';
import { Editing } from '../agents/index.ts';

export const useTeamSave = () =>
  useDo<{ id?: string; definition: Partial<TeamDefinition> }, TeamJ>(
    (path, input) => call('POST', `${path}/teams`, input),
    { then: ['work', 'files'], quiet: true },
  );

/** Its name, what it is for, and who is in it. */
export function TeamForm({
  team,
  onClose,
  onSaved,
}: {
  team?: TeamJ;
  onClose(): void;
  onSaved?(team: TeamJ): void;
}) {
  const { all } = useTeam();
  const was = team?.definition;
  const [name, setName] = useState(was?.name ?? '');
  const [purpose, setPurpose] = useState(was?.purpose ?? '');
  const [members, setMembers] = useState(was?.members ?? []);
  const save = useTeamSave();
  const isIn = (w: Who) => members.some((m) => m.id === w.id);
  const toggle = (w: Who) =>
    setMembers(
      isIn(w) ? members.filter((m) => m.id !== w.id) : [...members, { kind: w.kind, id: w.id }],
    );
  return (
    <Editing
      title={was?.name ?? t('new_team')}
      onClose={onClose}
      onSave={() =>
        save
          .mutateAsync({
            ...(team ? { id: team.id } : {}),
            definition: { ...was, name, purpose, members },
          })
          .then((saved) => onSaved?.(saved))
      }
    >
      <Field label={t('team_name')}>
        <input
          className="inp"
          required
          maxLength={60}
          placeholder={t('team_name_ex')}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <Field label={t('team_purpose')} help={t('team_purpose_tip')}>
        <textarea
          className="inp"
          rows={3}
          maxLength={4000}
          value={purpose}
          onChange={(e) => setPurpose(e.target.value)}
        />
      </Field>
      <fieldset className="in">
        <legend>{t('members')}</legend>
        <div className="lines">
          {all.map((w) => (
            <label key={w.id} className="line">
              <input type="checkbox" checked={isIn(w)} onChange={() => toggle(w)} />
              <Face who={w} size={26} />
              <span>
                <b>{w.name}</b>
                {w.kind === 'agent' && w.agent.definition.role && <i>{w.agent.definition.role}</i>}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    </Editing>
  );
}
