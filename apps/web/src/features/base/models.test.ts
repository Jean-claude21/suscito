import { expect, it } from 'vitest';
import { layoutModels, MODEL, type ModelNode } from './models.ts';

const model = (id: string, ...to: string[]): ModelNode => ({
  id,
  fields: [{ key: 'title' }, ...to.map((t, i) => ({ key: `l${i}`, to: t })), { key: 'note' }],
});
/** The corners of a line, its roundings aside. */
const points = (d: string) =>
  [...d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])] as const);

function crossings(models: ModelNode[]) {
  const { boxes, wires } = layoutModels(models);
  const found: string[] = [];
  for (const w of wires) {
    const p = points(w.d);
    for (let i = 1; i < p.length; i++) {
      const [x1, x2] = [p[i - 1]![0], p[i]![0]].sort((a, b) => a - b) as [number, number];
      const [y1, y2] = [p[i - 1]![1], p[i]![1]].sort((a, b) => a - b) as [number, number];
      for (const [id, b] of boxes)
        if (x2 > b.x + 1 && x1 < b.x + MODEL.width - 1 && y2 > b.y + 1 && y1 < b.y + b.height - 1)
          found.push(`${w.from}.${w.field} > ${w.to} through ${id}`);
    }
  }
  return found;
}
const overlaps = (models: ModelNode[]) => {
  const all = [...layoutModels(models).boxes.values()];
  return all.some((a, i) =>
    all
      .slice(i + 1)
      .some(
        (b) => Math.abs(a.x - b.x) < MODEL.width && a.y < b.y + b.height && b.y < a.y + a.height,
      ),
  );
};

it('draws a line from each link to what it cites', () => {
  const models = [model('order', 'client', 'item', 'gone'), model('client'), model('item')];
  const { boxes, wires } = layoutModels(models);
  expect(wires.map((w) => [w.from, w.field, w.to])).toEqual([
    ['order', 'l0', 'client'],
    ['order', 'l1', 'item'],
  ]);
  for (const w of wires) {
    const [start, end] = [points(w.d)[0]!, points(w.d).at(-1)!];
    const [s, e] = [boxes.get(w.from)!, boxes.get(w.to)!];
    const row = s.y + MODEL.head + s.fields.indexOf(w.field) * MODEL.row;
    expect(start[0]).toBe(s.x + MODEL.width);
    expect(start[1]).toBeGreaterThan(row);
    expect(start[1]).toBeLessThan(row + MODEL.row);
    expect(end[1]).toBeGreaterThan(e.y);
    expect(end[1]).toBeLessThan(e.y + MODEL.head);
  }
});

it.each<[string, ModelNode[]]>([
  [
    'a chain with a shortcut',
    [model('a', 'b', 'c', 'd'), model('b', 'c'), model('c', 'd'), model('d')],
  ],
  ['a circle', [model('a', 'b'), model('b', 'c'), model('c', 'a')]],
  ['itself', [model('a', 'a'), model('b', 'a', 'b')]],
  ['each other', [model('a', 'b'), model('b', 'a')]],
  ['nothing linked', [model('a'), model('b'), model('c')]],
  ['only itself', [model('a', 'a')]],
])('crosses no box: %s', (_, models) => {
  expect(crossings(models)).toEqual([]);
  expect(overlaps(models)).toBe(false);
  const links = models.flatMap((m) => m.fields.filter((f) => f.to));
  expect(layoutModels(models).wires).toHaveLength(links.length);
});

it('holds a base of 40 models, linked any way', () => {
  let seed = 7;
  const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let round = 0; round < 30; round++) {
    const models = Array.from({ length: 40 }, (_, i) =>
      model(`m${i}`, ...Array.from({ length: next(4) }, () => `m${next(40)}`)),
    );
    expect(crossings(models)).toEqual([]);
    expect(overlaps(models)).toBe(false);
  }
});

it('shows every link of a long model, and says how many fields it leaves out', () => {
  const long: ModelNode = {
    id: 'a',
    fields: [
      { key: 'title' },
      ...Array.from({ length: 20 }, (_, i) => ({ key: `f${i}` })),
      { key: 'last', to: 'b' },
    ],
  };
  const box = layoutModels([long, model('b')]).boxes.get('a')!;
  expect(box.fields.slice(0, 2)).toEqual(['title', 'last']);
  expect(box.hidden).toBe(22 - box.fields.length);
});
