// The mail in the bar of the conversations: what waits, what goes on, what is done, what was set aside.
import { Icon, when } from '@kete/ui';
import { Link, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { t } from '../../i18n/index.ts';
import { useCompany } from '../../shared/api.ts';
import './letters.css';
import { apart, type ReadList } from './groups.ts';
import { type Group, type Letter, nameIn, useBoxes, useLetters, useLettersToRead } from './data.ts';

const GROUPS: Group[] = ['read', 'busy', 'done', 'aside'];

export function Letters() {
  const { id: company, mayManage } = useCompany();
  const { data } = useBoxes();
  const waiting = useLettersToRead();
  const all = {
    read: useLetters('read'),
    busy: useLetters('busy'),
    done: useLetters('done'),
    aside: useLetters('aside'),
  };
  const lists = apart(
    Object.fromEntries(
      GROUPS.map((g) => [g, { list: all[g].data?.pages.flat() ?? [], at: all[g].dataUpdatedAt }]),
    ) as Record<Group, ReadList<Letter>>,
  );
  return (
    <>
      {GROUPS.map((group) => (
        <Several
          key={group}
          group={group}
          letters={all[group]}
          list={lists[group]}
          n={group === 'read' ? waiting : 0}
        />
      ))}
      {GROUPS.every((g) => all[g].data?.pages[0]?.length === 0) && (
        <p className="tx">{t('no_letter')}</p>
      )}
      {mayManage && data?.offered && !data.boxes.length && (
        <Link className="nv" to="/c/$company/connections/mail/new" params={{ company }}>
          <Icon name="plus" />
          <span>{t('join_address')}</span>
        </Link>
      )}
    </>
  );
}

function Several({
  group,
  letters,
  list,
  n,
}: {
  group: Group;
  letters: ReturnType<typeof useLetters>;
  list: Letter[];
  n: number;
}) {
  const { letter: here } = useParams({ strict: false }) as { letter?: string };
  // What is behind one is opened when one wants it, or when one is in it.
  const [chosen, choose] = useState<boolean>();
  if (!list.length) return null;
  const shown = chosen ?? (group === 'read' || group === 'busy' || list.some((l) => l.id === here));
  return (
    <section className="set lts">
      <h3 className="sh">
        <button type="button" aria-expanded={shown} onClick={() => choose(!shown)}>
          <Icon name={shown ? 'down' : 'right'} size={12} />
          {t(`letters_${group}`)}
        </button>
        {n > 0 && <em>{n}</em>}
      </h3>
      {shown && list.map((l) => <Row key={l.id} letter={l} on={l.id === here} />)}
      {shown && letters.hasNextPage && (
        <button
          type="button"
          className="nv"
          disabled={letters.isFetchingNextPage}
          onClick={() => void letters.fetchNextPage()}
        >
          <span>{t('older')}</span>
        </button>
      )}
    </section>
  );
}

function Row({ letter, on }: { letter: Letter; on: boolean }) {
  const { id: company } = useCompany();
  return (
    <Link
      className={`nv lt ${on ? 'on' : ''}`}
      to="/c/$company/mail/$letter"
      params={{ company, letter: letter.id }}
      aria-current={on ? 'page' : undefined}
    >
      <span>
        <b>{nameIn(letter.with)}</b>
        <i>{letter.title}</i>
      </span>
      <time dateTime={letter.at}>{when(letter.at)}</time>
    </Link>
  );
}
