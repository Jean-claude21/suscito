// What is ready to be asked about a table: words anyone sends in one gesture, in their own name.
import { sees } from '@kete/base';
import { KeteError, type Scoped } from '@kete/core';
import { MOST_TASKS, Task } from '@kete/views';
import { z } from 'zod';
import type { Engine } from '../../engine.ts';
import type { AppRow } from './pages.ts';

/** All of those of one table, in their order. */
export const TasksSet = z.object({
  do: z.literal('tasks.set'),
  model: z.uuid(),
  tasks: z.array(Task.omit({ model: true })).max(MOST_TASKS),
});

export async function setTasks(
  tx: Scoped,
  { base, work }: Engine,
  app: Pick<AppRow, 'id' | 'holder' | 'tasks'>,
  { model, tasks }: z.infer<typeof TasksSet>,
) {
  if (!(await base.models(tx, { level: 'manage' })).some((m) => m.id === model))
    throw new KeteError('model_unknown', 404);
  for (const id of new Set(tasks.map((task) => task.agent ?? app.holder))) {
    if (!id) throw new KeteError('task_no_agent', 409);
    const agent = await work.agent(tx, id);
    // It would answer that it sees nothing there.
    if (!sees(await work.accessTogether(tx, agent, null), model))
      throw new KeteError('agent_blind', 409, { name: agent.definition.name });
  }
  const others = app.tasks.filter((task) => task.model !== model);
  await tx.query('update apps set tasks = $2 where id = $1', [
    app.id,
    JSON.stringify([...others, ...tasks.map((task) => ({ ...task, model }))]),
  ]);
}
