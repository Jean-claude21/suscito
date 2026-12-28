import { type FileCard, IconButton, lasted, tell } from '@kete/ui';
import { type RefObject, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { Dictation } from './composer.tsx';
import { t } from './texts.ts';
import { takeFloor } from './voice.tsx';

/** Three minutes at most: what is longer is better said in two times. */
const LONGEST = 175;

/** Speaks instead of writing: the words join the others, to be read before they leave. */
export function Dictate({
  open,
  onWords,
  onVoice,
  onState,
  hand,
}: {
  open(): Promise<Dictation>;
  onWords(words: string): void;
  /** Kept as it was said, with its words if they could be written. */
  onVoice(voice: { text: string; file: FileCard }): void;
  onState(state: 'no' | 'opening' | 'on' | 'writing'): void;
  /** Ends it, to be sent as a voice. */
  hand: RefObject<{ keep(): void } | null>;
}) {
  const [state, setState] = useState<'no' | 'opening' | 'on' | 'writing'>('no');
  const [seconds, setSeconds] = useState(0);
  const held = useRef<Dictation>(null);
  const here = useRef(true);
  const loud = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      held.current?.cancel();
    };
  }, []);

  useEffect(() => onState(state), [state]);

  const begin = async () => {
    // What is being heard would be heard by the microphone too.
    takeFloor(() => {});
    setState('opening');
    try {
      const opened = await open();
      // They went elsewhere while the browser asked them.
      if (!here.current) return opened.cancel();
      held.current = opened;
      setSeconds(0);
      setState('on');
    } catch (error) {
      if (!here.current) return;
      setState('no');
      tell(error as Error);
    }
  };
  const stop = async (kept = false) => {
    const mine = held.current;
    if (!mine) return;
    held.current = null;
    setState('writing');
    try {
      const { text, file } = kept
        ? await mine.keep()
        : { text: await mine.stop(), file: undefined };
      if (!here.current) return;
      const words = text.trim();
      if (file) onVoice({ text: words, file });
      else if (words) onWords(words);
      else tell(t('nothing_heard'));
    } catch (error) {
      if (here.current) tell(error as Error);
    }
    if (here.current) setState('no');
  };
  useImperativeHandle(hand, () => ({ keep: () => void stop(true) }));
  const cancel = () => {
    held.current?.cancel();
    held.current = null;
    setState('no');
  };
  useEffect(() => {
    if (state !== 'on') return;
    const from = Date.now();
    const tick = setInterval(() => setSeconds((Date.now() - from) / 1000), 500);
    let frame = 0;
    const draw = () => {
      loud.current?.style.setProperty('--loud', (held.current?.level() ?? 0).toFixed(2));
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => {
      clearInterval(tick);
      cancelAnimationFrame(frame);
    };
  }, [state]);
  useEffect(() => {
    if (state === 'on' && seconds >= LONGEST) void stop();
  }, [state, seconds]);

  if (state === 'on')
    return (
      <span className="dct" role="group" aria-label={t('dictating')}>
        <span ref={loud} className="dct-l" aria-hidden="true" />
        <time aria-hidden="true">{lasted(seconds)}</time>
        <IconButton icon="x" name={t('dictate_cancel')} onClick={cancel} />
        <IconButton
          icon="check"
          name={t('dictate_done')}
          className="on"
          onClick={() => void stop()}
        />
      </span>
    );
  return (
    <>
      <IconButton
        icon="mic"
        name={t('dictate')}
        disabled={state !== 'no'}
        onClick={() => void begin()}
      />
      <span role="status" className="dct-s">
        {state === 'writing' ? t('dictate_writing') : ''}
      </span>
    </>
  );
}
