import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { type PassInput, runPass, start } from './index.ts';

const program = {
  command: process.execPath,
  args: [join(import.meta.dirname, 'fixtures/agent.mjs')],
};
const pass = (prompt: string, more: Partial<PassInput> = {}) =>
  runPass({
    program,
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

it('is set for this work, among what it offers', async () => {
  const set = async (settings: Record<string, string>) =>
    JSON.parse((await pass('go', { program: { ...program, settings } })).said).thought;
  expect(await set({ thought: 'low' })).toBe('low');
  expect(await set({ thought: 'endless', unknown: 'x' })).toBe('high');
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

const command = process.execPath;
const args = [join(import.meta.dirname, 'fixtures/agent.mjs')];

it('uses a program started ahead, once', async () => {
  const program = { command, args };
  const ready = start(program, tmpdir());
  await ready.met;
  expect((await pass('go', { program, ready })).how).toBe('done');
  expect((await pass('go', { program, ready })).how).toBe('error');
  // One that fell while it waited says so, like any other.
  const fallen = start({ command: 'no-such-program', args: [] }, tmpdir());
  expect((await pass('go', { ready: fallen })).how).toBe('error');
});

it('is not fooled by a name', async () => {
  expect(await pass('tricks')).toEqual({
    how: 'done',
    said: 'cancelled,cancelled,selected,cancelled,cancelled,selected',
  });
});

it('stops an agent that acts without asking', async () => {
  expect(await pass('alone')).toMatchObject({ how: 'error', problem: 'left_the_door' });
});

it('puts back the mode that asks, and works in no other', async () => {
  const there = await pass('go', { program: { command, args, mode: 'ask' } });
  expect(JSON.parse(there.said).mode).toBe('ask');
  expect((await pass('go', { program: { command, args, mode: 'gone' } })).how).toBe('error');
});

it('learns how a program announces its tools', async () => {
  const program: PassInput['program'] = {
    command,
    args,
    tool: (c) => (c.name === 'call' && c.args?.on === 'door' ? 'read_case' : undefined),
  };
  expect((await pass('dialect door', { program })).said).toBe('selected');
  expect((await pass('dialect mail', { program })).said).toBe('cancelled');
});

it('tells what the program says it consumed, and nothing when it does not', async () => {
  const used = { total: 320, input: 300, output: 20 };
  expect(await pass('spend')).toMatchObject({ how: 'done', used });
  // What failed was consumed too.
  expect(await pass('spend fails')).toMatchObject({ how: 'error', used });
  expect((await pass('later')).used).toEqual({ total: 7 });
  expect(await pass('go')).not.toHaveProperty('used');
});
