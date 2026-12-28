import { useEffect, useRef, useState } from 'react';
import { Icon, IconButton } from '@kete/ui';
import { t } from './texts.ts';

let quiet: (() => void) | undefined;
/** One voice at a time: whoever begins makes the one before stop. */
export function takeFloor(stop: () => void): void {
  if (quiet !== stop) quiet?.();
  quiet = stop;
}

const SPEEDS = [1, 1.5, 2];
const time = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** A voice that came with a message: heard, gone through, faster if one likes. */
export function VoicePlayer({ url, seconds }: { url: string; seconds: number }) {
  const sound = useRef<HTMLAudioElement>(null);
  const [on, setOn] = useState(false);
  const [at, setAt] = useState(0);
  const [speed, setSpeed] = useState(0);
  const [lost, lose] = useState(false);
  const stop = useRef(() => sound.current?.pause());
  // Going elsewhere, one hears it no more.
  useEffect(() => () => stop.current(), []);
  const play = () => {
    const it = sound.current!;
    if (!it.paused) return it.pause();
    takeFloor(stop.current);
    it.playbackRate = SPEEDS[speed]!;
    // Refused or missing: said below, never silent.
    it.play().catch((error: Error) => error.name === 'AbortError' || lose(true));
  };
  const faster = () => {
    const next = (speed + 1) % SPEEDS.length;
    setSpeed(next);
    sound.current!.playbackRate = SPEEDS[next]!;
  };
  return (
    <div className="vox" role="group" aria-label={t('voice_message')}>
      <audio
        ref={sound}
        src={url}
        preload="none"
        onPlay={() => setOn(true)}
        onPause={() => setOn(false)}
        onEnded={() => setAt(0)}
        onTimeUpdate={(e) => setAt(e.currentTarget.ended ? 0 : e.currentTarget.currentTime)}
      />
      <button
        type="button"
        className="vox-p"
        aria-label={t(on ? 'pause' : 'play')}
        title={t(on ? 'pause' : 'play')}
        onClick={play}
      >
        <Icon name={on ? 'pause' : 'play'} size={18} />
      </button>
      <input
        type="range"
        min={0}
        max={seconds}
        step={0.1}
        value={Math.min(at, seconds)}
        aria-label={t('go_through')}
        aria-valuetext={`${time(at)} / ${time(seconds)}`}
        style={{ '--done': `${(Math.min(at, seconds) / seconds) * 100}%` } as React.CSSProperties}
        onChange={(e) => {
          const to = Number(e.target.value);
          setAt(to);
          sound.current!.currentTime = to;
        }}
      />
      <time aria-hidden="true">{time(on || at ? at : seconds)}</time>
      <button type="button" className="vox-s" aria-label={t('speed')} onClick={faster}>
        {t('times', { n: SPEEDS[speed]!.toLocaleString(document.documentElement.lang) })}
      </button>
      {lost && (
        <p className="bad" role="alert">
          {t('voice_unheard')}
        </p>
      )}
    </div>
  );
}

/** Reads a message aloud, and stops. `state` is held by whoever makes the sound. */
export const Aloud = ({
  state,
  always,
  onClick,
}: {
  state: 'no' | 'opening' | 'on';
  /** Seen without pointing at the message. */
  always?: boolean;
  onClick(): void;
}) => (
  <IconButton
    small
    className={always || state !== 'no' ? 'ald' : 'ald cpy'}
    icon={state === 'no' ? 'speaker' : 'stop'}
    name={t(state === 'no' ? 'listen' : state === 'opening' ? 'listen_opens' : 'listen_stop')}
    onClick={onClick}
  />
);
