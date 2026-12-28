import { Aloud, takeFloor } from '@kete/chat';
import { tell } from '@kete/ui';
import { useEffect, useRef, useState } from 'react';
import { ApiError, type SaidJ, useCompany } from '../../shared/api.ts';
import { openSpeaker } from './sound.ts';

/** Reads aloud, as it comes. Rejects when nothing can be heard. */
async function hear(path: string, signal: AbortSignal, begun: () => void): Promise<void> {
  // At the person's own gesture: browsers give the sound only then.
  const speaker = openSpeaker();
  const stop = () => speaker.close();
  signal.addEventListener('abort', stop);
  try {
    const answer = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
      signal,
    }).catch((error: unknown) => {
      throw signal.aborted ? error : new ApiError('offline', 0);
    });
    if (!answer.ok) {
      const read = (await answer.json().catch(() => null)) as { error?: { code: string } } | null;
      throw new ApiError(read?.error?.code ?? 'internal', answer.status);
    }
    let odd = new Uint8Array();
    let first = true;
    for (const line = answer.body!.getReader(); ;) {
      const { done, value } = await line.read();
      if (done) break;
      // Two bytes a sample: a piece may end between them.
      const all = new Uint8Array(odd.length + value.length);
      all.set(odd);
      all.set(value, odd.length);
      const even = all.length - (all.length % 2);
      odd = all.slice(even);
      if (!signal.aborted) speaker.play(all.slice(0, even).buffer);
      if (first) begun();
      first = false;
    }
    await speaker.over();
  } finally {
    signal.removeEventListener('abort', stop);
    if (!signal.aborted) stop();
  }
}

/** Below what an agent said: one hears it instead of reading it. */
export function Listen({ said, always }: { said: SaidJ; always: boolean }) {
  const { path, me, mayWork } = useCompany();
  const [state, setState] = useState<'no' | 'opening' | 'on'>('no');
  const held = useRef<AbortController>(null);
  const stop = useRef(() => {
    held.current?.abort();
    held.current = null;
    setState('no');
  });
  useEffect(() => () => held.current?.abort(), []);
  if (!me.voice || !mayWork) return null;
  const listen = () => {
    if (state !== 'no') return stop.current();
    takeFloor(stop.current);
    const mine = new AbortController();
    held.current = mine;
    setState('opening');
    hear(`${path}/cases/${said.case}/messages/${said.id}/sound`, mine.signal, () => {
      if (!mine.signal.aborted) setState('on');
    }).then(
      () => mine.signal.aborted || stop.current(),
      (error: Error) => {
        if (mine.signal.aborted) return;
        stop.current();
        tell(error);
      },
    );
  };
  return <Aloud state={state} always={always} onClick={listen} />;
}
