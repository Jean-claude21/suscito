import { Conversation, type Leaving, type Thing } from '@kete/chat';
import { type Choice, Loading, Problem } from '@kete/ui';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import {
  call,
  type SaidJ,
  type Story,
  useCompany,
  useDo,
  useSend,
  useStory,
} from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { drafts } from '../../shared/keep.ts';
import type { Shown } from '../../shared/pointing.ts';
import { useTalkAs } from '../../shared/talks.tsx';
import { Face, moodText, useTeam, type Who } from '../../shared/team.tsx';
import { BriefingAwaited } from '../briefings/index.ts';
import { sayInCall, useCall, useDictation } from '../calls/index.ts';
import { useItems } from './items.tsx';
import { useJoined } from './joined.tsx';
import { Pinned } from './marks.tsx';
import { Hint } from './route.tsx';
import { Thread } from './thread.tsx';
import { VoteForm } from './vote.tsx';
import { useWorking } from './working.tsx';

/** The words of a composer, kept on this device until they leave. */
export const kept = (key: string) => ({
  draft: drafts.read(key),
  onDraft: (text: string) => drafts.write(key, text),
});

/** What goes with the words when one writes beside something else. */
export interface Held {
  /** Where the first words are kept until they leave. */
  draftKey: string;
  things: Thing[];
  adds: Choice[];
  /** Ready to be sent as they are. */
  offers: string[];
  sending<S extends Leaving>(
    send: (said: S & { pointed?: Shown }) => Promise<unknown>,
  ): (said: S) => Promise<unknown>;
}

/** Reading is being there, with the page before one's eyes. */
function useSeen(story: Story | undefined, me: string | undefined) {
  const id = story?.case.id;
  const last = story?.messages.at(-1)?.position ?? 0;
  const read = story?.case.members.find((m) => m.id === me)?.seen;
  const tell = useDo<void>((path) => call('POST', `${path}/cases/${id}/seen`, { to: last }), {
    quiet: true,
  });
  useEffect(() => {
    if (read === undefined || read >= last) return;
    const look = () => document.visibilityState === 'visible' && tell.mutate();
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [id, last, read]);
}

/** Those one may name where one writes. */
export const named = (who: Who[], placeText: (id: string) => string) =>
  who.map((w) => ({
    id: w.id,
    name: w.name,
    note: placeText(w.id) || (w.kind === 'agent' && w.agent.definition.role) || moodText(w),
    face: <Face who={w} size={26} />,
  }));

/** Says something in a talk, or in one of its threads. */
export const useSay = (talk: string, thread?: string) =>
  useDo<{
    text: string;
    files: string[];
    records?: string[];
    pointed?: Shown;
    spoken?: string;
    vote?: { question: string; options: string[] };
  }>(
    (at, said) => call('POST', `${at}/cases/${talk}/say`, { ...said, ...(thread && { thread }) }),
    { then: ['case', 'cases'], soon: true },
  );

/** Where one begins to read. Nothing when all of it is new. */
export function firstNew(messages: SaidJ[], seen: number | null | undefined, me: string) {
  if (seen === undefined || seen === null) return null;
  const at = messages.findIndex((m) => m.position > seen && m.actor.id !== me);
  return at > 0 ? messages[at]!.id : null;
}

/** One conversation, whole: used wherever one is opened. */
export function TalkRoom({
  id,
  here,
  held,
}: {
  id: string;
  /** It is held beside something else. */
  held?: Held;
  /** Nothing is beside: a thread takes the place of the conversation. */
  here?: boolean;
}) {
  const { mayWork, mayManage, me, seeing } = useCompany();
  const { who, all, placeText } = useTeam();
  const as = useTalkAs();
  /** Read from this message on, when it is further back than what comes first. */
  const [from, setFrom] = useState<string>();
  const { data: story, error, refetch, isPlaceholderData, isFetching } = useStory(id, from);
  const send = useSend();
  const say = useSay(id);
  /** The first one not read when one came; it stays there until one leaves. */
  const fresh = useRef<string | null>(undefined);
  if (fresh.current === undefined && story && !isFetching)
    fresh.current = firstNew(
      story.messages,
      story.case.members.find((m) => m.id === me.id)?.seen,
      me.id,
    );
  useSeen(story, seeing ? undefined : me.id);
  // What is written during a call is said in it.
  const on = useCall();
  const [asking, ask] = useState(false);
  const itemsOf = useItems((text) => say.mutateAsync({ text, files: [] }));
  const joined = useJoined();
  const inCall = on?.talk === id && !!on.since;
  const dictate = useDictation();
  const working = useWorking(story);
  // An address may name a message, by itself or by the run that said it. Shown, it leaves the address.
  const { message, thread } = useSearch({ strict: false }) as { message?: string; thread?: string };
  const [show, setShow] = useState<{ id: string }>();
  const go = useNavigate();
  useEffect(() => {
    // One of a thread is shown there.
    if (!message || !story || thread || isPlaceholderData) return;
    const found = story.messages.find((m) => m.id === message || m.run === message);
    if (found) setShow({ id: found.id });
    else if (story.earlier && from !== message) return setFrom(message);
    void go({
      to: '.',
      search: (now: { message?: string }) => ({ ...now, message: undefined }),
      replace: true,
    });
  }, [message, story, thread, isPlaceholderData]);
  if (error) return <Problem error={error} retry={() => void refetch()} />;
  if (!story) return <Loading />;
  const leave = held
    ? held.sending(joined.sending(say.mutateAsync))
    : joined.sending(say.mutateAsync);
  const talk = as(story.case);
  const alone = !!story.case.agent || talk.kind === 'person';
  const title = story.case.agent ? (who(story.case.agent)?.name ?? '') : talk.name;
  // Whoever it was with alone may have left.
  const reached = !alone || talk.others.length > 0;
  // On a record, whoever is named comes in: anyone may be.
  const present = alone
    ? []
    : named(story.case.record ? all.filter((w) => w.id !== me.id) : talk.others, placeText);
  const { channel, state } = story.case;
  /** In announcements, few write; what answers one is for all. */
  const publishes =
    channel !== 'news' || !!story.case.members.find((m) => m.id === me.id && m.posts);
  const writes = mayWork && reached && state === 'open';
  const several = !alone && !story.case.record;
  if (thread && here) return <Thread story={story} id={thread} />;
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

  return (
    <>
      <Pinned story={story} here={here} />
      <Conversation
        items={itemsOf(story, { present, mayPin: mayWork && (publishes || mayManage) })}
        fresh={fresh.current ?? undefined}
        onEarlier={story.earlier ? () => setFrom(story.messages[0]!.id) : undefined}
        empty={
          several ? (
            <div className="hello">
              <h2>{title}</h2>
              <p className="tx">{story.case.about || t('nothing_said_yet')}</p>
            </div>
          ) : (
            <BriefingAwaited talk={id} />
          )
        }
        working={working}
        show={show}
        names={[...present.map((p) => p.name), me.name]}
        readBy={readBy}
        composer={
          writes && publishes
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
                onSend: inCall ? async ({ text }) => sayInCall(text) : leave,
                ...(!inCall && {
                  upload: send,
                  dictate,
                  things: [...(held?.things ?? []), ...joined.things],
                  ...(held && {
                    offers: held.offers.map((text) => ({
                      text,
                      onClick: () => void leave({ text, files: [] }).catch(() => {}),
                    })),
                  }),
                  adds: [
                    ...(held?.adds ?? []),
                    ...joined.adds,
                    ...(several
                      ? [{ icon: 'vote' as const, text: t('ask_all'), onClick: () => ask(true) }]
                      : []),
                  ],
                }),
              }
            : undefined
        }
      />
      {state === 'closed' ? (
        <Archived story={story} />
      ) : (
        writes && !publishes && <p className="shut">{t('few_publish')}</p>
      )}
      {joined.picker}
      {asking && (
        <VoteForm
          onClose={() => ask(false)}
          onAsk={(vote) => say.mutateAsync({ text: '', files: [], vote })}
        />
      )}
    </>
  );
}

/** It is read, and no longer written in. */
function Archived({ story: { case: talk } }: { story: Story }) {
  const { mayWork } = useCompany();
  const open = useDo<void>((path) => call('POST', `${path}/cases/${talk.id}`, { state: 'open' }), {
    then: ['case', 'cases'],
  });
  return (
    <p className="shut">
      {t('is_archived')}
      {mayWork && (
        <button
          type="button"
          className="ask1"
          disabled={open.isPending}
          onClick={() => open.mutate()}
        >
          {t('reopen_channel')}
        </button>
      )}
    </p>
  );
}
