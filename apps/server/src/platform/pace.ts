import { KeteError } from '@kete/core';

const HOUR = 3_600_000;

/** How often something comes, by name, counted in memory for an hour: nothing of it is kept. */
export function createPace(most: number) {
  const came = new Map<string, number[]>();
  /** Counts one more, or refuses it. */
  return (name: string) => {
    const now = Date.now();
    if (came.size > 5000) for (const [k, t] of came) if (t.at(-1)! < now - HOUR) came.delete(k);
    const times = (came.get(name) ?? []).filter((t) => t > now - HOUR);
    if (times.length >= most) throw new KeteError('too_many_tries', 429);
    came.set(name, [...times, now]);
  };
}
