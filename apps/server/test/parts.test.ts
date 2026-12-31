import { expect, test } from 'vitest';
import { createParts, PART, parts } from '../src/features/machines/parts.ts';

test('a long text is cut in parts that make it whole again, at the end of a line or a word', () => {
  const lines = Array.from({ length: 900 }, (_, i) => `Ligne ${i} : é à ü, un texte.`).join('\n');
  for (const text of [lines, 'é'.repeat(30_000), '😀'.repeat(9000), 'mot '.repeat(9000), 'x']) {
    const all = parts(text);
    expect(all.join('')).toBe(text);
    expect(all.every((p) => Buffer.byteLength(p) <= PART && p.length > 0)).toBe(true);
    // No sign is cut in two.
    expect(all.every((p) => !Buffer.from(p).toString().includes('\uFFFD'))).toBe(true);
  }
  expect(
    parts(lines)
      .slice(0, -1)
      .every((p) => p.endsWith('\n')),
  ).toBe(true);
});

test('the rest is given on demand, to the same work only', async () => {
  const held = createParts();
  const short = { text: 'Oui.' };
  expect(held.cut('a', short)).toBe(short);
  const text = 'mot '.repeat(5000);
  const later = held.cut('a', { text: '', after: () => Promise.resolve({ text }) });
  const first = await later.after!();
  const id = /answer "(\w+)" and part 2/.exec(first.text)![1]!;
  expect(first.text).toMatch(/\[Part 1 of 3\. There is more/);
  expect(held.more('a', { answer: id, part: 3 }).text).toMatch(/\[Part 3 of 3\. This is the last/);
  expect(held.more('a', { answer: id, part: 4 }).refused).toBe(true);
  expect(held.more('b', { answer: id, part: 2 }).refused).toBe(true);
});
