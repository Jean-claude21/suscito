import { useEffect } from 'react';
import { client } from './api.ts';
import { makeOld } from './old.ts';
import { stepped, wrote } from '../features/talks/index.ts';

/** What each thing said by the server makes old. */
const MOVES: Record<string, string[]> = {
  absences: ['absence', 'absences', 'goals'],
  history: ['history'],
  case: [
    'caps',
    'history',
    'letters',
    'briefings',
    'cases',
    'recent',
    'work',
    'requests',
    'request',
    'files',
    'trials',
    'review',
    'record-talk',
    'skill-change',
  ],
  mail: ['mail'],
  work: ['caps', 'trust', 'mail', 'work', 'menu', 'apps', 'app', 'goals'],
  goals: ['goals'],
  menu: ['menu', 'apps', 'app', 'form'],
  request: ['trust', 'absence', 'history', 'requests', 'request', 'cases', 'case', 'skills'],
  // One read a conversation, here or on another screen.
  read: ['cases'],
  files: ['files'],
  base: [
    'history',
    'models',
    'records',
    'record',
    'changes',
    'views',
    'files',
    'blocks',
    'rights',
    'papers',
    'paper',
    'form',
    'goals',
  ],
  views: ['views', 'boards', 'menu'],
  looks: ['looks'],
  lessons: ['lessons'],
  skills: ['skills', 'skill-change'],
};

const HIDDEN = 60_000;

/** Follows one company while it is on the screen. Nothing is ever asked at intervals. */
export function useLive(company: string) {
  useEffect(() => {
    let line: EventSource | undefined;
    let away: ReturnType<typeof setTimeout> | undefined;
    const heard = ({ data }: MessageEvent<string>) => {
      // Listening from now on: what happened just before, or while the line was cut, was not heard.
      if (data === 'hello') return makeOld(client);
      if (data === 'machine' || data === 'ended') return makeOld(client, { queryKey: ['me'] });
      if (data === 'sign_in') return makeOld(client, { queryKey: ['sign-in'] });
      // Who sees what has changed: all that is on the screen may have.
      if (data === 'rights') return makeOld(client, { queryKey: [company] });
      const [what = '', id, tool] = data.split(':');
      if (what === 'step') return stepped(id!, tool!);
      // saying:<case>:<run>:<text>, whose text may hold anything.
      if (what === 'saying') return wrote(id!, tool!, data.split(':').slice(3).join(':'));
      for (const key of MOVES[what] ?? []) makeOld(client, { queryKey: [company, key] });
      if (id) makeOld(client, { queryKey: [company, 'case', id] });
    };
    const open = () => {
      line = new EventSource(`/v1/c/${company}/events`);
      line.onmessage = heard;
    };
    // A page nobody looks at is not someone who is here: they are told elsewhere.
    const looked = () => {
      clearTimeout(away);
      if (document.hidden)
        away = setTimeout(() => {
          line?.close();
          line = undefined;
        }, HIDDEN);
      else if (!line) open();
    };
    open();
    looked();
    document.addEventListener('visibilitychange', looked);
    return () => {
      document.removeEventListener('visibilitychange', looked);
      clearTimeout(away);
      line?.close();
    };
  }, [company]);
}
