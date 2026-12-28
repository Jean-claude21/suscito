import {
  type DragEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  clock,
  CopyButton,
  dayName,
  type FileCard,
  FileRow,
  fullDate,
  Icon,
  lasted,
  Linked,
  Markdown,
} from '@kete/ui';
import { Composer, type ComposerProps } from './composer.tsx';
import { t } from './texts.ts';

export interface Said {
  kind: 'said';
  id: string;
  at: string;
  /** `note`: beside the name, such as the program it was said through. */
  by: { id: string; name: string; note?: string; face: ReactNode };
  /** Said by who reads. */
  mine: boolean;
  text: string;
  /** Something to look at, drawn by the application. */
  shown?: ReactNode;
  /** Written by hand: shown as it is, not as Markdown. */
  plain?: boolean;
  files: FileCard[];
  /** Below it, in small: how it came. */
  why?: ReactNode;
  /** What one may do with it. */
  foot?: ReactNode;
  /** What others put on it, and what answers it. */
  under?: ReactNode;
  /** Gestures shown when one points at it, or touches it. */
  acts?: ReactNode;
}
/** Someone, as a conversation knows them. */
export interface Present {
  id: string;
  name: string;
  /** In a few words, beside the name. */
  note?: string;
  face: ReactNode;
}
/** Anything else that takes its place in the order: a question, a decision. */
export interface Placed {
  kind: 'placed';
  id: string;
  at: string;
  node: ReactNode;
}
export type Item = Said | Placed;

export interface Working {
  face: ReactNode;
  /** What it does now, in words. */
  text: string;
  /** What it did before, oldest first. */
  before?: string[];
  since?: string | undefined;
  /** What it is writing, as far as it went. */
  said?: string | undefined;
}

/** Said within this time by the same person, messages stand together. */
const TOGETHER = 5 * 60_000;

/** Beyond, their names say less than how many they are. */
const MANY = 6;

/** A conversation: what was said, what is being done, and where one writes. */
export function Conversation({
  items,
  label = t('conversation'),
  empty,
  working,
  composer,
  show,
  names = [],
  readBy = [],
  fresh,
  onEarlier,
}: {
  items: Item[];
  label?: string;
  /** Shown before the first word. */
  empty?: ReactNode;
  working?: Working | undefined;
  /** Without it, one only reads. */
  composer?: ComposerProps | undefined;
  /** A message to go to. Given again, it is gone to again. */
  show?: { id: string } | undefined;
  /** Those one may call: their names stand out. */
  names?: string[];
  /** Who read it to the end. */
  readBy?: Present[];
  /** The first message not read yet: it is where one begins. */
  fresh?: string | undefined;
  /** Something was said before: brings more of it. */
  onEarlier?: (() => void) | undefined;
}) {
  const room = useRef<HTMLDivElement>(null);
  const hand = useRef<{ take(files: Iterable<File>): void }>(null);
  /** Whether one reads the end: then, and only then, the page follows. */
  const following = useRef(true);
  const [below, setBelow] = useState<'no' | 'more' | 'new'>('no');
  const [over, setOver] = useState(false);
  const last = items.at(-1);
  /** The message one touched, where nothing can be pointed at. */
  const [touched, touch] = useState<string>();
  const ends = useRef<{ first?: string | undefined; last?: string | undefined }>({});

  const down = (smooth = false) =>
    room.current?.scrollTo({
      top: room.current.scrollHeight,
      ...(smooth ? { behavior: 'smooth' } : {}),
    });
  useLayoutEffect(() => {
    const was = ends.current;
    ends.current = { first: items[0]?.id, last: last?.id };
    // More of what was said before: what one was reading stays under their eyes.
    if (was.first && was.first !== items[0]?.id && was.last === last?.id)
      // Nothing is returned: some browsers answer with a promise, that would be taken for an undoing.
      return void room.current
        ?.querySelector(`[data-item="${CSS.escape(was.first)}"]`)
        ?.scrollIntoView({ block: 'start' });
    const from = !was.first && fresh && room.current?.querySelector('.cv-new');
    if (from) {
      from.scrollIntoView({ block: 'start' });
      return scrolled();
    }
    // One's own words are always followed.
    if (following.current || (last?.kind === 'said' && last.mine)) down();
    else setBelow('new');
  }, [items.length, last?.id]);
  useEffect(() => {
    // A picture that arrives, a step more: the end stays at the end.
    const inside = room.current!.firstElementChild!;
    const seen = new ResizeObserver(() => following.current && down());
    seen.observe(inside);
    seen.observe(room.current!);
    return () => seen.disconnect();
  }, []);
  useEffect(() => {
    const at = show && room.current?.querySelector(`[data-said="${CSS.escape(show.id)}"]`);
    if (!at) return;
    following.current = false;
    at.scrollIntoView({ block: 'center' });
    at.classList.add('shown');
    const end = setTimeout(() => at.classList.remove('shown'), 2400);
    return () => {
      clearTimeout(end);
      at.classList.remove('shown');
    };
  }, [show]);
  const scrolled = () => {
    const e = room.current!;
    following.current = e.scrollHeight - e.scrollTop - e.clientHeight < 60;
    setBelow((b) => (following.current ? 'no' : b === 'new' ? b : 'more'));
  };

  const drops = !!composer?.upload && {
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes('Files')) return;
      e.preventDefault();
      setOver(true);
    },
    onDragLeave: (e: DragEvent) =>
      e.currentTarget.contains(e.relatedTarget as Node | null) || setOver(false),
    onDrop: (e: DragEvent) => {
      if (!e.dataTransfer.files.length) return;
      e.preventDefault();
      setOver(false);
      hand.current?.take(e.dataTransfer.files);
    },
  };
  return (
    <div className="cv" {...(drops || {})}>
      <div
        className="cv-room"
        ref={room}
        onScroll={scrolled}
        tabIndex={0}
        role="log"
        aria-label={label}
      >
        {items.length || working ? (
          <div className="cv-in">
            {onEarlier && (
              <button type="button" className="cv-old" onClick={onEarlier}>
                {t('earlier')}
              </button>
            )}
            {items.map((item, i) => {
              const before = items[i - 1];
              const day = !before || dayName(before.at) !== dayName(item.at);
              return (
                <div
                  key={item.id}
                  data-item={item.id}
                  className={`cv-i ${item.id === touched ? 'on' : ''}`}
                  onClick={(e) => {
                    if (!matchMedia('(hover: none)').matches) return;
                    if (!(e.target as Element).closest('a, button, input, summary'))
                      touch(item.id === touched ? undefined : item.id);
                  }}
                >
                  {day && <p className="cv-day">{dayName(item.at)}</p>}
                  {item.id === fresh && <p className="cv-new">{t('new_since')}</p>}
                  {item.kind === 'placed' ? (
                    item.node
                  ) : (
                    <Message
                      said={item}
                      names={names}
                      more={
                        !day &&
                        item.id !== fresh &&
                        before?.kind === 'said' &&
                        before.by.id === item.by.id &&
                        before.by.note === item.by.note &&
                        Date.parse(item.at) - Date.parse(before.at) < TOGETHER
                      }
                    />
                  )}
                </div>
              );
            })}
            {readBy.length > 0 && !working && (
              <p className="cv-read">
                <span aria-hidden="true">
                  {readBy.slice(0, 6).map((p) => (
                    <span key={p.id}>{p.face}</span>
                  ))}
                </span>
                {readBy.length > MANY
                  ? t('read_by_n', { n: readBy.length })
                  : t('read_by', { names: readBy.map((p) => p.name).join(', ') })}
              </p>
            )}
            {working && <Doing {...working} />}
          </div>
        ) : (
          <div className="cv-none">{empty}</div>
        )}
      </div>
      {below !== 'no' && (
        <button type="button" className="cv-down" onClick={() => down(true)}>
          <Icon name="down" size={14} />
          {t(below === 'new' ? 'new_below' : 'to_last')}
        </button>
      )}
      {composer && (
        <div className="cv-foot">
          <Composer {...composer} hand={hand} />
        </div>
      )}
      {over && (
        <div className="cv-drop">
          <Icon name="clip" size={20} />
          {t('drop_here')}
        </div>
      )}
    </div>
  );
}

function Message({ said, more, names }: { said: Said; more: boolean; names: string[] }) {
  const { by, mine, text, at, files } = said;
  const plain = mine || said.plain;
  return (
    <div data-said={said.id} className={`mg ${mine ? 'me' : ''} ${more ? 'more' : ''}`}>
      {!mine && <span className="mg-f">{!more && by.face}</span>}
      <div>
        <span className={more ? 'sr' : 'by'}>
          <b className={mine ? 'sr' : ''}>{by.name}</b>
          {by.note && <span>{by.note}</span>}
          <time dateTime={at} title={fullDate(at)}>
            {clock(at)}
          </time>
        </span>
        {/* One shows, then asks; an answer is read, then its files are opened. */}
        {mine && files.length > 0 && <FileRow files={files} />}
        {text &&
          (plain ? (
            <p className="said">
              <Linked text={text} names={names} />
            </p>
          ) : (
            <Markdown text={text} />
          ))}
        {said.shown}
        {!mine && files.length > 0 && <FileRow files={files} />}
        {(said.why || said.foot || (!plain && text)) && (
          <div className="mg-e">
            {said.why}
            {said.foot}
            {!plain && text && <CopyButton text={text} />}
          </div>
        )}
        {said.under}
      </div>
      {said.acts && (
        <div className="mg-a" role="group" aria-label={t('gestures')}>
          {said.acts}
        </div>
      )}
    </div>
  );
}

function Doing({ face, text, before = [], since, said }: Working) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!since) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [since]);
  return (
    <div className="mg doing">
      <span className="mg-f">{face}</span>
      <div>
        {/* Read aloud once it is said, not at each word. */}
        {said && (
          <div className="cv-writing" aria-hidden="true">
            <Markdown text={said} />
          </div>
        )}
        <p>
          {/* Said once each time it changes; the time that passes is for the eyes. */}
          <span role="status">{text}</span>
          {since && <time aria-hidden="true">{lasted((now - Date.parse(since)) / 1000)}</time>}
        </p>
        {before.length > 0 && (
          <details>
            <summary>{t('steps_before', { n: before.length })}</summary>
            <ol>
              {before.map((b, i) => (
                <li key={i}>{b}</li>
              ))}
            </ol>
          </details>
        )}
      </div>
    </div>
  );
}
