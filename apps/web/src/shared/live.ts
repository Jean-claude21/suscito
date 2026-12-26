import { useEffect } from 'react';
import { client } from './api.ts';
import { makeOld } from './old.ts';
import { stepped, wrote } from '../features/talks/index.ts';

/** What each thing said by the server makes old. */
const MOVES: Record<string, string[]> = {
  case: ['briefings', 'cases', 'recent', 'work', 'requests', 'request', 'files'],
  work: ['work'],
  request: ['requests', 'request', 'cases', 'case'],
  // One read a conversation, here or on another screen.
  read: ['cases'],
  files: ['files'],
  base: ['models', 'records', 'record', 'changes', 'views', 'files'],
  views: ['views', 'boards'],
};

/** Follows one company while it is on the screen. Nothing is ever asked at intervals. */
export function useLive(company: string) {
  useEffect(() => {
    const line = new EventSource(`/v1/c/${company}/events`);
    line.onmessage = ({ data }: MessageEvent<string>) => {
      // Listening from now on: what happened just before, or while the line was cut, was not heard.
      if (data === 'hello') return makeOld(client);
      if (data === 'machine') return makeOld(client, { queryKey: ['me'] });
      if (data === 'sign_in') return makeOld(client, { queryKey: ['sign-in'] });
      const [what = '', id, tool] = data.split(':');
      if (what === 'step') return stepped(id!, tool!);
      // saying:<case>:<run>:<text>, whose text may hold anything.
      if (what === 'saying') return wrote(id!, tool!, data.split(':').slice(3).join(':'));
      for (const key of MOVES[what] ?? []) makeOld(client, { queryKey: [company, key] });
      if (id) makeOld(client, { queryKey: [company, 'case', id] });
    };
    return () => line.close();
  }, [company]);
}
