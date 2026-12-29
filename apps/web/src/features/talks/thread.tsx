import { Conversation } from '@kete/chat';
import { Button, Loading, Problem } from '@kete/ui';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { call, type Story, useCompany, useDo, useSend, useThread } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { useTalkAs } from '../../shared/talks.tsx';
import { useTeam } from '../../shared/team.tsx';
import { useDictation } from '../calls/index.ts';
import { useItems } from './items.tsx';
import { useJoined } from './joined.tsx';
import { useThreads } from './marks.tsx';
import { firstNew, kept, named, useSay } from './talk.tsx';
import { useWorking } from './working.tsx';

/** One message and what answers it, where nothing is beside: it takes the place of the talk. */
export function Thread({ story, id }: { story: Story; id: string }) {
  const open = useThreads();
  return (
    <>
      <p className="bk">
        <Button kind="gh" icon="left" onClick={() => open(undefined)}>
          {t('back_to_talk')}
        </Button>
      </p>
      <ThreadRoom key={id} story={story} id={id} />
    </>
  );
}

/** One message and what answers it. */
export function ThreadRoom({ story, id }: { story: Story; id: string }) {
  const { mayWork, me, seeing } = useCompany();
  const { all, placeText } = useTeam();
  const as = useTalkAs();
  const talk = story.case;
  const { data, error, refetch, isFetching } = useThread(talk.id, id);
  const say = useSay(talk.id, id);
  const send = useSend();
  const dictate = useDictation();
  const joined = useJoined();
  const itemsOf = useItems((text) => say.mutateAsync({ text, files: [] }));
  const working = useWorking(story, id, data?.messages);
  const root = data?.messages[0];
  const seen = root?.replies?.seen;
  const last = root?.replies?.last ?? 0;
  const fresh = useRef<string | null>(undefined);
  if (fresh.current === undefined && data && !isFetching)
    fresh.current = firstNew(data.messages, seen, me.id);
  const tell = useDo<void>(
    (path) => call('POST', `${path}/cases/${talk.id}/messages/${id}/seen`, { to: last }),
    { quiet: true, then: ['case'] },
  );
  useEffect(() => {
    if (seeing || seen === undefined || seen === null || seen >= last) return;
    const look = () => document.visibilityState === 'visible' && tell.mutate();
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [seen, last]);
  const { message } = useSearch({ strict: false }) as { message?: string };
  const [show, setShow] = useState<{ id: string }>();
  const go = useNavigate();
  useEffect(() => {
    if (!message || !data) return;
    setShow({ id: message });
    void go({
      to: '.',
      search: (now: object) => ({ ...now, message: undefined }),
      replace: true,
    });
  }, [message, data]);
  if (error) return <Problem error={error} retry={() => void refetch()} />;
  if (!data) return <Loading />;
  const { kind, others } = as(talk);
  const alone = kind === 'agent' || kind === 'person';
  const present = alone
    ? []
    : named(talk.record ? all.filter((w) => w.id !== me.id) : others, placeText);
  return (
    <>
      <Conversation
        items={itemsOf(story, { present, thread: { id, ...data } })}
        label={t('thread')}
        working={working}
        show={show}
        fresh={fresh.current ?? undefined}
        names={[...present.map((p) => p.name), me.name]}
        composer={
          mayWork && talk.state === 'open' && others.length > 0
            ? {
                ...kept(`thread:${id}`),
                placeholder: t('answer_in_thread'),
                present,
                // Where a keyboard would cover the page, one reads first.
                autoFocus: matchMedia('(hover: hover)').matches,
                busy: say.isPending,
                onSend: joined.sending(say.mutateAsync),
                adds: joined.adds,
                things: joined.things,
                upload: send,
                dictate,
              }
            : undefined
        }
      />
      {joined.picker}
    </>
  );
}
