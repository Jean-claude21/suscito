import { comesBack, Return } from '../cases/index.ts';
import { Conversation, type Item, type Working } from '@kete/chat';
import { Loading, Problem } from '@kete/ui';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import {
  type AskJ,
  call,
  cardOf,
  type Story,
  useCompany,
  useDo,
  useSend,
  useStory,
} from '../../shared/api.ts';
import { t, when } from '../../i18n/index.ts';
import { stepText } from '../../shared/steps.ts';
import { drafts } from '../../shared/keep.ts';
import { BriefingAwaited, Judge } from '../briefings/index.ts';
import { Called, sayInCall, useCall, useDictation } from '../calls/index.ts';
import { Aside } from '../rights/index.ts';
import { PieceShown, RequestCard } from '../requests/index.ts';
import { Hint, isSorted, Sorted, Why } from './route.tsx';
import { forget, useAtPen, useSteps, useWriting } from './steps.ts';
import { Face, moodText, useTeam, type Who } from '../../shared/team.tsx';
import { useTalkAs } from '../../shared/talks.tsx';

/** The words of a composer, kept on this device until they leave. */
export const kept = (key: string) => ({
  draft: drafts.read(key),
  onDraft: (text: string) => drafts.write(key, text),
});

/** Reading is being there, with the page before one's eyes. */
function useSeen(story: Story | undefined, me: string | undefined) {
  const id = story?.case.id;
  const last = story?.messages.at(-1)?.position ?? 0;
  const read = story?.case.members.find((m) => m.id === me)?.seen;
  const tell = useDo<void>((path) => call('POST', `${path}/cases/${id}/seen`), { quiet: true });
  useEffect(() => {
    if (read === undefined || read >= last) return;
    const look = () => document.visibilityState === 'visible' && tell.mutate();
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [id, last, read]);
}

/** What was asked: whole while it waits, then in a line that opens again. */
function Recalled({ ask }: { ask: AskJ }) {
  const [open, setOpen] = useState(false);
  if (ask.state === 'open') return <RequestCard ask={ask} open inCase />;
  return <RequestCard ask={ask} open={open} onToggle={() => setOpen(!open)} inCase />;
}

/** Those one may name where one writes. */
export const named = (who: Who[], placeText: (id: string) => string) =>
  who.map((w) => ({
    id: w.id,
    name: w.name,
    note: placeText(w.id) || (w.kind === 'agent' && w.agent.definition.role) || moodText(w),
    face: <Face who={w} size={26} />,
  }));

/** One conversation, whole: used wherever one is opened. */
export function TalkRoom({ id }: { id: string }) {
  const { path, mayWork, me, seeing } = useCompany();
  const { who, nameOf, all, placesOf, placeText } = useTeam();
  /** With several, what each does is said beside their name. */
  const roleOf = (id: string) =>
    placesOf(id)
      .flatMap((p) => p.roles)
      .join(', ');
  const as = useTalkAs();
  const { data: story, error, refetch } = useStory(id);
  const steps = useSteps(id);
  const send = useSend();
  const say = useDo<{ text: string; files: string[] }>(
    (at, said) => call('POST', `${at}/cases/${id}/say`, said),
    { then: ['case', 'cases'] },
  );
  useSeen(story, seeing ? undefined : me.id);
  // What is written during a call is said in it.
  const on = useCall();
  const inCall = on?.talk === id && !!on.since;
  const dictate = useDictation();
  // Several agents may have something to say: one speaks at a time.
  const run =
    story?.runs.find((r) => r.state === 'running') ??
    story?.runs.findLast(
      (r) => !comesBack(r) && (story.case.agent || r.state !== 'ready' || r.must),
    );
  const running = run?.state === 'running';
  const writing = useWriting(running ? run.id : undefined);
  const atPen = useAtPen(id);
  useEffect(() => {
    if (run && !running) forget(id, run.id);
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
  const talk = as(story.case);
  const agent = who(run?.agent ?? story.case.agent);
  const name = agent?.name ?? '';
  const alone = !!story.case.agent || talk.kind === 'person';
  const title = story.case.agent ? (who(story.case.agent)?.name ?? '') : talk.name;
  // Whoever it was with alone may have left.
  const reached = !alone || talk.others.length > 0;
  // On a record, whoever is named comes in: anyone may be.
  const present = alone
    ? []
    : named(story.case.record ? all.filter((w) => w.id !== me.id) : talk.others, placeText);
  const last = story.messages.at(-1);
  const readBy = last
    ? story.case.members.flatMap((m) => {
        const w = who(m.id);
        const read = w && m.id !== me.id && m.id !== last.actor.id && m.seen >= last.position;
        return read && !story.case.agent
          ? [{ id: w.id, name: w.name, face: <Face who={w} size={18} /> }]
          : [];
      })
    : [];

  let working: Working | undefined;
  // A call says what it does by itself.
  if (run && !(running && run.call) && (running || run.state === 'ready')) {
    const face = <Face who={agent} size={28} awake={running} />;
    working = running
      ? {
          face,
          text: atPen
            ? t('is_writing', { name })
            : steps.length
              ? alone
                ? stepText(steps.at(-1)!)
                : `${name} · ${stepText(steps.at(-1)!)}`
              : t('is_working', { name }),
          before: (atPen ? steps : steps.slice(0, -1)).map(stepText),
          since: run.started ?? undefined,
          said: writing,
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
      empty={<BriefingAwaited talk={id} />}
      working={working}
      show={show}
      names={[...present.map((p) => p.name), me.name]}
      readBy={readBy}
      composer={
        mayWork && reached
          ? {
              ...kept(`talk:${id}`),
              placeholder: story.case.record
                ? t('write_on_record')
                : t('write_to', { name: title }),
              present,
              busy: say.isPending,
              ...(!alone &&
                !inCall && {
                  hint: (text) => <Hint talk={story.case} text={text} others={talk.others} />,
                }),
              onSend: inCall ? async ({ text }) => sayInCall(text) : say.mutateAsync,
              ...(!inCall && { upload: send, dictate }),
            }
          : undefined
      }
    />
  );

  /** What was said and what was asked, in the order it happened. */
  function itemsOf({ messages, requests, files, runs }: Story): Item[] {
    // What an agent brought by itself: one says once whether it was worth it, at its end.
    const brought = new Set(
      runs.flatMap((r) =>
        r.since && r.state !== 'running'
          ? (messages.findLast((m) => m.run === r.id)?.id ?? [])
          : [],
      ),
    );
    /** What a pass said last: below it, why it was this agent. */
    const why = new Map(
      runs.flatMap((r) => {
        const said = r.because && messages.findLast((m) => m.run === r.id && !m.aside);
        return said ? [[said.id, r.because!] as const] : [];
      }),
    );
    const ask = mayWork
      ? {
          done: (text: string) => messages.some((m) => m.actor.id === me.id && m.text === text),
          send: (text: string) => say.mutateAsync({ text, files: [] }),
        }
      : undefined;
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
          ...(m.through
            ? { note: t('through', { name: m.through }) }
            : m.actor.id !== me.id &&
              story!.case.members.length > 2 &&
              roleOf(m.actor.id) && { note: roleOf(m.actor.id) }),
          face: <Face who={who(m.actor.id)} size={28} awake />,
        },
        mine: m.actor.id === me.id,
        text: m.text,
        shown: m.aside ? (
          <Aside of={m.aside} />
        ) : (
          m.piece && <PieceShown piece={m.piece} ask={ask} />
        ),
        why: why.has(m.id) && <Why because={why.get(m.id)!} />,
        foot: brought.has(m.id) && <Judge talk={id} message={m.id} useful={m.useful} />,
        plain: m.actor.kind === 'person',
        files: [...filesOn('message', m.id), ...(m.run ? filesOn('run', m.run) : [])],
      })),
      ...messages.filter(isSorted).map((m): Item => ({
        kind: 'placed',
        id: `to-${m.id}`,
        at: m.at,
        node: <Sorted talk={story!.case} said={m} last={m === messages.at(-1)} />,
      })),
      ...requests.map((ask): Item => ({
        kind: 'placed',
        id: ask.id,
        at: ask.at,
        node: <Recalled ask={ask} />,
      })),
      ...runs
        .filter((r) => r.call && (r.ended || on?.talk !== id))
        .map((run): Item => ({
          kind: 'placed',
          id: run.id,
          at: run.ended ?? run.created,
          node: <Called run={run} />,
        })),
      // Not come yet: below what was said.
      ...runs.filter(comesBack).map((run): Item => ({
        kind: 'placed',
        id: run.id,
        at: run.notBefore!,
        node: <Return run={run} talk={id} />,
      })),
    ].sort((a, b) => a.at.localeCompare(b.at));
  }
}
