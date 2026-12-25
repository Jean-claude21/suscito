import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { type PassInput, runPass } from './index.ts';

const pass = (prompt: string, more: Partial<PassInput> = {}) =>
  runPass({
    program: { command: process.execPath, args: [join(import.meta.dirname, 'fixtures/agent.mjs')] },
    cwd: tmpdir(),
    door: { url: 'http://door', token: 't' },
    prompt,
    ...more,
  });

it('lets only the tools of the door through, once each time', async () => {
  process.env.KETE_SECRET = 'mine';
  const steps: string[] = [];
  const end = await pass('go', { onStep: (s) => s.kind === 'tool' && steps.push(s.name) });
  delete process.env.KETE_SECRET;
  expect(end.how).toBe('done');
  const told = JSON.parse(end.said);
  expect(told.seen).toEqual([
    { outcome: 'selected', optionId: 'once' },
    { outcome: 'cancelled' },
    { outcome: 'cancelled' },
  ]);
  expect(told.door.headers).toEqual([{ name: 'Authorization', value: 'Bearer t' }]);
  // Nothing of our own environment reaches it.
  expect(told.secret).toBeNull();
  // The default model no longer exists: the next one offered is taken.
  expect(told.model).toBe('small');
  expect(steps).toEqual(['read_case', 'shell: list files']);
});

it('takes the model that was asked for', async () => {
  const end = await pass('go', { models: ['unknown', 'big'] });
  expect(JSON.parse(end.said).model).toBe('big');
});

it('says how it ended', async () => {
  expect(await pass('limit')).toEqual({ how: 'limit', said: '', until: new Date(1.9e12) });
  expect((await pass('auth')).how).toBe('signed_out');
  expect(await pass('crash')).toMatchObject({
    how: 'error',
    problem: expect.stringContaining('3'),
  });
  expect(await pass('hang', { minutes: 0.01 })).toMatchObject({ problem: 'too_long' });
  expect(await pass('go', { program: { command: 'no-such-program', args: [] } })).toMatchObject({
    how: 'error',
  });
});

it('stops when it is told to', async () => {
  const stop = new AbortController();
  setTimeout(() => stop.abort(), 200);
  expect(await pass('hang', { signal: stop.signal })).toMatchObject({ problem: 'stopped' });
});
