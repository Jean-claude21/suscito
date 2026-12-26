import { Conversation, type Item, type Working } from '@kete/chat';
import { Loading, Problem } from '@kete/ui';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { type ReactNode, useEffect, useState } from 'react';
import {
  call,
  cardOf,
  type CaseJ,
  type Story,
  useCompany,
  useDo,
  useSend,
  useStory,
} from '../../shared/api.ts';
import { has, t, when } from '../../i18n/index.ts';
import { drafts } from '../../shared/keep.ts';
import { RequestCard } from '../requests/index.ts';
import { forget, useSteps } from './steps.ts';
import { actionName, Face, type Who, useTeam } from '../../shared/team.tsx';

/** What a tool does, for the person who watches. */
function stepText(tool: string): string {
  const key = `step_${tool}`;
  if (has(key)) return t(key);
  return tool.startsWith('act_') ? actionName(tool.slice(4)) : t('step_other');
}

/** The words of a composer, kept on this device until they leave. */
export const kept = (key: string) => ({
  draft: drafts.read(key),
  onDraft: (text: string) => drafts.write(key, text),
});

/** One conversation with an agent, whole: used wherever one is opened. */
export function TalkRoom({ id }: { id: string }) {
  const { path, mayWork, me } = useCompany();
  const { who, nameOf } = useTeam();
  const { data: story, error, refetch } = useStory(id);
  const steps = useSteps(id);
  const send = useSend();
  const say = useDo<{ text: string; files: string[] }>(
    (at, said) => call('POST', `${at}/cases/${id}/say`, said),
    { then: ['case', 'cases'] },
  );
  const run = story?.runs.at(-1);
  const running = run?.state === 'running';
  useEffect(() => {
    if (run && !running) forget(id);
  }, [id, run, running]);
  // An address may name a message, by itself or by the run that said it. Shown, it leaves the address.
  const { message } = useSearch({ strict: false }) as { message?: string };
  const [show, setShow] = useState<{ id: string }>();
  const go = useNavigate();
  useEffect(() => {
    if (!message || !story) return;
    const found = story.messages.find((m) => m.id === message || m.run === message);
    if (found) setShow({ id: found.id });
    void go({
      to: '.',
      search: (now: { message?: string }) => ({ ...now, message: undefined }),
      replace: true,
    });
  }, [message, story]);
  if (error) return <Problem error={error} retry={() => void refetch()} />;
  if (!story) return <Loading />;
  const agent = who(story.case.agent);
  const name = agent?.name ?? '';

  let working: Working | undefined;
  if (run && (running || run.state === 'ready')) {
    const face = <Face who={agent} size={28} awake={running} />;
    working = running
      ? {
          face,
          text: steps.length ? stepText(steps.at(-1)!) : t('is_working', { name }),
          before: steps.slice(0, -1).map(stepText),
          since: run.started ?? undefined,
        }
      : {
          face,
          text: run.notBefore
            ? t('waits_until', { name, at: when(run.notBefore) })
            : t('waits_machine', { name }),
        };
  }
  return (
    <Conversation
      items={itemsOf(story)}
      working={working}
      show={show}
      composer={
        mayWork && agent
          ? {
              ...kept(`talk:${id}`),
              placeholder: t('write_to', { name }),
              busy: say.isPending,
              onSend: say.mutateAsync,
              upload: send,
            }
          : undefined
      }
    />
  );

  /** What was said and what was asked, in the order it happened. */
  function itemsOf({ messages, requests, files }: Story): Item[] {
    const filesOn = (kind: string, at: string | null) =>
      files
        .filter((f) => f.on.some((p) => p.kind === kind && p.id === at))
        .map((f) => cardOf(path, f));
    return [
      ...messages.map((m): Item => ({
        kind: 'said',
        id: m.id,
        at: m.at,
        by: {
          id: m.actor.id,
          name: nameOf(m.actor),
          face: <Face who={who(m.actor.id)} size={28} awake />,
        },
        mine: m.actor.id === me.id,
        text: m.text,
        files: [...filesOn('message', m.id), ...(m.run ? filesOn('run', m.run) : [])],
      })),
      ...requests.map((ask): Item => ({
        kind: 'placed',
        id: ask.id,
        at: ask.at,
        node: <RequestCard ask={ask} open={ask.state === 'open'} inCase />,
      })),
    ].sort((a, b) => a.at.localeCompare(b.at));
  }
}

/** A conversation that begins with its first message. */
export function NewRoom({
  agent,
  empty,
  onOpen,
}: {
  agent: Who & { kind: 'agent' };
  empty: ReactNode;
  onOpen(id: string): void;
}) {
  const { mayWork } = useCompany();
  const send = useSend();
  const open = useDo<{ text: string; files: string[] }, CaseJ>(
    (path, said) => call('POST', `${path}/talks`, { agent: agent.id, ...said }),
    { then: ['cases'] },
  );
  return (
    <Conversation
      items={[]}
      empty={empty}
      composer={
        mayWork
          ? {
              ...kept(`talk:new:${agent.id}`),
              placeholder: t('write_to', { name: agent.name }),
              busy: open.isPending,
              onSend: (said) => open.mutateAsync(said).then((c) => onOpen(c.id)),
              upload: send,
            }
          : undefined
      }
    />
  );
}
