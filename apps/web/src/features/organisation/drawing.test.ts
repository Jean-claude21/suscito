import { expect, test } from 'vitest';
import { CARD, draw, type Gift, giftsOf, type Group } from './drawing.ts';

const flat = (n: number): Group[] =>
  Array.from({ length: n }, (_, i) => ({ id: `t${i}`, parent: null }));
/** Each depends on the one its place says: several levels, several under one. */
const deep = (n: number, under: number): Group[] =>
  flat(n).map((g, i) => ({ ...g, parent: i ? `t${Math.floor((i - 1) / under)}` : null }));
/** Everyone gives something to the next, and to the one after. */
const round = (groups: Group[]): Gift[] =>
  groups.flatMap((g, i) =>
    [1, 2].flatMap((k) => {
      const to = groups[(i + k) % groups.length]!;
      return to.id === g.id ? [] : [{ from: g.id, to: to.id, what: ['done'] }];
    }),
  );
const met = ({ places }: ReturnType<typeof draw>) => {
  const all = [...places.values()];
  return all.some((a, i) =>
    all.some(
      (b, j) => j > i && Math.abs(a.x - b.x) < CARD.width && Math.abs(a.y - b.y) < CARD.height,
    ),
  );
};

test('no card touches another, from 1 to 24 teams, whatever the shape', () => {
  for (let n = 1; n <= 24; n++)
    for (const groups of [flat(n), deep(n, 1), deep(n, 2), deep(n, 5)]) {
      const d = draw(groups, round(groups));
      expect(met(d), `${n} teams, ${d.shape}`).toBe(false);
      expect(d.places.size).toBe(n);
      for (const p of d.places.values()) {
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.y).toBeGreaterThanOrEqual(0);
        expect(p.x + CARD.width).toBeLessThanOrEqual(d.width);
        expect(p.y + CARD.height).toBeLessThanOrEqual(d.height);
      }
    }
});

test('it is a circle until one team depends on another', () => {
  expect(draw(flat(4), []).shape).toBe('circle');
  // One that depends on a team no longer there stands at the top.
  expect(draw([...flat(2), { id: 'x', parent: 'gone' }], []).shape).toBe('circle');
  const d = draw(deep(4, 3), []);
  expect(d.shape).toBe('tree');
  expect(d.branches).toHaveLength(3);
  expect(d.places.get('t0')!.y).toBeLessThan(d.places.get('t1')!.y);
  expect(d.places.get('t0')!.x).toBe(d.places.get('t2')!.x);
});

test('in branches, no name of what is given covers another or a card', () => {
  for (const groups of [deep(4, 3), deep(9, 3), deep(13, 3)]) {
    const d = draw(groups, round(groups));
    for (const [i, a] of d.flows.entries()) {
      for (const b of d.flows.slice(i + 1))
        expect(Math.abs(a.x - b.x) >= 150 || Math.abs(a.y - b.y) >= 28).toBe(true);
      for (const p of d.places.values())
        expect(
          a.y - 11 < p.y + CARD.height && a.y + 11 > p.y && a.x > p.x && a.x < p.x + CARD.width,
        ).toBe(false);
    }
  }
});

test('a gift is what one gives and another team waits for', () => {
  const jobs = [
    { team: 'a', wakes: ['message'], gives: 'contact' },
    { team: 'a', wakes: ['contact'], gives: 'note' },
    { team: 'b', wakes: ['contact', 'note'], gives: 'quote' },
    { team: null, wakes: ['quote'], gives: 'x' },
    { team: 'gone', wakes: ['quote'], gives: 'contact' },
  ];
  const groups = [
    { id: 'a', parent: null },
    { id: 'b', parent: null },
  ];
  expect(giftsOf(jobs, groups)).toEqual([{ from: 'a', to: 'b', what: ['contact', 'note'] }]);
});
