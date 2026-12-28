import { Field } from '@kete/ui';
import type { ProjectDefinition } from '@kete/work';
import { useState } from 'react';
import { call, type ProjectJ, useDo } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, useTeam, type Who } from '../../shared/team.tsx';
import { Editing } from '../agents/index.ts';
import { AimFields, useAim } from '../teams/index.ts';

export const useProjectSave = () =>
  useDo<{ id?: string; definition: ProjectDefinition }, ProjectJ>(
    (path, input) => call('POST', `${path}/projects`, input),
    { then: ['work'], quiet: true },
  );

/** What is aimed at, and who takes part. The steps are written on its page. */
export function ProjectForm({
  project,
  onClose,
  onSaved,
}: {
  project?: ProjectJ;
  onClose(): void;
  onSaved?(project: ProjectJ): void;
}) {
  const { all, placeText } = useTeam();
  const was = project?.definition;
  const [name, setName] = useState(was?.name ?? '');
  const [why, setWhy] = useState(was?.why ?? '');
  const [members, setMembers] = useState(was?.members ?? []);
  const [lead, setLead] = useState(was?.lead ?? '');
  const { aim, ...fields } = useAim(was?.objective ?? null);
  const save = useProjectSave();
  const isIn = (id: string | null) => members.some((m) => m.id === id);
  const toggle = (w: Who) =>
    setMembers(
      isIn(w.id)
        ? members.filter((m) => m.id !== w.id)
        : [...members, { kind: w.kind, id: w.id, part: '' }],
    );
  const put = async () => {
    const saved = await save.mutateAsync({
      ...(project && { id: project.id }),
      definition: {
        name,
        why,
        objective: aim!,
        members,
        lead: isIn(lead) ? lead : null,
        // Who goes leaves their steps, which wait for someone else.
        steps: (was?.steps ?? []).map((s) => (isIn(s.who) ? s : { ...s, who: null })),
        ended: was?.ended ?? false,
      },
    });
    onSaved?.(saved);
  };
  return (
    <Editing
      may
      title={was?.name ?? t('new_project')}
      ready={!!name.trim() && !!aim}
      onClose={onClose}
      onSave={put}
    >
      <Field label={t('project_name')}>
        <input
          className="inp"
          required
          maxLength={60}
          placeholder={t('project_name_ex')}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <AimFields {...fields} label={t('project_aim')} />
      <Field label={t('project_why')}>
        <textarea
          className="inp"
          rows={2}
          maxLength={4000}
          value={why}
          onChange={(e) => setWhy(e.target.value)}
        />
      </Field>
      <fieldset className="in">
        <legend>{t('project_who')}</legend>
        <p className="tx">{t('project_who_tip')}</p>
        <div className="lines">
          {all.map((w) => (
            <div key={w.id} className="prj-m">
              <label className="line">
                <input type="checkbox" checked={isIn(w.id)} onChange={() => toggle(w)} />
                <Face who={w} size={26} />
                <span>
                  <b>{w.name}</b>
                  {placeText(w.id) && <i>{placeText(w.id)}</i>}
                </span>
              </label>
              {isIn(w.id) && (
                <input
                  className="inp"
                  maxLength={120}
                  aria-label={t('part_of', { name: w.name })}
                  placeholder={t('part_ex')}
                  value={members.find((m) => m.id === w.id)!.part}
                  onChange={(e) =>
                    setMembers(
                      members.map((m) => (m.id === w.id ? { ...m, part: e.target.value } : m)),
                    )
                  }
                />
              )}
            </div>
          ))}
        </div>
      </fieldset>
      {members.length > 0 && (
        <Field label={t('leads')} help={t('project_lead_tip')}>
          <select
            className="inp"
            value={isIn(lead) ? lead : ''}
            onChange={(e) => setLead(e.target.value)}
          >
            <option value="">{t('no_lead')}</option>
            {all
              .filter((w) => isIn(w.id))
              .map((w) => (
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
