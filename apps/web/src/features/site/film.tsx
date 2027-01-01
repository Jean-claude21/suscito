import { Icon } from '@kete/ui';
import { useEffect, useRef, useState } from 'react';
import { currentLocale } from '../../i18n/index.ts';
import { words } from './words.ts';

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The film: silent when it starts by itself, only while it is seen, and stopped by whoever wants. */
export function Film() {
  const w = words();
  const locale = currentLocale();
  const film = useRef<HTMLVideoElement>(null);
  /** Stopped by hand: scrolling does not start it again. */
  const held = useRef(false);
  const [phone] = useState(() => matchMedia('(max-width: 640px)').matches);
  const [state, setState] = useState<'still' | 'going' | 'over'>('still');
  const [muted, setMuted] = useState(true);
  const [told, setTold] = useState(false);
  const name = `/film/suscito-${locale}${phone ? '-phone' : ''}`;

  useEffect(() => {
    const e = film.current!;
    held.current = calm();
    const seen = new IntersectionObserver(
      ([at]) => {
        if (!at!.isIntersecting) e.pause();
        else if (!held.current && !e.ended) void e.play().catch(() => {});
      },
      { threshold: 0.45 },
    );
    seen.observe(e);
    return () => seen.disconnect();
  }, [name]);
  useEffect(() => {
    for (const track of film.current!.textTracks) track.mode = told ? 'showing' : 'hidden';
  }, [told, name]);

  const turn = () => {
    const e = film.current!;
    held.current = !e.paused;
    if (e.paused) void e.play().catch(() => {});
    else e.pause();
  };
  const voice = () => {
    const e = film.current!;
    // The first time one asks to hear it, it is told from the beginning.
    if (muted) {
      e.currentTime = 0;
      held.current = false;
      void e.play().catch(() => {});
    }
    setMuted(!muted);
  };
  return (
    <figure className="ld-film">
      <video
        key={name}
        ref={film}
        src={`${name}.mp4`}
        poster={`${name}.webp`}
        width={phone ? 1080 : 1920}
        height={phone ? 1350 : 1080}
        muted={muted}
        playsInline
        preload="none"
        aria-label={w.film}
        onClick={turn}
        onPlay={() => setState('going')}
        onPause={() => setState((s) => (s === 'over' ? s : 'still'))}
        onEnded={() => setState('over')}
      >
        <track
          kind="captions"
          src={`/film/suscito-${locale}.vtt`}
          srcLang={locale}
          label={w.subtitles}
        />
      </video>
      <figcaption>
        <button type="button" className="btn" onClick={turn}>
          <Icon name={state === 'going' ? 'pause' : 'play'} size={16} />
          {state === 'going' ? w.pause : state === 'over' ? w.again : w.play}
        </button>
        <button type="button" className="btn" onClick={voice}>
          <Icon name="speaker" size={16} />
          {muted ? w.sound : w.silent}
        </button>
        <button type="button" className="btn" aria-pressed={told} onClick={() => setTold(!told)}>
          {told && <Icon name="check" size={16} />}
          {w.subtitles}
        </button>
        <span>{w.film_note}</span>
      </figcaption>
    </figure>
  );
}
