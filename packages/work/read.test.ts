import { expect, it } from 'vitest';
import { calledBy } from './read.ts';

it('calls a conversation by its first words, their form aside', () => {
  expect(calledBy('**Trois** points :\n- la pose\n- [ ] le *prix*')).toBe(
    'Trois points : la pose le prix',
  );
  expect(calledBy('## Voir [le site](https://exemple.fr), 2 * 3 = 6')).toBe(
    'Voir le site, 2 * 3 = 6',
  );
  expect(calledBy('a'.repeat(200))).toHaveLength(80);
});
