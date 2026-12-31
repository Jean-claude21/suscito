import { useEffect, useState } from 'react';
import { Button, clock, CopyButton, FileRow, fullDate, lasted, Markdown } from '@kete/ui';
import { Composer } from './composer.tsx';
import type { Said, Working } from './conversation.tsx';
import { t } from './texts.ts';

export function Message({ said, more, names }: { said: Said; more: boolean; names: string[] }) {
  const { by, mine, text, at, files } = said;
  return (
    <div data-said={said.id} className={`mg ${mine ? 'me' : ''} ${more ? 'more' : ''}`}>
      {!mine && <span className="mg-f">{!more && by.face}</span>}
      <div className={said.editing ? 'rw' : ''}>
        <span className={more ? 'sr' : 'by'}>
          <b className={mine ? 'sr' : ''}>{by.name}</b>
          {by.note && <span>{by.note}</span>}
          <time dateTime={at} title={fullDate(at)}>
            {clock(at)}
          </time>
          {said.edited && <span>{t('edited')}</span>}
        </span>
        {/* One shows, then asks; an answer is read, then its files are opened. */}
        {mine && files.length > 0 && <FileRow files={files} />}
        {said.voice}
        {said.editing ? (
          <Composer {...said.editing} />
        ) : (
          text && (
            <div className="said">
              <Markdown text={text} names={names} hand={!!said.hand} />
            </div>
          )
        )}
        {said.shown}
        {!mine && files.length > 0 && <FileRow files={files} />}
        {(said.why || said.foot || (!said.hand && text)) && (
          <div className="mg-e">
            {said.why}
            {said.foot}
            {!said.hand && text && <CopyButton text={text} />}
          </div>
        )}
        {said.under}
      </div>
      {said.acts && !said.editing && (
        <div className="mg-a" role="group" aria-label={t('gestures')}>
          {said.acts}
        </div>
      )}
    </div>
  );
}

export function Doing({ face, text, before = [], since, said, onStop, action }: Working) {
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
          {action}
          {onStop && <Button onClick={onStop}>{t('stop')}</Button>}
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
