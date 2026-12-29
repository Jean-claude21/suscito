import type { Task } from '@kete/views';
import { Button, Dialog, Field, FormError, IconButton, tell } from '@kete/ui';
import { type FormEvent, useState } from 'react';
import { call, useDo, useModels } from '../../shared/api.ts';
import type { OpenApp } from '../../shared/apps.ts';
import { t } from '../../i18n/index.ts';
import { useTeam } from '../../shared/team.tsx';

/** As the server takes them. */
const MOST = 8;

/** What is ready to be asked about a table: changed together, kept at once. */
export function TasksForm({
  app,
  model,
  onClose,
}: {
  app: OpenApp;
  model: string;
  onClose(): void;
}) {
  const { agents } = useTeam();
  const { data: models = [] } = useModels();
  const [tasks, set] = useState(() => app.tasks.filter((task) => task.model === model));
  const save = useDo<Task[]>(
    (path, tasks) =>
      call('POST', `${path}/apps/${app.id}/change`, { do: 'tasks.set', model, tasks }),
    { then: ['menu', 'app'], quiet: true },
  );
  const change = (id: string, more: Partial<Task>) =>
    set((all) => all.map((task) => (task.id === id ? { ...task, ...more } : task)));
  const holder = agents.find((a) => a.id === app.holder);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(tasks, { onSuccess: () => (tell(t('saved')), onClose()) });
  };
  return (
    <Dialog
      title={t('tasks_of', { name: models.find((m) => m.id === model)?.name ?? '' })}
      onClose={onClose}
    >
      <form className="ed" onSubmit={submit}>
        {!tasks.length && <p className="tx">{t('tasks_tip')}</p>}
        {tasks.map((task, i) => (
          <fieldset key={task.id} className="tsk1">
            <legend className="sr">{task.name || t('task_n', { n: i + 1 })}</legend>
            <Field label={t('task_name')}>
              <input
                className="inp"
                required
                maxLength={60}
                autoFocus={!task.name}
                value={task.name}
                onChange={(e) => change(task.id, { name: e.target.value })}
              />
            </Field>
            <Field label={t('task_say')}>
              <textarea
                className="inp"
                required
                rows={3}
                maxLength={2000}
                value={task.say}
                onChange={(e) => change(task.id, { say: e.target.value })}
              />
            </Field>
            <div className="row">
              <select
                className="inp"
                aria-label={t('task_agent')}
                value={task.agent ?? ''}
                required={!holder}
                onChange={(e) => change(task.id, { agent: e.target.value || null })}
              >
                <option value="">
                  {holder ? t('task_holder', { name: holder.name }) : t('task_whom')}
                </option>
                {agents
                  .filter((a) => a.id !== holder?.id)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
              </select>
              <label className="yes">
                <input
                  type="checkbox"
                  checked={task.wait}
                  onChange={(e) => change(task.id, { wait: e.target.checked })}
                />
                {t('task_wait')}
              </label>
              <IconButton
                icon="trash"
                className="end"
                name={t('remove_named', { name: task.name || t('task_n', { n: i + 1 }) })}
                onClick={() => set((all) => all.filter((x) => x.id !== task.id))}
              />
            </div>
          </fieldset>
        ))}
        {tasks.length < MOST && (
          <div className="row">
            <Button
              icon="plus"
              onClick={() =>
                set((all) => [
                  ...all,
                  { id: crypto.randomUUID(), model, name: '', say: '', agent: null, wait: false },
                ])
              }
            >
              {t('add_task')}
            </Button>
          </div>
        )}
        <FormError error={save.error} />
        <div className="row">
          <Button type="submit" kind="pri" busy={save.isPending}>
            {t('save')}
          </Button>
          <Button kind="gh" onClick={onClose}>
            {t('cancel')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
