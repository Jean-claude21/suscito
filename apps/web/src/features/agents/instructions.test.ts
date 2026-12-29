import { expect, test } from 'vitest';
import { partsOf, textOf, withoutHead } from './instructions.ts';

const TITLES = {
  mission: 'Mission',
  steps: 'Étapes',
  done: 'Réussi quand',
  never: 'Jamais',
  examples: 'Exemples',
};
const WRITTEN = `# Nora

Elle accueille.
## Étapes :
1. Lire

### Cas rares
Demander.

\`\`\`
## Jamais
\`\`\`
## NEVER ##

- Promettre
`;

test('a text is cut at its titles, and what they do not know stays where it is', () => {
  const parts = partsOf(WRITTEN);
  expect(parts.mission).toBe('# Nora\n\nElle accueille.');
  expect(parts.steps).toBe('1. Lire\n\n### Cas rares\nDemander.\n\n```\n## Jamais\n```');
  expect(parts).toMatchObject({ done: '', never: '- Promettre', examples: '' });
});

test('unchanged, it is the same to the letter', () => {
  for (const text of [WRITTEN, '', 'Une phrase.  \r\n\r\n', '## Exemples\nA\n## Mission\nB\n\n\n'])
    expect(textOf(partsOf(text), text, TITLES)).toBe(text);
});

test('changed, titles and order stay, and a new part takes its place', () => {
  const next = { ...partsOf(WRITTEN), done: 'Tout est dit', never: '' };
  const text = textOf(next, WRITTEN, TITLES);
  expect(text).toMatch(/^# Nora\n\nElle accueille\.\n\n## Étapes :\n\n1\. Lire/);
  expect(text).toMatch(/\n\n## Réussi quand\n\nTout est dit$/);
  expect(partsOf(text)).toEqual(next);
  const back = '## Exemples\nA\n## Mission\nB';
  expect(textOf({ ...partsOf(back), steps: 'C' }, back, TITLES)).toBe(
    '## Exemples\n\nA\n\n## Mission\n\nB\n\n## Étapes\n\nC',
  );
});

test('without a title, all is the mission, and it stays so', () => {
  const old = 'Réponds vite.\n\nSois aimable.';
  expect(partsOf(old).mission).toBe(old);
  const next = { ...partsOf(old), never: 'Mentir' };
  expect(textOf(next, old, TITLES)).toBe(`${old}\n\n## Jamais\n\nMentir`);
});

test('a title met twice, or after the mission has begun, is a line like any other', () => {
  const text = 'Avant\n## Mission\nAprès\n## Jamais\nA\n## Exemples\nB\n## Jamais\nC';
  expect(partsOf(text)).toMatchObject({
    mission: 'Avant\n## Mission\nAprès',
    never: 'A',
    examples: 'B\n## Jamais\nC',
  });
});

test('the head of a file is left out', () => {
  expect(withoutHead('---\nname: x\n---\n# Étapes\nA')).toBe('# Étapes\nA');
  expect(withoutHead('A\n---\nB\n---\n')).toBe('A\n---\nB\n---\n');
});
