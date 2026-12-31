import { clock, Icon, IconButton, Menu } from '@kete/ui';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { call, type SaidJ, type Story, useCompany, useDo } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { excerpt } from './find.tsx';
import { useMending } from './mending.tsx';

/** As the server keeps them. */
const SIGNS = ['👍', '✅', '👀', '❤️', '🎉', '🙏'];

/** A gesture on one message, for everyone to see. */
export const useGesture = (said: Pick<SaidJ, 'id' | 'case'>) =>
  useDo<
    | { sign: string; on: boolean }
    | { pinned: boolean }
    | { voice: string | null }
    | { decide: string }
  >(
    (path, given) => {
      const at = `${path}/cases/${said.case}/messages/${said.id}`;
      if ('sign' in given) return call('PUT', `${at}/sign`, given);
      if ('pinned' in given) return call('PUT', `${at}/pin`, { on: given.pinned });
      if ('voice' in given) return call('PUT', `${at}/voice`, { option: given.voice });
      return call('PUT', `${at}/decision`, { option: given.decide });
    },
    { then: ['case'] },
  );
/** Opens a thread beside the conversation, or closes it. */
export function useThreads() {
  const go = useNavigate();
  return (thread: string | undefined, message?: string) =>
    void go({ to: '.', search: (now: object) => ({ ...now, thread, message }) });
}

/** What one may do with a message. `thread`: it is read in one already. */
export function Acts({
  said,
  thread,
  mayPin,
  onRewrite,
}: {
  said: SaidJ;
  thread: boolean;
  mayPin: boolean;
  /** Where one still writes. */
  onRewrite?: (() => void) | undefined;
}) {
  const { me, mayWork } = useCompany();
  const { copy, mend, ask } = useMending(said, onRewrite);
  const [choosing, choose] = useState(false);
  const gesture = useGesture(said);
  const open = useThreads();
  if (choosing)
    return SIGNS.map((sign, i) => {
      const on = !said.marks.some((m) => !m.voted && m.value === sign && m.id === me.id);
      return (
        <button
          key={sign}
          type="button"
          className="sgi"
          autoFocus={!i}
          aria-pressed={!on}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return;
            e.stopPropagation();
            choose(false);
          }}
          onClick={() => {
            gesture.mutate({ sign, on });
            choose(false);
          }}
        >
          {sign}
        </button>
      );
    });
  const pin = {
    icon: 'pin',
    text: t(said.pinned ? 'unpin_message' : 'pin_message'),
    onClick: () => gesture.mutate({ pinned: !said.pinned }),
  } as const;
  const more = [...copy, ...(!thread && mayPin ? [pin] : []), ...mend];
  return (
    <>
      {mayWork && <IconButton small icon="smile" name={t('react')} onClick={() => choose(true)} />}
      {mayWork && !thread && (
        <IconButton small icon="reply" name={t('answer_in_thread')} onClick={() => open(said.id)} />
      )}
      {more.length > 0 && <Menu small name={t('more_gestures')} choices={more} />}
      {ask}
    </>
  );
}

/** Below a message: the signs put on it, and its thread. */
export function Under({ said, thread }: { said: SaidJ; thread: boolean }) {
  const { me, mayWork } = useCompany();
  const { nameOf, who } = useTeam();
  const gesture = useGesture(said);
  const open = useThreads();
  const signs = said.marks.filter((m) => !m.voted);
  const { replies } = said;
  if (!signs.length && (thread || !replies)) return null;
  const isNew = !!replies && replies.seen !== null && replies.last > replies.seen;
  return (
    <div className="und">
      {[...new Set(signs.map((m) => m.value))].map((sign) => {
        const by = signs.filter((m) => m.value === sign);
        const mine = by.some((m) => m.id === me.id);
        const names = by.map(nameOf).join(', ');
        return (
          <button
            key={sign}
            type="button"
            className={`sgn ${mine ? 'on' : ''}`}
            aria-pressed={mine}
            aria-label={`${sign} ${names}`}
            title={names}
            disabled={!mayWork}
            onClick={() => gesture.mutate({ sign, on: !mine })}
          >
            {sign} <span>{by.length}</span>
          </button>
        );
      })}
      {!thread && replies && (
        <button type="button" className="thr" onClick={() => open(said.id)}>
          <span className="fcs" aria-hidden="true">
            {replies.who.slice(0, 3).map((w) => (
              <Face key={w.id} who={who(w.id)} size={20} />
            ))}
          </span>
          <b>{t('n_answers', { n: replies.n })}</b>
          {isNew ? <em>{t('new_ones')}</em> : <time>{clock(replies.at)}</time>}
        </button>
      )}
    </div>
  );
}

/** What was pinned last, above the conversation. All of it is beside. */
export function Pinned({ story, here }: { story: Story; here?: boolean | undefined }) {
  const go = useNavigate();
  const [last] = story.pins;
  if (!last) return null;
  return (
    <div className="pnb">
      <Icon name="pin" size={14} />
      <button
        type="button"
        onClick={() =>
          void go({ to: '.', search: (now: object) => ({ ...now, message: last.id }) })
        }
      >
        <span className="sr">{t('pinned_message')} </span>
        {excerpt(last.text, '') || last.piece?.title || t('a_file')}
      </button>
      {story.pins.length > 1 && !here && (
        <button
          type="button"
          className="ask1"
          onClick={() =>
            void go({
              to: '.',
              search: (now: object) => ({ ...now, beside: 'talk', thread: undefined }),
            })
          }
        >
          {t('n_pinned', { n: story.pins.length })}
        </button>
      )}
    </div>
  );
}
