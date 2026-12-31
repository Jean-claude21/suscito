import { describe, expect, it } from 'vitest';
import { doubts, layout, type Node, rowsOf, trail } from './layout.ts';

const n = (id: string, holder: string, wakes: string[], gives: string): Node => ({
  id,
  holder,
  wakes,
  gives,
});
const line = [n('a', 'x', ['message'], 'A'), n('b', 'y', ['A'], 'B'), n('c', 'x', ['B'], 'C')];

describe('diagram', () => {
  it('puts each one under what wakes it', () => {
    expect([...rowsOf(line).values()]).toEqual([0, 1, 2]);
  });
  it('never puts two on the same place', () => {
    const crowd = [1, 2, 3].map((i) => n(`n${i}`, 'x', ['message'], `F${i}`));
    const { places } = layout(crowd, ['x'], 800);
    expect(new Set([...places.values()].map((p) => `${p.x}|${p.y}`)).size).toBe(3);
  });
  it('draws one wire per real link, and ends when they turn in a circle', () => {
    const circle = [n('a', 'x', ['message', 'B'], 'A'), n('b', 'y', ['A'], 'B')];
    const { wires } = layout(circle, ['x', 'y'], 800);
    expect(wires.map((w) => `${w.from}>${w.to}`)).toEqual(['a>b', 'b>a']);
    expect(wires.every((w) => !w.d.includes('NaN'))).toBe(true);
    expect(trail(circle, 'message').map((s) => s.id)).toEqual(['a', 'b']);
    expect(doubts(circle, ['message'])).toEqual([{ id: 'a', kind: 'loop' }]);
  });
  it('follows a step that wakes another by the record it writes', () => {
    const steps = [{ ...n('a', 'x', ['message'], 'A'), through: ['b'] }, n('b', 'x', [], 'B')];
    expect([...rowsOf(steps).values()]).toEqual([0, 1]);
    expect(layout(steps, ['x'], 800).wires.map((w) => `${w.from}>${w.to}`)).toEqual(['a>b']);
    expect(trail(steps, 'message').map((s) => s.id)).toEqual(['a', 'b']);
  });
  it('calls no circle what writes nothing the other looks at', () => {
    const back = (moves: string[]) => [
      n('a', 'x', ['message'], 'A'),
      { ...n('b', 'y', ['A'], 'B'), through: ['a'], moves },
    ];
    expect(doubts(back([]), ['message'])).toEqual([]);
    expect(doubts(back(['a']), ['message'])).toEqual([{ id: 'a', kind: 'loop' }]);
  });
  it('says what waits for something nobody gives', () => {
    expect(doubts([n('a', 'x', ['ghost'], 'A')], ['message'])).toEqual([
      { id: 'a', kind: 'dead', fact: 'ghost' },
    ]);
    expect(doubts(line, ['message'])).toEqual([]);
  });
});
