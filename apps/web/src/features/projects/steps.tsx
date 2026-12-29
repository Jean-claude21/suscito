import { Field, IconButton, longDay, Part } from '@kete/ui';
import type { ProjectDefinition } from '@kete/work';
import { useState } from 'react';
import { call, type ProjectJ, useCompany, useDo } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { Editing } from '../../shared/editing.tsx';

type Step = ProjectDefinition['steps'][number];
export type SaveProject = (next: Partial<ProjectDefinition>) => Promise<unknown>;

/** What is to be done, in order. Whoever has a step says it is done. */
export function Steps({
  project,
  may,
  save,
}: {
  project: ProjectJ;
  may: boolean;
  save: SaveProject;
}) {
  const { me, mayWork } = useCompany();
  const { who } = useTeam();
  const [open, setOpen] = useState<Step | 'new' | null>(null);
  const { steps } = project.definition;
  const tick = useDo<{ step: string; done: boolean }>(
    (path, { step, done }) => call('PUT', `${path}/projects/${project.id}/steps/${step}`, { done }),
    { then: ['work'] },
  );
  const next = steps.find((s) => !s.done);
  return (
    <Part
      level="h2"
      title={t('steps')}
      action={
        may && <IconButton small icon="plus" name={t('add_step')} onClick={() => setOpen('new')} />
      }
    >
      <p className="tx">
        {!steps.length
          ? t('no_step')
          : next
            ? `${t('steps_done', { n: steps.length - steps.filter((s) => !s.done).length, all: steps.length })} ${t('next_step', { name: next.name })}`
            : t('all_steps_done')}
      </p>
      <ul className="prj-s">
        {steps.map((s) => {
          const holder = who(s.who);
          const mine = mayWork && (may || s.who === me.id);
          // Shown as it was asked, while it is being written.
          const sent = tick.isPending && tick.variables.step === s.id;
          const done = sent ? tick.variables.done : s.done;
          return (
            <li key={s.id} className={done ? 'done' : ''}>
              <label>
                <input
                  type="checkbox"
                  checked={done}
                  disabled={!mine || tick.isPending}
                  onChange={() => tick.mutate({ step: s.id, done: !s.done })}
                />
                <span>
                  <b>{s.name}</b>
                  <i>
                    {[holder?.name ?? t('step_free'), s.by && t('aim_by', { day: longDay(s.by) })]
                      .filter(Boolean)
                      .join(', ')}
                  </i>
                </span>
              </label>
              {holder && <Face who={holder} size={24} />}
              {may && (
                <IconButton
                  small
                  icon="pen"
                  name={t('change_named', { name: s.name })}
                  onClick={() => setOpen(s)}
                />
              )}
            </li>
          );
        })}
      </ul>
      {open && (
        <StepForm
          step={open === 'new' ? undefined : open}
          project={project}
          save={save}
          onClose={() => setOpen(null)}
        />
      )}
    </Part>
  );
}

function StepForm({
  step,
  project,
  save,
  onClose,
}: {
  step: Step | undefined;
  project: ProjectJ;
  save: SaveProject;
  onClose(): void;
}) {
  const { who: whoIs } = useTeam();
  const { steps, members } = project.definition;
  const [name, setName] = useState(step?.name ?? '');
  const [who, setWho] = useState(step?.who ?? '');
  const [by, setBy] = useState(step?.by ?? '');
  const at = step ? steps.findIndex((s) => s.id === step.id) : steps.length;
  const [place, setPlace] = useState(at);
  const others = steps.filter((s) => s.id !== step?.id);
  return (
    <Editing
      may
      title={step?.name ?? t('new_step')}
      ready={!!name.trim()}
      onClose={onClose}
      onSave={() => {
        const next = {
          id: step?.id ?? crypto.randomUUID(),
          name,
          who: who || null,
          done: step?.done ?? false,
          ...(by && { by }),
        };
        return save({ steps: [...others.slice(0, place), next, ...others.slice(place)] });
      }}
      onRemove={step && (() => save({ steps: others }))}
    >
      <Field label={t('step_name')}>
        <input
          className="inp"
          required
          maxLength={160}
          placeholder={t('step_name_ex')}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <Field label={t('step_who')}>
        <select className="inp" value={who} onChange={(e) => setWho(e.target.value)}>
          <option value="">{t('step_free')}</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {whoIs(m.id)?.name ?? t('someone_gone')}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t('step_by')}>
        <input className="inp" type="date" value={by} onChange={(e) => setBy(e.target.value)} />
      </Field>
      {others.length > 0 && (
        <Field label={t('step_place')}>
          <select className="inp" value={place} onChange={(e) => setPlace(Number(e.target.value))}>
            <option value={0}>{t('step_first')}</option>
            {others.map((s, i) => (
              <option key={s.id} value={i + 1}>
                {t('step_after', { name: s.name })}
              </option>
            ))}
          </select>
        </Field>
      )}
    </Editing>
  );
}
