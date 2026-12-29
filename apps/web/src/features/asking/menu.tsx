// Whom to ask, on the page itself: a button for the page, the face of the agent on each block.
import { type Choice, Icon, Menu } from '@kete/ui';
import { useState } from 'react';
import { useCompany } from '../../shared/api.ts';
import { type OpenApp, useAppHere } from '../../shared/apps.ts';
import type { Shown } from '../../shared/pointing.ts';
import { Face } from '../../shared/team.tsx';
import { t } from '../../i18n/index.ts';
import { asking, useAsking } from './store.ts';
import { useAsk, useAskers } from './tasks.ts';
import { TasksForm } from './tasks-form.tsx';

/** Opens the agent of the application beside the page, or closes it. */
export function AskButton({ app }: { app: OpenApp }) {
  const { holder } = useAskers(app);
  const open = !!useAsking(app.id);
  if (!holder) return null;
  const name = t('ask_named', { name: holder.name });
  return (
    <button
      type="button"
      className={`btn ask1 ${open ? 'on' : ''}`}
      aria-label={name}
      aria-expanded={open}
      onClick={() => (open ? asking.close(app.id) : asking.open(app.id, holder.id))}
    >
      <Icon name="spark" size={15} />
      <span>{name}</span>
    </button>
  );
}
/** The same, on a page that may be out of any application. */
export function AskHere() {
  const { app } = useAppHere();
  return app ? <AskButton app={app} /> : null;
}

/** On one block: what is ready to be asked about it, then anything else. */
export function BlockAsk({ model, at }: { model: string; at: Shown }) {
  const { app } = useAppHere();
  return app ? <OnBlock app={app} model={model} at={at} /> : null;
}
function OnBlock({ app, model, at }: { app: OpenApp; model: string; at: Shown }) {
  const { mayManage } = useCompany();
  const askers = useAskers(app);
  const ask = useAsk(app);
  const [setting, set] = useState(false);
  const tasks = app.tasks.filter((task) => task.model === model && askers.of(task));
  const face = askers.holder ?? (tasks[0] && askers.of(tasks[0]));
  if (!face) return null;
  const choices: Choice[] = [
    ...tasks.map((task) => ({
      icon: 'spark' as const,
      text: task.name,
      onClick: () => void ask(task, at),
    })),
    {
      icon: 'chat',
      text: t('ask_else'),
      onClick: () => asking.open(app.id, face.id, { at }),
    },
    ...(mayManage
      ? [{ icon: 'sliders' as const, text: t('change_tasks'), onClick: () => set(true) }]
      : []),
  ];
  return (
    <>
      <Menu
        name={t('ask_about', { name: face.name, what: at.label })}
        face={<Face who={face} size={22} awake />}
        choices={choices}
      />
      {setting && <TasksForm app={app} model={model} onClose={() => set(false)} />}
    </>
  );
}
