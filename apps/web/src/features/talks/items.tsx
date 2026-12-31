import { comesBack, Return } from '../cases/index.ts';
import { type Item, type Present, VoicePlayer } from '@kete/chat';
import { useState } from 'react';
import {
  type AskJ,
  cardOf,
  type FileJ,
  type SaidJ,
  type Story,
  useCompany,
} from '../../shared/api.ts';
import { PointedAt } from '../asking/index.ts';
import { t } from '../../i18n/index.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { Judge } from '../briefings/index.ts';
import { Called, Listen, useCall } from '../calls/index.ts';
import { PieceShown, RequestCard } from '../requests/index.ts';
import { Aside } from '../rights/index.ts';
import { JoinedRecords } from './joined.tsx';
import { Acts, Under } from './marks.tsx';
import { Stopped, useRewrite } from './mending.tsx';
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
  /** Those one may name, when one says something better. */
  present?: Present[];
}

/** What was said and what was asked, in the order it happened. `answer`: writes in one's name. */
export function useItems(answer: (text: string) => Promise<unknown>) {
  const { path, mayWork, me } = useCompany();
  const { who, nameOf, placesOf } = useTeam();
  const on = useCall();
  /** The message being said better. */
  const [rewritten, rewriteOne] = useState<string>();
  const rewrite = useRewrite();
  /** With several, what each does is said beside their name. */
  const roleOf = (id: string) =>
    placesOf(id)
      .flatMap((p) => p.roles)
      .join(', ');
  return itemsOf;

  function itemsOf(story: Story, { thread, mayPin = false, present = [] }: Of = {}): Item[] {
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
    /** Made to stop: said below what it had written, or alone when it had written nothing. */
    const stopped = runs.filter((r) => r.stopped);
    const cut = new Map(
      stopped.flatMap((r) => {
        const said = messages.findLast((m) => m.run === r.id && !m.aside);
        return said ? [[said.id, r] as const] : [];
      }),
    );
    /** Whoever spoke would rather hear the answer. */
    const toVoice = new Set(
      messages.flatMap((m, i) =>
        m.actor.kind === 'agent' &&
        messages.slice(0, i).findLast((x) => x.actor.kind === 'person')?.spoken
          ? [m.id]
          : [],
      ),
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
        text: m.vote || m.gone ? '' : m.text,
        voice: m.spoken && (
          <VoicePlayer url={`${path}/files/${m.spoken.file}`} seconds={m.spoken.seconds} />
        ),
        edited: !!m.edited,
        editing:
          rewritten === m.id && !m.gone
            ? {
                placeholder: t('say_it_better'),
                draft: m.text,
                onDraft: () => {},
                present,
                autoFocus: true,
                busy: rewrite.isPending,
                rewriting: {
                  onCancel: () => rewriteOne(undefined),
                  bare: !!m.pointed || m.records.length > 0 || filesOn('message', m.id).length > 0,
                },
                onSend: ({ text }) =>
                  rewrite.mutateAsync({ said: m, text }).then(() => rewriteOne(undefined)),
              }
            : undefined,
        shown: m.gone ? (
          <p className="tx">{t('message_deleted')}</p>
        ) : m.aside ? (
          <Aside of={m.aside} />
        ) : m.vote ? (
          <Vote said={m} />
        ) : m.records.length || m.pointed ? (
          <>
            {m.pointed && <PointedAt what={m.pointed} />}
            {m.records.length > 0 && <JoinedRecords ids={m.records} />}
          </>
        ) : (
          (m.piece && <PieceShown piece={m.piece} ask={ask} />) ||
          (m.spoken && !m.text && <p className="tx">{t('voice_not_written')}</p>)
        ),
        why: (why.has(m.id) || cut.has(m.id)) && (
          <>
            {cut.has(m.id) && <Stopped run={cut.get(m.id)!} />}
            {why.has(m.id) && <Why because={why.get(m.id)!} />}
          </>
        ),
        foot: m.actor.kind === 'agent' && !m.aside && (
          <>
            {brought.has(m.id) && <Judge talk={id} message={m.id} useful={m.useful} />}
            {m.text && !m.vote && <Listen said={m} always={toVoice.has(m.id)} />}
          </>
        ),
        under: <Under said={m} thread={!!thread} />,
        acts: !m.aside && !m.gone && (
          <Acts
            said={m}
            thread={!!thread}
            mayPin={mayPin}
            onRewrite={story.case.state === 'open' ? () => rewriteOne(m.id) : undefined}
          />
        ),
        hand: m.actor.kind === 'person',
        files: [
          ...filesOn('message', m.id).filter((f) => f.id !== m.spoken?.file),
          ...(m.run ? filesOn('run', m.run) : []),
        ],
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
      ...stopped
        .filter((r) => ![...cut.values()].includes(r))
        .map((run): Item => ({
          kind: 'placed',
          id: run.id,
          at: run.stopped!.at,
          node: <Stopped run={run} />,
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
