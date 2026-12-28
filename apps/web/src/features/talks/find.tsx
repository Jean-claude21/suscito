import { Loading, when } from '@kete/ui';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { type SaidJ, useSaid } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, useTeam } from '../../shared/team.tsx';

/** A word that is still being typed is not looked for. */
export function useSettled(text: string, wait = 200): string {
  const [settled, settle] = useState(text);
  useEffect(() => {
    const soon = setTimeout(() => settle(text), wait);
    return () => clearTimeout(soon);
  }, [text, wait]);
  return settled;
}
const flat = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** What is around the first of these words, on one line. */
export function excerpt(text: string, asked: string): string {
  const line = text
    .replace(/[*_`#>|]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const at = flat(line).indexOf(flat(asked.trim().split(/\s+/)[0] ?? ''));
  return at > 60 ? `… ${line.slice(line.indexOf(' ', at - 40) + 1)}` : line;
}

type Line = Pick<SaidJ, 'id' | 'actor' | 'at' | 'thread'> & { text: string };
/** Messages one goes to: found, or pinned. */
export function Messages({ of, onGo }: { of: Line[]; onGo?: (() => void) | undefined }) {
  const go = useNavigate();
  const { who, nameOf } = useTeam();
  return (
    <div className="lines fnd">
      {of.map((m) => (
        <button
          key={m.id}
          type="button"
          className="line"
          onClick={() => {
            onGo?.();
            void go({
              to: '.',
              search: (now: object) => ({
                ...now,
                message: m.id,
                thread: m.thread ?? undefined,
              }),
            });
          }}
        >
          <Face who={who(m.actor.id)} size={26} />
          <span>
            <b>
              {nameOf(m.actor)} <time>{when(m.at)}</time>
            </b>
            <i>{m.text}</i>
          </span>
        </button>
      ))}
    </div>
  );
}

/** Finds a message of one conversation again. */
export function Find({ talk, onGo }: { talk: string; onGo?: (() => void) | undefined }) {
  const [text, setText] = useState('');
  const asked = useSettled(text);
  const { data, isFetching } = useSaid(asked, talk);
  const found = asked.trim().length > 1 ? data?.found : undefined;
  return (
    <>
      <input
        className="inp"
        type="search"
        autoFocus
        aria-label={t('search_here')}
        placeholder={t('search_here')}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {found?.length ? (
        <Messages of={found.map((m) => ({ ...m, text: excerpt(m.text, asked) }))} onGo={onGo} />
      ) : found ? (
        <p className="tx" role="status">
          {isFetching ? <Loading /> : t('nothing_said_with')}
        </p>
      ) : (
        <p className="tx">{t('search_here_tip')}</p>
      )}
    </>
  );
}
