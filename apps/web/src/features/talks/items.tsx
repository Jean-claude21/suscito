import { comesBack, Return } from '../cases/index.ts';
import type { Item } from '@kete/chat';
import { useState } from 'react';
import {
  type AskJ,
  cardOf,
  type FileJ,
  type SaidJ,
  type Story,
  useCompany,
} from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { Judge } from '../briefings/index.ts';
import { Called, useCall } from '../calls/index.ts';
import { PieceShown, RequestCard } from '../requests/index.ts';
import { Aside } from '../rights/index.ts';
import { Acts, Under } from './marks.tsx';
import { isSorted, Sorted, Why } from './route.tsx';
import { Vote } from './vote.tsx';

/** What was asked: whole while it waits, then in a line that opens again. */
function Recalled({ ask }: { ask: AskJ }) {
  const [open, setOpen] = useState(false);
  if (ask.state === 'open') return <RequestCard ask={ask} open inCase />;
  return <RequestCard ask={ask} open={open} onToggle={() => setOpen(!open)} inCase />;
}

/** What is drawn of a talk, or of one of its threads. */
interface Of {
  /** The message whose thread it is, with what is in it. */
  thread?: { id: string; messages: SaidJ[]; files: FileJ[] };
  mayPin?: boolean;
}

/** What was said and what was asked, in the order it happened. `answer`: writes in one's name. */
export function useItems(answer: (text: string) => Promise<unknown>) {
  const { path, mayWork, me } = useCompany();
  const { who, nameOf, placesOf } = useTeam();
  const on = useCall();
  /** With several, what each does is said beside their name. */
  const roleOf = (id: string) =>
    placesOf(id)
      .flatMap((p) => p.roles)
      .join(', ');
  return itemsOf;

  function itemsOf(story: Story, { thread, mayPin = false }: Of = {}): Item[] {
    const { messages, files } = thread ?? story;
    const { id } = story.case;
    // What is done in a thread is told there.
    const runs = story.runs.filter((r) => r.thread === (thread?.id ?? null));
    const elsewhere = new Set(story.runs.filter((r) => !runs.includes(r)).map((r) => r.id));
    const requests = story.requests.filter((ask) => !ask.run || !elsewhere.has(ask.run));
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
          send: answer,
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
              story.case.members.length > 2 &&
              roleOf(m.actor.id) && { note: roleOf(m.actor.id) }),
          face: <Face who={who(m.actor.id)} size={28} awake />,
        },
        mine: m.actor.id === me.id,
        // The card asks it.
        text: m.vote ? '' : m.text,
        shown: m.aside ? (
          <Aside of={m.aside} />
        ) : m.vote ? (
          <Vote said={m} />
        ) : (
          m.piece && <PieceShown piece={m.piece} ask={ask} />
        ),
        why: why.has(m.id) && <Why because={why.get(m.id)!} />,
        foot: brought.has(m.id) && <Judge talk={id} message={m.id} useful={m.useful} />,
        under: <Under said={m} thread={!!thread} />,
        acts: mayWork && !m.aside && <Acts said={m} thread={!!thread} mayPin={mayPin} />,
        plain: m.actor.kind === 'person',
        files: [...filesOn('message', m.id), ...(m.run ? filesOn('run', m.run) : [])],
      })),
      ...messages.filter(isSorted).map((m): Item => ({
        kind: 'placed',
        id: `to-${m.id}`,
        at: m.at,
        node: <Sorted talk={story.case} said={m} last={m === messages.at(-1)} />,
      })),
      ...(thread && !thread.messages.length ? [] : requests).map((ask): Item => ({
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
