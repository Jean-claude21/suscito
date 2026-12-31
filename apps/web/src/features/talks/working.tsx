import { comesBack } from '../cases/index.ts';
import type { Working } from '@kete/chat';
import { useEffect } from 'react';
import { type SaidJ, type Story, useCompany } from '../../shared/api.ts';
import { t, when } from '../../i18n/index.ts';
import { stepText } from '../../shared/steps.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { useStop } from './mending.tsx';
import { forget, useAtPen, useSteps, useWriting } from './steps.ts';

/** The agent at work in a talk or in one of its threads, and what it does. One speaks at a time. */
export function useWorking(
  story: Story | undefined,
  thread: string | null = null,
  /** What is said already where it is shown. */
  messages: SaidJ[] = story?.messages ?? [],
) {
  const { who, work } = useTeam();
  const { mayWork } = useCompany();
  const id = story?.case.id ?? '';
  const stop = useStop(id);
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
  const onStop =
    mayWork && !run.attribution && !stop.isPending ? () => stop.mutate(run.id) : undefined;
  if (!running)
    return {
      face,
      onStop,
      text: run.notBefore
        ? t('waits_until', { name, at: when(run.notBefore) })
        : t(work?.capped.includes(run.agent ?? '') ? 'waits_cap' : 'waits_machine', { name }),
    } satisfies Working;
  return {
    face,
    onStop,
    text: atPen
      ? t('is_writing', { name })
      : steps.length
        ? story!.case.agent
          ? stepText(steps.at(-1)!)
          : `${name} · ${stepText(steps.at(-1)!)}`
        : t('is_working', { name }),
    before: (atPen ? steps : steps.slice(0, -1)).map(stepText),
    since: run.started ?? undefined,
    // Said already, while the rest is still being read: never twice on the page.
    said: messages.some((m) => m.run === run.id && m.text.trim() === writing?.trim())
      ? undefined
      : writing,
  } satisfies Working;
}
