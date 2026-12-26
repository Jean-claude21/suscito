import { expect, test } from 'vitest';
import { keepUp, FINAL } from './keep.ts';

/** Plays a list of endings, and tells what happened. */
function play(ends: (number | null)[], versions: (string | Error)[] = []) {
  const told: string[] = [];
  const stop = new AbortController();
  const over = keepUp({
    version: async () => {
      const next = versions.shift() ?? 'v';
      if (next instanceof Error) throw next;
      return next;
    },
    install: async (v) => void told.push(`install ${v}`),
    run: async () => {
      told.push('run');
      const end = ends.shift();
      if (end === undefined) stop.abort();
      return end ?? null;
    },
    pause: async (ms) => void told.push(`pause ${ms}`),
    signal: stop.signal,
    log: () => {},
  });
  return over.then((how) => ({ how, told }));
}

test('a new version of the server: the program ends, and the new one takes its place at once', async () => {
  const { how, told } = await play([0], ['v1', 'v2']);
  expect(told).toEqual(['install v1', 'run', 'install v2', 'run']);
  expect(how).toBe('stopped');
});

test('a server that does not answer is waited for, longer each time', async () => {
  const { told } = await play([], [new Error('cut'), new Error('cut'), 'v3']);
  expect(told).toEqual(['pause 5000', 'pause 10000', 'install v3', 'run']);
});

test('a program that breaks is not started in a loop', async () => {
  const { told } = await play([1, null]);
  expect(told.filter((t) => t.startsWith('pause'))).toEqual(['pause 5000', 'pause 10000']);
});

test('a machine that was removed stops for good', async () => {
  const { how, told } = await play([FINAL]);
  expect(how).toBe('final');
  expect(told).toEqual(['install v', 'run']);
});
