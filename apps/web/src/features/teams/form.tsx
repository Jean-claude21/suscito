import { Field } from '@kete/ui';
import type { TeamDefinition } from '@kete/work';
import { useState } from 'react';
import { call, type TeamJ, useCompany, useDo } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, useTeam, type Who } from '../../shared/team.tsx';
import { Editing } from '../agents/index.ts';

/** Whether a team is this one, or depends on it from near or far. */
export const isUnder = (teams: TeamJ[], id: string | null, top: string): boolean =>
  !!id && (id === top || isUnder(teams, teams.find((g) => g.id === id)?.parent ?? null, top));

export const useTeamSave = () =>
  useDo<{ id?: string; definition: Partial<TeamDefinition>; parent?: string | null }, TeamJ>(
    (path, input) => call('POST', `${path}/teams`, input),
    { then: ['work', 'files'], quiet: true },
  );

/** Its name, what it is for, the team above it, who is in it and who leads. */
export function TeamForm({
  team,
  onClose,
  onSaved,
}: {
  team?: TeamJ;
  onClose(): void;
  onSaved?(team: TeamJ): void;
}) {
  const { all, teams } = useTeam();
  const { mayManage } = useCompany();
  const was = team?.definition;
  const [name, setName] = useState(was?.name ?? '');
  const [purpose, setPurpose] = useState(was?.purpose ?? '');
  const [members, setMembers] = useState(was?.members ?? []);
  const [parent, setParent] = useState(team?.parent ?? '');
  const [lead, setLead] = useState(was?.lead ?? '');
  const above = team ? teams.filter((g) => !isUnder(teams, g.id, team.id)) : teams;
  const save = useTeamSave();
  const isIn = (w: { id: string }) => members.some((m) => m.id === w.id);
  const toggle = (w: Who) =>
    setMembers(
      isIn(w) ? members.filter((m) => m.id !== w.id) : [...members, { kind: w.kind, id: w.id }],
    );
  return (
    <Editing
      may
      title={was?.name ?? t('new_team')}
      onClose={onClose}
      onSave={() =>
        save
          .mutateAsync({
            ...(team ? { id: team.id } : {}),
            parent: parent || null,
            definition: {
              ...was,
              name,
              purpose,
              members,
              lead: isIn({ id: lead }) ? lead : null,
              // Who goes leaves their roles, which wait for someone else.
              roles: (was?.roles ?? []).map((r) =>
                r.who && isIn({ id: r.who }) ? r : { ...r, who: null },
              ),
            },
          })
          .then((saved) => onSaved?.(saved))
      }
    >
      <Field label={t('team_name')}>
        <input
          className="inp"
          required
          maxLength={60}
          disabled={!mayManage}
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
      {!mayManage && <p className="tx">{t('lead_tip')}</p>}
      {mayManage && above.length > 0 && (
        <Field label={t('team_above')} help={t('team_above_tip')}>
          <select className="inp" value={parent} onChange={(e) => setParent(e.target.value)}>
            <option value="">{t('no_team_above')}</option>
            {above.map((g) => (
              <option key={g.id} value={g.id}>
                {g.definition.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      {mayManage && (
        <fieldset className="in">
          <legend>{t('members')}</legend>
          <div className="lines">
            {all.map((w) => (
              <label key={w.id} className="line">
                <input type="checkbox" checked={isIn(w)} onChange={() => toggle(w)} />
                <Face who={w} size={26} />
                <span>
                  <b>{w.name}</b>
                  {w.kind === 'agent' && w.agent.definition.role && (
                    <i>{w.agent.definition.role}</i>
                  )}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {mayManage && members.length > 0 && (
        <Field label={t('leads')}>
          <select
            className="inp"
            value={isIn({ id: lead }) ? lead : ''}
            onChange={(e) => setLead(e.target.value)}
          >
            <option value="">{t('no_lead')}</option>
            {all.filter(isIn).map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </Field>
      )}
    </Editing>
  );
}
