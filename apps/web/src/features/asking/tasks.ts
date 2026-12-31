import type { Task } from '@kete/views';
import { call, type CaseJ, useCompany, useDo } from '../../shared/api.ts';
import type { OpenApp } from '../../shared/apps.ts';
import { type Shown, pageShown } from '../../shared/pointing.ts';
import { drafts } from '../../shared/keep.ts';
import { useTeam } from '../../shared/team.tsx';
import { asking } from './store.ts';

/** Where what one writes beside an application is kept until it leaves. */
export const draftOf = (app: string) => `ask:${app}`;

/** Whom one asks in this application, and for each task. Nobody: there is nothing to ask here. */
export function useAskers(app: OpenApp | undefined) {
  const { agents } = useTeam();
  const { mayWork } = useCompany();
  const agent = (id: string | null | undefined) => agents.find((a) => a.id === id);
  const holder = mayWork ? agent(app?.holder) : undefined;
  return {
    holder,
    of: (task: Pick<Task, 'agent'>) => (mayWork ? (agent(task.agent) ?? holder) : undefined),
  };
}

/** Asks what is ready: at once, or once the person has completed it. */
export function useAsk(app: OpenApp) {
  const askers = useAskers(app);
  const begin = useDo<{ agent: string; text: string; pointed: Shown | undefined }, CaseJ>(
    (path, { agent, ...said }) =>
      call('POST', `${path}/talks`, { with: [{ kind: 'agent', id: agent }], ...said }),
    { then: ['cases'] },
  );
  return async (task: Task, at?: Shown) => {
    const to = askers.of(task);
    if (!to) return;
    if (task.wait) {
      drafts.write(draftOf(app.id), task.say);
      return asking.open(app.id, to.id, { at });
    }
    const page = pageShown();
    asking.open(app.id, to.id, { leaving: true });
    try {
      const { id } = await begin.mutateAsync({ agent: to.id, text: task.say, pointed: at ?? page });
      asking.change(app.id, { talk: id, told: JSON.stringify(page), leaving: false });
    } catch {
      // Why was said. The words are still there, to be sent again.
      drafts.write(draftOf(app.id), task.say);
      asking.change(app.id, { at, leaving: false });
    }
  };
}
