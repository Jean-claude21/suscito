import { expect, test } from 'vitest';
import { wordsOf } from '../src/features/messages/html.ts';

const many = (mark: string, n: number) => mark.repeat(n);

test('a page made to hold the server is read at once, and keeps its words', () => {
  const pages = [
    `${many('<div>', 90_000)}Bonjour`,
    `${many('<b>', 60_000)}Bonjour${many('</b>', 60_000)}`,
    `${many('<ul><li>', 50_000)}Bonjour`,
    `${many('<table><tr><td>', 30_000)}Bonjour`,
    `Bonjour${many('<a', 200_000)}`,
    `Bonjour${many('<', 400_000)}`,
    `Bonjour ${many('<p>a</p>', 50_000)}`,
  ];
  for (const page of pages) {
    const from = performance.now();
    expect(wordsOf(page)).toContain('Bonjour');
    expect(performance.now() - from).toBeLessThan(2_000);
  }
});

test('an ordinary message keeps its shape', () => {
  const page =
    '<style>p{color:red}</style><p>Bonjour,</p><p>Deux tables<br>en chêne.</p><img src="x">';
  expect(wordsOf(page)).toBe('Bonjour,\n\nDeux tables\nen chêne.');
  // Too deep to be laid out: what is said stays, what styles it does not.
  const deep = `${many('<div>', 500)}<style>p{color:red}</style>Deux tables`;
  expect(wordsOf(deep).trim()).toBe('Deux tables');
});
