import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { expect, test, vi } from 'vitest';
import { makeOld } from './old.ts';

test('a change during the very first reading is not missed', async () => {
  const client = new QueryClient();
  let now = 'running';
  let answer: () => void = () => {};
  const read = vi.fn(async () => {
    const seen = now;
    if (read.mock.calls.length === 1) await new Promise<void>((ok) => (answer = ok));
    return seen;
  });
  const watched = new QueryObserver(client, { queryKey: ['c', 'case', 'x'], queryFn: read });
  const stop = watched.subscribe(() => {});
  now = 'done';
  makeOld(client, { queryKey: ['c', 'case'] });
  answer();
  await vi.waitFor(() => expect(watched.getCurrentResult().data).toBe('done'));
  expect(read).toHaveBeenCalledTimes(2);
  stop();
  client.clear();
});
