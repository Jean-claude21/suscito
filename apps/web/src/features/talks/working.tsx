import { comesBack } from '../cases/index.ts';
import type { Working } from '@kete/chat';
import { useEffect } from 'react';
import type { Story } from '../../shared/api.ts';
import { t, when } from '../../i18n/index.ts';
import { stepText } from '../../shared/steps.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { forget, useAtPen, useSteps, useWriting } from './steps.ts';

/** The agent at work in a talk or in one of its threads, and what it does. One speaks at a time. */
export function useWorking(story: Story | undefined, thread: string | null = null) {
  const { who } = useTeam();
  const id = story?.case.id ?? '';
  const steps = useSteps(id);
  const runs = story?.runs.filter((r) => r.thread === thread);
  const run =
    runs?.find((r) => r.state === 'running') ??
    runs?.findLast((r) => !comesBack(r) && (story!.case.agent || r.state !== 'ready' || r.must));
  const running = run?.state === 'running';
  const writing = useWriting(running ? run.id : undefined);
  const atPen = useAtPen(id);
  useEffect(() => {
    if (run && !running) forget(id, run.id);
  }, [id, run, running]);
  // A call says what it does by itself.
  if (!run || (running && run.call) || (!running && run.state !== 'ready')) return undefined;
  const agent = who(run.agent);
  const name = agent?.name ?? '';
  const face = <Face who={agent} size={28} awake={running} />;
  if (!running)
    return {
      face,
      text: run.notBefore
        ? t('waits_until', { name, at: when(run.notBefore) })
        : t('waits_machine', { name }),
    } satisfies Working;
  return {
    face,
    text: atPen
      ? t('is_writing', { name })
      : steps.length
        ? story!.case.agent
          ? stepText(steps.at(-1)!)
          : `${name} · ${stepText(steps.at(-1)!)}`
        : t('is_working', { name }),
    before: (atPen ? steps : steps.slice(0, -1)).map(stepText),
    since: run.started ?? undefined,
    said: writing,
  } satisfies Working;
}
