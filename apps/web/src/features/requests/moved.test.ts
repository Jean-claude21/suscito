import { describe, expect, it } from 'vitest';
import { hasProse, movedEffects, movedValues, toolValues } from './moved.ts';

const OLD = 'Bonjour Claire,\n\nLa table est prête. Elle vous attend depuis lundi.\n\nÀ bientôt';

describe('what moved between two versions', () => {
  it('compares values in the order of their fields, a short one as a whole', () => {
    const moved = movedValues(
      { a: 1, b: 'x', c: OLD },
      { a: 2, b: 'y', d: true, c: `${OLD}. Nora` },
      ['b', 'a'],
    );
    expect(moved.map((m) => m.key)).toEqual(['b', 'a', 'd', 'c']);
    expect(moved[0]).toEqual({ key: 'b', was: 'x', now: 'y' });
    expect(moved[2]).toEqual({ key: 'd', was: undefined, now: true });
    expect(moved[3]!.bits?.length).toBeGreaterThan(0);
  });
  it('reads what leaves for a service, even when it cannot', () => {
    expect(toolValues({ input: '{"text":"a","n":[1]}' })).toEqual({ text: 'a', n: '[\n  1\n]' });
    expect(toolValues({ input: 'not json' })).toEqual({ '': 'not json' });
  });
  it('compares two changes, whatever the id of the record they would make', () => {
    const make = (id: string, values: object) =>
      ({ on: 'record', id, model: 'm', before: null, after: { values, sources: {} } }) as never;
    expect(movedEffects([make('1', { title: 'A' })], [make('2', { title: 'A' })])).toEqual([]);
    expect(movedEffects([make('1', { title: 'A' })], [make('2', { title: 'B' })])).toEqual([
      { model: 'm', values: [{ key: 'title', was: 'A', now: 'B' }], more: [], less: [] },
    ]);
  });
  it('knows a text one would want shorter', () => {
    expect(hasProse({ to: 'a@b.c' })).toBe(false);
    expect(hasProse({ text: OLD })).toBe(true);
  });
});
