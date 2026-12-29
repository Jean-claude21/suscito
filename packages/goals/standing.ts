import type { GoalDefinition } from './goal.ts';

/** How a goal goes, in one word. */
export type How =
  /** Not followed for now. */
  | 'paused'
  | 'not_begun'
  /** A limit is passed: before any good figure. */
  | 'broken'
  | 'reached'
  /** Its day has gone. */
  | 'missed'
  /** Nothing to count yet. */
  | 'unknown'
  | 'early'
  | 'good'
  | 'watch'
  | 'danger';
export interface Standing {
  how: How;
  /** Where one should be today. */
  expected: number | null;
  /** Where this pace leads; null while it is too early to say. */
  end: number | null;
  /** How much of the way is done, from 0 to 1. */
  done: number;
  /** How much of it should be. */
  due: number;
}

/** Before a tenth of the time has gone, a pace says nothing. */
const EARLY = 0.1;
/** What part of the way makes it go well, and what part makes it worth a look. */
const ENOUGH = { firm: [1, 0.8], bold: [0.7, 0.5] } as const;
const days = (day: string) => Date.parse(`${day}T00:00:00Z`) / 86_400_000;
const within = (n: number, least = 0, most = 1) => Math.min(Math.max(n, least), most);
/** Two sums that should be the same are, whatever the machine made of them. */
const exact = (n: number) => Math.round(n * 1e6) / 1e6;

export function standing(
  { from, target, side, kind, start, by, count }: GoalDefinition,
  now: number | null,
  { today, paused = false, broken = false }: { today: string; paused?: boolean; broken?: boolean },
): Standing {
  const passed = within((days(today) - days(start)) / (days(by) - days(start)));
  const up = side === 'least';
  const holds = (n: number) => (up ? n >= target : n <= target);
  // One that begins where it must stay is held, not climbed.
  const kept = holds(from);
  const partOf = (n: number) => {
    if (!kept) return within(exact((n - from) / (target - from)));
    if (holds(n)) return 1;
    return within(exact(up ? n / target : target / n)) || 0;
  };
  const expected = kept ? target : exact(from + (target - from) * passed);
  const base = {
    expected,
    done: now === null ? 0 : partOf(now),
    due: kept ? 1 : passed,
    end: null,
  };
  const say = (how: How, end: number | null = null): Standing => ({ ...base, how, end });
  if (paused) return { ...say('paused'), expected: null };
  if (today < start) return { ...say('not_begun'), expected: null, due: 0 };
  if (broken) return say('broken');
  if (now === null) return say('unknown');
  if (holds(now)) return say('reached', now);
  const [good, fair] = ENOUGH[kind];
  if (today > by) return say(kind === 'bold' && base.done >= good ? 'reached' : 'missed', now);
  if (passed < EARLY) return say('early');
  const most = count?.of === 'share' ? 100 : Infinity;
  const end = kept
    ? now
    : within(exact(from + (now - from) / passed), Math.min(0, from, target), most);
  const reached = kept ? base.done : exact((end - from) / (target - from));
  return say(reached >= good ? 'good' : reached >= fair ? 'watch' : 'danger', end);
}
